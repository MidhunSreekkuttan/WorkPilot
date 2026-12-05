from datetime import timedelta
import json
from unittest.mock import MagicMock, patch

from django.contrib.auth import get_user_model
from django.db import transaction
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from friends.models import FriendRequest, Friendship
from notifications.models import Notification, NotificationPreference
from workspaces.models import Workspace, WorkspaceInvitation, WorkspaceMembership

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
        )
        self.bob = User.objects.create_user(
            email="bob@workpilot.dev",
            password="StrongPassword123!",
            first_name="Bob",
            last_name="Rivera",
            job_title="Backend Engineer",
        )
        self.carol = User.objects.create_user(
            email="carol@workpilot.dev",
            password="StrongPassword123!",
            first_name="Carol",
            last_name="Vance",
            job_title="Product Designer",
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

    @staticmethod
    def _collect_emitted_events(mock_post):
        events = []
        for call in mock_post.call_args_list:
            body = call.kwargs.get("json") or {}
            if "events" in body:
                events.extend(body["events"])
            else:
                events.append(body)
        return events

    @override_settings(REALTIME_ENABLED=True)
    def test_friend_request_accept_and_unfriend_emit_realtime_events(self):
        mock_response = MagicMock(status_code=200, text='{"ok":true}')

        with patch("notifications.realtime.requests.post", return_value=mock_response) as mock_post:
            # 1. Alice sends friend request to Bob
            self.client.force_authenticate(user=self.alice)
            with self.captureOnCommitCallbacks(execute=True):
                send_resp = self.client.post(
                    self.requests_url,
                    data={"receiver_id": str(self.bob.id)},
                    format="json",
                )
            self.assertEqual(send_resp.status_code, status.HTTP_201_CREATED)
            req_id = send_resp.json()["id"]

            events = self._collect_emitted_events(mock_post)
            event_map = {(e["event"], tuple(e["userIds"])): e["payload"] for e in events}

            self.assertIn(("notification:new", (str(self.bob.id),)), event_map)
            self.assertIn(("friend_request:received", (str(self.bob.id),)), event_map)
            self.assertIn(("friend_request:sent", (str(self.alice.id),)), event_map)

            bob_received = event_map[("friend_request:received", (str(self.bob.id),))]
            self.assertEqual(bob_received["id"], req_id)
            self.assertEqual(bob_received["sender"]["id"], str(self.alice.id))
            self.assertEqual(bob_received["sender"]["shared_workspaces_count"], 1)
            self.assertEqual(bob_received["sender"]["relationship_status"], "incoming_pending")

            alice_sent = event_map[("friend_request:sent", (str(self.alice.id),))]
            self.assertEqual(alice_sent["id"], req_id)
            self.assertEqual(alice_sent["receiver"]["relationship_status"], "outgoing_pending")

            # 2. Bob accepts -> both Alice and Bob get friend_request:accepted tailored to each user
            mock_post.reset_mock()
            self.client.force_authenticate(user=self.bob)
            with self.captureOnCommitCallbacks(execute=True):
                accept_resp = self.client.post(
                    reverse("friend-request-accept", kwargs={"request_id": req_id})
                )
            self.assertEqual(accept_resp.status_code, status.HTTP_200_OK)

            accept_events = self._collect_emitted_events(mock_post)
            accept_map = {
                (e["event"], tuple(e["userIds"])): e["payload"] for e in accept_events
            }

            self.assertIn(("notification:new", (str(self.alice.id),)), accept_map)
            self.assertIn(("friend_request:accepted", (str(self.alice.id),)), accept_map)
            self.assertIn(("friend_request:accepted", (str(self.bob.id),)), accept_map)

            alice_accept = accept_map[("friend_request:accepted", (str(self.alice.id),))]
            self.assertEqual(alice_accept["request_id"], req_id)
            self.assertEqual(alice_accept["friend"]["id"], str(self.bob.id))
            self.assertEqual(alice_accept["friend"]["relationship_status"], "friends")
            self.assertEqual(alice_accept["accepted_by"]["id"], str(self.bob.id))

            bob_accept = accept_map[("friend_request:accepted", (str(self.bob.id),))]
            self.assertEqual(bob_accept["request_id"], req_id)
            self.assertEqual(bob_accept["friend"]["id"], str(self.alice.id))
            self.assertEqual(bob_accept["friend"]["relationship_status"], "friends")
            self.assertEqual(bob_accept["accepted_by"]["id"], str(self.bob.id))

            # 3. Alice unfriends Bob -> both get friend:removed
            mock_post.reset_mock()
            self.client.force_authenticate(user=self.alice)
            with self.captureOnCommitCallbacks(execute=True):
                unfriend_resp = self.client.delete(
                    reverse("friend-remove", kwargs={"user_id": self.bob.id})
                )
            self.assertEqual(unfriend_resp.status_code, status.HTTP_204_NO_CONTENT)

            remove_events = self._collect_emitted_events(mock_post)
            remove_map = {
                (e["event"], tuple(e["userIds"])): e["payload"] for e in remove_events
            }
            self.assertEqual(
                remove_map[("friend:removed", (str(self.alice.id),))]["friend_id"],
                str(self.bob.id),
            )
            self.assertEqual(
                remove_map[("friend:removed", (str(self.bob.id),))]["friend_id"],
                str(self.alice.id),
            )

    @override_settings(REALTIME_ENABLED=True)
    def test_decline_cancel_auto_accept_and_rollback_realtime_events(self):
        mock_response = MagicMock(status_code=200, text='{"ok":true}')

        with patch("notifications.realtime.requests.post", return_value=mock_response) as mock_post:
            # Decline flow
            self.client.force_authenticate(user=self.carol)
            with self.captureOnCommitCallbacks(execute=True):
                req_id = self.client.post(
                    self.requests_url,
                    data={"receiver_id": str(self.alice.id)},
                    format="json",
                ).json()["id"]

            mock_post.reset_mock()
            self.client.force_authenticate(user=self.alice)
            with self.captureOnCommitCallbacks(execute=True):
                dec_resp = self.client.post(
                    reverse("friend-request-decline", kwargs={"request_id": req_id})
                )
            self.assertEqual(dec_resp.status_code, status.HTTP_200_OK)
            dec_events = self._collect_emitted_events(mock_post)
            self.assertEqual(len(dec_events), 1)
            self.assertEqual(dec_events[0]["event"], "friend_request:declined")
            self.assertEqual(
                set(dec_events[0]["userIds"]),
                {str(self.carol.id), str(self.alice.id)},
            )

            # Cancel flow
            self.client.force_authenticate(user=self.carol)
            with self.captureOnCommitCallbacks(execute=True):
                req2_id = self.client.post(
                    self.requests_url,
                    data={"receiver_id": str(self.alice.id)},
                    format="json",
                ).json()["id"]

            mock_post.reset_mock()
            with self.captureOnCommitCallbacks(execute=True):
                cancel_resp = self.client.delete(
                    reverse("friend-request-cancel", kwargs={"request_id": req2_id})
                )
            self.assertEqual(cancel_resp.status_code, status.HTTP_204_NO_CONTENT)
            cancel_events = self._collect_emitted_events(mock_post)
            self.assertEqual(len(cancel_events), 1)
            self.assertEqual(cancel_events[0]["event"], "friend_request:cancelled")
            self.assertEqual(
                set(cancel_events[0]["userIds"]),
                {str(self.carol.id), str(self.alice.id)},
            )

            # Cross-request auto-accept emits friend_request:accepted to both
            self.client.force_authenticate(user=self.alice)
            with self.captureOnCommitCallbacks(execute=True):
                self.client.post(
                    self.requests_url,
                    data={"receiver_id": str(self.dave.id)},
                    format="json",
                )

            mock_post.reset_mock()
            self.client.force_authenticate(user=self.dave)
            with self.captureOnCommitCallbacks(execute=True):
                auto_resp = self.client.post(
                    self.requests_url,
                    data={"receiver_id": str(self.alice.id)},
                    format="json",
                )
            self.assertTrue(auto_resp.json()["auto_accepted"])
            auto_events = self._collect_emitted_events(mock_post)
            accepted_targets = {
                e["userIds"][0]: e["payload"]
                for e in auto_events
                if e["event"] == "friend_request:accepted"
            }
            self.assertEqual(
                set(accepted_targets.keys()),
                {str(self.alice.id), str(self.dave.id)},
            )
            self.assertTrue(accepted_targets[str(self.alice.id)]["auto_accepted"])

            # Rolled back friend transaction never dispatches realtime events
            mock_post.reset_mock()
            with self.captureOnCommitCallbacks(execute=True):
                try:
                    with transaction.atomic():
                        from friends.services import send_friend_request

                        send_friend_request(sender=self.bob, receiver=self.dave)
                        raise RuntimeError("Rollback friend request")
                except RuntimeError:
                    pass
            mock_post.assert_not_called()

    def test_friends_list_returns_shared_workspaces_and_pending_invite_ids(self):
        # Connect Alice with Bob (already in shared_ws) and Dave (not in shared_ws)
        for receiver in (self.bob, self.dave):
            self.client.force_authenticate(user=self.alice)
            req_resp = self.client.post(
                self.requests_url,
                data={"receiver_id": str(receiver.id)},
                format="json",
            )
            self.assertEqual(req_resp.status_code, status.HTTP_201_CREATED)
            self.client.force_authenticate(user=receiver)
            acc_resp = self.client.post(
                reverse(
                    "friend-request-accept",
                    kwargs={"request_id": req_resp.json()["id"]},
                )
            )
            self.assertEqual(acc_resp.status_code, status.HTTP_200_OK)

        # Workspaces managed by Alice and one managed by Dave
        ws_pending = Workspace.objects.create(
            name="Pending Alpha",
            slug="pending-alpha--112233",
            created_by=self.alice,
        )
        WorkspaceMembership.objects.create(
            workspace=ws_pending,
            user=self.alice,
            role=WorkspaceMembership.Role.MANAGER,
        )
        ws_declined = Workspace.objects.create(
            name="Declined Beta",
            slug="declined-beta--112233",
            created_by=self.alice,
        )
        WorkspaceMembership.objects.create(
            workspace=ws_declined,
            user=self.alice,
            role=WorkspaceMembership.Role.MANAGER,
        )
        ws_expired = Workspace.objects.create(
            name="Expired Gamma",
            slug="expired-gamma--112233",
            created_by=self.alice,
        )
        WorkspaceMembership.objects.create(
            workspace=ws_expired,
            user=self.alice,
            role=WorkspaceMembership.Role.MANAGER,
        )
        ws_dave_managed = Workspace.objects.create(
            name="Dave Workspace",
            slug="dave-ws--112233",
            created_by=self.dave,
        )
        WorkspaceMembership.objects.create(
            workspace=ws_dave_managed,
            user=self.dave,
            role=WorkspaceMembership.Role.MANAGER,
        )

        # Pending active invite from Alice -> Dave on ws_pending (must be included)
        WorkspaceInvitation.objects.create(
            workspace=ws_pending,
            email=self.dave.email,
            role=WorkspaceMembership.Role.MEMBER,
            token_hash="hash-pending-dave-1",
            invited_by=self.alice,
            status=WorkspaceInvitation.Status.PENDING,
            expires_at=timezone.now() + timedelta(days=3),
        )
        # Declined invite -> excluded
        WorkspaceInvitation.objects.create(
            workspace=ws_declined,
            email=self.dave.email,
            role=WorkspaceMembership.Role.MEMBER,
            token_hash="hash-declined-dave-1",
            invited_by=self.alice,
            status=WorkspaceInvitation.Status.DECLINED,
            expires_at=timezone.now() + timedelta(days=3),
        )
        # Expired pending invite -> excluded
        WorkspaceInvitation.objects.create(
            workspace=ws_expired,
            email=self.dave.email,
            role=WorkspaceMembership.Role.MEMBER,
            token_hash="hash-expired-dave-1",
            invited_by=self.alice,
            status=WorkspaceInvitation.Status.PENDING,
            expires_at=timezone.now() - timedelta(minutes=5),
        )
        # Pending invite in workspace NOT managed by Alice (managed by Dave) -> excluded for Alice
        WorkspaceInvitation.objects.create(
            workspace=ws_dave_managed,
            email=self.bob.email,
            role=WorkspaceMembership.Role.MEMBER,
            token_hash="hash-dave-to-bob-1",
            invited_by=self.dave,
            status=WorkspaceInvitation.Status.PENDING,
            expires_at=timezone.now() + timedelta(days=3),
        )

        self.client.force_authenticate(user=self.alice)
        with self.assertNumQueries(7):
            list_resp = self.client.get(self.friends_url)
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)

        by_id = {row["id"]: row for row in list_resp.json()}
        bob_row = by_id[str(self.bob.id)]
        dave_row = by_id[str(self.dave.id)]

        self.assertEqual(
            bob_row["shared_workspaces"],
            [
                {
                    "id": str(self.shared_ws.id),
                    "name": self.shared_ws.name,
                    "avatar_color": self.shared_ws.avatar_color,
                }
            ],
        )
        self.assertEqual(bob_row["pending_workspace_invite_ids"], [])

        self.assertEqual(dave_row["shared_workspaces"], [])
        self.assertEqual(
            dave_row["pending_workspace_invite_ids"],
            [str(ws_pending.id)],
        )

        # Adding another friend keeps the exact same bounded query count (no N+1)
        self.client.force_authenticate(user=self.alice)
        carol_req = self.client.post(
            self.requests_url,
            data={"receiver_id": str(self.carol.id)},
            format="json",
        )
        self.assertEqual(carol_req.status_code, status.HTTP_201_CREATED)
        self.client.force_authenticate(user=self.carol)
        self.assertEqual(
            self.client.post(
                reverse(
                    "friend-request-accept",
                    kwargs={"request_id": carol_req.json()["id"]},
                )
            ).status_code,
            status.HTTP_200_OK,
        )

        self.client.force_authenticate(user=self.alice)
        with self.assertNumQueries(7):
            list_resp_three = self.client.get(self.friends_url)
        self.assertEqual(list_resp_three.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_resp_three.json()), 3)

