import uuid

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import F, Q


class FriendRequest(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        ACCEPTED = "accepted", "Accepted"
        DECLINED = "declined", "Declined"
        CANCELLED = "cancelled", "Cancelled"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="sent_friend_requests",
        db_index=True,
    )

    receiver = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="received_friend_requests",
        db_index=True,
    )

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
        db_index=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)
    responded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["receiver", "status", "-created_at"]),
            models.Index(fields=["sender", "status", "-created_at"]),
        ]
        constraints = [
            models.CheckConstraint(
                condition=~Q(sender=F("receiver")),
                name="friend_request_no_self",
            ),
            models.UniqueConstraint(
                fields=["sender", "receiver"],
                condition=Q(status="pending"),
                name="unique_pending_friend_request",
            ),
        ]

    def clean(self):
        if self.sender_id and self.receiver_id and self.sender_id == self.receiver_id:
            raise ValidationError("You cannot send a friend request to yourself.")

    def __str__(self):
        return f"{self.sender} -> {self.receiver} ({self.status})"


class Friendship(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    user1 = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="friendships_as_user1",
    )

    user2 = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="friendships_as_user2",
    )

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user1", "user2"]),
        ]
        constraints = [
            models.CheckConstraint(
                condition=~Q(user1=F("user2")),
                name="friendship_no_self",
            ),
            models.UniqueConstraint(
                fields=["user1", "user2"],
                name="unique_friendship_pair",
            ),
        ]

    @staticmethod
    def normalize_pair(user_a, user_b):
        """Return (user1, user2) ordered canonically by UUID."""
        id_a = getattr(user_a, "id", user_a)
        id_b = getattr(user_b, "id", user_b)
        if str(id_a) <= str(id_b):
            return user_a, user_b
        return user_b, user_a

    def save(self, *args, **kwargs):
        if self.user1_id and self.user2_id and str(self.user1_id) > str(self.user2_id):
            self.user1_id, self.user2_id = self.user2_id, self.user1_id
        super().save(*args, **kwargs)

    @classmethod
    def ensure_friendship(cls, user_a, user_b):
        if getattr(user_a, "id", user_a) == getattr(user_b, "id", user_b):
            raise ValidationError("A user cannot be friends with themselves.")
        u1, u2 = cls.normalize_pair(user_a, user_b)
        friendship, _ = cls.objects.get_or_create(user1=u1, user2=u2)
        return friendship

    @classmethod
    def are_friends(cls, user_a, user_b):
        if not user_a or not user_b:
            return False
        id_a = getattr(user_a, "id", user_a)
        id_b = getattr(user_b, "id", user_b)
        if id_a == id_b:
            return False
        u1_id, u2_id = cls.normalize_pair(id_a, id_b)
        return cls.objects.filter(user1_id=u1_id, user2_id=u2_id).exists()

    @classmethod
    def get_friends_queryset(cls, user):
        User = get_user_model()
        pairs = cls.objects.filter(Q(user1=user) | Q(user2=user)).values_list(
            "user1_id", "user2_id"
        )
        friend_ids = [u2 if u1 == user.id else u1 for u1, u2 in pairs]
        return User.objects.filter(id__in=friend_ids, is_active=True)

    @classmethod
    def get_relationship_status(cls, current_user, target_user):
        if current_user.id == target_user.id:
            return "self"
        if cls.are_friends(current_user, target_user):
            return "friends"
        if FriendRequest.objects.filter(
            sender=current_user,
            receiver=target_user,
            status=FriendRequest.Status.PENDING,
        ).exists():
            return "outgoing_pending"
        if FriendRequest.objects.filter(
            sender=target_user,
            receiver=current_user,
            status=FriendRequest.Status.PENDING,
        ).exists():
            return "incoming_pending"
        return "none"

    def __str__(self):
        return f"{self.user1} <-> {self.user2}"