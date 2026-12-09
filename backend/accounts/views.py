from io import BytesIO

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone

from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated

from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from backend.emails import send_welcome_email
from projects.models import ProjectMembership
from tasks.models import Task
from workspaces.models import WorkspaceMembership

from .serializers import (
    SignupSerializer,
    UserSerializer,
    LoginSerializer,
    GoogleAuthSerializer,
    AuthUserSerializer,
    ProfileUpdateSerializer,
    AvatarUploadSerializer,
    ChangePasswordSerializer,
    DeactivateAccountSerializer,
)

User = get_user_model()

# cookie helpers
def _use_cross_site_secure_cookies():
    return (not settings.DEBUG) or (not getattr(settings, "IS_DEV", True))


def set_auth_cookies(response, access_token, refresh_token):
    access_lifetime = settings.SIMPLE_JWT["ACCESS_TOKEN_LIFETIME"]
    refresh_lifetime = settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"]
    is_prod = _use_cross_site_secure_cookies()
    cookie_kwargs = {
        "httponly": True,
        "secure": is_prod,
        "samesite": "None" if is_prod else "Lax",
        "path": "/",
    }

    response.set_cookie(
        key="access_token",
        value=str(access_token),
        max_age=int(access_lifetime.total_seconds()),
        **cookie_kwargs,
    )
    response.set_cookie(
        key="refresh_token",
        value=str(refresh_token),
        max_age=int(refresh_lifetime.total_seconds()),
        **cookie_kwargs,
    )

    return response


def clear_auth_cookies(response):
    samesite = "None" if _use_cross_site_secure_cookies() else "Lax"
    response.delete_cookie("access_token", path="/", samesite=samesite)
    response.delete_cookie("refresh_token", path="/", samesite=samesite)
    return response

class CookieTokenRefreshView(TokenRefreshView):
    def post(self, request):
        refresh_token = request.COOKIES.get("refresh_token") or request.data.get("refresh")
        if not refresh_token:
            return Response(
                {"detail": "Refresh token cookie not found."},
                status=status.HTTP_401_UNAUTHORIZED
            )
            
        serializer = self.get_serializer(data={"refresh": refresh_token})
        try:
            serializer.is_valid(raise_exception=True)
        except TokenError as exc:
            raise InvalidToken(exc.args[0]) from exc
        
        access_token = serializer.validated_data["access"]

        new_refresh_token = serializer.validated_data.get(
            "refresh",
            refresh_token
        )
        
        response = Response(
            {
                "message": "Token refreshed successfully.",
                "access": str(access_token),
                "refresh": str(new_refresh_token),
            },
            status=status.HTTP_200_OK
        )
        
        return set_auth_cookies(
            response,
            access_token,
            new_refresh_token
        )

    
class SignupView(APIView):
    permission_classes = [AllowAny]
    
    def post(self, request):
        
        serializer = SignupSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        
        # Create user.
        user = serializer.save()
        welcome_email_sent = send_welcome_email(user)
        
        return Response(
            {
                "message": "Account created successfully.",
                "user": UserSerializer(user).data,
                "welcome_email_sent": welcome_email_sent,
            },
            status=status.HTTP_201_CREATED
        )
        
class LoginView(TokenObtainPairView):
    
    serializer_class = LoginSerializer
    permission_classes = [AllowAny]
    
    def post(self, request, *args, **kwargs):
        response = super().post(request, *args, **kwargs)
        if response.status_code == 200:
            access = str(response.data.get('access') or "")
            refresh = str(response.data.get('refresh') or "")
            response = set_auth_cookies(response, access, refresh)

            response.data["access"] = access
            response.data["refresh"] = refresh
            response.data["message"] = "Login Successfull"
            
        return response
    
class GoogleLoginView(APIView):
    permission_classes=[AllowAny]
    
    def post(self, request):
        serializer = GoogleAuthSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        
        user = serializer.validated_data["user"]
        created = serializer.validated_data["created"]
        if created:
            send_welcome_email(user)
        
        refresh = RefreshToken.for_user(user)
        access_str = str(refresh.access_token)
        refresh_str = str(refresh)
        
        response = Response(
            {
               "message": "Google authentication successful.",
               "user": UserSerializer(user).data,
               "is_new_user": created,
               "access": access_str,
               "refresh": refresh_str,
            },
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK
        )
        
        return set_auth_cookies(response, access_str, refresh_str)
        
class AuthUser(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        serializer = AuthUserSerializer(request.user)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def patch(self, request):
        serializer = ProfileUpdateSerializer(
            request.user,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(AuthUserSerializer(user).data, status=status.HTTP_200_OK)


class UserProfileView(APIView):
    """Retrieve or update the authenticated user's profile fields."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(AuthUserSerializer(request.user).data, status=status.HTTP_200_OK)

    def patch(self, request):
        serializer = ProfileUpdateSerializer(
            request.user,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(AuthUserSerializer(user).data, status=status.HTTP_200_OK)


class UserAvatarUploadView(APIView):
    """Upload or remove the user's profile avatar stored in PostgreSQL."""

    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        uploaded_file = request.data.get("avatar") or request.data.get("file")
        serializer = AvatarUploadSerializer(data={"avatar": uploaded_file})
        serializer.is_valid(raise_exception=True)

        avatar_file = serializer.validated_data["avatar"]
        file_bytes = avatar_file.read()
        content_type = (avatar_file.content_type or "image/png").lower()
        version = int(timezone.now().timestamp())

        user = request.user
        user.avatar_data = file_bytes
        user.avatar_content_type = content_type
        user.avatar_url = f"/api/auth/avatar/{user.id}/?v={version}"
        user.save(update_fields=["avatar_data", "avatar_content_type", "avatar_url"])

        return Response(AuthUserSerializer(user).data, status=status.HTTP_200_OK)

    def delete(self, request):
        user = request.user
        user.avatar_data = None
        user.avatar_content_type = ""
        user.avatar_url = ""
        user.save(update_fields=["avatar_data", "avatar_content_type", "avatar_url"])

        return Response(AuthUserSerializer(user).data, status=status.HTTP_200_OK)


class UserAvatarDownloadView(APIView):
    """Serve stored PostgreSQL binary avatar images for authenticated users."""

    permission_classes = [IsAuthenticated]

    def get(self, request, user_id):
        user = get_object_or_404(User, id=user_id)
        if not user.avatar_data:
            raise ValidationError({"avatar": "Avatar image is unavailable."})

        response = FileResponse(
            BytesIO(bytes(user.avatar_data)),
            content_type=user.avatar_content_type or "image/png",
        )
        response["Cache-Control"] = "private, max-age=3600"
        return response


class ChangePasswordView(APIView):
    """Change or set the authenticated user's password and refresh JWT cookies."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ChangePasswordSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)

        user = request.user
        user.set_password(serializer.validated_data["new_password"])
        user.save(update_fields=["password"])

        refresh = RefreshToken.for_user(user)
        access_str = str(refresh.access_token)
        refresh_str = str(refresh)
        response = Response(
            {
                "message": "Password updated successfully.",
                "user": AuthUserSerializer(user).data,
                "access": access_str,
                "refresh": refresh_str,
            },
            status=status.HTTP_200_OK,
        )
        return set_auth_cookies(response, access_str, refresh_str)


class DeactivateAccountView(APIView):
    """Deactivate the current user's account and clear active auth cookies."""

    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request):
        serializer = DeactivateAccountSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)

        user = request.user
        active_memberships = list(
            WorkspaceMembership.objects.filter(
                user=user,
                status=WorkspaceMembership.Status.ACTIVE,
            ).select_related("workspace")
        )

        blocking_workspaces = []
        for membership in active_memberships:
            if membership.role != WorkspaceMembership.Role.MANAGER:
                continue
            has_other_members = (
                WorkspaceMembership.objects.filter(
                    workspace=membership.workspace,
                    status=WorkspaceMembership.Status.ACTIVE,
                )
                .exclude(user=user)
                .exists()
            )
            has_other_manager = (
                WorkspaceMembership.objects.filter(
                    workspace=membership.workspace,
                    status=WorkspaceMembership.Status.ACTIVE,
                    role=WorkspaceMembership.Role.MANAGER,
                )
                .exclude(user=user)
                .exists()
            )
            if has_other_members and not has_other_manager:
                blocking_workspaces.append(membership.workspace.name)

        if blocking_workspaces:
            raise ValidationError(
                {
                    "detail": (
                        "Transfer manager role or delete these shared workspaces before "
                        f"deactivating your account: {', '.join(blocking_workspaces)}."
                    )
                }
            )

        if active_memberships:
            membership_ids = [m.id for m in active_memberships]
            Task.objects.filter(assigned_to_id__in=membership_ids).exclude(
                status=Task.Status.COMPLETED
            ).update(assigned_to=None)
            ProjectMembership.objects.filter(membership_id__in=membership_ids).delete()
            WorkspaceMembership.objects.filter(id__in=membership_ids).update(
                status=WorkspaceMembership.Status.LEFT,
                is_pinned=False,
            )

        user.is_active = False
        user.save(update_fields=["is_active"])

        response = Response(
            {"message": "Your account has been deactivated."},
            status=status.HTTP_200_OK,
        )
        return clear_auth_cookies(response)


class SocketTokenView(APIView):
    """Issue a signed JWT so authenticated browser clients can connect to Socket.io."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        token = str(AccessToken.for_user(request.user))
        return Response({"token": token}, status=status.HTTP_200_OK)


@api_view(["POST"])
@permission_classes([AllowAny])
def Logout(request):
    response = Response(
        {"message": "Logout successful"},
        status=status.HTTP_200_OK,
    )
    return clear_auth_cookies(response)