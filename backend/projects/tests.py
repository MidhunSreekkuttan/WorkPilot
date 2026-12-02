from datetime import timedelta

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, ProjectMembership
from tasks.models import Task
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
