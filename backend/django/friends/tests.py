from datetime import timedelta

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from friends.models import FriendRequest, Friendship
from notifications.models import Notification, NotificationPreference
from workspaces.models import Workspace, WorkspaceMembership

User = get_user_model()


class FriendsAndConnectionsAPITests(APITestCase):
    def setUp(self):
        self.now = timezone.now()
        self.alice = User.objects.create_user(
            email="alice@workpilot.dev",
            password="StrongPassword123!",
            first_name="Alice",
            last_name="Morgan",
            job_title="Staff Engineer",
            last_seen_at=self.now,
        )
        self.bob = User.objects.create_user(
            email="bob@workpilot.dev",
            password="StrongPassword123!",
            first_name="Bob",
            last_name="Rivera",
            job_title="Backend Engineer",
            last_seen_at=self.now - timedelta(minutes=2),
        )
        self.carol = User.objects.create_user(
            email="carol@workpilot.dev",
            password="StrongPassword123!",
            first_name="Carol",
            last_name="Vance",
            job_title="Product Designer",
            last_seen_at=self.now - timedelta(hours=3),
        )
        self.dave = User.objects.create_user(
            email="dave@workpilot.dev",
            password="StrongPassword123!",
            first_name="Dave",
            last_name="Park",
            job_title="QA Lead",
        )

        # Shared workspace between Alice, Bob, and Carol (not Dave)
        self.shared_ws = Workspace.objects.create(
            name="Core Squad",
            slug="core-squad--99887766",
            created_by=self.alice,
        )
        WorkspaceMembership.objects.create(
            workspace=self.shared_ws,
            user=self.alice,
            role=WorkspaceMembership.Role.MANAGER,
        )
        WorkspaceMembership.objects.create(
            workspace=self.shared_ws,
            user=self.bob,
            role=WorkspaceMembership.Role.MEMBER,
        )
        WorkspaceMembership.objects.create(
            workspace=self.shared_ws,
            user=self.carol,
            role=WorkspaceMembership.Role.MEMBER,
        )

        self.friends_url = reverse("friends-list")
        self.requests_url = reverse("friend-requests")
        self.discover_url = reverse("friends-discover")

    def test_send_accept_decline_cancel_and_unfriend_lifecycle(self):
        # Unauthenticated blocked
        self.assertIn(
            self.client.get(self.friends_url).status_code,
            (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
        )

        # Alice sends request to Bob via receiver_id
        self.client.force_authenticate(user=self.alice)
        send_resp = self.client.post(
            self.requests_url,
            data={"receiver_id": str(self.bob.id)},
            format="json",
        )
        self.assertEqual(send_resp.status_code, status.HTTP_201_CREATED)
        req_id = send_resp.json()["id"]
        self.assertEqual(send_resp.json()["status"], "pending")

        # Duplicate outgoing pending request handled idempotently (no second row/notification)
        dup_resp = self.client.post(
            self.requests_url,
            data={"receiver_id": str(self.bob.id)},
            format="json",
        )
        self.assertEqual(dup_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(dup_resp.json()["already_pending"])
        self.assertEqual(FriendRequest.objects.count(), 1)

        # Bob received social notification targeting /friends?tab=requests
        bob_notifs = Notification.objects.filter(
            recipient=self.bob,
            category=Notification.Category.SOCIAL,
            notification_type=Notification.NotificationType.FRIEND_REQUEST_RECEIVED,
        )
        self.assertEqual(bob_notifs.count(), 1)
        self.assertEqual(bob_notifs.first().target_url, "/friends?tab=requests")
        self.assertEqual(bob_notifs.first().priority, Notification.Priority.MEDIUM)

        # Lists show outgoing for Alice, incoming for Bob
        alice_reqs = self.client.get(self.requests_url).json()
        self.assertEqual(len(alice_reqs["outgoing"]), 1)
        self.assertEqual(len(alice_reqs["incoming"]), 0)

        self.client.force_authenticate(user=self.bob)
        bob_reqs = self.client.get(self.requests_url).json()
        self.assertEqual(len(bob_reqs["incoming"]), 1)
        self.assertEqual(bob_reqs["incoming"][0]["sender"]["shared_workspaces_count"], 1)

        # Bob accepts -> creates canonical Friendship and notifies Alice
        accept_url = reverse(
            "friend-request-accept", kwargs={"request_id": req_id}
        )
        accept_resp = self.client.post(accept_url)
        self.assertEqual(accept_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(accept_resp.json()["status"], "accepted")
        self.assertTrue(Friendship.are_friends(self.alice, self.bob))
        self.assertEqual(
            Friendship.get_relationship_status(self.alice, self.bob),
            "friends",
        )

        alice_accept_notif = Notification.objects.get(
            recipient=self.alice,
            notification_type=Notification.NotificationType.FRIEND_REQUEST_ACCEPTED,
        )
        self.assertEqual(alice_accept_notif.category, Notification.Category.SOCIAL)
        self.assertEqual(alice_accept_notif.target_url, "/friends")

        # Friend list & search
        self.client.force_authenticate(user=self.alice)
        list_resp = self.client.get(self.friends_url)
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        self.assertEqual([f["id"] for f in list_resp.json()], [str(self.bob.id)])
        self.assertEqual(list_resp.json()[0]["shared_workspaces_count"], 1)
        self.assertEqual(list_resp.json()[0]["username"], "bob")

        search_miss = self.client.get(self.friends_url, {"search": "nomatch"})
        self.assertEqual(search_miss.json(), [])
        search_hit = self.client.get(self.friends_url, {"search": "Rivera"})
        self.assertEqual(len(search_hit.json()), 1)

        # Cannot send request to existing friend
        again_resp = self.client.post(
            self.requests_url,
            data={"email": self.bob.email},
            format="json",
        )
        self.assertEqual(again_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Carol sends request via username handle; Alice declines; Carol cancels nothing left
        self.client.force_authenticate(user=self.carol)
        carol_req = self.client.post(
            self.requests_url,
            data={"username": "alice"},
            format="json",
        )
        self.assertEqual(carol_req.status_code, status.HTTP_201_CREATED)
        carol_req_id = carol_req.json()["id"]

        self.client.force_authenticate(user=self.alice)
        decline_resp = self.client.post(
            reverse("friend-request-decline", kwargs={"request_id": carol_req_id})
        )
        self.assertEqual(decline_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(decline_resp.json()["status"], "declined")
        self.assertFalse(Friendship.are_friends(self.alice, self.carol))

        # Carol can send a new request after decline, then cancel it
        self.client.force_authenticate(user=self.carol)
        retry_req = self.client.post(
            self.requests_url,
            data={"receiver_id": str(self.alice.id)},
            format="json",
        )
        self.assertEqual(retry_req.status_code, status.HTTP_201_CREATED)
        retry_id = retry_req.json()["id"]
        cancel_resp = self.client.delete(
            reverse("friend-request-cancel", kwargs={"request_id": retry_id})
        )
        self.assertEqual(cancel_resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(
            FriendRequest.objects.get(id=retry_id).status,
            FriendRequest.Status.CANCELLED,
        )

        # Alice unfriends Bob
        self.client.force_authenticate(user=self.alice)
        unfriend_resp = self.client.delete(
            reverse("friend-remove", kwargs={"user_id": self.bob.id})
        )
        self.assertEqual(unfriend_resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Friendship.are_friends(self.alice, self.bob))

    def test_permissions_and_edge_cases(self):
        self.client.force_authenticate(user=self.alice)

        # Self-request rejected
        self_resp = self.client.post(
            self.requests_url,
            data={"receiver_id": str(self.alice.id)},
            format="json",
        )
        self.assertEqual(self_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Alice sends to Bob
        req_resp = self.client.post(
            self.requests_url,
            data={"receiver_id": str(self.bob.id)},
            format="json",
        )
        req_id = req_resp.json()["id"]

        # Sender (Alice) cannot accept or decline own outgoing request
        self.assertEqual(
            self.client.post(
                reverse("friend-request-accept", kwargs={"request_id": req_id})
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(
                reverse("friend-request-decline", kwargs={"request_id": req_id})
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Third-party (Carol) cannot accept, decline, or cancel
        self.client.force_authenticate(user=self.carol)
        self.assertEqual(
            self.client.post(
                reverse("friend-request-accept", kwargs={"request_id": req_id})
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.delete(
                reverse("friend-request-cancel", kwargs={"request_id": req_id})
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Receiver (Bob) cannot cancel Alice's request
        self.client.force_authenticate(user=self.bob)
        self.assertEqual(
            self.client.delete(
                reverse("friend-request-cancel", kwargs={"request_id": req_id})
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Cross-request auto-accept: Bob sends a request back to Alice while Alice->Bob is pending!
        auto_resp = self.client.post(
            self.requests_url,
            data={"receiver_id": str(self.alice.id)},
            format="json",
        )
        self.assertEqual(auto_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(auto_resp.json()["auto_accepted"])
        self.assertEqual(auto_resp.json()["status"], "accepted")
        self.assertTrue(Friendship.are_friends(self.alice, self.bob))

        # Subsequent accept on already-accepted request returns 400
        self.assertEqual(
            self.client.post(
                reverse("friend-request-accept", kwargs={"request_id": req_id})
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_discover_prioritizes_shared_workspace_mutuals_and_status(self):
        # Bob & Carol are friends; Alice & Bob are friends -> Carol has 1 shared workspace AND 1 mutual friend with Alice
        Friendship.ensure_friendship(self.alice, self.bob)
        Friendship.ensure_friendship(self.bob, self.carol)

        # Dave sends incoming pending request to Alice
        self.client.force_authenticate(user=self.dave)
        pending_req = self.client.post(
            self.requests_url,
            data={"receiver_id": str(self.alice.id)},
            format="json",
        ).json()

        self.client.force_authenticate(user=self.alice)
        discover_resp = self.client.get(self.discover_url)
        self.assertEqual(discover_resp.status_code, status.HTTP_200_OK)
        items = discover_resp.json()
        ids = [item["id"] for item in items]

        # Excludes self (Alice) and existing friend (Bob)
        self.assertNotIn(str(self.alice.id), ids)
        self.assertNotIn(str(self.bob.id), ids)

        # Carol ranks first due to shared workspace + mutual friend
        self.assertEqual(ids[0], str(self.carol.id))
        self.assertEqual(items[0]["shared_workspaces_count"], 1)
        self.assertEqual(items[0]["mutual_friends_count"], 1)
        self.assertEqual(items[0]["relationship_status"], "none")

        # Dave shows incoming_pending with exact request_id
        dave_item = next(item for item in items if item["id"] == str(self.dave.id))
        self.assertEqual(dave_item["relationship_status"], "incoming_pending")
        self.assertEqual(dave_item["request_id"], pending_req["id"])

        # Search query filters cleanly
        q_resp = self.client.get(self.discover_url, {"q": "dave"})
        self.assertEqual([item["id"] for item in q_resp.json()], [str(self.dave.id)])

    def test_social_notification_preference_suppression(self):
        NotificationPreference.objects.create(
            user=self.bob,
            social_notifications=False,
        )

        self.client.force_authenticate(user=self.alice)
        req_resp = self.client.post(
            self.requests_url,
            data={"receiver_id": str(self.bob.id)},
            format="json",
        )
        self.assertEqual(req_resp.status_code, status.HTTP_201_CREATED)

        self.assertFalse(
            Notification.objects.filter(
                recipient=self.bob,
                category=Notification.Category.SOCIAL,
            ).exists()
        )

