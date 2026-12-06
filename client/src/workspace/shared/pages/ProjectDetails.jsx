import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Helmet } from "react-helmet-async";
import { FaLock } from "react-icons/fa";
import {
  useNavigate,
  useOutletContext,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { toast } from "react-toastify";
import AxiosInstance from "../../../configs/AxiosInstance";
import {
  fetchProjectDiscussion,
  fetchProjectFiles,
} from "../../../configs/projectDiscussionApi";
import { getTaskInvalidationKeys } from "../../../configs/taskHelpers";
import { PrimaryBtn, SecondaryBtn } from "../../../configs/UseBtn";
import { extractApiError } from "../../../configs/workspaceHelpers";
import { useGlobalUserContext } from "../../../context/GlobalUserContext";
import { useSocket } from "../../../context/SocketContext";
import { useFetchApi, useMutateApi } from "../../../coustom-hooks/UseCallApi";
import WorkspaceSkeleton from "../components/WorkspaceLoaders";
import ProjectFilesTab from "../components/project-details/ProjectFilesTab";
import ProjectHeader from "../components/project-details/ProjectHeader";
import ProjectMembersPanel from "../components/project-details/ProjectMembersPanel";
import {
  AddContributorModal,
  AssignProjectTaskModal,
  InspectTaskModal,
  RemoveContributorConfirmModal,
} from "../components/project-details/ProjectModals";
import ProjectNavigationTabs from "../components/project-details/ProjectNavigationTabs";
import ProjectOverviewTab from "../components/project-details/ProjectOverviewTab";
import ProjectTasksView from "../components/project-details/ProjectTasksView";
import ProjectDiscussion from "../components/project-details/discussion/ProjectDiscussion";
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
  const { userData } = useGlobalUserContext();
  const { isUserOnline } = useSocket();
  const outletContext = useOutletContext() || {};
  const rawRole = outletContext.role || "member";
  const normalizedRole = Array.isArray(rawRole) ? rawRole[0] : rawRole;
  const isManager = normalizedRole === "manager";
  const tasksRoute = `/work-space/${workspaceId}/${isManager ? "tasks" : "my-tasks"
    }`;
  const tasksCtaLabel = isManager ? "Open in Tasks" : "My Tasks";

  const queryClient = useQueryClient();
  const [boardMode, setBoardMode] = useState("list");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [onlyMine, setOnlyMine] = useState(false);
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get("search-task") || "");
  const [inspectedTaskId, setInspectedTaskId] = useState(null);
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [isMemberModalOpen, setIsMemberModalOpen] = useState(false);
  const [contributorToRemove, setContributorToRemove] = useState(null);

  const handleSearchQuery = useCallback((searchQuery) => {
    setSearchQuery(searchQuery)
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
      retry: (failureCount, err) => {
        const errStatus = err?.response?.status;
        if (errStatus === 401 || errStatus === 403 || errStatus === 404) {
          return false;
        }
        return failureCount < 2;
      },
    }
  );

  const projectStatus = projectError?.response?.status;
  const isAccessDeniedError = projectStatus === 403;
  const cachedCanAccess = projectResponse?.data?.can_access;
  const hasProjectAccess =
    Boolean(projectResponse?.data) &&
    !isAccessDeniedError &&
    cachedCanAccess !== false;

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
      enabled: Boolean(workspaceId && projectId && hasProjectAccess),
      retry: false,
    }
  );

  const { data: workspaceMembersResponse } = useFetchApi(
    ["workspace-members", workspaceId],
    `/workspaces/${workspaceId}/members/`,
    {
      enabled: Boolean(workspaceId && isManager && hasProjectAccess),
    }
  );

  const tasksForbidden = tasksError?.response?.status === 403;

  const { data: taskCommentsResponse, isLoading: isCommentsLoading } =
    useFetchApi(
      ["task-comments", workspaceId, projectId, inspectedTaskId],
      `/workspaces/${workspaceId}/projects/${projectId}/tasks/${inspectedTaskId}/comments/`,
      {
        enabled: Boolean(
          workspaceId &&
          projectId &&
          inspectedTaskId &&
          hasProjectAccess &&
          !tasksForbidden
        ),
      }
    );

  const { data: taskAttachmentsResponse, isLoading: isAttachmentsLoading } =
    useFetchApi(
      ["task-attachments", workspaceId, projectId, inspectedTaskId],
      `/workspaces/${workspaceId}/projects/${projectId}/tasks/${inspectedTaskId}/attachments/`,
      {
        enabled: Boolean(
          workspaceId &&
          projectId &&
          inspectedTaskId &&
          hasProjectAccess &&
          !tasksForbidden
        ),
      }
    );

  const projectMutationInvalidateKeys = () => [
    ...getTaskInvalidationKeys(workspaceId, projectId, {
      includeNotifications: true,
    }),
    ["workspace-members", workspaceId],
  ];

  const assignTaskMutation = useMutateApi(
    (payload) =>
      AxiosInstance.post(
        `/workspaces/${workspaceId}/projects/${projectId}/tasks/`,
        payload
      ),
    {
      invalidateKeys: projectMutationInvalidateKeys,
      refetchType: "all",
      onSuccess: () => {
        toast.success("Task assigned to project.");
        setIsAssignModalOpen(false);
      },
      onError: (err) => {
        toast.error(extractApiError(err, "Unable to create task."));
      },
    }
  );

  const updateTaskAssigneeMutation = useMutateApi(
    ({ taskId, assignedToId }) =>
      AxiosInstance.patch(
        `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/`,
        { assigned_to_id: assignedToId || null }
      ),
    {
      invalidateKeys: (_data, variables) => [
        ...getTaskInvalidationKeys(workspaceId, projectId, {
          taskId: variables.taskId,
          includeNotifications: true,
        }),
        ["workspace-members", workspaceId],
      ],
      refetchType: "all",
      onSuccess: (response, variables) => {
        if (response?.data) {
          queryClient.setQueryData(
            ["project-tasks", workspaceId, projectId],
            (oldResponse) => {
              if (!oldResponse || !Array.isArray(oldResponse.data)) {
                return oldResponse;
              }
              return {
                ...oldResponse,
                data: oldResponse.data.map((row) =>
                  String(row.id) === String(variables.taskId)
                    ? response.data
                    : row
                ),
              };
            }
          );
        }
        toast.success("Task assignee updated.");
      },
      onError: (err) => {
        toast.error(extractApiError(err, "Unable to update task assignee."));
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
      invalidateKeys: projectMutationInvalidateKeys,
      refetchType: "all",
      onSuccess: () => {
        toast.success("Contributor added to project.");
        setIsMemberModalOpen(false);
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
      invalidateKeys: projectMutationInvalidateKeys,
      refetchType: "all",
      onSuccess: () => {
        toast.success("Contributor removed from project.");
        setContributorToRemove(null);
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
      inspectedTaskId
    );
    document.body.style.overflow = anyModalOpen ? "hidden" : "";

    const handleEsc = (e) => {
      if (e.key === "Escape") {
        setInspectedTaskId(null);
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
    inspectedTaskId,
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
      setInspectedTaskId(String(matchedRaw.id));
      const nextParams = new URLSearchParams(searchParams);
      if (!nextParams.get("tab")) {
        nextParams.set("tab", "tasks");
      }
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

  const inspectedTask = useMemo(
    () => tasks.find((t) => t.id === String(inspectedTaskId)) || null,
    [tasks, inspectedTaskId]
  );

  const handleInspectTask = useCallback((taskOrId) => {
    if (!taskOrId) {
      setInspectedTaskId(null);
      return;
    }
    setInspectedTaskId(
      typeof taskOrId === "string"
        ? taskOrId
        : taskOrId?.id
          ? String(taskOrId.id)
          : null
    );
  }, []);

  const handleChangeTaskAssignee = useCallback(
    (taskId, assignedToId) => {
      if (!taskId || updateTaskAssigneeMutation.isPending) return;
      updateTaskAssigneeMutation.mutate({ taskId, assignedToId });
    },
    [updateTaskAssigneeMutation]
  );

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
    handleSearchQuery("");
    setStatusFilter("all");
    setPriorityFilter("all");
    setOnlyMine(false);
  }, []);

  const canQueryScopedTabs = Boolean(
    workspaceId &&
    projectId &&
    rawProject &&
    rawProject.can_access !== false &&
    !isAccessDeniedError
  );

  const { data: discussionSummary } = useQuery({
    queryKey: ["project-discussion", String(workspaceId), String(projectId)],
    queryFn: () => fetchProjectDiscussion(workspaceId, projectId),
    enabled: canQueryScopedTabs,
    retry: (failureCount, err) => {
      const code = err?.response?.status;
      if (code === 403 || code === 404) return false;
      return failureCount < 1;
    },
  });

  const { data: projectFilesSummary } = useQuery({
    queryKey: ["project-files", String(workspaceId), String(projectId)],
    queryFn: () => fetchProjectFiles(workspaceId, projectId),
    enabled: canQueryScopedTabs,
    retry: (failureCount, err) => {
      const code = err?.response?.status;
      if (code === 403 || code === 404) return false;
      return failureCount < 1;
    },
  });

  const rawTabParam = searchParams.get("tab");
  const activeTab = useMemo(() => {
    if (
      rawTabParam === "overview" ||
      rawTabParam === "tasks" ||
      rawTabParam === "discussion" ||
      rawTabParam === "files"
    ) {
      return rawTabParam;
    }
    return searchParams.get("task") ? "tasks" : "overview";
  }, [rawTabParam, searchParams]);

  const handleSelectTab = useCallback(
    (nextTab) => {
      const nextParams = new URLSearchParams(searchParams);
      if (!nextTab || nextTab === "overview") {
        nextParams.delete("tab");
      } else {
        nextParams.set("tab", nextTab);
      }
      setSearchParams(nextParams, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const handleScopedUnauthorized = useCallback(() => {
    void refetchProject();
  }, [refetchProject]);

  const handleOpenFileTask = useCallback(
    (taskId) => {
      const matched = tasks.find((t) => String(t.id) === String(taskId));
      if (matched) {
        setInspectedTaskId(matched.id);
      } else {
        handleSelectTab("tasks");
      }
    },
    [handleSelectTab, tasks]
  );

  if (isProjectLoading && !projectResponse && !isProjectError) {
    return (
      <WorkspaceSkeleton
        variant="project-detail"
        message="Loading project details & audit trail..."
      />
    );
  }

  const isAccessRestricted =
    isAccessDeniedError || (Boolean(rawProject) && rawProject.can_access === false);

  if (isAccessRestricted) {
    return (
      <>
        <Helmet>
          <title>WorkPilot | Access Restricted</title>
        </Helmet>
        <div className="min-h-[calc(100vh-7.5rem)] surface-level-0 flex items-center justify-center px-6 py-10">
          <div className="w-full max-w-lg bg-panel dark:bg-surface-container rounded-2xl p-8 border border-outline-variant/40 shadow-level-2 flex flex-col items-center text-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-brand-orange/15 border border-brand-orange/30 text-brand-orange flex items-center justify-center">
              <FaLock className="text-xl" />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-brand-orange">
                Project Members Only
              </span>
              <h1 className="text-headline-sm font-bold text-text-main">
                Access Restricted
              </h1>
            </div>
            <p className="text-body-md text-text-muted leading-relaxed">
              {extractApiError(
                projectError,
                "Only project members and workspace managers can access this project."
              )}
            </p>
            <p className="text-xs font-mono text-text-muted bg-surface-container-lowest px-3.5 py-2.5 rounded-xl border border-outline-variant/30">
              Ask a workspace manager to add you to this project squad to view
              its details, tasks, and attachments.
            </p>
            <PrimaryBtn
              type="button"
              onClick={handleBackToProjects}
              text="Back to Workspace Projects"
              className="mt-1 px-5 py-2.5 rounded-xl"
            />
          </div>
        </div>
      </>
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

          <ProjectNavigationTabs
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
            tasksCount={tasksTotal || tasks.length}
            unreadDiscussionCount={Number(discussionSummary?.unread_count) || 0}
            filesCount={
              typeof projectFilesSummary?.count === "number"
                ? projectFilesSummary.count
                : tasks.reduce(
                  (acc, task) => acc + (Number(task.attachments_count) || 0),
                  0
                )
            }
          />

          {activeTab === "overview" && (
            <ProjectOverviewTab
              rawProject={rawProject}
              tasks={tasks}
              projectStartLabel={projectStartLabel}
              projectDueLabel={projectDueLabel}
              tasksDone={tasksDone}
              tasksTotal={tasksTotal}
              progressPct={progressPct}
              breakdownMetrics={breakdownMetrics}
              unreadDiscussionCount={
                Number(discussionSummary?.unread_count) || 0
              }
              lastDiscussionMessage={discussionSummary?.last_message || null}
              filesCount={
                typeof projectFilesSummary?.count === "number"
                  ? projectFilesSummary.count
                  : tasks.reduce(
                    (acc, task) => acc + (Number(task.attachments_count) || 0),
                    0
                  )
              }
              onSwitchTab={handleSelectTab}
              onInspectTask={handleInspectTask}
              sidebar={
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
              }
            />
          )}

          {activeTab === "tasks" && (
            <div className="w-full">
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
                onSearchChange={handleSearchQuery}
                onStatusFilterChange={setStatusFilter}
                onPriorityFilterChange={setPriorityFilter}
                onToggleOnlyMine={handleToggleOnlyMine}
                onBoardModeChange={setBoardMode}
                onNavigateTasks={handleNavigateTasks}
                onRetryTasks={refetchTasks}
                onResetFilters={handleResetFilters}
                onInspectTask={handleInspectTask}
              />
            </div>
          )}

          {activeTab === "discussion" && (
            <ProjectDiscussion
              key={`discussion-${workspaceId}-${projectId}`}
              workspaceId={workspaceId}
              projectId={projectId}
              projectName={rawProject.name}
              onUnauthorized={handleScopedUnauthorized}
            />
          )}

          {activeTab === "files" && (
            <ProjectFilesTab
              key={`files-${workspaceId}-${projectId}`}
              workspaceId={workspaceId}
              projectId={projectId}
              projectName={rawProject.name}
              onOpenTask={handleOpenFileTask}
              onOpenDiscussion={() => handleSelectTab("discussion")}
              onNavigateWorkspaceFiles={handleNavigateFiles}
              onUnauthorized={handleScopedUnauthorized}
            />
          )}
        </main>

        <InspectTaskModal
          inspectedTask={inspectedTask}
          workspaceId={workspaceId}
          projectId={projectId}
          tasksCtaLabel={tasksCtaLabel}
          isManager={isManager}
          projectMembers={projectMembers}
          isUpdatingAssignee={updateTaskAssigneeMutation.isPending}
          onChangeAssignee={handleChangeTaskAssignee}
          inspectedAttachments={inspectedAttachments}
          inspectedComments={inspectedComments}
          isAttachmentsLoading={isAttachmentsLoading && !taskAttachmentsResponse}
          isCommentsLoading={isCommentsLoading && !taskCommentsResponse}
          onClose={() => setInspectedTaskId(null)}
          onNavigateTasks={() => {
            setInspectedTaskId(null);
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