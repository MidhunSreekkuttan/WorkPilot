from django.urls import path, include

from .views import (
    WorkspaceListCreateView,
    WorkspaceDetailView,
    WorkspaceMembersView,
    WorkspaceMemberDetailView,
    WorkspaceInvitationCreateView,
    WorkspaceInvitationDetailView,
    WorkspacePinView,
    WorkspaceFilesView,
    WorkspaceFileDetailView,
    WorkspaceFileDownloadView,
)

from .dashboard_views import WorkspaceDashboardView, WorkspaceHomeDashboardView
from .overview_views import WorkspaceOverviewView
from tasks.views import WorkspaceTaskListView

urlpatterns = [
    # Workspace dashboard APIs
    path("dashboard/", WorkspaceDashboardView.as_view(), name="workspace-dashboard"),
    path("dashboard/home/", WorkspaceHomeDashboardView.as_view(), name="workspace-dashboard-home"),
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
    
    # Workspace files
    path("<uuid:workspace_id>/files/", WorkspaceFilesView.as_view(), name="workspace-files"),
    path("<uuid:workspace_id>/files/<int:file_id>/", WorkspaceFileDetailView.as_view(), name="workspace-file-detail"),
    path("<uuid:workspace_id>/files/<int:file_id>/download/", WorkspaceFileDownloadView.as_view(), name="workspace-file-download"),

    # Workspace tasks
    path("<uuid:workspace_id>/tasks/", WorkspaceTaskListView.as_view(), name="workspace-tasks"),

    # Workspace projects
    path("<uuid:workspace_id>/projects/", include("projects.urls")),
]
