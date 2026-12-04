from django.contrib import admin

from .models import Notification, NotificationPreference


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = (
        "title",
        "recipient",
        "category",
        "notification_type",
        "priority",
        "is_read",
        "created_at",
    )
    list_filter = ("category", "priority", "is_read", "created_at")
    search_fields = ("title", "message", "recipient__email", "notification_type")
    readonly_fields = ("created_at", "read_at")


@admin.register(NotificationPreference)
class NotificationPreferenceAdmin(admin.ModelAdmin):
    list_display = (
        "user",
        "in_app_enabled",
        "email_enabled",
        "task_notifications",
        "deadline_reminders",
        "workspace_notifications",
        "project_notifications",
        "low_priority_notifications",
        "updated_at",
    )
    search_fields = ("user__email",)
    readonly_fields = ("updated_at",)

