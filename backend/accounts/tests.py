from smtplib import SMTPException
from unittest.mock import MagicMock, patch

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from workspaces.models import Workspace, WorkspaceMembership

User = get_user_model()


class AccountWelcomeEmailTests(APITestCase):
    def setUp(self):
        self.signup_url = reverse("signup")
        self.google_url = reverse("google-login")

    def test_signup_sends_welcome_email(self):
        response = self.client.post(
            self.signup_url,
            data={
                "full_name": "Maya Lin",
                "email": "maya@workpilot.dev",
                "password": "StrongPassword123!",
                "job_title": "Product Designer",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(response.json()["welcome_email_sent"])

        self.assertEqual(len(mail.outbox), 1)
        sent = mail.outbox[0]
        self.assertEqual(sent.to, ["maya@workpilot.dev"])
        self.assertIn("Welcome to WorkPilot", sent.subject)
        self.assertIn("Maya Lin", sent.body)
        self.assertEqual(len(sent.alternatives), 1)
        html_body, mime_type = sent.alternatives[0]
        self.assertEqual(mime_type, "text/html")
        self.assertIn("Maya Lin", html_body)

    @override_settings(GOOGLE_OAUTH_CLIENT_ID="")
    @patch("accounts.serializers.http_requests.get")
    def test_google_login_sends_welcome_email_only_on_first_signup(self, mock_get):
        token_info_resp = MagicMock(status_code=200)
        token_info_resp.json.return_value = {"aud": ""}
        userinfo_resp = MagicMock(status_code=200)
        userinfo_resp.json.return_value = {
            "email": "google.user@workpilot.dev",
            "email_verified": True,
            "given_name": "Jordan",
            "family_name": "Ray",
            "picture": "https://example.com/jordan.png",
        }
        mock_get.side_effect = [
            token_info_resp,
            userinfo_resp,
            token_info_resp,
            userinfo_resp,
        ]

        # First-time Google signup sends welcome email
        first_resp = self.client.post(
            self.google_url,
            data={"access_token": "fake-google-access-token"},
            format="json",
        )
        self.assertEqual(first_resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(first_resp.json()["is_new_user"])
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ["google.user@workpilot.dev"])

        # Subsequent Google login does not re-send welcome email
        second_resp = self.client.post(
            self.google_url,
            data={"access_token": "fake-google-access-token"},
            format="json",
        )
        self.assertEqual(second_resp.status_code, status.HTTP_200_OK)
        self.assertFalse(second_resp.json()["is_new_user"])
        self.assertEqual(len(mail.outbox), 1)

    @override_settings(GOOGLE_OAUTH_CLIENT_ID="")
    @patch("accounts.serializers.http_requests.get")
    def test_google_login_userinfo_fallbacks_and_error_status(self, mock_get):
        token_info_only_aud = MagicMock(status_code=200)
        token_info_only_aud.json.return_value = {"aud": ""}

        oidc_rate_limited = MagicMock(status_code=429, text="rate limited")
        v3_ok = MagicMock(status_code=200)
        v3_ok.json.return_value = {
            "email": "fallback.v3@workpilot.dev",
            "email_verified": True,
            "given_name": "Fallback",
            "family_name": "User",
        }
        mock_get.side_effect = [token_info_only_aud, oidc_rate_limited, v3_ok]

        v3_resp = self.client.post(
            self.google_url,
            data={"access_token": "fake-google-access-token"},
            format="json",
        )
        self.assertEqual(v3_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(v3_resp.json()["user"]["email"], "fallback.v3@workpilot.dev")

        # Falls back to verified email claim on tokeninfo if both userinfo endpoints fail
        token_info_with_email = MagicMock(status_code=200)
        token_info_with_email.json.return_value = {
            "aud": "",
            "email": "tokeninfo.user@workpilot.dev",
            "email_verified": "true",
        }
        userinfo_denied = MagicMock(status_code=403, text="forbidden")
        mock_get.side_effect = [token_info_with_email, userinfo_denied, userinfo_denied]

        tokeninfo_resp = self.client.post(
            self.google_url,
            data={"access_token": "fake-google-access-token"},
            format="json",
        )
        self.assertEqual(tokeninfo_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(tokeninfo_resp.json()["user"]["email"], "tokeninfo.user@workpilot.dev")

        # Includes HTTP status when both userinfo endpoints fail without verified tokeninfo email
        mock_get.side_effect = [token_info_only_aud, userinfo_denied, userinfo_denied]
        failed_resp = self.client.post(
            self.google_url,
            data={"access_token": "fake-google-access-token"},
            format="json",
        )
        self.assertEqual(failed_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("HTTP 403", failed_resp.json()["access_token"][0])

    @patch("backend.emails.EmailMultiAlternatives.send", side_effect=SMTPException("SMTP down"))
    def test_signup_succeeds_even_if_welcome_email_fails(self, _mock_send):
        with self.assertLogs("backend.emails", level="ERROR"):
            response = self.client.post(
                self.signup_url,
                data={
                    "full_name": "Sam Lee",
                    "email": "sam@workpilot.dev",
                    "password": "StrongPassword123!",
                },
                format="json",
            )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertFalse(response.json()["welcome_email_sent"])
        self.assertTrue(User.objects.filter(email="sam@workpilot.dev").exists())

    @override_settings(
        IS_PRODUCTION=True,
        EMAILJS_SERVICE_ID="service_wp",
        EMAILJS_PUBLIC_KEY="pub_key",
        EMAILJS_PRIVATE_KEY="priv_key",
        WELCOME_MAIL_TEMP_ID="tpl_welcome",
        FRIEND_REQ_TEMP_ID="tpl_friend",
        FRONTEND_URL="https://work-pilot-topaz.vercel.app",
    )
    @patch("backend.emails.http_requests.post")
    def test_production_routes_welcome_and_friend_emails_to_emailjs_only(self, mock_post):
        mock_post.return_value = MagicMock(status_code=200, text="OK")
        with patch("backend.emails.EmailMultiAlternatives.send") as mock_smtp:
            resp = self.client.post(
                self.signup_url,
                data={
                    "full_name": "Elena Vance",
                    "email": "elena@workpilot.dev",
                    "password": "StrongPassword123!",
                },
                format="json",
            )
            self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
            self.assertTrue(resp.json()["welcome_email_sent"])
            mock_smtp.assert_not_called()

        mock_post.assert_called_once()
        args, kwargs = mock_post.call_args
        self.assertEqual(args[0], "https://api.emailjs.com/api/v1.0/email/send")
        self.assertEqual(kwargs["json"]["service_id"], "service_wp")
        self.assertEqual(kwargs["json"]["template_id"], "tpl_welcome")
        self.assertEqual(kwargs["json"]["user_id"], "pub_key")
        self.assertEqual(kwargs["json"]["accessToken"], "priv_key")
        self.assertEqual(kwargs["json"]["template_params"]["to_email"], "elena@workpilot.dev")
        self.assertEqual(kwargs["json"]["template_params"]["to_name"], "Elena Vance")
        self.assertEqual(
            kwargs["json"]["template_params"]["app_url"],
            "https://work-pilot-topaz.vercel.app/work-space",
        )

    @override_settings(
        IS_PRODUCTION=True,
        EMAILJS_SERVICE_ID="service_wp",
        EMAILJS_PUBLIC_KEY="pub_key",
        EMAILJS_PRIVATE_KEY="priv_key",
        WELCOME_MAIL_TEMP_ID="tpl_welcome",
    )
    @patch("backend.emails.http_requests.post")
    def test_signup_succeeds_even_if_emailjs_fails_in_production(self, mock_post):
        mock_post.return_value = MagicMock(status_code=500, text="EmailJS error")
        with self.assertLogs("backend.emails", level="ERROR"):
            resp = self.client.post(
                self.signup_url,
                data={
                    "full_name": "Noah Patel",
                    "email": "noah@workpilot.dev",
                    "password": "StrongPassword123!",
                },
                format="json",
            )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertFalse(resp.json()["welcome_email_sent"])
        self.assertTrue(User.objects.filter(email="noah@workpilot.dev").exists())


class AccountSettingsAPITests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="alex@workpilot.dev",
            password="StrongPassword123!",
            first_name="Alex",
            last_name="Chen",
            job_title="Frontend Engineer",
        )
        self.other_user = User.objects.create_user(
            email="maya@workpilot.dev",
            password="StrongPassword123!",
            first_name="Maya",
            last_name="Lin",
        )
        self.profile_url = reverse("user-profile")
        self.avatar_upload_url = reverse("user-avatar-upload")
        self.password_change_url = reverse("change-password")
        self.deactivate_url = reverse("deactivate-account")

    def test_profile_get_patch_and_validation(self):
        self.client.force_authenticate(user=self.user)
        get_resp = self.client.get(self.profile_url)
        self.assertEqual(get_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(get_resp.json()["email"], "alex@workpilot.dev")
        self.assertEqual(get_resp.json()["job_title"], "Frontend Engineer")
        self.assertTrue(get_resp.json()["has_usable_password"])

        # Duplicate email validation
        dup_resp = self.client.patch(
            self.profile_url,
            data={"email": "MAYA@workpilot.dev"},
            format="json",
        )
        self.assertEqual(dup_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("email", dup_resp.json())

        # Valid update
        patch_resp = self.client.patch(
            self.profile_url,
            data={
                "first_name": "Alexander",
                "last_name": "Chen-Lin",
                "job_title": "Staff Engineer",
                "email": "alex.chen@workpilot.dev",
            },
            format="json",
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        payload = patch_resp.json()
        self.assertEqual(payload["full_name"], "Alexander Chen-Lin")
        self.assertEqual(payload["email"], "alex.chen@workpilot.dev")
        self.assertEqual(payload["job_title"], "Staff Engineer")

    def test_avatar_upload_download_and_remove_stored_in_db(self):
        self.client.force_authenticate(user=self.user)

        bad_file = SimpleUploadedFile(
            "notes.txt", b"not-an-image", content_type="text/plain"
        )
        bad_resp = self.client.post(
            self.avatar_upload_url, data={"avatar": bad_file}, format="multipart"
        )
        self.assertEqual(bad_resp.status_code, status.HTTP_400_BAD_REQUEST)

        png_file = SimpleUploadedFile(
            "avatar.png", b"\x89PNG\r\n\x1a\nfake", content_type="image/png"
        )
        upload_resp = self.client.post(
            self.avatar_upload_url, data={"avatar": png_file}, format="multipart"
        )
        self.assertEqual(upload_resp.status_code, status.HTTP_200_OK)
        avatar_url = upload_resp.json()["avatar_url"]
        self.assertTrue(avatar_url.startswith(f"/api/auth/avatar/{self.user.id}/"))

        self.user.refresh_from_db()
        self.assertEqual(bytes(self.user.avatar_data), b"\x89PNG\r\n\x1a\nfake")

        download_resp = self.client.get(
            reverse("user-avatar", kwargs={"user_id": self.user.id})
        )
        self.assertEqual(download_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            b"".join(download_resp.streaming_content), b"\x89PNG\r\n\x1a\nfake"
        )
        download_resp.close()

        del_resp = self.client.delete(self.avatar_upload_url)
        self.assertEqual(del_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(del_resp.json()["avatar_url"], "")
        self.user.refresh_from_db()
        self.assertIsNone(self.user.avatar_data)

    def test_change_password_and_oauth_password_setup(self):
        self.client.force_authenticate(user=self.user)

        wrong_resp = self.client.post(
            self.password_change_url,
            data={
                "current_password": "WrongPassword1!",
                "new_password": "NewStrongPassword123!",
                "confirm_password": "NewStrongPassword123!",
            },
            format="json",
        )
        self.assertEqual(wrong_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("current_password", wrong_resp.json())

        mismatch_resp = self.client.post(
            self.password_change_url,
            data={
                "current_password": "StrongPassword123!",
                "new_password": "NewStrongPassword123!",
                "confirm_password": "DifferentPassword123!",
            },
            format="json",
        )
        self.assertEqual(mismatch_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("confirm_password", mismatch_resp.json())

        ok_resp = self.client.post(
            self.password_change_url,
            data={
                "current_password": "StrongPassword123!",
                "new_password": "NewStrongPassword123!",
                "confirm_password": "NewStrongPassword123!",
            },
            format="json",
        )
        self.assertEqual(ok_resp.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("NewStrongPassword123!"))

        # Google OAuth user with unusable password can set an initial password cleanly
        oauth_user = User.objects.create_user(
            email="oauth@workpilot.dev",
            first_name="OAuth",
            last_name="User",
        )
        oauth_user.set_unusable_password()
        oauth_user.save(update_fields=["password"])
        self.client.force_authenticate(user=oauth_user)

        setup_resp = self.client.post(
            self.password_change_url,
            data={
                "new_password": "CreatedPassword123!",
                "confirm_password": "CreatedPassword123!",
            },
            format="json",
        )
        self.assertEqual(setup_resp.status_code, status.HTTP_200_OK)
        oauth_user.refresh_from_db()
        self.assertTrue(oauth_user.has_usable_password())

    def test_deactivate_account_governance_and_success(self):
        workspace = Workspace.objects.create(
            name="Shared Team",
            slug="shared-team--112233",
            created_by=self.user,
        )
        WorkspaceMembership.objects.create(
            workspace=workspace,
            user=self.user,
            role=WorkspaceMembership.Role.MANAGER,
        )
        other_membership = WorkspaceMembership.objects.create(
            workspace=workspace,
            user=self.other_user,
            role=WorkspaceMembership.Role.MEMBER,
        )

        self.client.force_authenticate(user=self.user)
        # Blocked while sole active manager of shared workspace
        blocked_resp = self.client.post(
            self.deactivate_url,
            data={
                "confirmation": "DEACTIVATE",
                "password": "StrongPassword123!",
            },
            format="json",
        )
        self.assertEqual(blocked_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("Shared Team", blocked_resp.json()["detail"])

        # Promote co-manager -> now deactivation succeeds cleanly
        other_membership.role = WorkspaceMembership.Role.MANAGER
        other_membership.save(update_fields=["role"])

        ok_resp = self.client.post(
            self.deactivate_url,
            data={
                "confirmation": "DEACTIVATE",
                "password": "StrongPassword123!",
            },
            format="json",
        )
        self.assertEqual(ok_resp.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertFalse(self.user.is_active)

    def test_socket_token_requires_auth_and_issues_signed_jwt(self):
        socket_url = reverse("socket-token")
        anon_resp = self.client.get(socket_url)
        self.assertIn(
            anon_resp.status_code,
            (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
        )

        self.client.force_authenticate(user=self.other_user)
        auth_resp = self.client.get(socket_url)
        self.assertEqual(auth_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(auth_resp.json().get("token"))

