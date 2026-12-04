from django.urls import path

from .views import (
    AuthUser,
    ChangePasswordView,
    CookieTokenRefreshView,
    DeactivateAccountView,
    GoogleLoginView,
    LoginView,
    Logout,
    SignupView,
    SocketTokenView,
    UserAvatarDownloadView,
    UserAvatarUploadView,
    UserProfileView,
)

urlpatterns = [
    # Create account
    path("signup/", SignupView.as_view(), name="signup"),

    # Login
    path("token/", LoginView.as_view(), name="login"),

    # Google OAuth Login / Signup
    path("google/", GoogleLoginView.as_view(), name="google-login"),

    # Refresh access token
    path("token/refresh/", CookieTokenRefreshView.as_view(), name="token-refresh"),

    # Auth user & profile management
    path("authUser/", AuthUser.as_view(), name="auth-user"),
    path("socket-token/", SocketTokenView.as_view(), name="socket-token"),
    path("profile/", UserProfileView.as_view(), name="user-profile"),
    path("profile/avatar/", UserAvatarUploadView.as_view(), name="user-avatar-upload"),
    path("avatar/<uuid:user_id>/", UserAvatarDownloadView.as_view(), name="user-avatar"),
    path("password/change/", ChangePasswordView.as_view(), name="change-password"),
    path("account/deactivate/", DeactivateAccountView.as_view(), name="deactivate-account"),

    path("logout/", Logout, name="logout"),
]