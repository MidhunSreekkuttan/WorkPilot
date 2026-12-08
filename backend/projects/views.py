from django.db import transaction
from django.db.models import BooleanField, Count, Exists, OuterRef, Prefetch, Q, Value
from django.shortcuts import get_object_or_404
from django.utils import timezone

from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from activity.models import ActivityLog
from notifications.models import Notification
from notifications.services import (
    create_bulk_notifications,
    create_notification,
    get_actor_display_name,
)
from tasks.models import Task
from workspaces.models import WorkspaceMembership
from workspaces.overview_serializers import WorkspaceOverviewActivitySerializer
from workspaces.permissions import (
    get_workspace_membership,
    get_workspace_memberships_by_user_id,
    require_workspace_manager,
)

from .models import Project, ProjectMembership
from .permissions import (
    IsProjectMemberOrWorkspaceManager,
    get_workspace_project,
    get_workspace_project_code_map,
    require_project_member_or_manager,
)
from .services import emit_project_membership_changed
from .serializers import (
    AddProjectMemberSerializer,
    ProjectCreateSerializer,
    ProjectMemberSerializer,
    ProjectSerializer,
    ProjectUpdateSerializer
)

def get_annotated_projects_queryset(workspace, current_membership):
    is_member_subquery = ProjectMembership.objects.filter(
        project_id=OuterRef("pk"),
        membership=current_membership
    )
    is_manager = current_membership.role == WorkspaceMembership.Role.MANAGER
    can_access_expr = (
        Value(True, output_field=BooleanField())
        if is_manager
        else Exists(is_member_subquery)
    )
    active_members_prefetch = Prefetch(
        "memberships",
        queryset=(
            ProjectMembership.objects
            .filter(membership__status=WorkspaceMembership.Status.ACTIVE)
            .select_related("membership__user")
            .order_by("joined_at")
        ),
        to_attr="active_project_memberships",
    )

    return (
        Project.objects.filter(workspace=workspace).select_related("created_by").annotate(
            member_count=Count(
                "memberships",
                filter=Q(memberships__membership__status=WorkspaceMembership.Status.ACTIVE),
                distinct=True,
            ),
            tasks_total=Count("tasks", distinct=True),
            tasks_done=Count(
                "tasks",
                filter=Q(tasks__status=Task.Status.COMPLETED),
                distinct=True
            ),
            my_tasks_count=Count(
                "tasks",
                filter=Q(tasks__assigned_to=current_membership),
                distinct=True
            ),
            is_member=Exists(is_member_subquery),
            can_access=can_access_expr,
        ).prefetch_related(active_members_prefetch).order_by("-created_at")
    )
    
class ProjectListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, workspace_id):
        membership = get_workspace_membership(request.user, workspace_id)
        projects = get_annotated_projects_queryset(membership.workspace, membership)

        # Optional filters (?status=active&search=gateway&mine=true)
        status_filter = request.query_params.get("status", "").strip().lower()
        if status_filter and status_filter != "all":
            projects = projects.filter(status=status_filter)

        search_query = request.query_params.get("search", "").strip()
        if search_query:
            projects = projects.filter(
                Q(name__icontains=search_query) | Q(description__icontains=search_query)
            )

        mine_only = request.query_params.get("mine", "").strip().lower()
        if mine_only in ("true", "1"):
            projects = projects.filter(memberships__membership=membership)

        code_map = get_workspace_project_code_map(membership.workspace)
        project_list = list(projects)
        for proj in project_list:
            proj.code = code_map.get(proj.id)

        serializer = ProjectSerializer(
            project_list,
            many=True,
            context={
                "memberships_by_user_id": get_workspace_memberships_by_user_id(
                    membership.workspace
                ),
                "is_workspace_manager": (
                    membership.role == WorkspaceMembership.Role.MANAGER
                ),
                "today": timezone.localdate(),
            },
        )
        return Response(serializer.data, status=status.HTTP_200_OK)

    @transaction.atomic
    def post(self, request, workspace_id):
        membership = get_workspace_membership(request.user, workspace_id)
        require_workspace_manager(membership)
        
        serializer = ProjectCreateSerializer(
            data=request.data,
            context={
                "request":request,
                "membership":membership
            }
        )
        
        serializer.is_valid(raise_exception=True)
        project = serializer.save()
        
        ActivityLog.objects.create(
            workspace=membership.workspace,
            actor=request.user,
            action="project.create",
            target_type="project",
            target_id=str(project.id),
            summary=f'Create project "{project.name}"',
            metadata={"status" : project.status},
        )

        initial_member_users = [
            pm.membership.user
            for pm in ProjectMembership.objects.filter(
                project=project,
                membership__status=WorkspaceMembership.Status.ACTIVE,
            ).select_related("membership__user")
        ]
        if initial_member_users:
            actor_name = get_actor_display_name(request.user)
            create_bulk_notifications(
                recipients=initial_member_users,
                actor=request.user,
                workspace=membership.workspace,
                project=project,
                category=Notification.Category.PROJECT,
                notification_type=Notification.NotificationType.PROJECT_MEMBER_ADDED,
                priority=Notification.Priority.MEDIUM,
                title="Added to Project",
                message=f'{actor_name} added you to project "{project.name}".',
                target_url=f"/work-space/{membership.workspace_id}/projects/{project.id}",
            )
        
        annotated_project = get_annotated_projects_queryset(
            membership.workspace, membership
        ).get(id=project.id)
        annotated_project.code = get_workspace_project_code_map(membership.workspace).get(project.id)

        emit_project_membership_changed(
            workspace=membership.workspace,
            project=project,
            action="created",
            actor_id=request.user.id,
        )

        return Response(
            ProjectSerializer(
                annotated_project,
                context={
                    "memberships_by_user_id": get_workspace_memberships_by_user_id(
                        membership.workspace
                    ),
                    "is_workspace_manager": True,
                    "today": timezone.localdate(),
                },
            ).data,
            status=status.HTTP_201_CREATED
        )
        
class ProjectDetailView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMemberOrWorkspaceManager]

    def _serialize_project_detail(self, project, membership):
        now = timezone.now()
        project.code = get_workspace_project_code_map(membership.workspace).get(
            project.id
        )

        project_tasks = list(
            Task.objects.filter(project=project).only(
                "id",
                "status",
                "priority",
                "due_date",
                "assigned_to_id",
            )
        )
        task_breakdown = {
            "total": len(project_tasks),
            "todo": 0,
            "in_progress": 0,
            "in_review": 0,
            "blocked": 0,
            "completed": 0,
            "high_urgent": 0,
            "high_urgent_open": 0,
            "overdue": 0,
        }
        member_task_counts = {}
        task_id_strings = []

        for task in project_tasks:
            task_id_strings.append(str(task.id))
            if task.status in task_breakdown:
                task_breakdown[task.status] += 1

            is_completed = task.status == Task.Status.COMPLETED
            if task.priority in (Task.Priority.HIGH, Task.Priority.URGENT):
                task_breakdown["high_urgent"] += 1
                if not is_completed:
                    task_breakdown["high_urgent_open"] += 1

            if not is_completed and task.due_date and task.due_date < now:
                task_breakdown["overdue"] += 1

            if task.assigned_to_id:
                counts = member_task_counts.setdefault(
                    task.assigned_to_id,
                    {"active": 0, "completed": 0},
                )
                if is_completed:
                    counts["completed"] += 1
                else:
                    counts["active"] += 1

        activity_filter = Q(target_type="project", target_id=str(project.id))
        if task_id_strings:
            activity_filter |= Q(target_type="task", target_id__in=task_id_strings)

        recent_activities = list(
            ActivityLog.objects.filter(workspace=membership.workspace)
            .filter(activity_filter)
            .select_related("actor")
            .order_by("-created_at")[:25]
        )

        memberships_by_user_id = get_workspace_memberships_by_user_id(
            membership.workspace
        )
        data = ProjectSerializer(
            project,
            context={
                "memberships_by_user_id": memberships_by_user_id,
                "member_task_counts": member_task_counts,
                "is_workspace_manager": (
                    membership.role == WorkspaceMembership.Role.MANAGER
                ),
                "today": timezone.localdate(now),
            },
        ).data
        data["task_breakdown"] = task_breakdown
        data["recent_activities"] = WorkspaceOverviewActivitySerializer(
            recent_activities,
            many=True,
        ).data
        return data

    def get(self, request, workspace_id, project_id):
        membership = get_workspace_membership(request.user, workspace_id)

        project = get_object_or_404(
            get_annotated_projects_queryset(membership.workspace, membership),
            id=project_id
        )
        require_project_member_or_manager(membership, project)

        return Response(
            self._serialize_project_detail(project, membership),
            status=status.HTTP_200_OK,
        )
    
    def patch(self, request, workspace_id, project_id):
        membership, project = get_workspace_project(
            request.user,
            workspace_id,
            project_id,
            require_manager=True
        )

        previous_status = project.status
        previous_status_display = project.get_status_display()
        
        serializer = ProjectUpdateSerializer(
            project,
            data=request.data,
            partial=True
        )
        serializer.is_valid(raise_exception=True)
        project = serializer.save()
        
        ActivityLog.objects.create(
            workspace=membership.workspace,
            actor=request.user,
            action="project.updated",
            target_type="project",
            target_id=str(project.id),
            summary=f'Updated project "{project.name}"',
            metadata={"status" : project.status}
        )

        if previous_status != project.status:
            project_member_users = [
                pm.membership.user
                for pm in ProjectMembership.objects.filter(
                    project=project,
                    membership__status=WorkspaceMembership.Status.ACTIVE,
                ).select_related("membership__user")
            ] + [project.created_by]
            actor_name = get_actor_display_name(request.user)
            create_bulk_notifications(
                recipients=project_member_users,
                actor=request.user,
                workspace=membership.workspace,
                project=project,
                category=Notification.Category.PROJECT,
                notification_type=Notification.NotificationType.PROJECT_STATUS_CHANGED,
                priority=Notification.Priority.MEDIUM,
                title="Project Status Updated",
                message=(
                    f'{actor_name} changed "{project.name}" status from '
                    f'{previous_status_display} to {project.get_status_display()}.'
                ),
                target_url=f"/work-space/{membership.workspace_id}/projects/{project.id}",
                data={
                    "old_status": previous_status,
                    "new_status": project.status,
                },
            )
        
        annotated_project = get_annotated_projects_queryset(membership.workspace, membership).get(id=project.id)

        emit_project_membership_changed(
            workspace=membership.workspace,
            project=project,
            action="updated",
            actor_id=request.user.id,
        )

        return Response(
            self._serialize_project_detail(annotated_project, membership),
            status=status.HTTP_200_OK,
        )
    
    def delete(self, request, workspace_id, project_id):
        membership, project = get_workspace_project(
            request.user,
            workspace_id,
            project_id,
            require_manager=True
        )
        
        project_name = project.name
        project_id_str = str(project.id)
        project.delete()
        
        ActivityLog.objects.create(
            workspace=membership.workspace,
            actor=request.user,
            action="project.delete",
            target_type="project",
            target_id=project_id_str,
            summary=f'Deleted project "{project_name}"'
        )
        
        return Response(status=status.HTTP_204_NO_CONTENT)
    
class ProjectMembersView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMemberOrWorkspaceManager]
    
    def get(self, request, workspace_id, project_id):
        membership, project = get_workspace_project(request.user, workspace_id, project_id)
        require_project_member_or_manager(membership, project)
        
        members = (
            ProjectMembership.objects.filter(
                project=project,
                membership__status=WorkspaceMembership.Status.ACTIVE,
            )
            .select_related("membership__user")
            .order_by("joined_at")
        )
        
        serializer = ProjectMemberSerializer(
            members,
            many=True,
        )
        return Response(serializer.data, status=status.HTTP_200_OK)
    
    @transaction.atomic
    def post(self, request, workspace_id, project_id):
        members, project = get_workspace_project(
            request.user,
            workspace_id,
            project_id,
            require_manager=True
        )
        
        serializer = AddProjectMemberSerializer(
            data=request.data,
            context={
                "workspace":members.workspace,
                "project":project
            }
        )
        serializer.is_valid(raise_exception=True)
        
        target_membership = serializer.context["target_membership"]
        
        project_member = ProjectMembership.objects.create(
            project=project,
            membership=target_membership,
            added_by=request.user
        )
        
        ActivityLog.objects.create(
            workspace=members.workspace,
            actor=request.user,
            action="project.member_added",
            target_type="project",
            target_id=str(project.id),
            summary=f'Added {target_membership.user.email} to "{project.name}"'
        )

        actor_name = get_actor_display_name(request.user)
        create_notification(
            recipient=target_membership.user,
            actor=request.user,
            workspace=members.workspace,
            project=project,
            category=Notification.Category.PROJECT,
            notification_type=Notification.NotificationType.PROJECT_MEMBER_ADDED,
            priority=Notification.Priority.MEDIUM,
            title="Added to Project",
            message=f'{actor_name} added you to project "{project.name}".',
            target_url=f"/work-space/{members.workspace_id}/projects/{project.id}",
        )

        emit_project_membership_changed(
            workspace=members.workspace,
            project=project,
            action="added",
            actor_id=request.user.id,
            membership_id=target_membership.id,
            target_user_id=target_membership.user_id,
        )
        
        return Response(
            ProjectMemberSerializer(project_member).data,
            status=status.HTTP_201_CREATED
        )
        
class ProjectMemberDetailView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMemberOrWorkspaceManager]
    
    @transaction.atomic
    def delete(self, request, workspace_id, project_id, membership_id):
        membership, project = get_workspace_project(
            request.user,
            workspace_id,
            project_id,
            require_manager=True
        )
        
        project_member = get_object_or_404(
            ProjectMembership.objects.select_related("membership__user"),
            project=project,
            membership_id=membership_id
        )
        
        removed_email = project_member.membership.user.email
        removed_user_id = project_member.membership.user_id
        
        # Unassign open tasks in this project belonging to the removed member.
        Task.objects.filter(
            project=project,
            assigned_to_id=membership_id,
        ).exclude(status=Task.Status.COMPLETED).update(assigned_to=None)
        
        project_member.delete()
        
        ActivityLog.objects.create(
            workspace=membership.workspace,
            actor=request.user,
            action="project.member_removed",
            target_type="project",
            target_id=str(project.id),
            summary=f'Removed {removed_email} from "{project.name}"',
            metadata={"membership_id": str(membership_id)},
        )

        emit_project_membership_changed(
            workspace=membership.workspace,
            project=project,
            action="removed",
            actor_id=request.user.id,
            membership_id=membership_id,
            target_user_id=removed_user_id,
        )
        
        return Response(status=status.HTTP_204_NO_CONTENT)