from datetime import timedelta
import json
from smtplib import SMTPException
from unittest.mock import MagicMock, patch

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import transaction
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from activity.models import ActivityLog
from projects.models import Project, ProjectMembership
from tasks.models import Task
from workspaces.models import (
    Workspace,
    WorkspaceFile,
    WorkspaceInvitation,
    WorkspaceMembership,
)
from workspaces.services import accept_workspace_invitation_record

User = get_user_model()


class WorkspaceOverviewAndTasksTests(APITestCase):
    def setUp(self):
        self.now = timezone.now()
        self.manager_user = User.objects.create_user(
            email="manager@workpilot.dev",
            password="StrongPassword123!",
            first_name="Sarah",
            last_name="Kim",
            job_title="Engineering Manager",
            avatar_url="https://example.com/sarah.png",
        )
        self.member_user = User.objects.create_user(
            email="member@workpilot.dev",
            password="StrongPassword123!",
            first_name="Alex",
            last_name="Chen",
            job_title="Frontend Engineer",
        )
        self.other_member_user = User.objects.create_user(
            email="other@workpilot.dev",
            password="StrongPassword123!",
            first_name="David",
            last_name="Lee",
            job_title="Backend Engineer",
        )
        self.outsider_user = User.objects.create_user(
            email="outsider@workpilot.dev",
            password="StrongPassword123!",
            first_name="Chris",
            last_name="Walker",
        )

        self.workspace = Workspace.objects.create(
            name="Core Squad",
            slug="core-squad--1234abcd",
            description="Core platform engineering",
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
        self.other_membership = WorkspaceMembership.objects.create(
            workspace=self.workspace,
            user=self.other_member_user,
            role=WorkspaceMembership.Role.MEMBER,
        )

        self.shared_project = Project.objects.create(
            workspace=self.workspace,
            name="API Gateway",
            description="Edge routing service",
            status=Project.Status.ACTIVE,
            due_date=(self.now + timedelta(days=5)).date(),
            created_by=self.manager_user,
        )
        ProjectMembership.objects.create(
            project=self.shared_project,
            membership=self.manager_membership,
            added_by=self.manager_user,
        )
        ProjectMembership.objects.create(
            project=self.shared_project,
            membership=self.member_membership,
            added_by=self.manager_user,
        )
        ProjectMembership.objects.create(
            project=self.shared_project,
            membership=self.other_membership,
            added_by=self.manager_user,
        )

        self.restricted_project = Project.objects.create(
            workspace=self.workspace,
            name="Security Audit",
            description="Internal compliance audit",
            status=Project.Status.ON_HOLD,
            due_date=(self.now + timedelta(days=12)).date(),
            created_by=self.manager_user,
        )
        ProjectMembership.objects.create(
            project=self.restricted_project,
            membership=self.manager_membership,
            added_by=self.manager_user,
        )

        self.member_task = Task.objects.create(
            project=self.shared_project,
            title="Build rate limiter UI",
            assigned_to=self.member_membership,
            created_by=self.manager_user,
            status=Task.Status.IN_PROGRESS,
            priority=Task.Priority.HIGH,
            due_date=self.now + timedelta(days=2),
        )
        self.teammate_task = Task.objects.create(
            project=self.shared_project,
            title="Configure Redis TLS",
            assigned_to=self.other_membership,
            created_by=self.manager_user,
            status=Task.Status.COMPLETED,
            priority=Task.Priority.MEDIUM,
            completed_at=self.now - timedelta(days=1),
        )
        self.restricted_task = Task.objects.create(
            project=self.restricted_project,
            title="Rotate SAML signing key",
            assigned_to=self.manager_membership,
            created_by=self.manager_user,
            status=Task.Status.TODO,
            priority=Task.Priority.URGENT,
        )

        ActivityLog.objects.create(
            workspace=self.workspace,
            actor=self.manager_user,
            action="project.create",
            target_type="project",
            target_id=str(self.shared_project.id),
            summary='Created project "API Gateway"',
        )

        self.overview_url = reverse(
            "workspace-overview",
            kwargs={"workspace_id": self.workspace.id},
        )

    def test_unauthenticated_overview_rejected(self):
        response = self.client.get(self.overview_url)
        self.assertIn(
            response.status_code,
            (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
        )

    def test_outsider_cannot_view_workspace_overview(self):
        self.client.force_authenticate(user=self.outsider_user)
        response = self.client.get(self.overview_url)
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_manager_receives_full_workspace_overview(self):
        self.client.force_authenticate(user=self.manager_user)
        response = self.client.get(self.overview_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        data = response.json()
        self.assertEqual(data["workspace"]["role"], "manager")
        self.assertEqual(data["workspace"]["name"], "Core Squad")
        self.assertEqual(data["workspace"]["member_count"], 3)
        self.assertNotIn("online_count", data["workspace"])

        kpis = data["kpis"]
        self.assertEqual(kpis["total_tasks_count"], 3)
        self.assertEqual(kpis["completed_tasks_count"], 1)
        self.assertEqual(kpis["open_tasks_count"], 2)
        self.assertEqual(kpis["projects_total"], 2)
        self.assertEqual(kpis["projects_active"], 1)
        self.assertEqual(kpis["projects_on_hold"], 1)
        self.assertEqual(kpis["high_priority_open_count"], 2)
        self.assertEqual(kpis["activities_today_count"], 1)
        self.assertEqual(kpis["next_due_days"], 2)

        self.assertEqual(len(data["projects"]), 2)
        self.assertEqual(len(data["tasks"]), 3)
        self.assertEqual(len(data["squad_roster"]), 3)
        self.assertEqual(data["squad_roster"][0]["name"], "Sarah Kim")
        self.assertEqual(len(data["velocity_trend"]), 5)
        self.assertEqual(data["velocity_trend"][-1]["completed_count"], 1)
        self.assertEqual(len(data["activities"]), 1)

    def test_member_overview_scopes_tasks_to_member_projects(self):
        self.client.force_authenticate(user=self.member_user)
        response = self.client.get(self.overview_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        data = response.json()
        self.assertEqual(data["workspace"]["role"], "member")
        task_ids = {t["id"] for t in data["tasks"]}
        self.assertEqual(
            task_ids,
            {str(self.member_task.id), str(self.teammate_task.id)},
        )
        self.assertNotIn(str(self.restricted_task.id), task_ids)

        mine_flags = {t["id"]: t["is_mine"] for t in data["tasks"]}
        self.assertTrue(mine_flags[str(self.member_task.id)])
        self.assertFalse(mine_flags[str(self.teammate_task.id)])

    def test_manager_can_create_and_toggle_task(self):
        self.client.force_authenticate(user=self.manager_user)
        create_url = reverse(
            "task-list-create",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.shared_project.id,
            },
        )
        create_resp = self.client.post(
            create_url,
            data={
                "title": "Add circuit breaker metrics",
                "description": "Expose Prometheus counters",
                "assigned_to_id": str(self.member_membership.id),
                "priority": "high",
                "status": "in_progress",
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        new_task_id = create_resp.json()["id"]

        detail_url = reverse(
            "task-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.shared_project.id,
                "task_id": new_task_id,
            },
        )
        complete_resp = self.client.patch(
            detail_url,
            data={"status": "completed"},
            format="json",
        )
        self.assertEqual(complete_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(complete_resp.json()["status"], "completed")
        self.assertIsNotNone(complete_resp.json()["completed_at"])

        reopen_resp = self.client.patch(
            detail_url,
            data={"status": "in_progress"},
            format="json",
        )
        self.assertEqual(reopen_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(reopen_resp.json()["status"], "in_progress")
        self.assertIsNone(reopen_resp.json()["completed_at"])

    def test_member_can_only_toggle_own_task_status(self):
        self.client.force_authenticate(user=self.member_user)
        own_url = reverse(
            "task-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.shared_project.id,
                "task_id": self.member_task.id,
            },
        )
        ok_resp = self.client.patch(
            own_url,
            data={"status": "completed"},
            format="json",
        )
        self.assertEqual(ok_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(ok_resp.json()["status"], "in_review")
        self.assertIsNone(ok_resp.json()["completed_at"])

        # Member cannot change status again while awaiting manager approval
        locked_resp = self.client.patch(
            own_url,
            data={"status": "in_progress"},
            format="json",
        )
        self.assertEqual(locked_resp.status_code, status.HTTP_403_FORBIDDEN)

        # Cannot edit non-status fields
        bad_field_resp = self.client.patch(
            own_url,
            data={"title": "Hijacked"},
            format="json",
        )
        self.assertEqual(bad_field_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Cannot toggle another member's task
        other_url = reverse(
            "task-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "project_id": self.shared_project.id,
                "task_id": self.teammate_task.id,
            },
        )
        forbidden_resp = self.client.patch(
            other_url,
            data={"status": "in_progress"},
            format="json",
        )
        self.assertEqual(forbidden_resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_empty_workspace_overview_handles_zero_division(self):
        empty_ws = Workspace.objects.create(
            name="Fresh Hub",
            slug="fresh-hub--abcd1234",
            created_by=self.manager_user,
        )
        WorkspaceMembership.objects.create(
            workspace=empty_ws,
            user=self.manager_user,
            role=WorkspaceMembership.Role.MANAGER,
        )
        self.client.force_authenticate(user=self.manager_user)
        url = reverse("workspace-overview", kwargs={"workspace_id": empty_ws.id})
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        data = response.json()
        self.assertEqual(data["kpis"]["completion_rate"], 0)
        self.assertEqual(data["kpis"]["on_time_health_pct"], 100)
        self.assertIsNone(data["kpis"]["avg_cycle_days"])
        self.assertIsNone(data["kpis"]["next_due_date"])
        self.assertEqual(data["projects"], [])
        self.assertEqual(data["tasks"], [])
        self.assertEqual(len(data["velocity_trend"]), 5)

    def test_members_list_role_toggle_and_removal_governance(self):
        self.client.force_authenticate(user=self.manager_user)
        members_url = reverse(
            "workspace-members",
            kwargs={"workspace_id": self.workspace.id},
        )
        list_resp = self.client.get(members_url)
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        members_data = list_resp.json()
        self.assertEqual(len(members_data), 3)
        self.assertEqual(members_data[0]["assigned_projects_count"], 2)
        self.assertNotIn("online", members_data[0])

        # Cannot demote the sole manager
        manager_detail_url = reverse(
            "workspace-member-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "membership_id": self.manager_membership.id,
            },
        )
        sole_manager_resp = self.client.patch(
            manager_detail_url,
            data={"role": "member"},
            format="json",
        )
        self.assertEqual(sole_manager_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Promote member to manager, then demote back
        member_detail_url = reverse(
            "workspace-member-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "membership_id": self.member_membership.id,
            },
        )
        promote_resp = self.client.patch(
            member_detail_url,
            data={"role": "manager"},
            format="json",
        )
        self.assertEqual(promote_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(promote_resp.json()["role"], "manager")

        demote_resp = self.client.patch(
            member_detail_url,
            data={"role": "member"},
            format="json",
        )
        self.assertEqual(demote_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(demote_resp.json()["role"], "member")

        # Cannot remove self
        self_remove_resp = self.client.delete(manager_detail_url)
        self.assertEqual(self_remove_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Remove member -> unassigns open task & removes project memberships
        remove_resp = self.client.delete(member_detail_url)
        self.assertEqual(remove_resp.status_code, status.HTTP_204_NO_CONTENT)
        self.member_membership.refresh_from_db()
        self.member_task.refresh_from_db()
        self.assertEqual(self.member_membership.status, WorkspaceMembership.Status.LEFT)
        self.assertIsNone(self.member_task.assigned_to_id)
        self.assertFalse(
            ProjectMembership.objects.filter(membership=self.member_membership).exists()
        )

    @override_settings(DEBUG=True)
    def test_invitations_create_list_revoke_and_accept_with_role(self):
        self.client.force_authenticate(user=self.manager_user)
        invites_url = reverse(
            "workspace-invitation-create",
            kwargs={"workspace_id": self.workspace.id},
        )
        create_resp = self.client.post(
            invites_url,
            data={"email": self.outsider_user.email, "role": "manager"},
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        invite_data = create_resp.json()
        self.assertEqual(invite_data["role"], "manager")
        self.assertTrue(invite_data["email_sent"])
        raw_token = invite_data["token"]

        self.assertEqual(len(mail.outbox), 1)
        sent = mail.outbox[0]
        self.assertEqual(sent.to, [self.outsider_user.email])
        self.assertIn(self.workspace.name, sent.subject)
        self.assertIn(raw_token, sent.body)
        self.assertIn("Manager", sent.body)
        self.assertEqual(len(sent.alternatives), 1)
        self.assertIn(raw_token, sent.alternatives[0][0])

        list_resp = self.client.get(invites_url)
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_resp.json()), 1)

        # Outsider previews invitation before accepting, while another user gets 403
        preview_url = reverse("workspace-invitation-preview")
        self.client.force_authenticate(user=self.member_user)
        wrong_user_preview = self.client.get(preview_url, {"token": raw_token})
        self.assertEqual(wrong_user_preview.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.outsider_user)
        invalid_preview = self.client.get(preview_url, {"token": "nonexistent-token"})
        self.assertEqual(invalid_preview.status_code, status.HTTP_400_BAD_REQUEST)

        preview_resp = self.client.get(preview_url, {"token": raw_token})
        self.assertEqual(preview_resp.status_code, status.HTTP_200_OK)
        preview_data = preview_resp.json()
        self.assertEqual(preview_data["workspace"]["name"], self.workspace.name)
        self.assertEqual(preview_data["role"], "manager")
        self.assertEqual(preview_data["member_count"], 3)

        # Outsider accepts invitation and receives manager role
        accept_url = reverse("workspace-invitation-accept")
        accept_resp = self.client.post(
            accept_url,
            data={"token": raw_token},
            format="json",
        )
        self.assertEqual(accept_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(accept_resp.json()["role"], "manager")

        # Preview fails once already accepted / active member
        used_preview = self.client.get(preview_url, {"token": raw_token})
        self.assertEqual(used_preview.status_code, status.HTTP_400_BAD_REQUEST)

        # Manager creates and revokes another invitation
        self.client.force_authenticate(user=self.manager_user)
        second_resp = self.client.post(
            invites_url,
            data={"email": "newperson@workpilot.dev", "role": "member"},
            format="json",
        )
        self.assertEqual(second_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(mail.outbox), 2)
        revoke_url = reverse(
            "workspace-invitation-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "invitation_id": second_resp.json()["id"],
            },
        )
        revoke_resp = self.client.delete(revoke_url)
        self.assertEqual(revoke_resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(len(self.client.get(invites_url).json()), 0)

    @patch("backend.emails.EmailMultiAlternatives.send", side_effect=SMTPException("SMTP failure"))
    def test_invitation_rolls_back_when_email_delivery_fails(self, _mock_send):
        self.client.force_authenticate(user=self.manager_user)
        invites_url = reverse(
            "workspace-invitation-create",
            kwargs={"workspace_id": self.workspace.id},
        )
        with self.assertLogs("backend.emails", level="ERROR"):
            resp = self.client.post(
                invites_url,
                data={"email": "failed@workpilot.dev", "role": "member"},
                format="json",
            )
        self.assertEqual(resp.status_code, status.HTTP_502_BAD_GATEWAY)
        self.assertFalse(
            WorkspaceInvitation.objects.filter(
                workspace=self.workspace,
                email="failed@workpilot.dev",
            ).exists()
        )

    def test_manager_can_delete_workspace_and_member_cannot(self):
        detail_url = reverse(
            "workspace-detail",
            kwargs={"workspace_id": self.workspace.id},
        )

        # Member cannot delete workspace
        self.client.force_authenticate(user=self.member_user)
        member_resp = self.client.delete(detail_url)
        self.assertEqual(member_resp.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(Workspace.objects.filter(id=self.workspace.id).exists())

        # Outsider cannot delete workspace
        self.client.force_authenticate(user=self.outsider_user)
        outsider_resp = self.client.delete(detail_url)
        self.assertEqual(outsider_resp.status_code, status.HTTP_404_NOT_FOUND)

        # Manager deletes workspace and cascading child records
        self.client.force_authenticate(user=self.manager_user)
        manager_resp = self.client.delete(detail_url)
        self.assertEqual(manager_resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Workspace.objects.filter(id=self.workspace.id).exists())
        self.assertFalse(Project.objects.filter(workspace_id=self.workspace.id).exists())
        self.assertFalse(Task.objects.filter(project__workspace_id=self.workspace.id).exists())

    def test_workspace_settings_update_and_validation(self):
        detail_url = reverse(
            "workspace-detail",
            kwargs={"workspace_id": self.workspace.id},
        )

        # Member cannot patch settings
        self.client.force_authenticate(user=self.member_user)
        self.assertEqual(
            self.client.patch(
                detail_url, data={"name": "Unauthorized"}, format="json"
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Manager validation errors
        self.client.force_authenticate(user=self.manager_user)
        self.assertEqual(
            self.client.patch(detail_url, data={"name": "   "}, format="json").status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.patch(
                detail_url, data={"avatar_color": "not-hex"}, format="json"
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Valid update returns updated fields + role and logs ActivityLog
        resp = self.client.patch(
            detail_url,
            data={
                "name": "Core Platform HQ",
                "description": "Updated charter",
                "avatar_color": "#00A6E0",
                "estimated_team_size": "medium",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        data = resp.json()
        self.assertEqual(data["name"], "Core Platform HQ")
        self.assertEqual(data["description"], "Updated charter")
        self.assertEqual(data["avatar_color"], "#00a6e0")
        self.assertEqual(data["estimated_team_size"], "medium")
        self.assertEqual(data["role"], "manager")
        self.assertTrue(
            ActivityLog.objects.filter(
                workspace=self.workspace, action="workspace.updated"
            ).exists()
        )

    def test_workspace_files_upload_list_download_and_delete_permissions(self):
        files_url = reverse(
            "workspace-files",
            kwargs={"workspace_id": self.workspace.id},
        )

        # Manager uploads a PDF (stored in database BinaryField)
        self.client.force_authenticate(user=self.manager_user)
        mgr_file = SimpleUploadedFile(
            "architecture.pdf",
            b"%PDF-1.4 sample",
            content_type="application/pdf",
        )
        mgr_upload = self.client.post(
            files_url,
            data={"file": mgr_file, "name": "System_RFC.pdf"},
            format="multipart",
        )
        self.assertEqual(mgr_upload.status_code, status.HTTP_201_CREATED)
        mgr_payload = mgr_upload.json()
        self.assertEqual(mgr_payload["name"], "System_RFC.pdf")
        self.assertEqual(mgr_payload["file_type"], "pdf")
        self.assertEqual(mgr_payload["content_type"], "application/pdf")
        mgr_file_id = mgr_payload["id"]
        self.assertEqual(
            bytes(WorkspaceFile.objects.get(id=mgr_file_id).file_data),
            b"%PDF-1.4 sample",
        )

        # Member uploads a JSON file
        self.client.force_authenticate(user=self.member_user)
        mem_file = SimpleUploadedFile(
            "tokens.json",
            b'{"color":"#ff6a00"}',
            content_type="application/json",
        )
        mem_upload = self.client.post(
            files_url,
            data={"file": mem_file},
            format="multipart",
        )
        self.assertEqual(mem_upload.status_code, status.HTTP_201_CREATED)
        mem_file_id = mem_upload.json()["id"]
        self.assertEqual(mem_upload.json()["file_type"], "code")

        # List & filter by type
        all_files = self.client.get(files_url)
        self.assertEqual(all_files.status_code, status.HTTP_200_OK)
        self.assertEqual(len(all_files.json()), 2)

        pdf_only = self.client.get(files_url, {"type": "pdf"})
        self.assertEqual([f["id"] for f in pdf_only.json()], [mgr_file_id])

        # Download streams binary bytes from database
        dl_url = reverse(
            "workspace-file-download",
            kwargs={
                "workspace_id": self.workspace.id,
                "file_id": mgr_file_id,
            },
        )
        dl_resp = self.client.get(dl_url)
        self.assertEqual(dl_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(b"".join(dl_resp.streaming_content), b"%PDF-1.4 sample")
        dl_resp.close()

        # Member cannot delete manager's file, can delete own file
        mgr_del_url = reverse(
            "workspace-file-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "file_id": mgr_file_id,
            },
        )
        self.assertEqual(
            self.client.delete(mgr_del_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        mem_del_url = reverse(
            "workspace-file-detail",
            kwargs={
                "workspace_id": self.workspace.id,
                "file_id": mem_file_id,
            },
        )
        self.assertEqual(
            self.client.delete(mem_del_url).status_code,
            status.HTTP_204_NO_CONTENT,
        )
        self.assertFalse(WorkspaceFile.objects.filter(id=mem_file_id).exists())

        # Manager can delete any remaining file
        self.client.force_authenticate(user=self.manager_user)
        self.assertEqual(
            self.client.delete(mgr_del_url).status_code,
            status.HTTP_204_NO_CONTENT,
        )
        self.assertFalse(WorkspaceFile.objects.filter(id=mgr_file_id).exists())


class WorkspaceHomeDashboardTests(APITestCase):
    def setUp(self):
        self.manager_user = User.objects.create_user(
            email="dash-mgr@workpilot.dev",
            password="StrongPassword123!",
            first_name="Sarah",
            last_name="Kim",
        )
        self.member_user = User.objects.create_user(
            email="dash-mem@workpilot.dev",
            password="StrongPassword123!",
            first_name="Alex",
            last_name="Chen",
        )
        self.outsider_user = User.objects.create_user(
            email="dash-out@workpilot.dev",
            password="StrongPassword123!",
            first_name="New",
            last_name="User",
        )

        self.ws1 = Workspace.objects.create(
            name="Core Engineering",
            slug="core-engineering--1111aaaa",
            description="Platform engineering hub",
            avatar_color="#ff6a00",
            created_by=self.manager_user,
        )
        self.mgr_ws1 = WorkspaceMembership.objects.create(
            workspace=self.ws1,
            user=self.manager_user,
            role=WorkspaceMembership.Role.MANAGER,
            is_pinned=True,
        )
        self.mem_ws1 = WorkspaceMembership.objects.create(
            workspace=self.ws1,
            user=self.member_user,
            role=WorkspaceMembership.Role.MEMBER,
        )

        self.unjoined_ws = Workspace.objects.create(
            name="Secret Exec Hub",
            slug="secret-exec--2222bbbb",
            created_by=self.outsider_user,
        )
        self.out_exec = WorkspaceMembership.objects.create(
            workspace=self.unjoined_ws,
            user=self.outsider_user,
            role=WorkspaceMembership.Role.MANAGER,
        )

        self.active_proj = Project.objects.create(
            workspace=self.ws1,
            name="Edge API",
            status=Project.Status.ACTIVE,
            created_by=self.manager_user,
        )
        ProjectMembership.objects.create(
            project=self.active_proj,
            membership=self.mgr_ws1,
            added_by=self.manager_user,
        )
        ProjectMembership.objects.create(
            project=self.active_proj,
            membership=self.mem_ws1,
            added_by=self.manager_user,
        )

        self.restricted_proj = Project.objects.create(
            workspace=self.ws1,
            name="Internal Ops",
            status=Project.Status.DRAFT,
            created_by=self.manager_user,
        )
        ProjectMembership.objects.create(
            project=self.restricted_proj,
            membership=self.mgr_ws1,
            added_by=self.manager_user,
        )

        self.secret_proj = Project.objects.create(
            workspace=self.unjoined_ws,
            name="Board M&A",
            status=Project.Status.ACTIVE,
            created_by=self.outsider_user,
        )
        ProjectMembership.objects.create(
            project=self.secret_proj,
            membership=self.out_exec,
            added_by=self.outsider_user,
        )

        Task.objects.create(
            project=self.active_proj,
            title="Implement JWT rotation",
            assigned_to=self.mem_ws1,
            created_by=self.manager_user,
            status=Task.Status.IN_PROGRESS,
        )
        Task.objects.create(
            project=self.active_proj,
            title="Write smoke tests",
            assigned_to=self.mem_ws1,
            created_by=self.manager_user,
            status=Task.Status.COMPLETED,
            completed_at=timezone.now(),
        )
        Task.objects.create(
            project=self.restricted_proj,
            title="Prepare audit deck",
            assigned_to=self.mgr_ws1,
            created_by=self.manager_user,
            status=Task.Status.IN_PROGRESS,
        )
        Task.objects.create(
            project=self.secret_proj,
            title="Confidential acquisition task",
            assigned_to=self.out_exec,
            created_by=self.outsider_user,
            status=Task.Status.COMPLETED,
        )

        ActivityLog.objects.create(
            workspace=self.ws1,
            actor=self.manager_user,
            action="task.create",
            target_type="task",
            summary='Created task "Implement JWT rotation"',
        )
        ActivityLog.objects.create(
            workspace=self.unjoined_ws,
            actor=self.outsider_user,
            action="task.completed",
            target_type="task",
            summary='Completed secret task',
        )

        self.home_url = reverse("workspace-dashboard-home")
        self.list_url = reverse("workspace-dashboard")

    def test_unauthenticated_home_dashboard_rejected(self):
        response = self.client.get(self.home_url)
        self.assertIn(
            response.status_code,
            (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
        )

    def test_manager_home_dashboard_returns_real_scoped_counts_and_activities(self):
        self.client.force_authenticate(user=self.manager_user)
        response = self.client.get(self.home_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        payload = response.json()
        stats = payload["stats"]
        self.assertEqual(stats["total_workspaces"], 1)
        self.assertEqual(stats["active_projects"], 1)
        self.assertEqual(stats["total_projects"], 2)
        self.assertEqual(stats["tasks_in_progress"], 2)
        self.assertEqual(stats["completed_tasks"], 1)
        self.assertEqual(stats["open_tasks"], 2)

        self.assertEqual(len(payload["workspaces"]), 1)
        ws_card = payload["workspaces"][0]
        self.assertEqual(ws_card["name"], "Core Engineering")
        self.assertTrue(ws_card["is_pinned"])
        self.assertEqual(ws_card["progress"], 33)
        self.assertEqual(ws_card["member_count"], 2)
        self.assertEqual(ws_card["extra_members"], 0)
        self.assertEqual(
            set(ws_card["member_user_ids"]),
            {str(self.manager_user.id), str(self.member_user.id)},
        )

        self.assertEqual(len(payload["recent_activities"]), 1)
        self.assertEqual(
            payload["recent_activities"][0]["workspace_name"],
            "Core Engineering",
        )
        self.assertEqual(
            payload["recent_activities"][0]["summary"],
            'Created task "Implement JWT rotation"',
        )

        # Verify legacy dashboard array endpoint still returns an array cleanly.
        legacy_resp = self.client.get(self.list_url)
        self.assertEqual(legacy_resp.status_code, status.HTTP_200_OK)
        self.assertIsInstance(legacy_resp.json(), list)
        self.assertEqual(len(legacy_resp.json()), 1)

    def test_member_home_dashboard_scopes_tasks_to_member_projects(self):
        self.client.force_authenticate(user=self.member_user)
        response = self.client.get(self.home_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        stats = response.json()["stats"]
        self.assertEqual(stats["total_workspaces"], 1)
        self.assertEqual(stats["active_projects"], 1)
        # Restricted internal ops task is excluded for non-project member.
        self.assertEqual(stats["tasks_in_progress"], 1)
        self.assertEqual(stats["completed_tasks"], 1)

    def test_empty_user_receives_safe_zero_defaults(self):
        brand_new_user = User.objects.create_user(
            email="empty@workpilot.dev",
            password="StrongPassword123!",
            first_name="Empty",
        )
        self.client.force_authenticate(user=brand_new_user)
        response = self.client.get(self.home_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        payload = response.json()
        self.assertEqual(payload["workspaces"], [])
        self.assertEqual(payload["recent_activities"], [])
        self.assertEqual(
            payload["stats"],
            {
                "total_workspaces": 0,
                "active_projects": 0,
                "total_projects": 0,
                "tasks_in_progress": 0,
                "completed_tasks": 0,
                "open_tasks": 0,
            },
        )


class WorkspaceInvitationRealtimeTests(APITestCase):
    def setUp(self):
        self.manager = User.objects.create_user(
            email="ws.manager@workpilot.dev",
            password="StrongPassword123!",
            first_name="Maya",
            last_name="Lin",
            job_title="Product Lead",
        )
        self.friend = User.objects.create_user(
            email="ws.friend@workpilot.dev",
            password="StrongPassword123!",
            first_name="Sam",
            last_name="Ortiz",
            job_title="Frontend Engineer",
        )
        self.workspace = Workspace.objects.create(
            name="exam",
            slug="exam--554433",
            created_by=self.manager,
        )
        WorkspaceMembership.objects.create(
            workspace=self.workspace,
            user=self.manager,
            role=WorkspaceMembership.Role.MANAGER,
        )
        self.invites_url = reverse(
            "workspace-invitation-create",
            kwargs={"workspace_id": self.workspace.id},
        )
        self.mine_url = reverse("workspace-invitation-mine")

    @staticmethod
    def _collect_emitted_events(mock_post):
        emitted = []
        for call in mock_post.call_args_list:
            payload = call.kwargs.get("json") or {}
            if "events" in payload and isinstance(payload["events"], list):
                emitted.extend(payload["events"])
            else:
                emitted.append(payload)
        return emitted

    @override_settings(REALTIME_ENABLED=True)
    def test_workspace_invite_create_and_accept_by_id_emit_realtime_and_update_mine(self):
        mock_response = MagicMock(status_code=200, text='{"ok":true}')

        with patch("notifications.realtime.requests.post", return_value=mock_response) as mock_post:
            # 1. Manager invites friend to "exam"
            self.client.force_authenticate(user=self.manager)
            with self.captureOnCommitCallbacks(execute=True):
                create_resp = self.client.post(
                    self.invites_url,
                    data={"email": self.friend.email, "role": "member"},
                    format="json",
                )
            self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
            inv_id = create_resp.json()["id"]

            create_events = self._collect_emitted_events(mock_post)
            event_map = {(e["event"], tuple(e["userIds"])): e["payload"] for e in create_events}

            self.assertIn(("notification:new", (str(self.friend.id),)), event_map)
            self.assertIn(("workspace:invitation_created", (str(self.manager.id),)), event_map)
            self.assertIn(("workspace:invitation_created", (str(self.friend.id),)), event_map)

            friend_created_payload = event_map[
                ("workspace:invitation_created", (str(self.friend.id),))
            ]
            self.assertEqual(friend_created_payload["workspace_id"], str(self.workspace.id))
            self.assertEqual(friend_created_payload["my_invitation"]["id"], inv_id)

            # 2. Friend lists pending workspace invitations
            self.client.force_authenticate(user=self.friend)
            mine_resp = self.client.get(self.mine_url)
            self.assertEqual(mine_resp.status_code, status.HTTP_200_OK)
            mine_rows = mine_resp.json()
            self.assertEqual(len(mine_rows), 1)
            self.assertEqual(mine_rows[0]["id"], inv_id)
            self.assertEqual(mine_rows[0]["workspace_name"], "exam")
            self.assertEqual(mine_rows[0]["workspace_id"], str(self.workspace.id))

            # 3. Friend accepts by invitation ID
            mock_post.reset_mock()
            with self.captureOnCommitCallbacks(execute=True):
                accept_resp = self.client.post(
                    reverse(
                        "workspace-invitation-accept-by-id",
                        kwargs={"invitation_id": inv_id},
                    )
                )
            self.assertEqual(accept_resp.status_code, status.HTTP_200_OK)
            accept_data = accept_resp.json()
            self.assertEqual(accept_data["invitation_id"], inv_id)
            self.assertEqual(accept_data["role"], "member")
            self.assertEqual(accept_data["workspace"]["id"], str(self.workspace.id))
            self.assertEqual(accept_data["workspace_dashboard"]["name"], "exam")
            self.assertEqual(accept_data["workspace_dashboard"]["role"], "member")
            self.assertEqual(accept_data["workspace_dashboard"]["member_count"], 2)

            # Pending list is now empty
            self.assertEqual(self.client.get(self.mine_url).json(), [])

            accept_events = self._collect_emitted_events(mock_post)
            accept_map = {(e["event"], tuple(e["userIds"])): e["payload"] for e in accept_events}

            self.assertIn(("workspace:invitation_accepted", (str(self.manager.id),)), accept_map)
            self.assertIn(("workspace:member_joined", (str(self.manager.id),)), accept_map)
            self.assertIn(("workspace:invitation_accepted", (str(self.friend.id),)), accept_map)
            self.assertIn(("workspace:member_joined", (str(self.friend.id),)), accept_map)

            mgr_payload = accept_map[("workspace:invitation_accepted", (str(self.manager.id),))]
            self.assertEqual(mgr_payload["invitation_id"], inv_id)
            self.assertEqual(mgr_payload["invited_user_id"], str(self.friend.id))
            self.assertEqual(mgr_payload["member"]["user_id"], str(self.friend.id))

            friend_payload = accept_map[("workspace:invitation_accepted", (str(self.friend.id),))]
            self.assertEqual(friend_payload["workspace"]["member_count"], 2)
            self.assertEqual(friend_payload["workspace"]["role"], "member")

    @override_settings(REALTIME_ENABLED=True, DEBUG=True)
    def test_workspace_invite_decline_cancel_token_accept_and_rollback(self):
        mock_response = MagicMock(status_code=200, text='{"ok":true}')

        with patch("notifications.realtime.requests.post", return_value=mock_response) as mock_post:
            # 1. Manager invites Friend -> Friend declines
            self.client.force_authenticate(user=self.manager)
            with self.captureOnCommitCallbacks(execute=True):
                inv1_id = self.client.post(
                    self.invites_url,
                    data={"email": self.friend.email, "role": "member"},
                    format="json",
                ).json()["id"]

            mock_post.reset_mock()
            self.client.force_authenticate(user=self.friend)
            with self.captureOnCommitCallbacks(execute=True):
                decline_resp = self.client.post(
                    reverse(
                        "workspace-invitation-decline-by-id",
                        kwargs={"invitation_id": inv1_id},
                    )
                )
            self.assertEqual(decline_resp.status_code, status.HTTP_200_OK)
            self.assertEqual(decline_resp.json()["status"], WorkspaceInvitation.Status.DECLINED)
            self.assertEqual(self.client.get(self.mine_url).json(), [])

            dec_events = self._collect_emitted_events(mock_post)
            declined_events = [
                e for e in dec_events if e.get("event") == "workspace:invitation_declined"
            ]
            self.assertEqual(len(declined_events), 1)
            self.assertEqual(
                set(declined_events[0]["userIds"]),
                {str(self.manager.id), str(self.friend.id)},
            )
            self.assertEqual(declined_events[0]["payload"]["invitation_id"], inv1_id)

            # 2. Manager re-invites -> cancels
            self.client.force_authenticate(user=self.manager)
            with self.captureOnCommitCallbacks(execute=True):
                inv2_id = self.client.post(
                    self.invites_url,
                    data={"email": self.friend.email, "role": "member"},
                    format="json",
                ).json()["id"]

            mock_post.reset_mock()
            with self.captureOnCommitCallbacks(execute=True):
                revoke_resp = self.client.delete(
                    reverse(
                        "workspace-invitation-detail",
                        kwargs={
                            "workspace_id": self.workspace.id,
                            "invitation_id": inv2_id,
                        },
                    )
                )
            self.assertEqual(revoke_resp.status_code, status.HTTP_204_NO_CONTENT)
            cancel_events = [
                e
                for e in self._collect_emitted_events(mock_post)
                if e.get("event") == "workspace:invitation_cancelled"
            ]
            self.assertEqual(len(cancel_events), 1)
            self.assertEqual(
                set(cancel_events[0]["userIds"]),
                {str(self.manager.id), str(self.friend.id)},
            )
            self.assertEqual(cancel_events[0]["payload"]["invitation_id"], inv2_id)

            # 3. Manager invites again -> Friend accepts via token endpoint
            with self.captureOnCommitCallbacks(execute=True):
                create3_resp = self.client.post(
                    self.invites_url,
                    data={"email": self.friend.email, "role": "member"},
                    format="json",
                )
            self.assertEqual(create3_resp.status_code, status.HTTP_201_CREATED)
            inv3_id = create3_resp.json()["id"]
            raw_token = create3_resp.json()["token"]

            mock_post.reset_mock()
            self.client.force_authenticate(user=self.friend)
            with self.captureOnCommitCallbacks(execute=True):
                tok_accept_resp = self.client.post(
                    reverse("workspace-invitation-accept"),
                    data={"token": raw_token},
                    format="json",
                )
            self.assertEqual(tok_accept_resp.status_code, status.HTTP_200_OK)
            self.assertEqual(tok_accept_resp.json()["invitation_id"], inv3_id)
            self.assertEqual(tok_accept_resp.json()["workspace_dashboard"]["name"], "exam")
            tok_events = {
                e["event"] for e in self._collect_emitted_events(mock_post)
            }
            self.assertIn("workspace:invitation_accepted", tok_events)
            self.assertIn("workspace:member_joined", tok_events)

            # 4. Rolled-back acceptance transaction never emits realtime events
            rollback_inv = WorkspaceInvitation.objects.create(
                workspace=self.workspace,
                email="rollback.user@workpilot.dev",
                role=WorkspaceMembership.Role.MEMBER,
                token_hash="hash-rollback-ws-inv",
                invited_by=self.manager,
                status=WorkspaceInvitation.Status.PENDING,
                expires_at=timezone.now() + timedelta(days=2),
            )
            rollback_user = User.objects.create_user(
                email="rollback.user@workpilot.dev",
                password="StrongPassword123!",
                first_name="Roll",
            )
            mock_post.reset_mock()
            with self.captureOnCommitCallbacks(execute=True):
                try:
                    with transaction.atomic():
                        accept_workspace_invitation_record(
                            invitation=rollback_inv,
                            user=rollback_user,
                        )
                        raise RuntimeError("Rollback workspace invitation accept")
                except RuntimeError:
                    pass
            mock_post.assert_not_called()