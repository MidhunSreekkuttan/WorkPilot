import logging
import re

from django.contrib.auth import get_user_model
from django.db.models import Q

from backend.emails import send_notification_email
from projects.models import ProjectMembership
from workspaces.models import WorkspaceMembership

from .models import Notification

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
    metadata = _build_metadata(
        data=data,
        workspace=resolved_workspace,
        project=resolved_project,
        task=task,
    )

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

    if send_email:
        _dispatch_high_priority_email(
            recipient=recipient,
            priority=priority,
            title=notification.title,
            message=notification.message,
            category=notification.category,
            target_url=notification.target_url,
            cta_label=email_cta_label,
            context_label=email_context_label,
        )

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
    metadata = _build_metadata(
        data=data,
        workspace=resolved_workspace,
        project=resolved_project,
        task=task,
    )

    records = []
    for recipient in unique_recipients:
        resolved_url = (
            target_url_resolver(recipient)
            if callable(target_url_resolver)
            else target_url
        ) or ""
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

    created = Notification.objects.bulk_create(records)

    if send_email and priority == Notification.Priority.HIGH:
        for notification in created:
            _dispatch_high_priority_email(
                recipient=notification.recipient,
                priority=priority,
                title=notification.title,
                message=notification.message,
                category=notification.category,
                target_url=notification.target_url,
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

