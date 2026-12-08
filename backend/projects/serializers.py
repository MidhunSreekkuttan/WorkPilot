from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from workspaces.models import WorkspaceMembership
from workspaces.serializers import serialize_workspace_actor
from .models import Project, ProjectMembership

class ProjectMemberSerializer(serializers.ModelSerializer):
    membership_id = serializers.ReadOnlyField(source="membership.id")
    user_id = serializers.ReadOnlyField(source="membership.user.id")
    email = serializers.EmailField(source="membership.user.email", read_only=True)
    first_name = serializers.CharField(source="membership.user.first_name", read_only=True)
    last_name = serializers.CharField(source="membership.user.last_name", read_only=True)
    full_name = serializers.SerializerMethodField()
    avatar_url = serializers.CharField(source="membership.user.avatar_url", read_only=True)
    job_title = serializers.CharField(source="membership.user.job_title", read_only=True)
    workspace_role = serializers.CharField(source="membership.role", read_only=True)
    active_tasks_count = serializers.SerializerMethodField()
    completed_tasks_count = serializers.SerializerMethodField()
    
    class Meta:
        model = ProjectMembership
        fields = [
            "id",
            "membership_id",
            "user_id",
            "email",
            "first_name",
            "last_name",
            "full_name",
            "avatar_url",
            "job_title",
            "workspace_role",
            "active_tasks_count",
            "completed_tasks_count",
            "added_by",
            "joined_at",
        ]
        read_only_fields = fields
        
    def get_full_name(self, obj):
        user = obj.membership.user
        return user.get_full_name() or user.email.split("@")[0]

    def get_active_tasks_count(self, obj):
        counts = self.context.get("member_task_counts", {}).get(obj.membership_id)
        return counts.get("active", 0) if counts else 0

    def get_completed_tasks_count(self, obj):
        counts = self.context.get("member_task_counts", {}).get(obj.membership_id)
        return counts.get("completed", 0) if counts else 0
    
class ProjectSerializer(serializers.ModelSerializer):
    code = serializers.SerializerMethodField()
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    created_by_name = serializers.SerializerMethodField()
    created_by_detail = serializers.SerializerMethodField()
    is_overdue = serializers.SerializerMethodField()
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
            "workspace",
            "name",
            "description",
            "status",
            "status_display",
            "start_date",
            "due_date",
            "is_overdue",
            "created_by",
            "created_by_name",
            "created_by_detail",
            "member_count",
            "tasks_total",
            "tasks_done",
            "my_tasks_count",
            "progress",
            "is_member",
            "can_access",
            "members",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "workspace",
            "created_by",
            "created_at",
            "updated_at",
        ]
        
    def get_code(self, obj):
        return getattr(obj, "code", None) or f"PRJ-{str(obj.id).split('-')[0][:4].upper()}"

    def get_created_by_name(self, obj):
        return obj.created_by.get_full_name() or obj.created_by.email.split("@")[0]

    def get_created_by_detail(self, obj):
        membership_map = self.context.get("memberships_by_user_id", {})
        return serialize_workspace_actor(
            obj.created_by,
            membership_map.get(obj.created_by_id),
        )

    def get_is_overdue(self, obj):
        if not obj.due_date or obj.status in (
            Project.Status.COMPLETED,
            Project.Status.ARCHIVED,
        ):
            return False
        today = self.context.get("today") or timezone.localdate()
        return obj.due_date < today
    
    def get_progress(self, obj):
        total = getattr(obj, "tasks_total", 0) or 0
        done = getattr(obj, "tasks_done", 0) or 0
        
        if total == 0:
            return 0
        return round((done / total) * 100)

    def get_can_access(self, obj):
        if self.context.get("is_workspace_manager"):
            return True
        annotated = getattr(obj, "can_access", None)
        if annotated is not None:
            return bool(annotated)
        return bool(getattr(obj, "is_member", False))

    def get_members(self, obj):
        memberships = getattr(obj, "active_project_memberships", None)
        if memberships is None:
            memberships = obj.memberships.filter(
                membership__status=WorkspaceMembership.Status.ACTIVE
            ).select_related("membership__user").order_by("joined_at")
        return ProjectMemberSerializer(
            memberships,
            many=True,
            context=self.context,
        ).data
    
class ProjectCreateSerializer(serializers.ModelSerializer):
    member_ids = serializers.ListField(
        child=serializers.UUIDField(),
        required=False,
        allow_empty=True,
        write_only=True,
        help_text="Optional list of WorkspaceMembership UUIDs to assign on creation."
    )
    
    class Meta:
        model = Project
        fields = [
            "name",
            "description",
            "status",
            "start_date",
            "due_date",
            "member_ids",
        ]
        read_only_fields = ["status"]
        
    def validate_name(self, value):
        value = value.strip()
        
        if not value:
            raise serializers.ValidationError("Project name cannot be empty.")
        return value
    
    def validate(self, attrs):
        start_date = attrs.get("start_date")
        due_date = attrs.get("due_date")

        if start_date and due_date and due_date < start_date:
            raise serializers.ValidationError({
                "due_date": "Due date cannot be earlier than start date."
            })

        return attrs

    @transaction.atomic
    def create(self, validated_data):
        member_ids = validated_data.pop("member_ids", [])
        request = self.context["request"]
        creator_membership = self.context["membership"]
        workspace = creator_membership.workspace

        validated_data.pop("status", None)
        project = Project.objects.create(
            workspace=workspace,
            created_by=request.user,
            status=Project.Status.ACTIVE,
            **validated_data
        )

        # Always add the creator to the project squad.
        memberships_to_add = {creator_membership.id}
        if member_ids:
            valid_ids = WorkspaceMembership.objects.filter(
                workspace=workspace,
                id__in=member_ids,
                status=WorkspaceMembership.Status.ACTIVE
            ).values_list("id", flat=True)
            memberships_to_add.update(valid_ids)

        ProjectMembership.objects.bulk_create([
            ProjectMembership(
                project=project,
                membership_id=m_id,
                added_by=request.user
            )
            for m_id in memberships_to_add
        ])

        return project
    
class ProjectUpdateSerializer(serializers.ModelSerializer):
    
    class Meta:
        model = Project
        fields = [
            "name",
            "description",
            "status",
            "start_date",
            "due_date",
        ]
        
    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Project name cannot be empty.")
        return value
    
    def validate(self, attrs):
        start_date = attrs.get(
            "start_date",
            self.instance.start_date if self.instance else None
        )
        due_date = attrs.get(
            "due_date",
            self.instance.due_date if self.instance else None
        )
        
        if start_date and due_date and due_date < start_date:
            raise serializers.ValidationError({
                "due_date": "Due date cannot be earlier than start date."
            })
            
        return attrs
    
class AddProjectMemberSerializer(serializers.Serializer):
    membership_id = serializers.UUIDField()
        
    def validate_membership_id(self, value):
        workspace = self.context["workspace"]
        project = self.context["project"]
            
        try:
            target_membership = WorkspaceMembership.objects.select_related("user").get(
                id=value,
                workspace=workspace,
                status=WorkspaceMembership.Status.ACTIVE
            )
        except WorkspaceMembership.DoesNotExist:
            raise serializers.ValidationError("Active workspace member not found in this workspace.")
            
        if ProjectMembership.objects.filter(project=project, membership=target_membership).exists():
            raise serializers.ValidationError("This member is already assigned to the project.")
            
        self.context["target_membership"] = target_membership
        return value