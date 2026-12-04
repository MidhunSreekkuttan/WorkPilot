from django.db.models import (
    BooleanField,
    Count,
    IntegerField,
    OuterRef,
    Prefetch,
    Q,
    Subquery,
    Value,
)
from django.db.models.functions import Coalesce
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from activity.models import ActivityLog
from projects.models import Project
from tasks.models import Task

from .dashboard_serializers import (
    WorkspaceDashboardActivitySerializer,
    WorkspaceDashboardSerializer,
)
from .models import Workspace, WorkspaceMembership


def _get_dashboard_workspaces_queryset(user):
    """Build annotated workspace queryset scoped to the authenticated user."""
    current_membership = (
        WorkspaceMembership.objects.filter(
            workspace_id=OuterRef("pk"),
            user=user,
            status=WorkspaceMembership.Status.ACTIVE,
        ).values("role")[:1]
    )

    current_pin_query = (
        WorkspaceMembership.objects.filter(
            workspace_id=OuterRef("pk"),
            user=user,
            status=WorkspaceMembership.Status.ACTIVE,
        ).values("is_pinned")[:1]
    )

    member_count_query = (
        WorkspaceMembership.objects.filter(
            workspace_id=OuterRef("pk"),
            status=WorkspaceMembership.Status.ACTIVE,
        )
        .order_by()
        .values("workspace_id")
        .annotate(total=Count("pk"))
        .values("total")[:1]
    )

    project_count_query = (
        Project.objects.filter(workspace_id=OuterRef("pk"))
        .order_by()
        .values("workspace_id")
        .annotate(total=Count("pk"))
        .values("total")[:1]
    )

    total_tasks_query = (
        Task.objects.filter(project__workspace_id=OuterRef("pk"))
        .order_by()
        .values("project__workspace_id")
        .annotate(total=Count("pk"))
        .values("total")[:1]
    )

    completed_tasks_query = (
        Task.objects.filter(
            project__workspace_id=OuterRef("pk"),
            status=Task.Status.COMPLETED,
        )
        .order_by()
        .values("project__workspace_id")
        .annotate(total=Count("pk"))
        .values("total")[:1]
    )

    active_tasks_query = (
        Task.objects.filter(project__workspace_id=OuterRef("pk"))
        .exclude(status=Task.Status.COMPLETED)
        .order_by()
        .values("project__workspace_id")
        .annotate(total=Count("pk"))
        .values("total")[:1]
    )

    last_activity_query = (
        ActivityLog.objects.filter(workspace_id=OuterRef("pk"))
        .order_by("-created_at")
        .values("created_at")[:1]
    )

    active_members_queryset = (
        WorkspaceMembership.objects.filter(status=WorkspaceMembership.Status.ACTIVE)
        .select_related("user")
        .order_by("-joined_at")
    )

    return (
        Workspace.objects.filter(
            memberships__user=user,
            memberships__status=WorkspaceMembership.Status.ACTIVE,
        )
        .annotate(
            current_role=Subquery(current_membership),
            is_pinned=Coalesce(
                Subquery(current_pin_query, output_field=BooleanField()),
                Value(False),
                output_field=BooleanField(),
            ),
            member_count=Coalesce(
                Subquery(member_count_query, output_field=IntegerField()),
                Value(0),
                output_field=IntegerField(),
            ),
            projects_count=Coalesce(
                Subquery(project_count_query, output_field=IntegerField()),
                Value(0),
                output_field=IntegerField(),
            ),
            total_tasks_count=Coalesce(
                Subquery(total_tasks_query, output_field=IntegerField()),
                Value(0),
                output_field=IntegerField(),
            ),
            completed_tasks_count=Coalesce(
                Subquery(completed_tasks_query, output_field=IntegerField()),
                Value(0),
                output_field=IntegerField(),
            ),
            active_tasks_count=Coalesce(
                Subquery(active_tasks_query, output_field=IntegerField()),
                Value(0),
                output_field=IntegerField(),
            ),
            last_active=Subquery(last_activity_query),
        )
        .prefetch_related(
            Prefetch(
                "memberships",
                queryset=active_members_queryset,
                to_attr="active_dashboard_members",
            )
        )
        .distinct()
        .order_by("-created_at")
    )


class WorkspaceDashboardView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        workspaces = _get_dashboard_workspaces_queryset(request.user)
        serializer = WorkspaceDashboardSerializer(workspaces, many=True)
        return Response(serializer.data)


class WorkspaceHomeDashboardView(APIView):
    """
    Aggregated home dashboard endpoint returning real workspace cards,
    permission-scoped project/task statistics, and recent cross-workspace activity.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        my_memberships = list(
            WorkspaceMembership.objects.filter(
                user=user,
                status=WorkspaceMembership.Status.ACTIVE,
            ).values("id", "workspace_id", "role")
        )

        if not my_memberships:
            return Response(
                {
                    "workspaces": [],
                    "stats": {
                        "total_workspaces": 0,
                        "active_projects": 0,
                        "total_projects": 0,
                        "tasks_in_progress": 0,
                        "completed_tasks": 0,
                        "open_tasks": 0,
                    },
                    "recent_activities": [],
                }
            )

        active_workspace_ids = [m["workspace_id"] for m in my_memberships]
        managed_workspace_ids = [
            m["workspace_id"]
            for m in my_memberships
            if m["role"] == WorkspaceMembership.Role.MANAGER
        ]
        member_membership_ids = [
            m["id"]
            for m in my_memberships
            if m["role"] != WorkspaceMembership.Role.MANAGER
        ]

        project_agg = Project.objects.filter(
            workspace_id__in=active_workspace_ids
        ).aggregate(
            active_projects=Count(
                "pk",
                filter=Q(status=Project.Status.ACTIVE),
                distinct=True,
            ),
            total_projects=Count(
                "pk",
                filter=~Q(status=Project.Status.ARCHIVED),
                distinct=True,
            ),
        )

        # Match task permission boundaries: managers see all workspace tasks;
        # members see tasks in projects they belong to or tasks directly assigned to them.
        visible_tasks_filter = Q(project__workspace_id__in=managed_workspace_ids)
        if member_membership_ids:
            visible_tasks_filter |= Q(
                project__workspace_id__in=active_workspace_ids,
                project__memberships__membership_id__in=member_membership_ids,
            ) | Q(assigned_to_id__in=member_membership_ids)

        task_agg = Task.objects.filter(visible_tasks_filter).aggregate(
            tasks_in_progress=Count(
                "pk",
                filter=Q(status=Task.Status.IN_PROGRESS),
                distinct=True,
            ),
            completed_tasks=Count(
                "pk",
                filter=Q(status=Task.Status.COMPLETED),
                distinct=True,
            ),
            open_tasks=Count(
                "pk",
                filter=~Q(status=Task.Status.COMPLETED),
                distinct=True,
            ),
        )

        workspaces = list(
            _get_dashboard_workspaces_queryset(user).order_by(
                "-is_pinned", "-created_at"
            )
        )

        recent_activities = list(
            ActivityLog.objects.filter(workspace_id__in=active_workspace_ids)
            .select_related("actor", "workspace")
            .order_by("-created_at")[:6]
        )

        return Response(
            {
                "workspaces": WorkspaceDashboardSerializer(workspaces, many=True).data,
                "stats": {
                    "total_workspaces": len(active_workspace_ids),
                    "active_projects": project_agg["active_projects"] or 0,
                    "total_projects": project_agg["total_projects"] or 0,
                    "tasks_in_progress": task_agg["tasks_in_progress"] or 0,
                    "completed_tasks": task_agg["completed_tasks"] or 0,
                    "open_tasks": task_agg["open_tasks"] or 0,
                },
                "recent_activities": WorkspaceDashboardActivitySerializer(
                    recent_activities, many=True
                ).data,
            }
        )
