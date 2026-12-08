from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from notifications.models import Notification
from projects.models import Project, ProjectMembership
from tasks.models import Task, TaskAttachment, TaskComment
from workspaces.models import Workspace, WorkspaceMembership

User = get_user_model()


class WorkspaceAndMemberTasksAPITests(APITestCase):
    def setUp(self):
        self.now = timezone.now()
        self.manager_user = User.objects.create_user(
            email="manager@workpilot.dev",
            password="StrongPassword123!",
            first_name="Sarah",
            last_name="Kim",
        )
        self.member_user = User.objects.create_user(
            email="dev@workpilot.dev",
            password="StrongPassword123!",
            first_name="Alex",
            last_name="Chen",
        )
        self.outsider_user = User.objects.create_user(
            email="outsider@workpilot.dev",
            password="StrongPassword123!",
            first_name="Chris",
            last_name="Walker",
        )

        self.workspace = Workspace.objects.create(
            name="Core Hub",
            slug="core-hub--55667788",
            created_by=self.manager_user,
        )
        self.manager_membership = WorkspaceMembership.objects.create(
            workspace=self.workspace,
            user=self.manager_user,
            role=WorkspaceMembership.Role.MANAGER,
        )
        self.member_membership = WorkspaceMembership.objects.create(
            workspace=self.workspace,
            user=self.member_user,
            role=WorkspaceMembership.Role.MEMBER,
        )

        self.project_alpha = Project.objects.create(
            workspace=self.workspace,
            name="Alpha API",
            status=Project.Status.ACTIVE,
            created_by=self.manager_user,
        )
        self.project_beta = Project.objects.create(
            workspace=self.workspace,
            name="Beta Internal",
            status=Project.Status.ACTIVE,
            created_by=self.manager_user,
        )

        ProjectMembership.objects.create(
            project=self.project_alpha,
            membership=self.manager_membership,
            added_by=self.manager_user,
        )
        ProjectMembership.objects.create(
            project=self.project_alpha,
            membership=self.member_membership,
            added_by=self.manager_user,
        )
        ProjectMembership.objects.create(
            project=self.project_beta,
            membership=self.manager_membership,
            added_by=self.manager_user,
        )

        self.member_task = Task.objects.create(
            project=self.project_alpha,
            title="Implement rate limiter",
            assigned_to=self.member_membership,
            created_by=self.manager_user,
            status=Task.Status.IN_PROGRESS,
            priority=Task.Priority.HIGH,
            due_date=self.now - timedelta(hours=3),
        )
        self.manager_alpha_task = Task.objects.create(
            project=self.project_alpha,
            title="Review metrics alert",
            assigned_to=self.manager_membership,
            created_by=self.manager_user,
            status=Task.Status.IN_REVIEW,
            priority=Task.Priority.MEDIUM,
        )
        self.beta_task = Task.objects.create(
            project=self.project_beta,
            title="Private infra cleanup",
            assigned_to=self.manager_membership,
            created_by=self.manager_user,
            status=Task.Status.TODO,
            priority=Task.Priority.URGENT,
        )

        self.workspace_tasks_url = reverse(
            "workspace-tasks",
            kwargs={"workspace_id": self.workspace.id},
        )

    def test_workspace_tasks_scoping_filters_and_project_codes(self):
        self.client.force_authenticate(user=self.outsider_user)
        self.assertEqual(
            self.client.get(self.workspace_tasks_url).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # Manager sees all 3 tasks across both projects with PRJ codes
        self.client.force_authenticate(user=self.manager_user)
        manager_resp = self.client.get(self.workspace_tasks_url)
        self.assertEqual(manager_resp.status_code, status.HTTP_200_OK)
        items = manager_resp.json()
        self.assertEqual(len(items), 3)
        by_id = {item["id"]: item for item in items}
        self.assertEqual(by_id[str(self.member_task.id)]["project_code"], "PRJ-01")
        self.assertEqual(by_id[str(self.member_task.id)]["project_name"], "Alpha API")
        self.assertEqual(by_id[str(self.beta_task.id)]["project_code"], "PRJ-02")

        # Filters (?overdue=true, ?project=...)
        overdue_resp = self.client.get(self.workspace_tasks_url, {"overdue": "true"})
        self.assertEqual(overdue_resp.status_code, status.HTTP_200_OK)
        self.assertEqual([t["id"] for t in overdue_resp.json()], [str(self.member_task.id)])

        # Member only sees Alpha tasks; ?mine=true returns only tasks assigned to member
        self.client.force_authenticate(user=self.member_user)
        member_all = self.client.get(self.workspace_tasks_url)
        self.assertEqual(member_all.status_code, status.HTTP_200_OK)
        self.assertEqual(
            {t["id"] for t in member_all.json()},
            {str(self.member_task.id), str(self.manager_alpha_task.id)},
        )

        mine_resp = self.client.get(self.workspace_tasks_url, {"mine": "true"})
        self.assertEqual(mine_resp.status_code, status.HTTP_200_OK)
        self.assertEqual([t["id"] for t in mine_resp.json()], [str(self.member_task.id)])

    def test_member_status_update_comments_and_attachments(self):
        self.client.force_authenticate(user=self.member_user)
        detail_url = reverse(
            "task-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project_alpha.id,
                "task_id": self.member_task.id,
            },
        )
        other_detail_url = reverse(
            "task-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project_alpha.id,
                "task_id": self.manager_alpha_task.id,
            },
        )

        # Member cannot edit another user's task or non-status fields
        self.assertEqual(
            self.client.patch(
                other_detail_url, data={"status": "completed"}, format="json"
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.patch(
                detail_url, data={"title": "Hijacked"}, format="json"
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Member submitting completion routes to in_review awaiting manager approval
        status_resp = self.client.patch(
            detail_url, data={"status": "completed"}, format="json"
        )
        self.assertEqual(status_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(status_resp.json()["status"], "in_review")
        self.assertTrue(status_resp.json().get("submitted_for_review"))
        self.assertIsNone(status_resp.json()["completed_at"])

        # Member posts, edits, and deletes own comment
        comments_url = reverse(
            "task-comments",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project_alpha.id,
                "task_id": self.member_task.id,
            },
        )
        comment_resp = self.client.post(
            comments_url, data={"content": "Added unit coverage"}, format="json"
        )
        self.assertEqual(comment_resp.status_code, status.HTTP_201_CREATED)
        comment_id = comment_resp.json()["id"]

        comment_detail_url = reverse(
            "task-comment-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project_alpha.id,
                "task_id": self.member_task.id,
                "comment_id": comment_id,
            },
        )
        self.assertEqual(
            self.client.patch(
                comment_detail_url,
                data={"content": "Added unit coverage & benchmark"},
                format="json",
            ).status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.delete(comment_detail_url).status_code,
            status.HTTP_204_NO_CONTENT,
        )

        # Member uploads, downloads, and deletes own attachment
        attachments_url = reverse(
            "task-attachments",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project_alpha.id,
                "task_id": self.member_task.id,
            },
        )
        uploaded = SimpleUploadedFile(
            "benchmark.txt", b"latency=4ms", content_type="text/plain"
        )
        attach_resp = self.client.post(
            attachments_url, data={"file": uploaded}, format="multipart"
        )
        self.assertEqual(attach_resp.status_code, status.HTTP_201_CREATED)
        attachment_id = attach_resp.json()["id"]

        download_url = reverse(
            "task-attachment-download",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project_alpha.id,
                "task_id": self.member_task.id,
                "attachment_id": attachment_id,
            },
        )
        dl_resp = self.client.get(download_url)
        self.assertEqual(dl_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(b"".join(dl_resp.streaming_content), b"latency=4ms")
        if getattr(dl_resp, "file_to_stream", None):
            dl_resp.file_to_stream.close()

        attach_detail_url = reverse(
            "task-attachment-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project_alpha.id,
                "task_id": self.member_task.id,
                "attachment_id": attachment_id,
            },
        )
        self.assertEqual(
            self.client.delete(attach_detail_url).status_code,
            status.HTTP_204_NO_CONTENT,
        )

    def test_unassigned_member_blocked_on_project_tasks_comments_attachments_and_filter(self):
        beta_comment = TaskComment.objects.create(
            task=self.beta_task,
            author=self.manager_user,
            content="Private infra comment",
        )
        beta_att = TaskAttachment.objects.create(
            task=self.beta_task,
            uploaded_by=self.manager_user,
            original_filename="infra.key",
            content_type="text/plain",
            size_bytes=5,
            file_data=b"12345",
        )

        # Second workspace manager NOT added to project_beta still has full access
        second_manager = User.objects.create_user(
            email="mgr2@workpilot.dev",
            password="StrongPassword123!",
            first_name="Liam",
            last_name="Ross",
        )
        WorkspaceMembership.objects.create(
            workspace=self.workspace,
            user=second_manager,
            role=WorkspaceMembership.Role.MANAGER,
        )

        beta_tasks_url = reverse(
            "task-list-create",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project_beta.id,
            },
        )
        beta_detail_url = reverse(
            "task-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project_beta.id,
                "task_id": self.beta_task.id,
            },
        )
        beta_comments_url = reverse(
            "task-comments",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project_beta.id,
                "task_id": self.beta_task.id,
            },
        )
        beta_comment_detail_url = reverse(
            "task-comment-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project_beta.id,
                "task_id": self.beta_task.id,
                "comment_id": beta_comment.id,
            },
        )
        beta_attachments_url = reverse(
            "task-attachments",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project_beta.id,
                "task_id": self.beta_task.id,
            },
        )
        beta_download_url = reverse(
            "task-attachment-download",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project_beta.id,
                "task_id": self.beta_task.id,
                "attachment_id": beta_att.id,
            },
        )

        self.client.force_authenticate(user=self.member_user)
        # Regular member allowed on own project filter, blocked with 403 on unassigned project filter
        self.assertEqual(
            self.client.get(
                self.workspace_tasks_url,
                {"project": str(self.project_alpha.id)},
            ).status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.get(
                self.workspace_tasks_url,
                {"project": str(self.project_beta.id)},
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        for url in (
            beta_tasks_url,
            beta_detail_url,
            beta_comments_url,
            beta_attachments_url,
            beta_download_url,
        ):
            self.assertEqual(self.client.get(url).status_code, status.HTTP_403_FORBIDDEN)

        self.assertEqual(
            self.client.patch(
                beta_detail_url, data={"status": "completed"}, format="json"
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(
                beta_comments_url, data={"content": "Nope"}, format="json"
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.delete(beta_comment_detail_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Workspace manager without ProjectMembership has full access
        self.client.force_authenticate(user=second_manager)
        self.assertEqual(
            self.client.get(
                self.workspace_tasks_url,
                {"project": str(self.project_beta.id)},
            ).status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(self.client.get(beta_tasks_url).status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get(beta_detail_url).status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get(beta_comments_url).status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get(beta_attachments_url).status_code, status.HTTP_200_OK)
        dl = self.client.get(beta_download_url)
        self.assertEqual(dl.status_code, status.HTTP_200_OK)
        self.assertEqual(b"".join(dl.streaming_content), b"12345")

    def test_role_based_task_status_transition_rules_and_complete_lock(self):
        detail_url = reverse(
            "task-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project_alpha.id,
                "task_id": self.member_task.id,
            },
        )

        # Member starts at in_progress -> cannot directly select in_review or blocked
        self.client.force_authenticate(user=self.member_user)
        for forbidden_status in (Task.Status.IN_REVIEW, Task.Status.BLOCKED):
            resp = self.client.patch(
                detail_url,
                data={"status": forbidden_status},
                format="json",
            )
            self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)
            self.member_task.refresh_from_db()
            self.assertEqual(self.member_task.status, Task.Status.IN_PROGRESS)

        # Member can freely switch between allowed non-restricted statuses (todo <-> in_progress)
        to_todo = self.client.patch(
            detail_url, data={"status": Task.Status.TODO}, format="json"
        )
        self.assertEqual(to_todo.status_code, status.HTTP_200_OK)
        self.assertEqual(to_todo.json()["status"], Task.Status.TODO)

        back_in_progress = self.client.patch(
            detail_url, data={"status": Task.Status.IN_PROGRESS}, format="json"
        )
        self.assertEqual(back_in_progress.status_code, status.HTTP_200_OK)
        self.assertEqual(back_in_progress.json()["status"], Task.Status.IN_PROGRESS)

        # Member requesting completed from todo or in_progress routes to in_review (NOT completed)
        to_review_resp = self.client.patch(
            detail_url, data={"status": Task.Status.COMPLETED}, format="json"
        )
        self.assertEqual(to_review_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(to_review_resp.json()["status"], Task.Status.IN_REVIEW)
        self.assertTrue(to_review_resp.json()["submitted_for_review"])
        self.assertIn("manager review", to_review_resp.json()["workflow_message"].lower())
        self.assertIsNone(to_review_resp.json()["completed_at"])
        self.member_task.refresh_from_db()
        self.assertEqual(self.member_task.status, Task.Status.IN_REVIEW)
        self.assertIsNone(self.member_task.completed_at)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.manager_user,
                task=self.member_task,
                notification_type=Notification.NotificationType.TASK_REVIEW_REQUESTED,
            ).exists()
        )

        # No-op payloads on an in_review task are allowed without false rejection
        noop_review = self.client.patch(
            detail_url, data={"status": Task.Status.IN_REVIEW}, format="json"
        )
        self.assertEqual(noop_review.status_code, status.HTTP_200_OK)
        noop_review_empty = self.client.patch(detail_url, data={}, format="json")
        self.assertEqual(noop_review_empty.status_code, status.HTTP_200_OK)

        # Member cannot change task status once it is in_review (including to completed/in_progress/todo)
        for locked_target in (
            Task.Status.COMPLETED,
            Task.Status.IN_PROGRESS,
            Task.Status.TODO,
            Task.Status.BLOCKED,
        ):
            locked_resp = self.client.patch(
                detail_url, data={"status": locked_target}, format="json"
            )
            self.assertEqual(locked_resp.status_code, status.HTTP_403_FORBIDDEN)
            self.member_task.refresh_from_db()
            self.assertEqual(self.member_task.status, Task.Status.IN_REVIEW)

        # Manager approves the in_review task -> persists status as completed and notifies assignee
        self.client.force_authenticate(user=self.manager_user)
        approve_resp = self.client.patch(
            detail_url, data={"status": Task.Status.COMPLETED}, format="json"
        )
        self.assertEqual(approve_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(approve_resp.json()["status"], Task.Status.COMPLETED)
        self.assertIsNotNone(approve_resp.json()["completed_at"])
        self.member_task.refresh_from_db()
        self.assertEqual(self.member_task.status, Task.Status.COMPLETED)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.member_user,
                task=self.member_task,
                notification_type=Notification.NotificationType.TASK_STATUS_UPDATED,
                title="Task Approved & Completed",
            ).exists()
        )

        # Member still cannot change status once completed (no-op still allowed)
        self.client.force_authenticate(user=self.member_user)
        self.assertEqual(
            self.client.patch(
                detail_url, data={"status": Task.Status.COMPLETED}, format="json"
            ).status_code,
            status.HTTP_200_OK,
        )
        for locked_target in (
            Task.Status.TODO,
            Task.Status.IN_PROGRESS,
            Task.Status.IN_REVIEW,
            Task.Status.BLOCKED,
        ):
            locked_resp = self.client.patch(
                detail_url, data={"status": locked_target}, format="json"
            )
            self.assertEqual(locked_resp.status_code, status.HTTP_403_FORBIDDEN)
            self.member_task.refresh_from_db()
            self.assertEqual(self.member_task.status, Task.Status.COMPLETED)

        # Manager retains full control: send completed -> in_review -> todo, set blocked directly
        self.client.force_authenticate(user=self.manager_user)
        for mgr_status in (
            Task.Status.IN_REVIEW,
            Task.Status.BLOCKED,
            Task.Status.COMPLETED,
            Task.Status.IN_PROGRESS,
            Task.Status.IN_REVIEW,
            Task.Status.TODO,
        ):
            mgr_resp = self.client.patch(
                detail_url, data={"status": mgr_status}, format="json"
            )
            self.assertEqual(mgr_resp.status_code, status.HTTP_200_OK)
            self.assertEqual(mgr_resp.json()["status"], mgr_status)
            if mgr_status != Task.Status.COMPLETED:
                self.assertIsNone(mgr_resp.json()["completed_at"])

        # After manager sends task back to todo/in_progress, member can edit and re-submit for review
        self.client.force_authenticate(user=self.member_user)
        member_progress = self.client.patch(
            detail_url, data={"status": Task.Status.IN_PROGRESS}, format="json"
        )
        self.assertEqual(member_progress.status_code, status.HTTP_200_OK)
        self.assertEqual(member_progress.json()["status"], Task.Status.IN_PROGRESS)

        resubmit_resp = self.client.patch(
            detail_url, data={"status": Task.Status.TODO}, format="json"
        )
        self.assertEqual(resubmit_resp.status_code, status.HTTP_200_OK)
        resubmit_review = self.client.patch(
            detail_url, data={"status": Task.Status.COMPLETED}, format="json"
        )
        self.assertEqual(resubmit_review.status_code, status.HTTP_200_OK)
        self.assertEqual(resubmit_review.json()["status"], Task.Status.IN_REVIEW)
        self.assertEqual(
            self.client.patch(
                detail_url, data={"status": Task.Status.IN_PROGRESS}, format="json"
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
