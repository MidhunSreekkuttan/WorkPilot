import uuid

from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils.dateparse import parse_datetime
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from chats.services import verify_internal_node_request
from notifications.realtime import emit_realtime_event, is_realtime_enabled
from tasks.models import TaskAttachment
from workspaces.file_services import (
    create_workspace_or_project_file,
    delete_workspace_or_project_file,
)
from workspaces.models import WorkspaceFile, WorkspaceMembership
from workspaces.permissions import get_workspace_membership
from workspaces.serializers import WorkspaceFileUploadSerializer

from .discussion_serializers import (
    ProjectAttachmentItemSerializer,
    ProjectDiscussionReadInputSerializer,
    ProjectMessageCreateSerializer,
    ProjectMessageSerializer,
    serialize_discussion_participant,
    serialize_discussion_read_state,
    serialize_project_uploaded_file,
)
from .discussion_services import (
    create_project_discussion_message,
    get_or_create_project_discussion,
    get_project_authorized_memberships,
    get_project_discussion_unread_count,
    get_project_membership_map_by_user_id,
    get_project_read_states,
    mark_project_discussion_read,
)
from .models import Project
from .permissions import (
    IsProjectMemberOrWorkspaceManager,
    get_workspace_project_code_map,
)


def _get_scoped_project(workspace_id, project_id):
    return get_object_or_404(
        Project.objects.select_related("workspace"),
        id=project_id,
        workspace_id=workspace_id,
    )


class ProjectDiscussionView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMemberOrWorkspaceManager]

    def get(self, request, workspace_id, project_id):
        project = _get_scoped_project(workspace_id, project_id)
        conversation = get_or_create_project_discussion(project)
        memberships, assigned_membership_ids = get_project_authorized_memberships(project)
        membership_map = get_project_membership_map_by_user_id(project)
        participant_ids = [str(m.user_id) for m in memberships]
        participants = [
            serialize_discussion_participant(m, assigned_membership_ids)
            for m in memberships
        ]

        last_message = (
            conversation.messages.select_related(
                "sender",
                "attachment",
                "conversation",
                "conversation__project",
            )
            .defer("attachment__file_data")
            .order_by("-created_at", "-id")
            .first()
        )
        read_states = get_project_read_states(
            conversation,
            authorized_user_ids=participant_ids,
        )
        unread_count = get_project_discussion_unread_count(conversation, request.user)

        return Response(
            {
                "id": str(conversation.id),
                "project_id": str(project.id),
                "project_name": project.name,
                "workspace_id": str(project.workspace_id),
                "workspace_name": project.workspace.name,
                "participants": participants,
                "participant_ids": participant_ids,
                "unread_count": unread_count,
                "read_states": [
                    serialize_discussion_read_state(state) for state in read_states
                ],
                "last_message": (
                    ProjectMessageSerializer(
                        last_message,
                        context={"membership_map": membership_map},
                    ).data
                    if last_message
                    else None
                ),
                "last_message_at": (
                    conversation.last_message_at.isoformat()
                    if conversation.last_message_at
                    else None
                ),
                "created_at": conversation.created_at.isoformat(),
            },
            status=status.HTTP_200_OK,
        )


class ProjectDiscussionMessagesView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMemberOrWorkspaceManager]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request, workspace_id, project_id):
        project = _get_scoped_project(workspace_id, project_id)
        conversation = get_or_create_project_discussion(project)
        memberships, _ = get_project_authorized_memberships(project)
        membership_map = get_project_membership_map_by_user_id(project)
        participant_ids = [str(m.user_id) for m in memberships]

        raw_limit = request.query_params.get("limit", "30")
        try:
            limit = max(1, min(int(raw_limit), 100))
        except (TypeError, ValueError):
            limit = 30

        qs = conversation.messages.select_related(
            "sender",
            "attachment",
            "conversation",
            "conversation__project",
        ).defer("attachment__file_data")

        before = (request.query_params.get("before") or "").strip()
        if before:
            anchor_msg = None
            try:
                anchor_uuid = uuid.UUID(before)
                anchor_msg = conversation.messages.filter(id=anchor_uuid).first()
            except (TypeError, ValueError):
                anchor_msg = None

            if anchor_msg is not None:
                qs = qs.filter(
                    Q(created_at__lt=anchor_msg.created_at)
                    | Q(created_at=anchor_msg.created_at, id__lt=anchor_msg.id)
                )
            else:
                parsed_ts = parse_datetime(before)
                if parsed_ts is not None:
                    qs = qs.filter(created_at__lt=parsed_ts)
                else:
                    return Response(
                        {"error": "Invalid pagination cursor."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

        rows = list(qs.order_by("-created_at", "-id")[: limit + 1])
        has_more = len(rows) > limit
        rows = rows[:limit]
        rows.reverse()

        next_before = str(rows[0].id) if has_more and rows else None
        read_states = get_project_read_states(
            conversation,
            authorized_user_ids=participant_ids,
        )
        unread_count = get_project_discussion_unread_count(conversation, request.user)

        serializer = ProjectMessageSerializer(
            rows,
            many=True,
            context={"membership_map": membership_map},
        )

        return Response(
            {
                "conversation_id": str(conversation.id),
                "project_id": str(project.id),
                "workspace_id": str(project.workspace_id),
                "results": serializer.data,
                "has_more": has_more,
                "next_before": next_before,
                "limit": limit,
                "unread_count": unread_count,
                "read_states": [
                    serialize_discussion_read_state(state) for state in read_states
                ],
                "participant_ids": participant_ids,
            },
            status=status.HTTP_200_OK,
        )

    @transaction.atomic
    def post(self, request, workspace_id, project_id):
        membership = get_workspace_membership(request.user, workspace_id)
        project = _get_scoped_project(workspace_id, project_id)
        conversation = get_or_create_project_discussion(project)

        input_serializer = ProjectMessageCreateSerializer(data=request.data)
        input_serializer.is_valid(raise_exception=True)

        uploaded_file = input_serializer.validated_data.get("file")
        workspace_file = None
        if uploaded_file is not None:
            workspace_file = create_workspace_or_project_file(
                membership=membership,
                user=request.user,
                uploaded_file=uploaded_file,
                custom_name=input_serializer.validated_data.get("name", ""),
                project=project,
            )

        msg = create_project_discussion_message(
            conversation,
            request.user,
            input_serializer.validated_data.get("content", ""),
            attachment=workspace_file,
        )

        memberships, _ = get_project_authorized_memberships(project)
        membership_map = get_project_membership_map_by_user_id(project)
        participant_ids = [str(m.user_id) for m in memberships]
        read_states = get_project_read_states(
            conversation,
            authorized_user_ids=participant_ids,
        )

        msg_data = ProjectMessageSerializer(
            msg,
            context={"membership_map": membership_map},
        ).data

        sender_read_state = next(
            (s for s in read_states if str(s.user_id) == str(request.user.id)),
            None,
        )
        response_payload = {
            "message": msg_data,
            "conversation_id": str(conversation.id),
            "project_id": str(project.id),
            "workspace_id": str(project.workspace_id),
            "participant_ids": participant_ids,
            "read_state": (
                serialize_discussion_read_state(sender_read_state)
                if sender_read_state
                else None
            ),
            "read_states": [
                serialize_discussion_read_state(state) for state in read_states
            ],
        }

        # When posted directly via HTTP (e.g. multipart file upload or socket fallback),
        # broadcast the new message in real time across active project & participant rooms.
        if is_realtime_enabled() and not verify_internal_node_request(request):
            emit_realtime_event(
                event="project-chat:message",
                room=f"project-chat:{project.id}",
                user_ids=participant_ids,
                payload={
                    "conversationId": str(conversation.id),
                    "projectId": str(project.id),
                    "workspaceId": str(project.workspace_id),
                    "message": msg_data,
                    "readState": response_payload["read_state"],
                    "readStates": response_payload["read_states"],
                    "participantIds": participant_ids,
                },
                on_commit=True,
            )

        return Response(
            response_payload,
            status=status.HTTP_201_CREATED,
        )


class ProjectDiscussionReadView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMemberOrWorkspaceManager]

    def post(self, request, workspace_id, project_id):
        project = _get_scoped_project(workspace_id, project_id)
        conversation = get_or_create_project_discussion(project)

        input_serializer = ProjectDiscussionReadInputSerializer(data=request.data)
        input_serializer.is_valid(raise_exception=True)

        message_id = input_serializer.validated_data.get("message_id")
        try:
            read_state, advanced = mark_project_discussion_read(
                conversation,
                request.user,
                message_id=message_id,
            )
        except ValueError as exc:
            return Response(
                {"error": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        memberships, _ = get_project_authorized_memberships(project)
        participant_ids = [str(m.user_id) for m in memberships]
        read_states = get_project_read_states(
            conversation,
            authorized_user_ids=participant_ids,
        )
        unread_count = get_project_discussion_unread_count(conversation, request.user)

        return Response(
            {
                "conversation_id": str(conversation.id),
                "project_id": str(project.id),
                "workspace_id": str(project.workspace_id),
                "reader_id": str(request.user.id),
                "reader": serialize_discussion_read_state(read_state),
                "advanced": advanced,
                "unread_count": unread_count,
                "participant_ids": participant_ids,
                "read_states": [
                    serialize_discussion_read_state(state) for state in read_states
                ],
            },
            status=status.HTTP_200_OK,
        )


class ProjectFilesView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMemberOrWorkspaceManager]
    parser_classes = [MultiPartParser, FormParser]

    def get(self, request, workspace_id, project_id):
        membership = get_workspace_membership(request.user, workspace_id)
        project = _get_scoped_project(workspace_id, project_id)
        search_q = (request.query_params.get("q") or "").strip()
        project_code = get_workspace_project_code_map(project.workspace).get(
            project.id
        ) or f"PRJ-{str(project.id).split('-')[0][:4].upper()}"
        is_manager = membership.role == WorkspaceMembership.Role.MANAGER

        project_files_qs = (
            WorkspaceFile.objects.filter(
                workspace=project.workspace,
                project=project,
            )
            .select_related("uploaded_by", "project")
            .defer("file_data")
            .order_by("-uploaded_at", "-id")
        )
        attachments_qs = (
            TaskAttachment.objects.filter(task__project=project)
            .select_related("task", "uploaded_by")
            .defer("file_data")
            .order_by("-uploaded_at", "-id")
        )
        if search_q:
            project_files_qs = project_files_qs.filter(
                Q(name__icontains=search_q)
                | Q(uploaded_by__email__icontains=search_q)
                | Q(uploaded_by__first_name__icontains=search_q)
                | Q(uploaded_by__last_name__icontains=search_q)
            )
            attachments_qs = attachments_qs.filter(
                Q(original_filename__icontains=search_q)
                | Q(task__title__icontains=search_q)
            )

        project_file_rows = list(project_files_qs)
        attachment_rows = list(attachments_qs)

        serialized_project_files = [
            serialize_project_uploaded_file(
                wf,
                workspace_id=str(project.workspace_id),
                project=project,
                project_code=project_code,
                current_user_id=request.user.id,
                is_manager=is_manager,
            )
            for wf in project_file_rows
        ]
        serialized_attachments = ProjectAttachmentItemSerializer(
            attachment_rows,
            many=True,
            context={
                "workspace_id": str(project.workspace_id),
                "project_id": str(project.id),
                "project_name": project.name,
                "project_code": project_code,
            },
        ).data

        merged_results = sorted(
            [*serialized_project_files, *serialized_attachments],
            key=lambda item: item.get("uploaded_at") or "",
            reverse=True,
        )

        return Response(
            {
                "project_id": str(project.id),
                "workspace_id": str(project.workspace_id),
                "project_name": project.name,
                "project_code": project_code,
                "count": len(merged_results),
                "project_files_count": len(serialized_project_files),
                "task_attachments_count": len(serialized_attachments),
                "results": merged_results,
            },
            status=status.HTTP_200_OK,
        )

    @transaction.atomic
    def post(self, request, workspace_id, project_id):
        membership = get_workspace_membership(request.user, workspace_id)
        project = _get_scoped_project(workspace_id, project_id)
        serializer = WorkspaceFileUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        workspace_file = create_workspace_or_project_file(
            membership=membership,
            user=request.user,
            uploaded_file=serializer.validated_data["file"],
            custom_name=serializer.validated_data.get("name", ""),
            project=project,
        )

        project_code = get_workspace_project_code_map(project.workspace).get(
            project.id
        ) or f"PRJ-{str(project.id).split('-')[0][:4].upper()}"
        is_manager = membership.role == WorkspaceMembership.Role.MANAGER

        return Response(
            serialize_project_uploaded_file(
                workspace_file,
                workspace_id=str(project.workspace_id),
                project=project,
                project_code=project_code,
                current_user_id=request.user.id,
                is_manager=is_manager,
            ),
            status=status.HTTP_201_CREATED,
        )


class ProjectFileDetailView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMemberOrWorkspaceManager]

    @transaction.atomic
    def delete(self, request, workspace_id, project_id, file_id):
        membership = get_workspace_membership(request.user, workspace_id)
        project = _get_scoped_project(workspace_id, project_id)
        workspace_file = get_object_or_404(
            WorkspaceFile.objects.select_related("uploaded_by", "project").defer(
                "file_data"
            ),
            id=file_id,
            workspace=project.workspace,
            project=project,
        )

        delete_workspace_or_project_file(
            membership=membership,
            user=request.user,
            workspace_file=workspace_file,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)
