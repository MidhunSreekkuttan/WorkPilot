import hashlib
import hmac
import os

from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from friends.models import Friendship
from notifications.models import Notification
from notifications.realtime import emit_realtime_event, is_realtime_enabled
from notifications.services import get_unread_notification_count
from workspaces.models import WorkspaceMembership

from .models import Message


def get_internal_auth_token():
    """Derive a shared HMAC signature used by the internal Node Socket.io server."""
    raw_secret = (
        getattr(settings, "NODE_INTERNAL_SECRET", "")
        or os.getenv("NODE_INTERNAL_SECRET")
        or getattr(settings, "SECRET_KEY", "")
        or "workpilot-dev-internal-secret"
    )
    return hmac.new(
        str(raw_secret).encode("utf-8"),
        b"workpilot-node-internal",
        hashlib.sha256,
    ).hexdigest()


def verify_internal_node_request(request):
    """Validate that an incoming internal flag came from the trusted Node service."""
    provided = request.headers.get("X-WorkPilot-Internal-Auth", "").strip()
    if not provided:
        return False
    return hmac.compare_digest(provided, get_internal_auth_token())


def can_users_chat(user_a, user_b):
    """Allow direct chats between friends or active shared-workspace teammates."""
    if not user_a or not user_b:
        return False
    if not getattr(user_a, "is_active", True) or not getattr(user_b, "is_active", True):
        return False
    if user_a.id == user_b.id:
        return False

    if Friendship.are_friends(user_a, user_b):
        return True

    user_a_workspaces = WorkspaceMembership.objects.filter(
        user=user_a,
        status=WorkspaceMembership.Status.ACTIVE,
    ).values_list("workspace_id", flat=True)

    return WorkspaceMembership.objects.filter(
        user=user_b,
        status=WorkspaceMembership.Status.ACTIVE,
        workspace_id__in=user_a_workspaces,
    ).exists()


def get_user_chat_context(current_user, other_users):
    """Preload friend flags and shared workspaces for a set of chat participants."""
    unique_ids = []
    seen = set()
    for user in other_users:
        if user is not None and user.id not in seen:
            seen.add(user.id)
            unique_ids.append(user.id)

    if not unique_ids:
        return {
            "current_user_id": current_user.id,
            "friend_ids": set(),
            "shared_workspaces": {},
        }

    friend_pairs = Friendship.objects.filter(
        Q(user1=current_user, user2_id__in=unique_ids)
        | Q(user2=current_user, user1_id__in=unique_ids)
    ).values_list("user1_id", "user2_id")

    friend_ids = {
        u2 if u1 == current_user.id else u1 for u1, u2 in friend_pairs
    }

    memberships = list(
        WorkspaceMembership.objects.filter(
            user_id__in=[current_user.id, *unique_ids],
            status=WorkspaceMembership.Status.ACTIVE,
        ).select_related("workspace")
    )

    current_workspaces = {
        m.workspace_id: m.workspace
        for m in memberships
        if m.user_id == current_user.id
    }
    shared_workspaces = {uid: [] for uid in unique_ids}
    seen_ws = {uid: set() for uid in unique_ids}
    for m in memberships:
        if m.user_id == current_user.id or m.user_id not in shared_workspaces:
            continue
        if m.workspace_id in current_workspaces and m.workspace_id not in seen_ws[m.user_id]:
            ws = current_workspaces[m.workspace_id]
            seen_ws[m.user_id].add(ws.id)
            shared_workspaces[m.user_id].append(
                {
                    "id": str(ws.id),
                    "name": ws.name,
                    "avatar_color": ws.avatar_color,
                }
            )

    return {
        "current_user_id": current_user.id,
        "friend_ids": friend_ids,
        "shared_workspaces": shared_workspaces,
    }


def mark_conversation_messages_read(conversation, reader, message_ids=None):
    """Mark unread incoming messages and folded chat notifications as read."""
    qs = Message.objects.filter(
        conversation=conversation,
        is_read=False,
    ).exclude(sender=reader)

    if message_ids:
        qs = qs.filter(id__in=message_ids)

    target_ids = [str(mid) for mid in qs.values_list("id", flat=True)]
    now = timezone.now()

    if target_ids:
        Message.objects.filter(id__in=target_ids).update(is_read=True, read_at=now)

    other_user = conversation.get_other_participant(reader)
    if other_user is not None:
        unread_chat_notifs = Notification.objects.filter(
            recipient=reader,
            actor=other_user,
            notification_type=Notification.NotificationType.CHAT_MESSAGE_RECEIVED,
            is_read=False,
        )
        matching_notif_ids = [
            notif.id
            for notif in unread_chat_notifs
            if (notif.data or {}).get("conversation_id") in (None, str(conversation.id))
        ]
        if matching_notif_ids:
            Notification.objects.filter(id__in=matching_notif_ids).update(
                is_read=True,
                read_at=now,
            )
            reader_id_raw = reader.id
            reader_id_str = str(reader_id_raw)
            read_at_iso = now.isoformat()

            def _emit_chat_notifs_read():
                if not is_realtime_enabled():
                    return
                emit_realtime_event(
                    event="notification:read",
                    user_ids=[reader_id_str],
                    payload={
                        "notification_id": (
                            matching_notif_ids[0]
                            if len(matching_notif_ids) == 1
                            else None
                        ),
                        "notification_ids": matching_notif_ids,
                        "read_at": read_at_iso,
                        "unread_count": get_unread_notification_count(reader_id_raw),
                    },
                    on_commit=False,
                )

            transaction.on_commit(_emit_chat_notifs_read)

    return target_ids, now if target_ids else None

