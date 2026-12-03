import { useEffect, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import {
    useNavigate,
    useOutletContext,
    useParams,
} from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import {
    FaArrowRight,
    FaBolt,
    FaChartLine,
    FaCheck,
    FaCheckCircle,
    FaClipboardList,
    FaClock,
    FaExclamationTriangle,
    FaFolderOpen,
    FaHistory,
    FaLayerGroup,
    FaLock,
    FaPlus,
    FaRegFileAlt,
    FaSearch,
    FaSpinner,
    FaTachometerAlt,
    FaTasks,
    FaTerminal,
    FaTimes,
    FaUserCheck,
    FaUsers,
} from "react-icons/fa";
import AxiosInstance from "../../../configs/AxiosInstance";
import { GhostBtn, PrimaryBtn, SecondaryBtn } from "../../../configs/UseBtn";
import WorkspaceSkeleton from "../components/WorkspaceLoaders";
import { useFetchApi, useMutateApi } from "../../../coustom-hooks/UseCallApi";
import { useSocket } from "../../../context/SocketContext";
import useForm from "../../../coustom-hooks/UseForm";

const MONTH_FORMATTER = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
});

const formatRelativeTime = (dateValue) => {
    if (!dateValue) return "Just now";
    const timestamp = new Date(dateValue).getTime();
    if (Number.isNaN(timestamp)) return "Just now";

    const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
    if (minutes < 1) return "Just now";
    if (minutes < 60) return `${minutes}m ago`;

    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;

    const days = Math.floor(hours / 24);
    return `${days}d ago`;
};

const formatShortDate = (dateValue) => {
    if (!dateValue) return null;
    // Parse YYYY-MM-DD as local calendar date to avoid UTC off-by-one shifts.
    const dateOnlyMatch = typeof dateValue === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue);
    const parsed = dateOnlyMatch
        ? new Date(Number(dateOnlyMatch[1]), Number(dateOnlyMatch[2]) - 1, Number(dateOnlyMatch[3]))
        : new Date(dateValue);
    if (Number.isNaN(parsed.getTime())) return null;
    return MONTH_FORMATTER.format(parsed);
};

const formatTaskDue = (dueDate, completed) => {
    if (completed) return "Completed";
    const formatted = formatShortDate(dueDate);
    return formatted ? `Due ${formatted}` : "No due date";
};

const getInitials = (name) => {
    if (!name) return "?";
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
        return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return parts[0].slice(0, 2).toUpperCase();
};

const getProjectVisualStyle = (status) => {
    switch (status) {
        case "completed":
            return {
                badgeClass: "badge-completed",
                barColor: "from-brand-emerald to-teal-400",
            };
        case "active":
            return {
                badgeClass: "badge-in-progress",
                barColor: "from-brand-orange to-amber-400",
            };
        case "on_hold":
            return {
                badgeClass: "badge-review",
                barColor: "from-brand-cyan to-sky-400",
            };
        default:
            return {
                badgeClass:
                    "bg-card dark:bg-surface-container-highest text-text-muted border border-outline-variant/40",
                barColor: "from-text-muted/60 to-text-muted/40",
            };
    }
};

const getTaskStatusBadgeClass = (status) => {
    switch (status) {
        case "completed":
            return "badge-completed";
        case "in_review":
            return "badge-review";
        case "blocked":
            return "bg-error/15 text-error border border-error/30";
        case "todo":
            return "bg-card dark:bg-surface-container-highest text-text-muted border border-outline-variant/40";
        default:
            return "badge-in-progress";
    }
};

const getActivityDotColor = (action) => {
    if (!action) return "bg-brand-orange";
    if (action.includes("delete") || action.includes("removed")) return "bg-error";
    if (action.includes("create") || action.includes("completed")) return "bg-brand-emerald";
    if (action.includes("comment") || action.includes("attachment")) return "bg-brand-cyan";
    return "bg-brand-orange";
};

const extractApiError = (error, fallback) => {
    const data = error?.response?.data;
    if (!data) return fallback;
    if (typeof data.detail === "string") return data.detail;
    if (typeof data.message === "string") return data.message;
    const firstKey = Object.keys(data)[0];
    if (firstKey) {
        const val = data[firstKey];
        if (Array.isArray(val) && val[0]) return String(val[0]);
        if (typeof val === "string") return val;
    }
    return fallback;
};

const MemberAvatar = ({
    src,
    name,
    sizeClass = "w-7 h-7",
    ringClass = "ring-1 ring-outline-variant/50",
    title,
}) => {
    const [imgFailed, setImgFailed] = useState(false);

    if (src && !imgFailed) {
        return (
            <img
                src={src}
                alt={name || "Member"}
                title={title || name}
                onError={() => setImgFailed(true)}
                className={`${sizeClass} rounded-full object-cover ${ringClass} shrink-0`}
            />
        );
    }

    return (
        <div
            title={title || name}
            className={`${sizeClass} rounded-full bg-brand-orange/15 text-brand-orange border border-brand-orange/30 font-mono font-bold text-[10px] flex items-center justify-center ${ringClass} shrink-0`}
        >
            {getInitials(name)}
        </div>
    );
};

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
            staleTime: 30 * 1000,
        }
    );

    const overview = overviewResponse?.data || {};
    const workspace = overview.workspace || {};
    const kpis = overview.kpis || {};
    const apiProjects = Array.isArray(overview.projects) ? overview.projects : [];
    const apiTasks = Array.isArray(overview.tasks) ? overview.tasks : [];
    const apiSquadRoster = Array.isArray(overview.squad_roster)
        ? overview.squad_roster
        : [];
    const apiVelocityTrend = Array.isArray(overview.velocity_trend)
        ? overview.velocity_trend
        : [];
    const apiActivities = Array.isArray(overview.activities)
        ? overview.activities
        : [];

    const workspaceRole = workspace.role || normalizedOutletRole || "member";
    const isManager = workspaceRole === "manager";

    const hasUserSelectedTaskFilter = useRef(false);
    const [taskFilter, setTaskFilter] = useState(isManager ? "all" : "mine");
    const [projectFilter, setProjectFilter] = useState("all");
    const [searchQuery, setSearchQuery] = useState("");
    const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
    const [pendingTaskIds, setPendingTaskIds] = useState(() => new Set());

    const { values, handleChange } = useForm({
        taskTitle: "",
        taskDescription: "",
        taskProject: "",
        taskAssignee: "",
        taskPriority: "high",
        taskStatus: "in_progress",
        taskDue: "",
    });

    // Sync default task filter once the authoritative backend role resolves.
    useEffect(() => {
        if (workspace.role && !hasUserSelectedTaskFilter.current) {
            setTaskFilter(workspace.role === "manager" ? "all" : "mine");
        }
    }, [workspace.role]);

    // Handle Escape key & body scroll lock while the task modal is open.
    useEffect(() => {
        if (isAssignModalOpen) {
            document.body.style.overflow = "hidden";
        } else {
            document.body.style.overflow = "";
        }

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

    // Adapt backend payloads for UI components.
    const projects = apiProjects.map((p) => {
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

    const tasks = apiTasks.map((t) => ({
        id: String(t.id),
        shortCode:
            t.short_code || `WP-${String(t.id).split("-")[0].slice(0, 6).toUpperCase()}`,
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

    const squadRoster = apiSquadRoster.map((m) => ({
        id: String(m.id),
        userId: String(m.user_id),
        name: m.name || "Member",
        roleLabel:
            m.job_title ||
            (m.workspace_role === "manager" ? "Workspace Manager" : "Workspace Member"),
        online: isUserOnline(m.user_id),
        avatarUrl: m.avatar_url || "",
        activeTasksCount: Number(m.active_tasks_count) || 0,
        currentTaskCode: m.current_task_code || null,
        currentTaskTitle: m.current_task_title || null,
    }));

    const velocityBars = apiVelocityTrend.map((b) => ({
        label: b.label,
        rangeLabel: b.range_label,
        completedCount: Number(b.completed_count) || 0,
        createdCount: Number(b.created_count) || 0,
        pct: Math.max(0, Math.min(100, Number(b.pct) || 0)),
        active: Boolean(b.active),
    }));

    const activities = apiActivities.slice(0, 10).map((ev) => ({
        id: ev.id,
        actorName: ev.actor_name || "System",
        summary: ev.summary || "",
        time: formatRelativeTime(ev.created_at),
        dotColor: getActivityDotColor(ev.action),
    }));

    // Toggle task completion via backend PATCH.
    const toggleTaskMutation = useMutateApi(
        ({ projectId, taskId, nextStatus }) =>
            AxiosInstance.patch(
                `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/`,
                { status: nextStatus }
            ),
        {
            onMutate: async ({ taskId, nextStatus }) => {
                const queryKey = ["workspace-overview", workspaceId];
                await queryClient.cancelQueries({ queryKey });

                const previousOverview = queryClient.getQueryData(queryKey);
                const nextCompleted = nextStatus === "completed";

                queryClient.setQueryData(queryKey, (oldResponse) => {
                    if (!oldResponse?.data) return oldResponse;
                    const oldData = oldResponse.data;
                    const oldTasks = Array.isArray(oldData.tasks) ? oldData.tasks : [];
                    const targetTask = oldTasks.find((t) => String(t.id) === String(taskId));
                    if (!targetTask) return oldResponse;

                    const wasCompleted = Boolean(targetTask.completed);
                    const delta = nextCompleted === wasCompleted ? 0 : nextCompleted ? 1 : -1;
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
                                        status_display: nextCompleted ? "Completed" : "In Progress",
                                        completed: nextCompleted,
                                    }
                                    : t
                            ),
                            projects: Array.isArray(oldData.projects)
                                ? oldData.projects.map((p) => {
                                    if (String(p.id) !== String(targetTask.project_id)) return p;
                                    const pTotal = Number(p.tasks_total) || 0;
                                    const pDone = Math.max(0, (Number(p.tasks_done) || 0) + delta);
                                    return {
                                        ...p,
                                        tasks_done: pDone,
                                        progress: pTotal > 0 ? Math.round((pDone / pTotal) * 100) : 0,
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
            onSettled: (_data, _error, variables) => {
                setPendingTaskIds((prev) => {
                    const updated = new Set(prev);
                    updated.delete(String(variables.taskId));
                    return updated;
                });
                queryClient.invalidateQueries({ queryKey: ["workspace-overview", workspaceId] });
                queryClient.invalidateQueries({ queryKey: ["workspace-dashboard"] });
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
            onSuccess: () => {
                toast.success("Task created and assigned.");
                handleChange({ target: { name: "taskTitle", value: "", type: "text" } });
                handleChange({ target: { name: "taskDescription", value: "", type: "text" } });
                handleChange({ target: { name: "taskDue", value: "", type: "text" } });
                setIsAssignModalOpen(false);
                queryClient.invalidateQueries({ queryKey: ["workspace-overview", workspaceId] });
                queryClient.invalidateQueries({ queryKey: ["workspace-dashboard"] });
            },
            onError: (err) => {
                toast.error(extractApiError(err, "Unable to create task."));
            },
        }
    );

    const handleToggleTask = (task) => {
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
    };

    const handleOpenAssignModal = () => {
        const defaultProject =
            projects.find((p) => p.id === values.taskProject) || projects[0] || null;
        if (defaultProject) {
            handleChange({
                target: { name: "taskProject", value: defaultProject.id, type: "text" },
            });
            const defaultAssignee = defaultProject.members[0]?.membershipId || "";
            handleChange({
                target: { name: "taskAssignee", value: defaultAssignee, type: "text" },
            });
        }
        setIsAssignModalOpen(true);
    };

    const handleProjectSelectChange = (e) => {
        const nextProjectId = e.target.value;
        handleChange(e);
        const nextProject = projects.find((p) => p.id === nextProjectId);
        const stillValid = nextProject?.members.some(
            (m) => m.membershipId === values.taskAssignee
        );
        if (!stillValid) {
            handleChange({
                target: {
                    name: "taskAssignee",
                    value: nextProject?.members[0]?.membershipId || "",
                    type: "text",
                },
            });
        }
    };

    const handleAssignTaskSubmit = (e) => {
        e.preventDefault();
        if (!isManager || createTaskMutation.isPending) return;

        const targetProject =
            projects.find((p) => p.id === values.taskProject) || projects[0];
        if (!targetProject) {
            toast.error("Create a project first before assigning tasks.");
            return;
        }

        const trimmedTitle = values.taskTitle.trim();
        if (!trimmedTitle) return;

        const payload = {
            title: trimmedTitle,
            description: values.taskDescription.trim(),
            assigned_to_id: values.taskAssignee || null,
            priority: values.taskPriority,
            status: values.taskStatus,
            due_date: values.taskDue ? `${values.taskDue}T23:59:59Z` : null,
        };

        createTaskMutation.mutate({
            projectId: targetProject.id,
            payload,
        });
    };

    if (isLoading) {
        return (
            <WorkspaceSkeleton
                variant="workspace"
                message="Loading workspace overview..."
            />
        );
    }

    if (isError || !overviewResponse?.data) {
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

    const q = searchQuery.trim().toLowerCase();
    const filteredProjects = projects.filter((p) => {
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

    const filteredTasks = tasks.filter((t) => {
        if (taskFilter === "mine" && !t.isMine) return false;
        if (taskFilter === "high" && t.priority !== "high" && t.priority !== "urgent") {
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
        kpis.on_time_health_pct !== undefined ? Number(kpis.on_time_health_pct) : 100;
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
            subtext: `${projectsCompleted} completed • ${projectsOnHold + projectsDraft} draft/hold`,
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

    const selectedModalProject =
        projects.find((p) => p.id === values.taskProject) || projects[0] || null;
    const modalAssigneeOptions = selectedModalProject?.members || [];

    return (
        <>
            <Helmet>
                <title>WorkPilot | {workspace.name || `Workspace #${workspaceId}`}</title>
            </Helmet>

            <div className="min-h-[calc(100vh-7.5rem)] surface-level-0 text-text-main selection:bg-brand-orange selection:text-white">
                <main className="max-w-[1440px] w-full mx-auto px-4 sm:px-8 py-6 flex flex-col gap-6">
                    {/* =========================================================
                        1. WORKSPACE COMMAND BANNER (ROLE-ADAPTIVE)
                       ========================================================= */}
                    <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-primary-container/35 via-panel to-secondary-container/25 dark:from-surface-container-high dark:via-surface-container dark:to-surface-container-lowest border border-outline-variant/40 p-5 sm:p-7 shadow-level-2">
                        <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-brand-orange/15 blur-3xl pointer-events-none" />
                        <div className="absolute -bottom-24 left-1/3 w-64 h-64 rounded-full bg-brand-cyan/10 blur-3xl pointer-events-none" />

                        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                            <div className="flex flex-col gap-2.5 max-w-2xl">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-panel/90 dark:bg-surface-container-highest border border-outline-variant/40 text-label-caps text-brand-orange font-mono">
                                        <span className="w-2 h-2 rounded-full bg-brand-orange animate-ping" />
                                        {(workspace.slug || "WORKSPACE").toUpperCase()} •{" "}
                                        {isManager ? "MANAGER COMMAND" : "MEMBER VIEW"}
                                    </span>

                                    <span
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-label-caps font-mono border ${attentionCount === 0
                                            ? "bg-brand-emerald/15 border-brand-emerald/30 text-brand-emerald"
                                            : "bg-error/15 border-error/30 text-error"
                                            }`}
                                    >
                                        <FaBolt className="text-[10px]" />
                                        {attentionCount === 0
                                            ? "ON TRACK"
                                            : `${attentionCount} ATTENTION NEEDED`}
                                    </span>

                                    <span className="text-xs font-mono text-text-muted">
                                        {deadlineSummary}
                                    </span>
                                </div>

                                <h2 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight text-text-main">
                                    {isManager
                                        ? "Operational Command & Task Dispatch"
                                        : "Workspace Overview & Sprint Progress"}
                                </h2>
                                <p className="text-body-md text-text-muted">
                                    {isManager
                                        ? "Monitor squad velocity, orchestrate project deliverables, and assign tasks in "
                                        : "Track your assigned deliverables, inspect project progress, and stay synced with your squad in "}
                                    <span className="text-text-main font-semibold font-mono">
                                        {workspace.name || `Workspace #${workspaceId}`}
                                    </span>
                                    .
                                </p>
                            </div>

                            {/* Role-Specific Primary Actions */}
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                                <div className="relative flex items-center min-w-[220px]">
                                    <FaSearch className="absolute left-3.5 text-text-muted text-xs pointer-events-none" />
                                    <input
                                        type="text"
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        placeholder="Filter projects or #WP-ID..."
                                        className="input-kinetic pl-9 bg-surface-container-lowest h-10 text-body-sm"
                                    />
                                </div>

                                <SecondaryBtn
                                    type="button"
                                    onClick={() => navigate("projects")}
                                    text="Projects"
                                    icon={<FaFolderOpen className="text-xs text-brand-cyan" />}
                                    position="left"
                                    className="px-4 py-2.5 rounded-lg text-label-md whitespace-nowrap"
                                />

                                {isManager ? (
                                    <PrimaryBtn
                                        type="button"
                                        onClick={handleOpenAssignModal}
                                        text="Assign Task"
                                        icon={<FaPlus className="text-xs" />}
                                        position="left"
                                        className="px-4 py-2.5 rounded-lg text-label-md whitespace-nowrap"
                                    />
                                ) : (
                                    <PrimaryBtn
                                        type="button"
                                        onClick={() => navigate("my-tasks")}
                                        text="My Tasks"
                                        icon={<FaClipboardList className="text-xs" />}
                                        position="left"
                                        className="px-4 py-2.5 rounded-lg text-label-md whitespace-nowrap"
                                    />
                                )}
                            </div>
                        </div>
                    </section>

                    {/* =========================================================
                        2. KPI TELEMETRY STRIP (4 CARDS)
                       ========================================================= */}
                    <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                        {kpiCards.map((card) => {
                            const Icon = card.icon;
                            return (
                                <div
                                    key={card.id}
                                    className="bg-panel dark:bg-surface-container rounded-2xl p-5 border border-outline-variant/40 shadow-level-2 card-kinetic-interactive flex flex-col justify-between gap-3"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-label-md text-text-muted font-medium">
                                            {card.label}
                                        </span>
                                        <div
                                            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${card.accent}`}
                                        >
                                            <Icon className="text-sm" />
                                        </div>
                                    </div>

                                    <div className="flex items-baseline justify-between gap-2">
                                        <span className="text-2xl sm:text-3xl font-extrabold font-display text-text-main tracking-tight">
                                            {card.value}
                                        </span>
                                        <span className="px-2 py-0.5 rounded-full bg-card dark:bg-surface-container-highest text-[11px] font-mono font-semibold text-brand-orange">
                                            {card.delta}
                                        </span>
                                    </div>

                                    <p className="text-body-sm text-text-muted border-t border-outline-variant/25 pt-2">
                                        {card.subtext}
                                    </p>
                                </div>
                            );
                        })}
                    </section>

                    {/* =========================================================
                        3. MAIN 12-COLUMN WORKSPACE GRID
                       ========================================================= */}
                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                        {/* LEFT / CENTER COLUMN (8 COLS) */}
                        <div className="xl:col-span-8 flex flex-col gap-6">
                            {/* A. ACTIVE PROJECTS MATRIX */}
                            <section className="bg-panel dark:bg-surface-container rounded-2xl p-5 sm:p-6 border border-outline-variant/40 shadow-level-2 flex flex-col gap-5">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex items-center gap-2.5">
                                        <FaLayerGroup className="text-brand-orange text-base" />
                                        <div>
                                            <h2 className="text-headline-sm text-text-main font-bold">
                                                Active Workspace Projects
                                            </h2>
                                            <p className="text-body-sm text-text-muted">
                                                Shared project boards across this workspace
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-1.5 bg-card/70 dark:bg-surface-container-lowest p-1 rounded-xl border border-outline-variant/30">
                                        {[
                                            { id: "all", label: "All" },
                                            { id: "active", label: "Active" },
                                            { id: "draft", label: "Draft" },
                                            { id: "on_hold", label: "On Hold" },
                                            { id: "completed", label: "Completed" },
                                        ].map((tab) => {
                                            const active = projectFilter === tab.id;
                                            return (
                                                <button
                                                    key={tab.id}
                                                    type="button"
                                                    onClick={() => setProjectFilter(tab.id)}
                                                    className={`px-2.5 py-1 rounded-lg text-label-md transition-colors cursor-pointer ${active
                                                        ? "bg-panel dark:bg-surface-container-high text-brand-orange font-semibold shadow-xs"
                                                        : "text-text-muted hover:text-text-main"
                                                        }`}
                                                >
                                                    {tab.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                {filteredProjects.length > 0 ? (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {filteredProjects.map((project) => {
                                            const visibleMembers = project.members.slice(0, 4);
                                            const extraMembers = Math.max(
                                                0,
                                                project.memberCount - visibleMembers.length
                                            );

                                            return (
                                                <div
                                                    key={project.id}
                                                    onClick={() => navigate(`projects/${project.id}`)}
                                                    className="bg-card/50 dark:bg-surface-container-low rounded-xl p-4 sm:p-5 border border-outline-variant/40 shadow-level-2 card-kinetic-interactive flex flex-col justify-between gap-4 cursor-pointer group"
                                                >
                                                    <div className="flex flex-col gap-2.5">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <div className="flex items-center gap-2 min-w-0">
                                                                <span className="px-2 py-0.5 rounded bg-panel dark:bg-surface-container-highest border border-outline-variant/40 text-[11px] font-mono text-text-muted shrink-0">
                                                                    {project.code}
                                                                </span>
                                                                <span className="text-label-md text-text-muted truncate">
                                                                    Lead: {project.createdByName}
                                                                </span>
                                                            </div>
                                                            <span
                                                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold shrink-0 ${project.statusClass}`}
                                                            >
                                                                {project.statusDisplay}
                                                            </span>
                                                        </div>

                                                        <h3 className="text-title-md font-bold text-text-main group-hover:text-brand-orange transition-colors">
                                                            {project.name}
                                                        </h3>

                                                        <p className="text-body-sm text-text-muted line-clamp-2">
                                                            {project.description || "No description added yet."}
                                                        </p>
                                                    </div>

                                                    <div className="flex flex-col gap-2.5 pt-2 border-t border-outline-variant/25">
                                                        <div className="flex items-center justify-between text-body-sm">
                                                            <span className="text-text-muted font-mono text-xs">
                                                                {project.tasksDone}/{project.tasksTotal} tasks
                                                            </span>
                                                            <span className="font-mono font-bold text-text-main text-xs">
                                                                {project.progress}%
                                                            </span>
                                                        </div>

                                                        <div className="w-full h-1.5 rounded-full bg-panel dark:bg-surface-container-highest overflow-hidden">
                                                            <div
                                                                style={{ width: `${project.progress}%` }}
                                                                className={`h-full rounded-full bg-gradient-to-r ${project.barColor}`}
                                                            />
                                                        </div>

                                                        <div className="flex items-center justify-between pt-1">
                                                            <div className="flex -space-x-2">
                                                                {visibleMembers.map((member) => (
                                                                    <MemberAvatar
                                                                        key={member.membershipId}
                                                                        src={member.avatarUrl}
                                                                        name={member.fullName}
                                                                        sizeClass="w-6 h-6"
                                                                        ringClass="ring-2 ring-panel dark:ring-surface-container-low"
                                                                    />
                                                                ))}
                                                                {extraMembers > 0 && (
                                                                    <div className="w-6 h-6 rounded-full ring-2 ring-panel dark:ring-surface-container-low bg-card dark:bg-surface-container-highest text-text-muted text-[10px] font-bold flex items-center justify-center">
                                                                        +{extraMembers}
                                                                    </div>
                                                                )}
                                                            </div>
                                                            <span className="text-[11px] font-mono text-text-muted flex items-center gap-1">
                                                                <FaClock className="text-[10px] text-brand-orange" />
                                                                {project.dueDate
                                                                    ? `Due ${project.dueDate}`
                                                                    : "No due date"}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <div className="p-8 rounded-xl border border-dashed border-outline-variant/40 text-center flex flex-col items-center gap-3">
                                        <p className="text-body-md text-text-muted">
                                            {projects.length === 0
                                                ? "No projects have been created in this workspace yet."
                                                : "No projects match your current filter."}
                                        </p>
                                        {projects.length === 0 ? (
                                            <SecondaryBtn
                                                type="button"
                                                onClick={() => navigate("projects")}
                                                text="Open Projects"
                                                className="px-4 py-2 rounded-lg text-label-md"
                                            />
                                        ) : (
                                            <SecondaryBtn
                                                type="button"
                                                onClick={() => {
                                                    setProjectFilter("all");
                                                    setSearchQuery("");
                                                }}
                                                text="Reset Filters"
                                                className="px-4 py-2 rounded-lg text-label-md"
                                            />
                                        )}
                                    </div>
                                )}
                            </section>

                            {/* B. SPRINT EXECUTION QUEUE */}
                            <section className="bg-panel dark:bg-surface-container rounded-2xl p-5 sm:p-6 border border-outline-variant/40 shadow-level-2 flex flex-col gap-4">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex items-center gap-2.5">
                                        <FaTasks className="text-brand-orange text-base" />
                                        <div>
                                            <h2 className="text-headline-sm text-text-main font-bold">
                                                Sprint Execution Queue
                                            </h2>
                                            <p className="text-body-sm text-text-muted">
                                                {isManager
                                                    ? "Manager mode: assign, audit, or toggle any squad task"
                                                    : "Member mode: view squad queue and check off tasks assigned to you"}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-2 flex-wrap">
                                        <div className="flex items-center gap-1 bg-card/70 dark:bg-surface-container-lowest p-1 rounded-xl border border-outline-variant/30">
                                            {[
                                                { id: "all", label: "All Squad" },
                                                { id: "mine", label: "Assigned to Me" },
                                                { id: "high", label: "High / Urgent" },
                                            ].map((tab) => (
                                                <button
                                                    key={tab.id}
                                                    type="button"
                                                    onClick={() => {
                                                        hasUserSelectedTaskFilter.current = true;
                                                        setTaskFilter(tab.id);
                                                    }}
                                                    className={`px-2.5 py-1 rounded-lg text-label-md transition-colors cursor-pointer ${taskFilter === tab.id
                                                        ? "bg-panel dark:bg-surface-container-high text-brand-orange font-semibold shadow-xs"
                                                        : "text-text-muted hover:text-text-main"
                                                        }`}
                                                >
                                                    {tab.label}
                                                </button>
                                            ))}
                                        </div>

                                        <GhostBtn
                                            type="button"
                                            onClick={() =>
                                                navigate(isManager ? "tasks" : "my-tasks")
                                            }
                                            text={isManager ? "Manage Tasks" : "My Tasks"}
                                            icon={<FaArrowRight className="text-[10px]" />}
                                            position="right"
                                            className="text-label-md px-3 py-1.5"
                                        />
                                    </div>
                                </div>

                                <div className="divide-y divide-outline-variant/30 border border-outline-variant/30 rounded-xl overflow-hidden bg-surface-container-lowest/50">
                                    {filteredTasks.length > 0 ? (
                                        filteredTasks.map((task) => {
                                            const canToggle = isManager || task.isMine;
                                            const isHighOrUrgent =
                                                task.priority === "high" || task.priority === "urgent";
                                            const isPending = pendingTaskIds.has(task.id);

                                            return (
                                                <div
                                                    key={task.id}
                                                    className={`p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 table-row-kinetic ${isHighOrUrgent && !task.completed
                                                        ? "priority-bar-left"
                                                        : ""
                                                        }`}
                                                >
                                                    <div className="flex items-start sm:items-center gap-3 min-w-0">
                                                        <div className="relative flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                                                            {canToggle ? (
                                                                <>
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={task.completed}
                                                                        disabled={isPending}
                                                                        onChange={() => handleToggleTask(task)}
                                                                        aria-label={`Mark ${task.shortCode} complete`}
                                                                        className="peer checkbox-kinetic disabled:opacity-60"
                                                                    />
                                                                    <FaCheck className="absolute text-[9px] text-white opacity-0 peer-checked:opacity-100 pointer-events-none transition-opacity" />
                                                                </>
                                                            ) : (
                                                                <span
                                                                    title="Assigned to another teammate"
                                                                    className="w-[18px] h-[18px] rounded bg-card dark:bg-surface-container-high border border-outline-variant/40 flex items-center justify-center text-text-placeholder"
                                                                >
                                                                    <FaLock className="text-[9px]" />
                                                                </span>
                                                            )}
                                                        </div>

                                                        <div className="min-w-0">
                                                            <div className="flex items-center gap-2 flex-wrap">
                                                                <span className="text-xs font-mono font-bold text-brand-orange">
                                                                    #{task.shortCode}
                                                                </span>
                                                                <p
                                                                    className={`text-body-md font-semibold truncate ${task.completed
                                                                        ? "line-through text-text-muted"
                                                                        : "text-text-main"
                                                                        }`}
                                                                >
                                                                    {task.title}
                                                                </p>
                                                                {task.isMine && (
                                                                    <span className="px-1.5 py-0.2 rounded bg-brand-cyan/15 text-brand-cyan text-[10px] font-mono font-semibold">
                                                                        YOU
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="flex items-center gap-2 text-body-sm text-text-muted mt-0.5 flex-wrap">
                                                                <span>{task.projectName}</span>
                                                                <span>•</span>
                                                                <span>
                                                                    {task.assignee
                                                                        ? `Assigned to ${task.assignee.fullName}`
                                                                        : "Unassigned"}
                                                                </span>
                                                                <span>•</span>
                                                                <span className="font-mono text-[11px]">
                                                                    {formatTaskDue(task.dueDate, task.completed)}
                                                                </span>
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pl-7 sm:pl-0">
                                                        {isHighOrUrgent && !task.completed && (
                                                            <span className="px-2 py-0.5 rounded bg-error/15 text-error border border-error/30 text-[10px] font-mono font-bold uppercase flex items-center gap-1">
                                                                <FaExclamationTriangle className="text-[9px]" />
                                                                {task.priorityDisplay}
                                                            </span>
                                                        )}

                                                        <span
                                                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-medium ${getTaskStatusBadgeClass(
                                                                task.status
                                                            )}`}
                                                        >
                                                            {task.statusDisplay}
                                                        </span>

                                                        {task.assignee ? (
                                                            <MemberAvatar
                                                                src={task.assignee.avatarUrl}
                                                                name={task.assignee.fullName}
                                                                sizeClass="w-7 h-7"
                                                                ringClass="ring-1 ring-outline-variant/50"
                                                            />
                                                        ) : (
                                                            <div
                                                                title="Unassigned"
                                                                className="w-7 h-7 rounded-full bg-card dark:bg-surface-container-highest border border-outline-variant/40 text-text-muted text-[10px] font-mono flex items-center justify-center shrink-0"
                                                            >
                                                                --
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })
                                    ) : (
                                        <div className="p-8 text-center text-body-md text-text-muted">
                                            {tasks.length === 0
                                                ? "No tasks have been created in this workspace yet."
                                                : "No tasks match your current filter."}
                                        </div>
                                    )}
                                </div>
                            </section>
                        </div>

                        {/* RIGHT COLUMN (4 COLS) */}
                        <aside className="xl:col-span-4 flex flex-col gap-6">
                            {/* A. TASK VELOCITY TELEMETRY */}
                            <section className="bg-panel dark:bg-surface-container rounded-2xl p-5 border border-outline-variant/40 shadow-level-2 flex flex-col gap-4">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <FaChartLine className="text-brand-cyan text-sm" />
                                        <h3 className="text-title-md font-bold text-text-main">
                                            Weekly Completion Trend
                                        </h3>
                                    </div>
                                    <span className="badge-completed text-label-caps px-2 py-0.5 rounded">
                                        {weeklyAvg} / wk Avg
                                    </span>
                                </div>

                                <div className="grid grid-cols-5 gap-2.5 items-end h-32 pt-4 px-2 bg-surface-container-lowest/70 rounded-xl border border-outline-variant/30 p-3">
                                    {velocityBars.map((bar) => {
                                        const barHeight =
                                            bar.completedCount > 0 ? Math.max(14, bar.pct) : 4;
                                        return (
                                            <div
                                                key={bar.label}
                                                title={`${bar.rangeLabel}: ${bar.completedCount} completed, ${bar.createdCount} created`}
                                                className="flex flex-col items-center gap-1.5 h-full justify-end"
                                            >
                                                <span className="text-[10px] font-mono text-text-muted">
                                                    {bar.completedCount}
                                                </span>
                                                <div
                                                    style={{ height: `${barHeight}%` }}
                                                    className={`w-full rounded-t-md transition-all ${bar.completedCount === 0
                                                        ? "bg-outline-variant/30"
                                                        : bar.active
                                                            ? "bg-gradient-to-t from-brand-orange-dark to-amber-400 shadow-orange-glow"
                                                            : "bg-brand-cyan/30 hover:bg-brand-cyan/50"
                                                        }`}
                                                />
                                                <span
                                                    className={`text-[11px] font-mono whitespace-nowrap ${bar.active
                                                        ? "text-brand-orange font-bold"
                                                        : "text-text-muted"
                                                        }`}
                                                >
                                                    {bar.label}
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>

                                <div className="flex items-center justify-between text-body-sm text-text-muted pt-1">
                                    <span>Open Queue: {openTasksCount} tasks</span>
                                    {attentionCount > 0 ? (
                                        <span className="text-error font-mono font-semibold flex items-center gap-1">
                                            <FaExclamationTriangle className="text-xs" />
                                            {blockedTasksCount} Blocked • {overdueTasksCount} Overdue
                                        </span>
                                    ) : (
                                        <span className="text-brand-emerald font-mono font-semibold flex items-center gap-1">
                                            <FaCheckCircle className="text-xs" /> No Blocked Tasks
                                        </span>
                                    )}
                                </div>
                            </section>

                            {/* B. ACTIVE SQUAD ROSTER */}
                            <section className="bg-panel dark:bg-surface-container rounded-2xl p-5 border border-outline-variant/40 shadow-level-2 flex flex-col gap-4">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <FaUsers className="text-brand-orange text-sm" />
                                        <h3 className="text-title-md font-bold text-text-main">
                                            Squad Roster ({squadRoster.length})
                                        </h3>
                                    </div>
                                    {isManager && (
                                        <button
                                            type="button"
                                            onClick={() => navigate("members")}
                                            className="text-label-md text-brand-orange hover:underline cursor-pointer"
                                        >
                                            Manage
                                        </button>
                                    )}
                                </div>

                                <div className="flex flex-col gap-3">
                                    {squadRoster.map((member) => (
                                        <div
                                            key={member.id}
                                            className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-card/50 dark:bg-surface-container-low border border-outline-variant/30"
                                        >
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div className="relative shrink-0">
                                                    <MemberAvatar
                                                        src={member.avatarUrl}
                                                        name={member.name}
                                                        sizeClass="w-9 h-9"
                                                        ringClass=""
                                                    />
                                                    <span
                                                        title={member.online ? "Online" : "Offline"}
                                                        className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-panel dark:border-surface-container ${member.online
                                                            ? "bg-brand-emerald"
                                                            : "bg-text-placeholder"
                                                            }`}
                                                    />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-label-lg text-text-main font-semibold truncate">
                                                        {member.name}
                                                    </p>
                                                    <p className="text-body-sm text-text-muted truncate">
                                                        {member.roleLabel}
                                                    </p>
                                                </div>
                                            </div>

                                            <span
                                                title={member.currentTaskTitle || undefined}
                                                className="px-2 py-0.5 rounded bg-brand-orange/15 text-brand-orange border border-brand-orange/30 text-[11px] font-mono font-semibold shrink-0"
                                            >
                                                {member.currentTaskCode
                                                    ? member.currentTaskCode
                                                    : member.activeTasksCount > 0
                                                        ? `${member.activeTasksCount} active`
                                                        : "Idle"}
                                            </span>
                                        </div>
                                    ))}
                                </div>

                                <SecondaryBtn
                                    type="button"
                                    onClick={() => navigate("files")}
                                    text="Workspace Shared Files"
                                    icon={<FaRegFileAlt className="text-xs text-brand-cyan" />}
                                    position="left"
                                    className="w-full py-2.5 rounded-xl text-label-md"
                                />
                            </section>

                            {/* C. LIVE TELEMETRY & ACTIVITY STREAM */}
                            <section className="bg-panel dark:bg-surface-container rounded-2xl p-5 border border-outline-variant/40 shadow-level-2 flex flex-col gap-4">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <FaHistory className="text-brand-orange text-sm" />
                                        <h3 className="text-title-md font-bold text-text-main">
                                            Recent Activities
                                        </h3>
                                    </div>
                                    <span className="text-[11px] font-mono text-text-muted">
                                        WORKSPACE LOG
                                    </span>
                                </div>

                                {activities.length > 0 ? (
                                    <div className="relative flex flex-col gap-4 pl-3">
                                        <div className="absolute left-[15px] top-2.5 bottom-2.5 w-[1.5px] bg-outline-variant/40" />

                                        {activities.map((ev) => (
                                            <div
                                                key={ev.id}
                                                className="relative flex items-start justify-between gap-2.5"
                                            >
                                                <div className="flex items-start gap-3 min-w-0">
                                                    <span
                                                        className={`relative z-10 mt-1.5 w-2 h-2 rounded-full shrink-0 ring-4 ring-panel dark:ring-surface-container ${ev.dotColor}`}
                                                    />
                                                    <p className="text-body-sm text-text-muted leading-snug">
                                                        <strong className="text-text-main font-semibold">
                                                            {ev.actorName}
                                                        </strong>{" "}
                                                        {ev.summary}
                                                    </p>
                                                </div>
                                                <span className="text-[11px] font-mono text-text-muted shrink-0">
                                                    {ev.time}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-body-sm text-text-muted py-4 text-center border border-dashed border-outline-variant/30 rounded-xl">
                                        No activity recorded in this workspace yet.
                                    </p>
                                )}
                            </section>
                        </aside>
                    </div>
                </main>

                {/* =========================================================
                    4. MANAGER-ONLY MODAL: CREATE & ASSIGN TASK TO MEMBER
                   ========================================================= */}
                {isManager && isAssignModalOpen && (
                    <div
                        onClick={(e) => {
                            if (e.target === e.currentTarget) setIsAssignModalOpen(false);
                        }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-md"
                    >
                        <div className="w-full max-w-[40vw] bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl p-6 flex flex-col gap-4">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2.5">
                                    <div className="w-9 h-9 rounded-lg bg-brand-orange/15 border border-brand-orange/30 text-brand-orange flex items-center justify-center">
                                        <FaUserCheck className="text-sm" />
                                    </div>
                                    <div>
                                        <h3 className="text-headline-sm text-text-main font-bold">
                                            Create &amp; Assign Task
                                        </h3>
                                        <p className="text-body-sm text-text-muted">
                                            Manager-only dispatch to project contributors
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setIsAssignModalOpen(false)}
                                    className="text-text-muted hover:text-text-main p-1 cursor-pointer"
                                >
                                    <FaTimes />
                                </button>
                            </div>

                            {projects.length === 0 ? (
                                <div className="py-6 text-center flex flex-col items-center gap-3">
                                    <p className="text-body-md text-text-muted">
                                        You need at least one project in this workspace before creating tasks.
                                    </p>
                                    <div className="flex items-center gap-2">
                                        <GhostBtn
                                            type="button"
                                            onClick={() => setIsAssignModalOpen(false)}
                                            text="Close"
                                            className="px-4 py-2 rounded-lg"
                                        />
                                        <PrimaryBtn
                                            type="button"
                                            onClick={() => {
                                                setIsAssignModalOpen(false);
                                                navigate("projects");
                                            }}
                                            text="Go to Projects"
                                            className="px-4 py-2 rounded-lg"
                                        />
                                    </div>
                                </div>
                            ) : (
                                <form
                                    onSubmit={handleAssignTaskSubmit}
                                    className="flex flex-col gap-4"
                                >
                                    <div className="flex flex-col gap-1.5">
                                        <label className="text-label-md text-text-main">
                                            Task Title <span className="text-brand-orange">*</span>
                                        </label>
                                        <input
                                            type="text"
                                            name="taskTitle"
                                            required
                                            value={values.taskTitle}
                                            onChange={handleChange}
                                            placeholder="e.g. Implement OAuth2 PKCE token refresh flow"
                                            className="input-kinetic"
                                        />
                                    </div>

                                    <div className="flex flex-col gap-1.5">
                                        <label className="text-label-md text-text-main">
                                            Description
                                        </label>
                                        <textarea
                                            rows={2}
                                            name="taskDescription"
                                            value={values.taskDescription}
                                            onChange={handleChange}
                                            placeholder="Optional technical context or acceptance criteria..."
                                            className="w-full p-3 rounded-lg bg-canvas border border-outline-variant text-text-main text-body-md focus:border-brand-orange focus:outline-none resize-none"
                                        />
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-label-md text-text-main">
                                                Target Project
                                            </label>
                                            <select
                                                name="taskProject"
                                                value={selectedModalProject?.id || ""}
                                                onChange={handleProjectSelectChange}
                                                className="input-kinetic"
                                            >
                                                {projects.map((p) => (
                                                    <option key={p.id} value={p.id}>
                                                        {p.code} • {p.name}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>

                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-label-md text-text-main">
                                                Assign To Member
                                            </label>
                                            <select
                                                name="taskAssignee"
                                                value={values.taskAssignee}
                                                onChange={handleChange}
                                                className="input-kinetic"
                                            >
                                                <option value="">Unassigned</option>
                                                {modalAssigneeOptions.map((member) => (
                                                    <option
                                                        key={member.membershipId}
                                                        value={member.membershipId}
                                                    >
                                                        {member.fullName} (
                                                        {member.jobTitle || member.workspaceRole})
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-label-md text-text-main">
                                                Priority Level
                                            </label>
                                            <select
                                                name="taskPriority"
                                                value={values.taskPriority}
                                                onChange={handleChange}
                                                className="input-kinetic"
                                            >
                                                <option value="urgent">Urgent Priority</option>
                                                <option value="high">High Priority</option>
                                                <option value="medium">Medium Priority</option>
                                                <option value="low">Low Priority</option>
                                            </select>
                                        </div>

                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-label-md text-text-main">
                                                Initial Status
                                            </label>
                                            <select
                                                name="taskStatus"
                                                value={values.taskStatus}
                                                onChange={handleChange}
                                                className="input-kinetic"
                                            >
                                                <option value="todo">To Do</option>
                                                <option value="in_progress">In Progress</option>
                                                <option value="in_review">In Review</option>
                                            </select>
                                        </div>

                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-label-md text-text-main">
                                                Due Date
                                            </label>
                                            <input
                                                type="date"
                                                name="taskDue"
                                                value={values.taskDue}
                                                onChange={handleChange}
                                                className="input-kinetic"
                                            />
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-end gap-2 pt-3 border-t border-outline-variant/30">
                                        <GhostBtn
                                            type="button"
                                            onClick={() => setIsAssignModalOpen(false)}
                                            text="Cancel"
                                            className="px-4 py-2 rounded-lg"
                                        />
                                        <PrimaryBtn
                                            type="submit"
                                            disabled={createTaskMutation.isPending}
                                            text={
                                                createTaskMutation.isPending
                                                    ? "Dispatching..."
                                                    : "Dispatch & Assign"
                                            }
                                            icon={
                                                createTaskMutation.isPending ? (
                                                    <FaSpinner className="text-xs animate-spin" />
                                                ) : (
                                                    <FaPlus className="text-xs" />
                                                )
                                            }
                                            position="left"
                                            className="px-5 py-2.5 rounded-lg disabled:opacity-60"
                                        />
                                    </div>
                                </form>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </>
    );
};

export default Workspace;
