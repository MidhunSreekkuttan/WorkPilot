from django.shortcuts import get_object_or_404
from rest_framework.exceptions import PermissionDenied

from .models import WorkspaceMembership

def get_workspace_membership(user, workspace_id):

    return get_object_or_404(
        WorkspaceMembership.objects.select_related(
            "workspace",
            "user"
        ),
        workspace_id=workspace_id,
        user=user,
        status=WorkspaceMembership.Status.ACTIVE
    )

def require_workspace_manager(membership):

    if membership.role != WorkspaceMembership.Role.MANAGER:
        raise PermissionDenied(
            "Only workspace managers can perform this action."
        )

    return membership


def get_workspace_memberships_by_user_id(workspace):
    """Map user_id -> active WorkspaceMembership with user loaded in one query."""
    return {
        m.user_id: m
        for m in WorkspaceMembership.objects.filter(
            workspace=workspace,
            status=WorkspaceMembership.Status.ACTIVE,
        ).select_related("user")
    }