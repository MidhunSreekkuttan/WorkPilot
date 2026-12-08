from rest_framework import serializers

from django.utils import timezone

from workspaces.models import WorkspaceMembership
from workspaces.serializers import serialize_workspace_actor
from .models import Task, TaskComment, TaskAttachment
from .permissions import resolve_task_status_for_role

class TaskSerializer(serializers.ModelSerializer):
    short_code = serializers.SerializerMethodField()
    project_name = serializers.CharField(source="project.name", read_only=True)
    project_code = serializers.SerializerMethodField()
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    priority_display = serializers.CharField(source="get_priority_display", read_only=True)
    assigned_to = serializers.SerializerMethodField()
    assigned_by = serializers.SerializerMethodField()
    created_by_name = serializers.SerializerMethodField()
    is_mine = serializers.SerializerMethodField()
    is_overdue = serializers.SerializerMethodField()
    attachments_count = serializers.IntegerField(read_only=True, default=0)
    comments_count = serializers.IntegerField(read_only=True, default=0)
    
    class Meta:
        model = Task
        fields = [
            "id",
            "short_code",
            "project",
            "project_name",
            "project_code",
            "title",
            "description",
            "assigned_to",
            "assigned_by",
            "created_by",
            "created_by_name",
            "status",
            "status_display",
            "priority",
            "priority_display",
            "due_date",
            "completed_at",
            "is_mine",
            "is_overdue",
            "attachments_count",
            "comments_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields=fields

    def get_short_code(self, obj):
        return f"WP-{str(obj.id).split('-')[0][:6].upper()}"

    def get_project_code(self, obj):
        code_map = self.context.get("project_code_map", {})
        return code_map.get(obj.project_id) or f"PRJ-{str(obj.project_id).split('-')[0][:4].upper()}"
        
    def get_assigned_to(self, obj):
        membership = obj.assigned_to
        if not membership:
            return None
        return serialize_workspace_actor(membership.user, membership)

    def get_assigned_by(self, obj):
        membership_map = self.context.get("memberships_by_user_id", {})
        return serialize_workspace_actor(
            obj.created_by,
            membership_map.get(obj.created_by_id),
        )

    def get_is_mine(self, obj):
        current_membership_id = self.context.get("current_membership_id")
        return bool(current_membership_id and obj.assigned_to_id == current_membership_id)

    def get_is_overdue(self, obj):
        if not obj.due_date or obj.status == Task.Status.COMPLETED:
            return False
        now = self.context.get("now") or timezone.now()
        return obj.due_date < now
        
    def get_created_by_name(self, obj):
        
        return obj.created_by.get_full_name() or obj.created_by.email.split("@")[0]
    
class TaskWriteSerializer(serializers.ModelSerializer):
    
    
    assigned_to_id = serializers.UUIDField(
        required=False,
        allow_null=True,
        write_only=True
    )
    
    class Meta:
        model = Task
        
        fields = [
            "title",
            "description",
            "assigned_to_id",
            "status",
            "priority",
            "due_date",
        ]
        
    def validate_title(self, value):
        
        value = value.strip()
        
        if not value:
            raise serializers.ValidationError("Task title cannot be empty.")
        
        return value
    
    def validate_assigned_to_id(self, value):
        
        if value is None:
            return None
        
        project = self.context["project"]
        
        try:
            membership = WorkspaceMembership.objects.get(
                id=value,
                workspace=project.workspace,
                status=WorkspaceMembership.Status.ACTIVE,
                project_assignments__project=project
            )
        except WorkspaceMembership.DoesNotExist:
            raise serializers.ValidationError("Assignee must be an active member of this project.")
        
        return membership

    def validate(self, attrs):
        self.routed_to_review = False
        membership = self.context.get("membership")
        if membership is not None and "status" in attrs:
            current_status = self.instance.status if self.instance is not None else None
            resolved_status, routed_to_review = resolve_task_status_for_role(
                membership=membership,
                current_status=current_status,
                requested_status=attrs["status"],
            )
            attrs["status"] = resolved_status
            self.routed_to_review = routed_to_review
        return attrs

    def create(self, validated_data):
        
        assigned_to = validated_data.pop("assigned_to_id", None)
        
        request = self.context["request"]
        project = self.context["project"]
        
        status_value = validated_data.get("status", Task.Status.TODO)
        
        completed_at = (
            timezone.now()
            if status_value == Task.Status.COMPLETED
            else None
        )
        
        return Task.objects.create(
            project=project,
            created_by=request.user,
            assigned_to=assigned_to,
            completed_at=completed_at,
            **validated_data
        )
        
    def update(self, instance, validated_data):
        
        if "assigned_to_id" in validated_data:
            instance.assigned_to = validated_data.pop(
                "assigned_to_id"
            )
            
        for field, value in validated_data.items():
            setattr(instance, field, value)
            
        if instance.status == Task.Status.COMPLETED:
            if not instance.completed_at:
                instance.completed_at = timezone.now()
        else:
            instance.completed_at = None
                
        instance.save()
        return instance
    
class TaskStatusUpdateSerializer(serializers.ModelSerializer):
    
    class Meta:
        model = Task
        fields = ["status"]

    def validate(self, attrs):
        self.routed_to_review = False
        membership = self.context.get("membership")
        if membership is not None and self.instance is not None and "status" in attrs:
            resolved_status, routed_to_review = resolve_task_status_for_role(
                membership=membership,
                current_status=self.instance.status,
                requested_status=attrs["status"],
            )
            attrs["status"] = resolved_status
            self.routed_to_review = routed_to_review
        return attrs
        
class TaskCommentSerializer(serializers.ModelSerializer):
    
    author_name = serializers.SerializerMethodField()
    
    author_email = serializers.EmailField(source="author.email", read_only=True)
    
    class Meta:
        model = TaskComment
        fields = [
            "id",
            "author",
            "author_name",
            "author_email",
            "content",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "author",
            "author_name",
            "author_email",
            "created_at",
            "updated_at",
        ]
    
    def get_author_name(self, obj):
        return (obj.author.get_full_name() or obj.author.email.split("@")[0])
    
    def validate_content(self, value):
        
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Comment cannot be empty.")
        
        return value
    
class TaskAttachmentSerializer(serializers.ModelSerializer):
    
    uploaded_by_name = serializers.SerializerMethodField()
    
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
        ]
        read_only_fields = fields
        
    def get_uploaded_by_name(self, obj):
        return obj.uploaded_by.get_full_name() or obj.uploaded_by.email.split("@")[0]
    
class TaskAttachmentUploadSerializer(serializers.Serializer):
    
    file = serializers.FileField()
    
    MAX_FILE_SIZE = 25 * 1024 * 1024
    
    def validate_file(self, value):
        
        if value.size > self.MAX_FILE_SIZE:
            raise serializers.ValidationError("File size cannot exceed 25 MB.")
        
        return value