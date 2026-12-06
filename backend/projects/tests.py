from datetime import timedelta
import json
from unittest.mock import MagicMock, patch

from django.contrib.auth import get_user_model
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from activity.models import ActivityLog
from projects.models import Project, ProjectMembership
from tasks.models import Task, TaskAttachment, TaskComment
from workspaces.models import Workspace, WorkspaceMembership

User = get_user_model()


class WorkspaceProjectsAPITests(APITestCase):
    def setUp(self):
        self.now = timezone.now()
        self.manager_user = User.objects.create_user(
            email="lead@workpilot.dev",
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
        self.workspace = Workspace.objects.create(
            name="Product Core",
            slug="product-core--11223344",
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
        self.projects_url = reverse(
            "project-list-create",
            kwargs={"workspace_id": self.workspace.id},
        )

    def test_project_list_returns_codes_progress_and_members(self):
        project = Project.objects.create(
            workspace=self.workspace,
            name="Ledger Service",
            description="High-throughput transactions",
            status=Project.Status.ACTIVE,
            start_date=self.now.date(),
            due_date=(self.now + timedelta(days=10)).date(),
            created_by=self.manager_user,
        )
        ProjectMembership.objects.create(
            project=project,
            membership=self.manager_membership,
            added_by=self.manager_user,
        )
        ProjectMembership.objects.create(
            project=project,
            membership=self.member_membership,
            added_by=self.manager_user,
        )
        Task.objects.create(
            project=project,
            title="Implement idempotency keys",
            assigned_to=self.member_membership,
            created_by=self.manager_user,
            status=Task.Status.COMPLETED,
            completed_at=self.now,
        )
        Task.objects.create(
            project=project,
            title="Add webhook retries",
            assigned_to=self.member_membership,
            created_by=self.manager_user,
            status=Task.Status.IN_PROGRESS,
        )

        self.client.force_authenticate(user=self.member_user)
        response = self.client.get(self.projects_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        items = response.json()
        self.assertEqual(len(items), 1)
        item = items[0]
        self.assertEqual(item["code"], "PRJ-01")
        self.assertEqual(item["status"], "active")
        self.assertEqual(item["status_display"], "Active")
        self.assertEqual(item["tasks_total"], 2)
        self.assertEqual(item["tasks_done"], 1)
        self.assertEqual(item["my_tasks_count"], 2)
        self.assertEqual(item["progress"], 50)
        self.assertTrue(item["is_member"])
        self.assertEqual(item["member_count"], 2)
        self.assertEqual(len(item["members"]), 2)

    def test_manager_can_create_project_with_member_ids_and_member_cannot(self):
        self.client.force_authenticate(user=self.member_user)
        forbidden = self.client.post(
            self.projects_url,
            data={"name": "Unauthorized Project"},
            format="json",
        )
        self.assertEqual(forbidden.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.manager_user)
        response = self.client.post(
            self.projects_url,
            data={
                "name": "Zero-Trust Telemetry",
                "description": "Unified audit stream",
                "status": "active",
                "start_date": self.now.date().isoformat(),
                "due_date": (self.now + timedelta(days=14)).date().isoformat(),
                "member_ids": [str(self.member_membership.id)],
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        data = response.json()
        self.assertEqual(data["code"], "PRJ-01")
        self.assertEqual(data["status_display"], "Active")
        self.assertEqual(data["member_count"], 2)
        member_ids = {m["membership_id"] for m in data["members"]}
        self.assertEqual(
            member_ids,
            {str(self.manager_membership.id), str(self.member_membership.id)},
        )

    def test_project_detail_and_tasks_audit_payloads_and_member_management(self):
        unassigned_member = User.objects.create_user(
            email="qa@workpilot.dev",
            password="StrongPassword123!",
            first_name="Maya",
            last_name="Lin",
            job_title="QA Engineer",
        )
        unassigned_membership = WorkspaceMembership.objects.create(
            workspace=self.workspace,
            user=unassigned_member,
            role=WorkspaceMembership.Role.MEMBER,
        )

        self.manager_user.job_title = "Engineering Lead"
        self.manager_user.avatar_url = "https://example.com/sarah.png"
        self.manager_user.save(update_fields=["job_title", "avatar_url"])

        self.member_user.job_title = "Backend Dev"
        self.member_user.save(update_fields=["job_title"])

        project = Project.objects.create(
            workspace=self.workspace,
            name="Audit Core",
            description="Complete auditability",
            status=Project.Status.ACTIVE,
            start_date=(self.now - timedelta(days=10)).date(),
            due_date=(self.now - timedelta(days=1)).date(),
            created_by=self.manager_user,
        )
        ProjectMembership.objects.create(
            project=project,
            membership=self.manager_membership,
            added_by=self.manager_user,
        )
        ProjectMembership.objects.create(
            project=project,
            membership=self.member_membership,
            added_by=self.manager_user,
        )

        overdue_task = Task.objects.create(
            project=project,
            title="Fix settlement race",
            description="Lock wallet rows",
            assigned_to=self.member_membership,
            created_by=self.manager_user,
            status=Task.Status.IN_PROGRESS,
            priority=Task.Priority.URGENT,
            due_date=self.now - timedelta(hours=4),
        )
        done_task = Task.objects.create(
            project=project,
            title="Publish runbook",
            assigned_to=self.member_membership,
            created_by=self.manager_user,
            status=Task.Status.COMPLETED,
            priority=Task.Priority.LOW,
            completed_at=self.now - timedelta(hours=1),
        )
        Task.objects.create(
            project=project,
            title="Blocked compliance review",
            assigned_to=None,
            created_by=self.manager_user,
            status=Task.Status.BLOCKED,
            priority=Task.Priority.HIGH,
        )

        TaskComment.objects.create(
            task=overdue_task,
            author=self.member_user,
            content="Investigating transaction locks.",
        )
        TaskAttachment.objects.create(
            task=overdue_task,
            uploaded_by=self.manager_user,
            original_filename="trace.log",
            content_type="text/plain",
            size_bytes=12,
            file_data=b"sample-trace",
        )
        ActivityLog.objects.create(
            workspace=self.workspace,
            actor=self.manager_user,
            action="project.create",
            target_type="project",
            target_id=str(project.id),
            summary='Created project "Audit Core"',
        )
        ActivityLog.objects.create(
            workspace=self.workspace,
            actor=self.manager_user,
            action="task.created",
            target_type="task",
            target_id=str(overdue_task.id),
            summary='Created task "Fix settlement race"',
        )

        detail_url = reverse(
            "project-detail",
            kwargs={"workspace_id": self.workspace.id, "project_id": project.id},
        )
        tasks_url = reverse(
            "task-list-create",
            kwargs={"workspace_id": self.workspace.id, "project_id": project.id},
        )
        members_url = reverse(
            "project-members",
            kwargs={"workspace_id": self.workspace.id, "project_id": project.id},
        )

        # Unassigned workspace member is blocked with 403 across details, tasks, and members
        self.client.force_authenticate(user=unassigned_member)
        self.assertEqual(self.client.get(detail_url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get(tasks_url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get(members_url).status_code, status.HTTP_403_FORBIDDEN)

        # Assigned member inspects full project breakdown, squad counts, and activities
        self.client.force_authenticate(user=self.member_user)
        detail_resp = self.client.get(detail_url)
        self.assertEqual(detail_resp.status_code, status.HTTP_200_OK)
        detail = detail_resp.json()
        self.assertTrue(detail["is_overdue"])
        self.assertEqual(detail["created_by_detail"]["full_name"], "Sarah Kim")
        self.assertEqual(detail["created_by_detail"]["job_title"], "Engineering Lead")
        self.assertEqual(detail["created_by_detail"]["workspace_role"], "manager")
        self.assertEqual(
            detail["task_breakdown"],
            {
                "total": 3,
                "todo": 0,
                "in_progress": 1,
                "in_review": 0,
                "blocked": 1,
                "completed": 1,
                "high_urgent": 2,
                "high_urgent_open": 2,
                "overdue": 1,
            },
        )
        self.assertEqual(len(detail["recent_activities"]), 2)
        squad_by_id = {m["membership_id"]: m for m in detail["members"]}
        self.assertNotIn("online", squad_by_id[str(self.manager_membership.id)])
        self.assertEqual(squad_by_id[str(self.member_membership.id)]["active_tasks_count"], 1)
        self.assertEqual(squad_by_id[str(self.member_membership.id)]["completed_tasks_count"], 1)

        # Assigned member fetches tasks with full assigner & assignee audit metadata
        tasks_resp = self.client.get(tasks_url)
        self.assertEqual(tasks_resp.status_code, status.HTTP_200_OK)
        tasks_by_id = {t["id"]: t for t in tasks_resp.json()}
        inspected = tasks_by_id[str(overdue_task.id)]
        self.assertTrue(inspected["short_code"].startswith("WP-"))
        self.assertEqual(inspected["status_display"], "In Progress")
        self.assertEqual(inspected["priority_display"], "Urgent")
        self.assertTrue(inspected["is_mine"])
        self.assertTrue(inspected["is_overdue"])
        self.assertEqual(inspected["comments_count"], 1)
        self.assertEqual(inspected["attachments_count"], 1)
        self.assertEqual(inspected["assigned_by"]["full_name"], "Sarah Kim")
        self.assertEqual(inspected["assigned_by"]["workspace_role"], "manager")
        self.assertEqual(inspected["assigned_to"]["full_name"], "Alex Chen")
        self.assertEqual(inspected["assigned_to"]["job_title"], "Backend Dev")

        done_payload = tasks_by_id[str(done_task.id)]
        self.assertFalse(done_payload["is_overdue"])
        self.assertIsNotNone(done_payload["completed_at"])

        # Manager adds contributor via /members/ then removes them, unassigning open tasks
        self.client.force_authenticate(user=self.manager_user)
        add_resp = self.client.post(
            members_url,
            data={"membership_id": str(unassigned_membership.id)},
            format="json",
        )
        self.assertEqual(add_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(add_resp.json()["email"], "qa@workpilot.dev")
        self.assertEqual(len(self.client.get(members_url).json()), 3)

        remove_url = reverse(
            "project-member-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": project.id,
                "membership_id": self.member_membership.id,
            },
        )
        self.assertEqual(self.client.delete(remove_url).status_code, status.HTTP_204_NO_CONTENT)
        overdue_task.refresh_from_db()
        done_task.refresh_from_db()
        self.assertIsNone(overdue_task.assigned_to_id)
        self.assertEqual(done_task.assigned_to_id, self.member_membership.id)


class ProjectDetailsAccessControlTests(APITestCase):
    def setUp(self):
        self.manager_user = User.objects.create_user(
            email="mgr1@workpilot.dev",
            password="StrongPassword123!",
            first_name="Sarah",
            last_name="Kim",
        )
        self.other_manager_user = User.objects.create_user(
            email="mgr2@workpilot.dev",
            password="StrongPassword123!",
            first_name="Victor",
            last_name="Hale",
        )
        self.assigned_member = User.objects.create_user(
            email="assigned@workpilot.dev",
            password="StrongPassword123!",
            first_name="Alex",
            last_name="Chen",
        )
        self.unassigned_member = User.objects.create_user(
            email="unassigned@workpilot.dev",
            password="StrongPassword123!",
            first_name="Nina",
            last_name="Patel",
        )
        self.outsider_user = User.objects.create_user(
            email="outsider@workpilot.dev",
            password="StrongPassword123!",
            first_name="Chris",
            last_name="Walker",
        )

        self.workspace = Workspace.objects.create(
            name="Access Hub",
            slug="access-hub--99112233",
            created_by=self.manager_user,
        )
        self.mgr1_membership = WorkspaceMembership.objects.create(
            workspace=self.workspace,
            user=self.manager_user,
            role=WorkspaceMembership.Role.MANAGER,
        )
        self.mgr2_membership = WorkspaceMembership.objects.create(
            workspace=self.workspace,
            user=self.other_manager_user,
            role=WorkspaceMembership.Role.MANAGER,
        )
        self.assigned_membership = WorkspaceMembership.objects.create(
            workspace=self.workspace,
            user=self.assigned_member,
            role=WorkspaceMembership.Role.MEMBER,
        )
        self.unassigned_membership = WorkspaceMembership.objects.create(
            workspace=self.workspace,
            user=self.unassigned_member,
            role=WorkspaceMembership.Role.MEMBER,
        )

        # Only assigned_member & manager_user are ProjectMembers; other_manager_user is NOT a ProjectMember.
        self.project = Project.objects.create(
            workspace=self.workspace,
            name="Restricted Board",
            description="Access boundary verification",
            status=Project.Status.ACTIVE,
            created_by=self.manager_user,
        )
        ProjectMembership.objects.create(
            project=self.project,
            membership=self.mgr1_membership,
            added_by=self.manager_user,
        )
        ProjectMembership.objects.create(
            project=self.project,
            membership=self.assigned_membership,
            added_by=self.manager_user,
        )

        # Open project where unassigned_member IS a member so list/overview returns mixed access flags.
        self.open_project = Project.objects.create(
            workspace=self.workspace,
            name="Shared Board",
            status=Project.Status.ACTIVE,
            created_by=self.manager_user,
        )
        ProjectMembership.objects.create(
            project=self.open_project,
            membership=self.mgr1_membership,
            added_by=self.manager_user,
        )
        ProjectMembership.objects.create(
            project=self.open_project,
            membership=self.unassigned_membership,
            added_by=self.manager_user,
        )

        self.task = Task.objects.create(
            project=self.project,
            title="Inspect KMS rotation",
            assigned_to=self.assigned_membership,
            created_by=self.manager_user,
            status=Task.Status.IN_PROGRESS,
        )
        self.comment = TaskComment.objects.create(
            task=self.task,
            author=self.manager_user,
            content="Sensitive internal rotation note.",
        )
        self.attachment = TaskAttachment.objects.create(
            task=self.task,
            uploaded_by=self.manager_user,
            original_filename="secret-plan.txt",
            content_type="text/plain",
            size_bytes=10,
            file_data=b"plan-bytes",
        )

        self.projects_list_url = reverse(
            "project-list-create",
            kwargs={"workspace_id": self.workspace.id},
        )
        self.overview_url = reverse(
            "workspace-overview",
            kwargs={"workspace_id": self.workspace.id},
        )
        self.detail_url = reverse(
            "project-detail",
            kwargs={"workspace_id": self.workspace.id, "project_id": self.project.id},
        )
        self.members_url = reverse(
            "project-members",
            kwargs={"workspace_id": self.workspace.id, "project_id": self.project.id},
        )
        self.tasks_url = reverse(
            "task-list-create",
            kwargs={"workspace_id": self.workspace.id, "project_id": self.project.id},
        )
        self.task_detail_url = reverse(
            "task-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project.id,
                "task_id": self.task.id,
            },
        )
        self.task_comments_url = reverse(
            "task-comments",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project.id,
                "task_id": self.task.id,
            },
        )
        self.task_attachments_url = reverse(
            "task-attachments",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project.id,
                "task_id": self.task.id,
            },
        )
        self.task_download_url = reverse(
            "task-attachment-download",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project.id,
                "task_id": self.task.id,
                "attachment_id": self.attachment.id,
            },
        )
        self.workspace_tasks_filtered_url = (
            reverse("workspace-tasks", kwargs={"workspace_id": self.workspace.id})
            + f"?project={self.project.id}"
        )

    def _assert_full_project_access(self, expected_status=status.HTTP_200_OK):
        for url in (
            self.detail_url,
            self.members_url,
            self.tasks_url,
            self.task_detail_url,
            self.task_comments_url,
            self.task_attachments_url,
            self.workspace_tasks_filtered_url,
        ):
            resp = self.client.get(url)
            self.assertEqual(resp.status_code, expected_status, f"Failed GET {url}")

        dl_resp = self.client.get(self.task_download_url)
        self.assertEqual(dl_resp.status_code, expected_status)
        if expected_status == status.HTTP_200_OK:
            self.assertEqual(b"".join(dl_resp.streaming_content), b"plan-bytes")

    def test_workspace_manager_not_in_project_membership_has_full_access(self):
        self.client.force_authenticate(user=self.other_manager_user)
        self._assert_full_project_access(status.HTTP_200_OK)

        detail_data = self.client.get(self.detail_url).json()
        self.assertFalse(detail_data["is_member"])
        self.assertTrue(detail_data["can_access"])

        list_by_id = {
            row["id"]: row for row in self.client.get(self.projects_list_url).json()
        }
        self.assertFalse(list_by_id[str(self.project.id)]["is_member"])
        self.assertTrue(list_by_id[str(self.project.id)]["can_access"])

    def test_assigned_member_has_full_project_access(self):
        self.client.force_authenticate(user=self.assigned_member)
        self._assert_full_project_access(status.HTTP_200_OK)

        list_by_id = {
            row["id"]: row for row in self.client.get(self.projects_list_url).json()
        }
        self.assertTrue(list_by_id[str(self.project.id)]["is_member"])
        self.assertTrue(list_by_id[str(self.project.id)]["can_access"])
        self.assertFalse(list_by_id[str(self.open_project.id)]["is_member"])
        self.assertFalse(list_by_id[str(self.open_project.id)]["can_access"])

    def test_unassigned_workspace_member_blocked_on_all_project_endpoints_and_flagged_in_lists(self):
        self.client.force_authenticate(user=self.unassigned_member)
        self._assert_full_project_access(status.HTTP_403_FORBIDDEN)

        detail_resp = self.client.get(self.detail_url)
        self.assertEqual(detail_resp.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            detail_resp.json()["detail"],
            "Only project members and workspace managers can access this project.",
        )

        # Also cannot comment or attach files on restricted project tasks
        self.assertEqual(
            self.client.post(
                self.task_comments_url, data={"content": "Bypass"}, format="json"
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Project list & overview expose accurate can_access flags without N+1 issues
        list_by_id = {
            row["id"]: row for row in self.client.get(self.projects_list_url).json()
        }
        self.assertFalse(list_by_id[str(self.project.id)]["can_access"])
        self.assertFalse(list_by_id[str(self.project.id)]["is_member"])
        self.assertTrue(list_by_id[str(self.open_project.id)]["can_access"])
        self.assertTrue(list_by_id[str(self.open_project.id)]["is_member"])

        overview_by_id = {
            row["id"]: row for row in self.client.get(self.overview_url).json()["projects"]
        }
        self.assertFalse(overview_by_id[str(self.project.id)]["can_access"])
        self.assertTrue(overview_by_id[str(self.open_project.id)]["can_access"])

    def test_outsider_denied_across_project_endpoints(self):
        self.client.force_authenticate(user=self.outsider_user)
        for url in (
            self.projects_list_url,
            self.detail_url,
            self.members_url,
            self.tasks_url,
            self.task_detail_url,
            self.task_comments_url,
            self.task_attachments_url,
            self.task_download_url,
        ):
            self.assertEqual(self.client.get(url).status_code, status.HTTP_404_NOT_FOUND)

    @override_settings(REALTIME_ENABLED=True)
    def test_dynamic_project_member_add_and_remove_toggles_access_and_emits_realtime(self):
        mock_response = MagicMock(status_code=200, text='{"ok":true}')

        with patch("notifications.realtime.requests.post", return_value=mock_response) as mock_post:
            # 1. Initially unassigned_member is 403
            self.client.force_authenticate(user=self.unassigned_member)
            self.assertEqual(
                self.client.get(self.detail_url).status_code,
                status.HTTP_403_FORBIDDEN,
            )

            # 2. Manager adds unassigned_member -> immediately gains 200 access + realtime event
            self.client.force_authenticate(user=self.manager_user)
            with self.captureOnCommitCallbacks(execute=True):
                add_resp = self.client.post(
                    self.members_url,
                    data={"membership_id": str(self.unassigned_membership.id)},
                    format="json",
                )
            self.assertEqual(add_resp.status_code, status.HTTP_201_CREATED)

            emitted_add = [
                call.kwargs.get("json")
                for call in mock_post.call_args_list
                if (call.kwargs.get("json") or {}).get("event") == "project:membership_changed"
            ]
            self.assertEqual(len(emitted_add), 1)
            self.assertEqual(emitted_add[0]["payload"]["action"], "added")
            self.assertEqual(
                emitted_add[0]["payload"]["user_id"],
                str(self.unassigned_member.id),
            )

            self.client.force_authenticate(user=self.unassigned_member)
            self._assert_full_project_access(status.HTTP_200_OK)
            list_after_add = {
                row["id"]: row for row in self.client.get(self.projects_list_url).json()
            }
            self.assertTrue(list_after_add[str(self.project.id)]["can_access"])

            # 3. Manager removes unassigned_member -> immediately reverts to 403 + realtime event
            mock_post.reset_mock()
            self.client.force_authenticate(user=self.manager_user)
            remove_url = reverse(
                "project-member-detail",
                kwargs={
                    "workspace_id": self.workspace.id,
                    "project_id": self.project.id,
                    "membership_id": self.unassigned_membership.id,
                },
            )
            with self.captureOnCommitCallbacks(execute=True):
                del_resp = self.client.delete(remove_url)
            self.assertEqual(del_resp.status_code, status.HTTP_204_NO_CONTENT)

            emitted_remove = [
                call.kwargs.get("json")
                for call in mock_post.call_args_list
                if (call.kwargs.get("json") or {}).get("event") == "project:membership_changed"
            ]
            self.assertEqual(len(emitted_remove), 1)
            self.assertEqual(emitted_remove[0]["payload"]["action"], "removed")
            self.assertEqual(
                emitted_remove[0]["payload"]["user_id"],
                str(self.unassigned_member.id),
            )

            self.client.force_authenticate(user=self.unassigned_member)
            self._assert_full_project_access(status.HTTP_403_FORBIDDEN)
            list_after_remove = {
                row["id"]: row for row in self.client.get(self.projects_list_url).json()
            }
            self.assertFalse(list_after_remove[str(self.project.id)]["can_access"])
