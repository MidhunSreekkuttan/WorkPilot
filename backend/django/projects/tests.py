from datetime import timedelta

from django.contrib.auth import get_user_model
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
            last_seen_at=self.now,
        )
        unassigned_membership = WorkspaceMembership.objects.create(
            workspace=self.workspace,
            user=unassigned_member,
            role=WorkspaceMembership.Role.MEMBER,
        )

        self.manager_user.job_title = "Engineering Lead"
        self.manager_user.avatar_url = "https://example.com/sarah.png"
        self.manager_user.last_seen_at = self.now
        self.manager_user.save(update_fields=["job_title", "avatar_url", "last_seen_at"])

        self.member_user.job_title = "Backend Dev"
        self.member_user.last_seen_at = self.now - timedelta(hours=1)
        self.member_user.save(update_fields=["job_title", "last_seen_at"])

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

        # Unassigned workspace member can inspect project metadata, but task list is 403
        self.client.force_authenticate(user=unassigned_member)
        self.assertEqual(self.client.get(detail_url).status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get(tasks_url).status_code, status.HTTP_403_FORBIDDEN)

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
        self.assertTrue(squad_by_id[str(self.manager_membership.id)]["online"])
        self.assertFalse(squad_by_id[str(self.member_membership.id)]["online"])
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
        self.assertTrue(add_resp.json()["online"])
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
