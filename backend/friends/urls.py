from django.urls import path

from .views import (
    FriendDiscoverView,
    FriendListView,
    FriendRemoveView,
    FriendRequestAcceptView,
    FriendRequestCancelView,
    FriendRequestDeclineView,
    FriendRequestListCreateView,
)

urlpatterns = [
    path("", FriendListView.as_view(), name="friends-list"),
    path("requests/", FriendRequestListCreateView.as_view(), name="friend-requests"),
    path("discover/", FriendDiscoverView.as_view(), name="friends-discover"),
    path(
        "requests/<uuid:request_id>/accept/",
        FriendRequestAcceptView.as_view(),
        name="friend-request-accept",
    ),
    path(
        "requests/<uuid:request_id>/decline/",
        FriendRequestDeclineView.as_view(),
        name="friend-request-decline",
    ),
    path(
        "requests/<uuid:request_id>/",
        FriendRequestCancelView.as_view(),
        name="friend-request-cancel",
    ),
    path("<uuid:user_id>/", FriendRemoveView.as_view(), name="friend-remove"),
]