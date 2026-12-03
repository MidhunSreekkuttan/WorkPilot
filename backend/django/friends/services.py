import uuid

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from notifications.models import Notification
from notifications.services import create_notification, get_actor_display_name

from .models import FriendRequest, Friendship

User = get_user_model()


def are_friends(user_a, user_b):
    return Friendship.are_friends(user_a, user_b)


def get_friends_queryset(user):
    return Friendship.get_friends_queryset(user)


def get_relationship_status(current_user, target_user):
    return Friendship.get_relationship_status(current_user, target_user)


def resolve_target_user(data):
    """Resolve an active target user by receiver_id, email, username handle, or identifier."""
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
        return user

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
        return exact_email

    handle_matches = list(
        User.objects.filter(
            email__istartswith=f"{cleaned}@",
            is_active=True,
        )[:2]
    )
    if len(handle_matches) == 1:
        return handle_matches[0]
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


@transaction.atomic
def send_friend_request(*, sender, receiver):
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

    existing_incoming = FriendRequest.objects.filter(
        sender=receiver,
        receiver=sender,
        status=FriendRequest.Status.PENDING,
    ).first()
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
    FriendRequest.objects.filter(
        status=FriendRequest.Status.PENDING,
    ).filter(
        Q(sender=current_user, receiver_id=target_user_id)
        | Q(sender_id=target_user_id, receiver=current_user)
    ).update(status=FriendRequest.Status.CANCELLED, responded_at=timezone.now())

