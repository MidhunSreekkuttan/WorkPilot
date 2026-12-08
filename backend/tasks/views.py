from pathlib import Path
from io import BytesIO
import uuid

from django.db import transaction
from django.db.models import Count, Q
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone

from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from activity.models import ActivityLog
from notifications.models import Notification
from notifications.services import (
    create_bulk_notifications,
    create_notification,
    extract_mentioned_users,
    get_actor_display_name,
    get_task_target_url,
)
from projects.models import Project
from projects.permissions import (
    IsProjectMemberOrWorkspaceManager,
    get_workspace_project_code_map,
    require_project_member_or_manager,
)
from projects.services import emit_project_task_changed
from workspaces.models import WorkspaceMembership
from workspaces.permissions import (
    get_workspace_membership,
    get_workspace_memberships_by_user_id,
)
from .models import Task, TaskComment, TaskAttachment

from .permissions import (
    get_project_context,
    get_task_context, 
    require_manager,
    require_assigned_member,
    resolve_task_status_for_role,
)

from .serializers import (
    TaskSerializer,
    TaskWriteSerializer,
    TaskStatusUpdateSerializer,
    TaskCommentSerializer,
    TaskAttachmentSerializer,
    TaskAttachmentUploadSerializer
)

# helper
def _annotate_task_queryset(queryset):
    return (
        queryset.select_related(
            "project",
            "created_by",
            "assigned_to__user",
        )
        .annotate(
            attachments_count=Count("attachments", distinct=True),
            comments_count=Count("comments", distinct=True),
        )
        .order_by("-created_at")
    )


def get_task_queryset(project):
    return _annotate_task_queryset(Task.objects.filter(project=project))


def get_task_serializer_context(membership, project=None, *, workspace=None):
    """Build shared context so TaskSerializer avoids N+1 workspace queries."""
    target_workspace = workspace or project.workspace
    return {
        "memberships_by_user_id": get_workspace_memberships_by_user_id(target_workspace),
        "project_code_map": get_workspace_project_code_map(target_workspace),
        "current_membership_id": membership.id,
        "now": timezone.now(),
    }


def apply_task_filters(tasks, request, membership):
    """Apply shared task list filters and safe ordering."""
    project_filter = request.query_params.get("project", "").strip()
    if project_filter and project_filter != "all":
        tasks = tasks.filter(project_id=project_filter)

    status_filter = request.query_params.get("status", "").strip().lower()
    if status_filter and status_filter != "all":
        tasks = tasks.filter(status=status_filter)

    priority_filter = request.query_params.get("priority", "").strip().lower()
    if priority_filter and priority_filter != "all":
        tasks = tasks.filter(priority=priority_filter)

    search = request.query_params.get("search", "").strip()
    if search:
        tasks = tasks.filter(
            Q(title__icontains=search) | Q(description__icontains=search)
        )

    mine = request.query_params.get("mine", "").strip().lower()
    if mine in ("true", "1"):
        tasks = tasks.filter(assigned_to=membership)

    assignee = request.query_params.get("assignee", "").strip()
    if assignee:
        tasks = tasks.filter(assigned_to_id=assignee)

    overdue = request.query_params.get("overdue", "").strip().lower()
    if overdue in ("true", "1"):
        tasks = tasks.filter(due_date__lt=timezone.now()).exclude(
            status=Task.Status.COMPLETED
        )

    ordering = request.query_params.get("ordering", "-created_at")
    allowed_ordering = {
        "created_at",
        "-created_at",
        "due_date",
        "-due_date",
        "priority",
        "-priority",
        "title",
        "-title",
    }
    if ordering not in allowed_ordering:
        ordering = "-created_at"

    return tasks.order_by(ordering)


class WorkspaceTaskListView(APIView):
    """List tasks across a workspace scoped to the caller's role and project access."""

    permission_classes = [IsAuthenticated]

    def get(self, request, workspace_id):
        membership = get_workspace_membership(request.user, workspace_id)
        workspace = membership.workspace

        project_filter = request.query_params.get("project", "").strip()
        if project_filter and project_filter != "all":
            try:
                project_uuid = uuid.UUID(project_filter)
            except (ValueError, TypeError):
                raise ValidationError({"project": "Invalid project ID format."})
            target_project = get_object_or_404(
                Project,
                id=project_uuid,
                workspace=workspace,
            )
            require_project_member_or_manager(membership, target_project)

        tasks = _annotate_task_queryset(
            Task.objects.filter(project__workspace=workspace)
        )
        if membership.role != membership.Role.MANAGER:
            tasks = tasks.filter(project__memberships__membership=membership).distinct()

        tasks = apply_task_filters(tasks, request, membership)
        serializer = TaskSerializer(
            tasks,
            many=True,
            context=get_task_serializer_context(membership, workspace=workspace),
        )
        return Response(serializer.data, status=status.HTTP_200_OK)
    
def create_task_activity(workspace, actor, task, action, summery, metadata=None):
    
    ActivityLog.objects.create(
        workspace=workspace,
        actor=actor,
        action=action,
        target_type="task",
        target_id=str(task.id),
        summary=summery,
        metadata=metadata or {}
    )
    
TASK_PRIORITY_RANK = {
    Task.Priority.LOW: 0,
    Task.Priority.MEDIUM: 1,
    Task.Priority.HIGH: 2,
    Task.Priority.URGENT: 3,
}


def _get_workspace_role_map(workspace):
    memberships = list(
        WorkspaceMembership.objects.filter(
            workspace=workspace,
            status=WorkspaceMembership.Status.ACTIVE,
        ).select_related("user")
    )
    role_by_user_id = {m.user_id: m.role for m in memberships}
    return memberships, role_by_user_id
    
def sync_task_completion(task):
    if task.status == Task.Status.COMPLETED:
        if not task.completed_at:
            task.completed_at = timezone.now()
            task.save(update_fields=["completed_at", "updated_at"])
    elif task.completed_at:
        task.completed_at = None
        task.save(update_fields=["completed_at", "updated_at"])
            
# Task List / Create
class TaskListCreateView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMemberOrWorkspaceManager]
    
    def get(self, request, workspace_id, project_id):
        membership, project = get_project_context(
            request.user,
            workspace_id,
            project_id
        )
        
        tasks = apply_task_filters(get_task_queryset(project), request, membership)

        serializers = TaskSerializer(
            tasks,
            many=True,
            context=get_task_serializer_context(membership, project),
        )

        return Response(serializers.data, status=status.HTTP_200_OK)
    
    @transaction.atomic
    def post(self, request, workspace_id, project_id):
        
        membership, project = get_project_context(
            request.user,
            workspace_id,
            project_id
        )
        
        require_manager(membership)
        
        serializer = TaskWriteSerializer(
            data=request.data,
            context={
                "request": request,
                "project": project
            }
        )
        serializer.is_valid(raise_exception=True)
        task = serializer.save()
        
        # Activity log
        create_task_activity(
            workspace=membership.workspace,
            actor=request.user,
            task=task,
            action="task.created",
            summery=f'Created task "{task.title}"',
            metadata={
                "status":task.status,
                "priority":task.priority
            }
        )
        
        # Notify assignee
        if task.assigned_to:
            actor_name = get_actor_display_name(request.user)
            create_notification(
                recipient=task.assigned_to.user,
                actor=request.user,
                workspace=membership.workspace,
                project=project,
                task=task,
                category=Notification.Category.TASK,
                notification_type=Notification.NotificationType.TASK_ASSIGNED,
                priority=Notification.Priority.HIGH,
                title="New Task Assigned",
                message=f'{actor_name} assigned you "{task.title}" in {project.name}.',
                target_url=get_task_target_url(
                    membership.workspace_id,
                    project.id,
                    task.id,
                    recipient_role=task.assigned_to.role,
                    is_assignee=True,
                ),
            )
            
        task = get_task_queryset(project).get(id=task.id)
        emit_project_task_changed(
            workspace=membership.workspace,
            project=project,
            task_id=task.id,
            action="created",
            actor_id=request.user.id,
            assignee_user_id=(
                task.assigned_to.user_id if task.assigned_to_id and task.assigned_to else None
            ),
        )
        
        return Response(
            TaskSerializer(
                task,
                context=get_task_serializer_context(membership, project),
            ).data,
            status=status.HTTP_201_CREATED
        )
    
    # Task Detail / Update / Delete
class TaskDetailView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMemberOrWorkspaceManager]
        
    def get(self, request, workspace_id, project_id, task_id):
        membership, project, task = get_task_context(
            request.user,
            workspace_id,
            project_id,
            task_id
        )
            
        task = get_task_queryset(project).get(id=task.id)
            
        serializer = TaskSerializer(
            task,
            context=get_task_serializer_context(membership, project),
        )
            
        return Response(serializer.data, status=status.HTTP_200_OK)
        
    @transaction.atomic
    def patch(self, request, workspace_id, project_id, task_id):
        membership, project, task = get_task_context(
            request.user,
            workspace_id,
            project_id,
            task_id
            )
            
        previous_status = task.status
        previous_assignee_id = task.assigned_to_id
        previous_assignee_user_id = (
            task.assigned_to.user_id if task.assigned_to_id and task.assigned_to else None
        )
        previous_priority = task.priority
        previous_due_date = task.due_date
            
        if membership.role == membership.Role.MANAGER:
            # Managers can update all task details.
            serializer = TaskWriteSerializer(
                task,
                data=request.data,
                partial=True,
                context={
                    "request": request,
                    "project": project,
                    "membership": membership,
                }
            )
        else:
            # Members can update only their own assigned task status.
            require_assigned_member(membership, task)
                
            extra_fields = (set(request.data.keys())) - {"status"}
                
            if extra_fields:
                raise ValidationError({
                        "detail":("Members can only update the task status.")
                })
                    
            serializer = TaskStatusUpdateSerializer(
                task,
                data=request.data,
                partial=True,
                context={
                    "membership": membership,
                },
            )
                
        serializer.is_valid(raise_exception=True)

        routed_to_review = bool(getattr(serializer, "routed_to_review", False))
        if "membership" not in getattr(serializer, "context", {}) and "status" in serializer.validated_data:
            resolved_status, resolved_route = resolve_task_status_for_role(
                membership=membership,
                current_status=previous_status,
                requested_status=serializer.validated_data.get("status"),
            )
            if not routed_to_review and resolved_route:
                routed_to_review = True
            serializer.validated_data["status"] = resolved_status

        task = serializer.save()
            
        sync_task_completion(task)
            
        actor_name = get_actor_display_name(request.user)
        active_memberships, role_by_user_id = _get_workspace_role_map(
            membership.workspace
        )
        assignee_user_id = (
            task.assigned_to.user_id if task.assigned_to_id and task.assigned_to else None
        )

        # Activity log
        if previous_status != task.status:
            create_task_activity(
                workspace=membership.workspace,
                actor=request.user,
                task=task,
                action="task.status_updated",
                summery=(
                    f'Changed "{task.title}" status '
                    f'from {previous_status} to {task.status}.'
                ),
                metadata={
                    "old_status": previous_status,
                    "new_status": task.status
                }
            )

            if task.status in (Task.Status.IN_REVIEW, Task.Status.COMPLETED):
                is_review = task.status == Task.Status.IN_REVIEW
                assignee_user = (
                    task.assigned_to.user
                    if task.assigned_to_id and task.assigned_to
                    else None
                )
                is_manager_approval = (
                    not is_review
                    and membership.role == WorkspaceMembership.Role.MANAGER
                    and assignee_user is not None
                    and assignee_user.id != request.user.id
                )
                recipients = [
                    m.user
                    for m in active_memberships
                    if m.role == WorkspaceMembership.Role.MANAGER
                ] + [task.created_by]
                if is_manager_approval:
                    recipients = [
                        u for u in recipients if u.id != assignee_user.id
                    ]

                create_bulk_notifications(
                    recipients=recipients,
                    actor=request.user,
                    workspace=membership.workspace,
                    project=project,
                    task=task,
                    category=Notification.Category.TASK,
                    notification_type=(
                        Notification.NotificationType.TASK_REVIEW_REQUESTED
                        if is_review
                        else Notification.NotificationType.TASK_STATUS_UPDATED
                    ),
                    priority=Notification.Priority.MEDIUM,
                    title="Task Ready for Review" if is_review else "Task Completed",
                    message=(
                        f'{actor_name} submitted "{task.title}" for review.'
                        if is_review
                        else f'{actor_name} marked "{task.title}" as completed.'
                    ),
                    target_url_resolver=lambda user: get_task_target_url(
                        membership.workspace_id,
                        project.id,
                        task.id,
                        recipient_role=role_by_user_id.get(user.id),
                        is_assignee=(assignee_user_id == user.id),
                    ),
                )

                if is_manager_approval:
                    create_notification(
                        recipient=assignee_user,
                        actor=request.user,
                        workspace=membership.workspace,
                        project=project,
                        task=task,
                        category=Notification.Category.TASK,
                        notification_type=Notification.NotificationType.TASK_STATUS_UPDATED,
                        priority=Notification.Priority.MEDIUM,
                        title="Task Approved & Completed",
                        message=(
                            f'{actor_name} approved "{task.title}" and marked it completed.'
                        ),
                        target_url=get_task_target_url(
                            membership.workspace_id,
                            project.id,
                            task.id,
                            recipient_role=task.assigned_to.role,
                            is_assignee=True,
                        ),
                    )
            elif (
                membership.role == WorkspaceMembership.Role.MANAGER
                and previous_status in (Task.Status.IN_REVIEW, Task.Status.COMPLETED)
                and task.status in (Task.Status.TODO, Task.Status.IN_PROGRESS, Task.Status.BLOCKED)
            ):
                if task.assigned_to:
                    create_notification(
                        recipient=task.assigned_to.user,
                        actor=request.user,
                        workspace=membership.workspace,
                        project=project,
                        task=task,
                        category=Notification.Category.TASK,
                        notification_type=Notification.NotificationType.TASK_REVISION_REQUESTED,
                        priority=Notification.Priority.MEDIUM,
                        title="Revision Requested",
                        message=(
                            f'{actor_name} moved "{task.title}" back to '
                            f'{task.get_status_display()} for revisions.'
                        ),
                        target_url=get_task_target_url(
                            membership.workspace_id,
                            project.id,
                            task.id,
                            recipient_role=task.assigned_to.role,
                            is_assignee=True,
                        ),
                    )
            else:
                create_notification(
                    recipient=task.created_by,
                    actor=request.user,
                    workspace=membership.workspace,
                    project=project,
                    task=task,
                    category=Notification.Category.TASK,
                    notification_type=Notification.NotificationType.TASK_STATUS_UPDATED,
                    priority=Notification.Priority.MEDIUM,
                    title="Task Status Updated",
                    message=(
                        f'{actor_name} updated "{task.title}" to '
                        f'{task.get_status_display()}.'
                    ),
                    target_url=get_task_target_url(
                        membership.workspace_id,
                        project.id,
                        task.id,
                        recipient_role=role_by_user_id.get(task.created_by_id),
                        is_assignee=(assignee_user_id == task.created_by_id),
                    ),
                )

        # Notify newly assigned member.
        if previous_assignee_id != task.assigned_to_id:
            create_task_activity(
                workspace=membership.workspace,
                actor=request.user,
                task=task,
                action="task.assigned",
                summery=f'Updated assignee for "{task.title}"'
            )

            if task.assigned_to:
                create_notification(
                    recipient=task.assigned_to.user,
                    actor=request.user,
                    workspace=membership.workspace,
                    project=project,
                    task=task,
                    category=Notification.Category.TASK,
                    notification_type=Notification.NotificationType.TASK_ASSIGNED,
                    priority=Notification.Priority.HIGH,
                    title="Task Assigned to You",
                    message=f'{actor_name} assigned you "{task.title}" in {project.name}.',
                    target_url=get_task_target_url(
                        membership.workspace_id,
                        project.id,
                        task.id,
                        recipient_role=task.assigned_to.role,
                        is_assignee=True,
                    ),
                )

        # Notify existing assignee when priority escalates or deadline changes.
        if (
            membership.role == WorkspaceMembership.Role.MANAGER
            and task.assigned_to
            and previous_assignee_id == task.assigned_to_id
        ):
            assignee_url = get_task_target_url(
                membership.workspace_id,
                project.id,
                task.id,
                recipient_role=task.assigned_to.role,
                is_assignee=True,
            )
            if TASK_PRIORITY_RANK.get(task.priority, 1) > TASK_PRIORITY_RANK.get(
                previous_priority, 1
            ):
                create_notification(
                    recipient=task.assigned_to.user,
                    actor=request.user,
                    workspace=membership.workspace,
                    project=project,
                    task=task,
                    category=Notification.Category.TASK,
                    notification_type=Notification.NotificationType.TASK_PRIORITY_CHANGED,
                    priority=Notification.Priority.MEDIUM,
                    title="Task Priority Escalated",
                    message=(
                        f'{actor_name} escalated "{task.title}" from '
                        f'{previous_priority.title()} to {task.get_priority_display()}.'
                    ),
                    target_url=assignee_url,
                )

            if previous_due_date != task.due_date:
                due_label = (
                    task.due_date.strftime("%b %d, %Y %H:%M UTC")
                    if task.due_date
                    else "cleared"
                )
                create_notification(
                    recipient=task.assigned_to.user,
                    actor=request.user,
                    workspace=membership.workspace,
                    project=project,
                    task=task,
                    category=Notification.Category.TASK,
                    notification_type=Notification.NotificationType.TASK_DEADLINE_CHANGED,
                    priority=Notification.Priority.MEDIUM,
                    title="Task Deadline Updated",
                    message=(
                        f'{actor_name} updated the due date on "{task.title}" ({due_label}).'
                    ),
                    target_url=assignee_url,
                )
                    
        task = get_task_queryset(project).get(id=task.id)
        emit_project_task_changed(
            workspace=membership.workspace,
            project=project,
            task_id=task.id,
            action="updated",
            actor_id=request.user.id,
            assignee_user_id=(
                task.assigned_to.user_id if task.assigned_to_id and task.assigned_to else None
            ),
            previous_assignee_user_id=previous_assignee_user_id,
        )
            
        response_data = TaskSerializer(
            task,
            context=get_task_serializer_context(membership, project),
        ).data
        if routed_to_review:
            response_data["submitted_for_review"] = True
            response_data["workflow_message"] = (
                "Task submitted for manager review. It will be marked completed once a manager approves it."
            )

        return Response(
            response_data,
            status=status.HTTP_200_OK
        )
            
    def delete(self, request, workspace_id, project_id, task_id):
            
            membership, project, task = get_task_context(
                request.user,
                workspace_id,
                project_id,
                task_id
            )
              
            require_manager(membership)
              
            task_title = task.title
            task_id_value = str(task.id)
            previous_assignee_user_id = (
                task.assigned_to.user_id if task.assigned_to_id and task.assigned_to else None
            )
              
            task.delete()
              
            ActivityLog.objects.create(
                workspace=membership.workspace,
                actor=request.user,
                action="task.delete",
                target_type="task",
                target_id=task_id_value,
                summary=f'Delete task "{task_title}"'
            )

            emit_project_task_changed(
                workspace=membership.workspace,
                project=project,
                task_id=task_id_value,
                action="deleted",
                actor_id=request.user.id,
                previous_assignee_user_id=previous_assignee_user_id,
            )
              
            return Response(status=status.HTTP_204_NO_CONTENT)
          
class TaskCommentsView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMemberOrWorkspaceManager]
    
    def get(self, request, workspace_id, project_id, task_id):
        _, _, task = get_task_context(
            request.user,
            workspace_id,
            project_id,
            task_id
        )
        
        comments = TaskComment.objects.filter(task=task).select_related("author").order_by("-created_at")
        
        serializer = TaskCommentSerializer(comments, many=True)
        
        return Response(serializer.data, status=status.HTTP_200_OK)
    
    def post(self, request, workspace_id, project_id, task_id):
        membership, project, task = get_task_context(
            request.user,
            workspace_id,
            project_id,
            task_id
        )
        
        serializer = TaskCommentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        
        comment = serializer.save(task=task, author=request.user)
        
        create_task_activity(
            workspace=membership.workspace,
            actor=request.user,
            task=task,
            action="task.comment_added",
            summery=f'Added a comment to "{task.title}"'
        )

        actor_name = get_actor_display_name(request.user)
        _, role_by_user_id = _get_workspace_role_map(membership.workspace)
        assignee_user_id = (
            task.assigned_to.user_id if task.assigned_to_id and task.assigned_to else None
        )

        mentioned_users = extract_mentioned_users(
            comment.content,
            workspace=membership.workspace,
            project=project,
        )
        mentioned_user_ids = {user.id for user in mentioned_users}

        if mentioned_users:
            create_bulk_notifications(
                recipients=mentioned_users,
                actor=request.user,
                workspace=membership.workspace,
                project=project,
                task=task,
                category=Notification.Category.TASK,
                notification_type=Notification.NotificationType.TASK_MENTIONED,
                priority=Notification.Priority.MEDIUM,
                title="Mentioned in Task Comment",
                message=f'{actor_name} mentioned you in "{task.title}".',
                target_url_resolver=lambda user: get_task_target_url(
                    membership.workspace_id,
                    project.id,
                    task.id,
                    recipient_role=role_by_user_id.get(user.id),
                    is_assignee=(assignee_user_id == user.id),
                ),
            )

        comment_watchers = []
        if task.assigned_to_id and task.assigned_to:
            comment_watchers.append(task.assigned_to.user)
        if task.created_by:
            comment_watchers.append(task.created_by)
        non_mentioned_watchers = [
            user for user in comment_watchers if user.id not in mentioned_user_ids
        ]
        if non_mentioned_watchers:
            create_bulk_notifications(
                recipients=non_mentioned_watchers,
                actor=request.user,
                workspace=membership.workspace,
                project=project,
                task=task,
                category=Notification.Category.TASK,
                notification_type=Notification.NotificationType.TASK_COMMENT_ADDED,
                priority=Notification.Priority.MEDIUM,
                title="New Comment on Task",
                message=f'{actor_name} commented on "{task.title}".',
                target_url_resolver=lambda user: get_task_target_url(
                    membership.workspace_id,
                    project.id,
                    task.id,
                    recipient_role=role_by_user_id.get(user.id),
                    is_assignee=(assignee_user_id == user.id),
                ),
            )
        
        return Response(TaskCommentSerializer(comment).data, status=status.HTTP_201_CREATED)
    
class TaskCommentDetailView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMemberOrWorkspaceManager]
    
    def get_comment(self, task, comment_id):
        return get_object_or_404(
            TaskComment.objects.select_related("author"),
            id=comment_id,
            task=task
        )
        
    def patch(self, request, workspace_id, project_id, task_id, comment_id):
        
          membership, _, task = get_task_context(
              request.user,
              workspace_id,
              project_id,
              task_id
          )
          
          comment = self.get_comment(
              task,
              comment_id
          )
          
          # Only the author or manager can edit.
          if comment.author_id != request.user.id and membership.role != membership.Role.MANAGER:
              raise PermissionDenied("You cannot edit this comment.")
          
          serializer = TaskCommentSerializer(
              comment,
              data=request.data,
              partial=True
          )
          serializer.is_valid(raise_exception=True)
          
          comment = serializer.save()
          
          return Response(TaskCommentSerializer(comment).data, status=status.HTTP_200_OK)
      
    def delete(self, request, workspace_id, project_id, task_id, comment_id):
        membership, _, task = get_task_context(
            request.user,
            workspace_id,
            project_id,
            task_id,
        )
        
        comment = self.get_comment(
            task,
            comment_id
        )
        
        if comment.author_id != request.user.id and membership.role != membership.Role.MANAGER:
            raise PermissionDenied("You cannot delete this comment.")
        
        comment.delete()
        
        return Response(status=status.HTTP_204_NO_CONTENT)
    
class TaskAttachmentsView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMemberOrWorkspaceManager]
    
    parser_classes = [MultiPartParser, FormParser]
    
    def get(self, request, workspace_id, project_id, task_id):
        _, _, task = get_task_context(
            request.user,
            workspace_id,
            project_id,
            task_id
        )
        
        attachments = TaskAttachment.objects.filter(task=task).select_related("uploaded_by")
        
        serializer = TaskAttachmentSerializer(attachments, many=True)
        
        return Response(serializer.data, status=status.HTTP_200_OK)
    
    def post(self, request, workspace_id, project_id, task_id):
        membership, project, task = get_task_context(
            request.user,
            workspace_id,
            project_id,
            task_id
        )
        
        serializer = TaskAttachmentUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        
        uploaded_file = serializer.validated_data["file"]
        
        # Keep only the filename, not a user-supplied path.
        filename = uploaded_file.name.replace("\\", "/").split("/")[-1][:255]
        
        # Read actual binary contents
        file_data = uploaded_file.read()
        
        attachment = TaskAttachment.objects.create(
            task=task,
            uploaded_by=request.user,
            original_filename=uploaded_file.name,
            content_type=uploaded_file.content_type or "application/octet-stream",
            file_data=file_data,
            size_bytes=len(file_data),
        )
        
        create_task_activity(
            workspace=membership.workspace,
            actor=request.user,
            task=task,
            action="task.attachment_uploaded",
            summery=f'Uploaded "{filename}" to "{task.title}"'
        )

        actor_name = get_actor_display_name(request.user)
        _, role_by_user_id = _get_workspace_role_map(membership.workspace)
        assignee_user_id = (
            task.assigned_to.user_id if task.assigned_to_id and task.assigned_to else None
        )
        attachment_watchers = []
        if task.assigned_to_id and task.assigned_to:
            attachment_watchers.append(task.assigned_to.user)
        if task.created_by:
            attachment_watchers.append(task.created_by)
        if attachment_watchers:
            create_bulk_notifications(
                recipients=attachment_watchers,
                actor=request.user,
                workspace=membership.workspace,
                project=project,
                task=task,
                category=Notification.Category.TASK,
                notification_type=Notification.NotificationType.TASK_ATTACHMENT_UPLOADED,
                priority=Notification.Priority.MEDIUM,
                title="Proof of Work Uploaded",
                message=f'{actor_name} attached "{filename}" to "{task.title}".',
                target_url_resolver=lambda user: get_task_target_url(
                    membership.workspace_id,
                    project.id,
                    task.id,
                    recipient_role=role_by_user_id.get(user.id),
                    is_assignee=(assignee_user_id == user.id),
                ),
            )
        
        return Response(TaskAttachmentSerializer(attachment).data, status=status.HTTP_201_CREATED)
    
class TaskAttachmentDetailView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMemberOrWorkspaceManager]
    
    def get_attachment(self, task, attachment_id):
        return get_object_or_404(
            TaskAttachment.objects.select_related("uploaded_by"),
            id=attachment_id,
            task=task
        )
        
    def delete(self, request, workspace_id,project_id, task_id, attachment_id):
        membership, _, task = get_task_context(
            request.user,
            workspace_id,
            project_id,
            task_id,
        )
        
        attachment = self.get_attachment(
            task,
            attachment_id
        )
        
        # Manager can delete any attachment.
        # Members can delete only their own uploads.
        if membership.role != membership.Role.MANAGER and attachment.uploaded_by_id != request.user.id:
            raise PermissionDenied("You cannot delete this attachment.")
        
        filename = attachment.original_filename
        
        # Delete the physical file before deleting its database record.
        attachment.delete()
        
        create_task_activity(
            workspace=membership.workspace,
            actor=request.user,
            task=task,
            action="task.attachment_deleted",
            summery=f'Removed "{filename}" from "{task.title}"'
        )
        
        return Response(status=status.HTTP_204_NO_CONTENT)
    
class TaskAttachmentDownloadView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMemberOrWorkspaceManager]
    
    def get(self, request, workspace_id, project_id, task_id, attachment_id):
        
        _, _, task = get_task_context(
            request.user,
            workspace_id,
            project_id,
            task_id
        )
        
        attachment = get_object_or_404(
            TaskAttachment,
            id=attachment_id,
            task=task
        )
        
        if not attachment.file_data:
            raise ValidationError({"file": "Attachment file is unavailable."})
        
        return FileResponse(
            BytesIO(bytes(attachment.file_data)),
            as_attachment=True,
            filename=attachment.original_filename,
            content_type=attachment.content_type or "application/octet-stream",
        )