from django.urls import path, include

from .views import (
    WorkspaceListCreateView,
    WorkspaceDetailView,
    WorkspaceMembersView,
    WorkspaceInvitationCreateView,
    WorkspacePinView
)

from .dashboard_views import WorkspaceDashboardView
from .overview_views import WorkspaceOverviewView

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
    
    # Create invitation
    path("<uuid:workspace_id>/invitations/", WorkspaceInvitationCreateView.as_view(), name="workspace-invitation-create"),
    
    # Workspace projects
    path("<uuid:workspace_id>/projects/", include("projects.urls")),
]
