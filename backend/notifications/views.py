import uuid

from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone

from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Notification, NotificationPreference
from .serializers import NotificationPreferenceSerializer, NotificationSerializer


class NotificationPagination(PageNumberPagination):
    page_size = 15
    page_size_query_param = "page_size"
    max_page_size = 50


def _parse_workspace_filter(raw_workspace_id):
    cleaned = str(raw_workspace_id or "").strip()
    if not cleaned:
        return None
    try:
        return uuid.UUID(cleaned)
    except (ValueError, TypeError):
        raise ValidationError({"workspace_id": "Invalid workspace UUID."})


def _filter_by_workspace(queryset, raw_workspace_id):
    workspace_uuid = _parse_workspace_filter(raw_workspace_id)
    if not workspace_uuid:
        return queryset
    return queryset.filter(
        Q(workspace_id=workspace_uuid)
        | Q(data__workspace_id=str(workspace_uuid))
    )


def _apply_notification_filters(queryset, query_params):
    workspace_id = query_params.get("workspace_id", "")
    queryset = _filter_by_workspace(queryset, workspace_id)

    category = query_params.get("category", "").strip().lower()
    if category and category != "all":
        if category not in Notification.Category.values:
            raise ValidationError(
                {"category": "Category must be one of: task, workspace, project, social."}
            )
        queryset = queryset.filter(category=category)

    is_read_param = query_params.get("is_read", "").strip().lower()
    if is_read_param in ("true", "1"):
        queryset = queryset.filter(Q(is_read=True) | Q(read_at__isnull=False))
    elif is_read_param in ("false", "0"):
        queryset = queryset.filter(is_read=False, read_at__isnull=True)

    return queryset


class NotificationListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        base_qs = (
            Notification.objects.filter(recipient=request.user)
            .select_related("actor", "workspace", "project", "task")
            .order_by("-created_at")
        )
        filtered_qs = _apply_notification_filters(base_qs, request.query_params)

        paginator = NotificationPagination()
        page = paginator.paginate_queryset(filtered_qs, request, view=self)
        serializer = NotificationSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)


class NotificationUnreadCountView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        unread_qs = Notification.objects.filter(
            recipient=request.user,
            is_read=False,
            read_at__isnull=True,
        )
        unread_qs = _filter_by_workspace(
            unread_qs, request.query_params.get("workspace_id", "")
        )
        return Response(
            {"unread_count": unread_qs.count()},
            status=status.HTTP_200_OK,
        )


class NotificationMarkReadView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, notification_id):
        notification = get_object_or_404(
            Notification.objects.select_related("actor", "workspace", "project", "task"),
            id=notification_id,
        )
        if notification.recipient_id != request.user.id:
            raise PermissionDenied(
                "You do not have permission to access this notification."
            )

        notification.mark_as_read()
        return Response(
            NotificationSerializer(notification).data,
            status=status.HTTP_200_OK,
        )


class NotificationMarkAllReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        workspace_id = request.query_params.get("workspace_id")
        if workspace_id is None and isinstance(request.data, dict):
            workspace_id = request.data.get("workspace_id", "")

        unread_qs = Notification.objects.filter(
            recipient=request.user,
        ).filter(Q(is_read=False) | Q(read_at__isnull=True))
        unread_qs = _filter_by_workspace(unread_qs, workspace_id)

        now = timezone.now()
        marked_count = unread_qs.update(is_read=True, read_at=now)

        remaining_qs = Notification.objects.filter(
            recipient=request.user,
            is_read=False,
            read_at__isnull=True,
        )
        remaining_qs = _filter_by_workspace(remaining_qs, workspace_id)

        return Response(
            {
                "marked_count": marked_count,
                "unread_count": remaining_qs.count(),
            },
            status=status.HTTP_200_OK,
        )


class NotificationDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, notification_id):
        notification = get_object_or_404(Notification, id=notification_id)
        if notification.recipient_id != request.user.id:
            raise PermissionDenied(
                "You do not have permission to delete this notification."
            )

        notification.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class NotificationPreferenceView(APIView):
    """Retrieve or update the authenticated user's notification preferences."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        preference, _ = NotificationPreference.objects.get_or_create(
            user=request.user
        )
        return Response(
            NotificationPreferenceSerializer(preference).data,
            status=status.HTTP_200_OK,
        )

    def patch(self, request):
        preference, _ = NotificationPreference.objects.get_or_create(
            user=request.user
        )
        serializer = NotificationPreferenceSerializer(
            preference,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_200_OK)

