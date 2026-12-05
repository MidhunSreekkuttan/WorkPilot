from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone

from activity.models import ActivityLog
from notifications.models import Notification
from notifications.realtime import emit_realtime_batch, emit_realtime_event, is_realtime_enabled, to_json_safe
from notifications.services import get_actor_display_name, get_unread_notification_count

from .dashboard_serializers import WorkspaceDashboardSerializer
from .dashboard_views import _get_dashboard_workspaces_queryset
from .models import WorkspaceInvitation, WorkspaceMembership
from .serializers import WorkspaceInvitationSerializer, WorkspaceMemberSerializer

User = get_user_model()


def get_workspace_manager_user_ids(workspace):
    """Return string user IDs for all active managers of a workspace."""
    return [
        str(uid)
        for uid in WorkspaceMembership.objects.filter(
            workspace=workspace,
            status=WorkspaceMembership.Status.ACTIVE,
            role=WorkspaceMembership.Role.MANAGER,
        ).values_list("user_id", flat=True)
    ]


def get_workspace_member_user_ids(workspace):
    """Return string user IDs for all active members of a workspace."""
    return [
        str(uid)
        for uid in WorkspaceMembership.objects.filter(
            workspace=workspace,
            status=WorkspaceMembership.Status.ACTIVE,
        ).values_list("user_id", flat=True)
    ]


def build_workspace_basic_summary(workspace, role=None):
    return {
        "id": str(workspace.id),
        "name": workspace.name,
        "slug": workspace.slug,
        "code": workspace.slug,
        "description": workspace.description,
        "subtitle": workspace.description,
        "avatar_color": workspace.avatar_color,
        "role": role,
        "created_at": workspace.created_at.isoformat() if workspace.created_at else None,
    }


def build_workspace_summary_for_user(workspace, user, role=None):
    """Build a dashboard-compatible workspace summary tailored to a member user."""
    ws_obj = (
        _get_dashboard_workspaces_queryset(user)
        .filter(id=workspace.id)
        .first()
    )
    if ws_obj is None:
        return build_workspace_basic_summary(workspace, role=role)

    data = to_json_safe(WorkspaceDashboardSerializer(ws_obj).data)
    data["slug"] = ws_obj.slug
    data["description"] = ws_obj.description
    data["project_count"] = data.get("projects_count", 0)
    data["created_at"] = ws_obj.created_at.isoformat() if ws_obj.created_at else None
    if role:
        data["role"] = role
    return data


def serialize_my_workspace_invitation(invitation):
    invited_by_name = (
        get_actor_display_name(invitation.invited_by)
        if invitation.invited_by
        else "Workspace Manager"
    )
    return {
        "id": str(invitation.id),
        "workspace_id": str(invitation.workspace_id),
        "workspace_name": invitation.workspace.name,
        "workspace_avatar_color": invitation.workspace.avatar_color,
        "role": invitation.role,
        "status": invitation.status,
        "invited_by_id": str(invitation.invited_by_id) if invitation.invited_by_id else None,
        "invited_by_name": invited_by_name,
        "expires_at": invitation.expires_at.isoformat() if invitation.expires_at else None,
        "created_at": invitation.created_at.isoformat() if invitation.created_at else None,
    }


def _mark_workspace_invite_notifications_read(user, invitation_id):
    now = timezone.now()
    inv_id_str = str(invitation_id)
    unread_invite_notifs = Notification.objects.filter(
        recipient=user,
        notification_type=Notification.NotificationType.WORKSPACE_INVITE_RECEIVED,
        is_read=False,
        read_at__isnull=True,
    )
    matching_ids = [
        notif.id
        for notif in unread_invite_notifs
        if str((notif.data or {}).get("invitation_id") or "") == inv_id_str
    ]
    if not matching_ids:
        return

    Notification.objects.filter(id__in=matching_ids).update(
        is_read=True,
        read_at=now,
    )
    user_id_raw = user.id
    user_id_str = str(user_id_raw)
    read_at_iso = now.isoformat()

    def _emit_read():
        if not is_realtime_enabled():
            return
        emit_realtime_event(
            event="notification:read",
            user_ids=[user_id_str],
            payload={
                "notification_id": matching_ids[0] if len(matching_ids) == 1 else None,
                "notification_ids": matching_ids,
                "read_at": read_at_iso,
                "unread_count": get_unread_notification_count(user_id_raw),
            },
            on_commit=False,
        )

    transaction.on_commit(_emit_read)


def emit_workspace_invitation_created(
    *, workspace, invitation, invited_user, actor, revoked_invitation_ids=None
):
    if not is_realtime_enabled():
        return

    manager_ids = get_workspace_manager_user_ids(workspace)
    actor_id_str = str(actor.id)
    target_manager_ids = list(dict.fromkeys([*manager_ids, actor_id_str]))
    invitation_data = to_json_safe(WorkspaceInvitationSerializer(invitation).data)
    my_invitation_data = to_json_safe(serialize_my_workspace_invitation(invitation))
    workspace_summary = build_workspace_basic_summary(workspace)
    revoked_ids = [str(rid) for rid in (revoked_invitation_ids or [])]

    base_payload = {
        "workspace_id": str(workspace.id),
        "workspace": workspace_summary,
        "invitation_id": str(invitation.id),
        "invitation": invitation_data,
        "status": invitation.status,
        "invited_user_id": str(invited_user.id) if invited_user else None,
        "invited_email": invitation.email,
        "invited_by_id": actor_id_str,
        "revoked_invitation_ids": revoked_ids,
    }

    dispatches = [
        {
            "userIds": target_manager_ids,
            "event": "workspace:invitation_created",
            "payload": base_payload,
        }
    ]
    if invited_user and str(invited_user.id) not in target_manager_ids:
        dispatches.append(
            {
                "userIds": [str(invited_user.id)],
                "event": "workspace:invitation_created",
                "payload": {
                    **base_payload,
                    "my_invitation": my_invitation_data,
                },
            }
        )

    emit_realtime_batch(dispatches, on_commit=True)


@transaction.atomic
def accept_workspace_invitation_record(*, invitation, user, existing_membership=None):
    """Accept a pending workspace invitation, activate membership, and emit realtime events."""
    now = timezone.now()
    if existing_membership is None:
        membership = WorkspaceMembership.objects.create(
            workspace=invitation.workspace,
            user=user,
            role=invitation.role,
            status=WorkspaceMembership.Status.ACTIVE,
        )
    else:
        existing_membership.status = WorkspaceMembership.Status.ACTIVE
        existing_membership.role = invitation.role
        existing_membership.joined_at = now
        existing_membership.save(update_fields=["status", "role", "joined_at"])
        membership = existing_membership

    invitation.status = WorkspaceInvitation.Status.ACCEPTED
    invitation.accepted_at = now
    invitation.save(update_fields=["status", "accepted_at"])

    actor_name = get_actor_display_name(user)
    ActivityLog.objects.create(
        workspace=invitation.workspace,
        actor=user,
        action="workspace.member_joined",
        target_type="member",
        target_id=str(membership.id),
        summary=f"{actor_name} joined the workspace as {membership.role}",
        metadata={"role": membership.role, "invitation_id": str(invitation.id)},
    )

    _mark_workspace_invite_notifications_read(user, invitation.id)

    workspace = invitation.workspace
    workspace_for_accepter = build_workspace_summary_for_user(
        workspace, user, role=membership.role
    )

    if is_realtime_enabled():
        membership_qs_item = (
            WorkspaceMembership.objects.filter(id=membership.id)
            .select_related("user")
            .first()
        )
        member_payload = to_json_safe(
            WorkspaceMemberSerializer(membership_qs_item or membership).data
        )
        workspace_basic = build_workspace_basic_summary(workspace, role=membership.role)

        accepter_id_str = str(user.id)
        invited_by_str = str(invitation.invited_by_id) if invitation.invited_by_id else None
        manager_ids = get_workspace_manager_user_ids(workspace)
        active_member_ids = get_workspace_member_user_ids(workspace)
        observer_ids = [
            uid
            for uid in dict.fromkeys(
                [*manager_ids, *([invited_by_str] if invited_by_str else [])]
            )
            if uid != accepter_id_str
        ]
        teammate_member_ids = [
            uid
            for uid in dict.fromkeys([*active_member_ids, *observer_ids])
            if uid != accepter_id_str
        ]

        dispatches = []
        if observer_ids:
            dispatches.append(
                {
                    "userIds": observer_ids,
                    "event": "workspace:invitation_accepted",
                    "payload": {
                        "workspace_id": str(workspace.id),
                        "workspace": workspace_basic,
                        "invitation_id": str(invitation.id),
                        "status": WorkspaceInvitation.Status.ACCEPTED,
                        "member": member_payload,
                        "invited_user_id": accepter_id_str,
                        "invited_email": invitation.email,
                        "invited_by_id": invited_by_str,
                    },
                }
            )
        if teammate_member_ids:
            dispatches.append(
                {
                    "userIds": teammate_member_ids,
                    "event": "workspace:member_joined",
                    "payload": {
                        "workspace_id": str(workspace.id),
                        "workspace": workspace_basic,
                        "invitation_id": str(invitation.id),
                        "member": member_payload,
                        "user_id": accepter_id_str,
                    },
                }
            )

        dispatches.append(
            {
                "userIds": [accepter_id_str],
                "event": "workspace:invitation_accepted",
                "payload": {
                    "workspace_id": str(workspace.id),
                    "workspace": workspace_for_accepter,
                    "invitation_id": str(invitation.id),
                    "status": WorkspaceInvitation.Status.ACCEPTED,
                    "member": member_payload,
                    "invited_user_id": accepter_id_str,
                    "invited_email": invitation.email,
                    "invited_by_id": invited_by_str,
                },
            }
        )
        dispatches.append(
            {
                "userIds": [accepter_id_str],
                "event": "workspace:member_joined",
                "payload": {
                    "workspace_id": str(workspace.id),
                    "workspace": workspace_for_accepter,
                    "invitation_id": str(invitation.id),
                    "member": member_payload,
                    "user_id": accepter_id_str,
                },
            }
        )
        emit_realtime_batch(dispatches, on_commit=True)

    return membership, workspace_for_accepter


@transaction.atomic
def decline_workspace_invitation_record(*, invitation, user):
    """Decline a pending workspace invitation and notify managers in real time."""
    invitation.status = WorkspaceInvitation.Status.DECLINED
    invitation.save(update_fields=["status"])
    _mark_workspace_invite_notifications_read(user, invitation.id)

    if is_realtime_enabled():
        workspace = invitation.workspace
        manager_ids = get_workspace_manager_user_ids(workspace)
        invited_by_str = str(invitation.invited_by_id) if invitation.invited_by_id else None
        targets = list(
            dict.fromkeys(
                [
                    *manager_ids,
                    *([invited_by_str] if invited_by_str else []),
                    str(user.id),
                ]
            )
        )
        emit_realtime_event(
            event="workspace:invitation_declined",
            user_ids=targets,
            payload={
                "workspace_id": str(workspace.id),
                "workspace": build_workspace_basic_summary(workspace),
                "invitation_id": str(invitation.id),
                "status": WorkspaceInvitation.Status.DECLINED,
                "invited_user_id": str(user.id),
                "invited_email": invitation.email,
                "invited_by_id": invited_by_str,
            },
            on_commit=True,
        )


def emit_workspace_invitation_cancelled(*, workspace, invitation, actor):
    if not is_realtime_enabled():
        return

    manager_ids = get_workspace_manager_user_ids(workspace)
    invited_user = User.objects.filter(
        email__iexact=invitation.email,
        is_active=True,
    ).first()
    invited_by_str = str(invitation.invited_by_id) if invitation.invited_by_id else None
    targets = list(
        dict.fromkeys(
            [
                *manager_ids,
                str(actor.id),
                *([invited_by_str] if invited_by_str else []),
                *([str(invited_user.id)] if invited_user else []),
            ]
        )
    )
    emit_realtime_event(
        event="workspace:invitation_cancelled",
        user_ids=targets,
        payload={
            "workspace_id": str(workspace.id),
            "workspace": build_workspace_basic_summary(workspace),
            "invitation_id": str(invitation.id),
            "status": WorkspaceInvitation.Status.REVOKED,
            "invited_user_id": str(invited_user.id) if invited_user else None,
            "invited_email": invitation.email,
            "invited_by_id": invited_by_str,
        },
        on_commit=True,
    )


def emit_workspace_member_removed(*, workspace, target_user_id, actor_id):
    if not is_realtime_enabled():
        return

    active_member_ids = get_workspace_member_user_ids(workspace)
    targets = list(
        dict.fromkeys([*active_member_ids, str(actor_id), str(target_user_id)])
    )
    emit_realtime_event(
        event="workspace:member_removed",
        user_ids=targets,
        payload={
            "workspace_id": str(workspace.id),
            "user_id": str(target_user_id),
            "removed_by_id": str(actor_id),
        },
        on_commit=True,
    )
