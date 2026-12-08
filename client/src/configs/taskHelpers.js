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

export const TASK_STATUS_COLUMNS = [
  { id: "todo", label: "To Do" },
  { id: "in_progress", label: "In Progress" },
  { id: "in_review", label: "In Review" },
  { id: "blocked", label: "Blocked" },
  { id: "completed", label: "Completed" },
];

export const TASK_PRIORITY_OPTIONS = [
  { id: "urgent", label: "Urgent" },
  { id: "high", label: "High" },
  { id: "medium", label: "Medium" },
  { id: "low", label: "Low" },
];

export const MANAGER_ONLY_TASK_STATUSES = new Set(["in_review", "blocked"]);
export const LOCKED_MEMBER_TASK_STATUSES = new Set(["in_review", "completed"]);
export const MEMBER_ALLOWED_TASK_STATUS_IDS = new Set([
  "todo",
  "in_progress",
  "completed",
]);
export const TASK_LOCKED_TOOLTIP =
  "Status locked — only a manager can update tasks in review or completed";
export const TASK_IN_REVIEW_LOCKED_TOOLTIP =
  "Pending Manager Review — awaiting manager approval";
export const TASK_COMPLETED_LOCKED_TOOLTIP =
  "Completed — approved by manager";
export const TASK_COMPLETE_CONFIRM_MESSAGE =
  "Submit this task as complete? It will be sent to your manager for review and locked until approved.";
export const TASK_SUBMITTED_FOR_REVIEW_TOAST = "Submitted for manager review";

export const getTaskLockedTooltip = (taskOrStatus, isManager = false) => {
  if (isManager) return "";
  const status =
    typeof taskOrStatus === "string" ? taskOrStatus : taskOrStatus?.status;
  if (status === "in_review") return TASK_IN_REVIEW_LOCKED_TOOLTIP;
  if (status === "completed") return TASK_COMPLETED_LOCKED_TOOLTIP;
  return "";
};

export const isTaskStatusLocked = (taskOrStatus, isManager = false) => {
  if (isManager) return false;
  const status =
    typeof taskOrStatus === "string" ? taskOrStatus : taskOrStatus?.status;
  return LOCKED_MEMBER_TASK_STATUSES.has(status);
};

export const isTaskCompletedLocked = isTaskStatusLocked;

export const canUserUpdateTaskStatus = (taskOrStatus, isManager = false) => {
  if (isManager) return true;
  if (!taskOrStatus) return false;

  const status =
    typeof taskOrStatus === "string" ? taskOrStatus : taskOrStatus?.status;

  if (
    typeof taskOrStatus === "object" &&
    taskOrStatus !== null &&
    "isMine" in taskOrStatus &&
    !taskOrStatus.isMine
  ) {
    return false;
  }

  return !LOCKED_MEMBER_TASK_STATUSES.has(status);
};

export const resolveEffectiveTaskStatus = (
  requestedStatus,
  isManager = true
) => (!isManager && requestedStatus === "completed" ? "in_review" : requestedStatus);

export const getAllowedTaskStatuses = (currentStatus, isManager = false) => {
  if (isManager) return TASK_STATUS_COLUMNS;
  if (LOCKED_MEMBER_TASK_STATUSES.has(currentStatus)) return [];
  return [
    { id: "todo", label: "To Do" },
    { id: "in_progress", label: "In Progress" },
    { id: "completed", label: "Submit Complete" },
  ];
};

export const getTaskSelectOptions = (currentStatus, isManager = false) => {
  if (isManager) {
    return TASK_STATUS_COLUMNS.map((st) => ({ ...st, disabled: false }));
  }

  if (currentStatus === "completed") {
    return [{ id: "completed", label: "Completed (Approved)", disabled: true }];
  }

  if (currentStatus === "in_review") {
    return [
      { id: "in_review", label: "Pending Manager Review", disabled: true },
    ];
  }

  const allowedOptions = getAllowedTaskStatuses(currentStatus, false).map(
    (st) => ({
      ...st,
      disabled: false,
    })
  );

  if (currentStatus && !MEMBER_ALLOWED_TASK_STATUS_IDS.has(currentStatus)) {
    const currentMeta = TASK_STATUS_COLUMNS.find(
      (st) => st.id === currentStatus
    );
    if (currentMeta) {
      return [{ ...currentMeta, disabled: true }, ...allowedOptions];
    }
  }

  return allowedOptions;
};

export const requiresTaskCompletionConfirm = (
  targetStatus,
  isManager = false
) => !isManager && targetStatus === "completed";

export const getNextCycleStatus = (status, isManager = true) => {
  if (!isManager) {
    switch (status) {
      case "todo":
      case "blocked":
        return "in_progress";
      case "in_progress":
        return "completed";
      case "in_review":
      case "completed":
        return null;
      default:
        return "in_progress";
    }
  }

  switch (status) {
    case "todo":
    case "blocked":
      return "in_progress";
    case "in_progress":
      return "in_review";
    case "in_review":
      return "completed";
    case "completed":
      return "in_progress";
    default:
      return "in_progress";
  }
};

export const getNextStatusActionLabel = (status, isManager = true) => {
  if (!isManager) {
    switch (status) {
      case "todo":
        return "Start Task →";
      case "blocked":
        return "Resume Task →";
      case "in_progress":
        return "Submit Complete ✓";
      case "in_review":
        return "Pending Review";
      case "completed":
        return "Approved ✓";
      default:
        return "Advance →";
    }
  }

  switch (status) {
    case "todo":
      return "Start Task →";
    case "blocked":
      return "Resume Task →";
    case "in_progress":
      return "Submit for Review →";
    case "in_review":
      return "Approve & Complete ✓";
    case "completed":
      return "Reopen Task ↺";
    default:
      return "Advance →";
  }
};

export const formatDateOnly = (dateValue) => {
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

export const formatDateTime = (dateValue) => {
  if (!dateValue) return null;
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return null;
  return DATETIME_FORMATTER.format(parsed);
};

export const toDateTimeLocalValue = (dateValue) => {
  if (!dateValue) return "";
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(
    parsed.getDate()
  )}T${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
};

export const toUtcIsoOrNull = (dateValue) => {
  if (!dateValue) return null;
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
};

export const formatRelativeTime = (dateValue) => {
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

export const formatFileSize = (sizeBytes) => {
  const bytes = Number(sizeBytes) || 0;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const getInitials = (name) => {
  if (!name) return "?";
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return (parts[0] || "?").slice(0, 2).toUpperCase();
};

export const getActorRoleLabel = (actor) => {
  if (!actor) return "";
  if (actor.job_title) return actor.job_title;
  if (actor.workspace_role === "manager") return "Workspace Manager";
  if (actor.workspace_role === "member") return "Workspace Member";
  return actor.email || "";
};

export const getTaskStatusStyle = (status) => {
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

export const getTaskPriorityStyle = (priority) => {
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

export const adaptTaskRecord = (t) => ({
  id: String(t.id),
  shortCode:
    t.short_code ||
    `WP-${String(t.id).split("-")[0].slice(0, 6).toUpperCase()}`,
  projectId: String(t.project),
  projectCode:
    t.project_code ||
    `PRJ-${String(t.project || "").split("-")[0].slice(0, 4).toUpperCase()}`,
  projectName: t.project_name || "Project",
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
  dueDate: t.due_date || null,
  createdAt: t.created_at || null,
  updatedAt: t.updated_at || null,
  completedAt: t.completed_at || null,
  isMine: Boolean(t.is_mine),
  isOverdue: Boolean(t.is_overdue),
  attachmentsCount: Number(t.attachments_count) || 0,
  commentsCount: Number(t.comments_count) || 0,
});

export const getTaskInvalidationKeys = (
  workspaceId,
  projectId = null,
  options = {}
) => {
  const wId = String(workspaceId);
  const { taskId = null, includeNotifications = false } = options;

  const keys = [
    ["workspace-tasks", wId],
    ["my-tasks", wId],
    ["workspace-overview", wId],
    ["workspace-detail", wId],
    ["workspace-projects", wId],
    ["workspace"],
    ["workspace-dashboard"],
    ["dashboard"],
  ];

  if (projectId) {
    const pId = String(projectId);
    keys.push(["project-details", wId, pId], ["project-tasks", wId, pId]);
    if (taskId) {
      const tId = String(taskId);
      keys.push(
        ["task-comments", wId, pId, tId],
        ["task-attachments", wId, pId, tId]
      );
    }
  } else {
    keys.push(["project-details", wId], ["project-tasks", wId]);
    if (taskId) {
      keys.push(["task-comments", wId], ["task-attachments", wId]);
    }
  }

  if (includeNotifications) {
    keys.push(["notifications-unread-count"], ["notifications-feed"]);
  }

  return keys;
};

export const invalidateAllTaskQueries = async (
  queryClient,
  workspaceId,
  projectId = null,
  options = {}
) => {
  const { refetchType = "active", ...keyOptions } = options;
  const keys = getTaskInvalidationKeys(workspaceId, projectId, keyOptions);
  await Promise.all(
    keys.map((queryKey) =>
      queryClient.invalidateQueries({ queryKey, refetchType })
    )
  );
};