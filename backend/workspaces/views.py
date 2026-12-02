from django.db.models import (Count, OuterRef, Subquery, Q)
from django.db import transaction

from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.exceptions import ValidationError, PermissionDenied

from .models import Workspace, WorkspaceMembership, WorkspaceInvitation
from activity.models import ActivityLog
from backend.emails import send_workspace_invitation_email
from projects.models import ProjectMembership
from tasks.models import Task

from .serializers import (
    WorkspaceSerializer,
    WorkspaceCreateSerializer,
    WorkspaceListSerializer, 
    WorkspaceUpdateSerializer,
    WorkspaceMemberSerializer,
    WorkspaceInvitationSerializer,
    AcceptInvitationSerializer
)

from .permissions import get_workspace_membership, require_workspace_manager

import hashlib
import secrets

from datetime import timedelta

from django.conf import settings
from django.utils import timezone

from django.shortcuts import get_object_or_404

# Create your views here.

class WorkspaceListCreateView(APIView):
    permission_classes = [IsAuthenticated]
    
    def get(self, request):
        
        user = request.user
        
        current_membership = WorkspaceMembership.objects.filter(
            workspace_id=OuterRef("pk"),
            user=user,
            status=WorkspaceMembership.Status.ACTIVE
        ).values("role")[:1]
        
        workspaces = Workspace.objects.filter(
            memberships__user=user,
            memberships__status=WorkspaceMembership.Status.ACTIVE
        ).annotate(
            current_role=Subquery(current_membership),
            member_count=Count("memberships",filter=Q(memberships__status=WorkspaceMembership.Status.ACTIVE),distinct=True),
            project_count=Count("projects",distinct=True)
        ).distinct().order_by("-created_at")
        
        
        serializer = WorkspaceListSerializer(workspaces, many=True)
        
        return Response(serializer.data)
    
    def post(self, request):
        
        serializer = WorkspaceCreateSerializer(data=request.data, context={"request":request})
       
        serializer.is_valid(raise_exception=True)
        
        workspace = serializer.save()
        
        response_data = WorkspaceSerializer(workspace).data
        
        response_data["role"] = WorkspaceMembership.Role.MANAGER
        
        return Response(
            response_data,
            status=status.HTTP_201_CREATED
        )
        
class WorkspaceDetailView(APIView):
    permission_classes = [IsAuthenticated]
    
    def get(self, request, workspace_id):
        
        membership = get_workspace_membership(request.user, workspace_id)
        
        workspace = membership.workspace

        serializer = WorkspaceSerializer(workspace)
        
        data = serializer.data
        data["role"] = membership.role
        
        return Response(data)
    
    def patch(self, request, workspace_id):
        
        membership = get_workspace_membership(request.user, workspace_id)
        
        require_workspace_manager(membership)
        
        workspace = membership.workspace
        
        serializer = WorkspaceUpdateSerializer(
            workspace,
            data=request.data,
            partial=True
        )
        
        serializer.is_valid(raise_exception=True)
        
        workspace = serializer.save()
        
        return Response(WorkspaceSerializer(workspace).data)

    @transaction.atomic
    def delete(self, request, workspace_id):
        membership = get_workspace_membership(request.user, workspace_id)
        require_workspace_manager(membership)
        membership.workspace.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
    
def get_workspace_members_queryset(workspace):
    return (
        WorkspaceMembership.objects.filter(
            workspace=workspace,
            status=WorkspaceMembership.Status.ACTIVE,
        )
        .select_related("user")
        .annotate(
            assigned_projects_count=Count(
                "project_assignments",
                filter=Q(project_assignments__project__workspace=workspace),
                distinct=True,
            )
        )
    )


class WorkspaceMembersView(APIView):
    permission_classes=[IsAuthenticated]
    
    def get(self, request, workspace_id):
        
        membership = get_workspace_membership(request.user, workspace_id)
        
        members = list(get_workspace_members_queryset(membership.workspace))
        members.sort(
            key=lambda m: (0 if m.role == WorkspaceMembership.Role.MANAGER else 1, m.joined_at)
        )
        
        serializer = WorkspaceMemberSerializer(
            members,
            many=True,
            context={"online_threshold": timezone.now() - timedelta(minutes=5)},
        )
        
        return Response(serializer.data)


class WorkspaceMemberDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, workspace_id, membership_id):
        membership = get_workspace_membership(request.user, workspace_id)
        require_workspace_manager(membership)

        target_membership = get_object_or_404(
            get_workspace_members_queryset(membership.workspace),
            id=membership_id,
        )

        new_role = str(request.data.get("role", "")).strip().lower()
        if new_role not in (
            WorkspaceMembership.Role.MANAGER,
            WorkspaceMembership.Role.MEMBER,
        ):
            raise ValidationError({"role": "Role must be 'manager' or 'member'."})

        if (
            target_membership.role == WorkspaceMembership.Role.MANAGER
            and new_role == WorkspaceMembership.Role.MEMBER
        ):
            has_other_manager = (
                WorkspaceMembership.objects.filter(
                    workspace=membership.workspace,
                    status=WorkspaceMembership.Status.ACTIVE,
                    role=WorkspaceMembership.Role.MANAGER,
                )
                .exclude(id=target_membership.id)
                .exists()
            )
            if not has_other_manager:
                raise ValidationError(
                    {"role": "A workspace must have at least one active manager."}
                )

        if target_membership.role != new_role:
            old_role = target_membership.role
            target_membership.role = new_role
            target_membership.save(update_fields=["role"])

            ActivityLog.objects.create(
                workspace=membership.workspace,
                actor=request.user,
                action="workspace.member_role_updated",
                target_type="member",
                target_id=str(target_membership.id),
                summary=f"Changed {target_membership.user.email} role from {old_role} to {new_role}",
                metadata={"old_role": old_role, "new_role": new_role},
            )

        serializer = WorkspaceMemberSerializer(
            target_membership,
            context={"online_threshold": timezone.now() - timedelta(minutes=5)},
        )
        return Response(serializer.data, status=status.HTTP_200_OK)

    @transaction.atomic
    def delete(self, request, workspace_id, membership_id):
        membership = get_workspace_membership(request.user, workspace_id)
        require_workspace_manager(membership)

        target_membership = get_object_or_404(
            WorkspaceMembership.objects.select_related("user"),
            workspace=membership.workspace,
            status=WorkspaceMembership.Status.ACTIVE,
            id=membership_id,
        )

        if target_membership.id == membership.id:
            raise ValidationError(
                {"detail": "You cannot remove your own membership from this page."}
            )

        if target_membership.role == WorkspaceMembership.Role.MANAGER:
            has_other_manager = (
                WorkspaceMembership.objects.filter(
                    workspace=membership.workspace,
                    status=WorkspaceMembership.Status.ACTIVE,
                    role=WorkspaceMembership.Role.MANAGER,
                )
                .exclude(id=target_membership.id)
                .exists()
            )
            if not has_other_manager:
                raise ValidationError(
                    {"detail": "Cannot remove the last active manager of the workspace."}
                )

        Task.objects.filter(
            project__workspace=membership.workspace,
            assigned_to=target_membership,
        ).exclude(status=Task.Status.COMPLETED).update(assigned_to=None)

        ProjectMembership.objects.filter(membership=target_membership).delete()

        target_membership.status = WorkspaceMembership.Status.LEFT
        target_membership.is_pinned = False
        target_membership.save(update_fields=["status", "is_pinned"])

        ActivityLog.objects.create(
            workspace=membership.workspace,
            actor=request.user,
            action="workspace.member_removed",
            target_type="member",
            target_id=str(target_membership.id),
            summary=f"Removed {target_membership.user.email} from workspace",
        )

        return Response(status=status.HTTP_204_NO_CONTENT)


class WorkspaceInvitationCreateView(APIView):
    permission_classes=[IsAuthenticated]

    def get(self, request, workspace_id):
        membership = get_workspace_membership(request.user, workspace_id)
        require_workspace_manager(membership)

        invitations = (
            WorkspaceInvitation.objects.filter(
                workspace=membership.workspace,
                status=WorkspaceInvitation.Status.PENDING,
                expires_at__gt=timezone.now(),
            )
            .select_related("invited_by")
            .order_by("-created_at")
        )
        return Response(
            WorkspaceInvitationSerializer(invitations, many=True).data,
            status=status.HTTP_200_OK,
        )
    
    @transaction.atomic
    def post(self, request, workspace_id):
        
        membership = get_workspace_membership(request.user, workspace_id)
        
        require_workspace_manager(membership)
        
        email = request.data.get("email", "").strip().lower()
        
        if not email:
            raise ValidationError({"email":"Email address is required."})

        role = str(
            request.data.get("role", WorkspaceMembership.Role.MEMBER)
        ).strip().lower()
        if role not in (
            WorkspaceMembership.Role.MEMBER,
            WorkspaceMembership.Role.MANAGER,
        ):
            raise ValidationError({"role": "Role must be 'member' or 'manager'."})
        
        # Avoid inviting an existing active member.
        already_member = WorkspaceMembership.objects.filter(
            workspace=membership.workspace,
            user__email__iexact=email,
            status=WorkspaceMembership.Status.ACTIVE
        ).exists()
        
        if already_member:
            raise ValidationError("This user is already a workspace member.")
        
        # Generate a random invitation token.
        raw_token = secrets.token_urlsafe(32)
        
        token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
        
        # Invalidate older pending invitations to this email.
        WorkspaceInvitation.objects.filter(
            workspace=membership.workspace,
            email__iexact=email,
            status=WorkspaceInvitation.Status.PENDING
        ).update(status=WorkspaceInvitation.Status.REVOKED)
        
        invitation = WorkspaceInvitation.objects.create(
            workspace=membership.workspace,
            email=email,
            invited_by=request.user,
            token_hash=token_hash,
            expires_at=timezone.now() + timedelta(days=7),
            role=role,
        )

        ActivityLog.objects.create(
            workspace=membership.workspace,
            actor=request.user,
            action="workspace.invitation_sent",
            target_type="invitation",
            target_id=str(invitation.id),
            summary=f"Invited {email} as {role}",
            metadata={"role": role},
        )

        send_workspace_invitation_email(
            invitation=invitation,
            raw_token=raw_token,
            invited_by=request.user,
        )
        
        data = WorkspaceInvitationSerializer(invitation).data
        data["email_sent"] = True
        
        # Also include raw token in DEBUG mode for local development convenience.
        if settings.DEBUG:
            data["token"] = raw_token
            
        return Response(data,status=status.HTTP_201_CREATED)


class WorkspaceInvitationDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, workspace_id, invitation_id):
        membership = get_workspace_membership(request.user, workspace_id)
        require_workspace_manager(membership)

        invitation = get_object_or_404(
            WorkspaceInvitation,
            id=invitation_id,
            workspace=membership.workspace,
            status=WorkspaceInvitation.Status.PENDING,
        )
        invitation.status = WorkspaceInvitation.Status.REVOKED
        invitation.save(update_fields=["status"])

        ActivityLog.objects.create(
            workspace=membership.workspace,
            actor=request.user,
            action="workspace.invitation_revoked",
            target_type="invitation",
            target_id=str(invitation.id),
            summary=f"Revoked invitation for {invitation.email}",
        )

        return Response(status=status.HTTP_204_NO_CONTENT)
    
def _resolve_pending_invitation(raw_token, user, *, lock=False):
    """Validate an invitation token against the current user and return (invitation, membership)."""
    serializer = AcceptInvitationSerializer(data={"token": raw_token or ""})
    serializer.is_valid(raise_exception=True)
    token = serializer.validated_data["token"]

    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()

    queryset = WorkspaceInvitation.objects.select_related("workspace", "invited_by")
    if lock:
        queryset = queryset.select_for_update()

    invitation = queryset.filter(
        token_hash=token_hash,
        status=WorkspaceInvitation.Status.PENDING,
    ).first()

    if not invitation or invitation.expires_at <= timezone.now():
        raise ValidationError("This invitation is invalid or has expired.")

    if invitation.email.casefold() != user.email.casefold():
        raise PermissionDenied("This invitation belongs to another email address.")

    existing_membership = WorkspaceMembership.objects.filter(
        workspace=invitation.workspace,
        user=user,
    ).first()
    if existing_membership:
        if existing_membership.status == WorkspaceMembership.Status.SUSPENDED:
            raise PermissionDenied("Your membership in this workspace is suspended.")
        if existing_membership.status == WorkspaceMembership.Status.ACTIVE:
            raise ValidationError("You are already a member of this workspace.")

    return invitation, existing_membership


class PreviewWorkspaceInvitationView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        invitation, _ = _resolve_pending_invitation(
            request.query_params.get("token", ""),
            request.user,
            lock=False,
        )
        member_count = WorkspaceMembership.objects.filter(
            workspace=invitation.workspace,
            status=WorkspaceMembership.Status.ACTIVE,
        ).count()
        invited_by_name = (
            invitation.invited_by.get_full_name() or invitation.invited_by.email
            if invitation.invited_by
            else "Workspace Manager"
        )
        return Response(
            {
                "workspace": WorkspaceSerializer(invitation.workspace).data,
                "role": invitation.role,
                "member_count": member_count,
                "invited_by_name": invited_by_name,
                "invited_by_email": (
                    invitation.invited_by.email if invitation.invited_by else ""
                ),
                "expires_at": invitation.expires_at,
            },
            status=status.HTTP_200_OK,
        )


class AcceptWorkspaceInvitationView(APIView):

    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request):
        invitation, existing_membership = _resolve_pending_invitation(
            request.data.get("token", ""),
            request.user,
            lock=True,
        )

        if existing_membership is None:
            membership = WorkspaceMembership.objects.create(
                workspace=invitation.workspace,
                user=request.user,
                role=invitation.role,
                status=WorkspaceMembership.Status.ACTIVE,
            )
        else:
            existing_membership.status = WorkspaceMembership.Status.ACTIVE
            existing_membership.role = invitation.role
            existing_membership.joined_at = timezone.now()
            existing_membership.save(update_fields=["status", "role", "joined_at"])
            membership = existing_membership

        # Mark invitation as accepted (new and existing membership).
        invitation.status = WorkspaceInvitation.Status.ACCEPTED
        invitation.accepted_at = timezone.now()

        invitation.save(update_fields=[
            "status",
            "accepted_at"
        ])

        return Response(
            {
                "message": "You successfully joined the workspace.",
                "workspace": WorkspaceSerializer(invitation.workspace).data,
                "role": membership.role
            },
            status=status.HTTP_200_OK
        )
        
class WorkspacePinView(APIView):
    permission_classes=[IsAuthenticated]
    
    def patch(self, request, workspace_id):
        is_pinned = request.data.get("is_pinned")
        
        # Require an actual JSON boolean.
        if not isinstance(is_pinned, bool):
            return Response(
                {"is_pinned": "This field must be true or false."},
                status=status.HTTP_400_BAD_REQUEST
            )
            
            # Only the authenticated user's active membership can be changed.
        membership = get_object_or_404(
            WorkspaceMembership,
            workspace_id=workspace_id,
            user=request.user,
            status=WorkspaceMembership.Status.ACTIVE
        )
        
        membership.is_pinned = is_pinned
        membership.save(update_fields=["is_pinned"])
        
        return Response(
            {
                "workspace_id": str(workspace_id),
                "is_pinned": membership.is_pinned,
            },
            status=status.HTTP_200_OK
        )