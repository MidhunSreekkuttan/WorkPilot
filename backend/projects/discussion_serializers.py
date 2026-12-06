from rest_framework import serializers

from tasks.models import TaskAttachment
from workspaces.models import WorkspaceFile, WorkspaceMembership
from workspaces.serializers import infer_workspace_file_type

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
    attachment = serializers.SerializerMethodField()
    attachment_deleted = serializers.SerializerMethodField()
    deleted_attachment_name = serializers.SerializerMethodField()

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
            "attachment",
            "attachment_deleted",
            "deleted_attachment_name",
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

    def get_attachment(self, obj):
        if not obj.attachment_id or not obj.attachment:
            return None
        att = obj.attachment
        workspace_id = obj.conversation.project.workspace_id
        project_id = obj.conversation.project_id
        return {
            "id": str(att.id),
            "name": att.name,
            "file_type": infer_workspace_file_type(att.name or ""),
            "content_type": att.content_type or "application/octet-stream",
            "size_bytes": att.size_bytes,
            "project_id": str(att.project_id) if att.project_id else str(project_id),
            "download_path": f"/workspaces/{workspace_id}/files/{att.id}/download/",
        }

    def get_attachment_deleted(self, obj):
        if obj.attachment_id is not None:
            return False
        return bool(obj.attachment_name or not (obj.content or "").strip())

    def get_deleted_attachment_name(self, obj):
        if obj.attachment_id is not None:
            return None
        return obj.attachment_name or None


class ProjectMessageCreateSerializer(serializers.Serializer):
    MAX_FILE_SIZE = 25 * 1024 * 1024

    content = serializers.CharField(
        max_length=4000,
        trim_whitespace=False,
        required=False,
        allow_blank=True,
        default="",
    )
    file = serializers.FileField(required=False, allow_null=True)
    name = serializers.CharField(
        max_length=255,
        required=False,
        allow_blank=True,
        default="",
    )

    def validate(self, attrs):
        cleaned_content = (attrs.get("content") or "").strip()
        uploaded_file = attrs.get("file")

        if not cleaned_content and not uploaded_file:
            raise serializers.ValidationError(
                "Message content or a file attachment is required."
            )
        if len(cleaned_content) > 4000:
            raise serializers.ValidationError(
                "Message content cannot exceed 4000 characters."
            )
        if uploaded_file and uploaded_file.size > self.MAX_FILE_SIZE:
            raise serializers.ValidationError(
                {"file": "File size cannot exceed 25 MB."}
            )

        attrs["content"] = cleaned_content
        attrs["name"] = (attrs.get("name") or "").strip()
        return attrs


class ProjectDiscussionReadInputSerializer(serializers.Serializer):
    message_id = serializers.UUIDField(required=False, allow_null=True)


def serialize_project_uploaded_file(
    workspace_file,
    *,
    workspace_id,
    project,
    project_code,
    current_user_id,
    is_manager,
):
    uploader = workspace_file.uploaded_by
    uploader_name = (
        (uploader.get_full_name() or uploader.email.split("@")[0])
        if uploader
        else "Member"
    )
    return {
        "id": str(workspace_file.id),
        "source_type": "project_file",
        "scope": "project",
        "name": workspace_file.name,
        "original_filename": workspace_file.name,
        "file_type": infer_workspace_file_type(workspace_file.name or ""),
        "content_type": workspace_file.content_type or "application/octet-stream",
        "size_bytes": workspace_file.size_bytes,
        "uploaded_by": str(workspace_file.uploaded_by_id),
        "uploaded_by_name": uploader_name,
        "uploaded_by_avatar_url": (uploader.avatar_url or "") if uploader else "",
        "uploaded_at": workspace_file.uploaded_at.isoformat(),
        "project_id": str(project.id),
        "project_name": project.name,
        "project_code": project_code,
        "task_id": None,
        "task_title": None,
        "task_short_code": None,
        "task_status": None,
        "can_delete": bool(
            is_manager or str(workspace_file.uploaded_by_id) == str(current_user_id)
        ),
        "download_path": f"/workspaces/{workspace_id}/files/{workspace_file.id}/download/",
        "delete_path": f"/workspaces/{workspace_id}/projects/{project.id}/files/{workspace_file.id}/",
    }


class ProjectAttachmentItemSerializer(serializers.ModelSerializer):
    source_type = serializers.SerializerMethodField()
    scope = serializers.SerializerMethodField()
    name = serializers.CharField(source="original_filename", read_only=True)
    file_type = serializers.SerializerMethodField()
    uploaded_by_name = serializers.SerializerMethodField()
    uploaded_by_avatar_url = serializers.SerializerMethodField()
    project_id = serializers.SerializerMethodField()
    project_name = serializers.SerializerMethodField()
    project_code = serializers.SerializerMethodField()
    task_id = serializers.UUIDField(read_only=True)
    task_title = serializers.CharField(source="task.title", read_only=True)
    task_short_code = serializers.SerializerMethodField()
    task_status = serializers.CharField(source="task.status", read_only=True)
    can_delete = serializers.SerializerMethodField()
    download_path = serializers.SerializerMethodField()

    class Meta:
        model = TaskAttachment
        fields = [
            "id",
            "source_type",
            "scope",
            "name",
            "original_filename",
            "file_type",
            "content_type",
            "size_bytes",
            "uploaded_by",
            "uploaded_by_name",
            "uploaded_by_avatar_url",
            "uploaded_at",
            "project_id",
            "project_name",
            "project_code",
            "task_id",
            "task_title",
            "task_short_code",
            "task_status",
            "can_delete",
            "download_path",
        ]
        read_only_fields = fields

    def get_source_type(self, _obj):
        return "task_attachment"

    def get_scope(self, _obj):
        return "project"

    def get_file_type(self, obj):
        return infer_workspace_file_type(obj.original_filename or "")

    def get_uploaded_by_name(self, obj):
        return obj.uploaded_by.get_full_name() or obj.uploaded_by.email.split("@")[0]

    def get_uploaded_by_avatar_url(self, obj):
        return obj.uploaded_by.avatar_url or ""

    def get_project_id(self, _obj):
        return str(self.context.get("project_id") or "")

    def get_project_name(self, _obj):
        return self.context.get("project_name") or ""

    def get_project_code(self, _obj):
        return self.context.get("project_code") or ""

    def get_can_delete(self, _obj):
        return False

    def get_task_short_code(self, obj):
        return f"WP-{str(obj.task_id).split('-')[0][:6].upper()}"

    def get_download_path(self, obj):
        workspace_id = self.context.get("workspace_id")
        project_id = self.context.get("project_id")
        return (
            f"/workspaces/{workspace_id}/projects/{project_id}"
            f"/tasks/{obj.task_id}/attachments/{obj.id}/download/"
        )
