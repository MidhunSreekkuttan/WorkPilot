from django.contrib import admin
from django.urls import path, include

from workspaces.views import (
    AcceptWorkspaceInvitationByIdView,
    AcceptWorkspaceInvitationView,
    DeclineWorkspaceInvitationByIdView,
    MyWorkspaceInvitationsView,
    PreviewWorkspaceInvitationView,
)

urlpatterns = [
    path('admin/', admin.site.urls),
    
    # Authentication
    path("api/auth/", include("accounts.urls")),
    
    # Workspaces
    path("api/workspaces/", include("workspaces.urls")),

    # Notifications
    path("api/notifications/", include("notifications.urls")),

    # Friends & Connections
    path("api/friends/", include("friends.urls")),

    # Real-time Chats & Direct Messaging
    path("api/chats/", include("chats.urls")),
    
    # Invitation preview & acceptance
    path("api/workspace-invitations/mine/", MyWorkspaceInvitationsView.as_view(), name="workspace-invitation-mine"),
    path("api/workspace-invitations/preview/", PreviewWorkspaceInvitationView.as_view(), name="workspace-invitation-preview"),
    path("api/workspace-invitations/accept/", AcceptWorkspaceInvitationView.as_view(), name="workspace-invitation-accept"),
    path("api/workspace-invitations/<uuid:invitation_id>/accept/", AcceptWorkspaceInvitationByIdView.as_view(), name="workspace-invitation-accept-by-id"),
    path("api/workspace-invitations/<uuid:invitation_id>/decline/", DeclineWorkspaceInvitationByIdView.as_view(), name="workspace-invitation-decline-by-id"),
]
