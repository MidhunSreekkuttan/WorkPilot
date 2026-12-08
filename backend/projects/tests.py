from datetime import timedelta
import json
from unittest.mock import MagicMock, patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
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

    def test_project_forced_active_creation_and_post_create_status_updates(self):
        # Model default starts as active
        model_default_project = Project.objects.create(
            workspace=self.workspace,
            name="Default Status Check",
            created_by=self.manager_user,
        )
        self.assertEqual(model_default_project.status, Project.Status.ACTIVE)

        # Even if client sends draft or on_hold on POST, server forces active
        self.client.force_authenticate(user=self.manager_user)
        for attempted_status, name in (
            (Project.Status.DRAFT, "Ignored Draft Attempt"),
            (Project.Status.ON_HOLD, "Ignored Hold Attempt"),
            (Project.Status.ARCHIVED, "Ignored Archived Attempt"),
        ):
            create_resp = self.client.post(
                self.projects_url,
                data={
                    "name": name,
                    "status": attempted_status,
                    "member_ids": [str(self.member_membership.id)],
                },
                format="json",
            )
            self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
            created_data = create_resp.json()
            self.assertEqual(created_data["status"], Project.Status.ACTIVE)
            self.assertEqual(created_data["status_display"], "Active")

        target_project = Project.objects.get(
            workspace=self.workspace,
            name="Ignored Draft Attempt",
        )
        detail_url = reverse(
            "project-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": target_project.id,
            },
        )

        # Regular member cannot update project status
        self.client.force_authenticate(user=self.member_user)
        member_patch = self.client.patch(
            detail_url,
            data={"status": Project.Status.ON_HOLD},
            format="json",
        )
        self.assertEqual(member_patch.status_code, status.HTTP_403_FORBIDDEN)
        target_project.refresh_from_db()
        self.assertEqual(target_project.status, Project.Status.ACTIVE)

        # Manager can update created project to every valid status in Project Details
        self.client.force_authenticate(user=self.manager_user)
        expected_displays = {
            Project.Status.DRAFT: "Draft",
            Project.Status.ON_HOLD: "On Hold",
            Project.Status.COMPLETED: "Completed",
            Project.Status.ARCHIVED: "Archived",
            Project.Status.ACTIVE: "Active",
        }
        for next_status, expected_display in expected_displays.items():
            patch_resp = self.client.patch(
                detail_url,
                data={"status": next_status},
                format="json",
            )
            self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
            patch_data = patch_resp.json()
            self.assertEqual(patch_data["id"], str(target_project.id))
            self.assertEqual(patch_data["status"], next_status)
            self.assertEqual(patch_data["status_display"], expected_display)
            target_project.refresh_from_db()
            self.assertEqual(target_project.status, next_status)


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


class ProjectDiscussionAndFilesTests(APITestCase):
    def setUp(self):
        self.manager_user = User.objects.create_user(
            email="disc-manager@workpilot.dev",
            password="StrongPassword123!",
            first_name="Maya",
            last_name="Lin",
            job_title="Engineering Manager",
        )
        self.member_user = User.objects.create_user(
            email="disc-member@workpilot.dev",
            password="StrongPassword123!",
            first_name="Noah",
            last_name="Patel",
            job_title="Frontend Dev",
        )
        self.temp_member = User.objects.create_user(
            email="disc-temp@workpilot.dev",
            password="StrongPassword123!",
            first_name="Elena",
            last_name="Gomez",
            job_title="QA Engineer",
        )
        self.unassigned_member = User.objects.create_user(
            email="disc-unassigned@workpilot.dev",
            password="StrongPassword123!",
            first_name="Sam",
            last_name="Other",
        )
        self.outsider = User.objects.create_user(
            email="disc-outsider@workpilot.dev",
            password="StrongPassword123!",
            first_name="Eva",
            last_name="External",
        )

        self.workspace = Workspace.objects.create(
            name="Discussion Workspace",
            slug="discussion-workspace--1234",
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
        self.temp_membership = WorkspaceMembership.objects.create(
            workspace=self.workspace,
            user=self.temp_member,
            role=WorkspaceMembership.Role.MEMBER,
        )
        WorkspaceMembership.objects.create(
            workspace=self.workspace,
            user=self.unassigned_member,
            role=WorkspaceMembership.Role.MEMBER,
        )

        self.project = Project.objects.create(
            workspace=self.workspace,
            name="Realtime Portal",
            status=Project.Status.ACTIVE,
            created_by=self.manager_user,
        )
        self.other_project = Project.objects.create(
            workspace=self.workspace,
            name="Separate Project",
            status=Project.Status.ACTIVE,
            created_by=self.manager_user,
        )
        # Note: manager_user is NOT added to ProjectMembership intentionally,
        # verifying managers still participate in project discussion.
        ProjectMembership.objects.create(
            project=self.project,
            membership=self.member_membership,
            added_by=self.manager_user,
        )
        ProjectMembership.objects.create(
            project=self.project,
            membership=self.temp_membership,
            added_by=self.manager_user,
        )

        self.discussion_url = reverse(
            "project-discussion",
            kwargs={"workspace_id": self.workspace.id, "project_id": self.project.id},
        )
        self.messages_url = reverse(
            "project-discussion-messages",
            kwargs={"workspace_id": self.workspace.id, "project_id": self.project.id},
        )
        self.read_url = reverse(
            "project-discussion-read",
            kwargs={"workspace_id": self.workspace.id, "project_id": self.project.id},
        )
        self.files_url = reverse(
            "project-files",
            kwargs={"workspace_id": self.workspace.id, "project_id": self.project.id},
        )

    def test_discussion_access_control_and_participants(self):
        # Unassigned workspace member gets 403 everywhere
        self.client.force_authenticate(user=self.unassigned_member)
        for url in [self.discussion_url, self.messages_url, self.files_url]:
            self.assertEqual(self.client.get(url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.post(
                self.messages_url,
                data={"content": "Should fail"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(self.read_url, data={}, format="json").status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Workspace outsider gets 404 everywhere
        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(
            self.client.get(self.discussion_url).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.get(self.messages_url).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # Unassigned Workspace Manager gets 200 and appears in participants
        self.client.force_authenticate(user=self.manager_user)
        resp = self.client.get(self.discussion_url)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        data = resp.json()
        self.assertEqual(data["project_id"], str(self.project.id))
        self.assertEqual(data["unread_count"], 0)
        self.assertEqual(
            set(data["participant_ids"]),
            {
                str(self.manager_user.id),
                str(self.member_user.id),
                str(self.temp_member.id),
            },
        )
        by_id = {p["id"]: p for p in data["participants"]}
        self.assertTrue(by_id[str(self.manager_user.id)]["is_workspace_manager"])
        self.assertFalse(by_id[str(self.manager_user.id)]["is_project_member"])
        self.assertFalse(by_id[str(self.member_user.id)]["is_workspace_manager"])
        self.assertTrue(by_id[str(self.member_user.id)]["is_project_member"])

    def test_messages_pagination_validation_read_tracking_and_removal(self):
        # Empty / whitespace content validation
        self.client.force_authenticate(user=self.manager_user)
        self.assertEqual(
            self.client.post(
                self.messages_url,
                data={"content": "   "},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Manager sends M1 & M2 -> Member sees 2 unread messages
        m1 = self.client.post(
            self.messages_url, data={"content": "Message 1"}, format="json"
        )
        self.assertEqual(m1.status_code, status.HTTP_201_CREATED)
        m1_id = m1.json()["message"]["id"]

        m2 = self.client.post(
            self.messages_url, data={"content": "Message 2"}, format="json"
        )
        self.assertEqual(m2.status_code, status.HTTP_201_CREATED)

        self.client.force_authenticate(user=self.member_user)
        self.assertEqual(self.client.get(self.discussion_url).json()["unread_count"], 2)

        # Member replies with M3 -> active sender cursor advances cleanly (unread=0)
        m3 = self.client.post(
            self.messages_url, data={"content": "Message 3"}, format="json"
        )
        self.assertEqual(m3.status_code, status.HTTP_201_CREATED)
        self.assertEqual(self.client.get(self.discussion_url).json()["unread_count"], 0)

        # Manager sends M4, M5, M6 -> Member now has 3 unread messages
        self.client.force_authenticate(user=self.manager_user)
        m4 = self.client.post(
            self.messages_url, data={"content": "Message 4"}, format="json"
        )
        self.assertEqual(m4.status_code, status.HTTP_201_CREATED)
        m4_id = m4.json()["message"]["id"]

        m5 = self.client.post(
            self.messages_url, data={"content": "Message 5"}, format="json"
        )
        self.assertEqual(m5.status_code, status.HTTP_201_CREATED)

        m6 = self.client.post(
            self.messages_url, data={"content": "Message 6"}, format="json"
        )
        self.assertEqual(m6.status_code, status.HTTP_201_CREATED)

        # Pagination: limit=2 returns [M5, M6], then [M3, M4], then [M1, M2]
        self.client.force_authenticate(user=self.member_user)
        page1 = self.client.get(self.messages_url, {"limit": 2}).json()
        self.assertEqual(
            [row["content"] for row in page1["results"]],
            ["Message 5", "Message 6"],
        )
        self.assertTrue(page1["has_more"])
        self.assertIsNotNone(page1["next_before"])

        page2 = self.client.get(
            self.messages_url,
            {"limit": 2, "before": page1["next_before"]},
        ).json()
        self.assertEqual(
            [row["content"] for row in page2["results"]],
            ["Message 3", "Message 4"],
        )
        self.assertTrue(page2["has_more"])

        page3 = self.client.get(
            self.messages_url,
            {"limit": 2, "before": page2["next_before"]},
        ).json()
        self.assertEqual(
            [row["content"] for row in page3["results"]],
            ["Message 1", "Message 2"],
        )
        self.assertFalse(page3["has_more"])

        # Independent read cursor tracking per member (read up to M4, then monotonic check on M1)
        read_m4 = self.client.post(
            self.read_url,
            data={"message_id": m4_id},
            format="json",
        )
        self.assertEqual(read_m4.status_code, status.HTTP_200_OK)
        self.assertTrue(read_m4.json()["advanced"])
        self.assertEqual(read_m4.json()["reader"]["last_read_message_id"], m4_id)
        # M5 & M6 remain unread -> unread_count == 2
        self.assertEqual(read_m4.json()["unread_count"], 2)

        # Passing older M1 must not move cursor backwards
        read_m1 = self.client.post(
            self.read_url,
            data={"message_id": m1_id},
            format="json",
        )
        self.assertEqual(read_m1.status_code, status.HTTP_200_OK)
        self.assertFalse(read_m1.json()["advanced"])
        self.assertEqual(read_m1.json()["reader"]["last_read_message_id"], m4_id)
        self.assertEqual(read_m1.json()["unread_count"], 2)

        # Marking read with no message_id marks up to latest message cleanly
        read_all = self.client.post(self.read_url, data={}, format="json")
        self.assertEqual(read_all.status_code, status.HTTP_200_OK)
        self.assertTrue(read_all.json()["advanced"])
        self.assertEqual(read_all.json()["unread_count"], 0)

        # Temp member still has all 6 non-self messages unread
        self.client.force_authenticate(user=self.temp_member)
        self.assertEqual(self.client.get(self.discussion_url).json()["unread_count"], 6)

        # Manager removes temp_member -> immediate 403 & removed from participant_ids
        self.client.force_authenticate(user=self.manager_user)
        remove_url = reverse(
            "project-member-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project.id,
                "membership_id": self.temp_membership.id,
            },
        )
        self.assertEqual(self.client.delete(remove_url).status_code, status.HTTP_204_NO_CONTENT)

        self.client.force_authenticate(user=self.temp_member)
        self.assertEqual(self.client.get(self.discussion_url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.post(
                self.messages_url, data={"content": "After removal"}, format="json"
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_project_files_endpoint_is_project_scoped_and_searchable(self):
        t_proj = Task.objects.create(
            project=self.project,
            title="Implement WebSocket UI",
            created_by=self.manager_user,
            assigned_to=self.member_membership,
        )
        t_other = Task.objects.create(
            project=self.other_project,
            title="Separate Secret Task",
            created_by=self.manager_user,
        )
        att1 = TaskAttachment.objects.create(
            task=t_proj,
            uploaded_by=self.member_user,
            original_filename="architecture-spec.pdf",
            content_type="application/pdf",
            size_bytes=512,
            file_data=b"%PDF-1.4",
        )
        TaskAttachment.objects.create(
            task=t_other,
            uploaded_by=self.manager_user,
            original_filename="unrelated-secret.txt",
            content_type="text/plain",
            size_bytes=64,
            file_data=b"secret",
        )

        self.client.force_authenticate(user=self.member_user)
        resp = self.client.get(self.files_url)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        payload = resp.json()
        self.assertEqual(payload["count"], 1)
        self.assertEqual(payload["results"][0]["id"], str(att1.id))
        self.assertEqual(
            payload["results"][0]["original_filename"],
            "architecture-spec.pdf",
        )
        self.assertIn("/attachments/", payload["results"][0]["download_path"])

        filtered_empty = self.client.get(self.files_url, {"q": "unrelated"}).json()
        self.assertEqual(filtered_empty["count"], 0)

    @override_settings(REALTIME_ENABLED=True)
    def test_reassigning_task_updates_project_detail_counts_and_emits_realtime(self):
        task = Task.objects.create(
            project=self.project,
            title="Migrate Realtime Cache",
            created_by=self.manager_user,
            assigned_to=self.member_membership,
        )
        task_detail_url = reverse(
            "task-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project.id,
                "task_id": task.id,
            },
        )
        project_detail_url = reverse(
            "project-detail",
            kwargs={"workspace_id": self.workspace.id, "project_id": self.project.id},
        )

        mock_response = MagicMock(status_code=200, text='{"ok":true}')
        with patch("notifications.realtime.requests.post", return_value=mock_response) as mock_post:
            self.client.force_authenticate(user=self.manager_user)
            with self.captureOnCommitCallbacks(execute=True):
                patch_resp = self.client.patch(
                    task_detail_url,
                    data={"assigned_to_id": str(self.temp_membership.id)},
                    format="json",
                )

            self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
            self.assertEqual(
                patch_resp.json()["assigned_to"]["membership_id"],
                str(self.temp_membership.id),
            )

            # ProjectDetailView reflects updated squad active task counts
            detail_json = self.client.get(project_detail_url).json()
            counts_by_membership = {
                row["membership_id"]: row["active_tasks_count"]
                for row in detail_json["members"]
            }
            self.assertEqual(counts_by_membership[str(self.member_membership.id)], 0)
            self.assertEqual(counts_by_membership[str(self.temp_membership.id)], 1)

            # Emits project:task_changed on commit to project viewers (including previous + new assignee)
            task_events = [
                call.kwargs.get("json")
                for call in mock_post.call_args_list
                if (call.kwargs.get("json") or {}).get("event") == "project:task_changed"
            ]
            self.assertEqual(len(task_events), 1)
            event_body = task_events[0]
            self.assertEqual(event_body["payload"]["action"], "updated")
            self.assertEqual(event_body["payload"]["task_id"], str(task.id))
            self.assertEqual(
                event_body["payload"]["assignee_user_id"],
                str(self.temp_member.id),
            )
            self.assertEqual(
                event_body["payload"]["previous_assignee_user_id"],
                str(self.member_user.id),
            )
            self.assertTrue(
                {
                    str(self.manager_user.id),
                    str(self.member_user.id),
                    str(self.temp_member.id),
                }.issubset(set(event_body["userIds"]))
            )

    def test_dedicated_project_file_upload_marks_workspace_files_and_enforces_access(self):
        workspace_files_url = reverse(
            "workspace-files",
            kwargs={"workspace_id": self.workspace.id},
        )
        other_project_files_url = reverse(
            "project-files",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.other_project.id,
            },
        )

        # Unassigned member cannot upload directly to project
        self.client.force_authenticate(user=self.unassigned_member)
        denied_upload = self.client.post(
            self.files_url,
            data={
                "file": SimpleUploadedFile(
                    "blocked.txt",
                    b"blocked",
                    content_type="text/plain",
                )
            },
            format="multipart",
        )
        self.assertEqual(denied_upload.status_code, status.HTTP_403_FORBIDDEN)

        # Unassigned member cannot upload via workspace endpoint tagged with unassigned project
        denied_ws_tagged = self.client.post(
            workspace_files_url,
            data={
                "file": SimpleUploadedFile(
                    "blocked-ws.txt",
                    b"blocked",
                    content_type="text/plain",
                ),
                "project_id": str(self.project.id),
            },
            format="multipart",
        )
        self.assertEqual(denied_ws_tagged.status_code, status.HTTP_403_FORBIDDEN)

        # Assigned member uploads a general workspace file (scope=workspace)
        self.client.force_authenticate(user=self.member_user)
        ws_upload = self.client.post(
            workspace_files_url,
            data={
                "file": SimpleUploadedFile(
                    "handbook.md",
                    b"# Handbook",
                    content_type="text/markdown",
                )
            },
            format="multipart",
        )
        self.assertEqual(ws_upload.status_code, status.HTTP_201_CREATED)
        self.assertEqual(ws_upload.json()["scope"], "workspace")
        self.assertIsNone(ws_upload.json()["project_id"])

        # Assigned member uploads a dedicated project file
        proj_upload = self.client.post(
            self.files_url,
            data={
                "file": SimpleUploadedFile(
                    "sprint-roadmap.pdf",
                    b"%PDF-1.7 roadmap",
                    content_type="application/pdf",
                ),
                "name": "Sprint Roadmap v2.pdf",
            },
            format="multipart",
        )
        self.assertEqual(proj_upload.status_code, status.HTTP_201_CREATED)
        proj_file_payload = proj_upload.json()
        proj_file_id = proj_file_payload["id"]
        self.assertEqual(proj_file_payload["source_type"], "project_file")
        self.assertEqual(proj_file_payload["scope"], "project")
        self.assertEqual(proj_file_payload["name"], "Sprint Roadmap v2.pdf")
        self.assertEqual(proj_file_payload["project_id"], str(self.project.id))
        self.assertEqual(proj_file_payload["project_name"], self.project.name)
        self.assertTrue(proj_file_payload["can_delete"])

        # Also add a task attachment to verify project /files/ lists both cleanly
        task = Task.objects.create(
            project=self.project,
            title="Design DB",
            created_by=self.manager_user,
            assigned_to=self.member_membership,
        )
        TaskAttachment.objects.create(
            task=task,
            uploaded_by=self.manager_user,
            original_filename="erd.png",
            content_type="image/png",
            size_bytes=16,
            file_data=b"pngbytes",
        )

        # Project Files endpoint lists both project upload & task attachment
        proj_list = self.client.get(self.files_url).json()
        self.assertEqual(proj_list["count"], 2)
        self.assertEqual(proj_list["project_files_count"], 1)
        self.assertEqual(proj_list["task_attachments_count"], 1)

        # Workspace entire files endpoint lists BOTH and clearly marks the project file
        ws_list = self.client.get(workspace_files_url).json()
        self.assertEqual(len(ws_list), 2)
        ws_by_id = {str(item["id"]): item for item in ws_list}
        marked_item = ws_by_id[str(proj_file_id)]
        self.assertEqual(marked_item["scope"], "project")
        self.assertEqual(marked_item["project_id"], str(self.project.id))
        self.assertEqual(marked_item["project_name"], self.project.name)
        self.assertTrue(marked_item["project_code"].startswith("PRJ-"))

        general_item = ws_by_id[str(ws_upload.json()["id"])]
        self.assertEqual(general_item["scope"], "workspace")
        self.assertIsNone(general_item["project_id"])

        # Workspace scope & project query filters work accurately
        only_proj_ws = self.client.get(
            workspace_files_url, {"scope": "project"}
        ).json()
        self.assertEqual([str(i["id"]) for i in only_proj_ws], [str(proj_file_id)])
        only_ws = self.client.get(
            workspace_files_url, {"scope": "workspace"}
        ).json()
        self.assertEqual(len(only_ws), 1)

        # Does not leak into another project's files list
        self.client.force_authenticate(user=self.manager_user)
        other_list = self.client.get(other_project_files_url).json()
        self.assertEqual(other_list["count"], 0)

        # Another non-uploader member cannot delete member_user's project file
        project_file_detail_url = reverse(
            "project-file-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.project.id,
                "file_id": proj_file_id,
            },
        )
        self.client.force_authenticate(user=self.temp_member)
        self.assertEqual(
            self.client.delete(project_file_detail_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Uploader can delete via dedicated project file endpoint -> removes from workspace too
        self.client.force_authenticate(user=self.member_user)
        self.assertEqual(
            self.client.delete(project_file_detail_url).status_code,
            status.HTTP_204_NO_CONTENT,
        )
        self.assertEqual(
            self.client.get(workspace_files_url, {"scope": "project"}).json(),
            [],
        )

    @override_settings(REALTIME_ENABLED=True)
    def test_discussion_file_upload_saves_to_project_and_marks_workspace_files(self):
        workspace_files_url = reverse(
            "workspace-files",
            kwargs={"workspace_id": self.workspace.id},
        )

        # Unassigned member cannot upload via discussion messages endpoint
        self.client.force_authenticate(user=self.unassigned_member)
        denied = self.client.post(
            self.messages_url,
            data={
                "content": "Blocked upload",
                "file": SimpleUploadedFile("secret.pdf", b"%PDF-1.4", content_type="application/pdf"),
            },
            format="multipart",
        )
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)

        # Assigned member uploads a file through Discussion with optional caption
        mock_response = MagicMock(status_code=200, text='{"ok":true}')
        with patch("notifications.realtime.requests.post", return_value=mock_response) as mock_post:
            self.client.force_authenticate(user=self.member_user)
            with self.captureOnCommitCallbacks(execute=True):
                resp = self.client.post(
                    self.messages_url,
                    data={
                        "content": "Here is the updated Q4 release plan",
                        "file": SimpleUploadedFile(
                            "q4-release-plan.pdf",
                            b"%PDF-1.7 q4-plan",
                            content_type="application/pdf",
                        ),
                    },
                    format="multipart",
                )

            self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
            body = resp.json()
            msg = body["message"]
            self.assertEqual(msg["content"], "Here is the updated Q4 release plan")
            self.assertIsNotNone(msg["attachment"])
            self.assertEqual(msg["attachment"]["name"], "q4-release-plan.pdf")
            self.assertEqual(msg["attachment"]["file_type"], "pdf")
            self.assertEqual(msg["attachment"]["project_id"], str(self.project.id))
            self.assertIn("/download/", msg["attachment"]["download_path"])

            # File-only discussion post (no text caption) also succeeds
            with self.captureOnCommitCallbacks(execute=True):
                file_only_resp = self.client.post(
                    self.messages_url,
                    data={
                        "file": SimpleUploadedFile(
                            "wireframe.png",
                            b"pngdata",
                            content_type="image/png",
                        ),
                    },
                    format="multipart",
                )
            self.assertEqual(file_only_resp.status_code, status.HTTP_201_CREATED)
            self.assertEqual(file_only_resp.json()["message"]["content"], "")
            self.assertEqual(
                file_only_resp.json()["message"]["attachment"]["name"],
                "wireframe.png",
            )

            # Verify realtime events: both workspace:file_changed and project-chat:message emitted
            emitted_events = [
                (call.kwargs.get("json") or {}).get("event")
                for call in mock_post.call_args_list
            ]
            self.assertIn("workspace:file_changed", emitted_events)
            self.assertIn("project-chat:message", emitted_events)

        # Uploaded discussion files appear in Project Files tab
        proj_files = self.client.get(self.files_url).json()
        self.assertEqual(proj_files["count"], 2)
        self.assertEqual(proj_files["project_files_count"], 2)
        self.assertEqual(
            {item["name"] for item in proj_files["results"]},
            {"q4-release-plan.pdf", "wireframe.png"},
        )

        # Uploaded discussion files appear in Workspace entire files marked with this project
        ws_files = self.client.get(workspace_files_url).json()
        self.assertEqual(len(ws_files), 2)
        for ws_item in ws_files:
            self.assertEqual(ws_item["scope"], "project")
            self.assertEqual(ws_item["project_id"], str(self.project.id))
            self.assertEqual(ws_item["project_name"], self.project.name)
            self.assertTrue(ws_item["project_code"].startswith("PRJ-"))

        # Image download endpoint returns binary PNG bytes cleanly
        img_download_path = f"/api{file_only_resp.json()['message']['attachment']['download_path']}"
        img_dl = self.client.get(img_download_path)
        self.assertEqual(img_dl.status_code, status.HTTP_200_OK)
        self.assertEqual(b"".join(img_dl.streaming_content), b"pngdata")

        # Delete BOTH files via Workspace Files endpoint (caption+PDF and file-only PNG)
        for ws_item in ws_files:
            del_url = reverse(
                "workspace-file-detail",
                kwargs={"workspace_id": self.workspace.id, "file_id": ws_item["id"]},
            )
            self.assertEqual(self.client.delete(del_url).status_code, status.HTTP_204_NO_CONTENT)

        # Discussion messages now show attachment_deleted=True and deleted_attachment_name for ALL file types
        msgs_after_delete = self.client.get(self.messages_url).json()["results"]
        self.assertEqual(len(msgs_after_delete), 2)
        by_msg_id = {m["id"]: m for m in msgs_after_delete}
        pdf_msg = by_msg_id[msg["id"]]
        self.assertIsNone(pdf_msg["attachment"])
        self.assertTrue(pdf_msg["attachment_deleted"])
        self.assertEqual(pdf_msg["deleted_attachment_name"], "q4-release-plan.pdf")

        img_msg = by_msg_id[file_only_resp.json()["message"]["id"]]
        self.assertIsNone(img_msg["attachment"])
        self.assertTrue(img_msg["attachment_deleted"])
        self.assertEqual(img_msg["deleted_attachment_name"], "wireframe.png")


