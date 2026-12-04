from rest_framework import serializers

from .models import Conversation, Message


class ChatParticipantSerializer(serializers.Serializer):
    id = serializers.UUIDField(read_only=True)
    username = serializers.SerializerMethodField()
    email = serializers.EmailField(read_only=True)
    first_name = serializers.CharField(read_only=True)
    last_name = serializers.CharField(read_only=True)
    full_name = serializers.SerializerMethodField()
    job_title = serializers.CharField(read_only=True)
    avatar_url = serializers.CharField(read_only=True)
    is_friend = serializers.SerializerMethodField()
    shared_workspaces = serializers.SerializerMethodField()

    def get_username(self, obj):
        return (obj.email or "").split("@")[0]

    def get_full_name(self, obj):
        return obj.get_full_name() or self.get_username(obj)

    def get_is_friend(self, obj):
        return obj.id in self.context.get("friend_ids", set())

    def get_shared_workspaces(self, obj):
        return self.context.get("shared_workspaces", {}).get(obj.id, [])


class MessageSerializer(serializers.ModelSerializer):
    conversation_id = serializers.UUIDField(read_only=True)
    sender_id = serializers.UUIDField(read_only=True)
    sender_name = serializers.SerializerMethodField()
    sender_avatar_url = serializers.CharField(source="sender.avatar_url", read_only=True)

    class Meta:
        model = Message
        fields = [
            "id",
            "conversation_id",
            "sender_id",
            "sender_name",
            "sender_avatar_url",
            "content",
            "is_read",
            "read_at",
            "created_at",
        ]
        read_only_fields = fields

    def get_sender_name(self, obj):
        sender = obj.sender
        return sender.get_full_name() or (sender.email or "").split("@")[0]


class MessageCreateSerializer(serializers.Serializer):
    content = serializers.CharField(max_length=4000, trim_whitespace=True)

    def validate_content(self, value):
        cleaned = str(value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Message content cannot be empty.")
        return cleaned


class ConversationSerializer(serializers.ModelSerializer):
    participant = serializers.SerializerMethodField()
    participant_ids = serializers.SerializerMethodField()
    last_message = serializers.SerializerMethodField()
    unread_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Conversation
        fields = [
            "id",
            "participant",
            "participant_ids",
            "last_message",
            "unread_count",
            "last_message_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_participant(self, obj):
        current_user_id = self.context.get("current_user_id")
        other = (
            obj.participant2
            if obj.participant1_id == current_user_id
            else obj.participant1
        )
        return ChatParticipantSerializer(other, context=self.context).data

    def get_participant_ids(self, obj):
        return [str(obj.participant1_id), str(obj.participant2_id)]

    def get_last_message(self, obj):
        last_messages_by_id = self.context.get("last_messages_by_id", {})
        last_msg_id = getattr(obj, "last_message_id", None)
        msg = last_messages_by_id.get(last_msg_id) if last_msg_id else None
        if msg is None:
            return None
        return MessageSerializer(msg).data