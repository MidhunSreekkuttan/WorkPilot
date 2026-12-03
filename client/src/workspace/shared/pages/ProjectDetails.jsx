import { useEffect, useState } from "react";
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
  FaArrowLeft,
  FaArrowRight,
  FaCalendarAlt,
  FaCheck,
  FaCheckCircle,
  FaClock,
  FaColumns,
  FaDownload,
  FaExclamationTriangle,
  FaEye,
  FaFolderOpen,
  FaHistory,
  FaListUl,
  FaLock,
  FaPaperclip,
  FaPlus,
  FaRegCommentDots,
  FaRegFileAlt,
  FaSearch,
  FaSpinner,
  FaTasks,
  FaTerminal,
  FaTimes,
  FaUserCheck,
  FaUserMinus,
  FaUserPlus,
  FaUsers,
} from "react-icons/fa";
import LoadingScreen from "../../../components/LoadingScreen";
import AxiosInstance from "../../../configs/AxiosInstance";
import { GhostBtn, PrimaryBtn, SecondaryBtn } from "../../../configs/UseBtn";
import { extractApiError } from "../../../configs/workspaceHelpers";
import { useGlobalUserContext } from "../../../context/GlobalUserContext";
import { useSocket } from "../../../context/SocketContext";
import { useFetchApi, useMutateApi } from "../../../coustom-hooks/UseCallApi";
import useForm from "../../../coustom-hooks/UseForm";

const DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const DATETIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const formatDateOnly = (dateValue) => {
  if (!dateValue) return null;
  const dateOnlyMatch =
    typeof dateValue === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue);
  const parsed = dateOnlyMatch
    ? new Date(
      Number(dateOnlyMatch[1]),
      Number(dateOnlyMatch[2]) - 1,
      Number(dateOnlyMatch[3])
    )
    : new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return null;
  return DATE_FORMATTER.format(parsed);
};

const formatDateTime = (dateValue) => {
  if (!dateValue) return null;
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return null;
  return DATETIME_FORMATTER.format(parsed);
};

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

const formatFileSize = (sizeBytes) => {
  const bytes = Number(sizeBytes) || 0;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const getInitials = (name) => {
  if (!name) return "?";
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return (parts[0] || "?").slice(0, 2).toUpperCase();
};

const getRoleLabel = (actor) => {
  if (!actor) return "";
  if (actor.job_title) return actor.job_title;
  if (actor.workspace_role === "manager") return "Workspace Manager";
  if (actor.workspace_role === "member") return "Workspace Member";
  return actor.email || "";
};

const getProjectStatusStyle = (status) => {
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

const getTaskStatusStyle = (status) => {
  switch (status) {
    case "completed":
      return {
        label: "Completed",
        badgeClass: "badge-completed",
        dotClass: "bg-brand-emerald",
      };
    case "in_review":
      return {
        label: "In Review",
        badgeClass: "badge-review",
        dotClass: "bg-brand-cyan",
      };
    case "blocked":
      return {
        label: "Blocked",
        badgeClass: "bg-error/15 text-error border border-error/30",
        dotClass: "bg-error",
      };
    case "todo":
      return {
        label: "To Do",
        badgeClass:
          "bg-card dark:bg-surface-container-highest text-text-muted border border-outline-variant/40",
        dotClass: "bg-text-placeholder",
      };
    default:
      return {
        label: "In Progress",
        badgeClass: "badge-in-progress",
        dotClass: "bg-brand-orange",
      };
  }
};

const getTaskPriorityStyle = (priority) => {
  switch (priority) {
    case "urgent":
      return {
        label: "Urgent",
        badgeClass: "bg-error/20 text-error border border-error/40",
        isElevated: true,
      };
    case "high":
      return {
        label: "High",
        badgeClass: "bg-error/15 text-error border border-error/30",
        isElevated: true,
      };
    case "medium":
      return {
        label: "Medium",
        badgeClass:
          "bg-brand-orange/15 text-brand-orange border border-brand-orange/30",
        isElevated: false,
      };
    default:
      return {
        label: "Low",
        badgeClass:
          "bg-brand-cyan/15 text-brand-cyan border border-brand-cyan/30",
        isElevated: false,
      };
  }
};

const getActivityDotColor = (action) => {
  if (!action) return "bg-brand-orange";
  if (action.includes("delete") || action.includes("removed")) return "bg-error";
  if (
    action.includes("create") ||
    action.includes("completed") ||
    action.includes("added")
  ) {
    return "bg-brand-emerald";
  }
  if (action.includes("comment") || action.includes("attachment")) {
    return "bg-brand-cyan";
  }
  return "bg-brand-orange";
};

const KANBAN_COLUMNS = [
  { id: "todo", label: "To Do" },
  { id: "in_progress", label: "In Progress" },
  { id: "in_review", label: "In Review" },
  { id: "blocked", label: "Blocked" },
  { id: "completed", label: "Completed" },
];

const UserAvatar = ({
  src,
  name,
  sizeClass = "w-8 h-8",
  ringClass = "ring-2 ring-panel dark:ring-surface-container",
  title,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={name || "Team member"}
        title={title || name}
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-full object-cover ${ringClass} shrink-0`}
      />
    );
  }

  return (
    <div
      title={title || name}
      className={`${sizeClass} rounded-full bg-brand-orange/15 text-brand-orange border border-brand-orange/30 text-[10px] font-mono font-bold flex items-center justify-center ${ringClass} shrink-0`}
    >
      {getInitials(name)}
    </div>
  );
};

const ActorIdentity = ({ actor, emptyLabel = "Unassigned" }) => {
  if (!actor) {
    return (
      <div className="flex items-center gap-2 min-w-0">
        <div className="w-7 h-7 rounded-full bg-card dark:bg-surface-container-highest border border-dashed border-outline-variant/50 text-text-placeholder text-[10px] font-mono flex items-center justify-center shrink-0">
          —
        </div>
        <span className="text-xs text-text-placeholder italic truncate">
          {emptyLabel}
        </span>
      </div>
    );
  }

  const roleText = getRoleLabel(actor);

  return (
    <div className="flex items-center gap-2 min-w-0">
      <UserAvatar
        src={actor.avatar_url}
        name={actor.full_name}
        sizeClass="w-7 h-7"
        ringClass="ring-1 ring-outline-variant/40"
      />
      <div className="min-w-0">
        <p className="text-xs font-semibold text-text-main truncate">
          {actor.full_name}
        </p>
        {roleText && (
          <p className="text-[11px] text-text-muted truncate">{roleText}</p>
        )}
      </div>
    </div>
  );
};

const adaptProjectAuditTask = (t) => ({
  id: String(t.id),
  shortCode:
    t.short_code ||
    `WP-${String(t.id).split("-")[0].slice(0, 6).toUpperCase()}`,
  title: t.title || "",
  description: t.description || "",
  status: t.status || "todo",
  statusDisplay:
    t.status_display || getTaskStatusStyle(t.status || "todo").label,
  priority: t.priority || "medium",
  priorityDisplay:
    t.priority_display || getTaskPriorityStyle(t.priority || "medium").label,
  assignedTo: t.assigned_to || null,
  assignedBy: t.assigned_by || {
    full_name: t.created_by_name || "Workspace Manager",
    email: "",
    avatar_url: "",
    job_title: "",
    workspace_role: null,
  },
  dueDate: t.due_date,
  createdAt: t.created_at,
  updatedAt: t.updated_at,
  completedAt: t.completed_at,
  isMine: Boolean(t.is_mine),
  isOverdue: Boolean(t.is_overdue),
  attachmentsCount: Number(t.attachments_count) || 0,
  commentsCount: Number(t.comments_count) || 0,
});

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
  const tasksRoute = `/work-space/${workspaceId}/${isManager ? "tasks" : "my-tasks"
    }`;
  const tasksCtaLabel = isManager ? "Open in Tasks" : "My Tasks";

  const [boardMode, setBoardMode] = useState("list"); // "list" | "kanban"
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [onlyMine, setOnlyMine] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [inspectedTask, setInspectedTask] = useState(null);
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [isMemberModalOpen, setIsMemberModalOpen] = useState(false);
  const [contributorToRemove, setContributorToRemove] = useState(null);

  const { values, handleChange } = useForm({
    taskTitle: "",
    taskDescription: "",
    taskAssignee: "",
    taskPriority: "high",
    taskStatus: "todo",
    taskDue: "",
    selectedCandidateId: "",
  });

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
      staleTime: 30 * 1000,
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
      staleTime: 30 * 1000,
      retry: false,
    }
  );

  const { data: workspaceMembersResponse } = useFetchApi(
    ["workspace-members", workspaceId],
    `/workspaces/${workspaceId}/members/`,
    {
      enabled: Boolean(workspaceId) && isManager,
      staleTime: 60 * 1000,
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
        staleTime: 15 * 1000,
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
        staleTime: 15 * 1000,
      }
    );

  const invalidateProjectQueries = () => {
    queryClient.invalidateQueries({
      queryKey: ["project-details", workspaceId, projectId],
    });
    queryClient.invalidateQueries({
      queryKey: ["project-tasks", workspaceId, projectId],
    });
    queryClient.invalidateQueries({
      queryKey: ["workspace-projects", workspaceId],
    });
    queryClient.invalidateQueries({
      queryKey: ["workspace-overview", workspaceId],
    });
    queryClient.invalidateQueries({
      queryKey: ["workspace-members", workspaceId],
    });
    queryClient.invalidateQueries({
      queryKey: ["workspace-dashboard"],
    });
  };

  const assignTaskMutation = useMutateApi(
    (payload) =>
      AxiosInstance.post(
        `/workspaces/${workspaceId}/projects/${projectId}/tasks/`,
        payload
      ),
    {
      onSuccess: () => {
        toast.success("Task assigned to project.");
        handleChange({ target: { name: "taskTitle", value: "", type: "text" } });
        handleChange({
          target: { name: "taskDescription", value: "", type: "text" },
        });
        handleChange({ target: { name: "taskDue", value: "", type: "text" } });
        handleChange({
          target: { name: "taskStatus", value: "todo", type: "text" },
        });
        handleChange({
          target: { name: "taskPriority", value: "high", type: "text" },
        });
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
        handleChange({
          target: { name: "selectedCandidateId", value: "", type: "text" },
        });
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

  if (isProjectLoading) {
    return <LoadingScreen message="Loading project details & audit trail..." />;
  }

  if (isProjectError || !projectResponse?.data) {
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
            onClick={() => navigate(`/work-space/${workspaceId}/projects`)}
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

  const rawProject = projectResponse.data;
  const projectVisual = getProjectStatusStyle(rawProject.status);
  const projectCode =
    rawProject.code ||
    `PRJ-${String(rawProject.id).split("-")[0].slice(0, 4).toUpperCase()}`;

  const projectMembers = Array.isArray(rawProject.members)
    ? rawProject.members.map((m) => ({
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
    }))
    : [];

  const projectMembershipIds = new Set(
    projectMembers.map((m) => m.membershipId)
  );

  const apiWorkspaceMembers = Array.isArray(workspaceMembersResponse?.data)
    ? workspaceMembersResponse.data
    : [];

  const availableCandidates = apiWorkspaceMembers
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

  const rawTasks = Array.isArray(tasksResponse?.data) ? tasksResponse.data : [];
  const tasks = rawTasks.map(adaptProjectAuditTask);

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

  const recentActivities = Array.isArray(rawProject.recent_activities)
    ? rawProject.recent_activities.slice(0, 5).map((ev) => ({
      id: ev.id,
      actorName: ev.actor_name || "System",
      actorAvatarUrl: ev.actor_avatar_url || "",
      summary: ev.summary || "",
      action: ev.action || "",
      time: formatRelativeTime(ev.created_at),
      exactTime: formatDateTime(ev.created_at),
      dotColor: getActivityDotColor(ev.action),
    }))
    : [];

  const q = searchQuery.trim().toLowerCase();
  const filteredTasks = tasks.filter((t) => {
    if (onlyMine && !t.isMine) return false;
    if (statusFilter !== "all" && t.status !== statusFilter) return false;
    if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
    if (!q) return true;
    return (
      t.title.toLowerCase().includes(q) ||
      t.shortCode.toLowerCase().includes(q) ||
      t.description.toLowerCase().includes(q) ||
      (t.assignedTo?.full_name || "").toLowerCase().includes(q) ||
      (t.assignedBy?.full_name || "").toLowerCase().includes(q)
    );
  });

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

  const handleOpenAssignModal = () => {
    const defaultAssignee = projectMembers[0]?.membershipId || "";
    handleChange({
      target: { name: "taskAssignee", value: defaultAssignee, type: "text" },
    });
    setIsAssignModalOpen(true);
  };

  const handleOpenMemberModal = () => {
    const defaultCandidate = availableCandidates[0]?.membershipId || "";
    handleChange({
      target: {
        name: "selectedCandidateId",
        value: defaultCandidate,
        type: "text",
      },
    });
    setIsMemberModalOpen(true);
  };

  const handleAssignSubmit = (e) => {
    e.preventDefault();
    if (!isManager || assignTaskMutation.isPending) return;

    const trimmedTitle = values.taskTitle.trim();
    if (!trimmedTitle) {
      toast.error("Task title cannot be empty.");
      return;
    }

    let dueIso = null;
    if (values.taskDue) {
      const parsedDue = new Date(values.taskDue);
      if (!Number.isNaN(parsedDue.getTime())) {
        dueIso = parsedDue.toISOString();
      }
    }

    assignTaskMutation.mutate({
      title: trimmedTitle,
      description: values.taskDescription.trim(),
      assigned_to_id: values.taskAssignee || null,
      priority: values.taskPriority,
      status: values.taskStatus,
      due_date: dueIso,
    });
  };

  const handleAddMemberSubmit = (e) => {
    e.preventDefault();
    if (!isManager || addMemberMutation.isPending) return;

    const targetId =
      values.selectedCandidateId || availableCandidates[0]?.membershipId;
    if (!targetId) {
      toast.info("All active workspace members are already on this project.");
      return;
    }

    addMemberMutation.mutate(targetId);
  };

  const breakdownMetrics = [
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
          {/* =========================================================
              1. PROJECT DETAILS & AUDIT TELEMETRY HEADER
             ========================================================= */}
          <section className="bg-panel dark:bg-surface-container rounded-2xl p-5 sm:p-6 border border-outline-variant/40 shadow-level-2 flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() =>
                  navigate(`/work-space/${workspaceId}/projects`)
                }
                className="inline-flex items-center gap-2 text-label-md text-text-muted hover:text-brand-orange transition-colors cursor-pointer"
              >
                <FaArrowLeft className="text-xs" />
                <span>Back to Workspace Projects</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2.5 py-1 rounded-full text-xs font-mono font-semibold ${projectVisual.badgeClass}`}
                >
                  {rawProject.status_display || rawProject.status}
                </span>

                {rawProject.is_overdue ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-error/15 text-error border border-error/30 text-xs font-mono font-semibold">
                    <FaExclamationTriangle className="text-[10px]" />
                    Overdue Target
                  </span>
                ) : projectDueLabel && rawProject.status !== "completed" ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-brand-emerald/15 text-brand-emerald border border-brand-emerald/30 text-xs font-mono font-semibold">
                    <FaCheckCircle className="text-[10px]" />
                    On Track
                  </span>
                ) : null}

                <SecondaryBtn
                  type="button"
                  onClick={() => navigate(tasksRoute)}
                  text={tasksCtaLabel}
                  icon={<FaArrowRight className="text-xs text-brand-orange" />}
                  position="right"
                  className="px-3.5 py-1.5 rounded-xl text-xs"
                />
              </div>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
              <div className="flex flex-col gap-2.5 max-w-3xl">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded bg-brand-orange/15 border border-brand-orange/30 text-brand-orange text-xs font-mono font-bold">
                    {projectCode}
                  </span>
                  {projectStartLabel && (
                    <span className="text-xs font-mono text-text-muted flex items-center gap-1">
                      <FaCalendarAlt className="text-[10px] text-brand-cyan" />
                      Started: {projectStartLabel}
                    </span>
                  )}
                  <span className="text-xs font-mono text-text-muted flex items-center gap-1">
                    <FaClock
                      className={`text-[10px] ${rawProject.is_overdue
                        ? "text-error"
                        : "text-brand-orange"
                        }`}
                    />
                    Due:{" "}
                    <strong
                      className={
                        rawProject.is_overdue ? "text-error" : "text-text-main"
                      }
                    >
                      {projectDueLabel || "No due date"}
                    </strong>
                  </span>
                  {projectCreatedLabel && (
                    <span className="text-xs font-mono text-text-muted">
                      Created: {projectCreatedLabel}
                    </span>
                  )}
                  {projectUpdatedLabel && (
                    <span className="text-xs font-mono text-text-muted">
                      Updated: {projectUpdatedLabel}
                    </span>
                  )}
                </div>

                <h1 className="text-2xl sm:text-3xl font-extrabold font-display text-text-main tracking-tight">
                  {rawProject.name}
                </h1>
                <p className="text-body-md text-text-muted leading-relaxed">
                  {rawProject.description ||
                    "No project scope description has been provided yet."}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <div className="flex items-center -space-x-2 pr-1">
                  {projectMembers.slice(0, 5).map((m) => (
                    <UserAvatar
                      key={m.membershipId}
                      src={m.avatarUrl}
                      name={m.fullName}
                      title={`${m.fullName} (${m.jobTitle || m.workspaceRole
                        })`}
                    />
                  ))}
                  {projectMembers.length > 5 && (
                    <div className="w-8 h-8 rounded-full ring-2 ring-panel dark:ring-surface-container bg-card dark:bg-surface-container-highest text-text-muted text-[10px] font-bold flex items-center justify-center">
                      +{projectMembers.length - 5}
                    </div>
                  )}
                </div>

                {isManager ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <PrimaryBtn
                      type="button"
                      onClick={handleOpenAssignModal}
                      text="Assign Task"
                      icon={<FaPlus className="text-xs" />}
                      position="left"
                      className="px-4 py-2.5 rounded-xl text-label-md"
                    />
                    <SecondaryBtn
                      type="button"
                      onClick={handleOpenMemberModal}
                      text="Add Contributor"
                      icon={<FaUserPlus className="text-xs text-brand-orange" />}
                      position="left"
                      className="px-4 py-2.5 rounded-xl text-label-md"
                    />
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/40 text-xs font-mono text-text-muted">
                    <FaEye className="text-brand-cyan text-sm" />
                    <span>Read-Only Audit • Manage status in My Tasks</span>
                  </div>
                )}
              </div>
            </div>

            {/* Created By / Lead & Progress Strip */}
            <div className="pt-4 border-t border-outline-variant/30 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2.5">
                  <span className="text-xs font-mono uppercase text-text-muted">
                    Created By:
                  </span>
                  <ActorIdentity actor={projectLead} emptyLabel="Manager" />
                </div>
                <span className="text-text-placeholder hidden sm:inline">•</span>
                <span className="text-text-muted font-mono text-xs">
                  {tasksDone} of {tasksTotal} Tasks Completed
                </span>
              </div>

              <div className="flex items-center gap-3 w-full md:w-72">
                <div className="flex-1 h-2 rounded-full bg-card dark:bg-surface-container-highest overflow-hidden">
                  <div
                    style={{ width: `${progressPct}%` }}
                    className={`h-full rounded-full bg-gradient-to-r ${projectVisual.barColor} transition-all duration-500`}
                  />
                </div>
                <span className="text-xs font-mono font-bold text-text-main w-10 text-right">
                  {progressPct}%
                </span>
              </div>
            </div>

            {/* Task Breakdown Telemetry Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 pt-1">
              {breakdownMetrics.map((metric) => (
                <div
                  key={metric.label}
                  className="p-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant/30 flex flex-col"
                >
                  <span className="text-[10px] font-mono uppercase text-text-muted truncate">
                    {metric.label}
                  </span>
                  <span
                    className={`text-title-md font-bold font-mono mt-0.5 ${metric.colorClass}`}
                  >
                    {metric.value}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* =========================================================
              2. MAIN 12-COLUMN GRID (READ-ONLY TASK AUDIT + SIDEBAR)
             ========================================================= */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* LEFT 8 COLUMNS: READ-ONLY TASK AUDIT */}
            <div className="xl:col-span-8 flex flex-col gap-5">
              {/* Filter, Search & Read-Only Notice */}
              <div className="bg-panel dark:bg-surface-container rounded-2xl p-4 border border-outline-variant/40 shadow-level-2 flex flex-col gap-3">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                  <div className="relative flex-1 flex items-center">
                    <FaSearch className="absolute left-3.5 text-text-muted text-xs pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search tasks by WP key, title, assignee, or creator..."
                      className="input-kinetic pl-9 bg-surface-container-lowest h-9 text-body-sm"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Filter by task status"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="input-kinetic h-9 bg-surface-container-lowest text-xs w-auto pr-8"
                    >
                      <option value="all">All Statuses</option>
                      {KANBAN_COLUMNS.map((col) => (
                        <option key={col.id} value={col.id}>
                          {col.label}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Filter by task priority"
                      value={priorityFilter}
                      onChange={(e) => setPriorityFilter(e.target.value)}
                      className="input-kinetic h-9 bg-surface-container-lowest text-xs w-auto pr-8"
                    >
                      <option value="all">All Priorities</option>
                      <option value="urgent">Urgent</option>
                      <option value="high">High</option>
                      <option value="medium">Medium</option>
                      <option value="low">Low</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => setOnlyMine((prev) => !prev)}
                      className={`px-3 h-9 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${onlyMine
                        ? "bg-brand-orange/15 text-brand-orange border-brand-orange/40 font-semibold"
                        : "bg-surface-container-lowest text-text-muted border-outline-variant/40 hover:text-text-main"
                        }`}
                    >
                      Assigned to Me
                    </button>

                    <div className="inline-flex items-center bg-surface-container-lowest p-1 rounded-xl border border-outline-variant/30">
                      <button
                        type="button"
                        onClick={() => setBoardMode("list")}
                        title="List Audit View"
                        aria-label="List Audit View"
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${boardMode === "list"
                          ? "bg-panel dark:bg-surface-container-high text-brand-orange shadow-xs"
                          : "text-text-muted hover:text-text-main"
                          }`}
                      >
                        <FaListUl className="text-sm" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setBoardMode("kanban")}
                        title="Kanban Read-Only View"
                        aria-label="Kanban Read-Only View"
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${boardMode === "kanban"
                          ? "bg-panel dark:bg-surface-container-high text-brand-orange shadow-xs"
                          : "text-text-muted hover:text-text-main"
                          }`}
                      >
                        <FaColumns className="text-sm" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-outline-variant/30 flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    <FaLock className="text-[10px] text-brand-cyan" />
                    Read-only task audit view — status changes are performed in{" "}
                    <strong className="text-text-main">{tasksCtaLabel}</strong>.
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate(tasksRoute)}
                    className="inline-flex items-center gap-1 text-brand-orange font-semibold hover:underline cursor-pointer"
                  >
                    <span>{tasksCtaLabel}</span>
                    <FaArrowRight className="text-[10px]" />
                  </button>
                </div>
              </div>

              {/* Tasks Body */}
              {isTasksLoading ? (
                <div className="bg-panel dark:bg-surface-container rounded-2xl p-10 border border-outline-variant/40 flex items-center justify-center gap-3 text-text-muted">
                  <FaSpinner className="animate-spin text-brand-orange" />
                  <span className="text-body-sm">Loading project tasks...</span>
                </div>
              ) : tasksForbidden ? (
                <div className="bg-panel dark:bg-surface-container rounded-2xl p-8 border border-outline-variant/40 text-center flex flex-col items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-brand-cyan/15 border border-brand-cyan/30 text-brand-cyan flex items-center justify-center">
                    <FaLock className="text-base" />
                  </div>
                  <h2 className="text-title-md font-bold text-text-main">
                    Task Board Restricted to Project Contributors
                  </h2>
                  <p className="text-body-sm text-text-muted max-w-[40vw]">
                    You are not assigned to this project yet. Only project
                    contributors and workspace managers can inspect its task
                    details.
                  </p>
                  <SecondaryBtn
                    type="button"
                    onClick={() => navigate(tasksRoute)}
                    text={tasksCtaLabel}
                    icon={<FaArrowRight className="text-xs" />}
                    position="right"
                    className="px-4 py-2 rounded-xl text-xs mt-1"
                  />
                </div>
              ) : isTasksError ? (
                <div className="bg-panel dark:bg-surface-container rounded-2xl p-8 border border-outline-variant/40 text-center flex flex-col items-center gap-3">
                  <p className="text-body-sm text-text-muted">
                    {extractApiError(
                      tasksError,
                      "Unable to load project tasks."
                    )}
                  </p>
                  <PrimaryBtn
                    type="button"
                    onClick={() => refetchTasks()}
                    text="Retry Tasks"
                    className="px-4 py-2 rounded-xl text-xs"
                  />
                </div>
              ) : filteredTasks.length === 0 ? (
                <div className="bg-panel dark:bg-surface-container rounded-2xl p-10 border border-outline-variant/40 text-center flex flex-col items-center gap-3">
                  <FaTasks className="text-2xl text-text-placeholder" />
                  <h2 className="text-title-md font-bold text-text-main">
                    {tasks.length === 0
                      ? "No tasks created in this project yet"
                      : "No matching tasks found"}
                  </h2>
                  <p className="text-body-sm text-text-muted max-w-[40vw]">
                    {tasks.length === 0
                      ? isManager
                        ? "Use Assign Task above to create the first deliverable on this project."
                        : "A workspace manager hasn't added tasks to this project yet."
                      : "Try resetting your search query, status, or priority filters."}
                  </p>
                  {tasks.length > 0 && (
                    <SecondaryBtn
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setStatusFilter("all");
                        setPriorityFilter("all");
                        setOnlyMine(false);
                      }}
                      text="Reset Filters"
                      className="px-4 py-2 rounded-lg text-xs"
                    />
                  )}
                </div>
              ) : boardMode === "kanban" ? (
                /* KANBAN READ-ONLY VIEW (ALL 5 STATUSES) */
                <div className="flex gap-4 overflow-x-auto pb-2 items-start">
                  {KANBAN_COLUMNS.map((col) => {
                    const colTasks = filteredTasks.filter(
                      (t) => t.status === col.id
                    );
                    const colStyle = getTaskStatusStyle(col.id);

                    return (
                      <div
                        key={col.id}
                        className="min-w-[270px] w-[270px] shrink-0 bg-panel dark:bg-surface-container rounded-2xl p-4 border border-outline-variant/40 shadow-level-2 flex flex-col gap-3.5 min-h-[360px]"
                      >
                        <div className="flex items-center justify-between pb-2.5 border-b border-outline-variant/30">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full ${colStyle.dotClass}`}
                            />
                            <h2 className="text-label-lg font-bold text-text-main">
                              {col.label}
                            </h2>
                          </div>
                          <span className="px-2 py-0.5 rounded-full bg-card dark:bg-surface-container-highest text-[11px] font-mono font-bold text-text-muted">
                            {colTasks.length}
                          </span>
                        </div>

                        <div className="flex flex-col gap-3">
                          {colTasks.length > 0 ? (
                            colTasks.map((task) => {
                              const priStyle = getTaskPriorityStyle(
                                task.priority
                              );
                              const dueLabel = formatDateOnly(task.dueDate);

                              return (
                                <button
                                  key={task.id}
                                  type="button"
                                  onClick={() => setInspectedTask(task)}
                                  className="text-left card-kinetic card-kinetic-interactive bg-card/60 dark:bg-surface-container-low p-4 flex flex-col gap-3 cursor-pointer"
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
                                    <span className="text-xs font-mono text-text-muted font-semibold">
                                      #{task.shortCode}
                                    </span>
                                  </div>

                                  <div>
                                    <h3 className="text-body-md font-bold text-text-main leading-snug">
                                      {task.title}
                                    </h3>
                                    {task.description && (
                                      <p className="text-xs text-text-muted mt-1 line-clamp-2">
                                        {task.description}
                                      </p>
                                    )}
                                  </div>

                                  <div className="pt-2 border-t border-outline-variant/25 flex flex-col gap-2">
                                    <div>
                                      <span className="text-[10px] font-mono uppercase text-text-muted block mb-1">
                                        Assigned To
                                      </span>
                                      <ActorIdentity
                                        actor={task.assignedTo}
                                        emptyLabel="Unassigned"
                                      />
                                    </div>
                                    <div className="text-[11px] text-text-muted flex items-center justify-between gap-2">
                                      <span className="truncate">
                                        By:{" "}
                                        <strong className="text-text-main">
                                          {task.assignedBy?.full_name || "—"}
                                        </strong>
                                      </span>
                                      <span
                                        className={`font-mono shrink-0 ${task.isOverdue
                                          ? "text-error font-semibold"
                                          : "text-text-muted"
                                          }`}
                                      >
                                        {dueLabel || "No due date"}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between text-[11px] font-mono text-text-muted pt-1 border-t border-outline-variant/20">
                                      <div className="flex items-center gap-3">
                                        <span className="inline-flex items-center gap-1">
                                          <FaRegCommentDots className="text-[10px]" />
                                          {task.commentsCount}
                                        </span>
                                        <span className="inline-flex items-center gap-1">
                                          <FaPaperclip className="text-[10px]" />
                                          {task.attachmentsCount}
                                        </span>
                                      </div>
                                      <span className="text-brand-orange font-semibold inline-flex items-center gap-1">
                                        <FaEye className="text-[10px]" /> Audit
                                      </span>
                                    </div>
                                  </div>
                                </button>
                              );
                            })
                          ) : (
                            <div className="py-8 px-3 text-center rounded-xl border border-dashed border-outline-variant/40 text-xs text-text-muted">
                              No tasks in {col.label}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                /* LIST AUDIT VIEW */
                <div className="bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/40 shadow-level-2 overflow-hidden divide-y divide-outline-variant/30">
                  {filteredTasks.map((task) => {
                    const stStyle = getTaskStatusStyle(task.status);
                    const priStyle = getTaskPriorityStyle(task.priority);
                    const dueLabel = formatDateTime(task.dueDate);
                    const createdLabel = formatDateOnly(task.createdAt);
                    const updatedLabel = formatRelativeTime(task.updatedAt);
                    const completedLabel = formatDateTime(task.completedAt);

                    return (
                      <div
                        key={task.id}
                        className="p-4 sm:p-5 flex flex-col gap-4 hover:bg-card/30 dark:hover:bg-surface-container-low/60 transition-colors"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-2 py-0.5 rounded bg-brand-orange/15 text-brand-orange font-mono text-xs font-bold">
                                #{task.shortCode}
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold ${stStyle.badgeClass}`}
                              >
                                {task.statusDisplay}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${priStyle.badgeClass}`}
                              >
                                {priStyle.isElevated && (
                                  <FaExclamationTriangle className="text-[9px]" />
                                )}
                                {task.priorityDisplay}
                              </span>
                              {task.isOverdue && (
                                <span className="px-2 py-0.5 rounded bg-error/15 text-error border border-error/30 text-[10px] font-mono font-bold uppercase">
                                  Overdue
                                </span>
                              )}
                              {task.isMine && (
                                <span className="px-2 py-0.5 rounded bg-brand-cyan/15 text-brand-cyan text-[10px] font-mono font-bold uppercase">
                                  Mine
                                </span>
                              )}
                            </div>

                            <h3 className="text-title-md font-bold text-text-main mt-2">
                              {task.title}
                            </h3>
                            <p className="text-body-sm text-text-muted mt-1 leading-relaxed">
                              {task.description ||
                                "No task description recorded."}
                            </p>
                          </div>

                          <SecondaryBtn
                            type="button"
                            onClick={() => setInspectedTask(task)}
                            text="Inspect Audit"
                            icon={<FaEye className="text-xs text-brand-cyan" />}
                            position="left"
                            className="px-3.5 py-1.5 rounded-xl text-xs shrink-0 self-start"
                          />
                        </div>

                        {/* Assignment & Timestamp Audit Grid */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3 rounded-xl bg-surface-container-lowest border border-outline-variant/30">
                          <div>
                            <span className="text-[10px] font-mono uppercase text-text-muted block mb-1.5">
                              Assigned By (Creator)
                            </span>
                            <ActorIdentity
                              actor={task.assignedBy}
                              emptyLabel="System"
                            />
                          </div>

                          <div>
                            <span className="text-[10px] font-mono uppercase text-text-muted block mb-1.5">
                              Assigned To
                            </span>
                            <ActorIdentity
                              actor={task.assignedTo}
                              emptyLabel="Unassigned"
                            />
                          </div>

                          <div className="flex flex-col justify-center gap-1 text-[11px] font-mono text-text-muted">
                            <div>
                              Due:{" "}
                              <strong
                                className={
                                  task.isOverdue
                                    ? "text-error"
                                    : "text-text-main"
                                }
                              >
                                {dueLabel || "No due date"}
                              </strong>
                            </div>
                            <div>
                              Created:{" "}
                              <strong className="text-text-main">
                                {createdLabel || "—"}
                              </strong>{" "}
                              • Updated:{" "}
                              <strong className="text-text-main">
                                {updatedLabel}
                              </strong>
                            </div>
                            <div>
                              {completedLabel ? (
                                <span className="text-brand-emerald font-semibold">
                                  Completed: {completedLabel}
                                </span>
                              ) : (
                                <span>
                                  {task.commentsCount} comments •{" "}
                                  {task.attachmentsCount} attachments
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* RIGHT 4 COLUMNS: SQUAD ROSTER, ACTIVITY TIMELINE & QUICK LINKS */}
            <aside className="xl:col-span-4 flex flex-col gap-6">
              {/* 1. Project Squad Roster */}
              <section className="bg-panel dark:bg-surface-container rounded-2xl p-5 border border-outline-variant/40 shadow-level-2 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FaUsers className="text-brand-orange text-base" />
                    <h2 className="text-title-md font-bold text-text-main">
                      Project Squad ({projectMembers.length})
                    </h2>
                  </div>

                  {isManager && (
                    <button
                      type="button"
                      onClick={handleOpenMemberModal}
                      className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-brand-orange hover:underline cursor-pointer"
                    >
                      <FaPlus className="text-[10px]" />
                      <span>Add</span>
                    </button>
                  )}
                </div>

                {projectMembers.length === 0 ? (
                  <p className="text-xs text-text-muted py-3 text-center">
                    No contributors assigned to this project yet.
                  </p>
                ) : (
                  <div className="flex flex-col gap-3">
                    {projectMembers.map((member) => (
                      <div
                        key={member.membershipId}
                        className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/30 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative shrink-0">
                            <UserAvatar
                              src={member.avatarUrl}
                              name={member.fullName}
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
                            <div className="flex items-center gap-1.5">
                              <p className="text-body-sm font-bold text-text-main truncate">
                                {member.fullName}
                                {member.isSelf ? " (You)" : ""}
                              </p>
                              <span
                                className={`px-1.5 py-0.2 rounded text-[9px] font-mono uppercase font-bold ${member.workspaceRole === "manager"
                                  ? "bg-brand-orange/15 text-brand-orange"
                                  : "bg-brand-cyan/15 text-brand-cyan"
                                  }`}
                              >
                                {member.workspaceRole}
                              </span>
                            </div>
                            <p className="text-xs text-text-muted truncate">
                              {member.jobTitle || member.email}
                            </p>
                            <p className="text-[11px] font-mono text-text-muted mt-0.5">
                              <strong className="text-brand-orange">
                                {member.activeTasksCount}
                              </strong>{" "}
                              active •{" "}
                              <strong className="text-brand-emerald">
                                {member.completedTasksCount}
                              </strong>{" "}
                              completed
                            </p>
                          </div>
                        </div>

                        {isManager && projectMembers.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setContributorToRemove(member)}
                            title={`Remove ${member.fullName} from project`}
                            aria-label={`Remove ${member.fullName} from project`}
                            className="p-1.5 rounded-lg text-text-muted hover:text-error hover:bg-error/10 transition-colors cursor-pointer shrink-0"
                          >
                            <FaUserMinus className="text-xs" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 2. Recent Project Activity Timeline */}
              <section className="bg-panel dark:bg-surface-container rounded-2xl p-5 border border-outline-variant/40 shadow-level-2 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FaHistory className="text-brand-orange text-sm" />
                    <h2 className="text-title-md font-bold text-text-main">
                      Project Activity
                    </h2>
                  </div>
                  <span className="text-xs font-mono text-text-muted">
                    {recentActivities.length} events
                  </span>
                </div>

                {recentActivities.length === 0 ? (
                  <p className="text-xs text-text-muted py-4 text-center">
                    No recorded activity events for this project yet.
                  </p>
                ) : (
                  <div className="flex flex-col gap-3 max-h-80 overflow-y-auto pr-1">
                    {recentActivities.map((ev) => (
                      <div
                        key={ev.id}
                        className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/30 flex items-start gap-2.5"
                      >
                        <div className="relative shrink-0 mt-0.5">
                          <UserAvatar
                            src={ev.actorAvatarUrl}
                            name={ev.actorName}
                            sizeClass="w-7 h-7"
                            ringClass="ring-1 ring-outline-variant/40"
                          />
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-panel dark:border-surface-container ${ev.dotColor}`}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs text-text-main leading-snug">
                            <strong className="font-semibold">
                              {ev.actorName}
                            </strong>{" "}
                            <span className="text-text-muted">{ev.summary}</span>
                          </p>
                          <span
                            title={ev.exactTime || ""}
                            className="text-[11px] font-mono text-text-placeholder mt-1 inline-block"
                          >
                            {ev.time}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 3. Quick Navigation */}
              <section className="bg-panel dark:bg-surface-container rounded-2xl p-5 border border-outline-variant/40 shadow-level-2 flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <FaTerminal className="text-brand-cyan text-sm" />
                  <h2 className="text-title-md font-bold text-text-main">
                    Workspace Navigation
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => navigate(tasksRoute)}
                  className="w-full p-3 rounded-xl bg-surface-container-low hover:bg-card border border-outline-variant/30 flex items-center justify-between text-left transition-colors cursor-pointer group"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-brand-orange/15 text-brand-orange flex items-center justify-center">
                      <FaUserCheck className="text-sm" />
                    </div>
                    <div>
                      <p className="text-body-sm font-semibold text-text-main group-hover:text-brand-orange transition-colors">
                        {tasksCtaLabel}
                      </p>
                      <p className="text-xs text-text-muted">
                        Update statuses, comments &amp; attachments
                      </p>
                    </div>
                  </div>
                  <FaArrowRight className="text-xs text-text-muted group-hover:translate-x-1 transition-transform" />
                </button>

                <button
                  type="button"
                  onClick={() => navigate(`/work-space/${workspaceId}/files`)}
                  className="w-full p-3 rounded-xl bg-surface-container-low hover:bg-card border border-outline-variant/30 flex items-center justify-between text-left transition-colors cursor-pointer group"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-brand-cyan/15 text-brand-cyan flex items-center justify-center">
                      <FaRegFileAlt className="text-sm" />
                    </div>
                    <div>
                      <p className="text-body-sm font-semibold text-text-main group-hover:text-brand-orange transition-colors">
                        Workspace Files
                      </p>
                      <p className="text-xs text-text-muted">
                        Browse shared documents &amp; specs
                      </p>
                    </div>
                  </div>
                  <FaArrowRight className="text-xs text-text-muted group-hover:translate-x-1 transition-transform" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    navigate(`/work-space/${workspaceId}/projects`)
                  }
                  className="w-full p-3 rounded-xl bg-surface-container-low hover:bg-card border border-outline-variant/30 flex items-center justify-between text-left transition-colors cursor-pointer group"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-brand-emerald/15 text-brand-emerald flex items-center justify-center">
                      <FaFolderOpen className="text-sm" />
                    </div>
                    <div>
                      <p className="text-body-sm font-semibold text-text-main group-hover:text-brand-orange transition-colors">
                        All Workspace Projects
                      </p>
                      <p className="text-xs text-text-muted">
                        Switch active project board
                      </p>
                    </div>
                  </div>
                  <FaArrowRight className="text-xs text-text-muted group-hover:translate-x-1 transition-transform" />
                </button>
              </section>
            </aside>
          </div>
        </main>

        {/* =========================================================
            3. READ-ONLY TASK AUDIT MODAL
           ========================================================= */}
        {inspectedTask && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setInspectedTask(null);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-md"
          >
            <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl">
              <div className="px-6 pt-5 pb-4 flex items-start justify-between gap-4 border-b border-outline-variant/30 sticky top-0 bg-panel dark:bg-surface-container z-10">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded bg-brand-orange/15 text-brand-orange font-mono text-xs font-bold">
                      #{inspectedTask.shortCode}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold ${getTaskStatusStyle(inspectedTask.status).badgeClass
                        }`}
                    >
                      {inspectedTask.statusDisplay}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${getTaskPriorityStyle(inspectedTask.priority).badgeClass
                        }`}
                    >
                      {inspectedTask.priorityDisplay}
                    </span>
                    {inspectedTask.isOverdue && (
                      <span className="px-2 py-0.5 rounded bg-error/15 text-error border border-error/30 text-[10px] font-mono font-bold uppercase">
                        Overdue
                      </span>
                    )}
                  </div>
                  <h3 className="text-headline-sm font-bold text-text-main mt-2">
                    {inspectedTask.title}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Close task audit"
                  onClick={() => setInspectedTask(null)}
                  className="text-text-muted hover:text-text-main p-1.5 rounded-lg cursor-pointer shrink-0"
                >
                  <FaTimes />
                </button>
              </div>

              <div className="p-6 flex flex-col gap-5">
                <div>
                  <span className="text-[11px] font-mono uppercase text-text-muted block mb-1.5">
                    Description
                  </span>
                  <p className="text-body-md text-text-main bg-surface-container-lowest p-3.5 rounded-xl border border-outline-variant/30 whitespace-pre-wrap">
                    {inspectedTask.description || "No description provided."}
                  </p>
                </div>

                {/* Assignment Details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/30">
                  <div>
                    <span className="text-[10px] font-mono uppercase text-text-muted block mb-2">
                      Assigned By (Creator)
                    </span>
                    <ActorIdentity
                      actor={inspectedTask.assignedBy}
                      emptyLabel="System"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] font-mono uppercase text-text-muted block mb-2">
                      Assigned To
                    </span>
                    <ActorIdentity
                      actor={inspectedTask.assignedTo}
                      emptyLabel="Unassigned"
                    />
                  </div>
                </div>

                {/* Timeline Details */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                  <div className="p-3 rounded-xl bg-surface-container-lowest border border-outline-variant/30">
                    <span className="text-[10px] uppercase text-text-muted block">
                      Due Date
                    </span>
                    <strong
                      className={`mt-1 block ${inspectedTask.isOverdue ? "text-error" : "text-text-main"
                        }`}
                    >
                      {formatDateTime(inspectedTask.dueDate) || "None"}
                    </strong>
                  </div>
                  <div className="p-3 rounded-xl bg-surface-container-lowest border border-outline-variant/30">
                    <span className="text-[10px] uppercase text-text-muted block">
                      Created At
                    </span>
                    <strong className="mt-1 block text-text-main">
                      {formatDateTime(inspectedTask.createdAt) || "—"}
                    </strong>
                  </div>
                  <div className="p-3 rounded-xl bg-surface-container-lowest border border-outline-variant/30">
                    <span className="text-[10px] uppercase text-text-muted block">
                      Updated At
                    </span>
                    <strong className="mt-1 block text-text-main">
                      {formatDateTime(inspectedTask.updatedAt) || "—"}
                    </strong>
                  </div>
                  <div className="p-3 rounded-xl bg-surface-container-lowest border border-outline-variant/30">
                    <span className="text-[10px] uppercase text-text-muted block">
                      Completed At
                    </span>
                    <strong
                      className={`mt-1 block ${inspectedTask.completedAt
                        ? "text-brand-emerald"
                        : "text-text-muted"
                        }`}
                    >
                      {formatDateTime(inspectedTask.completedAt) || "Pending"}
                    </strong>
                  </div>
                </div>

                {/* Attachments (Read-Only) */}
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <FaPaperclip className="text-xs text-brand-cyan" />
                    <h4 className="text-label-md font-bold text-text-main">
                      Attachments ({inspectedTask.attachmentsCount})
                    </h4>
                  </div>
                  {isAttachmentsLoading ? (
                    <p className="text-xs text-text-muted">
                      Loading attachments...
                    </p>
                  ) : inspectedAttachments.length === 0 ? (
                    <p className="text-xs text-text-muted bg-surface-container-lowest p-3 rounded-xl border border-outline-variant/30">
                      No attachments uploaded to this task.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {inspectedAttachments.map((att) => (
                        <a
                          key={att.id}
                          href={`/api/workspaces/${workspaceId}/projects/${projectId}/tasks/${inspectedTask.id}/attachments/${att.id}/download/`}
                          target="_blank"
                          rel="noreferrer"
                          className="p-3 rounded-xl bg-surface-container-lowest border border-outline-variant/30 hover:border-brand-cyan/50 flex items-center justify-between gap-3 text-xs transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-text-main truncate">
                              {att.original_filename}
                            </p>
                            <p className="text-[11px] text-text-muted font-mono">
                              {formatFileSize(att.size_bytes)} • Uploaded by{" "}
                              {att.uploaded_by_name}
                            </p>
                          </div>
                          <FaDownload className="text-brand-cyan shrink-0" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>

                {/* Comments (Read-Only) */}
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <FaRegCommentDots className="text-xs text-brand-orange" />
                    <h4 className="text-label-md font-bold text-text-main">
                      Comments ({inspectedTask.commentsCount})
                    </h4>
                  </div>
                  {isCommentsLoading ? (
                    <p className="text-xs text-text-muted">
                      Loading comments...
                    </p>
                  ) : inspectedComments.length === 0 ? (
                    <p className="text-xs text-text-muted bg-surface-container-lowest p-3 rounded-xl border border-outline-variant/30">
                      No comments recorded on this task yet.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2 max-h-52 overflow-y-auto pr-1">
                      {inspectedComments.map((comment) => (
                        <div
                          key={comment.id}
                          className="p-3 rounded-xl bg-surface-container-lowest border border-outline-variant/30"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <strong className="text-text-main">
                              {comment.author_name}
                            </strong>
                            <span className="text-[11px] font-mono text-text-muted">
                              {formatRelativeTime(comment.created_at)}
                            </span>
                          </div>
                          <p className="text-body-sm text-text-muted mt-1 whitespace-pre-wrap">
                            {comment.content}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-outline-variant/30 flex items-center justify-between gap-3">
                  <GhostBtn
                    type="button"
                    onClick={() => setInspectedTask(null)}
                    text="Close"
                    className="px-4 py-2 rounded-lg"
                  />
                  <PrimaryBtn
                    type="button"
                    onClick={() => {
                      setInspectedTask(null);
                      navigate(tasksRoute);
                    }}
                    text={tasksCtaLabel}
                    icon={<FaArrowRight className="text-xs" />}
                    position="right"
                    className="px-4 py-2 rounded-lg text-xs"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* =========================================================
            4. MANAGER MODAL: ASSIGN NEW TASK
           ========================================================= */}
        {isAssignModalOpen && isManager && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget && !assignTaskMutation.isPending) {
                setIsAssignModalOpen(false);
              }
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-md"
          >
            <div className="relative w-full max-w-[40vw] bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl overflow-hidden">
              <div className="px-6 pt-6 pb-4 flex items-center justify-between border-b border-outline-variant/30">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-brand-orange/15 border border-brand-orange/30 text-brand-orange flex items-center justify-center">
                    <FaPlus className="text-sm" />
                  </div>
                  <div>
                    <h3 className="text-headline-sm font-bold text-text-main">
                      Assign Task to {projectCode}
                    </h3>
                    <p className="text-body-sm text-text-muted">
                      Create and assign a new task deliverable to this project.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={assignTaskMutation.isPending}
                  onClick={() => setIsAssignModalOpen(false)}
                  className="text-text-muted hover:text-text-main p-1.5 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <FaTimes />
                </button>
              </div>

              <form
                onSubmit={handleAssignSubmit}
                className="p-6 flex flex-col gap-4"
              >
                <div className="flex flex-col gap-1.5">
                  <label className="text-label-md text-text-main">
                    Task Title <span className="text-brand-orange">*</span>
                  </label>
                  <input
                    type="text"
                    name="taskTitle"
                    required
                    maxLength={200}
                    disabled={assignTaskMutation.isPending}
                    value={values.taskTitle}
                    onChange={handleChange}
                    placeholder="e.g. Audit webhook retry instrumentation"
                    className="input-kinetic bg-surface-container-lowest"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-label-md text-text-main">
                    Description
                  </label>
                  <textarea
                    rows={2}
                    name="taskDescription"
                    disabled={assignTaskMutation.isPending}
                    value={values.taskDescription}
                    onChange={handleChange}
                    placeholder="Optional acceptance notes or technical context..."
                    className="w-full p-3 rounded-lg bg-surface-container-lowest border border-outline-variant text-text-main text-body-md focus:border-brand-orange focus:outline-none resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-label-md text-text-main">
                      Assignee
                    </label>
                    <select
                      name="taskAssignee"
                      disabled={assignTaskMutation.isPending}
                      value={values.taskAssignee}
                      onChange={handleChange}
                      className="input-kinetic bg-surface-container-lowest"
                    >
                      <option value="">Unassigned</option>
                      {projectMembers.map((m) => (
                        <option key={m.membershipId} value={m.membershipId}>
                          {m.fullName} ({m.jobTitle || m.workspaceRole})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-label-md text-text-main">
                      Priority Level
                    </label>
                    <select
                      name="taskPriority"
                      disabled={assignTaskMutation.isPending}
                      value={values.taskPriority}
                      onChange={handleChange}
                      className="input-kinetic bg-surface-container-lowest"
                    >
                      <option value="urgent">Urgent</option>
                      <option value="high">High</option>
                      <option value="medium">Medium</option>
                      <option value="low">Low</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-label-md text-text-main">
                      Initial Status
                    </label>
                    <select
                      name="taskStatus"
                      disabled={assignTaskMutation.isPending}
                      value={values.taskStatus}
                      onChange={handleChange}
                      className="input-kinetic bg-surface-container-lowest"
                    >
                      {KANBAN_COLUMNS.map((col) => (
                        <option key={col.id} value={col.id}>
                          {col.label}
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
                      name="taskDue"
                      disabled={assignTaskMutation.isPending}
                      value={values.taskDue}
                      onChange={handleChange}
                      className="input-kinetic bg-surface-container-lowest"
                    />
                  </div>
                </div>

                <div className="pt-4 mt-2 border-t border-outline-variant/30 flex items-center justify-end gap-2.5">
                  <GhostBtn
                    type="button"
                    disabled={assignTaskMutation.isPending}
                    onClick={() => setIsAssignModalOpen(false)}
                    text="Cancel"
                    className="px-4 py-2.5 rounded-lg"
                  />
                  <PrimaryBtn
                    type="submit"
                    disabled={assignTaskMutation.isPending}
                    text={
                      assignTaskMutation.isPending
                        ? "Assigning..."
                        : "Assign Task"
                    }
                    icon={
                      assignTaskMutation.isPending ? (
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

        {/* =========================================================
            5. MANAGER MODAL: ADD CONTRIBUTOR TO PROJECT
           ========================================================= */}
        {isMemberModalOpen && isManager && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget && !addMemberMutation.isPending) {
                setIsMemberModalOpen(false);
              }
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-md"
          >
            <div className="relative w-full max-w-[40vw] bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl overflow-hidden">
              <div className="px-6 pt-6 pb-4 flex items-center justify-between border-b border-outline-variant/30">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-brand-cyan/15 border border-brand-cyan/30 text-brand-cyan flex items-center justify-center">
                    <FaUserPlus className="text-sm" />
                  </div>
                  <div>
                    <h3 className="text-headline-sm font-bold text-text-main">
                      Add Project Contributor
                    </h3>
                    <p className="text-body-sm text-text-muted">
                      Select an active workspace member to join {projectCode}.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={addMemberMutation.isPending}
                  onClick={() => setIsMemberModalOpen(false)}
                  className="text-text-muted hover:text-text-main p-1.5 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <FaTimes />
                </button>
              </div>

              <form
                onSubmit={handleAddMemberSubmit}
                className="p-6 flex flex-col gap-4"
              >
                {availableCandidates.length === 0 ? (
                  <p className="text-body-sm text-text-muted bg-surface-container-lowest p-4 rounded-xl border border-outline-variant/30">
                    Every active member of this workspace is already assigned to{" "}
                    {rawProject.name}.
                  </p>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-label-md text-text-main">
                      Workspace Member
                    </label>
                    <select
                      name="selectedCandidateId"
                      disabled={addMemberMutation.isPending}
                      value={
                        values.selectedCandidateId ||
                        availableCandidates[0]?.membershipId ||
                        ""
                      }
                      onChange={handleChange}
                      className="input-kinetic bg-surface-container-lowest"
                    >
                      {availableCandidates.map((cand) => (
                        <option
                          key={cand.membershipId}
                          value={cand.membershipId}
                        >
                          {cand.fullName} — {cand.jobTitle || cand.role}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="pt-4 mt-2 border-t border-outline-variant/30 flex items-center justify-end gap-2.5">
                  <GhostBtn
                    type="button"
                    disabled={addMemberMutation.isPending}
                    onClick={() => setIsMemberModalOpen(false)}
                    text="Cancel"
                    className="px-4 py-2.5 rounded-lg"
                  />
                  {availableCandidates.length > 0 && (
                    <PrimaryBtn
                      type="submit"
                      disabled={addMemberMutation.isPending}
                      text={
                        addMemberMutation.isPending
                          ? "Adding..."
                          : "Add to Squad"
                      }
                      icon={
                        addMemberMutation.isPending ? (
                          <FaSpinner className="text-xs animate-spin" />
                        ) : (
                          <FaCheck className="text-xs" />
                        )
                      }
                      position="left"
                      className="px-5 py-2.5 rounded-lg disabled:opacity-60"
                    />
                  )}
                </div>
              </form>
            </div>
          </div>
        )}

        {/* =========================================================
            6. MANAGER MODAL: CONFIRM REMOVE CONTRIBUTOR
           ========================================================= */}
        {contributorToRemove && isManager && (
          <div
            onClick={(e) => {
              if (
                e.target === e.currentTarget &&
                !removeMemberMutation.isPending
              ) {
                setContributorToRemove(null);
              }
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-md"
          >
            <div className="w-full max-w-[40vw] bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl p-6 flex flex-col gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-error/15 border border-error/30 text-error flex items-center justify-center shrink-0">
                  <FaExclamationTriangle className="text-base" />
                </div>
                <div>
                  <h3 className="text-headline-sm font-bold text-text-main">
                    Remove Contributor
                  </h3>
                  <p className="text-body-sm text-text-muted mt-1">
                    Remove{" "}
                    <strong className="text-text-main">
                      {contributorToRemove.fullName}
                    </strong>{" "}
                    from {rawProject.name}? Any open tasks assigned to them in
                    this project will be unassigned.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-outline-variant/30">
                <GhostBtn
                  type="button"
                  disabled={removeMemberMutation.isPending}
                  onClick={() => setContributorToRemove(null)}
                  text="Cancel"
                  className="px-4 py-2 rounded-lg"
                />
                <button
                  type="button"
                  disabled={removeMemberMutation.isPending}
                  onClick={() =>
                    removeMemberMutation.mutate(
                      contributorToRemove.membershipId
                    )
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-error hover:brightness-110 text-white text-label-md font-semibold transition-all cursor-pointer disabled:opacity-60"
                >
                  {removeMemberMutation.isPending && (
                    <FaSpinner className="text-xs animate-spin" />
                  )}
                  <span>
                    {removeMemberMutation.isPending
                      ? "Removing..."
                      : "Remove Contributor"}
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

export default ProjectDetails;
