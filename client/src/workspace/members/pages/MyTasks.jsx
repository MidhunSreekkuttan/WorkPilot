import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Helmet } from "react-helmet-async";
import { useNavigate, useOutletContext, useParams, useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import {
  FaBolt,
  FaCalendarAlt,
  FaCheckCircle,
  FaClipboardList,
  FaClock,
  FaColumns,
  FaExclamationTriangle,
  FaEye,
  FaFilter,
  FaFolderOpen,
  FaListUl,
  FaLock,
  FaPaperclip,
  FaRegCommentDots,
  FaSearch,
  FaTimes,
} from "react-icons/fa";
import AxiosInstance from "../../../configs/AxiosInstance";
import {
  applyOptimisticTaskStatusInCaches,
  restoreQuerySnapshot,
  syncServerTaskInCaches,
} from "../../../configs/realtimeCache";
import WorkspaceSkeleton from "../../shared/components/WorkspaceLoaders";
import TaskStatusConfirmModal from "../../shared/components/TaskStatusConfirmModal";
import {
  MANAGER_ONLY_TASK_STATUSES,
  TASK_LOCKED_TOOLTIP,
  TASK_PRIORITY_OPTIONS,
  TASK_STATUS_COLUMNS,
  TASK_SUBMITTED_FOR_REVIEW_TOAST,
  adaptTaskRecord,
  canUserUpdateTaskStatus,
  formatDateOnly,
  formatDateTime,
  getNextCycleStatus,
  getNextStatusActionLabel,
  getTaskInvalidationKeys,
  getTaskLockedTooltip,
  getTaskPriorityStyle,
  getTaskSelectOptions,
  getTaskStatusStyle,
  isTaskStatusLocked,
  requiresTaskCompletionConfirm,
} from "../../../configs/taskHelpers";
import { GhostBtn, PrimaryBtn, SecondaryBtn } from "../../../configs/UseBtn";
import { extractApiError } from "../../../configs/workspaceHelpers";
import { useGlobalUserContext } from "../../../context/GlobalUserContext";
import { useFetchApi, useMutateApi } from "../../../coustom-hooks/UseCallApi";
import {
  ActorIdentity,
  TaskDiscussionAndFiles,
} from "../../shared/components/TaskInspectorSections";

const MyTasks = () => {
  const { workspaceId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { userData } = useGlobalUserContext();
  const queryClient = useQueryClient();
  const outletContext = useOutletContext() || {};
  const rawRole = outletContext.role || "member";
  const normalizedRole = Array.isArray(rawRole) ? rawRole[0] : rawRole;
  const isManager = normalizedRole === "manager";
  const workspaceName =
    outletContext.workspace?.name || `Workspace #${workspaceId}`;

  const [viewMode, setViewMode] = useState("list"); // "list" | "kanban"
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTaskId, setActiveTaskId] = useState(null);
  const [pendingTaskIds, setPendingTaskIds] = useState(() => new Set());
  const [pendingConfirmTask, setPendingConfirmTask] = useState(null);

  const {
    data: tasksResponse,
    isLoading,
    isError,
    error,
    refetch,
  } = useFetchApi(
    ["my-tasks", workspaceId],
    `/workspaces/${workspaceId}/tasks/?mine=true`,
    {
      enabled: Boolean(workspaceId),
    }
  );

  const updateStatusMutation = useMutateApi(
    ({ projectId, taskId, status }) =>
      AxiosInstance.patch(
        `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/`,
        { status }
      ),
    {
      invalidateKeys: (_data, variables) =>
        getTaskInvalidationKeys(workspaceId, variables.projectId, {
          taskId: variables.taskId,
          includeNotifications: true,
        }),
      onMutate: async (variables) =>
        applyOptimisticTaskStatusInCaches(queryClient, {
          workspaceId,
          projectId: variables.projectId,
          taskId: variables.taskId,
          nextStatus: variables.status,
          isManager,
        }),
      onSuccess: (response, variables) => {
        if (response?.data) {
          syncServerTaskInCaches(queryClient, {
            workspaceId,
            projectId: variables.projectId,
            task: response.data,
          });
        }
        if (
          response?.data?.submitted_for_review ||
          (!isManager &&
            variables.status === "completed" &&
            response?.data?.status === "in_review")
        ) {
          toast.success(TASK_SUBMITTED_FOR_REVIEW_TOAST);
          return;
        }
        toast.success(
          `Updated #${response?.data?.short_code || ""} to ${response?.data?.status_display || variables.status
          }.`
        );
      },
      onError: (err, _variables, context) => {
        restoreQuerySnapshot(queryClient, context?.snapshot);
        toast.error(extractApiError(err, "Unable to update task status."));
      },
      onSettled: (_data, _error, variables) => {
        setPendingTaskIds((prev) => {
          const next = new Set(prev);
          next.delete(String(variables.taskId));
          return next;
        });
      },
    }
  );

  const taskParam = searchParams.get("task");
  const effectiveTaskId = activeTaskId ?? (taskParam || null);

  const closeTaskModal = () => {
    setActiveTaskId(null);
    if (searchParams.has("task")) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("task");
      setSearchParams(nextParams, { replace: true });
    }
  };

  useEffect(() => {
    const anyModalOpen = Boolean(effectiveTaskId || pendingConfirmTask);
    document.body.style.overflow = anyModalOpen ? "hidden" : "";
    const handleEsc = (e) => {
      if (e.key === "Escape" && !pendingConfirmTask) {
        setActiveTaskId(null);
        if (searchParams.has("task")) {
          const nextParams = new URLSearchParams(searchParams);
          nextParams.delete("task");
          setSearchParams(nextParams, { replace: true });
        }
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleEsc);
    };
  }, [effectiveTaskId, pendingConfirmTask, searchParams, setSearchParams]);

  if (isLoading) {
    return (
      <WorkspaceSkeleton
        variant="tasks"
        message="Loading your assigned tasks..."
      />
    );
  }

  if (isError || !tasksResponse?.data) {
    return (
      <div className="min-h-[calc(100dvh-7.5rem)] flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-body-md text-text-muted max-w-md">
          {extractApiError(
            error,
            "We could not load your assigned tasks. Please try again."
          )}
        </p>
        <div className="flex items-center gap-3">
          <SecondaryBtn
            type="button"
            onClick={() => navigate(`/work-space/${workspaceId}`)}
            text="Back to Overview"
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

  const rawTasks = Array.isArray(tasksResponse.data) ? tasksResponse.data : [];
  const tasks = rawTasks.map(adaptTaskRecord);
  const activeTask =
    tasks.find((t) => t.id === String(effectiveTaskId)) || null;

  const executeStatusUpdate = (task, nextStatus) => {
    setPendingTaskIds((prev) => {
      const next = new Set(prev);
      next.add(task.id);
      return next;
    });

    updateStatusMutation.mutate({
      projectId: task.projectId,
      taskId: task.id,
      status: nextStatus,
    });
  };

  const handleStatusChange = (task, nextStatus) => {
    if (!nextStatus || task.status === nextStatus) return;
    if (pendingTaskIds.has(task.id)) return;

    if (!canUserUpdateTaskStatus(task, isManager)) {
      toast.info(getTaskLockedTooltip(task, isManager) || TASK_LOCKED_TOOLTIP);
      return;
    }

    if (!isManager && MANAGER_ONLY_TASK_STATUSES.has(nextStatus)) {
      toast.error("Only managers can set a task status to In Review or Blocked.");
      return;
    }

    if (requiresTaskCompletionConfirm(nextStatus, isManager)) {
      setPendingConfirmTask({ task, nextStatus });
      return;
    }

    executeStatusUpdate(task, nextStatus);
  };

  const q = searchQuery.trim().toLowerCase();
  const filteredTasks = tasks.filter((task) => {
    if (statusFilter !== "all" && task.status !== statusFilter) return false;
    if (priorityFilter !== "all" && task.priority !== priorityFilter)
      return false;

    if (!q) return true;
    return (
      task.title.toLowerCase().includes(q) ||
      task.shortCode.toLowerCase().includes(q) ||
      task.description.toLowerCase().includes(q) ||
      task.projectName.toLowerCase().includes(q) ||
      task.projectCode.toLowerCase().includes(q) ||
      (task.assignedBy?.full_name || "").toLowerCase().includes(q)
    );
  });

  // Personal Telemetry Calculations
  const totalAssigned = tasks.length;
  const todoCount = tasks.filter((t) => t.status === "todo").length;
  const inProgressCount = tasks.filter((t) => t.status === "in_progress").length;
  const inReviewCount = tasks.filter((t) => t.status === "in_review").length;
  const blockedCount = tasks.filter((t) => t.status === "blocked").length;
  const completedCount = tasks.filter((t) => t.status === "completed").length;
  const overdueCount = tasks.filter((t) => t.isOverdue).length;
  const completionRate =
    totalAssigned > 0 ? Math.round((completedCount / totalAssigned) * 100) : 0;

  const statusTabs = [
    { id: "all", label: "All", count: totalAssigned },
    { id: "todo", label: "To Do", count: todoCount },
    { id: "in_progress", label: "In Progress", count: inProgressCount },
    { id: "in_review", label: "In Review", count: inReviewCount },
    { id: "blocked", label: "Blocked", count: blockedCount },
    { id: "completed", label: "Completed", count: completedCount },
  ];

  const userDisplayName =
    userData?.full_name ||
    [userData?.first_name, userData?.last_name].filter(Boolean).join(" ") ||
    userData?.email ||
    "Member";

  return (
    <>
      <Helmet>
        <title>WorkPilot | My Tasks • {workspaceName}</title>
      </Helmet>

      <div className="min-h-[calc(100dvh-7.5rem)] w-full flex-1 flex flex-col min-w-0 surface-level-0 text-text-main selection:bg-brand-orange selection:text-white">
        <main className="max-w-[1440px] w-full min-w-0 mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 flex flex-col gap-5 sm:gap-6">
          {/* =========================================================
              1. PERSONAL TELEMETRY HEADER
             ========================================================= */}
          <section className="bg-panel dark:bg-surface-container rounded-2xl p-4 sm:p-6 border border-outline-variant/40 shadow-level-2 flex flex-col gap-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                <div className="w-12 h-12 rounded-xl bg-brand-orange/15 border border-brand-orange/30 text-brand-orange flex items-center justify-center shrink-0 shadow-xs">
                  <FaClipboardList className="text-xl" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-brand-cyan/15 border border-brand-cyan/30 text-brand-cyan text-label-caps font-mono">
                      <FaBolt className="text-[10px]" />
                      PERSONAL EXECUTION CONSOLE
                    </span>
                    <span className="text-xs font-mono text-text-muted uppercase">
                      {workspaceName} • {userDisplayName}
                    </span>
                  </div>
                  <h1 className="text-headline-md sm:text-headline-lg font-extrabold text-text-main tracking-tight mt-1">
                    My Assigned Tasks
                  </h1>
                  <p className="text-body-md text-text-muted">
                    Update task progress, post execution comments, and upload
                    deliverable attachments across your assigned projects.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 self-start lg:self-center shrink-0">
                <div className="inline-flex items-center bg-surface-container-lowest p-1 rounded-xl border border-outline-variant/40">
                  <button
                    type="button"
                    onClick={() => setViewMode("list")}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-label-md transition-all cursor-pointer ${viewMode === "list"
                        ? "bg-panel dark:bg-surface-container-high text-brand-orange font-semibold shadow-xs"
                        : "text-text-muted hover:text-text-main"
                      }`}
                  >
                    <FaListUl className="text-xs" />
                    <span>Focus Cards</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("kanban")}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-label-md transition-all cursor-pointer ${viewMode === "kanban"
                        ? "bg-panel dark:bg-surface-container-high text-brand-orange font-semibold shadow-xs"
                        : "text-text-muted hover:text-text-main"
                      }`}
                  >
                    <FaColumns className="text-xs" />
                    <span>Kanban</span>
                  </button>
                </div>
              </div>
            </div>

            {/* 4-Card KPI Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5 pt-2 border-t border-outline-variant/30">
              <div className="bg-surface-container-low rounded-xl p-4 border border-outline-variant/30 flex items-center justify-between">
                <div>
                  <span className="text-label-caps text-text-muted">
                    ASSIGNED TO ME
                  </span>
                  <div className="text-2xl font-extrabold font-display text-text-main mt-1">
                    {totalAssigned} {totalAssigned === 1 ? "Task" : "Tasks"}
                  </div>
                  <span className="text-[11px] font-mono text-text-muted">
                    {todoCount} to do • {overdueCount} overdue
                  </span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-primary/15 border border-primary/30 text-primary flex items-center justify-center">
                  <FaClipboardList className="text-base" />
                </div>
              </div>

              <div className="bg-surface-container-low rounded-xl p-4 border border-outline-variant/30 flex items-center justify-between">
                <div>
                  <span className="text-label-caps text-text-muted">
                    IN PROGRESS
                  </span>
                  <div className="text-2xl font-extrabold font-display text-brand-orange mt-1">
                    {inProgressCount}
                  </div>
                  <span className="text-[11px] font-mono text-text-muted">
                    Currently active
                  </span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-brand-orange/15 border border-brand-orange/30 text-brand-orange flex items-center justify-center">
                  <FaClock className="text-base" />
                </div>
              </div>

              <div className="bg-surface-container-low rounded-xl p-4 border border-outline-variant/30 flex items-center justify-between">
                <div>
                  <span className="text-label-caps text-text-muted">
                    IN REVIEW / BLOCKED
                  </span>
                  <div className="text-2xl font-extrabold font-display text-brand-cyan mt-1">
                    {inReviewCount}{" "}
                    <span className="text-sm font-mono text-error font-semibold">
                      / {blockedCount} blk
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-text-muted">
                    Awaiting sign-off
                  </span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-brand-cyan/15 border border-brand-cyan/30 text-brand-cyan flex items-center justify-center">
                  <FaEye className="text-base" />
                </div>
              </div>

              <div className="bg-surface-container-low rounded-xl p-4 border border-outline-variant/30 flex items-center justify-between">
                <div>
                  <span className="text-label-caps text-text-muted">
                    COMPLETION ({completionRate}%)
                  </span>
                  <div className="text-2xl font-extrabold font-display text-brand-emerald mt-1">
                    {completedCount}/{totalAssigned}
                  </div>
                  <span className="text-[11px] font-mono text-text-muted">
                    Delivered tasks
                  </span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-brand-emerald/15 border border-brand-emerald/30 text-brand-emerald flex items-center justify-center">
                  <FaCheckCircle className="text-base" />
                </div>
              </div>
            </div>
          </section>

          {/* =========================================================
              2. SEARCH & FILTER BAR
             ========================================================= */}
          <section className="bg-panel dark:bg-surface-container rounded-2xl p-4 border border-outline-variant/40 shadow-level-2 flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3.5">
            <div className="relative w-full xl:flex-1 min-w-0 flex items-center">
              <FaSearch className="absolute left-3.5 text-text-muted text-xs pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search my tasks by WP ID, title, project, or assigner..."
                className="input-kinetic pl-9 bg-surface-container-lowest h-10"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-1.5 text-label-md text-text-muted mr-1">
                <FaFilter className="text-xs text-brand-orange" />
                <span>Filter:</span>
              </div>

              {/* Status Tabs */}
              <div className="w-full sm:w-auto max-w-full flex items-center gap-1 bg-surface-container-lowest p-1 rounded-xl border border-outline-variant/40 overflow-x-auto no-scrollbar">
                {statusTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap cursor-pointer ${statusFilter === tab.id
                        ? "bg-panel dark:bg-surface-container-high text-brand-orange font-semibold shadow-xs"
                        : "text-text-muted hover:text-text-main"
                      }`}
                  >
                    <span>{tab.label}</span>
                    <span className="ml-1.5 px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-card dark:bg-surface-container-highest text-text-muted">
                      {tab.count}
                    </span>
                  </button>
                ))}
              </div>

              <select
                aria-label="Filter by priority"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="h-10 px-3 rounded-lg bg-surface-container-lowest border border-outline-variant/50 text-body-sm text-text-main focus:outline-none focus:border-brand-orange cursor-pointer"
              >
                <option value="all">All Priorities</option>
                {TASK_PRIORITY_OPTIONS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} Priority
                  </option>
                ))}
              </select>

              {(statusFilter !== "all" ||
                priorityFilter !== "all" ||
                searchQuery.trim() !== "") && (
                  <GhostBtn
                    type="button"
                    onClick={() => {
                      setStatusFilter("all");
                      setPriorityFilter("all");
                      setSearchQuery("");
                    }}
                    text="Reset"
                    className="text-xs px-3 py-2 rounded-lg"
                  />
                )}
            </div>
          </section>

          {/* =========================================================
              3. TASK CARDS (FOCUS LIST VIEW OR KANBAN VIEW)
             ========================================================= */}
          {viewMode === "list" ? (
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {filteredTasks.length > 0 ? (
                filteredTasks.map((task) => {
                  const stStyle = getTaskStatusStyle(task.status);
                  const priStyle = getTaskPriorityStyle(task.priority);
                  const isBusy = pendingTaskIds.has(task.id);
                  const dueLabel = formatDateTime(task.dueDate);

                  return (
                    <div
                      key={task.id}
                      className="bg-panel dark:bg-surface-container rounded-2xl p-4 sm:p-6 border border-outline-variant/40 shadow-level-2 card-kinetic-interactive flex flex-col justify-between gap-4 sm:gap-5"
                    >
                      <div className="flex flex-col gap-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2.5 py-0.5 rounded bg-brand-orange/15 border border-brand-orange/30 text-brand-orange font-mono text-xs font-bold">
                              #{task.shortCode}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-xs font-mono font-semibold ${priStyle.badgeClass}`}
                            >
                              {priStyle.isElevated && (
                                <FaExclamationTriangle className="text-[10px]" />
                              )}
                              {priStyle.label}
                            </span>
                            {task.isOverdue && (
                              <span className="px-2 py-0.5 rounded bg-error/15 text-error border border-error/30 text-[10px] font-mono font-bold uppercase">
                                Overdue
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                navigate(
                                  `/work-space/${workspaceId}/projects/${task.projectId}`
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-card dark:bg-surface-container-highest text-xs text-text-muted hover:text-brand-orange transition-colors cursor-pointer"
                            >
                              <FaFolderOpen className="text-[10px] text-brand-orange" />
                              <span className="font-mono text-brand-cyan">
                                {task.projectCode}
                              </span>
                              <span>{task.projectName}</span>
                            </button>
                          </div>

                          <span
                            className={`px-3 py-1 rounded-full text-xs font-mono font-semibold ${stStyle.badgeClass}`}
                          >
                            {task.statusDisplay}
                          </span>
                        </div>

                        <div>
                          <h2 className="text-headline-sm font-bold text-text-main leading-snug">
                            {task.title}
                          </h2>
                          <p className="text-body-sm text-text-muted mt-1 leading-relaxed">
                            {task.description ||
                              "No task description provided."}
                          </p>
                        </div>

                        {/* Assigner & Due Date Audit Strip */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-surface-container-lowest border border-outline-variant/30">
                          <div>
                            <span className="text-[10px] font-mono uppercase text-text-muted block mb-1.5">
                              Assigned By
                            </span>
                            <ActorIdentity
                              actor={task.assignedBy}
                              emptyLabel="Workspace Manager"
                            />
                          </div>

                          <div className="flex flex-col justify-center gap-1 text-xs font-mono">
                            <span
                              className={`inline-flex items-center gap-1.5 ${task.isOverdue
                                  ? "text-error font-semibold"
                                  : "text-text-muted"
                                }`}
                            >
                              <FaCalendarAlt className="text-brand-orange text-[11px]" />
                              <span>{dueLabel || "No due date"}</span>
                            </span>
                            <div className="flex items-center gap-3 text-[11px] text-text-muted">
                              <span className="inline-flex items-center gap-1">
                                <FaRegCommentDots className="text-[10px]" />
                                {task.commentsCount} comments
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <FaPaperclip className="text-[10px]" />
                                {task.attachmentsCount} files
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Card Footer Actions */}
                      {(() => {
                        const isLocked = isTaskStatusLocked(task, isManager);
                        const lockedTooltip =
                          getTaskLockedTooltip(task, isManager) ||
                          TASK_LOCKED_TOOLTIP;
                        const canUpdateStatus = canUserUpdateTaskStatus(
                          task,
                          isManager
                        );
                        const selectOptions = getTaskSelectOptions(
                          task.status,
                          isManager
                        );
                        const nextCycleStatus = getNextCycleStatus(
                          task.status,
                          isManager
                        );
                        const isInReview = task.status === "in_review";

                        return (
                          <div className="pt-3 border-t border-outline-variant/30 flex flex-wrap items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <SecondaryBtn
                                type="button"
                                onClick={() => setActiveTaskId(task.id)}
                                text="Comments & Files"
                                icon={
                                  <FaRegCommentDots className="text-xs text-brand-cyan" />
                                }
                                position="left"
                                className="px-3.5 py-2 rounded-xl text-xs"
                              />
                              <select
                                aria-label={`Set status for ${task.title}`}
                                value={task.status}
                                disabled={isBusy || !canUpdateStatus}
                                title={isLocked ? lockedTooltip : undefined}
                                onChange={(e) =>
                                  handleStatusChange(task, e.target.value)
                                }
                                className="h-9 px-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant/50 text-xs font-mono text-text-main focus:outline-none focus:border-brand-orange cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                              >
                                {selectOptions.map((st) => (
                                  <option
                                    key={st.id}
                                    value={st.id}
                                    disabled={st.disabled}
                                  >
                                    {st.label}
                                  </option>
                                ))}
                              </select>
                              {isLocked && (
                                <span
                                  title={lockedTooltip}
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-mono ${
                                    isInReview
                                      ? "bg-brand-cyan/10 border-brand-cyan/30 text-brand-cyan"
                                      : "bg-brand-emerald/10 border-brand-emerald/25 text-brand-emerald"
                                  }`}
                                >
                                  <FaLock className="text-[9px]" />
                                  {isInReview ? "Pending Approval" : "Approved"}
                                </span>
                              )}
                            </div>

                            {nextCycleStatus ? (
                              <PrimaryBtn
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  handleStatusChange(task, nextCycleStatus)
                                }
                                text={
                                  isBusy
                                    ? "Updating..."
                                    : getNextStatusActionLabel(
                                        task.status,
                                        isManager
                                      )
                                }
                                className="px-4 py-2 rounded-xl text-xs disabled:opacity-60"
                              />
                            ) : (
                              <button
                                type="button"
                                disabled
                                title={lockedTooltip}
                                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-mono font-semibold border opacity-85 cursor-not-allowed ${
                                  isInReview
                                    ? "bg-brand-cyan/10 border-brand-cyan/30 text-brand-cyan"
                                    : "bg-surface-container-highest border-outline-variant/40 text-text-muted"
                                }`}
                              >
                                <FaLock className="text-[10px]" />
                                <span>
                                  {getNextStatusActionLabel(
                                    task.status,
                                    isManager
                                  )}
                                </span>
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  );
                })
              ) : (
                <div className="lg:col-span-2 bg-panel dark:bg-surface-container rounded-2xl p-12 border border-outline-variant/40 text-center flex flex-col items-center gap-3">
                  <FaClipboardList className="text-3xl text-text-muted" />
                  <h3 className="text-title-md font-bold text-text-main">
                    {tasks.length === 0
                      ? "No tasks assigned to you yet"
                      : "No assigned tasks match your filter"}
                  </h3>
                  <p className="text-body-sm text-text-muted max-w-md">
                    {tasks.length === 0
                      ? "When a workspace manager assigns a task to you, it will appear here."
                      : "Try clearing your search query or switching status tabs."}
                  </p>
                </div>
              )}
            </section>
          ) : (
            /* KANBAN BOARD VIEW (ALL 5 STATUS COLUMNS) */
            <section className="w-full min-w-0 flex gap-4 overflow-x-auto snap-x snap-mandatory custom-scrollbar pb-3 items-start">
              {TASK_STATUS_COLUMNS.map((col) => {
                const colTasks = filteredTasks.filter(
                  (t) => t.status === col.id
                );
                const colStyle = getTaskStatusStyle(col.id);

                return (
                  <div
                    key={col.id}
                    className="min-w-[280px] sm:min-w-[295px] flex-1 snap-start bg-panel dark:bg-surface-container rounded-2xl p-3.5 sm:p-4 border border-outline-variant/40 shadow-level-2 flex flex-col gap-3.5 sm:gap-4 min-h-[380px] sm:min-h-[420px]"
                  >
                    <div className="flex items-center justify-between pb-3 border-b border-outline-variant/30">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-2.5 h-2.5 rounded-full ${colStyle.dotClass}`}
                        />
                        <h2 className="text-title-md font-bold text-text-main">
                          {col.label}
                        </h2>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-card dark:bg-surface-container-highest text-xs font-mono font-bold text-text-muted">
                        {colTasks.length}
                      </span>
                    </div>

                    <div className="flex flex-col gap-3.5">
                      {colTasks.length > 0 ? (
                        colTasks.map((task) => {
                          const priStyle = getTaskPriorityStyle(task.priority);
                          const isBusy = pendingTaskIds.has(task.id);
                          const dueLabel = formatDateOnly(task.dueDate);

                          return (
                            <div
                              key={task.id}
                              onClick={() => setActiveTaskId(task.id)}
                              className="card-kinetic card-kinetic-interactive bg-card/60 dark:bg-surface-container-low p-4 flex flex-col gap-3 cursor-pointer"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${priStyle.badgeClass}`}
                                >
                                  {priStyle.label}
                                </span>
                                <span className="text-xs font-mono font-semibold text-text-muted">
                                  #{task.shortCode}
                                </span>
                              </div>

                              <h3 className="text-body-md font-bold text-text-main leading-snug break-words min-w-0">
                                {task.title}
                              </h3>

                              <div className="bg-panel/80 dark:bg-surface-container px-2.5 py-2 rounded-lg border border-outline-variant/30 flex items-center justify-between gap-2 text-xs">
                                <span className="text-text-muted truncate">
                                  <span className="font-mono text-brand-cyan">
                                    {task.projectCode}
                                  </span>{" "}
                                  • {task.projectName}
                                </span>
                                <span className="font-mono text-[11px] text-text-muted shrink-0">
                                  {task.commentsCount}c / {task.attachmentsCount}f
                                </span>
                              </div>

                              <div className="pt-2 border-t border-outline-variant/25 flex items-center justify-between gap-2">
                                <span
                                  className={`text-[11px] font-mono flex items-center gap-1 ${task.isOverdue
                                      ? "text-error font-semibold"
                                      : "text-text-muted"
                                    }`}
                                >
                                  <FaCalendarAlt className="text-[10px] text-brand-orange" />
                                  {dueLabel || "No due"}
                                </span>

                                {(() => {
                                  const nextCycleStatus = getNextCycleStatus(
                                    task.status,
                                    isManager
                                  );
                                  if (!nextCycleStatus) {
                                    const lockedTooltip =
                                      getTaskLockedTooltip(task, isManager) ||
                                      TASK_LOCKED_TOOLTIP;
                                    const isInReview =
                                      task.status === "in_review";
                                    return (
                                      <span
                                        title={lockedTooltip}
                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[10px] font-mono font-semibold cursor-not-allowed ${
                                          isInReview
                                            ? "bg-brand-cyan/10 border-brand-cyan/30 text-brand-cyan"
                                            : "bg-surface-container-highest border-outline-variant/40 text-text-muted"
                                        }`}
                                      >
                                        <FaLock className="text-[9px]" />
                                        {isInReview
                                          ? "Pending Review"
                                          : "Approved"}
                                      </span>
                                    );
                                  }

                                  return (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleStatusChange(task, nextCycleStatus);
                                      }}
                                      className="px-2.5 py-1 rounded bg-brand-orange/15 hover:bg-brand-orange text-brand-orange hover:text-white text-[10px] font-mono font-bold transition-colors cursor-pointer disabled:opacity-50"
                                    >
                                      {isBusy
                                        ? "..."
                                        : nextCycleStatus === "completed"
                                          ? isManager
                                            ? "Approve ✓"
                                            : "Submit ✓"
                                          : "Advance →"}
                                    </button>
                                  );
                                })()}
                              </div>
                            </div>
                          );
                        })
                      ) : (
                        <div className="py-10 px-4 text-center rounded-xl border border-dashed border-outline-variant/40 text-xs text-text-muted">
                          No tasks in {col.label}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          )}
        </main>

        {/* =========================================================
            4. TASK EXECUTION, COMMENTS & ATTACHMENTS MODAL
           ========================================================= */}
        {activeTask && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) closeTaskModal();
            }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2.5 sm:p-6 bg-background/80 backdrop-blur-md"
          >
            <div className="relative w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl">
              <div className="shrink-0 px-5 sm:px-6 pt-5 pb-4 flex items-start justify-between gap-3 border-b border-outline-variant/30 bg-panel dark:bg-surface-container z-10">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono font-bold text-brand-orange bg-brand-orange/15 px-2 py-0.5 rounded">
                      #{activeTask.shortCode}
                    </span>
                    <span className="text-xs font-mono text-brand-cyan">
                      {activeTask.projectCode} • {activeTask.projectName}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold ${getTaskStatusStyle(activeTask.status).badgeClass
                        }`}
                    >
                      {activeTask.statusDisplay}
                    </span>
                  </div>
                  <h3 className="text-headline-sm font-bold text-text-main mt-2">
                    {activeTask.title}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Close task modal"
                  onClick={closeTaskModal}
                  className="text-text-muted hover:text-text-main p-2 rounded-lg cursor-pointer shrink-0"
                >
                  <FaTimes />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 sm:p-6 flex flex-col gap-5">
                <p className="text-body-md text-text-muted bg-surface-container-lowest p-3.5 rounded-xl border border-outline-variant/30 whitespace-pre-wrap">
                  {activeTask.description || "No task description provided."}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/30">
                  <div>
                    <span className="text-[10px] font-mono uppercase text-text-muted block mb-1.5">
                      Assigned By
                    </span>
                    <ActorIdentity
                      actor={activeTask.assignedBy}
                      emptyLabel="Workspace Manager"
                    />
                  </div>
                  <div className="flex flex-col justify-center gap-1.5">
                    <label className="text-[10px] font-mono uppercase text-text-muted">
                      Update Status
                    </label>
                    <select
                      aria-label={`Update status for ${activeTask.title}`}
                      value={activeTask.status}
                      disabled={
                        pendingTaskIds.has(activeTask.id) ||
                        !canUserUpdateTaskStatus(activeTask, isManager)
                      }
                      title={
                        isTaskStatusLocked(activeTask, isManager)
                          ? getTaskLockedTooltip(activeTask, isManager) ||
                            TASK_LOCKED_TOOLTIP
                          : undefined
                      }
                      onChange={(e) =>
                        handleStatusChange(activeTask, e.target.value)
                      }
                      className="input-kinetic bg-panel h-9 text-xs font-mono disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {getTaskSelectOptions(activeTask.status, isManager).map(
                        (st) => (
                          <option
                            key={st.id}
                            value={st.id}
                            disabled={st.disabled}
                          >
                            {st.label}
                          </option>
                        )
                      )}
                    </select>
                    {isTaskStatusLocked(activeTask, isManager) && (
                      <p className="text-[11px] font-mono text-text-muted inline-flex items-center gap-1.5 mt-0.5">
                        <FaLock
                          className={`text-[9px] shrink-0 ${
                            activeTask.status === "in_review"
                              ? "text-brand-cyan"
                              : "text-brand-emerald"
                          }`}
                        />
                        <span>
                          {getTaskLockedTooltip(activeTask, isManager) ||
                            TASK_LOCKED_TOOLTIP}
                        </span>
                      </p>
                    )}
                  </div>
                </div>

                <TaskDiscussionAndFiles
                  workspaceId={workspaceId}
                  projectId={activeTask.projectId}
                  taskId={activeTask.id}
                  isManager={isManager}
                  currentUserId={userData?.id}
                />
              </div>

              <div className="shrink-0 px-5 sm:px-6 py-4 border-t border-outline-variant/30 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 bg-panel/95 dark:bg-surface-container">
                <SecondaryBtn
                  type="button"
                  onClick={() => {
                    setActiveTaskId(null);
                    navigate(
                      `/work-space/${workspaceId}/projects/${activeTask.projectId}`
                    );
                  }}
                  text="Inspect Project"
                  icon={<FaFolderOpen className="text-xs text-brand-orange" />}
                  position="left"
                  className="w-full sm:w-auto px-3.5 py-2.5 sm:py-2 rounded-lg text-xs justify-center"
                />
                <GhostBtn
                  type="button"
                  onClick={closeTaskModal}
                  text="Close"
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg justify-center"
                />
              </div>
            </div>
          </div>
        )}

        <TaskStatusConfirmModal
          isOpen={Boolean(pendingConfirmTask)}
          taskTitle={pendingConfirmTask?.task?.title}
          taskShortCode={pendingConfirmTask?.task?.shortCode}
          isPending={Boolean(
            pendingConfirmTask &&
              pendingTaskIds.has(pendingConfirmTask.task?.id)
          )}
          onCancel={() => setPendingConfirmTask(null)}
          onConfirm={() => {
            if (!pendingConfirmTask) return;
            const { task, nextStatus } = pendingConfirmTask;
            setPendingConfirmTask(null);
            executeStatusUpdate(task, nextStatus);
          }}
        />
      </div>
    </>
  );
};

export default MyTasks;