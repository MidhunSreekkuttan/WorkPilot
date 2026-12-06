from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from workspaces.models import WorkspaceMembership

from .models import (
    ProjectConversation,
    ProjectDiscussionReadState,
    ProjectMessage,
)


def get_project_authorized_memberships(project):
    """
    Return all active WorkspaceMembership records authorized to access
    this project's discussion: active workspace managers and active
    members explicitly assigned to this project.
    """
    assigned_membership_ids = set(
        project.memberships.values_list("membership_id", flat=True)
    )

    memberships = list(
        WorkspaceMembership.objects.select_related("user")
        .filter(
            workspace=project.workspace,
            status=WorkspaceMembership.Status.ACTIVE,
            user__is_active=True,
        )
        .filter(
            Q(role=WorkspaceMembership.Role.MANAGER)
            | Q(id__in=assigned_membership_ids)
        )
        .distinct()
    )

    memberships.sort(
        key=lambda m: (
            0 if m.role == WorkspaceMembership.Role.MANAGER else 1,
            (m.user.get_full_name() or m.user.email).lower(),
            str(m.user_id),
        )
    )
    return memberships, assigned_membership_ids


def get_project_authorized_user_ids(project):
    memberships, _ = get_project_authorized_memberships(project)
    return [str(m.user_id) for m in memberships]


def get_project_membership_map_by_user_id(project):
    """Map all active workspace user IDs to their WorkspaceMembership for message metadata."""
    rows = WorkspaceMembership.objects.select_related("user").filter(
        workspace=project.workspace,
        status=WorkspaceMembership.Status.ACTIVE,
    )
    return {str(row.user_id): row for row in rows}


def get_or_create_project_discussion(project):
    return ProjectConversation.get_or_create_for_project(project)


def get_project_discussion_unread_count(conversation, user):
    if not conversation or not user:
        return 0

    state = (
        ProjectDiscussionReadState.objects.filter(
            conversation=conversation,
            user=user,
        )
        .select_related("last_read_message")
        .first()
    )

    unread_qs = conversation.messages.exclude(sender=user)
    if state:
        if state.last_read_message_id and state.last_read_message:
            cursor_ts = state.last_read_message.created_at
            cursor_id = state.last_read_message.id
            unread_qs = unread_qs.filter(
                Q(created_at__gt=cursor_ts)
                | Q(created_at=cursor_ts, id__gt=cursor_id)
            )
        elif state.last_read_at:
            unread_qs = unread_qs.filter(created_at__gt=state.last_read_at)

    return unread_qs.count()


def get_project_read_states(conversation, authorized_user_ids=None):
    qs = ProjectDiscussionReadState.objects.filter(
        conversation=conversation,
        user__is_active=True,
    ).select_related("user", "last_read_message")

    if authorized_user_ids is not None:
        qs = qs.filter(user_id__in=authorized_user_ids)

    return list(qs.order_by("-last_read_at", "-updated_at"))


def mark_project_discussion_read(conversation, user, *, message_id=None):
    """
    Monotonically advance a participant's read cursor in a project discussion.
    Never moves the cursor backwards if an older message ID is reported late.
    """
    target_msg = None
    if message_id is not None:
        target_msg = conversation.messages.filter(id=message_id).first()
        if not target_msg:
            raise ValueError("Message does not belong to this project discussion.")
    else:
        target_msg = conversation.messages.order_by("-created_at", "-id").first()

    with transaction.atomic():
        read_state, _ = ProjectDiscussionReadState.objects.select_for_update().get_or_create(
            conversation=conversation,
            user=user,
        )

        if target_msg is None:
            if read_state.last_read_at is None:
                read_state.last_read_at = timezone.now()
                read_state.save(update_fields=["last_read_at", "updated_at"])
            return read_state, False

        should_advance = False
        if read_state.last_read_message_id and read_state.last_read_message:
            current_key = (
                read_state.last_read_message.created_at,
                str(read_state.last_read_message.id),
            )
            target_key = (target_msg.created_at, str(target_msg.id))
            should_advance = target_key > current_key
        elif read_state.last_read_at is not None:
            should_advance = target_msg.created_at >= read_state.last_read_at
        else:
            should_advance = True

        if should_advance:
            read_state.last_read_message = target_msg
            read_state.last_read_at = target_msg.created_at
            read_state.save(
                update_fields=["last_read_message", "last_read_at", "updated_at"]
            )
            return read_state, True

        return read_state, False


def create_project_discussion_message(
    conversation,
    sender,
    content="",
    *,
    attachment=None,
):
    with transaction.atomic():
        msg = ProjectMessage.objects.create(
            conversation=conversation,
            sender=sender,
            content=content or "",
            attachment=attachment,
            attachment_name=attachment.name if attachment else "",
        )
        conversation.last_message_at = msg.created_at
        conversation.save(update_fields=["last_message_at", "updated_at"])

    # Advance sender's own cursor outside or right after save cleanly.
    mark_project_discussion_read(conversation, sender, message_id=msg.id)
    return msg
