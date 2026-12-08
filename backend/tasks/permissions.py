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

LOCKED_MEMBER_TASK_STATUSES = {
    Task.Status.IN_REVIEW,
    Task.Status.COMPLETED,
}


def require_manager(membership):
    if membership.role != membership.Role.MANAGER:
        raise PermissionDenied("Only workspace managers can perform this action.")


def require_assigned_member(membership, task):
    
    if membership.role == membership.Role.MANAGER:
        return
    
    if task.assigned_to_id != membership.id:
        raise PermissionDenied("You can only update tasks assigned to you.")


def resolve_task_status_for_role(*, membership, current_status, requested_status):
    """
    Resolve effective task status for role-based approval completion workflow:
    - No-op status payloads are allowed untouched.
    - Managers retain full direct control over all transitions.
    - Members cannot modify tasks currently in `in_review` or `completed`.
    - Members cannot manually select `in_review` or `blocked`.
    - Members requesting `completed` from an active status auto-route to `in_review`.
    """
    if requested_status is None or requested_status == current_status:
        return requested_status, False

    if membership.role == membership.Role.MANAGER:
        return requested_status, False

    if current_status in LOCKED_MEMBER_TASK_STATUSES:
        raise PermissionDenied(
            "This task is locked while in review or completed. Only a manager can update its status."
        )

    if requested_status in MANAGER_ONLY_TASK_STATUSES:
        raise PermissionDenied(
            "Only managers can directly set a task status to In Review or Blocked."
        )

    if requested_status == Task.Status.COMPLETED:
        return Task.Status.IN_REVIEW, True

    return requested_status, False