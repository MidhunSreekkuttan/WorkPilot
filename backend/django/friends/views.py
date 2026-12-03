from django.contrib.auth import get_user_model
from django.db.models import Q
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import FriendRequest, Friendship
from .serializers import (
    FriendRequestSerializer,
    FriendUserProfileSerializer,
    build_user_relationship_context,
)
from .services import (
    accept_friend_request,
    cancel_friend_request,
    decline_friend_request,
    resolve_target_user,
    send_friend_request,
    unfriend_user,
)

User = get_user_model()


def _apply_user_search_filter(queryset, query):
    cleaned = str(query or "").strip()
    if not cleaned:
        return queryset

    tokens = cleaned.split()
    if len(tokens) >= 2:
        name_combo = Q(first_name__icontains=tokens[0]) & Q(
            last_name__icontains=" ".join(tokens[1:])
        )
    else:
        name_combo = Q()

    return queryset.filter(
        Q(first_name__icontains=cleaned)
        | Q(last_name__icontains=cleaned)
        | Q(email__icontains=cleaned)
        | Q(job_title__icontains=cleaned)
        | name_combo
    )


class FriendListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        friends_qs = Friendship.get_friends_queryset(request.user)
        search = request.query_params.get("search", "").strip()
        if search:
            friends_qs = _apply_user_search_filter(friends_qs, search)

        friends = list(friends_qs.order_by("first_name", "last_name", "email"))
        context = build_user_relationship_context(request.user, friends)
        serializer = FriendUserProfileSerializer(friends, many=True, context=context)

        # Prioritize online teammates while maintaining deterministic ordering.
        results = sorted(
            serializer.data,
            key=lambda item: (
                0 if item["online"] else 1,
                (item["full_name"] or "").lower(),
            ),
        )
        return Response(results, status=status.HTTP_200_OK)


class FriendRequestListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        incoming = list(
            FriendRequest.objects.filter(
                receiver=request.user,
                status=FriendRequest.Status.PENDING,
                sender__is_active=True,
            )
            .select_related("sender", "receiver")
            .order_by("-created_at")
        )
        outgoing = list(
            FriendRequest.objects.filter(
                sender=request.user,
                status=FriendRequest.Status.PENDING,
                receiver__is_active=True,
            )
            .select_related("sender", "receiver")
            .order_by("-created_at")
        )

        related_users = [req.sender for req in incoming] + [
            req.receiver for req in outgoing
        ] + [request.user]
        context = build_user_relationship_context(request.user, related_users)

        return Response(
            {
                "incoming": FriendRequestSerializer(
                    incoming, many=True, context=context
                ).data,
                "outgoing": FriendRequestSerializer(
                    outgoing, many=True, context=context
                ).data,
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        target_user = resolve_target_user(request.data)
        friend_request, meta = send_friend_request(
            sender=request.user,
            receiver=target_user,
        )

        context = build_user_relationship_context(
            request.user, [request.user, target_user]
        )
        payload = FriendRequestSerializer(friend_request, context=context).data
        payload["auto_accepted"] = meta["auto_accepted"]
        payload["already_pending"] = meta["already_pending"]
        payload["relationship_status"] = Friendship.get_relationship_status(
            request.user, target_user
        )

        http_status = (
            status.HTTP_201_CREATED if meta["created"] else status.HTTP_200_OK
        )
        return Response(payload, status=http_status)


class FriendDiscoverView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        existing_pairs = Friendship.objects.filter(
            Q(user1=request.user) | Q(user2=request.user)
        ).values_list("user1_id", "user2_id")
        excluded_ids = {request.user.id}
        for u1_id, u2_id in existing_pairs:
            excluded_ids.add(u2_id if u1_id == request.user.id else u1_id)

        candidates_qs = User.objects.filter(is_active=True).exclude(
            id__in=excluded_ids
        )
        query = request.query_params.get("q", "").strip()
        if query:
            candidates_qs = _apply_user_search_filter(candidates_qs, query)

        # Fetch bounded candidate pool, then score cleanly by shared context.
        candidates = list(candidates_qs.order_by("first_name", "last_name", "email")[:100])
        context = build_user_relationship_context(request.user, candidates)
        serialized = FriendUserProfileSerializer(
            candidates, many=True, context=context
        ).data

        serialized.sort(
            key=lambda item: (
                -int(item["shared_workspaces_count"]),
                -int(item["mutual_friends_count"]),
                0 if item["online"] else 1,
                (item["full_name"] or "").lower(),
            )
        )
        return Response(serialized[:30], status=status.HTTP_200_OK)


class FriendRequestAcceptView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, request_id):
        friend_request = accept_friend_request(
            request_id=request_id,
            actor=request.user,
        )
        context = build_user_relationship_context(
            request.user, [friend_request.sender, friend_request.receiver]
        )
        return Response(
            FriendRequestSerializer(friend_request, context=context).data,
            status=status.HTTP_200_OK,
        )


class FriendRequestDeclineView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, request_id):
        friend_request = decline_friend_request(
            request_id=request_id,
            actor=request.user,
        )
        context = build_user_relationship_context(
            request.user, [friend_request.sender, friend_request.receiver]
        )
        return Response(
            FriendRequestSerializer(friend_request, context=context).data,
            status=status.HTTP_200_OK,
        )


class FriendRequestCancelView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, request_id):
        cancel_friend_request(request_id=request_id, actor=request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class FriendRemoveView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, user_id):
        unfriend_user(current_user=request.user, target_user_id=user_id)
        return Response(status=status.HTTP_204_NO_CONTENT)