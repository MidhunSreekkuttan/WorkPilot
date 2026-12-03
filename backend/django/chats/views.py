import uuid

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Count, OuterRef, Q, Subquery
from django.http import Http404
from django.utils.dateparse import parse_datetime
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from notifications.services import notify_offline_chat_message

from .models import Conversation, Message
from .serializers import (
    ConversationSerializer,
    MessageCreateSerializer,
    MessageSerializer,
)
from .services import (
    can_users_chat,
    get_user_chat_context,
    mark_conversation_messages_read,
    verify_internal_node_request,
)

User = get_user_model()


def _get_user_conversation(user, conversation_id):
    conversation = (
        Conversation.objects.filter(id=conversation_id)
        .select_related("participant1", "participant2")
        .first()
    )
    if conversation is None:
        raise Http404("Conversation not found.")
    if not conversation.is_participant(user):
        raise PermissionDenied("You are not a participant of this conversation.")
    return conversation


def _build_conversation_context(current_user, conversations):
    others = [c.get_other_participant(current_user) for c in conversations]
    context = get_user_chat_context(current_user, others)

    last_msg_ids = [
        getattr(c, "last_message_id", None)
        for c in conversations
        if getattr(c, "last_message_id", None)
    ]
    if last_msg_ids:
        messages = (
            Message.objects.filter(id__in=last_msg_ids).select_related("sender")
        )
        context["last_messages_by_id"] = {m.id: m for m in messages}
    else:
        context["last_messages_by_id"] = {}

    return context


class ConversationListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        latest_msg_subquery = (
            Message.objects.filter(conversation_id=OuterRef("pk"))
            .order_by("-created_at", "-id")
            .values("id")[:1]
        )

        conversations = list(
            Conversation.for_user(request.user)
            .select_related("participant1", "participant2")
            .annotate(
                unread_count=Count(
                    "messages",
                    filter=Q(messages__is_read=False)
                    & ~Q(messages__sender=request.user),
                ),
                last_message_id=Subquery(latest_msg_subquery),
            )
            .order_by("-last_message_at", "-updated_at")
        )

        context = _build_conversation_context(request.user, conversations)
        serializer = ConversationSerializer(
            conversations, many=True, context=context
        )
        return Response(serializer.data, status=status.HTTP_200_OK)

    def post(self, request):
        raw_target_id = request.data.get("recipient_id") or request.data.get("user_id")
        if not raw_target_id:
            raise ValidationError({"recipient_id": "recipient_id is required."})

        try:
            target_uuid = uuid.UUID(str(raw_target_id))
        except ValueError:
            raise ValidationError({"recipient_id": "Invalid user ID format."})

        target = User.objects.filter(id=target_uuid, is_active=True).first()
        if target is None:
            raise ValidationError({"recipient_id": "Recipient user not found."})
        if target.id == request.user.id:
            raise ValidationError(
                {"recipient_id": "You cannot start a conversation with yourself."}
            )
        if not can_users_chat(request.user, target):
            raise PermissionDenied(
                "You can only message accepted friends or active workspace teammates."
            )

        conversation, created = Conversation.get_or_create_dm(request.user, target)
        conversation = (
            Conversation.objects.filter(id=conversation.id)
            .select_related("participant1", "participant2")
            .annotate(
                unread_count=Count(
                    "messages",
                    filter=Q(messages__is_read=False)
                    & ~Q(messages__sender=request.user),
                ),
                last_message_id=Subquery(
                    Message.objects.filter(conversation_id=OuterRef("pk"))
                    .order_by("-created_at", "-id")
                    .values("id")[:1]
                ),
            )
            .first()
        )
        context = _build_conversation_context(request.user, [conversation])
        data = dict(ConversationSerializer(conversation, context=context).data)
        data["created"] = created
        return Response(
            data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class ConversationDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, conversation_id):
        conversation = _get_user_conversation(request.user, conversation_id)
        conversation.unread_count = (
            Message.objects.filter(conversation=conversation, is_read=False)
            .exclude(sender=request.user)
            .count()
        )
        latest = (
            Message.objects.filter(conversation=conversation)
            .order_by("-created_at", "-id")
            .values_list("id", flat=True)
            .first()
        )
        conversation.last_message_id = latest
        context = _build_conversation_context(request.user, [conversation])
        return Response(
            ConversationSerializer(conversation, context=context).data,
            status=status.HTTP_200_OK,
        )


class ConversationMessagesView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, conversation_id):
        conversation = _get_user_conversation(request.user, conversation_id)

        raw_limit = request.query_params.get("limit", "50")
        try:
            limit = max(1, min(100, int(raw_limit)))
        except (TypeError, ValueError):
            raise ValidationError({"limit": "limit must be a valid integer."})

        qs = (
            Message.objects.filter(conversation=conversation)
            .select_related("sender")
            .order_by("-created_at", "-id")
        )

        before = request.query_params.get("before", "").strip()
        if before:
            anchor = None
            try:
                before_uuid = uuid.UUID(before)
                anchor = Message.objects.filter(
                    id=before_uuid, conversation=conversation
                ).first()
            except ValueError:
                anchor = None

            if anchor is not None:
                qs = qs.filter(
                    Q(created_at__lt=anchor.created_at)
                    | Q(created_at=anchor.created_at, id__lt=anchor.id)
                )
            else:
                parsed_dt = parse_datetime(before)
                if parsed_dt is None:
                    raise ValidationError(
                        {"before": "before must be a valid message ID or ISO timestamp."}
                    )
                qs = qs.filter(created_at__lt=parsed_dt)

        rows = list(qs[: limit + 1])
        has_more = len(rows) > limit
        page_rows = list(reversed(rows[:limit]))
        next_before = str(page_rows[0].id) if has_more and page_rows else None

        return Response(
            {
                "conversation_id": str(conversation.id),
                "participant_ids": [
                    str(conversation.participant1_id),
                    str(conversation.participant2_id),
                ],
                "results": MessageSerializer(page_rows, many=True).data,
                "has_more": has_more,
                "next_before": next_before,
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request, conversation_id):
        conversation = _get_user_conversation(request.user, conversation_id)
        serializer = MessageCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            message = Message.objects.create(
                conversation=conversation,
                sender=request.user,
                content=serializer.validated_data["content"],
            )
            conversation.last_message_at = message.created_at
            conversation.save(update_fields=["last_message_at", "updated_at"])

        recipient = conversation.get_other_participant(request.user)
        notify_offline = bool(request.data.get("notify_offline"))
        if notify_offline and recipient and verify_internal_node_request(request):
            notify_offline_chat_message(
                conversation=conversation,
                message_obj=message,
                sender=request.user,
                recipient=recipient,
            )

        payload = dict(MessageSerializer(message).data)
        payload["participant_ids"] = [
            str(conversation.participant1_id),
            str(conversation.participant2_id),
        ]
        payload["recipient_id"] = str(recipient.id) if recipient else None
        return Response(payload, status=status.HTTP_201_CREATED)


class ConversationMarkReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, conversation_id):
        conversation = _get_user_conversation(request.user, conversation_id)

        raw_ids = request.data.get("message_ids")
        parsed_ids = None
        if raw_ids is not None:
            if not isinstance(raw_ids, list):
                raise ValidationError(
                    {"message_ids": "message_ids must be a list of message UUIDs."}
                )
            parsed_ids = []
            for raw_id in raw_ids:
                try:
                    parsed_ids.append(uuid.UUID(str(raw_id)))
                except ValueError:
                    raise ValidationError(
                        {"message_ids": f"Invalid message ID: {raw_id}"}
                    )

        marked_ids, read_at = mark_conversation_messages_read(
            conversation=conversation,
            reader=request.user,
            message_ids=parsed_ids,
        )
        return Response(
            {
                "conversation_id": str(conversation.id),
                "reader_id": str(request.user.id),
                "marked_count": len(marked_ids),
                "message_ids": marked_ids,
                "read_at": read_at.isoformat() if read_at else None,
                "participant_ids": [
                    str(conversation.participant1_id),
                    str(conversation.participant2_id),
                ],
            },
            status=status.HTTP_200_OK,
        )


class ChatUnreadCountView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        unread_count = (
            Message.objects.filter(
                Q(conversation__participant1=request.user)
                | Q(conversation__participant2=request.user),
                is_read=False,
            )
            .exclude(sender=request.user)
            .count()
        )
        return Response({"unread_count": unread_count}, status=status.HTTP_200_OK)

