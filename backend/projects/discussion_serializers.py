from rest_framework import serializers

from tasks.models import TaskAttachment
from workspaces.models import WorkspaceMembership

from .models import ProjectMessage


def serialize_discussion_participant(membership, assigned_membership_ids):
    user = membership.user
    return {
        "id": str(user.id),
        "user_id": str(user.id),
        "membership_id": str(membership.id),
        "full_name": user.get_full_name() or user.email.split("@")[0],
        "email": user.email,
        "avatar_url": user.avatar_url or "",
        "job_title": user.job_title or "",
        "workspace_role": membership.role,
        "is_workspace_manager": membership.role == WorkspaceMembership.Role.MANAGER,
        "is_project_member": membership.id in assigned_membership_ids,
    }


def serialize_discussion_read_state(state):
    user = state.user
    last_msg = state.last_read_message if state.last_read_message_id else None
    return {
        "user_id": str(state.user_id),
        "full_name": user.get_full_name() or user.email.split("@")[0],
        "avatar_url": user.avatar_url or "",
        "last_read_message_id": (
            str(state.last_read_message_id) if state.last_read_message_id else None
        ),
        "last_read_message_created_at": (
            last_msg.created_at.isoformat() if last_msg else None
        ),
        "last_read_at": state.last_read_at.isoformat() if state.last_read_at else None,
    }


class ProjectMessageSerializer(serializers.ModelSerializer):
    conversation_id = serializers.UUIDField(read_only=True)
    project_id = serializers.UUIDField(source="conversation.project_id", read_only=True)
    workspace_id = serializers.UUIDField(
        source="conversation.project.workspace_id",
        read_only=True,
    )
    sender_id = serializers.UUIDField(read_only=True)
    sender_name = serializers.SerializerMethodField()
    sender_email = serializers.EmailField(source="sender.email", read_only=True)
    sender_avatar_url = serializers.SerializerMethodField()
    sender_role = serializers.SerializerMethodField()

    class Meta:
        model = ProjectMessage
        fields = [
            "id",
            "conversation_id",
            "project_id",
            "workspace_id",
            "sender_id",
            "sender_name",
            "sender_email",
            "sender_avatar_url",
            "sender_role",
            "content",
            "created_at",
        ]
        read_only_fields = fields

    def get_sender_name(self, obj):
        return obj.sender.get_full_name() or obj.sender.email.split("@")[0]

    def get_sender_avatar_url(self, obj):
        return obj.sender.avatar_url or ""

    def get_sender_role(self, obj):
        membership_map = self.context.get("membership_map", {})
        membership = membership_map.get(str(obj.sender_id))
        return membership.role if membership else None


class ProjectMessageCreateSerializer(serializers.Serializer):
    content = serializers.CharField(
        max_length=4000,
        trim_whitespace=False,
        allow_blank=True,
    )

    def validate_content(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Message content cannot be empty.")
        if len(cleaned) > 4000:
            raise serializers.ValidationError(
                "Message content cannot exceed 4000 characters."
            )
        return cleaned


class ProjectDiscussionReadInputSerializer(serializers.Serializer):
    message_id = serializers.UUIDField(required=False, allow_null=True)


class ProjectAttachmentItemSerializer(serializers.ModelSerializer):
    uploaded_by_name = serializers.SerializerMethodField()
    task_id = serializers.UUIDField(read_only=True)
    task_title = serializers.CharField(source="task.title", read_only=True)
    task_short_code = serializers.SerializerMethodField()
    task_status = serializers.CharField(source="task.status", read_only=True)
    download_path = serializers.SerializerMethodField()

    class Meta:
        model = TaskAttachment
        fields = [
            "id",
            "original_filename",
            "content_type",
            "size_bytes",
            "uploaded_by",
            "uploaded_by_name",
            "uploaded_at",
            "task_id",
            "task_title",
            "task_short_code",
            "task_status",
            "download_path",
        ]
        read_only_fields = fields

    def get_uploaded_by_name(self, obj):
        return obj.uploaded_by.get_full_name() or obj.uploaded_by.email.split("@")[0]

    def get_task_short_code(self, obj):
        return f"WP-{str(obj.task_id).split('-')[0][:6].upper()}"

    def get_download_path(self, obj):
        workspace_id = self.context.get("workspace_id")
        project_id = self.context.get("project_id")
        return (
            f"/workspaces/{workspace_id}/projects/{project_id}"
            f"/tasks/{obj.task_id}/attachments/{obj.id}/download/"
        )
