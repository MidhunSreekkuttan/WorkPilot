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
import AxiosInstance from "../../../configs/AxiosInstance";
import { invalidateAllTaskQueries } from "../../../configs/taskHelpers";
import { PrimaryBtn, SecondaryBtn } from "../../../configs/UseBtn";
import { extractApiError } from "../../../configs/workspaceHelpers";
import { useGlobalUserContext } from "../../../context/GlobalUserContext";
import { useSocket } from "../../../context/SocketContext";
import { useFetchApi, useMutateApi } from "../../../coustom-hooks/UseCallApi";
import WorkspaceSkeleton from "../components/WorkspaceLoaders";
import ProjectHeader from "../components/project-details/ProjectHeader";
import ProjectMembersPanel from "../components/project-details/ProjectMembersPanel";
import {
  AddContributorModal,
  AssignProjectTaskModal,
  InspectTaskModal,
  RemoveContributorConfirmModal,
} from "../components/project-details/ProjectModals";
import ProjectTasksView from "../components/project-details/ProjectTasksView";
import {
  adaptProjectAuditTask,
  formatDateOnly,
  formatDateTime,
  formatRelativeTime,
  getActivityDotColor,
  getProjectStatusStyle,
} from "../components/project-details/projectDetailsHelpers";

const ProjectDetails = () => {
  const { workspaceId, projectId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { userData } = useGlobalUserContext();
  const { isUserOnline } = useSocket();
  const outletContext = useOutletContext() || {};
  const rawRole = outletContext.role || "member";
  const normalizedRole = Array.isArray(rawRole) ? rawRole[0] : rawRole;
  const isManager = normalizedRole === "manager";
  const tasksRoute = `/work-space/${workspaceId}/${
    isManager ? "tasks" : "my-tasks"
  }`;
  const tasksCtaLabel = isManager ? "Open in Tasks" : "My Tasks";

  const [boardMode, setBoardMode] = useState("list");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [onlyMine, setOnlyMine] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [inspectedTask, setInspectedTask] = useState(null);
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [isMemberModalOpen, setIsMemberModalOpen] = useState(false);
  const [contributorToRemove, setContributorToRemove] = useState(null);

  // Inherit staleTime: Infinity from QueryClient defaults
  const {
    data: projectResponse,
    isLoading: isProjectLoading,
    isError: isProjectError,
    error: projectError,
    refetch: refetchProject,
  } = useFetchApi(
    ["project-details", workspaceId, projectId],
    `/workspaces/${workspaceId}/projects/${projectId}/`,
    {
      enabled: Boolean(workspaceId && projectId),
    }
  );

  const {
    data: tasksResponse,
    isLoading: isTasksLoading,
    isError: isTasksError,
    error: tasksError,
    refetch: refetchTasks,
  } = useFetchApi(
    ["project-tasks", workspaceId, projectId],
    `/workspaces/${workspaceId}/projects/${projectId}/tasks/`,
    {
      enabled: Boolean(workspaceId && projectId),
      retry: false,
    }
  );

  const { data: workspaceMembersResponse } = useFetchApi(
    ["workspace-members", workspaceId],
    `/workspaces/${workspaceId}/members/`,
    {
      enabled: Boolean(workspaceId) && isManager,
    }
  );

  const tasksForbidden = tasksError?.response?.status === 403;

  const { data: taskCommentsResponse, isLoading: isCommentsLoading } =
    useFetchApi(
      ["task-comments", workspaceId, projectId, inspectedTask?.id],
      `/workspaces/${workspaceId}/projects/${projectId}/tasks/${inspectedTask?.id}/comments/`,
      {
        enabled: Boolean(
          workspaceId && projectId && inspectedTask?.id && !tasksForbidden
        ),
      }
    );

  const { data: taskAttachmentsResponse, isLoading: isAttachmentsLoading } =
    useFetchApi(
      ["task-attachments", workspaceId, projectId, inspectedTask?.id],
      `/workspaces/${workspaceId}/projects/${projectId}/tasks/${inspectedTask?.id}/attachments/`,
      {
        enabled: Boolean(
          workspaceId && projectId && inspectedTask?.id && !tasksForbidden
        ),
      }
    );

  const invalidateProjectQueries = useCallback(() => {
    invalidateAllTaskQueries(queryClient, workspaceId, projectId);
    queryClient.invalidateQueries({
      queryKey: ["workspace-members", workspaceId],
    });
  }, [queryClient, workspaceId, projectId]);

  const assignTaskMutation = useMutateApi(
    (payload) =>
      AxiosInstance.post(
        `/workspaces/${workspaceId}/projects/${projectId}/tasks/`,
        payload
      ),
    {
      onSuccess: () => {
        toast.success("Task assigned to project.");
        setIsAssignModalOpen(false);
        invalidateProjectQueries();
      },
      onError: (err) => {
        toast.error(extractApiError(err, "Unable to create task."));
      },
    }
  );

  const addMemberMutation = useMutateApi(
    (membershipId) =>
      AxiosInstance.post(
        `/workspaces/${workspaceId}/projects/${projectId}/members/`,
        { membership_id: membershipId }
      ),
    {
      onSuccess: () => {
        toast.success("Contributor added to project.");
        setIsMemberModalOpen(false);
        invalidateProjectQueries();
      },
      onError: (err) => {
        toast.error(extractApiError(err, "Unable to add contributor."));
      },
    }
  );

  const removeMemberMutation = useMutateApi(
    (membershipId) =>
      AxiosInstance.delete(
        `/workspaces/${workspaceId}/projects/${projectId}/members/${membershipId}/`
      ),
    {
      onSuccess: () => {
        toast.success("Contributor removed from project.");
        setContributorToRemove(null);
        invalidateProjectQueries();
      },
      onError: (err) => {
        toast.error(extractApiError(err, "Unable to remove contributor."));
      },
    }
  );

  useEffect(() => {
    const anyModalOpen = Boolean(
      isAssignModalOpen ||
        isMemberModalOpen ||
        contributorToRemove ||
        inspectedTask
    );
    document.body.style.overflow = anyModalOpen ? "hidden" : "";

    const handleEsc = (e) => {
      if (e.key === "Escape") {
        setInspectedTask(null);
        if (!assignTaskMutation.isPending) setIsAssignModalOpen(false);
        if (!addMemberMutation.isPending) setIsMemberModalOpen(false);
        if (!removeMemberMutation.isPending) setContributorToRemove(null);
      }
    };

    window.addEventListener("keydown", handleEsc);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleEsc);
    };
  }, [
    isAssignModalOpen,
    isMemberModalOpen,
    contributorToRemove,
    inspectedTask,
    assignTaskMutation.isPending,
    addMemberMutation.isPending,
    removeMemberMutation.isPending,
  ]);

  useEffect(() => {
    const taskParam = searchParams.get("task");
    if (!taskParam || !Array.isArray(tasksResponse?.data)) return undefined;

    const matchedRaw = tasksResponse.data.find(
      (t) => String(t.id) === String(taskParam)
    );
    if (!matchedRaw) return undefined;

    const timer = setTimeout(() => {
      setInspectedTask(adaptProjectAuditTask(matchedRaw));
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("task");
      setSearchParams(nextParams, { replace: true });
    }, 0);

    return () => clearTimeout(timer);
  }, [searchParams, setSearchParams, tasksResponse?.data]);

  const rawProject = useMemo(
    () => projectResponse?.data || null,
    [projectResponse]
  );

  const projectMembers = useMemo(() => {
    if (!rawProject || !Array.isArray(rawProject.members)) return [];
    return rawProject.members.map((m) => ({
      id: String(m.id || m.membership_id),
      membershipId: String(m.membership_id || m.id),
      userId: String(m.user_id),
      fullName: m.full_name || "Member",
      email: m.email || "",
      avatarUrl: m.avatar_url || "",
      jobTitle: m.job_title || "",
      workspaceRole: m.workspace_role || "member",
      online: isUserOnline(m.user_id),
      activeTasksCount: Number(m.active_tasks_count) || 0,
      completedTasksCount: Number(m.completed_tasks_count) || 0,
      joinedAt: m.joined_at,
      isSelf: Boolean(
        userData?.id && String(userData.id) === String(m.user_id)
      ),
    }));
  }, [rawProject, isUserOnline, userData]);

  const availableCandidates = useMemo(() => {
    const projectMembershipIds = new Set(
      projectMembers.map((m) => m.membershipId)
    );
    const apiWorkspaceMembers = Array.isArray(workspaceMembersResponse?.data)
      ? workspaceMembersResponse.data
      : [];
    return apiWorkspaceMembers
      .filter((m) => !projectMembershipIds.has(String(m.id)))
      .map((m) => ({
        membershipId: String(m.id),
        fullName:
          m.full_name ||
          [m.first_name, m.last_name].filter(Boolean).join(" ").trim() ||
          (m.email ? m.email.split("@")[0] : "Member"),
        email: m.email || "",
        jobTitle: m.job_title || "",
        role: m.role || "member",
      }));
  }, [projectMembers, workspaceMembersResponse]);

  const tasks = useMemo(() => {
    const rawTasks = Array.isArray(tasksResponse?.data)
      ? tasksResponse.data
      : [];
    return rawTasks.map(adaptProjectAuditTask);
  }, [tasksResponse]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (onlyMine && !t.isMine) return false;
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (priorityFilter !== "all" && t.priority !== priorityFilter)
        return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.shortCode.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        (t.assignedTo?.full_name || "").toLowerCase().includes(q) ||
        (t.assignedBy?.full_name || "").toLowerCase().includes(q)
      );
    });
  }, [tasks, onlyMine, statusFilter, priorityFilter, searchQuery]);

  const recentActivities = useMemo(() => {
    if (!rawProject || !Array.isArray(rawProject.recent_activities)) return [];
    return rawProject.recent_activities.slice(0, 5).map((ev) => ({
      id: ev.id,
      actorName: ev.actor_name || "System",
      actorAvatarUrl: ev.actor_avatar_url || "",
      summary: ev.summary || "",
      action: ev.action || "",
      time: formatRelativeTime(ev.created_at),
      exactTime: formatDateTime(ev.created_at),
      dotColor: getActivityDotColor(ev.action),
    }));
  }, [rawProject]);

  const breakdownMetrics = useMemo(() => {
    if (!rawProject) return [];
    const breakdown = rawProject.task_breakdown || {
      total: Number(rawProject.tasks_total) || tasks.length,
      todo: tasks.filter((t) => t.status === "todo").length,
      in_progress: tasks.filter((t) => t.status === "in_progress").length,
      in_review: tasks.filter((t) => t.status === "in_review").length,
      blocked: tasks.filter((t) => t.status === "blocked").length,
      completed: Number(rawProject.tasks_done) || 0,
      high_urgent: tasks.filter(
        (t) => t.priority === "high" || t.priority === "urgent"
      ).length,
      overdue: tasks.filter((t) => t.isOverdue).length,
    };
    return [
      { label: "Total", value: breakdown.total, colorClass: "text-text-main" },
      { label: "To Do", value: breakdown.todo, colorClass: "text-text-muted" },
      {
        label: "In Progress",
        value: breakdown.in_progress,
        colorClass: "text-brand-orange",
      },
      {
        label: "In Review",
        value: breakdown.in_review,
        colorClass: "text-brand-cyan",
      },
      { label: "Blocked", value: breakdown.blocked, colorClass: "text-error" },
      {
        label: "Completed",
        value: breakdown.completed,
        colorClass: "text-brand-emerald",
      },
      {
        label: "High / Urgent",
        value: breakdown.high_urgent,
        colorClass: "text-amber-500",
      },
      {
        label: "Overdue",
        value: breakdown.overdue,
        colorClass: breakdown.overdue > 0 ? "text-error" : "text-text-muted",
      },
    ];
  }, [rawProject, tasks]);

  const handleBackToProjects = useCallback(
    () => navigate(`/work-space/${workspaceId}/projects`),
    [navigate, workspaceId]
  );
  const handleNavigateTasks = useCallback(
    () => navigate(tasksRoute),
    [navigate, tasksRoute]
  );
  const handleNavigateFiles = useCallback(
    () => navigate(`/work-space/${workspaceId}/files`),
    [navigate, workspaceId]
  );
  const handleOpenAssignModal = useCallback(
    () => setIsAssignModalOpen(true),
    []
  );
  const handleOpenMemberModal = useCallback(
    () => setIsMemberModalOpen(true),
    []
  );
  const handleToggleOnlyMine = useCallback(
    () => setOnlyMine((prev) => !prev),
    []
  );
  const handleResetFilters = useCallback(() => {
    setSearchQuery("");
    setStatusFilter("all");
    setPriorityFilter("all");
    setOnlyMine(false);
  }, []);

  if (isProjectLoading && !projectResponse) {
    return (
      <WorkspaceSkeleton
        variant="project-detail"
        message="Loading project details & audit trail..."
      />
    );
  }

  if ((isProjectError && !projectResponse?.data) || !rawProject) {
    return (
      <div className="min-h-[calc(100vh-7.5rem)] flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-body-md text-text-muted max-w-md">
          {extractApiError(
            projectError,
            "We could not load this project's details. Please try again."
          )}
        </p>
        <div className="flex items-center gap-3">
          <SecondaryBtn
            type="button"
            onClick={handleBackToProjects}
            text="Back to Projects"
            className="px-4 py-2.5 rounded-xl"
          />
          <PrimaryBtn
            type="button"
            onClick={() => refetchProject()}
            text="Try Again"
            className="px-5 py-2.5 rounded-xl"
          />
        </div>
      </div>
    );
  }

  const projectVisual = getProjectStatusStyle(rawProject.status);
  const projectCode =
    rawProject.code ||
    `PRJ-${String(rawProject.id).split("-")[0].slice(0, 4).toUpperCase()}`;
  const progressPct = Math.max(
    0,
    Math.min(100, Number(rawProject.progress) || 0)
  );
  const tasksDone = Number(rawProject.tasks_done) || 0;
  const tasksTotal = Number(rawProject.tasks_total) || 0;
  const projectLead = rawProject.created_by_detail || {
    full_name: rawProject.created_by_name || "Manager",
    avatar_url: "",
    job_title: "",
    workspace_role: "manager",
  };
  const projectDueLabel = formatDateOnly(rawProject.due_date);
  const projectStartLabel = formatDateOnly(rawProject.start_date);
  const projectCreatedLabel = formatDateOnly(rawProject.created_at);
  const projectUpdatedLabel = formatDateTime(rawProject.updated_at);

  const inspectedComments = Array.isArray(taskCommentsResponse?.data)
    ? taskCommentsResponse.data
    : [];
  const inspectedAttachments = Array.isArray(taskAttachmentsResponse?.data)
    ? taskAttachmentsResponse.data
    : [];

  return (
    <>
      <Helmet>
        <title>
          WorkPilot | {rawProject.name} ({projectCode})
        </title>
      </Helmet>

      <div className="min-h-[calc(100vh-7.5rem)] surface-level-0 text-text-main selection:bg-brand-orange selection:text-white">
        <main className="max-w-[1440px] w-full mx-auto px-4 sm:px-8 py-6 flex flex-col gap-6">
          <ProjectHeader
            workspaceId={workspaceId}
            projectId={projectId}
            rawProject={rawProject}
            projectCode={projectCode}
            projectVisual={projectVisual}
            projectStartLabel={projectStartLabel}
            projectDueLabel={projectDueLabel}
            projectCreatedLabel={projectCreatedLabel}
            projectUpdatedLabel={projectUpdatedLabel}
            projectMembers={projectMembers}
            projectLead={projectLead}
            tasksDone={tasksDone}
            tasksTotal={tasksTotal}
            progressPct={progressPct}
            breakdownMetrics={breakdownMetrics}
            isManager={isManager}
            tasksCtaLabel={tasksCtaLabel}
            onBackToProjects={handleBackToProjects}
            onNavigateTasks={handleNavigateTasks}
            onOpenAssignModal={handleOpenAssignModal}
            onOpenMemberModal={handleOpenMemberModal}
          />

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <ProjectTasksView
              isManager={isManager}
              tasksCtaLabel={tasksCtaLabel}
              tasks={tasks}
              filteredTasks={filteredTasks}
              boardMode={boardMode}
              statusFilter={statusFilter}
              priorityFilter={priorityFilter}
              onlyMine={onlyMine}
              searchQuery={searchQuery}
              isTasksLoading={isTasksLoading && !tasksResponse}
              tasksForbidden={tasksForbidden}
              isTasksError={isTasksError && !tasksResponse}
              tasksError={tasksError}
              onSearchChange={setSearchQuery}
              onStatusFilterChange={setStatusFilter}
              onPriorityFilterChange={setPriorityFilter}
              onToggleOnlyMine={handleToggleOnlyMine}
              onBoardModeChange={setBoardMode}
              onNavigateTasks={handleNavigateTasks}
              onRetryTasks={refetchTasks}
              onResetFilters={handleResetFilters}
              onInspectTask={setInspectedTask}
            />

            <ProjectMembersPanel
              projectMembers={projectMembers}
              recentActivities={recentActivities}
              isManager={isManager}
              tasksCtaLabel={tasksCtaLabel}
              onOpenMemberModal={handleOpenMemberModal}
              onRequestRemoveContributor={setContributorToRemove}
              onNavigateTasks={handleNavigateTasks}
              onNavigateFiles={handleNavigateFiles}
              onNavigateAllProjects={handleBackToProjects}
            />
          </div>
        </main>

        <InspectTaskModal
          inspectedTask={inspectedTask}
          workspaceId={workspaceId}
          projectId={projectId}
          tasksCtaLabel={tasksCtaLabel}
          inspectedAttachments={inspectedAttachments}
          inspectedComments={inspectedComments}
          isAttachmentsLoading={isAttachmentsLoading && !taskAttachmentsResponse}
          isCommentsLoading={isCommentsLoading && !taskCommentsResponse}
          onClose={() => setInspectedTask(null)}
          onNavigateTasks={() => {
            setInspectedTask(null);
            handleNavigateTasks();
          }}
        />

        {isAssignModalOpen && isManager && (
          <AssignProjectTaskModal
            key={`assign-task-${projectId}`}
            projectCode={projectCode}
            projectMembers={projectMembers}
            isPending={assignTaskMutation.isPending}
            onClose={() => setIsAssignModalOpen(false)}
            onAssign={assignTaskMutation.mutate}
          />
        )}

        {isMemberModalOpen && isManager && (
          <AddContributorModal
            key={`add-member-${projectMembers.length}`}
            projectCode={projectCode}
            projectName={rawProject.name}
            availableCandidates={availableCandidates}
            isPending={addMemberMutation.isPending}
            onClose={() => setIsMemberModalOpen(false)}
            onAddMember={addMemberMutation.mutate}
          />
        )}

        {isManager && (
          <RemoveContributorConfirmModal
            contributor={contributorToRemove}
            projectName={rawProject.name}
            isPending={removeMemberMutation.isPending}
            onClose={() => setContributorToRemove(null)}
            onConfirm={removeMemberMutation.mutate}
          />
        )}
      </div>
    </>
  );
};

export default ProjectDetails;
