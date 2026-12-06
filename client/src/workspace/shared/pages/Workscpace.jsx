import { useCallback, useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import {
    useNavigate,
    useOutletContext,
    useParams,
    useSearchParams,
} from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import {
    FaFolderOpen,
    FaTachometerAlt,
    FaTasks,
    FaTerminal,
} from "react-icons/fa";
import AxiosInstance from "../../../configs/AxiosInstance";
import {
    getTaskInvalidationKeys,
    invalidateAllTaskQueries,
} from "../../../configs/taskHelpers";
import { PrimaryBtn, SecondaryBtn } from "../../../configs/UseBtn";
import { extractApiError } from "../../../configs/workspaceHelpers";
import { useSocket } from "../../../context/SocketContext";
import { useFetchApi, useMutateApi } from "../../../coustom-hooks/UseCallApi";
import WorkspaceSkeleton from "../components/WorkspaceLoaders";
import WorkspaceHeader from "../components/workspace-home/WorkspaceHeader";
import WorkspaceModals from "../components/workspace-home/WorkspaceModals";
import WorkspaceQuickStats from "../components/workspace-home/WorkspaceQuickStats";
import WorkspaceTaskBoard from "../components/workspace-home/WorkspaceTaskBoard";
import {
    formatRelativeTime,
    formatShortDate,
    getActivityDotColor,
    getProjectVisualStyle,
} from "../components/workspace-home/workspaceHomeHelpers";

const Workspace = () => {
    const { workspaceId } = useParams();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { isUserOnline } = useSocket();
    const outletContext = useOutletContext() || {};
    const rawOutletRole = outletContext.role || "member";
    const normalizedOutletRole = Array.isArray(rawOutletRole)
        ? rawOutletRole[0]
        : rawOutletRole;

    // Inherit staleTime: Infinity from QueryClient defaults
    const {
        data: overviewResponse,
        isLoading,
        isError,
        error,
        refetch,
    } = useFetchApi(
        ["workspace-overview", workspaceId],
        `/workspaces/${workspaceId}/overview/`,
        {
            enabled: Boolean(workspaceId),
        }
    );

    const overview = useMemo(
        () => overviewResponse?.data || {},
        [overviewResponse]
    );
    const workspace = overview.workspace || {};
    const kpis = useMemo(() => overview.kpis || {}, [overview]);

    const workspaceRole = workspace.role || normalizedOutletRole || "member";
    const isManager = workspaceRole === "manager";

    const [userSelectedTaskFilter, setUserSelectedTaskFilter] = useState(null);
    const taskFilter = userSelectedTaskFilter ?? (isManager ? "all" : "mine");
    const [projectFilter, setProjectFilter] = useState("all");
    const [searchQueryParams, setSearchQueryParams] = useSearchParams()
    const [searchQuery, setSearchQuery] = useState(() => searchQueryParams.get("search-project") || "");
    const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
    const [pendingTaskIds, setPendingTaskIds] = useState(() => new Set());

    const handleSearchQuery = useCallback((searchQuery) => {
        setSearchQuery(searchQuery?.trim())
        setSearchQueryParams((prev) => {
            if (searchQuery) {
                prev.set("search-project", searchQuery)
            } else {
                prev.delete("search-project")
            }
            return prev
        })
    }, [setSearchQueryParams])

    useEffect(() => {
        document.body.style.overflow = isAssignModalOpen ? "hidden" : "";
        const handleKeyDown = (e) => {
            if (e.key === "Escape") {
                setIsAssignModalOpen(false);
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => {
            document.body.style.overflow = "";
            window.removeEventListener("keydown", handleKeyDown);
        };
    }, [isAssignModalOpen]);

    const projects = useMemo(() => {
        const apiProjects = Array.isArray(overview.projects)
            ? overview.projects
            : [];
        return apiProjects.map((p) => {
            const style = getProjectVisualStyle(p.status);
            return {
                id: String(p.id),
                code: p.code || "",
                name: p.name || "Untitled Project",
                description: p.description || "",
                status: p.status || "draft",
                statusDisplay: p.status_display || "Draft",
                statusClass: style.badgeClass,
                barColor: style.barColor,
                progress: Math.max(0, Math.min(100, Number(p.progress) || 0)),
                tasksDone: Number(p.tasks_done) || 0,
                tasksTotal: Number(p.tasks_total) || 0,
                dueDate: formatShortDate(p.due_date),
                createdByName: p.created_by_name || "",
                memberCount: Number(p.member_count) || 0,
                isMember: Boolean(p.is_member),
                canAccess:
                    p.can_access !== undefined
                        ? Boolean(p.can_access)
                        : isManager || Boolean(p.is_member),
                members: Array.isArray(p.members)
                    ? p.members.map((m) => ({
                        membershipId: String(m.membership_id),
                        userId: String(m.user_id),
                        fullName: m.full_name || "Member",
                        avatarUrl: m.avatar_url || "",
                        jobTitle: m.job_title || "",
                        workspaceRole: m.workspace_role || "member",
                    }))
                    : [],
            };
        });
    }, [overview.projects, isManager]);

    const tasks = useMemo(() => {
        const apiTasks = Array.isArray(overview.tasks) ? overview.tasks : [];
        return apiTasks.map((t) => ({
            id: String(t.id),
            shortCode:
                t.short_code ||
                `WP-${String(t.id).split("-")[0].slice(0, 6).toUpperCase()}`,
            projectId: String(t.project_id),
            projectName: t.project_name || "Project",
            title: t.title || "",
            description: t.description || "",
            status: t.status || "todo",
            statusDisplay: t.status_display || "To Do",
            priority: t.priority || "medium",
            priorityDisplay: t.priority_display || "Medium",
            dueDate: t.due_date,
            completed: Boolean(t.completed),
            isMine: Boolean(t.is_mine),
            assignee: t.assignee
                ? {
                    membershipId: String(t.assignee.membership_id),
                    userId: String(t.assignee.user_id),
                    fullName: t.assignee.full_name || "Member",
                    avatarUrl: t.assignee.avatar_url || "",
                }
                : null,
        }));
    }, [overview.tasks]);

    const squadRoster = useMemo(() => {
        const apiSquadRoster = Array.isArray(overview.squad_roster)
            ? overview.squad_roster
            : [];
        return apiSquadRoster.map((m) => ({
            id: String(m.id),
            userId: String(m.user_id),
            name: m.name || "Member",
            roleLabel:
                m.job_title ||
                (m.workspace_role === "manager"
                    ? "Workspace Manager"
                    : "Workspace Member"),
            online: isUserOnline(m.user_id),
            avatarUrl: m.avatar_url || "",
            activeTasksCount: Number(m.active_tasks_count) || 0,
            currentTaskCode: m.current_task_code || null,
            currentTaskTitle: m.current_task_title || null,
        }));
    }, [overview.squad_roster, isUserOnline]);

    const velocityBars = useMemo(() => {
        const apiVelocityTrend = Array.isArray(overview.velocity_trend)
            ? overview.velocity_trend
            : [];
        return apiVelocityTrend.map((b) => ({
            label: b.label,
            rangeLabel: b.range_label,
            completedCount: Number(b.completed_count) || 0,
            createdCount: Number(b.created_count) || 0,
            pct: Math.max(0, Math.min(100, Number(b.pct) || 0)),
            active: Boolean(b.active),
        }));
    }, [overview.velocity_trend]);

    const activities = useMemo(() => {
        const apiActivities = Array.isArray(overview.activities)
            ? overview.activities
            : [];
        return apiActivities.slice(0, 10).map((ev) => ({
            id: ev.id,
            actorName: ev.actor_name || "System",
            summary: ev.summary || "",
            time: formatRelativeTime(ev.created_at),
            dotColor: getActivityDotColor(ev.action),
        }));
    }, [overview.activities]);

    const toggleTaskMutation = useMutateApi(
        ({ projectId, taskId, nextStatus }) =>
            AxiosInstance.patch(
                `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/`,
                { status: nextStatus }
            ),
        {
            invalidateKeys: (_data, variables) =>
                getTaskInvalidationKeys(workspaceId, variables.projectId, {
                    taskId: variables.taskId,
                    includeNotifications: true,
                }),
            onMutate: async ({ taskId, nextStatus }) => {
                const queryKey = ["workspace-overview", workspaceId];
                await queryClient.cancelQueries({ queryKey });

                const previousOverview = queryClient.getQueryData(queryKey);
                const nextCompleted = nextStatus === "completed";

                queryClient.setQueryData(queryKey, (oldResponse) => {
                    if (!oldResponse?.data) return oldResponse;
                    const oldData = oldResponse.data;
                    const oldTasks = Array.isArray(oldData.tasks)
                        ? oldData.tasks
                        : [];
                    const targetTask = oldTasks.find(
                        (t) => String(t.id) === String(taskId)
                    );
                    if (!targetTask) return oldResponse;

                    const wasCompleted = Boolean(targetTask.completed);
                    const delta =
                        nextCompleted === wasCompleted ? 0 : nextCompleted ? 1 : -1;
                    const oldKpis = oldData.kpis || {};
                    const totalTasks = Number(oldKpis.total_tasks_count) || 0;
                    const nextCompletedCount = Math.max(
                        0,
                        (Number(oldKpis.completed_tasks_count) || 0) + delta
                    );
                    const nextOpenCount = Math.max(0, totalTasks - nextCompletedCount);
                    const nextRate =
                        totalTasks > 0
                            ? Math.round((nextCompletedCount / totalTasks) * 1000) / 10
                            : 0;
                    const myDelta = targetTask.is_mine ? -delta : 0;

                    return {
                        ...oldResponse,
                        data: {
                            ...oldData,
                            tasks: oldTasks.map((t) =>
                                String(t.id) === String(taskId)
                                    ? {
                                        ...t,
                                        status: nextStatus,
                                        status_display: nextCompleted
                                            ? "Completed"
                                            : "In Progress",
                                        completed: nextCompleted,
                                    }
                                    : t
                            ),
                            projects: Array.isArray(oldData.projects)
                                ? oldData.projects.map((p) => {
                                    if (String(p.id) !== String(targetTask.project_id)) {
                                        return p;
                                    }
                                    const pTotal = Number(p.tasks_total) || 0;
                                    const pDone = Math.max(
                                        0,
                                        (Number(p.tasks_done) || 0) + delta
                                    );
                                    return {
                                        ...p,
                                        tasks_done: pDone,
                                        progress:
                                            pTotal > 0
                                                ? Math.round((pDone / pTotal) * 100)
                                                : 0,
                                    };
                                })
                                : oldData.projects,
                            kpis: {
                                ...oldKpis,
                                completed_tasks_count: nextCompletedCount,
                                open_tasks_count: nextOpenCount,
                                completion_rate: nextRate,
                                my_pending_tasks: Math.max(
                                    0,
                                    (Number(oldKpis.my_pending_tasks) || 0) + myDelta
                                ),
                            },
                        },
                    };
                });

                return { previousOverview };
            },
            onError: (err, _variables, context) => {
                if (context?.previousOverview) {
                    queryClient.setQueryData(
                        ["workspace-overview", workspaceId],
                        context.previousOverview
                    );
                }
                toast.error(extractApiError(err, "Unable to update task status."));
            },
            onSettled: (_data, error, variables) => {
                setPendingTaskIds((prev) => {
                    const updated = new Set(prev);
                    updated.delete(String(variables.taskId));
                    return updated;
                });
                if (error) {
                    invalidateAllTaskQueries(queryClient, workspaceId, variables.projectId, {
                        taskId: variables.taskId,
                        includeNotifications: true,
                    });
                }
            },
        }
    );

    const createTaskMutation = useMutateApi(
        ({ projectId, payload }) =>
            AxiosInstance.post(
                `/workspaces/${workspaceId}/projects/${projectId}/tasks/`,
                payload
            ),
        {
            invalidateKeys: (_data, variables) =>
                getTaskInvalidationKeys(workspaceId, variables.projectId, {
                    includeNotifications: true,
                }),
            onSuccess: () => {
                toast.success("Task created and assigned.");
                setIsAssignModalOpen(false);
            },
            onError: (err) => {
                toast.error(extractApiError(err, "Unable to create task."));
            },
        }
    );

    const handleToggleTask = useCallback(
        (task) => {
            if (!isManager && !task.isMine) return;
            if (pendingTaskIds.has(task.id)) return;

            const nextStatus = task.completed ? "in_progress" : "completed";
            setPendingTaskIds((prev) => {
                const updated = new Set(prev);
                updated.add(task.id);
                return updated;
            });

            toggleTaskMutation.mutate({
                projectId: task.projectId,
                taskId: task.id,
                nextStatus,
            });
        },
        [isManager, pendingTaskIds, toggleTaskMutation]
    );

    const handleOpenAssignModal = useCallback(() => {
        setIsAssignModalOpen(true);
    }, []);

    const handleTaskFilterChange = useCallback((nextFilter) => {
        setUserSelectedTaskFilter(nextFilter);
    }, []);

    const handleResetProjectFilters = useCallback(() => {
        setProjectFilter("all");
        handleSearchQuery("");
    }, []);

    const handleOpenProject = useCallback(
        (projId) => {
            const target = projects.find((p) => p.id === String(projId));
            if (target && !target.canAccess) return;
            navigate(`projects/${projId}`);
        },
        [navigate, projects]
    );
    const handleNavigateProjects = useCallback(() => navigate("projects"), [navigate]);
    const handleNavigateMyTasks = useCallback(() => navigate("my-tasks"), [navigate]);
    const handleNavigateTasks = useCallback(
        () => navigate(isManager ? "tasks" : "my-tasks"),
        [navigate, isManager]
    );
    const handleNavigateMembers = useCallback(() => navigate("members"), [navigate]);
    const handleNavigateFiles = useCallback(() => navigate("files"), [navigate]);

    const filteredProjects = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return projects.filter((p) => {
            if (projectFilter !== "all" && p.status !== projectFilter) return false;
            if (!q) return true;
            return (
                p.name.toLowerCase().includes(q) ||
                p.code.toLowerCase().includes(q) ||
                p.description.toLowerCase().includes(q) ||
                p.createdByName.toLowerCase().includes(q) ||
                p.statusDisplay.toLowerCase().includes(q)
            );
        });
    }, [projects, projectFilter, searchQuery]);

    const filteredTasks = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return tasks.filter((t) => {
            if (taskFilter === "mine" && !t.isMine) return false;
            if (
                taskFilter === "high" &&
                t.priority !== "high" &&
                t.priority !== "urgent"
            ) {
                return false;
            }
            if (!q) return true;
            return (
                t.title.toLowerCase().includes(q) ||
                t.shortCode.toLowerCase().includes(q) ||
                t.id.toLowerCase().includes(q) ||
                t.projectName.toLowerCase().includes(q) ||
                (t.assignee?.fullName || "").toLowerCase().includes(q)
            );
        });
    }, [tasks, taskFilter, searchQuery]);

    const telemetry = useMemo(() => {
        const totalTasksCount = Number(kpis.total_tasks_count) || 0;
        const completedTasksCount = Number(kpis.completed_tasks_count) || 0;
        const openTasksCount = Number(kpis.open_tasks_count) || 0;
        const blockedTasksCount = Number(kpis.blocked_tasks_count) || 0;
        const overdueTasksCount = Number(kpis.overdue_tasks_count) || 0;
        const highPriorityOpenCount = Number(kpis.high_priority_open_count) || 0;
        const completionRate = Number(kpis.completion_rate) || 0;
        const completedThisWeek = Number(kpis.completed_this_week) || 0;
        const wowDeltaPct =
            kpis.wow_delta_pct !== null && kpis.wow_delta_pct !== undefined
                ? Number(kpis.wow_delta_pct)
                : null;
        const weeklyAvg = Number(kpis.weekly_avg) || 0;
        const avgCycleDays =
            kpis.avg_cycle_days !== null && kpis.avg_cycle_days !== undefined
                ? Number(kpis.avg_cycle_days)
                : null;
        const projectsTotal = Number(kpis.projects_total) || 0;
        const projectsActive = Number(kpis.projects_active) || 0;
        const projectsCompleted = Number(kpis.projects_completed) || 0;
        const projectsOnHold = Number(kpis.projects_on_hold) || 0;
        const projectsDraft = Number(kpis.projects_draft) || 0;
        const myTotalTasks = Number(kpis.my_total_tasks) || 0;
        const myPendingTasks = Number(kpis.my_pending_tasks) || 0;
        const myInReviewTasks = Number(kpis.my_in_review_tasks) || 0;
        const activitiesTodayCount = Number(kpis.activities_today_count) || 0;
        const onTimeHealthPct =
            kpis.on_time_health_pct !== undefined
                ? Number(kpis.on_time_health_pct)
                : 100;
        const onlineCount = squadRoster.filter((m) => m.online).length;
        const memberCount = Number(workspace.member_count) || squadRoster.length;

        const attentionCount = blockedTasksCount + overdueTasksCount;
        const nextDueFormatted = formatShortDate(kpis.next_due_date);
        const nextDueDays =
            kpis.next_due_days !== null && kpis.next_due_days !== undefined
                ? Number(kpis.next_due_days)
                : null;

        const deadlineSummary = nextDueFormatted
            ? `${nextDueDays === 0
                ? "Due today"
                : nextDueDays === 1
                    ? "1 day remaining"
                    : `${nextDueDays} days remaining`
            } • Next Due: ${nextDueFormatted}`
            : `${openTasksCount} open tasks • ${onlineCount} online now`;

        const kpiCards = [
            {
                id: "velocity",
                label: "Task Completion Rate",
                value: `${completionRate}%`,
                delta:
                    wowDeltaPct !== null
                        ? `${wowDeltaPct >= 0 ? "+" : ""}${wowDeltaPct}% WoW`
                        : `${completedThisWeek} done (7d)`,
                subtext: `${completedTasksCount} / ${totalTasksCount} tasks completed`,
                icon: FaTachometerAlt,
                accent: "text-brand-orange bg-brand-orange/15 border-brand-orange/30",
            },
            {
                id: "projects",
                label: "Workspace Projects",
                value: String(projectsTotal),
                delta: `${projectsActive} Active`,
                subtext: `${projectsCompleted} completed • ${projectsOnHold + projectsDraft
                    } draft/hold`,
                icon: FaFolderOpen,
                accent: "text-brand-cyan bg-brand-cyan/15 border-brand-cyan/30",
            },
            {
                id: "tasks",
                label: isManager ? "Total Workspace Tasks" : "My Assigned Tasks",
                value: isManager
                    ? `${completedTasksCount}/${totalTasksCount}`
                    : String(myPendingTasks),
                delta: isManager
                    ? `${highPriorityOpenCount} High / Urgent`
                    : `${myInReviewTasks} In Review`,
                subtext: isManager
                    ? avgCycleDays !== null
                        ? `Avg cycle time: ${avgCycleDays} days`
                        : `${openTasksCount} open tasks in queue`
                    : `${myTotalTasks} total assigned to you`,
                icon: FaTasks,
                accent: "text-brand-emerald bg-brand-emerald/15 border-brand-emerald/30",
            },
            {
                id: "telemetry",
                label: "Delivery & Squad Health",
                value: `${onTimeHealthPct}%`,
                delta: `${onlineCount}/${memberCount} Online`,
                subtext: `${activitiesTodayCount} events today • ${overdueTasksCount} overdue`,
                icon: FaTerminal,
                accent: "text-primary bg-primary/15 border-primary/30",
            },
        ];

        return {
            weeklyAvg,
            openTasksCount,
            attentionCount,
            blockedTasksCount,
            overdueTasksCount,
            deadlineSummary,
            kpiCards,
        };
    }, [kpis, squadRoster, workspace.member_count, isManager]);

    if (isLoading && !overviewResponse) {
        return (
            <WorkspaceSkeleton
                variant="workspace"
                message="Loading workspace overview..."
            />
        );
    }

    if (isError && !overviewResponse?.data) {
        return (
            <div className="min-h-[calc(100vh-7.5rem)] flex flex-col items-center justify-center gap-4 px-6 text-center">
                <p className="text-body-md text-text-muted max-w-md">
                    {extractApiError(
                        error,
                        "We could not load this workspace overview. Please try again."
                    )}
                </p>
                <div className="flex items-center gap-3">
                    <SecondaryBtn
                        type="button"
                        onClick={() => navigate("/work-space")}
                        text="Back to Workspaces"
                        className="px-4 py-2.5 rounded-xl"
                    />
                    <PrimaryBtn
                        type="button"
                        onClick={() => refetch()}
                        text="Try Again"
                        className="px-5 py-2.5 rounded-xl"
                    />
                </div>
            </div>
        );
    }

    return (
        <>
            <Helmet>
                <title>WorkPilot | {workspace.name || `Workspace #${workspaceId}`}</title>
            </Helmet>

            <div className="min-h-[calc(100vh-7.5rem)] surface-level-0 text-text-main selection:bg-brand-orange selection:text-white">
                <main className="max-w-[1440px] w-full mx-auto px-4 sm:px-8 py-6 flex flex-col gap-6">
                    <WorkspaceHeader
                        workspaceId={workspaceId}
                        workspaceSlug={workspace.slug}
                        workspaceName={workspace.name}
                        isManager={isManager}
                        attentionCount={telemetry.attentionCount}
                        deadlineSummary={telemetry.deadlineSummary}
                        searchQuery={searchQuery}
                        onSearchChange={handleSearchQuery}
                        onNavigateProjects={handleNavigateProjects}
                        onNavigateMyTasks={handleNavigateMyTasks}
                        onOpenAssignModal={handleOpenAssignModal}
                    />

                    <WorkspaceQuickStats kpiCards={telemetry.kpiCards} />

                    <WorkspaceTaskBoard
                        isManager={isManager}
                        totalProjectsCount={projects.length}
                        totalTasksCount={tasks.length}
                        filteredProjects={filteredProjects}
                        filteredTasks={filteredTasks}
                        projectFilter={projectFilter}
                        taskFilter={taskFilter}
                        pendingTaskIds={pendingTaskIds}
                        weeklyAvg={telemetry.weeklyAvg}
                        velocityBars={velocityBars}
                        openTasksCount={telemetry.openTasksCount}
                        attentionCount={telemetry.attentionCount}
                        blockedTasksCount={telemetry.blockedTasksCount}
                        overdueTasksCount={telemetry.overdueTasksCount}
                        squadRoster={squadRoster}
                        activities={activities}
                        onProjectFilterChange={setProjectFilter}
                        onTaskFilterChange={handleTaskFilterChange}
                        onResetProjectFilters={handleResetProjectFilters}
                        onOpenProject={handleOpenProject}
                        onNavigateProjects={handleNavigateProjects}
                        onNavigateTasks={handleNavigateTasks}
                        onNavigateMembers={handleNavigateMembers}
                        onNavigateFiles={handleNavigateFiles}
                        onToggleTask={handleToggleTask}
                    />
                </main>

                {isManager && isAssignModalOpen && (
                    <WorkspaceModals
                        key={`ws-assign-${projects.length}`}
                        projects={projects}
                        isPending={createTaskMutation.isPending}
                        onClose={() => setIsAssignModalOpen(false)}
                        onNavigateProjects={handleNavigateProjects}
                        onCreateTask={createTaskMutation.mutate}
                    />
                )}
            </div>
        </>
    );
};

export default Workspace;