import uuid

from django.conf import settings
from django.db import models

# Create your models here.

class Project(models.Model):
    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        ACTIVE = "active", "Active"
        ON_HOLD = "on_hold", "On Hold"
        COMPLETED = "completed", "Completed"
        ARCHIVED = "archived", "Archived"
        
    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False
    )
    
    workspace = models.ForeignKey(
        "workspaces.Workspace",
        on_delete=models.CASCADE,
        related_name="projects"
    )
    
    name = models.CharField(max_length=150)
    
    description = models.CharField(blank=True)
    
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.ACTIVE
    )
    
    start_date = models.DateField(null=True, blank=True)
    due_date = models.DateField(null=True, blank=True)
    
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_projects"
    )
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=["workspace", "status"])
        ]
        
    def __str__(self):
        return self.name
    
class ProjectMembership(models.Model):
    
    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False
    )
    
    project = models.ForeignKey(
        Project,
        on_delete=models.CASCADE,
        related_name="memberships"
    )
    
    membership = models.ForeignKey(
        "workspaces.WorkspaceMembership",
        on_delete=models.CASCADE,
        related_name="project_assignments"
    )
    
    added_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="project_members_added"
    )
    
    joined_at = models.DateTimeField(auto_now_add=True)
    
    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["project", "membership"],
                name="unique_project_member"
            )
        ]
        
    def __str__(self):
        return f"{self.membership.user.email} - {self.project.name}"


class ProjectConversation(models.Model):
    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )
    project = models.OneToOneField(
        Project,
        on_delete=models.CASCADE,
        related_name="discussion_conversation",
    )
    last_message_at = models.DateTimeField(null=True, blank=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-last_message_at", "-created_at"]
        indexes = [
            models.Index(fields=["last_message_at"]),
        ]

    @classmethod
    def get_or_create_for_project(cls, project):
        conversation, _ = cls.objects.get_or_create(project=project)
        return conversation

    def __str__(self):
        return f"ProjectDiscussion({self.project.name})"


class ProjectMessage(models.Model):
    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )
    conversation = models.ForeignKey(
        ProjectConversation,
        on_delete=models.CASCADE,
        related_name="messages",
        db_index=True,
    )
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="sent_project_messages",
    )
    content = models.TextField(blank=True, default="")
    attachment = models.ForeignKey(
        "workspaces.WorkspaceFile",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="discussion_messages",
    )
    attachment_name = models.CharField(max_length=255, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["created_at", "id"]
        indexes = [
            models.Index(fields=["conversation", "created_at", "id"]),
        ]

    def __str__(self):
        return f"ProjectMessage({self.conversation_id}, {self.sender_id})"


class ProjectDiscussionReadState(models.Model):
    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )
    conversation = models.ForeignKey(
        ProjectConversation,
        on_delete=models.CASCADE,
        related_name="read_states",
        db_index=True,
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="project_discussion_read_states",
        db_index=True,
    )
    last_read_message = models.ForeignKey(
        ProjectMessage,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="read_by_states",
    )
    last_read_at = models.DateTimeField(null=True, blank=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["conversation", "user"],
                name="unique_project_discussion_read_state",
            )
        ]
        indexes = [
            models.Index(fields=["conversation", "last_read_at"]),
        ]

    def __str__(self):
        return f"ProjectDiscussionReadState({self.conversation_id}, {self.user_id})"
