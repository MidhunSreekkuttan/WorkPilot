import logging

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError

from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

import requests as http_requests
from django.conf import settings
from google.oauth2 import id_token
from google.auth.transport import requests as google_requests

logger = logging.getLogger(__name__)
User = get_user_model()

_GOOGLE_TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo"
_GOOGLE_USERINFO_URLS = (
    "https://openidconnect.googleapis.com/v1/userinfo",
    "https://www.googleapis.com/oauth2/v3/userinfo",
)


def _is_google_email_verified(value):
    return value is True or str(value or "").strip().lower() == "true"


def _verify_google_access_token(access_token):
    try:
        token_info_resp = http_requests.get(
            _GOOGLE_TOKENINFO_URL,
            params={"access_token": access_token},
            timeout=5,
        )
    except http_requests.RequestException as exc:
        logger.warning("Google tokeninfo request failed: %s", exc)
        raise serializers.ValidationError(
            {"access_token": "Unable to verify Google access token."}
        ) from exc

    if token_info_resp.status_code != 200:
        logger.warning(
            "Google tokeninfo returned HTTP %s: %s",
            token_info_resp.status_code,
            token_info_resp.text[:250],
        )
        raise serializers.ValidationError(
            {"access_token": "Invalid or expired Google access token."}
        )

    token_info = token_info_resp.json()
    expected_client_id = (getattr(settings, "GOOGLE_OAUTH_CLIENT_ID", "") or "").strip()
    token_aud = str(
        token_info.get("aud") if token_info.get("aud") else token_info.get("azp") or ""
    ).strip()
    if expected_client_id and token_aud != expected_client_id:
        raise serializers.ValidationError(
            {"access_token": "Token audience does not match this application."}
        )

    return token_info


def _fetch_google_userinfo(access_token, token_info):
    last_status = None
    headers = {"Authorization": f"Bearer {access_token}"}

    for userinfo_url in _GOOGLE_USERINFO_URLS:
        try:
            resp = http_requests.get(userinfo_url, headers=headers, timeout=5)
        except http_requests.RequestException as exc:
            logger.warning("Google userinfo request (%s) failed: %s", userinfo_url, exc)
            continue

        if resp.status_code == 200:
            return resp.json()

        last_status = resp.status_code
        logger.warning(
            "Google userinfo (%s) returned HTTP %s: %s",
            userinfo_url,
            resp.status_code,
            resp.text[:300],
        )

    # tokeninfo already includes email & email_verified when email scope is granted.
    token_email = (token_info.get("email") or "").strip().lower()
    if token_email and _is_google_email_verified(token_info.get("email_verified")):
        logger.info(
            "Using verified email from Google tokeninfo after userinfo failure (last_status=%s).",
            last_status,
        )
        return {
            "email": token_email,
            "email_verified": True,
            "given_name": token_info.get("given_name") or "",
            "family_name": token_info.get("family_name") or "",
            "picture": token_info.get("picture") or "",
        }

    detail = "Failed to fetch user profile from Google."
    if last_status is not None:
        detail = f"Failed to fetch user profile from Google (HTTP {last_status})."
    raise serializers.ValidationError({"access_token": detail})

class UserSerializer(serializers.ModelSerializer):
    
    full_name = serializers.SerializerMethodField()
    
    class Meta:
        model = User
        
        fields = [
            "id",
            "full_name",
            "first_name",
            "last_name",
            "email",
            "job_title",
            "avatar_url",
            "date_joined",
        ]
        
        read_only_fields = fields
        
    def get_full_name(self, obj):
        return obj.get_full_name() or obj.email.split("@")[0]
        
class SignupSerializer(serializers.Serializer):
    
    full_name = serializers.CharField(max_length=301)
    email = serializers.EmailField()
    password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        max_length=128
    )
    
    job_title = serializers.CharField(
        max_length=200,
        required=False,
        allow_blank=True
    )
    
    def validate_email(self, value):
        
        email = value.strip().lower()
        
        if User.objects.filter(email=email).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        
        return email
    
    def validate(self, attrs):
        
        # Split full name into first and last name.
        name_parts = attrs["full_name"].strip().split(maxsplit=1)
        
        if not name_parts:
            raise serializers.ValidationError({"full_name": "Full name is required."})
        
        first_name = name_parts[0]
        last_name = name_parts[1] if len(name_parts) > 1 else ""
        
        if len(first_name) > 150 or len(last_name) > 150:
            raise serializers.ValidationError({"full_name": "Name is too long."})
        
        # Validate password using Django's configured validators.
        candidate_user = User(
            email=attrs["email"],
            first_name=first_name,
            last_name=last_name
        )
        
        try:
            validate_password(attrs["password"], user=candidate_user)
            
        except DjangoValidationError as error:
            raise serializers.ValidationError({
                "password": list(error.messages)
            })
            
        attrs["first_name"] = first_name
        attrs["last_name"] = last_name
        
        attrs.pop("full_name")
        
        return attrs
    
    def create(self, validated_data):
        return User.objects.create_user(**validated_data)
    
class LoginSerializer(TokenObtainPairSerializer):
    
    def validate(self, attrs):
        
        # Normalize email before authentication.
        email_field = self.username_field
        
        attrs[email_field] = attrs[email_field].strip().lower()
        
        # Authenticate and generate JWT tokens.
        data = super().validate(attrs)
        
        # Include user information in login response.
        data["user"] = UserSerializer(self.user).data
        
        return data
    
class GoogleAuthSerializer(serializers.Serializer):
    access_token = serializers.CharField(required=False, write_only=True)
    credential = serializers.CharField(required=False, write_only=True)
    
    def validate(self, attrs):
        access_token = attrs.get("access_token")
        credential = attrs.get("credential")
        
        if not access_token and not credential:
            raise serializers.ValidationError("Either access_token or credential is required.")
        
        google_user = None
        
        # Path 1: Verify ID token (credential) if provided
        if credential:
            try:
                google_user = id_token.verify_oauth2_token(
                    credential,
                    google_requests.Request(),
                    settings.GOOGLE_OAUTH_CLIENT_ID or None
                )
            except ValueError as exc:
                raise serializers.ValidationError({"credential": "Invalid or expired Google ID token."}) from exc
            
        # Path 2: Verify OAuth2 access_token (from useGoogleLogin hook)
        elif access_token:
            token_info = _verify_google_access_token(access_token)
            google_user = _fetch_google_userinfo(access_token, token_info)

        email = (google_user.get("email") or "").strip().lower()
        email_verified = _is_google_email_verified(google_user.get("email_verified"))
        if not email or not email_verified:
            raise serializers.ValidationError("Google account must have a verified email address.")
        
        first_name = (google_user.get("given_name") or "")[:150]
        last_name = (google_user.get("family_name") or "")[:150]
        picture = google_user.get("picture") or ""
        
        user, created = User.objects.get_or_create(
            email=email,
            defaults={
                "first_name":first_name,
                "last_name":last_name,
                "avatar_url":picture,
            }
        )
        
        if created:
            user.set_unusable_password()
            user.save(update_fields=["password"])
        else:
            if not user.is_active:
                raise serializers.ValidationError("This account has been disabled.")
            
            update_fields = []
            
            if picture and not user.avatar_url:
                user.avatar_url = picture
                update_fields.append("avatar_url")
                
            if first_name and not user.first_name:
                user.first_name = first_name
                update_fields.append("first_name")
                
            if last_name and not user.last_name:
                user.last_name = last_name
                update_fields.append("last_name")
                
            if update_fields:
                user.save(update_fields=update_fields)
            
        attrs["user"] = user
        attrs["created"] = created
        
        return attrs
        
class AuthUserSerializer(serializers.ModelSerializer):
    full_name = serializers.SerializerMethodField()
    has_usable_password = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "avatar_url",
            "full_name",
            "first_name",
            "last_name",
            "email",
            "job_title",
            "date_joined",
            "has_usable_password",
        ]
        read_only_fields = fields

    def get_full_name(self, obj):
        return obj.get_full_name() or obj.email.split("@")[0]

    def get_has_usable_password(self, obj):
        return obj.has_usable_password()


class ProfileUpdateSerializer(serializers.ModelSerializer):
    avatar_url = serializers.CharField(
        max_length=500,
        required=False,
        allow_blank=True,
    )

    class Meta:
        model = User
        fields = [
            "first_name",
            "last_name",
            "email",
            "job_title",
            "avatar_url",
        ]

    def validate_first_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("First name is required.")
        return cleaned

    def validate_last_name(self, value):
        return value.strip()

    def validate_job_title(self, value):
        return value.strip()

    def validate_email(self, value):
        email = value.strip().lower()
        if not email:
            raise serializers.ValidationError("Email address is required.")
        qs = User.objects.filter(email__iexact=email)
        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return email

    def validate_avatar_url(self, value):
        cleaned = value.strip()
        if not cleaned:
            return ""
        if not (
            cleaned.startswith("https://")
            or cleaned.startswith("http://")
            or cleaned.startswith("/")
        ):
            raise serializers.ValidationError(
                "Avatar URL must start with https://, http://, or /."
            )
        return cleaned

    def update(self, instance, validated_data):
        if "avatar_url" in validated_data and validated_data["avatar_url"] != instance.avatar_url:
            instance.avatar_data = None
            instance.avatar_content_type = ""
        for field, value in validated_data.items():
            setattr(instance, field, value)
        instance.save()
        return instance


class AvatarUploadSerializer(serializers.Serializer):
    avatar = serializers.FileField()

    MAX_AVATAR_BYTES = 5 * 1024 * 1024
    ALLOWED_CONTENT_TYPES = {
        "image/png",
        "image/jpeg",
        "image/jpg",
        "image/webp",
        "image/gif",
    }

    def validate_avatar(self, value):
        if value.size > self.MAX_AVATAR_BYTES:
            raise serializers.ValidationError("Avatar image cannot exceed 5 MB.")
        content_type = (getattr(value, "content_type", "") or "").lower()
        if content_type not in self.ALLOWED_CONTENT_TYPES:
            raise serializers.ValidationError(
                "Unsupported image format. Please upload a PNG, JPG, WEBP, or GIF file."
            )
        return value


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(
        write_only=True,
        required=False,
        allow_blank=True,
        trim_whitespace=False,
    )
    new_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        max_length=128,
    )
    confirm_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        max_length=128,
    )

    def validate(self, attrs):
        user = self.context["request"].user
        current_password = attrs.get("current_password", "")
        new_password = attrs.get("new_password", "")
        confirm_password = attrs.get("confirm_password", "")

        if user.has_usable_password():
            if not current_password:
                raise serializers.ValidationError(
                    {"current_password": ["Current password is required."]}
                )
            if not user.check_password(current_password):
                raise serializers.ValidationError(
                    {"current_password": ["Current password is incorrect."]}
                )
            if current_password == new_password:
                raise serializers.ValidationError(
                    {
                        "new_password": [
                            "New password must be different from your current password."
                        ]
                    }
                )

        try:
            validate_password(new_password, user=user)
        except DjangoValidationError as error:
            raise serializers.ValidationError({"new_password": list(error.messages)})

        if new_password != confirm_password:
            raise serializers.ValidationError(
                {"confirm_password": ["New passwords do not match."]}
            )

        return attrs


class DeactivateAccountSerializer(serializers.Serializer):
    confirmation = serializers.CharField(trim_whitespace=True)
    password = serializers.CharField(
        write_only=True,
        required=False,
        allow_blank=True,
        trim_whitespace=False,
    )

    def validate_confirmation(self, value):
        if value.strip().upper() != "DEACTIVATE":
            raise serializers.ValidationError('Please type "DEACTIVATE" to confirm.')
        return value

    def validate(self, attrs):
        user = self.context["request"].user
        if user.has_usable_password():
            password = attrs.get("password", "")
            if not password:
                raise serializers.ValidationError(
                    {"password": ["Password is required to deactivate your account."]}
                )
            if not user.check_password(password):
                raise serializers.ValidationError(
                    {"password": ["Incorrect password."]}
                )
        return attrs