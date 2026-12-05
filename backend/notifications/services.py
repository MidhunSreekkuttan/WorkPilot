from datetime import timedelta
import logging
import re

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone

from backend.emails import send_notification_email
from projects.models import ProjectMembership
from workspaces.models import WorkspaceMembership

from .models import Notification, NotificationPreference
from .realtime import emit_realtime_batch, is_realtime_enabled, to_json_safe
from .serializers import NotificationSerializer

logger = logging.getLogger(__name__)
User = get_user_model()

MENTION_TOKEN_PATTERN = re.compile(
    r"(?<![A-Za-z0-9_.+-])@([A-Za-z0-9_.+-]+(?:@[A-Za-z0-9.-]+\.[A-Za-z]{2,})?)"
)


def get_actor_display_name(user):
    """Return a readable display name for a user."""
    if not user:
        return "Someone"
    return user.get_full_name() or user.email.split("@")[0]


def get_unread_notification_count(user_id):
    """Return the current unread in-app notification count for a user."""
    return Notification.objects.filter(
        recipient_id=user_id,
        is_read=False,
        read_at__isnull=True,
    ).count()


def emit_notifications_new(notifications):
    """Schedule `notification:new` Socket.IO emits after DB commit."""
    if isinstance(notifications, Notification):
        notif_list = [notifications]
    else:
        notif_list = [n for n in (notifications or []) if n is not None]

    if not notif_list:
        return

    serialized_entries = [
        (
            notif.recipient_id,
            str(notif.recipient_id),
            to_json_safe(NotificationSerializer(notif).data),
        )
        for notif in notif_list
    ]
    recipient_pk_list = list({pk for pk, _, _ in serialized_entries})

    def _dispatch():
        if not is_realtime_enabled():
            return

        unread_rows = (
            Notification.objects.filter(
                recipient_id__in=recipient_pk_list,
                is_read=False,
                read_at__isnull=True,
            )
            .values("recipient_id")
            .annotate(total=Count("id"))
            .values_list("recipient_id", "total")
        )
        counts_by_uid = {str(uid): int(total) for uid, total in unread_rows}
        dispatches = [
            {
                "userIds": [recipient_str],
                "event": "notification:new",
                "payload": {
                    "notification": notif_payload,
                    "unread_count": counts_by_uid.get(recipient_str, 0),
                },
            }
            for _, recipient_str, notif_payload in serialized_entries
        ]
        emit_realtime_batch(dispatches, on_commit=False)

    transaction.on_commit(_dispatch)


def get_task_target_url(
    workspace_id,
    project_id,
    task_id,
    *,
    recipient_role=None,
    is_assignee=False,
):
    """Resolve the safest accessible frontend route for a task notification."""
    if recipient_role == WorkspaceMembership.Role.MANAGER:
        return f"/work-space/{workspace_id}/tasks?task={task_id}"
    if is_assignee:
        return f"/work-space/{workspace_id}/my-tasks?task={task_id}"
    if project_id:
        return f"/work-space/{workspace_id}/projects/{project_id}?task={task_id}"
    return f"/work-space/{workspace_id}"


def _build_metadata(data=None, workspace=None, project=None, task=None):
    payload = dict(data or {})
    if workspace and "workspace_id" not in payload:
        payload["workspace_id"] = str(workspace.id)
    if project and "project_id" not in payload:
        payload["project_id"] = str(project.id)
    if task and "task_id" not in payload:
        payload["task_id"] = str(task.id)
    return payload


def _dispatch_high_priority_email(
    *,
    recipient,
    priority,
    title,
    message,
    category,
    target_url,
    cta_label,
    context_label,
):
    if priority != Notification.Priority.HIGH:
        return False

    try:
        return send_notification_email(
            recipient=recipient,
            title=title,
            message=message,
            category=category,
            target_path=target_url or "/work-space",
            cta_label=cta_label,
            context_label=context_label,
        )
    except Exception:
        logger.exception(
            "Failed to send high-priority notification email '%s' to user %s",
            title,
            getattr(recipient, "id", None),
        )
        return False


def _load_preferences_map(users):
    user_ids = [u.pk for u in users if u is not None]
    if not user_ids:
        return {}
    return {
        pref.user_id: pref
        for pref in NotificationPreference.objects.filter(user_id__in=user_ids)
    }


def _get_delivery_flags(pref, *, category, notification_type, priority):
    """Return (should_send_in_app, should_send_email) honoring user preferences."""
    defaults = NotificationPreference.default_values()
    in_app_enabled = pref.in_app_enabled if pref else defaults["in_app_enabled"]
    email_enabled = pref.email_enabled if pref else defaults["email_enabled"]
    low_priority_enabled = (
        pref.low_priority_notifications
        if pref
        else defaults["low_priority_notifications"]
    )
    task_enabled = pref.task_notifications if pref else defaults["task_notifications"]
    deadline_enabled = (
        pref.deadline_reminders if pref else defaults["deadline_reminders"]
    )
    workspace_enabled = (
        pref.workspace_notifications
        if pref
        else defaults["workspace_notifications"]
    )
    project_enabled = (
        pref.project_notifications if pref else defaults["project_notifications"]
    )
    social_enabled = (
        pref.social_notifications if pref else defaults["social_notifications"]
    )

    if priority == Notification.Priority.LOW and not low_priority_enabled:
        return False, False

    if notification_type in (
        Notification.NotificationType.TASK_DEADLINE_SOON,
        Notification.NotificationType.TASK_OVERDUE,
    ):
        if not deadline_enabled:
            return False, False
    elif category == Notification.Category.TASK:
        if not task_enabled:
            return False, False
    elif category == Notification.Category.WORKSPACE:
        if not workspace_enabled:
            return False, False
    elif category == Notification.Category.PROJECT:
        if not project_enabled:
            return False, False
    elif category == Notification.Category.SOCIAL:
        if not social_enabled:
            return False, False

    return bool(in_app_enabled), bool(email_enabled)


def create_notification(
    *,
    recipient,
    actor=None,
    workspace=None,
    project=None,
    task=None,
    category=Notification.Category.TASK,
    notification_type="",
    priority=Notification.Priority.MEDIUM,
    title="",
    message="",
    target_url="",
    data=None,
    send_email=False,
    email_cta_label="Open in WorkPilot",
    email_context_label="",
):
    """
    Create a single in-app notification with self-notification suppression
    and optional non-blocking high-priority email delivery.
    """
    if not recipient or not getattr(recipient, "is_active", True):
        return None

    if actor is not None and recipient.pk == actor.pk:
        return None

    resolved_workspace = workspace
    if resolved_workspace is None and project is not None:
        resolved_workspace = project.workspace
    elif resolved_workspace is None and task is not None and getattr(task, "project_id", None):
        resolved_workspace = task.project.workspace

    resolved_project = project
    if resolved_project is None and task is not None:
        resolved_project = getattr(task, "project", None)

    resolved_type = notification_type or Notification.NotificationType.TASK_STATUS_UPDATED
    pref = _load_preferences_map([recipient]).get(recipient.pk)
    should_in_app, should_email = _get_delivery_flags(
        pref,
        category=category,
        notification_type=resolved_type,
        priority=priority,
    )
    if not should_in_app and not (send_email and should_email and priority == Notification.Priority.HIGH):
        return None

    metadata = _build_metadata(
        data=data,
        workspace=resolved_workspace,
        project=resolved_project,
        task=task,
    )

    notification = None
    if should_in_app:
        notification = Notification.objects.create(
            recipient=recipient,
            actor=actor,
            workspace=resolved_workspace,
            project=resolved_project,
            task=task,
            category=category,
            notification_type=resolved_type,
            kind=resolved_type[:50],
            priority=priority,
            title=title[:200],
            message=message,
            body=message,
            target_url=target_url[:500],
            data=metadata,
        )

    if send_email and should_email:
        _dispatch_high_priority_email(
            recipient=recipient,
            priority=priority,
            title=title[:200],
            message=message,
            category=category,
            target_url=target_url[:500],
            cta_label=email_cta_label,
            context_label=email_context_label,
        )

    if notification is not None:
        emit_notifications_new(notification)

    return notification


def create_bulk_notifications(
    *,
    recipients,
    actor=None,
    workspace=None,
    project=None,
    task=None,
    category=Notification.Category.TASK,
    notification_type="",
    priority=Notification.Priority.MEDIUM,
    title="",
    message="",
    target_url="",
    target_url_resolver=None,
    data=None,
    send_email=False,
    email_cta_label="Open in WorkPilot",
    email_context_label="",
):
    """
    Create deduplicated notifications for multiple recipients in one query,
    skipping the actor cleanly.
    """
    if not recipients:
        return []

    actor_id = actor.pk if actor is not None else None
    unique_recipients = []
    seen_ids = set()

    for user in recipients:
        if not user or not getattr(user, "is_active", True):
            continue
        if actor_id is not None and user.pk == actor_id:
            continue
        if user.pk in seen_ids:
            continue
        seen_ids.add(user.pk)
        unique_recipients.append(user)

    if not unique_recipients:
        return []

    resolved_workspace = workspace
    if resolved_workspace is None and project is not None:
        resolved_workspace = project.workspace
    elif resolved_workspace is None and task is not None and getattr(task, "project_id", None):
        resolved_workspace = task.project.workspace

    resolved_project = project
    if resolved_project is None and task is not None:
        resolved_project = getattr(task, "project", None)

    resolved_type = notification_type or Notification.NotificationType.TASK_STATUS_UPDATED
    pref_map = _load_preferences_map(unique_recipients)
    metadata = _build_metadata(
        data=data,
        workspace=resolved_workspace,
        project=resolved_project,
        task=task,
    )

    records = []
    email_targets = []
    for recipient in unique_recipients:
        should_in_app, should_email = _get_delivery_flags(
            pref_map.get(recipient.pk),
            category=category,
            notification_type=resolved_type,
            priority=priority,
        )
        resolved_url = (
            target_url_resolver(recipient)
            if callable(target_url_resolver)
            else target_url
        ) or ""

        if should_in_app:
            records.append(
                Notification(
                    recipient=recipient,
                    actor=actor,
                    workspace=resolved_workspace,
                    project=resolved_project,
                    task=task,
                    category=category,
                    notification_type=resolved_type,
                    kind=resolved_type[:50],
                    priority=priority,
                    title=title[:200],
                    message=message,
                    body=message,
                    target_url=resolved_url[:500],
                    data=dict(metadata),
                )
            )
        if send_email and should_email and priority == Notification.Priority.HIGH:
            email_targets.append((recipient, resolved_url[:500]))

    created = Notification.objects.bulk_create(records) if records else []

    if created:
        emit_notifications_new(created)

    for recipient, resolved_url in email_targets:
        _dispatch_high_priority_email(
            recipient=recipient,
            priority=priority,
            title=title[:200],
            message=message,
            category=category,
            target_url=resolved_url,
            cta_label=email_cta_label,
            context_label=email_context_label,
        )

    return created


def extract_mentioned_users(content, *, workspace, project):
    """
    Resolve @mentions in comment text against active users who can access the
    task's project (workspace managers and assigned project members).
    """
    if not content or "@" not in content:
        return []

    project_member_ids = ProjectMembership.objects.filter(
        project=project,
        membership__status=WorkspaceMembership.Status.ACTIVE,
    ).values_list("membership_id", flat=True)

    candidate_memberships = (
        WorkspaceMembership.objects.filter(
            workspace=workspace,
            status=WorkspaceMembership.Status.ACTIVE,
        )
        .filter(
            Q(role=WorkspaceMembership.Role.MANAGER)
            | Q(id__in=project_member_ids)
        )
        .select_related("user")
    )

    lower_content = content.lower()
    raw_tokens = {token.lower() for token in MENTION_TOKEN_PATTERN.findall(content)}

    mentioned_users = []
    seen_user_ids = set()

    for membership in candidate_memberships:
        user = membership.user
        if not user or user.id in seen_user_ids:
            continue

        email_lower = (user.email or "").lower()
        local_part = email_lower.split("@")[0] if "@" in email_lower else email_lower
        first_name = (user.first_name or "").strip().lower()
        full_name = (user.get_full_name() or "").strip().lower()
        compact_name = re.sub(r"\s+", "", full_name)
        dotted_name = re.sub(r"\s+", ".", full_name)
        underscored_name = re.sub(r"\s+", "_", full_name)

        matched = False
        if full_name and f"@{full_name}" in lower_content:
            matched = True
        else:
            candidate_handles = {
                handle
                for handle in (
                    email_lower,
                    local_part,
                    first_name,
                    compact_name,
                    dotted_name,
                    underscored_name,
                )
                if handle
            }
            if raw_tokens & candidate_handles:
                matched = True

        if matched:
            seen_user_ids.add(user.id)
            mentioned_users.append(user)

    return mentioned_users


def notify_offline_chat_message(*, conversation, message_obj, sender, recipient):
    """
    Create or fold an in-app social notification when a recipient is offline
    and receives a direct chat message.
    """
    if not recipient or not getattr(recipient, "is_active", True):
        return None
    if sender is not None and recipient.pk == sender.pk:
        return None

    pref = _load_preferences_map([recipient]).get(recipient.pk)
    should_in_app, _ = _get_delivery_flags(
        pref,
        category=Notification.Category.SOCIAL,
        notification_type=Notification.NotificationType.CHAT_MESSAGE_RECEIVED,
        priority=Notification.Priority.MEDIUM,
    )
    if not should_in_app:
        return None

    actor_name = get_actor_display_name(sender)
    raw_content = " ".join((message_obj.content or "").split())
    preview = raw_content[:80] + ("..." if len(raw_content) > 80 else "")
    target_url = f"/chats?user={sender.id}&conversation={conversation.id}"
    recent_cutoff = timezone.now() - timedelta(minutes=15)

    unread_existing = Notification.objects.filter(
        recipient=recipient,
        actor=sender,
        notification_type=Notification.NotificationType.CHAT_MESSAGE_RECEIVED,
        is_read=False,
        read_at__isnull=True,
        created_at__gte=recent_cutoff,
    ).order_by("-created_at")

    for existing in unread_existing:
        if (existing.data or {}).get("conversation_id") == str(conversation.id):
            streak = int((existing.data or {}).get("unread_streak") or 1) + 1
            body_text = f'"{preview}"' if preview else "Sent you a message."
            existing.title = f"{streak} new messages from {actor_name}"
            existing.message = body_text
            existing.body = body_text
            existing.target_url = target_url
            existing.data = {
                **(existing.data or {}),
                "conversation_id": str(conversation.id),
                "last_message_id": str(message_obj.id),
                "unread_streak": streak,
            }
            existing.save(
                update_fields=["title", "message", "body", "target_url", "data"]
            )
            emit_notifications_new(existing)
            return existing

    return create_notification(
        recipient=recipient,
        actor=sender,
        category=Notification.Category.SOCIAL,
        notification_type=Notification.NotificationType.CHAT_MESSAGE_RECEIVED,
        priority=Notification.Priority.MEDIUM,
        title=f"New message from {actor_name}",
        message=f'"{preview}"' if preview else "Sent you a message.",
        target_url=target_url,
        data={
            "conversation_id": str(conversation.id),
            "last_message_id": str(message_obj.id),
            "unread_streak": 1,
        },
    )


