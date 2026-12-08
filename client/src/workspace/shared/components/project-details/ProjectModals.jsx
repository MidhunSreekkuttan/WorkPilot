import { memo, useState } from "react";
import {
  FaArrowRight,
  FaCheck,
  FaDownload,
  FaExclamationTriangle,
  FaFolderOpen,
  FaLock,
  FaPaperclip,
  FaPen,
  FaPlus,
  FaRegCommentDots,
  FaSpinner,
  FaTimes,
  FaUserPlus,
} from "react-icons/fa";
import { toast } from "react-toastify";
import {
  TASK_LOCKED_TOOLTIP,
  canUserUpdateTaskStatus,
  getTaskLockedTooltip,
  getTaskSelectOptions,
  isTaskStatusLocked,
} from "../../../../configs/taskHelpers";
import { downloadAuthorizedFile } from "../../../../configs/AxiosInstance";
import { GhostBtn, PrimaryBtn } from "../../../../configs/UseBtn";
import { InspectorListSkeleton } from "../WorkspaceLoaders";
import { ActorIdentity } from "./ProjectSharedUI";
import {
  KANBAN_COLUMNS,
  PROJECT_STATUS_OPTIONS,
  formatDateTime,
  formatFileSize,
  formatRelativeTime,
  getTaskPriorityStyle,
  getTaskStatusStyle,
} from "./projectDetailsHelpers";

export const InspectTaskModal = memo(
  ({
    inspectedTask,
    workspaceId,
    projectId,
    tasksCtaLabel,
    isManager = false,
    projectMembers = [],
    isUpdatingAssignee = false,
    isUpdatingStatus = false,
    onChangeAssignee,
    onChangeTaskStatus,
    inspectedAttachments,
    inspectedComments,
    isAttachmentsLoading,
    isCommentsLoading,
    onClose,
    onNavigateTasks,
  }) => {
    if (!inspectedTask) return null;

    const canEditTaskStatus =
      Boolean(onChangeTaskStatus) && (isManager || inspectedTask.isMine);
    const isStatusLocked = isTaskStatusLocked(inspectedTask, isManager);
    const lockedTooltip =
      getTaskLockedTooltip(inspectedTask, isManager) || TASK_LOCKED_TOOLTIP;
    const canModifyStatus =
      canEditTaskStatus && canUserUpdateTaskStatus(inspectedTask, isManager);
    const statusOptions = getTaskSelectOptions(
      inspectedTask.status,
      isManager
    );
    const isManagerReview =
      isManager && canEditTaskStatus && inspectedTask.status === "in_review";

    return (
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2.5 sm:p-6 bg-background/80 backdrop-blur-md"
      >
        <div className="relative w-full max-w-3xl max-h-[90dvh] flex flex-col overflow-hidden bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl">
          <div className="shrink-0 px-5 sm:px-6 pt-5 pb-4 flex items-start justify-between gap-4 border-b border-outline-variant/30 bg-panel dark:bg-surface-container z-10">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2 py-0.5 rounded bg-brand-orange/15 text-brand-orange font-mono text-xs font-bold">
                  #{inspectedTask.shortCode}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold ${
                    getTaskStatusStyle(inspectedTask.status).badgeClass
                  }`}
                >
                  {inspectedTask.statusDisplay}
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                    getTaskPriorityStyle(inspectedTask.priority).badgeClass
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
              onClick={onClose}
              className="text-text-muted hover:text-text-main p-2 rounded-lg cursor-pointer shrink-0"
            >
              <FaTimes />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 sm:p-6 flex flex-col gap-5">
            <div>
              <span className="text-[11px] font-mono uppercase text-text-muted block mb-1.5">
                Description
              </span>
              <p className="text-body-md text-text-main bg-surface-container-lowest p-3.5 rounded-xl border border-outline-variant/30 whitespace-pre-wrap">
                {inspectedTask.description || "No description provided."}
              </p>
            </div>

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
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[10px] font-mono uppercase text-text-muted">
                    Assigned To
                  </span>
                  {isUpdatingAssignee && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono text-brand-orange">
                      <FaSpinner className="animate-spin text-[9px]" />
                      Updating...
                    </span>
                  )}
                </div>
                <ActorIdentity
                  actor={inspectedTask.assignedTo}
                  emptyLabel="Unassigned"
                />
                {isManager && onChangeAssignee && (
                  <select
                    aria-label="Change task assignee"
                    disabled={isUpdatingAssignee}
                    value={inspectedTask.assignedTo?.membership_id || ""}
                    onChange={(e) =>
                      onChangeAssignee(inspectedTask.id, e.target.value || null)
                    }
                    className="input-kinetic mt-2.5 py-1.5 text-xs bg-panel dark:bg-surface-container disabled:opacity-60"
                  >
                    <option value="">Unassigned</option>
                    {projectMembers.map((m) => (
                      <option key={m.membershipId} value={m.membershipId}>
                        {m.fullName} ({m.jobTitle || m.workspaceRole})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {canEditTaskStatus && (
                <div className="sm:col-span-2 pt-3 border-t border-outline-variant/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[10px] font-mono uppercase text-text-muted">
                      Workflow Status Control
                    </span>
                    {isStatusLocked && (
                      <span
                        className={`text-[11px] font-mono inline-flex items-center gap-1.5 ${
                          inspectedTask.status === "in_review"
                            ? "text-brand-cyan"
                            : "text-brand-emerald"
                        }`}
                      >
                        <FaLock className="text-[9px]" />
                        {lockedTooltip}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {isManagerReview && (
                      <button
                        type="button"
                        disabled={isUpdatingStatus}
                        onClick={() =>
                          onChangeTaskStatus(inspectedTask, "completed")
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-emerald/15 hover:bg-brand-emerald text-brand-emerald hover:text-white border border-brand-emerald/30 text-xs font-mono font-semibold transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <FaCheck className="text-[10px]" />
                        <span>Approve &amp; Complete</span>
                      </button>
                    )}
                    <select
                      aria-label={`Change status for ${inspectedTask.title}`}
                      disabled={isUpdatingStatus || !canModifyStatus}
                      title={isStatusLocked ? lockedTooltip : undefined}
                      value={inspectedTask.status}
                      onChange={(e) =>
                        onChangeTaskStatus(inspectedTask, e.target.value)
                      }
                      className="input-kinetic py-1.5 text-xs font-mono bg-panel dark:bg-surface-container disabled:opacity-60 disabled:cursor-not-allowed w-auto min-w-[160px]"
                    >
                      {statusOptions.map((st) => (
                        <option
                          key={st.id}
                          value={st.id}
                          disabled={st.disabled}
                        >
                          {st.label}
                        </option>
                      ))}
                    </select>
                    {isUpdatingStatus && (
                      <FaSpinner className="text-xs text-brand-orange animate-spin" />
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
              <div className="p-3 rounded-xl bg-surface-container-lowest border border-outline-variant/30">
                <span className="text-[10px] uppercase text-text-muted block">
                  Due Date
                </span>
                <strong
                  className={`mt-1 block ${
                    inspectedTask.isOverdue ? "text-error" : "text-text-main"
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
                  className={`mt-1 block ${
                    inspectedTask.completedAt
                      ? "text-brand-emerald"
                      : "text-text-muted"
                  }`}
                >
                  {formatDateTime(inspectedTask.completedAt) || "Pending"}
                </strong>
              </div>
            </div>

            <div>
              <div className="flex items-center gap-2 mb-2">
                <FaPaperclip className="text-xs text-brand-cyan" />
                <h4 className="text-label-md font-bold text-text-main">
                  Attachments ({inspectedTask.attachmentsCount})
                </h4>
              </div>
              {isAttachmentsLoading ? (
                <InspectorListSkeleton
                  count={2}
                  label="Loading attachments..."
                />
              ) : inspectedAttachments.length === 0 ? (
                <p className="text-xs text-text-muted bg-surface-container-lowest p-3 rounded-xl border border-outline-variant/30">
                  No attachments uploaded to this task.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {inspectedAttachments.map((att) => (
                    <button
                      key={att.id}
                      type="button"
                      onClick={async () => {
                        try {
                          await downloadAuthorizedFile(
                            `/workspaces/${workspaceId}/projects/${projectId}/tasks/${inspectedTask.id}/attachments/${att.id}/download/`,
                            att.original_filename
                          );
                        } catch {
                          toast.error("Failed to download attachment.");
                        }
                      }}
                      className="w-full text-left p-3 rounded-xl bg-surface-container-lowest border border-outline-variant/30 hover:border-brand-cyan/50 flex items-center justify-between gap-3 text-xs transition-colors cursor-pointer"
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
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center gap-2 mb-2">
                <FaRegCommentDots className="text-xs text-brand-orange" />
                <h4 className="text-label-md font-bold text-text-main">
                  Comments ({inspectedTask.commentsCount})
                </h4>
              </div>
              {isCommentsLoading ? (
                <InspectorListSkeleton count={2} label="Loading comments..." />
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

            </div>

            <div className="shrink-0 px-5 sm:px-6 py-4 border-t border-outline-variant/30 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 bg-panel/95 dark:bg-surface-container">
              <GhostBtn
                type="button"
                onClick={onClose}
                text="Close"
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg justify-center"
              />
              <PrimaryBtn
                type="button"
                onClick={onNavigateTasks}
                text={tasksCtaLabel}
                icon={<FaArrowRight className="text-xs" />}
                position="right"
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg text-xs justify-center"
              />
            </div>
        </div>
      </div>
    );
  }
);

InspectTaskModal.displayName = "InspectTaskModal";

export const AssignProjectTaskModal = memo(
  ({ projectCode, projectMembers, isPending, onClose, onAssign }) => {
    const [taskTitle, setTaskTitle] = useState("");
    const [taskDescription, setTaskDescription] = useState("");
    const [taskAssignee, setTaskAssignee] = useState(
      () => projectMembers[0]?.membershipId || ""
    );
    const [taskPriority, setTaskPriority] = useState("high");
    const [taskStatus, setTaskStatus] = useState("todo");
    const [taskDue, setTaskDue] = useState("");

    const handleSubmit = (e) => {
      e.preventDefault();
      if (isPending) return;
      const trimmedTitle = taskTitle.trim();
      if (!trimmedTitle) {
        toast.error("Task title cannot be empty.");
        return;
      }

      let dueIso = null;
      if (taskDue) {
        const parsedDue = new Date(taskDue);
        if (!Number.isNaN(parsedDue.getTime())) {
          dueIso = parsedDue.toISOString();
        }
      }

      onAssign({
        title: trimmedTitle,
        description: taskDescription.trim(),
        assigned_to_id: taskAssignee || null,
        priority: taskPriority,
        status: taskStatus,
        due_date: dueIso,
      });
    };

    return (
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget && !isPending) onClose();
        }}
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2.5 sm:p-6 bg-background/80 backdrop-blur-md"
      >
        <div className="relative w-full max-w-lg max-h-[90dvh] flex flex-col bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl overflow-hidden">
          <div className="shrink-0 px-5 sm:px-6 pt-5 pb-4 flex items-center justify-between gap-3 border-b border-outline-variant/30">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-brand-orange/15 border border-brand-orange/30 text-brand-orange flex items-center justify-center shrink-0">
                <FaPlus className="text-sm" />
              </div>
              <div className="min-w-0">
                <h3 className="text-headline-sm font-bold text-text-main">
                  Assign Task to {projectCode}
                </h3>
                <p className="text-body-sm text-text-muted truncate">
                  Create and assign a new task deliverable to this project.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={isPending}
              onClick={onClose}
              className="text-text-muted hover:text-text-main p-2 rounded-lg cursor-pointer disabled:opacity-50 shrink-0"
            >
              <FaTimes />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 sm:p-6 flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-label-md text-text-main">
                Task Title <span className="text-brand-orange">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={200}
                disabled={isPending}
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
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
                disabled={isPending}
                value={taskDescription}
                onChange={(e) => setTaskDescription(e.target.value)}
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
                  disabled={isPending}
                  value={taskAssignee}
                  onChange={(e) => setTaskAssignee(e.target.value)}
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
                  disabled={isPending}
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value)}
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
                  disabled={isPending}
                  value={taskStatus}
                  onChange={(e) => setTaskStatus(e.target.value)}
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
                  disabled={isPending}
                  value={taskDue}
                  onChange={(e) => setTaskDue(e.target.value)}
                  className="input-kinetic bg-surface-container-lowest"
                />
              </div>
            </div>

            </div>

            <div className="shrink-0 px-5 sm:px-6 py-4 border-t border-outline-variant/30 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2.5 bg-panel/95 dark:bg-surface-container">
              <GhostBtn
                type="button"
                disabled={isPending}
                onClick={onClose}
                text="Cancel"
                className="px-4 py-2.5 rounded-lg justify-center"
              />
              <PrimaryBtn
                type="submit"
                disabled={isPending}
                text={isPending ? "Assigning..." : "Assign Task"}
                icon={
                  isPending ? (
                    <FaSpinner className="text-xs animate-spin" />
                  ) : (
                    <FaCheck className="text-xs" />
                  )
                }
                position="left"
                className="px-5 py-2.5 rounded-lg justify-center disabled:opacity-60"
              />
            </div>
          </form>
        </div>
      </div>
    );
  }
);

AssignProjectTaskModal.displayName = "AssignProjectTaskModal";

export const AddContributorModal = memo(
  ({
    projectCode,
    projectName,
    availableCandidates,
    isPending,
    onClose,
    onAddMember,
  }) => {
    const [selectedCandidateId, setSelectedCandidateId] = useState(
      () => availableCandidates[0]?.membershipId || ""
    );

    const handleSubmit = (e) => {
      e.preventDefault();
      if (isPending) return;
      const targetId =
        selectedCandidateId || availableCandidates[0]?.membershipId;
      if (!targetId) {
        toast.info("All active workspace members are already on this project.");
        return;
      }
      onAddMember(targetId);
    };

    return (
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget && !isPending) onClose();
        }}
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2.5 sm:p-6 bg-background/80 backdrop-blur-md"
      >
        <div className="relative w-full max-w-md max-h-[90dvh] flex flex-col bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl overflow-hidden">
          <div className="shrink-0 px-5 sm:px-6 pt-5 pb-4 flex items-center justify-between gap-3 border-b border-outline-variant/30">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-brand-cyan/15 border border-brand-cyan/30 text-brand-cyan flex items-center justify-center shrink-0">
                <FaUserPlus className="text-sm" />
              </div>
              <div className="min-w-0">
                <h3 className="text-headline-sm font-bold text-text-main">
                  Add Project Contributor
                </h3>
                <p className="text-body-sm text-text-muted truncate">
                  Select an active workspace member to join {projectCode}.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={isPending}
              onClick={onClose}
              className="text-text-muted hover:text-text-main p-2 rounded-lg cursor-pointer disabled:opacity-50 shrink-0"
            >
              <FaTimes />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 sm:p-6 flex flex-col gap-4">
              {availableCandidates.length === 0 ? (
                <p className="text-body-sm text-text-muted bg-surface-container-lowest p-4 rounded-xl border border-outline-variant/30">
                  Every active member of this workspace is already assigned to{" "}
                  {projectName}.
                </p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <label className="text-label-md text-text-main">
                    Workspace Member
                  </label>
                  <select
                    disabled={isPending}
                    value={
                      selectedCandidateId ||
                      availableCandidates[0]?.membershipId ||
                      ""
                    }
                    onChange={(e) => setSelectedCandidateId(e.target.value)}
                    className="input-kinetic bg-surface-container-lowest"
                  >
                    {availableCandidates.map((cand) => (
                      <option key={cand.membershipId} value={cand.membershipId}>
                        {cand.fullName} — {cand.jobTitle || cand.role}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="shrink-0 px-5 sm:px-6 py-4 border-t border-outline-variant/30 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2.5 bg-panel/95 dark:bg-surface-container">
              <GhostBtn
                type="button"
                disabled={isPending}
                onClick={onClose}
                text="Cancel"
                className="px-4 py-2.5 rounded-lg justify-center"
              />
              {availableCandidates.length > 0 && (
                <PrimaryBtn
                  type="submit"
                  disabled={isPending}
                  text={isPending ? "Adding..." : "Add to Squad"}
                  icon={
                    isPending ? (
                      <FaSpinner className="text-xs animate-spin" />
                    ) : (
                      <FaCheck className="text-xs" />
                    )
                  }
                  position="left"
                  className="px-5 py-2.5 rounded-lg justify-center disabled:opacity-60"
                />
              )}
            </div>
          </form>
        </div>
      </div>
    );
  }
);

AddContributorModal.displayName = "AddContributorModal";

export const RemoveContributorConfirmModal = memo(
  ({ contributor, projectName, isPending, onClose, onConfirm }) => {
    if (!contributor) return null;

    return (
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget && !isPending) onClose();
        }}
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2.5 sm:p-6 bg-background/80 backdrop-blur-md"
      >
        <div className="w-full max-w-md max-h-[90dvh] flex flex-col overflow-hidden bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl">
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 sm:p-6 flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-error/15 border border-error/30 text-error flex items-center justify-center shrink-0">
              <FaExclamationTriangle className="text-base" />
            </div>
            <div className="min-w-0">
              <h3 className="text-headline-sm font-bold text-text-main">
                Remove Contributor
              </h3>
              <p className="text-body-sm text-text-muted mt-1 break-words">
                Remove{" "}
                <strong className="text-text-main">
                  {contributor.fullName}
                </strong>{" "}
                from {projectName}? Any open tasks assigned to them in this
                project will be unassigned.
              </p>
            </div>
          </div>

          <div className="shrink-0 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2 px-5 sm:px-6 py-4 border-t border-outline-variant/30 bg-panel/95 dark:bg-surface-container">
            <GhostBtn
              type="button"
              disabled={isPending}
              onClick={onClose}
              text="Cancel"
              className="px-4 py-2.5 sm:py-2 rounded-lg justify-center"
            />
            <button
              type="button"
              disabled={isPending}
              onClick={() => onConfirm(contributor.membershipId)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-lg bg-error hover:brightness-110 text-white text-label-md font-semibold transition-all cursor-pointer disabled:opacity-60"
            >
              {isPending && <FaSpinner className="text-xs animate-spin" />}
              <span>
                {isPending ? "Removing..." : "Remove Contributor"}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }
);

RemoveContributorConfirmModal.displayName = "RemoveContributorConfirmModal";

export const EditProjectModal = memo(
  ({ project, isPending, onClose, onSave }) => {
    const [name, setName] = useState(() => project?.name || "");
    const [description, setDescription] = useState(
      () => project?.description || ""
    );
    const [projectStatus, setProjectStatus] = useState(
      () => project?.status || "active"
    );
    const [startDate, setStartDate] = useState(
      () => project?.start_date || ""
    );
    const [dueDate, setDueDate] = useState(() => project?.due_date || "");

    const handleSubmit = (e) => {
      e.preventDefault();
      if (isPending) return;
      const trimmedName = name.trim();
      if (!trimmedName) {
        toast.error("Project name cannot be empty.");
        return;
      }
      if (startDate && dueDate && dueDate < startDate) {
        toast.error("Due date cannot be earlier than start date.");
        return;
      }

      onSave({
        name: trimmedName,
        description: description.trim(),
        status: projectStatus,
        start_date: startDate || null,
        due_date: dueDate || null,
      });
    };

    return (
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget && !isPending) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-project-modal-title"
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2.5 sm:p-6 bg-background/80 backdrop-blur-md"
      >
        <div className="relative w-full max-w-lg max-h-[90dvh] flex flex-col bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl overflow-hidden">
          <div className="shrink-0 px-5 sm:px-6 pt-5 pb-4 flex items-center justify-between gap-3 border-b border-outline-variant/30">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-brand-cyan/15 border border-brand-cyan/30 text-brand-cyan flex items-center justify-center shrink-0">
                <FaFolderOpen className="text-sm" />
              </div>
              <div className="min-w-0">
                <h3
                  id="edit-project-modal-title"
                  className="text-headline-sm font-bold text-text-main"
                >
                  Edit Project Details
                </h3>
                <p className="text-body-sm text-text-muted truncate">
                  Update project lifecycle status, timeline, and scope.
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Close edit project dialog"
              disabled={isPending}
              onClick={onClose}
              className="text-text-muted hover:text-text-main p-2 rounded-lg cursor-pointer disabled:opacity-50 shrink-0"
            >
              <FaTimes />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 sm:p-6 flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-label-md text-text-main">
                Project Name <span className="text-brand-orange">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={150}
                disabled={isPending}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="input-kinetic bg-surface-container-lowest"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-label-md text-text-main">
                Project Status
              </label>
              <select
                aria-label="Edit project status"
                disabled={isPending}
                value={projectStatus}
                onChange={(e) => setProjectStatus(e.target.value)}
                className="input-kinetic bg-surface-container-lowest"
              >
                {PROJECT_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="flex flex-col gap-1.5">
                <label className="text-label-md text-text-main">
                  Start Date
                </label>
                <input
                  type="date"
                  disabled={isPending}
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="input-kinetic bg-surface-container-lowest"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-label-md text-text-main">
                  Target Due Date
                </label>
                <input
                  type="date"
                  disabled={isPending}
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="input-kinetic bg-surface-container-lowest"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-label-md text-text-main">
                Scope Summary
              </label>
              <textarea
                rows={3}
                disabled={isPending}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe key deliverables and project goals..."
                className="w-full p-3 rounded-lg bg-surface-container-lowest border border-outline-variant text-text-main text-body-md focus:border-brand-orange focus:outline-none resize-none"
              />
            </div>

            </div>

            <div className="shrink-0 px-5 sm:px-6 py-4 border-t border-outline-variant/30 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2.5 bg-panel/95 dark:bg-surface-container">
              <GhostBtn
                type="button"
                disabled={isPending}
                onClick={onClose}
                text="Cancel"
                className="px-4 py-2.5 rounded-lg justify-center"
              />
              <PrimaryBtn
                type="submit"
                disabled={isPending}
                text={isPending ? "Saving..." : "Save Changes"}
                icon={
                  isPending ? (
                    <FaSpinner className="text-xs animate-spin" />
                  ) : (
                    <FaPen className="text-xs" />
                  )
                }
                position="left"
                className="px-5 py-2.5 rounded-lg justify-center disabled:opacity-60"
              />
            </div>
          </form>
        </div>
      </div>
    );
  }
);

EditProjectModal.displayName = "EditProjectModal";