from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from chats.models import Conversation, Message
from chats.services import get_internal_auth_token
from friends.models import Friendship
from notifications.models import Notification, NotificationPreference
from workspaces.models import Workspace, WorkspaceMembership

User = get_user_model()


class ChatsAPITests(APITestCase):
    def setUp(self):
        self.alice = User.objects.create_user(
            email="alice@workpilot.dev",
            password="StrongPassword123!",
            first_name="Alice",
            last_name="Morgan",
            job_title="Staff Engineer",
        )
        self.bob = User.objects.create_user(
            email="bob@workpilot.dev",
            password="StrongPassword123!",
            first_name="Bob",
            last_name="Rivera",
            job_title="Backend Dev",
        )
        self.carol = User.objects.create_user(
            email="carol@workpilot.dev",
            password="StrongPassword123!",
            first_name="Carol",
            last_name="Vance",
            job_title="Designer",
        )
        self.outsider = User.objects.create_user(
            email="outsider@workpilot.dev",
            password="StrongPassword123!",
            first_name="Dan",
            last_name="Zero",
        )

        Friendship.ensure_friendship(self.alice, self.bob)

        self.workspace = Workspace.objects.create(
            name="Alpha Team",
            slug="alpha-team--1122",
            created_by=self.alice,
        )
        WorkspaceMembership.objects.create(
            workspace=self.workspace,
            user=self.alice,
            role=WorkspaceMembership.Role.MANAGER,
        )
        WorkspaceMembership.objects.create(
            workspace=self.workspace,
            user=self.carol,
            role=WorkspaceMembership.Role.MEMBER,
        )

        self.conversations_url = reverse("chat-conversation-list-create")
        self.unread_url = reverse("chat-unread-count")

    def test_conversation_creation_permissions_and_canonical_uniqueness(self):
        self.client.force_authenticate(user=self.alice)

        # Cannot open DM with unrelated outsider
        denied = self.client.post(
            self.conversations_url,
            data={"recipient_id": str(self.outsider.id)},
            format="json",
        )
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)

        # Friend DM creates conversation once regardless of initiator
        create_resp = self.client.post(
            self.conversations_url,
            data={"recipient_id": str(self.bob.id)},
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        conv_id = create_resp.json()["id"]
        self.assertTrue(create_resp.json()["participant"]["is_friend"])

        self.client.force_authenticate(user=self.bob)
        reopen_resp = self.client.post(
            self.conversations_url,
            data={"recipient_id": str(self.alice.id)},
            format="json",
        )
        self.assertEqual(reopen_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(reopen_resp.json()["id"], conv_id)
        self.assertEqual(Conversation.objects.count(), 1)

        # Shared workspace teammate (non-friend) can also open DM
        self.client.force_authenticate(user=self.carol)
        teammate_resp = self.client.post(
            self.conversations_url,
            data={"recipient_id": str(self.alice.id)},
            format="json",
        )
        self.assertEqual(teammate_resp.status_code, status.HTTP_201_CREATED)
        self.assertFalse(teammate_resp.json()["participant"]["is_friend"])
        self.assertEqual(
            teammate_resp.json()["participant"]["shared_workspaces"][0]["name"],
            "Alpha Team",
        )

    def test_messages_pagination_read_receipts_and_offline_notifications(self):
        conv, _ = Conversation.get_or_create_dm(self.alice, self.bob)
        messages_url = reverse(
            "chat-message-list-create", kwargs={"conversation_id": conv.id}
        )
        read_url = reverse(
            "chat-conversation-read", kwargs={"conversation_id": conv.id}
        )

        # Outsider cannot read messages or post to conversation
        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(
            self.client.get(messages_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Unverified notify_offline flag from regular user request does not notify
        self.client.force_authenticate(user=self.alice)
        self.client.post(
            messages_url,
            data={"content": "Message 1", "notify_offline": True},
            format="json",
        )
        self.assertEqual(Notification.objects.count(), 0)

        # Trusted internal Node auth triggers single notification & folds rapid follow-ups
        internal_headers = {"HTTP_X_WORKPILOT_INTERNAL_AUTH": get_internal_auth_token()}
        resp2 = self.client.post(
            messages_url,
            data={"content": "Message 2", "notify_offline": True},
            format="json",
            **internal_headers,
        )
        self.assertEqual(resp2.status_code, status.HTTP_201_CREATED)
        resp3 = self.client.post(
            messages_url,
            data={"content": "Message 3", "notify_offline": True},
            format="json",
            **internal_headers,
        )
        self.assertEqual(resp3.status_code, status.HTTP_201_CREATED)

        bob_chat_notifs = Notification.objects.filter(
            recipient=self.bob,
            category=Notification.Category.SOCIAL,
            notification_type=Notification.NotificationType.CHAT_MESSAGE_RECEIVED,
        )
        self.assertEqual(bob_chat_notifs.count(), 1)
        self.assertEqual(bob_chat_notifs.first().data["unread_streak"], 2)
        self.assertIn("2 new messages", bob_chat_notifs.first().title)

        # Cursor pagination (limit=2 returns Message 2 & Message 3, then Message 1 before anchor)
        self.client.force_authenticate(user=self.bob)
        unread_resp = self.client.get(self.unread_url)
        self.assertEqual(unread_resp.json()["unread_count"], 3)

        page1 = self.client.get(messages_url, {"limit": 2}).json()
        self.assertEqual([m["content"] for m in page1["results"]], ["Message 2", "Message 3"])
        self.assertTrue(page1["has_more"])
        self.assertIsNotNone(page1["next_before"])

        page2 = self.client.get(
            messages_url, {"limit": 2, "before": page1["next_before"]}
        ).json()
        self.assertEqual([m["content"] for m in page2["results"]], ["Message 1"])
        self.assertFalse(page2["has_more"])

        # Mark read updates messages & chat notifications cleanly
        read_resp = self.client.post(read_url, data={}, format="json")
        self.assertEqual(read_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(read_resp.json()["marked_count"], 3)
        self.assertEqual(self.client.get(self.unread_url).json()["unread_count"], 0)
        self.assertFalse(
            Notification.objects.filter(recipient=self.bob, is_read=False).exists()
        )

        # Disabled social_notifications prevents offline chat notifications
        NotificationPreference.objects.create(
            user=self.bob, social_notifications=False
        )
        self.client.force_authenticate(user=self.alice)
        self.client.post(
            messages_url,
            data={"content": "Quiet ping", "notify_offline": True},
            format="json",
            **internal_headers,
        )
        self.assertEqual(
            Notification.objects.filter(recipient=self.bob, is_read=False).count(),
            0,
        )
        self.assertEqual(Message.objects.filter(conversation=conv).count(), 4)

