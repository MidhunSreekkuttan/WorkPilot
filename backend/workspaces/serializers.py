from uuid import uuid4

from django.db import transaction
from django.utils.text import slugify

from rest_framework import serializers
from .models import Workspace, WorkspaceInvitation, WorkspaceMembership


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
    last_seen_at = serializers.DateTimeField(source="user.last_seen_at", read_only=True)
    online = serializers.SerializerMethodField()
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
            "last_seen_at",
            "online",
            "assigned_projects_count",
            "joined_at",
        ]

    def get_full_name(self, obj):
        return obj.user.get_full_name() or obj.user.email.split("@")[0]

    def get_online(self, obj):
        online_threshold = self.context.get("online_threshold")
        last_seen = obj.user.last_seen_at
        return bool(last_seen and online_threshold and last_seen >= online_threshold)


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
    