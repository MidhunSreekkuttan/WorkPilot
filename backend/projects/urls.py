from django.urls import path, include

from .views import (
    ProjectListCreateView,
    ProjectDetailView,
    ProjectMembersView,
    ProjectMemberDetailView,
)
from .discussion_views import (
    ProjectDiscussionView,
    ProjectDiscussionMessagesView,
    ProjectDiscussionReadView,
    ProjectFilesView,
    ProjectFileDetailView,
)

urlpatterns = [
    # /api/workspaces/<workspace_id>/projects/
    path("", ProjectListCreateView.as_view(), name="project-list-create"),
    
    # /api/workspaces/<workspace_id>/projects/<project_id>/
    path("<uuid:project_id>/", ProjectDetailView.as_view(), name="project-detail"),
    
    # /api/workspaces/<workspace_id>/projects/<project_id>/members/
    path("<uuid:project_id>/members/", ProjectMembersView.as_view(), name="project-members"),
    
    # /api/workspaces/<workspace_id>/projects/<project_id>/members/<membership_id>/
    path("<uuid:project_id>/members/<uuid:membership_id>/", ProjectMemberDetailView.as_view(), name="project-member-detail"),

    # Project discussion & scoped files
    path("<uuid:project_id>/discussion/", ProjectDiscussionView.as_view(), name="project-discussion"),
    path("<uuid:project_id>/discussion/messages/", ProjectDiscussionMessagesView.as_view(), name="project-discussion-messages"),
    path("<uuid:project_id>/discussion/read/", ProjectDiscussionReadView.as_view(), name="project-discussion-read"),
    path("<uuid:project_id>/files/", ProjectFilesView.as_view(), name="project-files"),
    path("<uuid:project_id>/files/<int:file_id>/", ProjectFileDetailView.as_view(), name="project-file-detail"),
    
    # Project tasks
    path("<uuid:project_id>/tasks/", include("tasks.urls"))
]
