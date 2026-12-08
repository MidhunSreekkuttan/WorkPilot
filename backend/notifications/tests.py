from datetime import timedelta
from smtplib import SMTPException
from unittest.mock import MagicMock, patch

import requests
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.db import transaction
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from notifications.models import Notification, NotificationPreference
from notifications.services import create_bulk_notifications, create_notification
from projects.models import Project, ProjectMembership
from tasks.models import Task
from workspaces.models import Workspace, WorkspaceMembership

User = get_user_model()


class NotificationSystemTests(APITestCase):
    def setUp(self):
        self.now = timezone.now()
        self.manager = User.objects.create_user(
            email="manager@workpilot.dev",
            password="StrongPassword123!",
            first_name="Sarah",
            last_name="Kim",
            job_title="Engineering Manager",
        )
        self.member = User.objects.create_user(
            email="alex@workpilot.dev",
            password="StrongPassword123!",
            first_name="Alex",
            last_name="Chen",
            job_title="Frontend Engineer",
        )
        self.teammate = User.objects.create_user(
            email="david@workpilot.dev",
            password="StrongPassword123!",
            first_name="David",
            last_name="Lee",
            job_title="Backend Engineer",
        )
        self.outsider = User.objects.create_user(
            email="outsider@workpilot.dev",
            password="StrongPassword123!",
            first_name="Maya",
            last_name="Lin",
        )

        self.workspace = Workspace.objects.create(
            name="Core Engineering",
            slug="core-engineering--11223344",
            created_by=self.manager,
        )
        self.secondary_workspace = Workspace.objects.create(
            name="Design Studio",
            slug="design-studio--55667788",
            created_by=self.manager,
        )

        self.manager_membership = WorkspaceMembership.objects.create(
            workspace=self.workspace,
            user=self.manager,
            role=WorkspaceMembership.Role.MANAGER,
        )
        self.member_membership = WorkspaceMembership.objects.create(
            workspace=self.workspace,
            user=self.member,
            role=WorkspaceMembership.Role.MEMBER,
        )
        self.teammate_membership = WorkspaceMembership.objects.create(
            workspace=self.workspace,
            user=self.teammate,
            role=WorkspaceMembership.Role.MEMBER,
        )
        WorkspaceMembership.objects.create(
            workspace=self.secondary_workspace,
            user=self.manager,
            role=WorkspaceMembership.Role.MANAGER,
        )
        WorkspaceMembership.objects.create(
            workspace=self.secondary_workspace,
            user=self.member,
            role=WorkspaceMembership.Role.MEMBER,
        )

        self.project = Project.objects.create(
            workspace=self.workspace,
            name="Notification Platform",
            status=Project.Status.ACTIVE,
            created_by=self.manager,
        )
        ProjectMembership.objects.create(
            project=self.project,
            membership=self.manager_membership,
            added_by=self.manager,
        )
        ProjectMembership.objects.create(
            project=self.project,
            membership=self.member_membership,
            added_by=self.manager,
        )
        ProjectMembership.objects.create(
            project=self.project,
            membership=self.teammate_membership,
            added_by=self.manager,
        )

        self.list_url = reverse("notification-list")
        self.unread_count_url = reverse("notification-unread-count")
        self.mark_all_url = reverse("notification-mark-all-read")

    def test_self_notification_and_deduplication_in_service(self):
        self_notif = create_notification(
            recipient=self.manager,
            actor=self.manager,
            workspace=self.workspace,
            category=Notification.Category.TASK,
            notification_type=Notification.NotificationType.TASK_ASSIGNED,
            priority=Notification.Priority.HIGH,
            title="Self Trigger",
            message="Should not exist",
        )
        self.assertIsNone(self_notif)
        self.assertEqual(Notification.objects.count(), 0)

        bulk = create_bulk_notifications(
            recipients=[self.manager, self.member, self.member, self.teammate],
            actor=self.manager,
            workspace=self.workspace,
            category=Notification.Category.PROJECT,
            notification_type=Notification.NotificationType.PROJECT_STATUS_CHANGED,
            priority=Notification.Priority.MEDIUM,
            title="Dedup Check",
            message="Testing deduplication",
            target_url=f"/work-space/{self.workspace.id}/projects/{self.project.id}",
        )
        self.assertEqual(len(bulk), 2)
        self.assertEqual(
            set(Notification.objects.values_list("recipient_id", flat=True)),
            {self.member.id, self.teammate.id},
        )

    def test_ownership_permissions_unread_count_filters_and_mark_all_read(self):
        n1 = create_notification(
            recipient=self.member,
            actor=self.manager,
            workspace=self.workspace,
            category=Notification.Category.TASK,
            notification_type=Notification.NotificationType.TASK_ASSIGNED,
            priority=Notification.Priority.HIGH,
            title="Unread Task",
            message="In primary workspace",
        )
        n2 = create_notification(
            recipient=self.member,
            actor=self.manager,
            workspace=self.secondary_workspace,
            category=Notification.Category.PROJECT,
            notification_type=Notification.NotificationType.PROJECT_MEMBER_ADDED,
            priority=Notification.Priority.MEDIUM,
            title="Secondary Project",
            message="In secondary workspace",
        )
        other_notif = create_notification(
            recipient=self.teammate,
            actor=self.manager,
            workspace=self.workspace,
            category=Notification.Category.WORKSPACE,
            notification_type=Notification.NotificationType.WORKSPACE_ROLE_CHANGED,
            priority=Notification.Priority.HIGH,
            title="Teammate Only",
            message="Private notification",
        )

        # Unauthenticated rejected
        self.assertIn(
            self.client.get(self.list_url).status_code,
            (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
        )

        # Member cannot mark or delete teammate's notification
        self.client.force_authenticate(user=self.member)
        self.assertEqual(
            self.client.patch(
                reverse("notification-mark-read", kwargs={"notification_id": other_notif.id})
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.delete(
                reverse("notification-detail", kwargs={"notification_id": other_notif.id})
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Unread count & filters
        count_resp = self.client.get(self.unread_count_url)
        self.assertEqual(count_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(count_resp.json()["unread_count"], 2)

        scoped_count = self.client.get(
            self.unread_count_url, {"workspace_id": str(self.workspace.id)}
        )
        self.assertEqual(scoped_count.json()["unread_count"], 1)

        # Pagination + category filter
        list_resp = self.client.get(self.list_url, {"category": "task", "page_size": 1})
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(list_resp.json()["count"], 1)
        self.assertEqual(list_resp.json()["results"][0]["id"], n1.id)
        self.assertFalse(list_resp.json()["results"][0]["is_read"])

        # Mark single notification read
        read_resp = self.client.patch(
            reverse("notification-mark-read", kwargs={"notification_id": n1.id})
        )
        self.assertEqual(read_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(read_resp.json()["is_read"])
        self.assertIsNotNone(read_resp.json()["read_at"])

        # Unread filter now leaves only n2
        unread_list = self.client.get(self.list_url, {"is_read": "false"})
        self.assertEqual([item["id"] for item in unread_list.json()["results"]], [n2.id])

        # Scoped mark-all-read for secondary workspace
        mark_all_resp = self.client.post(
            self.mark_all_url,
            data={"workspace_id": str(self.secondary_workspace.id)},
            format="json",
        )
        self.assertEqual(mark_all_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(mark_all_resp.json()["marked_count"], 1)
        self.assertEqual(mark_all_resp.json()["unread_count"], 0)
        self.assertEqual(
            self.client.get(self.unread_count_url).json()["unread_count"],
            0,
        )

        # Teammate's unread notification remains untouched
        self.client.force_authenticate(user=self.teammate)
        self.assertEqual(
            self.client.get(self.unread_count_url).json()["unread_count"],
            1,
        )

        # Member deletes own notification
        self.client.force_authenticate(user=self.member)
        del_resp = self.client.delete(
            reverse("notification-detail", kwargs={"notification_id": n1.id})
        )
        self.assertEqual(del_resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Notification.objects.filter(id=n1.id).exists())

    def test_task_lifecycle_assignment_review_escalation_mentions_and_attachments(self):
        tasks_url = reverse(
            "task-list-create",
            kwargs={"workspace_id": self.workspace.id, "project_id": self.project.id},
        )

        # 1. Manager assigns task to member -> high-priority notification
        self.client.force_authenticate(user=self.manager)
        create_resp = self.client.post(
            tasks_url,
            data={
                "title": "Build webhook worker",
                "assigned_to_id": str(self.member_membership.id),
                "priority": "medium",
                "status": "in_progress",
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        task_id = create_resp.json()["id"]

        assigned_notif = Notification.objects.get(
            recipient=self.member,
            notification_type=Notification.NotificationType.TASK_ASSIGNED,
        )
        self.assertEqual(assigned_notif.priority, Notification.Priority.HIGH)
        self.assertEqual(
            assigned_notif.target_url,
            f"/work-space/{self.workspace.id}/my-tasks?task={task_id}",
        )

        detail_url = reverse(
            "task-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project.id,
                "task_id": task_id,
            },
        )

        # 2. Direct in_review selection is forbidden for members; requesting completed routes to In Review & notifies manager once
        self.client.force_authenticate(user=self.member)
        self.assertEqual(
            self.client.patch(
                detail_url,
                data={"status": "in_review"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        review_resp = self.client.patch(
            detail_url,
            data={"status": "completed"},
            format="json",
        )
        self.assertEqual(review_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(review_resp.json()["status"], "in_review")
        review_notifs = Notification.objects.filter(
            recipient=self.manager,
            notification_type=Notification.NotificationType.TASK_REVIEW_REQUESTED,
        )
        self.assertEqual(review_notifs.count(), 1)
        self.assertEqual(
            review_notifs.first().target_url,
            f"/work-space/{self.workspace.id}/tasks?task={task_id}",
        )

        # 3. Manager sends task back for revisions, escalates priority, and changes due date
        self.client.force_authenticate(user=self.manager)
        new_due = (self.now + timedelta(days=2)).isoformat()
        revise_resp = self.client.patch(
            detail_url,
            data={
                "status": "in_progress",
                "priority": "urgent",
                "due_date": new_due,
            },
            format="json",
        )
        self.assertEqual(revise_resp.status_code, status.HTTP_200_OK)
        member_types = set(
            Notification.objects.filter(recipient=self.member).values_list(
                "notification_type", flat=True
            )
        )
        self.assertTrue(
            {
                Notification.NotificationType.TASK_REVISION_REQUESTED,
                Notification.NotificationType.TASK_PRIORITY_CHANGED,
                Notification.NotificationType.TASK_DEADLINE_CHANGED,
            }.issubset(member_types)
        )

        # 4. Member comments mentioning @david -> David gets task_mentioned (not duplicate comment),
        #    Manager gets task_comment_added
        self.client.force_authenticate(user=self.member)
        comments_url = reverse(
            "task-comments",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project.id,
                "task_id": task_id,
            },
        )
        comment_resp = self.client.post(
            comments_url,
            data={"content": "Hey @david please double check retry headers."},
            format="json",
        )
        self.assertEqual(comment_resp.status_code, status.HTTP_201_CREATED)
        david_mention = Notification.objects.get(
            recipient=self.teammate,
            notification_type=Notification.NotificationType.TASK_MENTIONED,
        )
        self.assertEqual(
            david_mention.target_url,
            f"/work-space/{self.workspace.id}/projects/{self.project.id}?task={task_id}",
        )
        self.assertFalse(
            Notification.objects.filter(
                recipient=self.teammate,
                notification_type=Notification.NotificationType.TASK_COMMENT_ADDED,
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.manager,
                notification_type=Notification.NotificationType.TASK_COMMENT_ADDED,
            ).exists()
        )

        # 5. Proof-of-work attachment notifies manager (member self-notification skipped)
        self.client.force_authenticate(user=self.member)
        attach_url = reverse(
            "task-attachments",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project.id,
                "task_id": task_id,
            },
        )
        proof = SimpleUploadedFile("proof.txt", b"ok", content_type="text/plain")
        attach_resp = self.client.post(attach_url, data={"file": proof}, format="multipart")
        self.assertEqual(attach_resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.manager,
                notification_type=Notification.NotificationType.TASK_ATTACHMENT_UPLOADED,
            ).exists()
        )
        self.assertFalse(
            Notification.objects.filter(
                recipient=self.member,
                notification_type=Notification.NotificationType.TASK_ATTACHMENT_UPLOADED,
            ).exists()
        )

    def test_workspace_invite_role_change_removal_and_deletion_notifications(self):
        # 1. Workspace invite to existing user creates notification + single invite email
        self.client.force_authenticate(user=self.manager)
        invites_url = reverse(
            "workspace-invitation-create",
            kwargs={"workspace_id": self.workspace.id},
        )
        invite_resp = self.client.post(
            invites_url,
            data={"email": self.outsider.email, "role": "member"},
            format="json",
        )
        self.assertEqual(invite_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(mail.outbox), 1)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.outsider,
                notification_type=Notification.NotificationType.WORKSPACE_INVITE_RECEIVED,
                priority=Notification.Priority.HIGH,
                target_url="/work-space",
            ).exists()
        )

        # 2. Role promotion creates high-priority notification + email; SMTP failure won't roll back
        member_detail_url = reverse(
            "workspace-member-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "membership_id": self.member_membership.id,
            },
        )
        with patch(
            "backend.emails.EmailMultiAlternatives.send",
            side_effect=SMTPException("Temporary SMTP error"),
        ):
            with self.assertLogs("backend.emails", level="ERROR"):
                role_resp = self.client.patch(
                    member_detail_url,
                    data={"role": "manager"},
                    format="json",
                )
        self.assertEqual(role_resp.status_code, status.HTTP_200_OK)
        self.member_membership.refresh_from_db()
        self.assertEqual(self.member_membership.role, WorkspaceMembership.Role.MANAGER)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.member,
                notification_type=Notification.NotificationType.WORKSPACE_ROLE_CHANGED,
                priority=Notification.Priority.HIGH,
                target_url=f"/work-space/{self.workspace.id}/members",
            ).exists()
        )

        # 3. Member removal sends high-priority notification + email
        mail.outbox.clear()
        teammate_detail_url = reverse(
            "workspace-member-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "membership_id": self.teammate_membership.id,
            },
        )
        remove_resp = self.client.delete(teammate_detail_url)
        self.assertEqual(remove_resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn(self.teammate.email, mail.outbox[0].to)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.teammate,
                notification_type=Notification.NotificationType.WORKSPACE_MEMBER_REMOVED,
                priority=Notification.Priority.HIGH,
                target_url="/work-space",
            ).exists()
        )

        # 4. Workspace deletion leaves surviving notification for active members
        ws_detail_url = reverse(
            "workspace-detail",
            kwargs={"workspace_id": self.workspace.id},
        )
        del_ws_resp = self.client.delete(ws_detail_url)
        self.assertEqual(del_ws_resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Workspace.objects.filter(id=self.workspace.id).exists())
        deleted_notif = Notification.objects.get(
            recipient=self.member,
            notification_type=Notification.NotificationType.WORKSPACE_DELETED,
        )
        self.assertEqual(deleted_notif.priority, Notification.Priority.MEDIUM)
        self.assertEqual(deleted_notif.target_url, "/work-space")
        self.assertEqual(deleted_notif.data["workspace_id"], str(self.workspace.id))

    def test_project_addition_status_change_and_workspace_file_upload_notifications(self):
        self.client.force_authenticate(user=self.manager)

        # Create project adding member_membership initially
        projects_url = reverse(
            "project-list-create",
            kwargs={"workspace_id": self.workspace.id},
        )
        proj_resp = self.client.post(
            projects_url,
            data={
                "name": "Realtime Alerts",
                "status": "active",
                "member_ids": [str(self.member_membership.id)],
            },
            format="json",
        )
        self.assertEqual(proj_resp.status_code, status.HTTP_201_CREATED)
        proj_id = proj_resp.json()["id"]

        self.assertTrue(
            Notification.objects.filter(
                recipient=self.member,
                project_id=proj_id,
                notification_type=Notification.NotificationType.PROJECT_MEMBER_ADDED,
                target_url=f"/work-space/{self.workspace.id}/projects/{proj_id}",
            ).exists()
        )

        # Update project status -> notifies member
        proj_detail_url = reverse(
            "project-detail",
            kwargs={"workspace_id": self.workspace.id, "project_id": proj_id},
        )
        patch_resp = self.client.patch(
            proj_detail_url,
            data={"status": "completed"},
            format="json",
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.member,
                project_id=proj_id,
                notification_type=Notification.NotificationType.PROJECT_STATUS_CHANGED,
                priority=Notification.Priority.MEDIUM,
            ).exists()
        )

        # Workspace file upload -> notifies workspace members with low priority
        files_url = reverse(
            "workspace-files",
            kwargs={"workspace_id": self.workspace.id},
        )
        doc = SimpleUploadedFile("spec.pdf", b"%PDF-1.4", content_type="application/pdf")
        file_resp = self.client.post(files_url, data={"file": doc}, format="multipart")
        self.assertEqual(file_resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.member,
                workspace=self.workspace,
                notification_type=Notification.NotificationType.WORKSPACE_FILE_UPLOADED,
                priority=Notification.Priority.LOW,
                target_url=f"/work-space/{self.workspace.id}/files",
            ).exists()
        )

    def test_deadline_reminder_command_sends_and_deduplicates(self):
        due_soon_task = Task.objects.create(
            project=self.project,
            title="Finalize release notes",
            assigned_to=self.member_membership,
            created_by=self.manager,
            status=Task.Status.IN_PROGRESS,
            due_date=self.now + timedelta(hours=6),
        )
        overdue_task = Task.objects.create(
            project=self.project,
            title="Rotate staging keys",
            assigned_to=self.teammate_membership,
            created_by=self.manager,
            status=Task.Status.TODO,
            due_date=self.now - timedelta(hours=4),
        )
        # Completed & far-future tasks should be ignored
        Task.objects.create(
            project=self.project,
            title="Already finished",
            assigned_to=self.member_membership,
            created_by=self.manager,
            status=Task.Status.COMPLETED,
            due_date=self.now - timedelta(hours=2),
            completed_at=self.now - timedelta(hours=3),
        )
        Task.objects.create(
            project=self.project,
            title="Next sprint",
            assigned_to=self.member_membership,
            created_by=self.manager,
            status=Task.Status.TODO,
            due_date=self.now + timedelta(days=5),
        )

        mail.outbox.clear()
        call_command("send_task_deadline_notifications")

        self.assertEqual(
            Notification.objects.filter(
                recipient=self.member,
                task=due_soon_task,
                notification_type=Notification.NotificationType.TASK_DEADLINE_SOON,
                priority=Notification.Priority.HIGH,
            ).count(),
            1,
        )
        self.assertEqual(
            Notification.objects.filter(
                recipient=self.teammate,
                task=overdue_task,
                notification_type=Notification.NotificationType.TASK_OVERDUE,
                priority=Notification.Priority.HIGH,
            ).count(),
            1,
        )
        self.assertEqual(len(mail.outbox), 2)

        # Second invocation must not spam duplicates
        call_command("send_task_deadline_notifications")
        self.assertEqual(
            Notification.objects.filter(
                notification_type__in=[
                    Notification.NotificationType.TASK_DEADLINE_SOON,
                    Notification.NotificationType.TASK_OVERDUE,
                ]
            ).count(),
            2,
        )
        self.assertEqual(len(mail.outbox), 2)

    def test_notification_preferences_api_and_delivery_gating(self):
        prefs_url = reverse("notification-preferences")
        self.client.force_authenticate(user=self.member)

        # GET creates/returns defaults
        get_resp = self.client.get(prefs_url)
        self.assertEqual(get_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(get_resp.json()["in_app_enabled"])
        self.assertTrue(get_resp.json()["email_enabled"])
        self.assertTrue(get_resp.json()["low_priority_notifications"])

        # PATCH disables low_priority_notifications, email_enabled, and deadline_reminders
        patch_resp = self.client.patch(
            prefs_url,
            data={
                "low_priority_notifications": False,
                "email_enabled": False,
                "deadline_reminders": False,
            },
            format="json",
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertFalse(patch_resp.json()["low_priority_notifications"])
        self.assertFalse(patch_resp.json()["email_enabled"])
        self.assertFalse(patch_resp.json()["deadline_reminders"])

        # Low-priority file notification is suppressed
        suppressed_low = create_notification(
            recipient=self.member,
            actor=self.manager,
            workspace=self.workspace,
            category=Notification.Category.PROJECT,
            notification_type=Notification.NotificationType.WORKSPACE_FILE_UPLOADED,
            priority=Notification.Priority.LOW,
            title="New File",
            message="Low priority suppressed",
        )
        self.assertIsNone(suppressed_low)

        # Deadline reminder is suppressed
        suppressed_deadline = create_notification(
            recipient=self.member,
            actor=None,
            workspace=self.workspace,
            category=Notification.Category.TASK,
            notification_type=Notification.NotificationType.TASK_OVERDUE,
            priority=Notification.Priority.HIGH,
            title="Overdue",
            message="Suppressed deadline",
            send_email=True,
        )
        self.assertIsNone(suppressed_deadline)

        # High-priority workspace role change creates in-app notification, suppresses email
        mail.outbox.clear()
        role_notif = create_notification(
            recipient=self.member,
            actor=self.manager,
            workspace=self.workspace,
            category=Notification.Category.WORKSPACE,
            notification_type=Notification.NotificationType.WORKSPACE_ROLE_CHANGED,
            priority=Notification.Priority.HIGH,
            title="Role Changed",
            message="In-app still enabled",
            send_email=True,
        )
        self.assertIsNotNone(role_notif)
        self.assertEqual(len(mail.outbox), 0)

        # Re-enable email & disable in-app: email fires without storing DB row
        self.client.patch(
            prefs_url,
            data={"in_app_enabled": False, "email_enabled": True},
            format="json",
        )
        email_only = create_notification(
            recipient=self.member,
            actor=self.manager,
            workspace=self.workspace,
            category=Notification.Category.WORKSPACE,
            notification_type=Notification.NotificationType.WORKSPACE_ROLE_CHANGED,
            priority=Notification.Priority.HIGH,
            title="Email Only Role Alert",
            message="Delivered via email",
            send_email=True,
        )
        self.assertIsNone(email_only)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(
            NotificationPreference.objects.get(user=self.member).email_enabled,
            True,
        )

    @staticmethod
    def _collect_emitted_events(mock_post):
        events = []
        for call in mock_post.call_args_list:
            body = call.kwargs.get("json") or {}
            if "events" in body:
                events.extend(body["events"])
            else:
                events.append(body)
        return events

    @override_settings(
        REALTIME_ENABLED=True,
        REALTIME_SERVER_URL="http://127.0.0.1:3000",
        REALTIME_INTERNAL_SECRET="test-realtime-secret",
    )
    def test_realtime_notification_events_on_commit_and_preference_suppression(self):
        mock_response = MagicMock(status_code=200, text='{"ok":true}')

        with patch("notifications.realtime.requests.post", return_value=mock_response) as mock_post:
            with self.captureOnCommitCallbacks(execute=True):
                notif = create_notification(
                    recipient=self.member,
                    actor=self.manager,
                    workspace=self.workspace,
                    category=Notification.Category.TASK,
                    notification_type=Notification.NotificationType.TASK_ASSIGNED,
                    priority=Notification.Priority.HIGH,
                    title="Live Task",
                    message="Realtime dispatch check",
                )

            self.assertIsNotNone(notif)
            self.assertEqual(mock_post.call_count, 1)
            call_kwargs = mock_post.call_args.kwargs
            self.assertEqual(
                mock_post.call_args.args[0],
                "http://127.0.0.1:3000/internal/events/emit",
            )
            self.assertEqual(
                call_kwargs["headers"]["X-Internal-Secret"],
                "test-realtime-secret",
            )
            self.assertEqual(
                call_kwargs["timeout"],
                settings.REALTIME_TIMEOUT_SECONDS,
            )
            body = call_kwargs["json"]
            self.assertEqual(body["event"], "notification:new")
            self.assertEqual(body["userIds"], [str(self.member.id)])
            self.assertEqual(body["payload"]["notification"]["id"], notif.id)
            self.assertEqual(body["payload"]["unread_count"], 1)

            # Disabled in-app preference skips notification:new even if email fires
            mock_post.reset_mock()
            NotificationPreference.objects.create(
                user=self.member,
                in_app_enabled=False,
                email_enabled=True,
            )
            with self.captureOnCommitCallbacks(execute=True):
                suppressed = create_notification(
                    recipient=self.member,
                    actor=self.manager,
                    workspace=self.workspace,
                    category=Notification.Category.WORKSPACE,
                    notification_type=Notification.NotificationType.WORKSPACE_ROLE_CHANGED,
                    priority=Notification.Priority.HIGH,
                    title="Email Only",
                    message="No socket push expected",
                    send_email=True,
                )
            self.assertIsNone(suppressed)
            mock_post.assert_not_called()

    @override_settings(REALTIME_ENABLED=True)
    def test_realtime_bulk_read_read_all_delete_rollback_and_resilience(self):
        mock_response = MagicMock(status_code=200, text='{"ok":true}')

        with patch("notifications.realtime.requests.post", return_value=mock_response) as mock_post:
            # Rolled-back transaction never emits
            with self.captureOnCommitCallbacks(execute=True):
                try:
                    with transaction.atomic():
                        create_notification(
                            recipient=self.member,
                            actor=self.manager,
                            workspace=self.workspace,
                            category=Notification.Category.TASK,
                            notification_type=Notification.NotificationType.TASK_ASSIGNED,
                            title="Rollback Test",
                            message="Should not emit",
                        )
                        raise RuntimeError("Force rollback")
                except RuntimeError:
                    pass
            mock_post.assert_not_called()

            # Bulk notifications emit per-recipient notification:new payloads
            with self.captureOnCommitCallbacks(execute=True):
                created = create_bulk_notifications(
                    recipients=[self.member, self.teammate],
                    actor=self.manager,
                    workspace=self.workspace,
                    category=Notification.Category.PROJECT,
                    notification_type=Notification.NotificationType.PROJECT_STATUS_CHANGED,
                    title="Bulk Live",
                    message="Hello team",
                )
            self.assertEqual(len(created), 2)
            bulk_events = self._collect_emitted_events(mock_post)
            self.assertEqual(len(bulk_events), 2)
            self.assertEqual(
                {e["userIds"][0] for e in bulk_events},
                {str(self.member.id), str(self.teammate.id)},
            )
            self.assertTrue(all(e["event"] == "notification:new" for e in bulk_events))
            self.assertTrue(all(e["payload"]["unread_count"] == 1 for e in bulk_events))

            # Extra notification in secondary workspace for scoped mark-all-read check
            mock_post.reset_mock()
            with self.captureOnCommitCallbacks(execute=True):
                n_sec = create_notification(
                    recipient=self.member,
                    actor=self.manager,
                    workspace=self.secondary_workspace,
                    category=Notification.Category.PROJECT,
                    notification_type=Notification.NotificationType.PROJECT_MEMBER_ADDED,
                    title="Secondary Alert",
                    message="Scoped",
                )

            self.client.force_authenticate(user=self.member)
            member_primary_notif = next(n for n in created if n.recipient_id == self.member.id)

            # Single mark-read emits notification:read
            mock_post.reset_mock()
            with self.captureOnCommitCallbacks(execute=True):
                read_resp = self.client.patch(
                    reverse(
                        "notification-mark-read",
                        kwargs={"notification_id": member_primary_notif.id},
                    )
                )
            self.assertEqual(read_resp.status_code, status.HTTP_200_OK)
            read_events = self._collect_emitted_events(mock_post)
            self.assertEqual(len(read_events), 1)
            self.assertEqual(read_events[0]["event"], "notification:read")
            self.assertEqual(
                read_events[0]["payload"]["notification_id"],
                member_primary_notif.id,
            )
            self.assertEqual(read_events[0]["payload"]["unread_count"], 1)

            # Scoped mark-all-read emits notification:read_all
            mock_post.reset_mock()
            with self.captureOnCommitCallbacks(execute=True):
                all_resp = self.client.post(
                    self.mark_all_url,
                    data={"workspace_id": str(self.secondary_workspace.id)},
                    format="json",
                )
            self.assertEqual(all_resp.status_code, status.HTTP_200_OK)
            all_events = self._collect_emitted_events(mock_post)
            self.assertEqual(all_events[0]["event"], "notification:read_all")
            self.assertEqual(
                all_events[0]["payload"]["workspace_id"],
                str(self.secondary_workspace.id),
            )
            self.assertEqual(all_events[0]["payload"]["unread_count"], 0)

            # Delete emits notification:deleted
            mock_post.reset_mock()
            with self.captureOnCommitCallbacks(execute=True):
                del_resp = self.client.delete(
                    reverse("notification-detail", kwargs={"notification_id": n_sec.id})
                )
            self.assertEqual(del_resp.status_code, status.HTTP_204_NO_CONTENT)
            del_events = self._collect_emitted_events(mock_post)
            self.assertEqual(del_events[0]["event"], "notification:deleted")
            self.assertEqual(del_events[0]["payload"]["notification_id"], n_sec.id)
            self.assertEqual(del_events[0]["payload"]["unread_count"], 0)

        # Downed Node server never causes notification creation to fail
        with patch(
            "notifications.realtime.requests.post",
            side_effect=requests.ConnectionError("Connection refused"),
        ):
            with self.assertLogs("notifications.realtime", level="WARNING"):
                with self.captureOnCommitCallbacks(execute=True):
                    resilient_notif = create_notification(
                        recipient=self.teammate,
                        actor=self.manager,
                        workspace=self.workspace,
                        category=Notification.Category.TASK,
                        notification_type=Notification.NotificationType.TASK_ASSIGNED,
                        title="Resilient",
                        message="Saved despite node outage",
                    )
        self.assertIsNotNone(resilient_notif)
        self.assertTrue(Notification.objects.filter(id=resilient_notif.id).exists())
