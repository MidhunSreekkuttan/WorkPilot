from io import BytesIO

from django.contrib.auth import get_user_model
from django.db.models import (Count, OuterRef, Subquery, Q)
from django.db import transaction

from django.http import FileResponse
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.exceptions import ValidationError, PermissionDenied

from .models import Workspace, WorkspaceFile, WorkspaceMembership, WorkspaceInvitation
from activity.models import ActivityLog
from backend.emails import send_workspace_invitation_email
from notifications.models import Notification
from notifications.services import (
    create_bulk_notifications,
    create_notification,
    get_actor_display_name,
)
from projects.models import ProjectMembership
from tasks.models import Task

from .serializers import (
    WorkspaceSerializer,
    WorkspaceCreateSerializer,
    WorkspaceListSerializer, 
    WorkspaceUpdateSerializer,
    WorkspaceMemberSerializer,
    WorkspaceInvitationSerializer,
    AcceptInvitationSerializer,
    WorkspaceFileSerializer,
    WorkspaceFileUploadSerializer,
    infer_workspace_file_type,
)

from .permissions import get_workspace_membership, require_workspace_manager
from .services import (
    accept_workspace_invitation_record,
    decline_workspace_invitation_record,
    emit_workspace_invitation_cancelled,
    emit_workspace_invitation_created,
    emit_workspace_member_removed,
    serialize_my_workspace_invitation,
)

import hashlib
import secrets

from datetime import timedelta

from django.conf import settings
from django.utils import timezone

from django.shortcuts import get_object_or_404

User = get_user_model()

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

        ActivityLog.objects.create(
            workspace=workspace,
            actor=request.user,
            action="workspace.updated",
            target_type="workspace",
            target_id=str(workspace.id),
            summary=f'Updated workspace settings for "{workspace.name}"',
        )

        response_data = WorkspaceSerializer(workspace).data
        response_data["role"] = membership.role
        return Response(response_data, status=status.HTTP_200_OK)

    @transaction.atomic
    def delete(self, request, workspace_id):
        membership = get_workspace_membership(request.user, workspace_id)
        require_workspace_manager(membership)
        workspace = membership.workspace
        workspace_id_str = str(workspace.id)
        workspace_name = workspace.name
        recipients = [
            m.user
            for m in WorkspaceMembership.objects.filter(
                workspace=workspace,
                status=WorkspaceMembership.Status.ACTIVE,
            ).select_related("user")
        ]

        workspace.delete()

        if recipients:
            actor_name = get_actor_display_name(request.user)
            create_bulk_notifications(
                recipients=recipients,
                actor=request.user,
                workspace=None,
                category=Notification.Category.WORKSPACE,
                notification_type=Notification.NotificationType.WORKSPACE_DELETED,
                priority=Notification.Priority.MEDIUM,
                title="Workspace Deleted",
                message=f'{actor_name} deleted the "{workspace_name}" workspace.',
                target_url="/work-space",
                data={
                    "workspace_id": workspace_id_str,
                    "workspace_name": workspace_name,
                },
            )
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
        
        serializer = WorkspaceMemberSerializer(members, many=True)
        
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

            actor_name = get_actor_display_name(request.user)
            promoted = new_role == WorkspaceMembership.Role.MANAGER
            create_notification(
                recipient=target_membership.user,
                actor=request.user,
                workspace=membership.workspace,
                category=Notification.Category.WORKSPACE,
                notification_type=Notification.NotificationType.WORKSPACE_ROLE_CHANGED,
                priority=Notification.Priority.HIGH,
                title="Workspace Role Promoted" if promoted else "Workspace Role Updated",
                message=(
                    f'{actor_name} changed your role in "{membership.workspace.name}" '
                    f'from {old_role.title()} to {new_role.title()}.'
                ),
                target_url=(
                    f"/work-space/{membership.workspace_id}/members"
                    if promoted
                    else f"/work-space/{membership.workspace_id}"
                ),
                data={"old_role": old_role, "new_role": new_role},
                send_email=True,
                email_cta_label="Open Workspace",
                email_context_label=membership.workspace.name,
            )

        serializer = WorkspaceMemberSerializer(target_membership)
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

        actor_name = get_actor_display_name(request.user)
        create_notification(
            recipient=target_membership.user,
            actor=request.user,
            workspace=membership.workspace,
            category=Notification.Category.WORKSPACE,
            notification_type=Notification.NotificationType.WORKSPACE_MEMBER_REMOVED,
            priority=Notification.Priority.HIGH,
            title="Removed from Workspace",
            message=(
                f'{actor_name} removed you from "{membership.workspace.name}".'
            ),
            target_url="/work-space",
            data={
                "workspace_id": str(membership.workspace_id),
                "workspace_name": membership.workspace.name,
            },
            send_email=True,
            email_cta_label="View Workspaces",
            email_context_label=membership.workspace.name,
        )

        emit_workspace_member_removed(
            workspace=membership.workspace,
            target_user_id=target_membership.user_id,
            actor_id=request.user.id,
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
        prior_pending_qs = WorkspaceInvitation.objects.filter(
            workspace=membership.workspace,
            email__iexact=email,
            status=WorkspaceInvitation.Status.PENDING,
        )
        revoked_invitation_ids = [
            str(inv_id) for inv_id in prior_pending_qs.values_list("id", flat=True)
        ]
        if revoked_invitation_ids:
            WorkspaceInvitation.objects.filter(id__in=revoked_invitation_ids).update(
                status=WorkspaceInvitation.Status.REVOKED
            )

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

        invited_user = User.objects.filter(
            email__iexact=email,
            is_active=True,
        ).first()
        if invited_user:
            actor_name = get_actor_display_name(request.user)
            create_notification(
                recipient=invited_user,
                actor=request.user,
                workspace=membership.workspace,
                category=Notification.Category.WORKSPACE,
                notification_type=Notification.NotificationType.WORKSPACE_INVITE_RECEIVED,
                priority=Notification.Priority.HIGH,
                title="Workspace Invitation Received",
                message=(
                    f'{actor_name} invited you to join "{membership.workspace.name}" '
                    f'as a {role.title()}. Check your email for the invite code.'
                ),
                target_url="/work-space",
                data={
                    "invitation_id": str(invitation.id),
                    "role": role,
                },
                send_email=False,
            )

        emit_workspace_invitation_created(
            workspace=membership.workspace,
            invitation=invitation,
            invited_user=invited_user,
            actor=request.user,
            revoked_invitation_ids=revoked_invitation_ids,
        )

        data = WorkspaceInvitationSerializer(invitation).data
        data["email_sent"] = True
        data["invited_user_id"] = str(invited_user.id) if invited_user else None

        # Also include raw token in DEBUG mode for local development convenience.
        if settings.DEBUG:
            data["token"] = raw_token

        return Response(data, status=status.HTTP_201_CREATED)


class WorkspaceInvitationDetailView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def delete(self, request, workspace_id, invitation_id):
        membership = get_workspace_membership(request.user, workspace_id)
        require_workspace_manager(membership)

        invitation = get_object_or_404(
            WorkspaceInvitation.objects.select_related("workspace"),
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

        emit_workspace_invitation_cancelled(
            workspace=membership.workspace,
            invitation=invitation,
            actor=request.user,
        )

        return Response(status=status.HTTP_204_NO_CONTENT)


def _validate_pending_invitation_for_user(invitation, user):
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

    return _validate_pending_invitation_for_user(invitation, user)


def _resolve_pending_invitation_by_id(invitation_id, user, *, lock=False):
    """Validate an invitation ID against the current user and return (invitation, membership)."""
    queryset = WorkspaceInvitation.objects.select_related("workspace", "invited_by")
    if lock:
        queryset = queryset.select_for_update()

    invitation = queryset.filter(
        id=invitation_id,
        status=WorkspaceInvitation.Status.PENDING,
    ).first()

    return _validate_pending_invitation_for_user(invitation, user)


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
        membership, workspace_for_accepter = accept_workspace_invitation_record(
            invitation=invitation,
            user=request.user,
            existing_membership=existing_membership,
        )

        return Response(
            {
                "message": "You successfully joined the workspace.",
                "workspace": WorkspaceSerializer(invitation.workspace).data,
                "workspace_dashboard": workspace_for_accepter,
                "role": membership.role,
                "invitation_id": str(invitation.id),
            },
            status=status.HTTP_200_OK,
        )


class MyWorkspaceInvitationsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        invitations = (
            WorkspaceInvitation.objects.filter(
                email__iexact=request.user.email,
                status=WorkspaceInvitation.Status.PENDING,
                expires_at__gt=timezone.now(),
            )
            .select_related("workspace", "invited_by")
            .order_by("-created_at")
        )
        return Response(
            [serialize_my_workspace_invitation(inv) for inv in invitations],
            status=status.HTTP_200_OK,
        )


class AcceptWorkspaceInvitationByIdView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, invitation_id):
        invitation, existing_membership = _resolve_pending_invitation_by_id(
            invitation_id,
            request.user,
            lock=True,
        )
        membership, workspace_for_accepter = accept_workspace_invitation_record(
            invitation=invitation,
            user=request.user,
            existing_membership=existing_membership,
        )

        return Response(
            {
                "message": "You successfully joined the workspace.",
                "workspace": WorkspaceSerializer(invitation.workspace).data,
                "workspace_dashboard": workspace_for_accepter,
                "role": membership.role,
                "invitation_id": str(invitation.id),
            },
            status=status.HTTP_200_OK,
        )


class DeclineWorkspaceInvitationByIdView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, invitation_id):
        invitation, _ = _resolve_pending_invitation_by_id(
            invitation_id,
            request.user,
            lock=True,
        )
        decline_workspace_invitation_record(
            invitation=invitation,
            user=request.user,
        )

        return Response(
            {
                "message": "Workspace invitation declined.",
                "invitation_id": str(invitation.id),
                "workspace_id": str(invitation.workspace_id),
                "status": invitation.status,
            },
            status=status.HTTP_200_OK,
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


class WorkspaceFilesView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def get(self, request, workspace_id):
        membership = get_workspace_membership(request.user, workspace_id)
        files_qs = (
            WorkspaceFile.objects.filter(workspace=membership.workspace)
            .select_related("uploaded_by")
            .defer("file_data")
            .order_by("-uploaded_at")
        )

        search = request.query_params.get("search", "").strip()
        if search:
            files_qs = files_qs.filter(
                Q(name__icontains=search)
                | Q(uploaded_by__email__icontains=search)
                | Q(uploaded_by__first_name__icontains=search)
                | Q(uploaded_by__last_name__icontains=search)
            )

        file_list = list(files_qs)
        file_type = request.query_params.get("type", "").strip().lower()
        if file_type and file_type != "all":
            file_list = [
                f for f in file_list if infer_workspace_file_type(f.name) == file_type
            ]

        return Response(
            WorkspaceFileSerializer(file_list, many=True).data,
            status=status.HTTP_200_OK,
        )

    @transaction.atomic
    def post(self, request, workspace_id):
        membership = get_workspace_membership(request.user, workspace_id)
        serializer = WorkspaceFileUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        uploaded_file = serializer.validated_data["file"]
        raw_custom_name = serializer.validated_data.get("name", "").strip()
        base_name = raw_custom_name or uploaded_file.name
        clean_name = base_name.replace("\\", "/").split("/")[-1].strip()[:255]
        if not clean_name:
            clean_name = uploaded_file.name.replace("\\", "/").split("/")[-1][:255]

        file_bytes = uploaded_file.read()

        workspace_file = WorkspaceFile.objects.create(
            workspace=membership.workspace,
            uploaded_by=request.user,
            name=clean_name,
            file_data=file_bytes,
            content_type=uploaded_file.content_type or "application/octet-stream",
            size_bytes=len(file_bytes),
        )

        ActivityLog.objects.create(
            workspace=membership.workspace,
            actor=request.user,
            action="workspace.file_uploaded",
            target_type="file",
            target_id=str(workspace_file.id),
            summary=f'Uploaded document "{workspace_file.name}"',
            metadata={"size_bytes": workspace_file.size_bytes},
        )

        actor_name = get_actor_display_name(request.user)
        recipients = [
            m.user
            for m in WorkspaceMembership.objects.filter(
                workspace=membership.workspace,
                status=WorkspaceMembership.Status.ACTIVE,
            ).select_related("user")
        ]
        if recipients:
            create_bulk_notifications(
                recipients=recipients,
                actor=request.user,
                workspace=membership.workspace,
                category=Notification.Category.PROJECT,
                notification_type=Notification.NotificationType.WORKSPACE_FILE_UPLOADED,
                priority=Notification.Priority.LOW,
                title="New File Uploaded",
                message=(
                    f'{actor_name} uploaded "{workspace_file.name}" '
                    f'to {membership.workspace.name}.'
                ),
                target_url=f"/work-space/{membership.workspace_id}/files",
                data={
                    "file_id": workspace_file.id,
                    "file_name": workspace_file.name,
                },
            )

        return Response(
            WorkspaceFileSerializer(workspace_file).data,
            status=status.HTTP_201_CREATED,
        )


class WorkspaceFileDetailView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def delete(self, request, workspace_id, file_id):
        membership = get_workspace_membership(request.user, workspace_id)
        workspace_file = get_object_or_404(
            WorkspaceFile.objects.select_related("uploaded_by").defer("file_data"),
            id=file_id,
            workspace=membership.workspace,
        )

        if (
            membership.role != WorkspaceMembership.Role.MANAGER
            and workspace_file.uploaded_by_id != request.user.id
        ):
            raise PermissionDenied("You can only delete files you uploaded.")

        file_name = workspace_file.name
        file_id_str = str(workspace_file.id)
        workspace_file.delete()

        ActivityLog.objects.create(
            workspace=membership.workspace,
            actor=request.user,
            action="workspace.file_deleted",
            target_type="file",
            target_id=file_id_str,
            summary=f'Removed document "{file_name}"',
        )

        return Response(status=status.HTTP_204_NO_CONTENT)


class WorkspaceFileDownloadView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, workspace_id, file_id):
        membership = get_workspace_membership(request.user, workspace_id)
        workspace_file = get_object_or_404(
            WorkspaceFile,
            id=file_id,
            workspace=membership.workspace,
        )

        if not workspace_file.file_data:
            raise ValidationError({"file": "File content is unavailable."})

        return FileResponse(
            BytesIO(bytes(workspace_file.file_data)),
            as_attachment=True,
            filename=workspace_file.name,
            content_type=workspace_file.content_type or "application/octet-stream",
        )