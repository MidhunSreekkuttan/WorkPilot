from django.db.models import Q

from activity.models import ActivityLog
from notifications.models import Notification
from notifications.realtime import emit_realtime_event, is_realtime_enabled
from notifications.services import create_bulk_notifications, get_actor_display_name
from rest_framework.exceptions import PermissionDenied

from .models import WorkspaceFile, WorkspaceMembership
from .services import get_workspace_member_user_ids


def emit_workspace_file_changed(
    *,
    workspace,
    action,
    file_id,
    actor_id,
    project=None,
):
    """Broadcast file upload/delete updates to active workspace members."""
    if not is_realtime_enabled():
        return

    member_ids = get_workspace_member_user_ids(workspace)
    if not member_ids:
        return

    emit_realtime_event(
        event="workspace:file_changed",
        user_ids=member_ids,
        payload={
            "workspace_id": str(workspace.id),
            "project_id": str(project.id) if project else None,
            "file_id": str(file_id),
            "action": action,
            "actor_id": str(actor_id) if actor_id else None,
        },
        on_commit=True,
    )


def create_workspace_or_project_file(
    *,
    membership,
    user,
    uploaded_file,
    custom_name="",
    project=None,
):
    """Persist a WorkspaceFile optionally scoped to a project, log activity, notify, and broadcast."""
    base_name = (custom_name or "").strip() or uploaded_file.name
    clean_name = base_name.replace("\\", "/").split("/")[-1].strip()[:255]
    if not clean_name:
        clean_name = uploaded_file.name.replace("\\", "/").split("/")[-1][:255]

    file_bytes = uploaded_file.read()

    workspace_file = WorkspaceFile.objects.create(
        workspace=membership.workspace,
        project=project,
        uploaded_by=user,
        name=clean_name,
        file_data=file_bytes,
        content_type=uploaded_file.content_type or "application/octet-stream",
        size_bytes=len(file_bytes),
    )

    actor_name = get_actor_display_name(user)

    if project is not None:
        ActivityLog.objects.create(
            workspace=membership.workspace,
            actor=user,
            action="project.file_uploaded",
            target_type="project",
            target_id=str(project.id),
            summary=f'Uploaded file "{workspace_file.name}" to "{project.name}"',
            metadata={
                "file_id": workspace_file.id,
                "file_name": workspace_file.name,
                "size_bytes": workspace_file.size_bytes,
                "project_id": str(project.id),
            },
        )

        recipients = [
            m.user
            for m in WorkspaceMembership.objects.filter(
                workspace=membership.workspace,
                status=WorkspaceMembership.Status.ACTIVE,
                user__is_active=True,
            )
            .filter(
                Q(role=WorkspaceMembership.Role.MANAGER)
                | Q(project_assignments__project=project)
            )
            .select_related("user")
            .distinct()
        ]
        target_url = f"/work-space/{membership.workspace_id}/projects/{project.id}?tab=files"
        notif_title = "New Project File Uploaded"
        notif_message = (
            f'{actor_name} uploaded "{workspace_file.name}" to project {project.name}.'
        )
        notif_data = {
            "file_id": workspace_file.id,
            "file_name": workspace_file.name,
            "project_id": str(project.id),
        }
    else:
        ActivityLog.objects.create(
            workspace=membership.workspace,
            actor=user,
            action="workspace.file_uploaded",
            target_type="file",
            target_id=str(workspace_file.id),
            summary=f'Uploaded document "{workspace_file.name}"',
            metadata={"size_bytes": workspace_file.size_bytes},
        )

        recipients = [
            m.user
            for m in WorkspaceMembership.objects.filter(
                workspace=membership.workspace,
                status=WorkspaceMembership.Status.ACTIVE,
                user__is_active=True,
            ).select_related("user")
        ]
        target_url = f"/work-space/{membership.workspace_id}/files"
        notif_title = "New File Uploaded"
        notif_message = (
            f'{actor_name} uploaded "{workspace_file.name}" to {membership.workspace.name}.'
        )
        notif_data = {
            "file_id": workspace_file.id,
            "file_name": workspace_file.name,
        }

    if recipients:
        create_bulk_notifications(
            recipients=recipients,
            actor=user,
            workspace=membership.workspace,
            project=project,
            category=Notification.Category.PROJECT,
            notification_type=Notification.NotificationType.WORKSPACE_FILE_UPLOADED,
            priority=Notification.Priority.LOW,
            title=notif_title,
            message=notif_message,
            target_url=target_url,
            data=notif_data,
        )

    emit_workspace_file_changed(
        workspace=membership.workspace,
        action="uploaded",
        file_id=workspace_file.id,
        actor_id=user.id,
        project=project,
    )
    return workspace_file


def delete_workspace_or_project_file(*, membership, user, workspace_file):
    """Authorize and delete a WorkspaceFile (workspace-wide or project-scoped)."""
    if (
        membership.role != WorkspaceMembership.Role.MANAGER
        and workspace_file.uploaded_by_id != user.id
    ):
        raise PermissionDenied("You can only delete files you uploaded.")

    project = workspace_file.project
    file_name = workspace_file.name
    file_id_str = str(workspace_file.id)
    workspace_file.delete()

    if project is not None:
        ActivityLog.objects.create(
            workspace=membership.workspace,
            actor=user,
            action="project.file_deleted",
            target_type="project",
            target_id=str(project.id),
            summary=f'Removed file "{file_name}" from "{project.name}"',
            metadata={"file_id": file_id_str, "project_id": str(project.id)},
        )
    else:
        ActivityLog.objects.create(
            workspace=membership.workspace,
            actor=user,
            action="workspace.file_deleted",
            target_type="file",
            target_id=file_id_str,
            summary=f'Removed document "{file_name}"',
        )

    emit_workspace_file_changed(
        workspace=membership.workspace,
        action="deleted",
        file_id=file_id_str,
        actor_id=user.id,
        project=project,
    )
