from django.conf import settings
from django.db import models
from django.utils import timezone


class Notification(models.Model):
    class Category(models.TextChoices):
        TASK = "task", "Task"
        WORKSPACE = "workspace", "Workspace"
        PROJECT = "project", "Project"
        SOCIAL = "social", "Social"

    class Priority(models.TextChoices):
        LOW = "low", "Low"
        MEDIUM = "medium", "Medium"
        HIGH = "high", "High"

    class NotificationType(models.TextChoices):
        TASK_ASSIGNED = "task_assigned", "Task Assigned"
        TASK_STATUS_UPDATED = "task_status_updated", "Task Status Updated"
        TASK_REVIEW_REQUESTED = "task_review_requested", "Task Review Requested"
        TASK_REVISION_REQUESTED = "task_revision_requested", "Task Revision Requested"
        TASK_PRIORITY_CHANGED = "task_priority_changed", "Task Priority Changed"
        TASK_DEADLINE_CHANGED = "task_deadline_changed", "Task Deadline Changed"
        TASK_COMMENT_ADDED = "task_comment_added", "Task Comment Added"
        TASK_MENTIONED = "task_mentioned", "Mentioned in Task Comment"
        TASK_ATTACHMENT_UPLOADED = "task_attachment_uploaded", "Task Attachment Uploaded"
        TASK_DEADLINE_SOON = "task_deadline_soon", "Task Due Soon"
        TASK_OVERDUE = "task_overdue", "Task Overdue"

        WORKSPACE_INVITE_RECEIVED = "workspace_invite_received", "Workspace Invite Received"
        WORKSPACE_ROLE_CHANGED = "workspace_role_changed", "Workspace Role Changed"
        WORKSPACE_MEMBER_REMOVED = "workspace_member_removed", "Removed from Workspace"
        WORKSPACE_DELETED = "workspace_deleted", "Workspace Deleted"

        PROJECT_MEMBER_ADDED = "project_member_added", "Added to Project"
        PROJECT_STATUS_CHANGED = "project_status_changed", "Project Status Changed"
        WORKSPACE_FILE_UPLOADED = "workspace_file_uploaded", "File Uploaded"

        FRIEND_REQUEST_RECEIVED = "friend_request_received", "Friend Request Received"
        FRIEND_REQUEST_ACCEPTED = "friend_request_accepted", "Friend Request Accepted"
        CHAT_MESSAGE_RECEIVED = "chat_message_received", "Chat Message Received"

    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
    )

    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="triggered_notifications",
    )

    workspace = models.ForeignKey(
        "workspaces.Workspace",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="notifications",
    )

    project = models.ForeignKey(
        "projects.Project",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="notifications",
    )

    task = models.ForeignKey(
        "tasks.Task",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="notifications",
    )

    category = models.CharField(
        max_length=20,
        choices=Category.choices,
        default=Category.TASK,
        db_index=True,
    )
    notification_type = models.CharField(
        max_length=60,
        choices=NotificationType.choices,
        blank=True,
        default="",
        db_index=True,
    )
    priority = models.CharField(
        max_length=10,
        choices=Priority.choices,
        default=Priority.MEDIUM,
    )

    kind = models.CharField(max_length=50, blank=True, default="")
    title = models.CharField(max_length=200)
    message = models.TextField(blank=True, default="")
    body = models.TextField(blank=True, default="")
    target_url = models.CharField(max_length=500, blank=True)
    data = models.JSONField(default=dict, blank=True)
    is_read = models.BooleanField(default=False, db_index=True)
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["recipient", "read_at", "created_at"]),
            models.Index(fields=["recipient", "is_read", "-created_at"]),
            models.Index(fields=["recipient", "category", "-created_at"]),
        ]

    def mark_as_read(self):
        if not self.is_read or self.read_at is None:
            self.is_read = True
            self.read_at = self.read_at or timezone.now()
            self.save(update_fields=["is_read", "read_at"])

    def __str__(self):
        return self.title


class NotificationPreference(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notification_preferences",
    )

    # Delivery channels
    in_app_enabled = models.BooleanField(default=True)
    email_enabled = models.BooleanField(default=True)

    # Categories & activity (Tasks, Workspaces, Projects & Files)
    task_notifications = models.BooleanField(default=True)
    deadline_reminders = models.BooleanField(default=True)
    workspace_notifications = models.BooleanField(default=True)
    project_notifications = models.BooleanField(default=True)
    social_notifications = models.BooleanField(default=True)
    low_priority_notifications = models.BooleanField(default=True)

    updated_at = models.DateTimeField(auto_now=True)

    @classmethod
    def default_values(cls):
        return {
            "in_app_enabled": True,
            "email_enabled": True,
            "task_notifications": True,
            "deadline_reminders": True,
            "workspace_notifications": True,
            "project_notifications": True,
            "social_notifications": True,
            "low_priority_notifications": True,
        }

    def __str__(self):
        return f"Preferences for {self.user}"
