from smtplib import SMTPException
from unittest.mock import MagicMock, patch

from django.contrib.auth import get_user_model
from django.core import mail
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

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
