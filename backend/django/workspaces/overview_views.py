from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db.models import Count, Exists, OuterRef, Prefetch, Q
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from activity.models import ActivityLog
from projects.models import Project, ProjectMembership
from tasks.models import Task

from .models import WorkspaceMembership
from .overview_serializers import (
    WorkspaceOverviewActivitySerializer,
    WorkspaceOverviewProjectSerializer,
    WorkspaceOverviewSquadMemberSerializer,
    WorkspaceOverviewTaskSerializer,
)
from .permissions import get_workspace_membership

User = get_user_model()


def _build_velocity_trend(tasks_list, now):
    """Aggregate 5 contiguous 7-day completion buckets ending today."""
    local_now = timezone.localtime(now)
    today_start = local_now.replace(hour=0, minute=0, second=0, microsecond=0)
    today_end = today_start + timedelta(days=1)

    buckets = []
    # Build oldest -> newest (4 weeks ago up to current week)
    for weeks_ago in range(4, -1, -1):
        end = today_end - timedelta(days=weeks_ago * 7)
        start = end - timedelta(days=7)

        completed_count = 0
        created_count = 0
        for task in tasks_list:
            created_at = timezone.localtime(task.created_at) if timezone.is_aware(task.created_at) else task.created_at
            if start <= created_at < end:
                created_count += 1

            if task.status == Task.Status.COMPLETED:
                completed_ref = task.completed_at or task.updated_at
                completed_ts = timezone.localtime(completed_ref) if timezone.is_aware(completed_ref) else completed_ref
                if start <= completed_ts < end:
                    completed_count += 1

        label = "This Wk" if weeks_ago == 0 else start.strftime("%b %d")
        range_end_display = (end - timedelta(days=1)).strftime("%b %d")
        buckets.append({
            "label": label,
            "range_label": f"{start.strftime('%b %d')} - {range_end_display}",
            "completed_count": completed_count,
            "created_count": created_count,
            "pct": 0,
            "active": weeks_ago == 0,
        })

    max_completed = max((b["completed_count"] for b in buckets), default=0)
    if max_completed > 0:
        for bucket in buckets:
            bucket["pct"] = round((bucket["completed_count"] / max_completed) * 100)

    return buckets


def _find_next_deadline(projects_list, tasks_list, now):
    """Return the earliest upcoming non-completed project or task deadline."""
    today = timezone.localdate(now)
    candidates = []

    for project in projects_list:
        if project.due_date and project.status not in (
            Project.Status.COMPLETED,
            Project.Status.ARCHIVED,
        ):
            if project.due_date >= today:
                days_left = (project.due_date - today).days
                candidates.append((
                    project.due_date,
                    project.due_date.isoformat(),
                    project.name,
                    days_left,
                ))

    for task in tasks_list:
        if task.due_date and task.status != Task.Status.COMPLETED:
            task_date = (
                timezone.localtime(task.due_date).date()
                if timezone.is_aware(task.due_date)
                else task.due_date.date()
            )
            if task_date >= today:
                days_left = (task_date - today).days
                candidates.append((
                    task_date,
                    task.due_date.isoformat(),
                    task.title,
                    days_left,
                ))

    if not candidates:
        return None, None, None

    _, iso_date, label, days_left = min(candidates, key=lambda item: item[0])
    return iso_date, label, days_left


def _build_kpis(
    tasks_list,
    projects_list,
    membership,
    now,
    activities_today_count,
    velocity_trend,
):
    """Compute real KPI metrics from workspace projects, tasks, and activity logs."""
    total_tasks = len(tasks_list)
    completed_tasks = sum(1 for t in tasks_list if t.status == Task.Status.COMPLETED)
    open_tasks = total_tasks - completed_tasks
    in_progress_tasks = sum(1 for t in tasks_list if t.status == Task.Status.IN_PROGRESS)
    in_review_tasks = sum(1 for t in tasks_list if t.status == Task.Status.IN_REVIEW)
    blocked_tasks = sum(1 for t in tasks_list if t.status == Task.Status.BLOCKED)
    overdue_tasks = sum(
        1
        for t in tasks_list
        if t.status != Task.Status.COMPLETED and t.due_date and t.due_date < now
    )
    high_priority_open = sum(
        1
        for t in tasks_list
        if t.status != Task.Status.COMPLETED
        and t.priority in (Task.Priority.HIGH, Task.Priority.URGENT)
    )

    my_tasks = [t for t in tasks_list if t.assigned_to_id == membership.id]
    my_total = len(my_tasks)
    my_pending = sum(1 for t in my_tasks if t.status != Task.Status.COMPLETED)
    my_in_review = sum(1 for t in my_tasks if t.status == Task.Status.IN_REVIEW)

    completion_rate = round((completed_tasks / total_tasks) * 100, 1) if total_tasks else 0

    healthy_tasks = sum(
        1
        for t in tasks_list
        if t.status != Task.Status.BLOCKED
        and not (t.status != Task.Status.COMPLETED and t.due_date and t.due_date < now)
    )
    on_time_health_pct = round((healthy_tasks / total_tasks) * 100, 1) if total_tasks else 100

    cycle_days = [
        max(0.0, (t.completed_at - t.created_at).total_seconds() / 86400.0)
        for t in tasks_list
        if t.status == Task.Status.COMPLETED and t.completed_at and t.created_at
    ]
    avg_cycle_days = round(sum(cycle_days) / len(cycle_days), 1) if cycle_days else None

    completed_this_week = velocity_trend[-1]["completed_count"] if velocity_trend else 0
    completed_prev_week = velocity_trend[-2]["completed_count"] if len(velocity_trend) >= 2 else 0
    wow_delta_pct = (
        round(((completed_this_week - completed_prev_week) / completed_prev_week) * 100, 1)
        if completed_prev_week > 0
        else None
    )
    weekly_avg = round(
        sum(b["completed_count"] for b in velocity_trend) / len(velocity_trend),
        1,
    ) if velocity_trend else 0.0

    projects_total = len(projects_list)
    projects_active = sum(1 for p in projects_list if p.status == Project.Status.ACTIVE)
    projects_completed = sum(1 for p in projects_list if p.status == Project.Status.COMPLETED)
    projects_on_hold = sum(1 for p in projects_list if p.status == Project.Status.ON_HOLD)
    projects_draft = sum(1 for p in projects_list if p.status == Project.Status.DRAFT)

    next_due_date, next_due_label, next_due_days = _find_next_deadline(
        projects_list,
        tasks_list,
        now,
    )

    return {
        "completion_rate": completion_rate,
        "completed_tasks_count": completed_tasks,
        "total_tasks_count": total_tasks,
        "open_tasks_count": open_tasks,
        "in_progress_tasks_count": in_progress_tasks,
        "in_review_tasks_count": in_review_tasks,
        "blocked_tasks_count": blocked_tasks,
        "overdue_tasks_count": overdue_tasks,
        "high_priority_open_count": high_priority_open,
        "completed_this_week": completed_this_week,
        "completed_prev_week": completed_prev_week,
        "wow_delta_pct": wow_delta_pct,
        "weekly_avg": weekly_avg,
        "avg_cycle_days": avg_cycle_days,
        "projects_total": projects_total,
        "projects_active": projects_active,
        "projects_completed": projects_completed,
        "projects_on_hold": projects_on_hold,
        "projects_draft": projects_draft,
        "my_total_tasks": my_total,
        "my_pending_tasks": my_pending,
        "my_in_review_tasks": my_in_review,
        "activities_today_count": activities_today_count,
        "on_time_health_pct": on_time_health_pct,
        "next_due_date": next_due_date,
        "next_due_label": next_due_label,
        "next_due_days": next_due_days,
    }


class WorkspaceOverviewView(APIView):
    """Return real-time workspace overview metrics, projects, tasks, squad roster, and activity."""

    permission_classes = [IsAuthenticated]

    def get(self, request, workspace_id):
        membership = get_workspace_membership(request.user, workspace_id)
        workspace = membership.workspace
        now = timezone.now()

        # Keep the current user's online presence fresh without extra save signals.
        if not request.user.last_seen_at or (now - request.user.last_seen_at) > timedelta(seconds=60):
            User.objects.filter(pk=request.user.pk).update(last_seen_at=now)
            request.user.last_seen_at = now

        online_threshold = now - timedelta(minutes=5)
        is_manager = membership.role == WorkspaceMembership.Role.MANAGER

        # Fetch projects with annotations and active project contributors.
        project_members_prefetch = Prefetch(
            "memberships",
            queryset=(
                ProjectMembership.objects
                .filter(membership__status=WorkspaceMembership.Status.ACTIVE)
                .select_related("membership__user")
                .order_by("joined_at")
            ),
            to_attr="active_project_memberships",
        )
        is_member_subquery = ProjectMembership.objects.filter(
            project_id=OuterRef("pk"),
            membership=membership,
        )
        projects_list = list(
            Project.objects
            .filter(workspace=workspace)
            .select_related("created_by")
            .annotate(
                member_count=Count(
                    "memberships",
                    filter=Q(memberships__membership__status=WorkspaceMembership.Status.ACTIVE),
                    distinct=True,
                ),
                tasks_total=Count("tasks", distinct=True),
                tasks_done=Count(
                    "tasks",
                    filter=Q(tasks__status=Task.Status.COMPLETED),
                    distinct=True,
                ),
                my_tasks_count=Count(
                    "tasks",
                    filter=Q(tasks__assigned_to=membership),
                    distinct=True,
                ),
                is_member=Exists(is_member_subquery),
            )
            .prefetch_related(project_members_prefetch)
            .order_by("created_at")
        )
        for index, project in enumerate(projects_list, start=1):
            project.code = f"PRJ-{index:02d}"
        projects_list.reverse()  # Show newest projects first while keeping stable PRJ-XX codes.

        # Scope tasks to match Task permission rules: managers see all, members see project/assigned tasks.
        tasks_qs = (
            Task.objects
            .filter(project__workspace=workspace)
            .select_related("project", "assigned_to__user", "created_by")
        )
        if not is_manager:
            tasks_qs = tasks_qs.filter(
                Q(project__memberships__membership=membership) | Q(assigned_to=membership)
            ).distinct()
        tasks_list = list(tasks_qs.order_by("-created_at"))

        # Fetch active squad roster with workspace-wide open task counts.
        squad_members = list(
            WorkspaceMembership.objects
            .filter(workspace=workspace, status=WorkspaceMembership.Status.ACTIVE)
            .select_related("user")
            .annotate(
                active_tasks_count=Count(
                    "assigned_tasks",
                    filter=(
                        Q(assigned_tasks__project__workspace=workspace)
                        & ~Q(assigned_tasks__status=Task.Status.COMPLETED)
                    ),
                    distinct=True,
                )
            )
        )
        squad_members.sort(
            key=lambda m: (0 if m.role == WorkspaceMembership.Role.MANAGER else 1, m.joined_at)
        )

        # Map each member to their latest visible open task for the squad roster badge.
        member_current_task = {}
        for task in tasks_list:
            if task.assigned_to_id and task.status != Task.Status.COMPLETED:
                if task.assigned_to_id not in member_current_task:
                    member_current_task[task.assigned_to_id] = task

        online_count = sum(
            1
            for m in squad_members
            if m.user.last_seen_at and m.user.last_seen_at >= online_threshold
        )

        activities_today_count = ActivityLog.objects.filter(
            workspace=workspace,
            created_at__gte=now - timedelta(hours=24),
        ).count()
        recent_activities = list(
            ActivityLog.objects
            .filter(workspace=workspace)
            .select_related("actor")
            .order_by("-created_at")[:10]
        )

        velocity_trend = _build_velocity_trend(tasks_list, now)
        kpis = _build_kpis(
            tasks_list=tasks_list,
            projects_list=projects_list,
            membership=membership,
            now=now,
            activities_today_count=activities_today_count,
            velocity_trend=velocity_trend,
        )

        payload = {
            "workspace": {
                "id": str(workspace.id),
                "name": workspace.name,
                "slug": workspace.slug,
                "description": workspace.description,
                "avatar_color": workspace.avatar_color,
                "role": membership.role,
                "current_membership_id": str(membership.id),
                "member_count": len(squad_members),
                "online_count": online_count,
                "created_at": workspace.created_at.isoformat(),
            },
            "kpis": kpis,
            "projects": WorkspaceOverviewProjectSerializer(projects_list, many=True).data,
            "tasks": WorkspaceOverviewTaskSerializer(
                tasks_list,
                many=True,
                context={"current_membership_id": membership.id},
            ).data,
            "squad_roster": WorkspaceOverviewSquadMemberSerializer(
                squad_members,
                many=True,
                context={
                    "online_threshold": online_threshold,
                    "member_current_task": member_current_task,
                },
            ).data,
            "velocity_trend": velocity_trend,
            "activities": WorkspaceOverviewActivitySerializer(recent_activities, many=True).data,
        }

        return Response(payload, status=status.HTTP_200_OK)