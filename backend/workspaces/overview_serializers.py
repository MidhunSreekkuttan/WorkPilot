from rest_framework import serializers

from activity.models import ActivityLog
from projects.models import Project, ProjectMembership
from tasks.models import Task
from .models import WorkspaceMembership


def _display_user_name(user):
    """Return a clean display name for a user, falling back to email prefix."""
    return user.get_full_name() or user.email.split("@")[0]


class WorkspaceOverviewProjectMemberSerializer(serializers.ModelSerializer):
    """Lightweight project contributor serializer for project cards and task assignment."""

    membership_id = serializers.UUIDField(source="membership.id", read_only=True)
    user_id = serializers.UUIDField(source="membership.user.id", read_only=True)
    full_name = serializers.SerializerMethodField()
    avatar_url = serializers.CharField(source="membership.user.avatar_url", read_only=True)
    job_title = serializers.CharField(source="membership.user.job_title", read_only=True)
    workspace_role = serializers.CharField(source="membership.role", read_only=True)

    class Meta:
        model = ProjectMembership
        fields = [
            "membership_id",
            "user_id",
            "full_name",
            "avatar_url",
            "job_title",
            "workspace_role",
        ]

    def get_full_name(self, obj):
        return _display_user_name(obj.membership.user)


class WorkspaceOverviewProjectSerializer(serializers.ModelSerializer):
    """Project summary serializer with progress metrics and assigned contributors."""

    code = serializers.CharField(read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    created_by_name = serializers.SerializerMethodField()
    member_count = serializers.IntegerField(read_only=True, default=0)
    tasks_total = serializers.IntegerField(read_only=True, default=0)
    tasks_done = serializers.IntegerField(read_only=True, default=0)
    my_tasks_count = serializers.IntegerField(read_only=True, default=0)
    progress = serializers.SerializerMethodField()
    is_member = serializers.BooleanField(read_only=True, default=False)
    can_access = serializers.SerializerMethodField()
    members = serializers.SerializerMethodField()

    class Meta:
        model = Project
        fields = [
            "id",
            "code",
            "name",
            "description",
            "status",
            "status_display",
            "start_date",
            "due_date",
            "created_by_name",
            "member_count",
            "tasks_total",
            "tasks_done",
            "my_tasks_count",
            "progress",
            "is_member",
            "can_access",
            "members",
            "created_at",
        ]

    def get_created_by_name(self, obj):
        return _display_user_name(obj.created_by)

    def get_progress(self, obj):
        total = getattr(obj, "tasks_total", 0) or 0
        done = getattr(obj, "tasks_done", 0) or 0
        if total == 0:
            return 0
        return round((done / total) * 100)

    def get_members(self, obj):
        memberships = getattr(obj, "active_project_memberships", [])
        return WorkspaceOverviewProjectMemberSerializer(memberships, many=True).data

    def get_can_access(self, obj):
        if self.context.get("is_workspace_manager"):
            return True
        annotated = getattr(obj, "can_access", None)
        if annotated is not None:
            return bool(annotated)
        return bool(getattr(obj, "is_member", False))


class WorkspaceOverviewTaskSerializer(serializers.ModelSerializer):
    """Workspace-level task serializer for the sprint execution queue."""

    short_code = serializers.SerializerMethodField()
    project_id = serializers.UUIDField(read_only=True)
    project_name = serializers.CharField(source="project.name", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    priority_display = serializers.CharField(source="get_priority_display", read_only=True)
    completed = serializers.SerializerMethodField()
    is_mine = serializers.SerializerMethodField()
    assignee = serializers.SerializerMethodField()

    class Meta:
        model = Task
        fields = [
            "id",
            "short_code",
            "project_id",
            "project_name",
            "title",
            "description",
            "status",
            "status_display",
            "priority",
            "priority_display",
            "due_date",
            "completed",
            "completed_at",
            "is_mine",
            "assignee",
            "created_at",
        ]

    def get_short_code(self, obj):
        return f"WP-{str(obj.id).split('-')[0][:6].upper()}"

    def get_completed(self, obj):
        return obj.status == Task.Status.COMPLETED

    def get_is_mine(self, obj):
        current_membership_id = self.context.get("current_membership_id")
        return bool(current_membership_id and obj.assigned_to_id == current_membership_id)

    def get_assignee(self, obj):
        membership = obj.assigned_to
        if not membership:
            return None
        user = membership.user
        return {
            "membership_id": str(membership.id),
            "user_id": str(user.id),
            "full_name": _display_user_name(user),
            "email": user.email,
            "avatar_url": user.avatar_url,
            "job_title": user.job_title,
            "workspace_role": membership.role,
        }


class WorkspaceOverviewSquadMemberSerializer(serializers.ModelSerializer):
    """Active workspace member status and workload serializer."""

    user_id = serializers.UUIDField(source="user.id", read_only=True)
    name = serializers.SerializerMethodField()
    email = serializers.EmailField(source="user.email", read_only=True)
    job_title = serializers.CharField(source="user.job_title", read_only=True)
    workspace_role = serializers.CharField(source="role", read_only=True)
    avatar_url = serializers.CharField(source="user.avatar_url", read_only=True)
    active_tasks_count = serializers.IntegerField(read_only=True, default=0)
    current_task_code = serializers.SerializerMethodField()
    current_task_title = serializers.SerializerMethodField()

    class Meta:
        model = WorkspaceMembership
        fields = [
            "id",
            "user_id",
            "name",
            "email",
            "job_title",
            "workspace_role",
            "avatar_url",
            "active_tasks_count",
            "current_task_code",
            "current_task_title",
        ]

    def get_name(self, obj):
        return _display_user_name(obj.user)

    def get_current_task_code(self, obj):
        task_map = self.context.get("member_current_task", {})
        task = task_map.get(obj.id)
        if not task:
            return None
        return f"#WP-{str(task.id).split('-')[0][:6].upper()}"

    def get_current_task_title(self, obj):
        task_map = self.context.get("member_current_task", {})
        task = task_map.get(obj.id)
        return task.title if task else None


class WorkspaceOverviewActivitySerializer(serializers.ModelSerializer):
    """Recent workspace activity log entry serializer."""

    actor_name = serializers.SerializerMethodField()
    actor_avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = ActivityLog
        fields = [
            "id",
            "actor_name",
            "actor_avatar_url",
            "action",
            "target_type",
            "target_id",
            "summary",
            "metadata",
            "created_at",
        ]

    def get_actor_name(self, obj):
        if not obj.actor:
            return "System"
        return _display_user_name(obj.actor)

    def get_actor_avatar_url(self, obj):
        if not obj.actor:
            return ""
        return obj.actor.avatar_url or ""