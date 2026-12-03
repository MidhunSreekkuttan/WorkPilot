from datetime import timedelta

from django.db.models import (
    Count,
    OuterRef,
    Subquery,
    IntegerField,
    BooleanField,
    Prefetch,
    Value,
)
from django.db.models.functions import Coalesce
from django.utils import timezone

from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated

from .models import Workspace, WorkspaceMembership
from .dashboard_serializers import WorkspaceDashboardSerializer

from projects.models import Project
from tasks.models import Task
from activity.models import ActivityLog

class WorkspaceDashboardView(APIView):
    permission_classes=[IsAuthenticated]
    
    def get(self, request):
        user = request.user
        
        # Consider a user online if last_seen_at is within 5 minutes.
        online_threshold = timezone.now() - timedelta(minutes=5)
        
        # Get the current user's membership role.
        current_membership = (
            WorkspaceMembership.objects.filter(
                workspace_id=OuterRef("pk"),
                user=user,
                status=WorkspaceMembership.Status.ACTIVE
            ).values("role")[:1]
        )
        
        # Get the current user's pin preference for each workspace.
        current_pin_query = (
            WorkspaceMembership.objects.filter(
                workspace_id=OuterRef("pk"),
                user=user,
                status=WorkspaceMembership.Status.ACTIVE
            ).values("is_pinned")[:1]
        )
        
        # Count active workspace members.
        member_count_query = (
            WorkspaceMembership.objects.filter(
                workspace_id=OuterRef("pk"),
                status=WorkspaceMembership.Status.ACTIVE
            )
            .order_by()
            .values("workspace_id")
            .annotate(total=Count("pk"))
            .values("total")[:1]
        )
        
        # Count projects in each workspace.
        project_count_query = (
            Project.objects
            .filter(workspace_id=OuterRef("pk"))
            .order_by()
            .values("workspace_id")
            .annotate(total=Count("pk"))
            .values("total")[:1]
        )
        
        # Count all tasks in each workspace.
        total_tasks_query = (
            Task.objects
            .filter(project__workspace_id=OuterRef("pk"))
            .order_by()
            .values("project__workspace_id")
            .annotate(total=Count("pk"))
            .values("total")[:1]
        )
        
        # Count completed tasks.
        completed_tasks_query = (
            Task.objects
            .filter(
                project__workspace_id=OuterRef("pk"),
                status=Task.Status.COMPLETED,
            )
            .order_by()
            .values("project__workspace_id")
            .annotate(total=Count("pk"))
            .values("total")[:1]
        )
        
        # Count open tasks (everything except completed).
        active_tasks_query = (
            Task.objects
            .filter(project__workspace_id=OuterRef("pk"))
            .exclude(status=Task.Status.COMPLETED)
            .order_by()
            .values("project__workspace_id")
            .annotate(total=Count("pk"))
            .values("total")[:1]
        )
        
        # Count recently online members.
        online_count_query = (
            WorkspaceMembership.objects
            .filter(
                workspace_id=OuterRef("pk"),
                status=WorkspaceMembership.Status.ACTIVE,
                user__last_seen_at__gte=online_threshold,
            )
            .order_by()
            .values("workspace_id")
            .annotate(total=Count("pk"))
            .values("total")[:1]
        )
        
        # Get the latest activity recorded in this workspace.
        last_activity_query = (
            ActivityLog.objects
            .filter(workspace_id=OuterRef("pk"))
            .order_by("-created_at")
            .values("created_at")[:1]
        )
        
        # Fetch only the four newest active members for avatar previews.
        member_preview_queryset = (
            WorkspaceMembership.objects
            .filter(status=WorkspaceMembership.Status.ACTIVE)
            .select_related("user")
            .order_by("-joined_at")[:4]
        )
        
        workspaces = (
            Workspace.objects
            .filter(
                memberships__user=user,
                memberships__status=WorkspaceMembership.Status.ACTIVE,
            )
            .annotate(
                current_role=Subquery(current_membership),

                is_pinned=Coalesce(
                    Subquery(
                        current_pin_query,
                        output_field=BooleanField()
                    ),
                    Value(False),
                    output_field=BooleanField()                    
                ),
                
                member_count=Coalesce(
                    Subquery(
                        member_count_query,
                        output_field=IntegerField()
                    ),
                    Value(0),
                    output_field=IntegerField()
                ),

                projects_count=Coalesce(
                    Subquery(
                        project_count_query,
                        output_field=IntegerField()
                    ),
                    Value(0),
                    output_field=IntegerField()
                ),

                total_tasks_count=Coalesce(
                    Subquery(
                        total_tasks_query,
                        output_field=IntegerField()
                    ),
                    Value(0),
                    output_field=IntegerField()
                ),

                completed_tasks_count=Coalesce(
                    Subquery(
                        completed_tasks_query,
                        output_field=IntegerField()
                    ),
                    Value(0),
                    output_field=IntegerField()
                ),

                active_tasks_count=Coalesce(
                    Subquery(
                        active_tasks_query,
                        output_field=IntegerField()
                    ),
                    Value(0),
                    output_field=IntegerField()
                ),

                online_count=Coalesce(
                    Subquery(
                        online_count_query,
                        output_field=IntegerField()
                    ),
                    Value(0),
                    output_field=IntegerField()
                ),

                last_active=Subquery(last_activity_query),
            )
            .prefetch_related(
                Prefetch(
                    "memberships",
                    queryset=member_preview_queryset,
                    to_attr="dashboard_members",
                )
            )
            .distinct()
            .order_by("-created_at")
        )
        
        serializer = WorkspaceDashboardSerializer(workspaces, many=True)
        
        return Response(serializer.data)