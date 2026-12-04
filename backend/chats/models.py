import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import F, Q


class Conversation(models.Model):
    """Canonical one-to-one direct conversation between two users."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    participant1 = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="conversations_as_p1",
    )

    participant2 = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="conversations_as_p2",
    )

    last_message_at = models.DateTimeField(null=True, blank=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-last_message_at", "-updated_at"]
        indexes = [
            models.Index(fields=["participant1", "participant2"]),
            models.Index(fields=["-last_message_at", "-updated_at"]),
        ]
        constraints = [
            models.CheckConstraint(
                condition=~Q(participant1=F("participant2")),
                name="conversation_no_self",
            ),
            models.UniqueConstraint(
                fields=["participant1", "participant2"],
                name="unique_dm_conversation_pair",
            ),
        ]

    @staticmethod
    def normalize_pair(user_a, user_b):
        """Return (participant1, participant2) ordered canonically by UUID string."""
        id_a = getattr(user_a, "id", user_a)
        id_b = getattr(user_b, "id", user_b)
        if str(id_a) <= str(id_b):
            return user_a, user_b
        return user_b, user_a

    def save(self, *args, **kwargs):
        if (
            self.participant1_id
            and self.participant2_id
            and str(self.participant1_id) > str(self.participant2_id)
        ):
            self.participant1_id, self.participant2_id = (
                self.participant2_id,
                self.participant1_id,
            )
        super().save(*args, **kwargs)

    @classmethod
    def get_or_create_dm(cls, user_a, user_b):
        id_a = getattr(user_a, "id", user_a)
        id_b = getattr(user_b, "id", user_b)
        if id_a == id_b:
            raise ValidationError("A user cannot start a conversation with themselves.")
        p1, p2 = cls.normalize_pair(user_a, user_b)
        return cls.objects.get_or_create(participant1=p1, participant2=p2)

    @classmethod
    def for_user(cls, user):
        return cls.objects.filter(Q(participant1=user) | Q(participant2=user))

    def is_participant(self, user):
        user_id = getattr(user, "id", user)
        return user_id in (self.participant1_id, self.participant2_id)

    def get_other_participant(self, user):
        user_id = getattr(user, "id", user)
        if user_id == self.participant1_id:
            return self.participant2
        if user_id == self.participant2_id:
            return self.participant1
        return None

    def __str__(self):
        return f"DM({self.participant1_id}, {self.participant2_id})"


class Message(models.Model):
    """Persistent message inside a direct Conversation."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    conversation = models.ForeignKey(
        Conversation,
        on_delete=models.CASCADE,
        related_name="messages",
        db_index=True,
    )

    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="sent_chat_messages",
    )

    content = models.TextField()
    is_read = models.BooleanField(default=False, db_index=True)
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["created_at", "id"]
        indexes = [
            models.Index(fields=["conversation", "created_at", "id"]),
            models.Index(fields=["conversation", "is_read", "sender"]),
        ]

    def __str__(self):
        return f"{self.sender_id}: {self.content[:40]}"