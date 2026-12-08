from django.shortcuts import get_object_or_404

from rest_framework.exceptions import PermissionDenied

from projects.permissions import (
    get_workspace_project,
    require_project_member_or_manager,
)

from .models import Task


def get_project_context(user, workspace_id, project_id):
    membership, project = get_workspace_project(
        user,
        workspace_id,
        project_id,
    )
    require_project_member_or_manager(membership, project)
    return membership, project

def get_task_context(user, workspace_id, project_id, task_id):
    
    membership, project = get_project_context(
        user,
        workspace_id,
        project_id
    )
    
    task = get_object_or_404(
        Task.objects.select_related(
            "project",
            "assigned_to__user",
            "created_by"
        ),
        id=task_id,
        project=project
    )
    
    return membership, project, task

MANAGER_ONLY_TASK_STATUSES = {
    Task.Status.IN_REVIEW,
    Task.Status.BLOCKED,
}


def require_manager(membership):
    if membership.role != membership.Role.MANAGER:
        raise PermissionDenied("Only workspace managers can perform this action.")


def require_assigned_member(membership, task):
    
    if membership.role == membership.Role.MANAGER:
        return
    
    if task.assigned_to_id != membership.id:
        raise PermissionDenied("You can only update tasks assigned to you.")


def validate_task_status_transition(*, membership, current_status, new_status):
    """Enforce manager-only review/blocked statuses and member completed-task lock."""
    if new_status is None or new_status == current_status:
        return

    if membership.role == membership.Role.MANAGER:
        return

    if current_status == Task.Status.COMPLETED:
        raise PermissionDenied(
            "Once a task is marked complete, members cannot change its status."
        )

    if new_status in MANAGER_ONLY_TASK_STATUSES:
        raise PermissionDenied(
            "Only managers can set a task status to In Review or Blocked."
        )