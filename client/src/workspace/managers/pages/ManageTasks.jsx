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
  FaBolt,
  FaCheckCircle,
  FaClock,
  FaColumns,
  FaEye,
  FaListUl,
  FaPlus,
  FaTasks,
} from "react-icons/fa";
import AxiosInstance from "../../../configs/AxiosInstance";
import {
  applyOptimisticTaskStatusInCaches,
  restoreQuerySnapshot,
  syncServerTaskInCaches,
} from "../../../configs/realtimeCache";
import {
  adaptTaskRecord,
  getTaskInvalidationKeys,
} from "../../../configs/taskHelpers";
import { PrimaryBtn, SecondaryBtn } from "../../../configs/UseBtn";
import { extractApiError } from "../../../configs/workspaceHelpers";
import { useGlobalUserContext } from "../../../context/GlobalUserContext";
import { useFetchApi, useMutateApi } from "../../../coustom-hooks/UseCallApi";
import WorkspaceSkeleton from "../../shared/components/WorkspaceLoaders";
import {
  CreateTaskModal,
  DeleteTaskConfirmModal,
  EditTaskInspectorModal,
} from "../components/manage-tasks/CreateEditTaskModal";
import TaskFilterBar from "../components/manage-tasks/TaskFilterBar";
import TaskTableOrBoard from "../components/manage-tasks/TaskTableOrBoard";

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

  const [viewMode, setViewMode] = useState("kanban");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [projectFilter, setProjectFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get("search-task") || "");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [taskToDelete, setTaskToDelete] = useState(null);
  const [pendingTaskIds, setPendingTaskIds] = useState(() => new Set());

  const handleSearchQuery = useCallback((searchQuery) => {
    setSearchQuery(searchQuery?.trim())
    setSearchParams((prev) => {
      if (searchQuery) {
        prev.set("search-task", searchQuery)
      } else {
        prev.delete("search-task")
      }
      return prev
    })
  }, [setSearchParams])

  // Inherit staleTime: Infinity from QueryClient defaults
  const {
    data: tasksResponse,
    isLoading: isTasksLoading,
    isError: isTasksError,
    error: tasksError,
    refetch: refetchTasks,
  } = useFetchApi(["workspace-tasks", workspaceId], `/workspaces/${workspaceId}/tasks/`, {
    enabled: Boolean(workspaceId),
  });

  const { data: projectsResponse, isLoading: isProjectsLoading } = useFetchApi(
    ["workspace-projects", workspaceId],
    `/workspaces/${workspaceId}/projects/`,
    {
      enabled: Boolean(workspaceId),
    }
  );

  const workspaceProjects = useMemo(() => {
    const apiProjects = Array.isArray(projectsResponse?.data)
      ? projectsResponse.data
      : [];
    return apiProjects.map((p) => ({
      id: String(p.id),
      code:
        p.code ||
        `PRJ-${String(p.id).split("-")[0].slice(0, 4).toUpperCase()}`,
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
  }, [projectsResponse]);

  const tasks = useMemo(() => {
    const rawTasks = Array.isArray(tasksResponse?.data)
      ? tasksResponse.data
      : [];
    return rawTasks.map(adaptTaskRecord);
  }, [tasksResponse]);

  useEffect(() => {
    const taskParam = searchParams.get("task");
    if (!taskParam || !Array.isArray(tasksResponse?.data)) return undefined;

    const matchedRaw = tasksResponse.data.find(
      (t) => String(t.id) === String(taskParam)
    );
    if (!matchedRaw) return undefined;

    const timer = setTimeout(() => {
      setSelectedTaskId(String(matchedRaw.id));
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("task");
      setSearchParams(nextParams, { replace: true });
    }, 0);

    return () => clearTimeout(timer);
  }, [searchParams, setSearchParams, tasksResponse?.data]);

  const selectedTask = useMemo(
    () => tasks.find((t) => t.id === String(selectedTaskId)) || null,
    [tasks, selectedTaskId]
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
      refetchType: "all",
      onSuccess: () => {
        toast.success("Task created and assigned.");
        setIsCreateModalOpen(false);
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
      invalidateKeys: (_data, variables) => {
        const nextProjectId = variables.payload?.project;
        const targetProjectId =
          nextProjectId && String(nextProjectId) !== String(variables.projectId)
            ? null
            : variables.projectId;
        return getTaskInvalidationKeys(workspaceId, targetProjectId, {
          taskId: variables.taskId,
          includeNotifications: true,
        });
      },
      refetchType: "all",
      onMutate: async (variables) => {
        if (!variables?.payload?.status) return null;
        return applyOptimisticTaskStatusInCaches(queryClient, {
          workspaceId,
          projectId: variables.projectId,
          taskId: variables.taskId,
          nextStatus: variables.payload.status,
          isManager: true,
        });
      },
      onSuccess: (response, variables) => {
        if (response?.data) {
          syncServerTaskInCaches(queryClient, {
            workspaceId,
            projectId: variables.projectId,
            task: response.data,
          });
        }
        if (variables.showSuccessToast) {
          toast.success(
            variables.successMessage ||
            `Task ${response?.data?.short_code || ""} updated.`
          );
        }
      },
      onError: (err, _variables, context) => {
        restoreQuerySnapshot(queryClient, context?.snapshot);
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
      invalidateKeys: (_data, variables) =>
        getTaskInvalidationKeys(workspaceId, variables.projectId, {
          includeNotifications: true,
        }),
      refetchType: "all",
      onSuccess: (_response, variables) => {
        toast.success("Task deleted.");
        if (selectedTaskId === String(variables.taskId)) {
          setSelectedTaskId(null);
        }
        setTaskToDelete(null);
        const wId = String(workspaceId);
        const pId = String(variables.projectId);
        const tId = String(variables.taskId);
        queryClient.removeQueries({
          queryKey: ["task-comments", wId, pId, tId],
        });
        queryClient.removeQueries({
          queryKey: ["task-attachments", wId, pId, tId],
        });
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

  const handleOpenCreateModal = useCallback(() => {
    if (workspaceProjects.length === 0) {
      toast.info("Create a project first before assigning tasks.");
      return;
    }
    setIsCreateModalOpen(true);
  }, [workspaceProjects.length]);

  const handleOpenTaskModal = useCallback((task) => {
    setSelectedTaskId(task.id);
  }, []);

  const handleStatusChange = useCallback(
    (task, nextStatus) => {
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
        successMessage:
          task.status === "in_review" && nextStatus === "completed"
            ? `Approved #${task.shortCode} as Completed.`
            : `Updated #${task.shortCode} status.`,
      });
    },
    [pendingTaskIds, updateTaskMutation]
  );

  const handleSaveTaskEdits = useCallback(
    ({ projectId, taskId, payload }) => {
      setPendingTaskIds((prev) => {
        const next = new Set(prev);
        next.add(taskId);
        return next;
      });

      updateTaskMutation.mutate({
        projectId,
        taskId,
        payload,
        showSuccessToast: true,
        successMessage: "Task details saved.",
      });
    },
    [updateTaskMutation]
  );

  const handleNavigateProject = useCallback(
    (projId) => {
      setSelectedTaskId(null);
      navigate(`/work-space/${workspaceId}/projects/${projId}`);
    },
    [navigate, workspaceId]
  );

  const handleGoToProjects = useCallback(() => {
    navigate(`/work-space/${workspaceId}/projects`);
  }, [navigate, workspaceId]);

  const handleResetFilters = useCallback(() => {
    setStatusFilter("all");
    setPriorityFilter("all");
    setProjectFilter("all");
    handleSearchQuery("");
  }, []);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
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
  }, [tasks, statusFilter, priorityFilter, projectFilter, searchQuery]);

  const telemetry = useMemo(() => {
    const totalCount = tasks.length;
    const todoCount = tasks.filter((t) => t.status === "todo").length;
    const inProgressCount = tasks.filter((t) => t.status === "in_progress").length;
    const inReviewCount = tasks.filter((t) => t.status === "in_review").length;
    const blockedCount = tasks.filter((t) => t.status === "blocked").length;
    const completedCount = tasks.filter((t) => t.status === "completed").length;
    const overdueCount = tasks.filter((t) => t.isOverdue).length;
    const completionRate =
      totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

    return {
      totalCount,
      todoCount,
      inProgressCount,
      inReviewCount,
      blockedCount,
      completedCount,
      overdueCount,
      completionRate,
    };
  }, [tasks]);

  if ((isTasksLoading && !tasksResponse) || (isProjectsLoading && !projectsResponse)) {
    return (
      <WorkspaceSkeleton variant="tasks" message="Loading workspace tasks..." />
    );
  }

  if (isTasksError && !tasksResponse?.data) {
    return (
      <div className="min-h-[calc(100dvh-7.5rem)] flex flex-col items-center justify-center gap-4 px-6 text-center">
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

  return (
    <>
      <Helmet>
        <title>WorkPilot | Manage Tasks • {workspaceName}</title>
      </Helmet>

      <div className="min-h-[calc(100dvh-7.5rem)] w-full flex-1 flex flex-col min-w-0 surface-level-0 text-text-main selection:bg-brand-orange selection:text-white">
        <main className="max-w-[1440px] w-full min-w-0 mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 flex flex-col gap-5 sm:gap-6">
          {/* 1. HEADER & SPRINT TELEMETRY BAR */}
          <section className="bg-panel dark:bg-surface-container rounded-2xl p-4 sm:p-6 border border-outline-variant/40 shadow-level-2 flex flex-col gap-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex flex-col gap-1.5 min-w-0 flex-1">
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

              <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full lg:w-auto shrink-0">
                <div className="inline-flex items-center bg-surface-container-lowest p-1 rounded-xl border border-outline-variant/40">
                  <button
                    type="button"
                    onClick={() => setViewMode("kanban")}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-label-md transition-all cursor-pointer ${viewMode === "kanban"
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
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-label-md transition-all cursor-pointer ${viewMode === "table"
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
                  className="w-full sm:w-auto min-h-[42px] px-5 py-2.5 rounded-xl text-label-lg justify-center"
                />
              </div>
            </div>

            {/* KPI Telemetry Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5 pt-2 border-t border-outline-variant/30">
              <div className="bg-surface-container-low rounded-xl p-4 border border-outline-variant/30 flex items-center justify-between">
                <div>
                  <span className="text-label-caps text-text-muted">TOTAL TASKS</span>
                  <div className="text-2xl font-extrabold font-display text-text-main mt-1">
                    {telemetry.totalCount}
                  </div>
                  <span className="text-[11px] font-mono text-text-muted">
                    {telemetry.todoCount} to do • {telemetry.overdueCount} overdue
                  </span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-primary/15 border border-primary/30 text-primary flex items-center justify-center">
                  <FaTasks className="text-base" />
                </div>
              </div>

              <div className="bg-surface-container-low rounded-xl p-4 border border-outline-variant/30 flex items-center justify-between">
                <div>
                  <span className="text-label-caps text-text-muted">IN PROGRESS</span>
                  <div className="text-2xl font-extrabold font-display text-brand-orange mt-1">
                    {telemetry.inProgressCount}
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
                    {telemetry.inReviewCount}{" "}
                    <span className="text-sm font-mono text-error font-semibold">
                      / {telemetry.blockedCount} blk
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
                    VELOCITY ({telemetry.completionRate}%)
                  </span>
                  <div className="text-2xl font-extrabold font-display text-brand-emerald mt-1">
                    {telemetry.completedCount} Done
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

          <TaskFilterBar
            workspaceProjects={workspaceProjects}
            projectFilter={projectFilter}
            statusFilter={statusFilter}
            priorityFilter={priorityFilter}
            searchQuery={searchQuery}
            onProjectFilterChange={setProjectFilter}
            onStatusFilterChange={setStatusFilter}
            onPriorityFilterChange={setPriorityFilter}
            onSearchChange={handleSearchQuery}
            onReset={handleResetFilters}
          />

          <TaskTableOrBoard
            workspaceProjectsCount={workspaceProjects.length}
            viewMode={viewMode}
            filteredTasks={filteredTasks}
            pendingTaskIds={pendingTaskIds}
            onOpenTaskModal={handleOpenTaskModal}
            onStatusChange={handleStatusChange}
            onNavigateProject={handleNavigateProject}
            onRequestDelete={setTaskToDelete}
            onGoToProjects={handleGoToProjects}
          />
        </main>

        {isCreateModalOpen && (
          <CreateTaskModal
            key={`create-task-${workspaceProjects.length}`}
            workspaceProjects={workspaceProjects}
            isPending={createTaskMutation.isPending}
            onClose={() => setIsCreateModalOpen(false)}
            onCreate={createTaskMutation.mutate}
          />
        )}

        {selectedTask && (
          <EditTaskInspectorModal
            key={`${selectedTask.id}-${selectedTask.updatedAt || ""}`}
            task={selectedTask}
            workspaceId={workspaceId}
            workspaceProjects={workspaceProjects}
            currentUserId={userData?.id}
            isSaving={pendingTaskIds.has(selectedTask.id)}
            onClose={() => setSelectedTaskId(null)}
            onSave={handleSaveTaskEdits}
            onNavigateProject={handleNavigateProject}
            onRequestDelete={setTaskToDelete}
          />
        )}

        <DeleteTaskConfirmModal
          task={taskToDelete}
          isPending={deleteTaskMutation.isPending}
          onClose={() => setTaskToDelete(null)}
          onConfirm={deleteTaskMutation.mutate}
        />
      </div>
    </>
  );
};

export default ManageTasks;