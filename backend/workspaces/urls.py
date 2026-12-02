from django.urls import path, include

from .views import (
    WorkspaceListCreateView,
    WorkspaceDetailView,
    WorkspaceMembersView,
    WorkspaceMemberDetailView,
    WorkspaceInvitationCreateView,
    WorkspaceInvitationDetailView,
    WorkspacePinView
)

from .dashboard_views import WorkspaceDashboardView
from .overview_views import WorkspaceOverviewView
from tasks.views import WorkspaceTaskListView

urlpatterns = [
    # New workspace dashboard API
    path("dashboard/", WorkspaceDashboardView.as_view(), name="workspace-dashboard") ,
    # Workspace collection
    path("", WorkspaceListCreateView.as_view(),name="workspace-list-create"),
    
    # Workspace details
    path("<uuid:workspace_id>/", WorkspaceDetailView.as_view(), name="workspace-detail"),
    
    # Workspace command overview API
    path("<uuid:workspace_id>/overview/", WorkspaceOverviewView.as_view(), name="workspace-overview"),
    
    path("<uuid:workspace_id>/pin/", WorkspacePinView.as_view(), name="workspace-pin"),
    
    # Workspace members
    path("<uuid:workspace_id>/members/", WorkspaceMembersView.as_view(), name="workspace-members"),
    path("<uuid:workspace_id>/members/<uuid:membership_id>/", WorkspaceMemberDetailView.as_view(), name="workspace-member-detail"),
    
    # Invitations
    path("<uuid:workspace_id>/invitations/", WorkspaceInvitationCreateView.as_view(), name="workspace-invitation-create"),
    path("<uuid:workspace_id>/invitations/<uuid:invitation_id>/", WorkspaceInvitationDetailView.as_view(), name="workspace-invitation-detail"),
    
    # Workspace tasks
    path("<uuid:workspace_id>/tasks/", WorkspaceTaskListView.as_view(), name="workspace-tasks"),

    # Workspace projects
    path("<uuid:workspace_id>/projects/", include("projects.urls")),
]
