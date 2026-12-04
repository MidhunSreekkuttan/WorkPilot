from rest_framework import serializers

from activity.models import ActivityLog
from .models import Workspace, WorkspaceMembership


class WorkspaceDashboardMemberSerializer(serializers.ModelSerializer):
    id = serializers.UUIDField(source="user.id", read_only=True)
    full_name = serializers.SerializerMethodField()
    avatar_url = serializers.CharField(source="user.avatar_url", read_only=True)

    class Meta:
        model = WorkspaceMembership
        fields = [
            "id",
            "full_name",
            "avatar_url",
        ]

    def get_full_name(self, obj):
        return obj.user.get_full_name() or obj.user.email.split("@")[0]


class WorkspaceDashboardSerializer(serializers.ModelSerializer):
    # Workspace information
    code = serializers.CharField(source="slug", read_only=True)
    subtitle = serializers.CharField(source="description", read_only=True)
    role = serializers.CharField(source="current_role", read_only=True)

    # Counts from queryset annotations
    member_count = serializers.IntegerField(read_only=True)
    projects_count = serializers.IntegerField(read_only=True)
    total_tasks_count = serializers.IntegerField(read_only=True)
    completed_tasks_count = serializers.IntegerField(read_only=True)
    active_tasks_count = serializers.IntegerField(read_only=True)

    # Calculated fields
    progress = serializers.SerializerMethodField()
    members = serializers.SerializerMethodField()
    member_user_ids = serializers.SerializerMethodField()
    extra_members = serializers.SerializerMethodField()

    is_pinned = serializers.BooleanField(read_only=True)
    last_active = serializers.DateTimeField(read_only=True, allow_null=True)

    class Meta:
        model = Workspace
        fields = [
            "id",
            "code",
            "name",
            "subtitle",
            "avatar_color",
            "role",
            "is_pinned",
            "member_count",
            "projects_count",
            "total_tasks_count",
            "completed_tasks_count",
            "active_tasks_count",
            "progress",
            "last_active",
            "members",
            "member_user_ids",
            "extra_members",
        ]

    def get_progress(self, obj):
        total = obj.total_tasks_count
        completed = obj.completed_tasks_count
        if total == 0:
            return 0
        return round((completed / total) * 100)

    def get_members(self, obj):
        memberships = getattr(obj, "active_dashboard_members", [])[:4]
        return WorkspaceDashboardMemberSerializer(memberships, many=True).data

    def get_member_user_ids(self, obj):
        memberships = getattr(obj, "active_dashboard_members", [])
        return [str(m.user_id) for m in memberships]

    def get_extra_members(self, obj):
        displayed_members = len(getattr(obj, "active_dashboard_members", [])[:4])
        return max(obj.member_count - displayed_members, 0)


class WorkspaceDashboardActivitySerializer(serializers.ModelSerializer):
    actor_name = serializers.SerializerMethodField()
    actor_avatar_url = serializers.SerializerMethodField()
    workspace_id = serializers.UUIDField(read_only=True)
    workspace_name = serializers.CharField(source="workspace.name", read_only=True)

    class Meta:
        model = ActivityLog
        fields = [
            "id",
            "action",
            "target_type",
            "target_id",
            "summary",
            "actor_name",
            "actor_avatar_url",
            "workspace_id",
            "workspace_name",
            "created_at",
        ]

    def get_actor_name(self, obj):
        if not obj.actor:
            return "System"
        return obj.actor.get_full_name() or obj.actor.email.split("@")[0]

    def get_actor_avatar_url(self, obj):
        if not obj.actor:
            return ""
        return obj.actor.avatar_url or ""
