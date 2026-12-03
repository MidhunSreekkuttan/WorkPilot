from rest_framework import serializers

from .models import Notification, NotificationPreference


class NotificationSerializer(serializers.ModelSerializer):
    actor = serializers.SerializerMethodField()
    message = serializers.SerializerMethodField()
    is_read = serializers.SerializerMethodField()
    workspace_id = serializers.SerializerMethodField()
    workspace_name = serializers.SerializerMethodField()
    project_id = serializers.SerializerMethodField()
    task_id = serializers.SerializerMethodField()

    class Meta:
        model = Notification
        fields = [
            "id",
            "category",
            "notification_type",
            "priority",
            "title",
            "message",
            "is_read",
            "read_at",
            "workspace_id",
            "workspace_name",
            "project_id",
            "task_id",
            "target_url",
            "data",
            "actor",
            "created_at",
        ]
        read_only_fields = fields

    def get_actor(self, obj):
        actor = obj.actor
        if not actor:
            return None
        return {
            "id": str(actor.id),
            "full_name": actor.get_full_name() or actor.email.split("@")[0],
            "email": actor.email,
            "avatar_url": actor.avatar_url or "",
        }

    def get_message(self, obj):
        return obj.message or obj.body or ""

    def get_is_read(self, obj):
        return bool(obj.is_read or obj.read_at is not None)

    def get_workspace_id(self, obj):
        if obj.workspace_id:
            return str(obj.workspace_id)
        return (obj.data or {}).get("workspace_id")

    def get_workspace_name(self, obj):
        if obj.workspace_id and obj.workspace:
            return obj.workspace.name
        return (obj.data or {}).get("workspace_name") or ""

    def get_project_id(self, obj):
        if obj.project_id:
            return str(obj.project_id)
        return (obj.data or {}).get("project_id")

    def get_task_id(self, obj):
        if obj.task_id:
            return str(obj.task_id)
        return (obj.data or {}).get("task_id")


class NotificationPreferenceSerializer(serializers.ModelSerializer):
    class Meta:
        model = NotificationPreference
        fields = [
            "in_app_enabled",
            "email_enabled",
            "task_notifications",
            "deadline_reminders",
            "workspace_notifications",
            "project_notifications",
            "social_notifications",
            "low_priority_notifications",
            "updated_at",
        ]
        read_only_fields = ["updated_at"]

