import { useEffect, useState } from "react";
import { Helmet } from "react-helmet-async";
import { useNavigate, useOutletContext, useParams, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import {
  FaBolt,
  FaCalendarAlt,
  FaCheck,
  FaCheckCircle,
  FaClock,
  FaColumns,
  FaExclamationTriangle,
  FaEye,
  FaFilter,
  FaFolderOpen,
  FaListUl,
  FaPaperclip,
  FaPlus,
  FaRegCommentDots,
  FaSearch,
  FaSpinner,
  FaTasks,
  FaTimes,
  FaTrashAlt,
} from "react-icons/fa";
import AxiosInstance from "../../../configs/AxiosInstance";
import WorkspaceSkeleton from "../../shared/components/WorkspaceLoaders";
import {
  TASK_PRIORITY_OPTIONS,
  TASK_STATUS_COLUMNS,
  adaptTaskRecord,
  formatDateOnly,
  formatDateTime,
  getNextCycleStatus,
  getTaskPriorityStyle,
  getTaskStatusStyle,
  invalidateAllTaskQueries,
  toDateTimeLocalValue,
  toUtcIsoOrNull,
} from "../../../configs/taskHelpers";
import { GhostBtn, PrimaryBtn, SecondaryBtn } from "../../../configs/UseBtn";
import { extractApiError } from "../../../configs/workspaceHelpers";
import { useGlobalUserContext } from "../../../context/GlobalUserContext";
import { useFetchApi, useMutateApi } from "../../../coustom-hooks/UseCallApi";
import useForm from "../../../coustom-hooks/UseForm";
import {
  ActorIdentity,
  TaskDiscussionAndFiles,
  UserAvatar,
} from "../../shared/components/TaskInspectorSections";

const ManageTasks = () => {
  const { workspaceId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { userData } = useGlobalUserContext();
  const outletContext = useOutletContext() || {};
  const rawRole = outletContext.role || "manager";
  const normalizedRole = Array.isArray(rawRole) ? rawRole[0] : rawRole;
  const workspaceName =
    outletContext.workspace?.name || `Workspace #${workspaceId}`;

  const [viewMode, setViewMode] = useState("kanban"); // "kanban" | "table"
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [projectFilter, setProjectFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [taskToDelete, setTaskToDelete] = useState(null);
  const [pendingTaskIds, setPendingTaskIds] = useState(() => new Set());

  const { values, handleChange } = useForm({
    title: "",
    description: "",
    projectId: "",
    assigneeId: "",
    priority: "high",
    status: "todo",
    dueDate: "",
    editTitle: "",
    editDescription: "",
    editAssigneeId: "",
    editPriority: "medium",
    editStatus: "todo",
    editDueDate: "",
  });

  const {
    data: tasksResponse,
    isLoading: isTasksLoading,
    isError: isTasksError,
    error: tasksError,
    refetch: refetchTasks,
  } = useFetchApi(
    ["workspace-tasks", workspaceId],
    `/workspaces/${workspaceId}/tasks/`,
    {
      enabled: Boolean(workspaceId),
      staleTime: 30 * 1000,
    }
  );

  const { data: projectsResponse, isLoading: isProjectsLoading } = useFetchApi(
    ["workspace-projects", workspaceId],
    `/workspaces/${workspaceId}/projects/`,
    {
      enabled: Boolean(workspaceId),
      staleTime: 30 * 1000,
    }
  );

  const apiProjects = Array.isArray(projectsResponse?.data)
    ? projectsResponse.data
    : [];
  const workspaceProjects = apiProjects.map((p) => ({
    id: String(p.id),
    code:
      p.code || `PRJ-${String(p.id).split("-")[0].slice(0, 4).toUpperCase()}`,
    name: p.name || "Untitled Project",
    members: Array.isArray(p.members)
      ? p.members.map((m) => ({
          membershipId: String(m.membership_id || m.id),
          fullName: m.full_name || "Member",
          jobTitle: m.job_title || "",
          workspaceRole: m.workspace_role || "member",
        }))
      : [],
  }));

  const rawTasks = Array.isArray(tasksResponse?.data) ? tasksResponse.data : [];
  const tasks = rawTasks.map(adaptTaskRecord);

  useEffect(() => {
    const taskParam = searchParams.get("task");
    if (!taskParam || !Array.isArray(tasksResponse?.data)) return undefined;

    const matchedRaw = tasksResponse.data.find(
      (t) => String(t.id) === String(taskParam)
    );
    if (!matchedRaw) return undefined;

    const timer = setTimeout(() => {
      const adapted = adaptTaskRecord(matchedRaw);
      setSelectedTaskId(adapted.id);
      handleChange({ target: { name: "editTitle", value: adapted.title, type: "text" } });
      handleChange({
        target: { name: "editDescription", value: adapted.description || "", type: "text" },
      });
      handleChange({
        target: {
          name: "editAssigneeId",
          value: adapted.assignedTo?.membership_id || "",
          type: "text",
        },
      });
      handleChange({ target: { name: "editPriority", value: adapted.priority, type: "text" } });
      handleChange({ target: { name: "editStatus", value: adapted.status, type: "text" } });
      handleChange({
        target: {
          name: "editDueDate",
          value: toDateTimeLocalValue(adapted.dueDate),
          type: "text",
        },
      });

      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("task");
      setSearchParams(nextParams, { replace: true });
    }, 0);

    return () => clearTimeout(timer);
  }, [searchParams, setSearchParams, tasksResponse?.data, handleChange]);

  const selectedTask =
    tasks.find((t) => t.id === String(selectedTaskId)) || null;

  const createTaskMutation = useMutateApi(
    ({ projectId, payload }) =>
      AxiosInstance.post(
        `/workspaces/${workspaceId}/projects/${projectId}/tasks/`,
        payload
      ),
    {
      onSuccess: (_response, variables) => {
        toast.success("Task created and assigned.");
        handleChange({ target: { name: "title", value: "", type: "text" } });
        handleChange({
          target: { name: "description", value: "", type: "text" },
        });
        handleChange({ target: { name: "dueDate", value: "", type: "text" } });
        handleChange({ target: { name: "status", value: "todo", type: "text" } });
        handleChange({
          target: { name: "priority", value: "high", type: "text" },
        });
        setIsCreateModalOpen(false);
        invalidateAllTaskQueries(queryClient, workspaceId, variables.projectId);
      },
      onError: (err) => {
        toast.error(extractApiError(err, "Unable to create task."));
      },
    }
  );

  const updateTaskMutation = useMutateApi(
    ({ projectId, taskId, payload }) =>
      AxiosInstance.patch(
        `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/`,
        payload
      ),
    {
      onSuccess: (response, variables) => {
        invalidateAllTaskQueries(queryClient, workspaceId, variables.projectId);
        if (variables.showSuccessToast) {
          toast.success(
            variables.successMessage ||
              `Task ${response?.data?.short_code || ""} updated.`
          );
        }
      },
      onError: (err) => {
        toast.error(extractApiError(err, "Unable to update task."));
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

  const deleteTaskMutation = useMutateApi(
    ({ projectId, taskId }) =>
      AxiosInstance.delete(
        `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/`
      ),
    {
      onSuccess: (_response, variables) => {
        toast.success("Task deleted.");
        if (selectedTaskId === String(variables.taskId)) {
          setSelectedTaskId(null);
        }
        setTaskToDelete(null);
        invalidateAllTaskQueries(queryClient, workspaceId, variables.projectId);
      },
      onError: (err) => {
        toast.error(extractApiError(err, "Unable to delete task."));
      },
    }
  );

  useEffect(() => {
    const anyModalOpen = Boolean(
      isCreateModalOpen || selectedTaskId || taskToDelete
    );
    document.body.style.overflow = anyModalOpen ? "hidden" : "";

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setSelectedTaskId(null);
        if (!createTaskMutation.isPending) setIsCreateModalOpen(false);
        if (!deleteTaskMutation.isPending) setTaskToDelete(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    isCreateModalOpen,
    selectedTaskId,
    taskToDelete,
    createTaskMutation.isPending,
    deleteTaskMutation.isPending,
  ]);

  const handleOpenCreateModal = () => {
    if (workspaceProjects.length === 0) {
      toast.info("Create a project first before assigning tasks.");
      return;
    }
    const defaultProj =
      workspaceProjects.find((p) => p.id === values.projectId) ||
      workspaceProjects[0];
    handleChange({
      target: { name: "projectId", value: defaultProj.id, type: "text" },
    });
    handleChange({
      target: {
        name: "assigneeId",
        value: defaultProj.members[0]?.membershipId || "",
        type: "text",
      },
    });
    setIsCreateModalOpen(true);
  };

  const handleCreateProjectChange = (e) => {
    const nextProjectId = e.target.value;
    handleChange(e);
    const nextProject = workspaceProjects.find((p) => p.id === nextProjectId);
    const currentValid = nextProject?.members.some(
      (m) => m.membershipId === values.assigneeId
    );
    if (!currentValid) {
      handleChange({
        target: {
          name: "assigneeId",
          value: nextProject?.members[0]?.membershipId || "",
          type: "text",
        },
      });
    }
  };

  const handleOpenTaskModal = (task) => {
    setSelectedTaskId(task.id);
    handleChange({
      target: { name: "editTitle", value: task.title, type: "text" },
    });
    handleChange({
      target: {
        name: "editDescription",
        value: task.description || "",
        type: "text",
      },
    });
    handleChange({
      target: {
        name: "editAssigneeId",
        value: task.assignedTo?.membership_id || "",
        type: "text",
      },
    });
    handleChange({
      target: { name: "editPriority", value: task.priority, type: "text" },
    });
    handleChange({
      target: { name: "editStatus", value: task.status, type: "text" },
    });
    handleChange({
      target: {
        name: "editDueDate",
        value: toDateTimeLocalValue(task.dueDate),
        type: "text",
      },
    });
  };

  const handleStatusChange = (task, nextStatus) => {
    if (!nextStatus || task.status === nextStatus) return;
    if (pendingTaskIds.has(task.id)) return;

    setPendingTaskIds((prev) => {
      const next = new Set(prev);
      next.add(task.id);
      return next;
    });

    updateTaskMutation.mutate({
      projectId: task.projectId,
      taskId: task.id,
      payload: { status: nextStatus },
      showSuccessToast: true,
      successMessage: `Updated #${task.shortCode} status.`,
    });
  };

  const handleCreateTask = (e) => {
    e.preventDefault();
    if (createTaskMutation.isPending) return;

    const trimmedTitle = values.title.trim();
    const targetProjectId = values.projectId || workspaceProjects[0]?.id;
    if (!trimmedTitle || !targetProjectId) {
      toast.error("Task title and project are required.");
      return;
    }

    createTaskMutation.mutate({
      projectId: targetProjectId,
      payload: {
        title: trimmedTitle,
        description: values.description.trim(),
        assigned_to_id: values.assigneeId || null,
        priority: values.priority,
        status: values.status,
        due_date: toUtcIsoOrNull(values.dueDate),
      },
    });
  };

  const handleSaveTaskEdits = (e) => {
    e.preventDefault();
    if (!selectedTask || updateTaskMutation.isPending) return;

    const trimmedTitle = values.editTitle.trim();
    if (!trimmedTitle) {
      toast.error("Task title cannot be empty.");
      return;
    }

    setPendingTaskIds((prev) => {
      const next = new Set(prev);
      next.add(selectedTask.id);
      return next;
    });

    updateTaskMutation.mutate({
      projectId: selectedTask.projectId,
      taskId: selectedTask.id,
      payload: {
        title: trimmedTitle,
        description: values.editDescription.trim(),
        assigned_to_id: values.editAssigneeId || null,
        priority: values.editPriority,
        status: values.editStatus,
        due_date: toUtcIsoOrNull(values.editDueDate),
      },
      showSuccessToast: true,
      successMessage: "Task details saved.",
    });
  };

  if (isTasksLoading || isProjectsLoading) {
    return (
      <WorkspaceSkeleton
        variant="tasks"
        message="Loading workspace tasks..."
      />
    );
  }

  if (isTasksError || !tasksResponse?.data) {
    return (
      <div className="min-h-[calc(100vh-7.5rem)] flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-body-md text-text-muted max-w-md">
          {extractApiError(
            tasksError,
            "We could not load workspace tasks. Please try again."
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
            onClick={() => refetchTasks()}
            text="Try Again"
            className="px-5 py-2.5 rounded-xl"
          />
        </div>
      </div>
    );
  }

  const q = searchQuery.trim().toLowerCase();
  const filteredTasks = tasks.filter((task) => {
    if (statusFilter !== "all" && task.status !== statusFilter) return false;
    if (priorityFilter !== "all" && task.priority !== priorityFilter)
      return false;
    if (projectFilter !== "all" && task.projectId !== projectFilter)
      return false;

    if (!q) return true;
    return (
      task.title.toLowerCase().includes(q) ||
      task.shortCode.toLowerCase().includes(q) ||
      task.description.toLowerCase().includes(q) ||
      (task.assignedTo?.full_name || "").toLowerCase().includes(q) ||
      (task.assignedBy?.full_name || "").toLowerCase().includes(q) ||
      task.projectName.toLowerCase().includes(q) ||
      task.projectCode.toLowerCase().includes(q)
    );
  });

  // Telemetry metrics
  const totalCount = tasks.length;
  const todoCount = tasks.filter((t) => t.status === "todo").length;
  const inProgressCount = tasks.filter((t) => t.status === "in_progress").length;
  const inReviewCount = tasks.filter((t) => t.status === "in_review").length;
  const blockedCount = tasks.filter((t) => t.status === "blocked").length;
  const completedCount = tasks.filter((t) => t.status === "completed").length;
  const overdueCount = tasks.filter((t) => t.isOverdue).length;
  const completionRate =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const activeCreateProject =
    workspaceProjects.find((p) => p.id === values.projectId) ||
    workspaceProjects[0] ||
    null;
  const createModalMembers = activeCreateProject?.members || [];

  const inspectedTaskProject = selectedTask
    ? workspaceProjects.find((p) => p.id === selectedTask.projectId)
    : null;
  const editModalMembers = inspectedTaskProject?.members || [];

  return (
    <>
      <Helmet>
        <title>WorkPilot | Manage Tasks • {workspaceName}</title>
      </Helmet>

      <div className="min-h-[calc(100vh-7.5rem)] surface-level-0 text-text-main selection:bg-brand-orange selection:text-white">
        <main className="max-w-[1440px] w-full mx-auto px-4 sm:px-8 py-6 flex flex-col gap-6">
          {/* ==========================================
              1. HEADER & SPRINT TELEMETRY BAR
             ========================================== */}
          <section className="bg-panel dark:bg-surface-container rounded-2xl p-5 sm:p-6 border border-outline-variant/40 shadow-level-2 flex flex-col gap-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-brand-orange/15 border border-brand-orange/30 text-brand-orange text-label-caps font-mono">
                    <FaBolt className="text-[10px]" />
                    SPRINT ORCHESTRATION
                  </span>
                  <span className="text-xs font-mono text-text-muted">
                    {workspaceName} • ROLE: {normalizedRole.toUpperCase()}
                  </span>
                </div>

                <h1 className="text-headline-md sm:text-headline-lg text-text-main font-extrabold tracking-tight">
                  Workspace Task Command
                </h1>
                <p className="text-body-md text-text-muted">
                  Create deliverables, balance squad assignments, update task
                  statuses, and review team comments and attachments.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                {/* View Switcher (Kanban / Table) */}
                <div className="inline-flex items-center bg-surface-container-lowest p-1 rounded-xl border border-outline-variant/40">
                  <button
                    type="button"
                    onClick={() => setViewMode("kanban")}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-label-md transition-all cursor-pointer ${
                      viewMode === "kanban"
                        ? "bg-panel dark:bg-surface-container-high text-brand-orange font-semibold shadow-xs"
                        : "text-text-muted hover:text-text-main"
                    }`}
                  >
                    <FaColumns className="text-xs" />
                    <span>Kanban</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("table")}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-label-md transition-all cursor-pointer ${
                      viewMode === "table"
                        ? "bg-panel dark:bg-surface-container-high text-brand-orange font-semibold shadow-xs"
                        : "text-text-muted hover:text-text-main"
                    }`}
                  >
                    <FaListUl className="text-xs" />
                    <span>Table</span>
                  </button>
                </div>

                <PrimaryBtn
                  type="button"
                  onClick={handleOpenCreateModal}
                  text="Create & Assign Task"
                  icon={<FaPlus className="text-xs" />}
                  position="left"
                  className="px-5 py-2.5 rounded-xl text-label-lg"
                />
              </div>
            </div>

            {/* KPI Telemetry Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 pt-2 border-t border-outline-variant/30">
              <div className="bg-surface-container-low rounded-xl p-4 border border-outline-variant/30 flex items-center justify-between">
                <div>
                  <span className="text-label-caps text-text-muted">
                    TOTAL TASKS
                  </span>
                  <div className="text-2xl font-extrabold font-display text-text-main mt-1">
                    {totalCount}
                  </div>
                  <span className="text-[11px] font-mono text-text-muted">
                    {todoCount} to do • {overdueCount} overdue
                  </span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-primary/15 border border-primary/30 text-primary flex items-center justify-center">
                  <FaTasks className="text-base" />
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
                    Active execution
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
                    Verification queue
                  </span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-brand-cyan/15 border border-brand-cyan/30 text-brand-cyan flex items-center justify-center">
                  <FaEye className="text-base" />
                </div>
              </div>

              <div className="bg-surface-container-low rounded-xl p-4 border border-outline-variant/30 flex items-center justify-between">
                <div>
                  <span className="text-label-caps text-text-muted">
                    VELOCITY ({completionRate}%)
                  </span>
                  <div className="text-2xl font-extrabold font-display text-brand-emerald mt-1">
                    {completedCount} Done
                  </div>
                  <span className="text-[11px] font-mono text-text-muted">
                    Across {workspaceProjects.length}{" "}
                    {workspaceProjects.length === 1 ? "project" : "projects"}
                  </span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-brand-emerald/15 border border-brand-emerald/30 text-brand-emerald flex items-center justify-center">
                  <FaCheckCircle className="text-base" />
                </div>
              </div>
            </div>
          </section>

          {/* ==========================================
              2. FILTER & SEARCH CONTROL BAR
             ========================================== */}
          <section className="bg-panel dark:bg-surface-container rounded-2xl p-4 border border-outline-variant/40 shadow-level-2 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3.5">
            <div className="relative flex-1 flex items-center">
              <FaSearch className="absolute left-3.5 text-text-muted text-xs pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by WP ID, title, assignee, creator, or project..."
                className="input-kinetic pl-9 bg-surface-container-lowest h-10"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-1.5 text-label-md text-text-muted mr-1">
                <FaFilter className="text-xs text-brand-orange" />
                <span>Filters:</span>
              </div>

              <select
                aria-label="Filter by project"
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                className="h-10 px-3 rounded-lg bg-surface-container-lowest border border-outline-variant/50 text-body-sm text-text-main focus:outline-none focus:border-brand-orange cursor-pointer"
              >
                <option value="all">All Projects</option>
                {workspaceProjects.map((proj) => (
                  <option key={proj.id} value={proj.id}>
                    {proj.code} • {proj.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-10 px-3 rounded-lg bg-surface-container-lowest border border-outline-variant/50 text-body-sm text-text-main focus:outline-none focus:border-brand-orange cursor-pointer"
              >
                <option value="all">All Statuses</option>
                {TASK_STATUS_COLUMNS.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.label}
                  </option>
                ))}
              </select>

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
                projectFilter !== "all" ||
                searchQuery.trim() !== "") && (
                <GhostBtn
                  type="button"
                  onClick={() => {
                    setStatusFilter("all");
                    setPriorityFilter("all");
                    setProjectFilter("all");
                    setSearchQuery("");
                  }}
                  text="Reset"
                  className="text-xs px-3 py-2 rounded-lg"
                />
              )}
            </div>
          </section>

          {/* ==========================================
              3. MAIN TASKS VIEW (KANBAN OR TABLE)
             ========================================== */}
          {workspaceProjects.length === 0 ? (
            <section className="bg-panel dark:bg-surface-container rounded-2xl p-12 border border-outline-variant/40 text-center flex flex-col items-center gap-3">
              <FaFolderOpen className="text-3xl text-text-placeholder" />
              <h2 className="text-title-md font-bold text-text-main">
                No projects exist in this workspace yet
              </h2>
              <p className="text-body-sm text-text-muted max-w-md">
                Create a project board first so tasks can be assigned to a
                project and contributors.
              </p>
              <PrimaryBtn
                type="button"
                onClick={() =>
                  navigate(`/work-space/${workspaceId}/projects`)
                }
                text="Go to Workspace Projects"
                className="px-4 py-2.5 rounded-xl text-xs mt-1"
              />
            </section>
          ) : viewMode === "kanban" ? (
            <section className="flex gap-4 overflow-x-auto pb-2 items-start">
              {TASK_STATUS_COLUMNS.map((col) => {
                const colTasks = filteredTasks.filter(
                  (t) => t.status === col.id
                );
                const colStyle = getTaskStatusStyle(col.id);

                return (
                  <div
                    key={col.id}
                    className="min-w-[275px] flex-1 bg-panel dark:bg-surface-container rounded-2xl p-4 border border-outline-variant/40 shadow-level-2 flex flex-col gap-3.5 min-h-[420px]"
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
                              onClick={() => handleOpenTaskModal(task)}
                              className="card-kinetic card-kinetic-interactive bg-card/60 dark:bg-surface-container-low p-4 flex flex-col gap-3 cursor-pointer"
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${priStyle.badgeClass}`}
                                >
                                  {priStyle.isElevated && (
                                    <FaExclamationTriangle className="text-[9px]" />
                                  )}
                                  {priStyle.label}
                                </span>
                                <span className="text-xs font-mono font-semibold text-text-muted">
                                  #{task.shortCode}
                                </span>
                              </div>

                              <div>
                                <h3 className="text-body-md font-bold text-text-main leading-snug">
                                  {task.title}
                                </h3>
                                {task.description && (
                                  <p className="text-body-sm text-text-muted line-clamp-2 mt-1">
                                    {task.description}
                                  </p>
                                )}
                              </div>

                              <div className="bg-panel/80 dark:bg-surface-container px-2.5 py-2 rounded-lg border border-outline-variant/30 flex items-center justify-between gap-2 text-xs">
                                <span className="inline-flex items-center gap-1.5 text-text-muted font-medium truncate">
                                  <FaFolderOpen className="text-brand-orange text-[11px] shrink-0" />
                                  <span className="font-mono text-brand-cyan shrink-0">
                                    {task.projectCode}
                                  </span>
                                  <span className="truncate">
                                    {task.projectName}
                                  </span>
                                </span>
                                <div className="flex items-center gap-2 font-mono text-[11px] text-text-muted shrink-0">
                                  <span className="inline-flex items-center gap-1">
                                    <FaRegCommentDots className="text-[10px]" />
                                    {task.commentsCount}
                                  </span>
                                  <span className="inline-flex items-center gap-1">
                                    <FaPaperclip className="text-[10px]" />
                                    {task.attachmentsCount}
                                  </span>
                                </div>
                              </div>

                              <div className="pt-2 border-t border-outline-variant/25 flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <UserAvatar
                                    src={task.assignedTo?.avatar_url}
                                    name={
                                      task.assignedTo?.full_name || "Unassigned"
                                    }
                                    sizeClass="w-6 h-6"
                                  />
                                  <span className="text-xs text-text-main font-medium truncate">
                                    {task.assignedTo?.full_name || "Unassigned"}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span
                                    className={`text-[11px] font-mono flex items-center gap-1 ${
                                      task.isOverdue
                                        ? "text-error font-semibold"
                                        : "text-text-muted"
                                    }`}
                                  >
                                    <FaCalendarAlt className="text-[10px] text-brand-orange" />
                                    {dueLabel || "No due"}
                                  </span>

                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleStatusChange(
                                        task,
                                        getNextCycleStatus(task.status)
                                      );
                                    }}
                                    title="Advance task status"
                                    className="px-2 py-1 rounded bg-brand-orange/15 hover:bg-brand-orange text-brand-orange hover:text-white text-[10px] font-mono font-bold transition-colors cursor-pointer disabled:opacity-50"
                                  >
                                    {isBusy ? "..." : "Advance →"}
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      ) : (
                        <div className="py-12 px-4 text-center rounded-xl border border-dashed border-outline-variant/40 text-text-muted text-body-sm">
                          No tasks in {col.label}.
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          ) : (
            /* TABLE VIEW */
            <section className="bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/40 shadow-level-2 overflow-hidden">
              {filteredTasks.length === 0 ? (
                <div className="p-10 text-center text-body-md text-text-muted">
                  No tasks match your current filters.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-outline-variant/40 bg-surface-container-low text-label-caps text-text-muted">
                        <th className="py-3.5 px-4">Task &amp; Creator</th>
                        <th className="py-3.5 px-4">Project</th>
                        <th className="py-3.5 px-4">Assignee</th>
                        <th className="py-3.5 px-4">Priority</th>
                        <th className="py-3.5 px-4">Status</th>
                        <th className="py-3.5 px-4">Due Date</th>
                        <th className="py-3.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/25 text-body-sm">
                      {filteredTasks.map((task) => {
                        const priStyle = getTaskPriorityStyle(task.priority);
                        const isBusy = pendingTaskIds.has(task.id);
                        const dueLabel = formatDateOnly(task.dueDate);

                        return (
                          <tr
                            key={task.id}
                            onClick={() => handleOpenTaskModal(task)}
                            className="table-row-kinetic cursor-pointer"
                          >
                            <td className="py-3.5 px-4">
                              <div className="flex items-start gap-2.5">
                                <span className="font-mono font-bold text-brand-orange text-xs mt-0.5 shrink-0">
                                  #{task.shortCode}
                                </span>
                                <div>
                                  <p className="font-semibold text-text-main">
                                    {task.title}
                                  </p>
                                  <span className="text-[11px] font-mono text-text-muted">
                                    Assigned by{" "}
                                    {task.assignedBy?.full_name || "Manager"} •{" "}
                                    {task.commentsCount} comments •{" "}
                                    {task.attachmentsCount} files
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate(
                                    `/work-space/${workspaceId}/projects/${task.projectId}`
                                  );
                                }}
                                className="text-brand-cyan hover:underline font-medium cursor-pointer text-left"
                              >
                                <span className="font-mono text-xs">
                                  {task.projectCode}
                                </span>{" "}
                                • {task.projectName}
                              </button>
                            </td>
                            <td className="py-3.5 px-4">
                              <ActorIdentity
                                actor={task.assignedTo}
                                emptyLabel="Unassigned"
                              />
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`px-2.5 py-0.5 rounded text-xs font-mono font-semibold ${priStyle.badgeClass}`}
                              >
                                {priStyle.label}
                              </span>
                            </td>
                            <td
                              className="py-3.5 px-4"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <select
                                aria-label={`Status for ${task.title}`}
                                value={task.status}
                                disabled={isBusy}
                                onChange={(e) =>
                                  handleStatusChange(task, e.target.value)
                                }
                                className="h-8 px-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant/50 text-xs font-mono text-text-main focus:outline-none focus:border-brand-orange cursor-pointer disabled:opacity-60"
                              >
                                {TASK_STATUS_COLUMNS.map((st) => (
                                  <option key={st.id} value={st.id}>
                                    {st.label}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-xs">
                              <span
                                className={
                                  task.isOverdue
                                    ? "text-error font-semibold"
                                    : "text-text-muted"
                                }
                              >
                                {dueLabel || "No due date"}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div
                                className="inline-flex items-center gap-2"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleOpenTaskModal(task)}
                                  className="px-2.5 py-1 rounded bg-card hover:bg-card-hover text-text-main text-xs font-mono transition-colors cursor-pointer"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setTaskToDelete(task)}
                                  aria-label={`Delete ${task.title}`}
                                  title="Delete task"
                                  className="p-1.5 rounded text-text-muted hover:text-error hover:bg-error/10 transition-colors cursor-pointer"
                                >
                                  <FaTrashAlt className="text-xs" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </main>

        {/* ==========================================
            4. CREATE & ASSIGN TASK MODAL
           ========================================== */}
        {isCreateModalOpen && (
          <div
            onClick={(e) => {
              if (
                e.target === e.currentTarget &&
                !createTaskMutation.isPending
              ) {
                setIsCreateModalOpen(false);
              }
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-md"
          >
            <div className="relative w-full max-w-xl bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl overflow-hidden">
              <div className="px-6 pt-6 pb-4 flex items-center justify-between border-b border-outline-variant/30">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-brand-orange/15 border border-brand-orange/30 text-brand-orange flex items-center justify-center">
                    <FaPlus className="text-base" />
                  </div>
                  <div>
                    <h3 className="text-headline-sm text-text-main font-bold">
                      Create &amp; Assign Task
                    </h3>
                    <p className="text-body-sm text-text-muted">
                      Dispatch a deliverable to a workspace project squad.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={createTaskMutation.isPending}
                  onClick={() => setIsCreateModalOpen(false)}
                  className="text-text-muted hover:text-text-main p-1.5 rounded-lg cursor-pointer"
                >
                  <FaTimes />
                </button>
              </div>

              <form
                onSubmit={handleCreateTask}
                className="p-6 flex flex-col gap-4"
              >
                <div className="flex flex-col gap-1.5">
                  <label className="text-label-md text-text-main">
                    Task Title <span className="text-brand-orange">*</span>
                  </label>
                  <input
                    type="text"
                    name="title"
                    required
                    maxLength={200}
                    disabled={createTaskMutation.isPending}
                    value={values.title}
                    onChange={handleChange}
                    placeholder="e.g. Implement webhook signature validation"
                    className="input-kinetic bg-surface-container-lowest"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-label-md text-text-main">
                    Description
                  </label>
                  <textarea
                    rows={2}
                    name="description"
                    disabled={createTaskMutation.isPending}
                    value={values.description}
                    onChange={handleChange}
                    placeholder="Acceptance criteria, technical scope, or links..."
                    className="w-full p-3 rounded-lg bg-surface-container-lowest border border-outline-variant/40 text-text-main text-body-md focus:outline-none focus:border-brand-orange resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-label-md text-text-main">
                      Target Project
                    </label>
                    <select
                      name="projectId"
                      disabled={createTaskMutation.isPending}
                      value={values.projectId}
                      onChange={handleCreateProjectChange}
                      className="input-kinetic bg-surface-container-lowest"
                    >
                      {workspaceProjects.map((proj) => (
                        <option key={proj.id} value={proj.id}>
                          {proj.code} • {proj.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-label-md text-text-main">
                      Assign Contributor
                    </label>
                    <select
                      name="assigneeId"
                      disabled={createTaskMutation.isPending}
                      value={values.assigneeId}
                      onChange={handleChange}
                      className="input-kinetic bg-surface-container-lowest"
                    >
                      <option value="">Unassigned</option>
                      {createModalMembers.map((member) => (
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

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-label-md text-text-main">
                      Priority
                    </label>
                    <select
                      name="priority"
                      disabled={createTaskMutation.isPending}
                      value={values.priority}
                      onChange={handleChange}
                      className="input-kinetic bg-surface-container-lowest"
                    >
                      {TASK_PRIORITY_OPTIONS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-label-md text-text-main">
                      Initial Status
                    </label>
                    <select
                      name="status"
                      disabled={createTaskMutation.isPending}
                      value={values.status}
                      onChange={handleChange}
                      className="input-kinetic bg-surface-container-lowest"
                    >
                      {TASK_STATUS_COLUMNS.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-label-md text-text-main">
                      Due Date &amp; Time
                    </label>
                    <input
                      type="datetime-local"
                      name="dueDate"
                      disabled={createTaskMutation.isPending}
                      value={values.dueDate}
                      onChange={handleChange}
                      className="input-kinetic bg-surface-container-lowest"
                    />
                  </div>
                </div>

                <div className="pt-4 mt-2 border-t border-outline-variant/30 flex items-center justify-end gap-2.5">
                  <SecondaryBtn
                    type="button"
                    disabled={createTaskMutation.isPending}
                    onClick={() => setIsCreateModalOpen(false)}
                    text="Cancel"
                    className="px-4 py-2.5 rounded-lg"
                  />
                  <PrimaryBtn
                    type="submit"
                    disabled={createTaskMutation.isPending}
                    text={
                      createTaskMutation.isPending
                        ? "Creating..."
                        : "Create Task"
                    }
                    icon={
                      createTaskMutation.isPending ? (
                        <FaSpinner className="text-xs animate-spin" />
                      ) : (
                        <FaCheck className="text-xs" />
                      )
                    }
                    position="left"
                    className="px-5 py-2.5 rounded-lg disabled:opacity-60"
                  />
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ==========================================
            5. TASK INSPECTOR, EDIT & COLLABORATION MODAL
           ========================================== */}
        {selectedTask && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedTaskId(null);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-md"
          >
            <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl">
              <div className="px-6 pt-5 pb-4 flex items-start justify-between gap-3 border-b border-outline-variant/30 sticky top-0 bg-panel dark:bg-surface-container z-10">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded bg-brand-orange/15 text-brand-orange font-mono text-xs font-bold">
                    #{selectedTask.shortCode}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold ${
                      getTaskStatusStyle(selectedTask.status).badgeClass
                    }`}
                  >
                    {selectedTask.statusDisplay}
                  </span>
                  <span className="px-2.5 py-0.5 rounded bg-surface-container-lowest border border-outline-variant/40 text-xs font-mono text-brand-cyan">
                    {selectedTask.projectCode} • {selectedTask.projectName}
                  </span>
                </div>

                <button
                  type="button"
                  aria-label="Close task inspector"
                  onClick={() => setSelectedTaskId(null)}
                  className="text-text-muted hover:text-text-main p-1.5 rounded-lg cursor-pointer"
                >
                  <FaTimes />
                </button>
              </div>

              <div className="p-6 flex flex-col gap-6">
                {/* Audit Meta Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-surface-container-lowest p-4 rounded-xl border border-outline-variant/30">
                  <div>
                    <span className="text-[10px] font-mono uppercase text-text-muted block mb-1.5">
                      Created / Assigned By
                    </span>
                    <ActorIdentity
                      actor={selectedTask.assignedBy}
                      emptyLabel="System"
                    />
                  </div>
                  <div className="text-xs font-mono text-text-muted flex flex-col justify-center gap-1">
                    <span>
                      Created:{" "}
                      <strong className="text-text-main">
                        {formatDateTime(selectedTask.createdAt) || "—"}
                      </strong>
                    </span>
                    <span>
                      Updated:{" "}
                      <strong className="text-text-main">
                        {formatDateTime(selectedTask.updatedAt) || "—"}
                      </strong>
                    </span>
                    {selectedTask.completedAt && (
                      <span className="text-brand-emerald font-semibold">
                        Completed: {formatDateTime(selectedTask.completedAt)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Manager Edit Form */}
                <form
                  onSubmit={handleSaveTaskEdits}
                  className="flex flex-col gap-4 pb-5 border-b border-outline-variant/30"
                >
                  <div className="flex flex-col gap-1.5">
                    <label className="text-label-md text-text-main">
                      Title <span className="text-brand-orange">*</span>
                    </label>
                    <input
                      type="text"
                      name="editTitle"
                      required
                      maxLength={200}
                      value={values.editTitle}
                      onChange={handleChange}
                      className="input-kinetic bg-surface-container-lowest"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-label-md text-text-main">
                      Description
                    </label>
                    <textarea
                      rows={2}
                      name="editDescription"
                      value={values.editDescription}
                      onChange={handleChange}
                      className="w-full p-3 rounded-lg bg-surface-container-lowest border border-outline-variant/40 text-text-main text-body-md focus:outline-none focus:border-brand-orange resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-label-md text-text-main">
                        Assignee
                      </label>
                      <select
                        name="editAssigneeId"
                        value={values.editAssigneeId}
                        onChange={handleChange}
                        className="input-kinetic bg-surface-container-lowest"
                      >
                        <option value="">Unassigned</option>
                        {editModalMembers.map((m) => (
                          <option key={m.membershipId} value={m.membershipId}>
                            {m.fullName} ({m.jobTitle || m.workspaceRole})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-label-md text-text-main">
                        Due Date &amp; Time
                      </label>
                      <input
                        type="datetime-local"
                        name="editDueDate"
                        value={values.editDueDate}
                        onChange={handleChange}
                        className="input-kinetic bg-surface-container-lowest"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-label-md text-text-main">
                        Status
                      </label>
                      <select
                        name="editStatus"
                        value={values.editStatus}
                        onChange={handleChange}
                        className="input-kinetic bg-surface-container-lowest"
                      >
                        {TASK_STATUS_COLUMNS.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-label-md text-text-main">
                        Priority
                      </label>
                      <select
                        name="editPriority"
                        value={values.editPriority}
                        onChange={handleChange}
                        className="input-kinetic bg-surface-container-lowest"
                      >
                        {TASK_PRIORITY_OPTIONS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <div className="flex items-center gap-2">
                      <SecondaryBtn
                        type="button"
                        onClick={() => {
                          setSelectedTaskId(null);
                          navigate(
                            `/work-space/${workspaceId}/projects/${selectedTask.projectId}`
                          );
                        }}
                        text="Open Project"
                        icon={
                          <FaFolderOpen className="text-xs text-brand-orange" />
                        }
                        position="left"
                        className="px-3.5 py-2 rounded-lg text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setTaskToDelete(selectedTask)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-error bg-error/10 hover:bg-error/20 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <FaTrashAlt className="text-[11px]" />
                        <span>Delete Task</span>
                      </button>
                    </div>

                    <PrimaryBtn
                      type="submit"
                      disabled={pendingTaskIds.has(selectedTask.id)}
                      text={
                        pendingTaskIds.has(selectedTask.id)
                          ? "Saving..."
                          : "Save Changes"
                      }
                      icon={<FaCheck className="text-xs" />}
                      position="left"
                      className="px-4 py-2 rounded-lg text-xs disabled:opacity-60"
                    />
                  </div>
                </form>

                {/* Live Comments & Attachments */}
                <TaskDiscussionAndFiles
                  workspaceId={workspaceId}
                  projectId={selectedTask.projectId}
                  taskId={selectedTask.id}
                  isManager={true}
                  currentUserId={userData?.id}
                />
              </div>
            </div>
          </div>
        )}

        {/* ==========================================
            6. CONFIRM DELETE TASK MODAL
           ========================================== */}
        {taskToDelete && (
          <div
            onClick={(e) => {
              if (
                e.target === e.currentTarget &&
                !deleteTaskMutation.isPending
              ) {
                setTaskToDelete(null);
              }
            }}
            className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-background/80 backdrop-blur-md"
          >
            <div className="w-full max-w-md bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl p-6 flex flex-col gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-error/15 border border-error/30 text-error flex items-center justify-center shrink-0">
                  <FaExclamationTriangle className="text-base" />
                </div>
                <div>
                  <h3 className="text-headline-sm font-bold text-text-main">
                    Delete Task #{taskToDelete.shortCode}
                  </h3>
                  <p className="text-body-sm text-text-muted mt-1">
                    Permanently delete{" "}
                    <strong className="text-text-main">
                      {taskToDelete.title}
                    </strong>{" "}
                    and its comments and attachments?
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-outline-variant/30">
                <GhostBtn
                  type="button"
                  disabled={deleteTaskMutation.isPending}
                  onClick={() => setTaskToDelete(null)}
                  text="Cancel"
                  className="px-4 py-2 rounded-lg"
                />
                <button
                  type="button"
                  disabled={deleteTaskMutation.isPending}
                  onClick={() =>
                    deleteTaskMutation.mutate({
                      projectId: taskToDelete.projectId,
                      taskId: taskToDelete.id,
                    })
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-error hover:brightness-110 text-white text-label-md font-semibold transition-all cursor-pointer disabled:opacity-60"
                >
                  {deleteTaskMutation.isPending && (
                    <FaSpinner className="text-xs animate-spin" />
                  )}
                  <span>
                    {deleteTaskMutation.isPending
                      ? "Deleting..."
                      : "Delete Task"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default ManageTasks;
