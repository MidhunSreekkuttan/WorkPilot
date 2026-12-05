from django.db.models import Q
from django.db.models.functions import Lower
from django.utils import timezone
from rest_framework import serializers

from workspaces.models import WorkspaceInvitation, WorkspaceMembership

from .models import FriendRequest, Friendship


def build_user_relationship_context(current_user, target_users):
    """
    Precompute mutual friends, shared workspaces, and pending request state
    for a list of target users in bounded queries (no N+1).
    """
    unique_targets = {}
    for user in target_users:
        if user is not None:
            unique_targets[user.id] = user
    target_ids = list(unique_targets.keys())

    if not target_ids:
        return {
            "current_user_id": current_user.id,
            "current_friend_ids": set(),
            "friends_by_target": {},
            "shared_workspaces": {},
            "pending_workspace_invite_ids": {},
            "outgoing_requests": {},
            "incoming_requests": {},
            "connected_since": {},
        }

    # 1. Current user's accepted friend IDs & direct connection timestamps
    current_pairs = Friendship.objects.filter(
        Q(user1=current_user) | Q(user2=current_user)
    ).values_list("user1_id", "user2_id", "created_at")

    current_friend_ids = set()
    connected_since = {}
    for u1_id, u2_id, created_at in current_pairs:
        other_id = u2_id if u1_id == current_user.id else u1_id
        current_friend_ids.add(other_id)
        connected_since[other_id] = created_at

    # 2. Friends of each target user for mutual friend calculation
    target_pairs = Friendship.objects.filter(
        Q(user1_id__in=target_ids) | Q(user2_id__in=target_ids)
    ).values_list("user1_id", "user2_id")

    target_set = set(target_ids)
    friends_by_target = {uid: set() for uid in target_ids}
    for u1_id, u2_id in target_pairs:
        if u1_id in target_set:
            friends_by_target[u1_id].add(u2_id)
        if u2_id in target_set:
            friends_by_target[u2_id].add(u1_id)

    # 3. Active workspace memberships shared between current_user and targets
    all_user_ids = [current_user.id, *target_ids]
    memberships = list(
        WorkspaceMembership.objects.filter(
            user_id__in=all_user_ids,
            status=WorkspaceMembership.Status.ACTIVE,
        ).select_related("workspace")
    )

    current_workspaces = {
        m.workspace_id: m.workspace
        for m in memberships
        if m.user_id == current_user.id
    }
    shared_workspaces = {uid: [] for uid in target_ids}
    seen_shared = {uid: set() for uid in target_ids}
    for m in memberships:
        if m.user_id == current_user.id or m.user_id not in shared_workspaces:
            continue
        if (
            m.workspace_id in current_workspaces
            and m.workspace_id not in seen_shared[m.user_id]
        ):
            ws = current_workspaces[m.workspace_id]
            seen_shared[m.user_id].add(ws.id)
            shared_workspaces[m.user_id].append(
                {
                    "id": str(ws.id),
                    "name": ws.name,
                    "avatar_color": ws.avatar_color,
                }
            )

    # 4. Pending workspace invitations for workspaces managed by current_user
    managed_workspace_ids = [
        m.workspace_id
        for m in memberships
        if m.user_id == current_user.id and m.role == WorkspaceMembership.Role.MANAGER
    ]
    target_ids_by_email = {}
    for uid, user in unique_targets.items():
        if uid == current_user.id:
            continue
        email_key = (getattr(user, "email", "") or "").strip().lower()
        if email_key:
            target_ids_by_email.setdefault(email_key, []).append(uid)

    pending_workspace_invite_ids = {uid: [] for uid in target_ids}
    if managed_workspace_ids and target_ids_by_email:
        pending_ws_invites = (
            WorkspaceInvitation.objects.filter(
                workspace_id__in=managed_workspace_ids,
                status=WorkspaceInvitation.Status.PENDING,
                expires_at__gt=timezone.now(),
            )
            .annotate(email_lower=Lower("email"))
            .filter(email_lower__in=list(target_ids_by_email.keys()))
            .values_list("workspace_id", "email_lower")
        )
        seen_ws_invites = {uid: set() for uid in target_ids}
        for ws_id, email_lower in pending_ws_invites:
            ws_id_str = str(ws_id)
            for uid in target_ids_by_email.get(email_lower, []):
                if ws_id_str not in seen_ws_invites[uid]:
                    seen_ws_invites[uid].add(ws_id_str)
                    pending_workspace_invite_ids[uid].append(ws_id_str)

    # 5. Pending friend requests between current_user and target_ids
    pending = FriendRequest.objects.filter(
        status=FriendRequest.Status.PENDING
    ).filter(
        Q(sender=current_user, receiver_id__in=target_ids)
        | Q(sender_id__in=target_ids, receiver=current_user)
    ).values_list("id", "sender_id", "receiver_id")

    outgoing_requests = {}
    incoming_requests = {}
    for req_id, sender_id, receiver_id in pending:
        if sender_id == current_user.id:
            outgoing_requests[receiver_id] = str(req_id)
        else:
            incoming_requests[sender_id] = str(req_id)

    return {
        "current_user_id": current_user.id,
        "current_friend_ids": current_friend_ids,
        "friends_by_target": friends_by_target,
        "shared_workspaces": shared_workspaces,
        "pending_workspace_invite_ids": pending_workspace_invite_ids,
        "outgoing_requests": outgoing_requests,
        "incoming_requests": incoming_requests,
        "connected_since": connected_since,
    }


class FriendUserProfileSerializer(serializers.Serializer):
    id = serializers.UUIDField(read_only=True)
    username = serializers.SerializerMethodField()
    email = serializers.EmailField(read_only=True)
    first_name = serializers.CharField(read_only=True)
    last_name = serializers.CharField(read_only=True)
    full_name = serializers.SerializerMethodField()
    job_title = serializers.CharField(read_only=True)
    avatar_url = serializers.CharField(read_only=True)
    mutual_friends_count = serializers.SerializerMethodField()
    shared_workspaces_count = serializers.SerializerMethodField()
    shared_workspaces = serializers.SerializerMethodField()
    pending_workspace_invite_ids = serializers.SerializerMethodField()
    relationship_status = serializers.SerializerMethodField()
    request_id = serializers.SerializerMethodField()
    connected_since = serializers.SerializerMethodField()

    def get_username(self, obj):
        return (obj.email or "").split("@")[0]

    def get_full_name(self, obj):
        return obj.get_full_name() or self.get_username(obj)

    def get_mutual_friends_count(self, obj):
        current_user_id = self.context.get("current_user_id")
        if not current_user_id or obj.id == current_user_id:
            return 0
        current_friends = self.context.get("current_friend_ids", set())
        target_friends = self.context.get("friends_by_target", {}).get(obj.id, set())
        return len((current_friends & target_friends) - {current_user_id, obj.id})

    def get_shared_workspaces(self, obj):
        return self.context.get("shared_workspaces", {}).get(obj.id, [])

    def get_shared_workspaces_count(self, obj):
        return len(self.get_shared_workspaces(obj))

    def get_pending_workspace_invite_ids(self, obj):
        return self.context.get("pending_workspace_invite_ids", {}).get(obj.id, [])

    def get_relationship_status(self, obj):
        current_user_id = self.context.get("current_user_id")
        if current_user_id and obj.id == current_user_id:
            return "self"
        if obj.id in self.context.get("current_friend_ids", set()):
            return "friends"
        if obj.id in self.context.get("outgoing_requests", {}):
            return "outgoing_pending"
        if obj.id in self.context.get("incoming_requests", {}):
            return "incoming_pending"
        return "none"

    def get_request_id(self, obj):
        outgoing = self.context.get("outgoing_requests", {})
        if obj.id in outgoing:
            return outgoing[obj.id]
        incoming = self.context.get("incoming_requests", {})
        if obj.id in incoming:
            return incoming[obj.id]
        return None

    def get_connected_since(self, obj):
        return self.context.get("connected_since", {}).get(obj.id)


class FriendRequestSerializer(serializers.ModelSerializer):
    sender = FriendUserProfileSerializer(read_only=True)
    receiver = FriendUserProfileSerializer(read_only=True)

    class Meta:
        model = FriendRequest
        fields = [
            "id",
            "sender",
            "receiver",
            "status",
            "created_at",
            "responded_at",
        ]
        read_only_fields = fields