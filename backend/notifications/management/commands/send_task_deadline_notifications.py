from datetime import timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from notifications.models import Notification
from notifications.services import create_notification, get_task_target_url
from tasks.models import Task
from workspaces.models import WorkspaceMembership


def _has_existing_deadline_reminder(*, recipient, task, notification_type, due_iso):
    existing_qs = Notification.objects.filter(
        recipient=recipient,
        task=task,
        notification_type=notification_type,
    ).only("id", "data")

    for existing in existing_qs:
        payload = existing.data or {}
        if payload.get("due_date") == due_iso:
            return True
    return False


class Command(BaseCommand):
    help = (
        "Send deduplicated high-priority in-app and email notifications for "
        "tasks due within 24 hours or already overdue."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Preview eligible tasks without creating notifications or sending emails.",
        )

    def handle(self, *args, **options):
        dry_run = options.get("dry_run", False)
        now = timezone.now()
        soon_cutoff = now + timedelta(hours=24)

        candidate_tasks = (
            Task.objects.exclude(status=Task.Status.COMPLETED)
            .filter(
                due_date__isnull=False,
                due_date__lte=soon_cutoff,
                assigned_to__isnull=False,
                assigned_to__status=WorkspaceMembership.Status.ACTIVE,
                assigned_to__user__is_active=True,
            )
            .select_related(
                "project",
                "project__workspace",
                "assigned_to",
                "assigned_to__user",
            )
        )

        due_soon_sent = 0
        overdue_sent = 0
        skipped = 0

        for task in candidate_tasks:
            assignee_membership = task.assigned_to
            recipient = assignee_membership.user
            due_iso = task.due_date.isoformat()
            is_overdue = task.due_date <= now

            if is_overdue:
                notification_type = Notification.NotificationType.TASK_OVERDUE
                title = f'Task Overdue: "{task.title}"'
                due_str = task.due_date.strftime("%b %d, %Y %H:%M UTC")
                message = (
                    f'"{task.title}" in {task.project.name} passed its due date ({due_str}).'
                )
            else:
                notification_type = Notification.NotificationType.TASK_DEADLINE_SOON
                title = f'Task Due Soon: "{task.title}"'
                remaining_hours = max(
                    1, int((task.due_date - now).total_seconds() // 3600)
                )
                message = (
                    f'"{task.title}" in {task.project.name} is due in about '
                    f"{remaining_hours}h."
                )

            if _has_existing_deadline_reminder(
                recipient=recipient,
                task=task,
                notification_type=notification_type,
                due_iso=due_iso,
            ):
                skipped += 1
                continue

            if dry_run:
                if is_overdue:
                    overdue_sent += 1
                else:
                    due_soon_sent += 1
                continue

            workspace = task.project.workspace
            target_url = get_task_target_url(
                workspace.id,
                task.project_id,
                task.id,
                recipient_role=assignee_membership.role,
                is_assignee=True,
            )

            created = create_notification(
                recipient=recipient,
                actor=None,
                workspace=workspace,
                project=task.project,
                task=task,
                category=Notification.Category.TASK,
                notification_type=notification_type,
                priority=Notification.Priority.HIGH,
                title=title,
                message=message,
                target_url=target_url,
                data={
                    "due_date": due_iso,
                    "reminder_stage": "overdue" if is_overdue else "due_soon",
                },
                send_email=True,
                email_cta_label="View Task",
                email_context_label=f"{workspace.name} • {task.project.name}",
            )

            if created:
                if is_overdue:
                    overdue_sent += 1
                else:
                    due_soon_sent += 1
            else:
                skipped += 1

        summary = (
            f"Deadline reminders complete "
            f"(due_soon={due_soon_sent}, overdue={overdue_sent}, skipped={skipped}"
            f"{', dry_run=True' if dry_run else ''})."
        )
        self.stdout.write(self.style.SUCCESS(summary))
        return summary

