import re
from uuid import uuid4

from django.db import transaction
from django.utils.text import slugify

from rest_framework import serializers
from .models import Workspace, WorkspaceFile, WorkspaceInvitation, WorkspaceMembership


def serialize_workspace_actor(user, membership=None):
    """Build a consistent user + optional workspace membership summary payload."""
    if not user:
        return None
    return {
        "id": str(user.id),
        "user_id": str(user.id),
        "membership_id": str(membership.id) if membership else None,
        "full_name": user.get_full_name() or user.email.split("@")[0],
        "email": user.email,
        "avatar_url": user.avatar_url or "",
        "job_title": user.job_title or "",
        "workspace_role": membership.role if membership else None,
    }

class WorkspaceSerializer(serializers.ModelSerializer):
    
    class Meta:
        model = Workspace
        fields = [
            "id",
            "name",
            "slug",
            "description",
            "avatar_color",
            "estimated_team_size",
            "created_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "slug",
            "created_by",
            "created_at",
            "updated_at",
        ]
        
class WorkspaceCreateSerializer(serializers.ModelSerializer):
    
    class Meta:
        model = Workspace
        
        fields = [
            "name",
            "description",
            "avatar_color",
            "estimated_team_size",
        ]
        
    def validate_name(self, value):
        value = value.strip()
        
        if not value:
            raise serializers.ValidationError("Workspace name cannot be empty.")
        return value
    
    @transaction.atomic
    def create(self, validated_data):
        
        user = self.context["request"].user
        
        base_slug = slugify(validated_data["name"]) or "Workspace"
        
        # Generate a unique workspace slug.
        slug = f"{base_slug[:110]}--{uuid4().hex[:8]}"
        
        workspace = Workspace.objects.create(
            **validated_data,
            slug=slug,
            created_by=user
        )
        
        # Creator automatically becomes manager.
        WorkspaceMembership.objects.create(
            workspace=workspace,
            user=user,
            role=WorkspaceMembership.Role.MANAGER
        )
        
        return workspace
    
class WorkspaceUpdateSerializer(serializers.ModelSerializer):

    class Meta:
        model = Workspace

        fields = [
            "name",
            "description",
            "avatar_color",
            "estimated_team_size",
        ]

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Workspace name cannot be empty.")
        return value

    def validate_avatar_color(self, value):
        value = value.strip().lower()
        if not re.fullmatch(r"#[0-9a-f]{6}", value):
            raise serializers.ValidationError(
                "Avatar color must be a 6-digit hex color (e.g. #ff6a00)."
            )
        return value
        
class WorkspaceListSerializer(serializers.ModelSerializer):
    
    role = serializers.CharField(
        source="current_role",
        read_only=True
    )
    
    member_count = serializers.IntegerField(read_only=True)
    project_count = serializers.IntegerField(read_only=True)
    
    class Meta:
        model = Workspace
        
        fields = [
            "id",
            "name",
            "slug",
            "description",
            "avatar_color",
            "role",
            "member_count",
            "project_count",
            "created_at",
        ]
        
class WorkspaceMemberSerializer(serializers.ModelSerializer):
    
    user_id = serializers.ReadOnlyField(source="user.id")
    email = serializers.EmailField(source="user.email", read_only=True)
    first_name = serializers.CharField(source="user.first_name", read_only=True)
    last_name = serializers.CharField(source="user.last_name", read_only=True)
    full_name = serializers.SerializerMethodField()
    avatar_url = serializers.CharField(source="user.avatar_url", read_only=True)
    job_title = serializers.CharField(source="user.job_title", read_only=True)
    assigned_projects_count = serializers.IntegerField(read_only=True, default=0)
    
    class Meta:
        model = WorkspaceMembership
        
        fields = [
            "id",
            "user_id",
            "email",
            "first_name",
            "last_name",
            "full_name",
            "avatar_url",
            "job_title",
            "role",
            "assigned_projects_count",
            "joined_at",
        ]

    def get_full_name(self, obj):
        return obj.user.get_full_name() or obj.user.email.split("@")[0]


class WorkspaceInvitationSerializer(serializers.ModelSerializer):

    invited_by_name = serializers.SerializerMethodField()

    class Meta:
        model = WorkspaceInvitation
        fields = [
            "id",
            "email",
            "role",
            "status",
            "invited_by_name",
            "expires_at",
            "created_at",
        ]
        read_only_fields = fields

    def get_invited_by_name(self, obj):
        if not obj.invited_by:
            return "Manager"
        return obj.invited_by.get_full_name() or obj.invited_by.email.split("@")[0]
        
class AcceptInvitationSerializer(serializers.Serializer):
    
    token = serializers.CharField(max_length=128, trim_whitespace=True)


def infer_workspace_file_type(filename):
    """Map a filename extension to a normalized file category."""
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext == "pdf":
        return "pdf"
    if ext in ("json", "md", "js", "jsx", "ts", "tsx", "py", "yml", "yaml", "xml", "csv", "txt", "sql", "html", "css"):
        return "code"
    if ext in ("doc", "docx", "rtf", "odt"):
        return "word"
    if ext in ("png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"):
        return "image"
    return "other"


class WorkspaceFileSerializer(serializers.ModelSerializer):
    file_type = serializers.SerializerMethodField()
    scope = serializers.SerializerMethodField()
    project_id = serializers.SerializerMethodField()
    project_name = serializers.SerializerMethodField()
    project_code = serializers.SerializerMethodField()
    uploaded_by_name = serializers.SerializerMethodField()
    uploaded_by_email = serializers.EmailField(source="uploaded_by.email", read_only=True)
    uploaded_by_avatar_url = serializers.CharField(source="uploaded_by.avatar_url", read_only=True)

    class Meta:
        model = WorkspaceFile
        fields = [
            "id",
            "workspace",
            "project",
            "project_id",
            "project_name",
            "project_code",
            "scope",
            "name",
            "file_type",
            "content_type",
            "size_bytes",
            "uploaded_by",
            "uploaded_by_name",
            "uploaded_by_email",
            "uploaded_by_avatar_url",
            "uploaded_at",
        ]
        read_only_fields = fields

    def get_file_type(self, obj):
        return infer_workspace_file_type(obj.name or "")

    def get_scope(self, obj):
        return "project" if obj.project_id else "workspace"

    def get_project_id(self, obj):
        return str(obj.project_id) if obj.project_id else None

    def get_project_name(self, obj):
        return obj.project.name if obj.project_id and obj.project else None

    def get_project_code(self, obj):
        if not obj.project_id:
            return None
        code_map = self.context.get("project_code_map", {})
        return code_map.get(obj.project_id) or (
            f"PRJ-{str(obj.project_id).split('-')[0][:4].upper()}"
        )

    def get_uploaded_by_name(self, obj):
        if not obj.uploaded_by:
            return "Unknown"
        return obj.uploaded_by.get_full_name() or obj.uploaded_by.email.split("@")[0]


class WorkspaceFileUploadSerializer(serializers.Serializer):
    file = serializers.FileField()
    name = serializers.CharField(max_length=255, required=False, allow_blank=True)
    project_id = serializers.UUIDField(required=False, allow_null=True)

    MAX_FILE_SIZE = 25 * 1024 * 1024

    def validate_file(self, value):
        if value.size > self.MAX_FILE_SIZE:
            raise serializers.ValidationError("File size cannot exceed 25 MB.")
        return value
    