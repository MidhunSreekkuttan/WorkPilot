from django.shortcuts import get_object_or_404
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import BasePermission

from workspaces.permissions import get_workspace_membership, require_workspace_manager
from .models import Project, ProjectMembership

PROJECT_ACCESS_DENIED_MESSAGE = (
    "Only project members and workspace managers can access this project."
)


def get_workspace_project(user, workspace_id, project_id, require_manager=False):
    membership = get_workspace_membership(user, workspace_id)

    if require_manager:
        require_workspace_manager(membership)

    project = get_object_or_404(
        Project.objects.select_related("workspace", "created_by"),
        id=project_id,
        workspace=membership.workspace,
    )

    return membership, project


def is_project_member_or_manager(membership, project):
    if not membership or not project:
        return False
    if membership.workspace_id != project.workspace_id:
        return False
    if membership.role == membership.Role.MANAGER:
        return True

    return ProjectMembership.objects.filter(
        project=project,
        membership=membership,
    ).exists()


def require_project_member_or_manager(membership, project):
    if not is_project_member_or_manager(membership, project):
        raise PermissionDenied(PROJECT_ACCESS_DENIED_MESSAGE)
    return True


class IsProjectMemberOrWorkspaceManager(BasePermission):
    """
    Allow access only to active workspace managers or assigned project members.
    Expects `workspace_id` and `project_id` in URL kwargs (when `project_id`
    is present); attaches resolved objects on `request` to avoid repeat lookups.
    """

    message = PROJECT_ACCESS_DENIED_MESSAGE

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False

        kwargs = getattr(view, "kwargs", {}) or {}
        workspace_id = kwargs.get("workspace_id")
        if not workspace_id:
            return True

        membership = get_workspace_membership(request.user, workspace_id)
        request._workspace_membership = membership

        project_id = kwargs.get("project_id")
        if not project_id:
            return True

        project = get_object_or_404(
            Project.objects.select_related("workspace", "created_by"),
            id=project_id,
            workspace=membership.workspace,
        )
        request._workspace_project = project
        return is_project_member_or_manager(membership, project)

    def has_object_permission(self, request, view, obj):
        project = obj if isinstance(obj, Project) else getattr(obj, "project", None)
        if not project:
            return False

        membership = getattr(request, "_workspace_membership", None)
        if not membership or membership.workspace_id != project.workspace_id:
            membership = get_workspace_membership(request.user, project.workspace_id)
        return is_project_member_or_manager(membership, project)


def get_workspace_project_code_map(workspace):
    """Map project UUIDs to deterministic sequential codes ordered by creation time."""
    project_ids = (
        Project.objects.filter(workspace=workspace)
        .order_by("created_at")
        .values_list("id", flat=True)
    )
    return {
        project_id: f"PRJ-{index:02d}"
        for index, project_id in enumerate(project_ids, start=1)
    }