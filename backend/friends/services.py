import uuid

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from backend.emails import send_friend_request_email
from notifications.models import Notification
from notifications.realtime import (
    emit_realtime_batch,
    emit_realtime_event,
    is_realtime_enabled,
    to_json_safe,
)
from notifications.services import create_notification, get_actor_display_name
from workspaces.models import WorkspaceMembership

from .models import FriendRequest, Friendship
from .serializers import (
    FriendRequestSerializer,
    FriendUserProfileSerializer,
    build_user_relationship_context,
)

User = get_user_model()


def are_friends(user_a, user_b):
    return Friendship.are_friends(user_a, user_b)


def get_friends_queryset(user):
    return Friendship.get_friends_queryset(user)


def get_user_workspace_ids(user):
    """Return active workspace IDs for a given user."""
    if not user:
        return []
    return list(
        WorkspaceMembership.objects.filter(
            user=user,
            status=WorkspaceMembership.Status.ACTIVE,
        ).values_list("workspace_id", flat=True)
    )


def users_share_workspace(user_a, user_b):
    """Return True when both users hold active memberships in at least one common workspace."""
    workspace_ids = get_user_workspace_ids(user_a)
    if not workspace_ids or not user_b:
        return False
    return WorkspaceMembership.objects.filter(
        user=user_b,
        workspace_id__in=workspace_ids,
        status=WorkspaceMembership.Status.ACTIVE,
    ).exists()


def get_discover_candidates_queryset(*, user):
    """Return active non-friend users sharing at least one workspace with `user`."""
    workspace_ids = get_user_workspace_ids(user)
    if not workspace_ids:
        return User.objects.none()

    existing_pairs = Friendship.objects.filter(
        Q(user1=user) | Q(user2=user)
    ).values_list("user1_id", "user2_id")
    excluded_ids = {user.id}
    for u1_id, u2_id in existing_pairs:
        excluded_ids.add(u2_id if u1_id == user.id else u1_id)

    return (
        User.objects.filter(
            is_active=True,
            workspace_memberships__workspace_id__in=workspace_ids,
            workspace_memberships__status=WorkspaceMembership.Status.ACTIVE,
        )
        .exclude(id__in=excluded_ids)
        .distinct()
    )


def get_relationship_status(current_user, target_user):
    return Friendship.get_relationship_status(current_user, target_user)


def _serialize_friend_actor(user):
    return {
        "id": str(user.id),
        "username": (user.email or "").split("@")[0],
        "full_name": get_actor_display_name(user),
        "email": user.email,
        "avatar_url": user.avatar_url or "",
    }


def _emit_friend_request_created(friend_request):
    if not is_realtime_enabled():
        return
    sender = friend_request.sender
    receiver = friend_request.receiver
    receiver_ctx = build_user_relationship_context(receiver, [sender, receiver])
    sender_ctx = build_user_relationship_context(sender, [sender, receiver])
    received_payload = to_json_safe(
        FriendRequestSerializer(friend_request, context=receiver_ctx).data
    )
    sent_payload = to_json_safe(
        FriendRequestSerializer(friend_request, context=sender_ctx).data
    )
    emit_realtime_batch(
        [
            {
                "userIds": [str(receiver.id)],
                "event": "friend_request:received",
                "payload": received_payload,
            },
            {
                "userIds": [str(sender.id)],
                "event": "friend_request:sent",
                "payload": sent_payload,
            },
        ],
        on_commit=True,
    )


def _emit_friend_request_accepted(
    *, friend_request, accepted_by, auto_accepted=False
):
    if not is_realtime_enabled():
        return
    sender = friend_request.sender
    receiver = friend_request.receiver
    sender_ctx = build_user_relationship_context(sender, [receiver])
    receiver_ctx = build_user_relationship_context(receiver, [sender])

    friend_for_sender = to_json_safe(
        FriendUserProfileSerializer(receiver, context=sender_ctx).data
    )
    friend_for_receiver = to_json_safe(
        FriendUserProfileSerializer(sender, context=receiver_ctx).data
    )
    accepted_by_summary = _serialize_friend_actor(accepted_by)
    request_id_str = str(friend_request.id)

    emit_realtime_batch(
        [
            {
                "userIds": [str(sender.id)],
                "event": "friend_request:accepted",
                "payload": {
                    "request_id": request_id_str,
                    "friend": friend_for_sender,
                    "accepted_by": accepted_by_summary,
                    "auto_accepted": bool(auto_accepted),
                },
            },
            {
                "userIds": [str(receiver.id)],
                "event": "friend_request:accepted",
                "payload": {
                    "request_id": request_id_str,
                    "friend": friend_for_receiver,
                    "accepted_by": accepted_by_summary,
                    "auto_accepted": bool(auto_accepted),
                },
            },
        ],
        on_commit=True,
    )


def resolve_target_user_with_source(data):
    """
    Resolve an active target user and indicate whether lookup used `receiver_id`
    (returns `(user, via_receiver_id)`).
    """
    if not isinstance(data, dict):
        raise ValidationError({"receiver_id": "Target user identifier is required."})

    receiver_id = data.get("receiver_id")
    if receiver_id:
        try:
            parsed_id = uuid.UUID(str(receiver_id).strip())
        except (ValueError, TypeError):
            raise ValidationError({"receiver_id": "Invalid user ID format."})
        user = User.objects.filter(id=parsed_id, is_active=True).first()
        if not user:
            raise NotFound("Target user not found.")
        return user, True

    raw_identifier = (
        data.get("email") or data.get("username") or data.get("identifier") or ""
    )
    cleaned = str(raw_identifier).strip().lstrip("@").lower()
    if not cleaned:
        raise ValidationError(
            {"receiver_id": "Provide a user ID, email address, or username."}
        )

    exact_email = User.objects.filter(email__iexact=cleaned, is_active=True).first()
    if exact_email:
        return exact_email, False

    handle_matches = list(
        User.objects.filter(
            email__istartswith=f"{cleaned}@",
            is_active=True,
        )[:2]
    )
    if len(handle_matches) == 1:
        return handle_matches[0], False
    if len(handle_matches) > 1:
        raise ValidationError(
            {
                "identifier": (
                    "Multiple accounts match that username handle. "
                    "Please enter their full email address."
                )
            }
        )

    raise NotFound("No active WorkPilot user matches that email or username.")


def resolve_target_user(data):
    """Resolve an active target user by receiver_id, email, username handle, or identifier."""
    user, _via_receiver_id = resolve_target_user_with_source(data)
    return user


@transaction.atomic
def send_friend_request(*, sender, receiver, require_shared_workspace=False):
    """
    Create a pending friend request or auto-accept if a reverse pending
    request already exists from receiver to sender.
    """
    if not receiver or not receiver.is_active:
        raise ValidationError({"receiver": "Target user account is inactive."})

    if sender.id == receiver.id:
        raise ValidationError(
            {"receiver": "You cannot send a friend request to yourself."}
        )

    if require_shared_workspace and not users_share_workspace(sender, receiver):
        raise PermissionDenied(
            "You can only add teammates from shared workspaces directly. "
            "Use their email or username to send a friend request."
        )

    if Friendship.are_friends(sender, receiver):
        raise ValidationError(
            {"detail": "You are already connected with this user."}
        )

    existing_outgoing = FriendRequest.objects.filter(
        sender=sender,
        receiver=receiver,
        status=FriendRequest.Status.PENDING,
    ).first()
    if existing_outgoing:
        return existing_outgoing, {
            "created": False,
            "auto_accepted": False,
            "already_pending": True,
        }

    existing_incoming = (
        FriendRequest.objects.filter(
            sender=receiver,
            receiver=sender,
            status=FriendRequest.Status.PENDING,
        )
        .select_related("sender", "receiver")
        .first()
    )
    if existing_incoming:
        existing_incoming.status = FriendRequest.Status.ACCEPTED
        existing_incoming.responded_at = timezone.now()
        existing_incoming.save(update_fields=["status", "responded_at"])
        Friendship.ensure_friendship(sender, receiver)

        actor_name = get_actor_display_name(sender)
        create_notification(
            recipient=receiver,
            actor=sender,
            workspace=None,
            category=Notification.Category.SOCIAL,
            notification_type=Notification.NotificationType.FRIEND_REQUEST_ACCEPTED,
            priority=Notification.Priority.MEDIUM,
            title="Friend Request Accepted",
            message=f"{actor_name} accepted your friend request.",
            target_url="/friends",
            data={"friend_id": str(sender.id), "request_id": str(existing_incoming.id)},
        )
        _emit_friend_request_accepted(
            friend_request=existing_incoming,
            accepted_by=sender,
            auto_accepted=True,
        )
        return existing_incoming, {
            "created": False,
            "auto_accepted": True,
            "already_pending": False,
        }

    friend_request = FriendRequest.objects.create(
        sender=sender,
        receiver=receiver,
        status=FriendRequest.Status.PENDING,
    )

    actor_name = get_actor_display_name(sender)
    create_notification(
        recipient=receiver,
        actor=sender,
        workspace=None,
        category=Notification.Category.SOCIAL,
        notification_type=Notification.NotificationType.FRIEND_REQUEST_RECEIVED,
        priority=Notification.Priority.MEDIUM,
        title="New Friend Request",
        message=f"{actor_name} sent you a friend request.",
        target_url="/friends?tab=requests",
        data={"sender_id": str(sender.id), "request_id": str(friend_request.id)},
    )
    _emit_friend_request_created(friend_request)
    send_friend_request_email(sender=sender, receiver=receiver)

    return friend_request, {
        "created": True,
        "auto_accepted": False,
        "already_pending": False,
    }


@transaction.atomic
def accept_friend_request(*, request_id, actor):
    friend_request = get_object_or_404(
        FriendRequest.objects.select_related("sender", "receiver"),
        id=request_id,
    )
    if friend_request.receiver_id != actor.id:
        raise PermissionDenied("Only the recipient can accept this friend request.")
    if friend_request.status != FriendRequest.Status.PENDING:
        raise ValidationError({"detail": "This friend request is no longer pending."})

    friend_request.status = FriendRequest.Status.ACCEPTED
    friend_request.responded_at = timezone.now()
    friend_request.save(update_fields=["status", "responded_at"])

    Friendship.ensure_friendship(friend_request.sender, friend_request.receiver)

    actor_name = get_actor_display_name(actor)
    create_notification(
        recipient=friend_request.sender,
        actor=actor,
        workspace=None,
        category=Notification.Category.SOCIAL,
        notification_type=Notification.NotificationType.FRIEND_REQUEST_ACCEPTED,
        priority=Notification.Priority.MEDIUM,
        title="Friend Request Accepted",
        message=f"{actor_name} accepted your friend request.",
        target_url="/friends",
        data={"friend_id": str(actor.id), "request_id": str(friend_request.id)},
    )
    _emit_friend_request_accepted(
        friend_request=friend_request,
        accepted_by=actor,
        auto_accepted=False,
    )
    return friend_request


@transaction.atomic
def decline_friend_request(*, request_id, actor):
    friend_request = get_object_or_404(
        FriendRequest.objects.select_related("sender", "receiver"),
        id=request_id,
    )
    if friend_request.receiver_id != actor.id:
        raise PermissionDenied("Only the recipient can decline this friend request.")
    if friend_request.status != FriendRequest.Status.PENDING:
        raise ValidationError({"detail": "This friend request is no longer pending."})

    friend_request.status = FriendRequest.Status.DECLINED
    friend_request.responded_at = timezone.now()
    friend_request.save(update_fields=["status", "responded_at"])
    emit_realtime_event(
        event="friend_request:declined",
        user_ids=[str(friend_request.sender_id), str(friend_request.receiver_id)],
        payload={
            "request_id": str(friend_request.id),
            "sender_id": str(friend_request.sender_id),
            "receiver_id": str(friend_request.receiver_id),
            "declined_by_id": str(actor.id),
        },
        on_commit=True,
    )
    return friend_request


@transaction.atomic
def cancel_friend_request(*, request_id, actor):
    friend_request = get_object_or_404(
        FriendRequest.objects.select_related("sender", "receiver"),
        id=request_id,
    )
    if friend_request.sender_id != actor.id:
        raise PermissionDenied("Only the sender can cancel this friend request.")
    if friend_request.status != FriendRequest.Status.PENDING:
        raise ValidationError({"detail": "This friend request is no longer pending."})

    friend_request.status = FriendRequest.Status.CANCELLED
    friend_request.responded_at = timezone.now()
    friend_request.save(update_fields=["status", "responded_at"])
    emit_realtime_event(
        event="friend_request:cancelled",
        user_ids=[str(friend_request.sender_id), str(friend_request.receiver_id)],
        payload={
            "request_id": str(friend_request.id),
            "sender_id": str(friend_request.sender_id),
            "receiver_id": str(friend_request.receiver_id),
            "cancelled_by_id": str(actor.id),
        },
        on_commit=True,
    )
    return friend_request


@transaction.atomic
def unfriend_user(*, current_user, target_user_id):
    if current_user.id == target_user_id:
        raise ValidationError({"detail": "Invalid user selection."})

    u1_id, u2_id = Friendship.normalize_pair(current_user.id, target_user_id)
    deleted_count, _ = Friendship.objects.filter(user1_id=u1_id, user2_id=u2_id).delete()
    if deleted_count == 0:
        raise NotFound("Friendship not found.")

    # Clean up any stale pending requests between the pair just in case.
    stale_pending = FriendRequest.objects.filter(
        status=FriendRequest.Status.PENDING,
    ).filter(
        Q(sender=current_user, receiver_id=target_user_id)
        | Q(sender_id=target_user_id, receiver=current_user)
    )
    cancelled_request_ids = [
        str(rid) for rid in stale_pending.values_list("id", flat=True)
    ]
    if cancelled_request_ids:
        FriendRequest.objects.filter(id__in=cancelled_request_ids).update(
            status=FriendRequest.Status.CANCELLED,
            responded_at=timezone.now(),
        )

    emit_realtime_batch(
        [
            {
                "userIds": [str(current_user.id)],
                "event": "friend:removed",
                "payload": {
                    "friend_id": str(target_user_id),
                    "removed_by_id": str(current_user.id),
                    "cancelled_request_ids": cancelled_request_ids,
                },
            },
            {
                "userIds": [str(target_user_id)],
                "event": "friend:removed",
                "payload": {
                    "friend_id": str(current_user.id),
                    "removed_by_id": str(current_user.id),
                    "cancelled_request_ids": cancelled_request_ids,
                },
            },
        ],
        on_commit=True,
    )

