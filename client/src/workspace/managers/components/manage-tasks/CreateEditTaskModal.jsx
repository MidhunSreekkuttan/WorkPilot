import { memo, useState } from "react";
import {
  FaCheck,
  FaExclamationTriangle,
  FaFolderOpen,
  FaPlus,
  FaSpinner,
  FaTimes,
  FaTrashAlt,
} from "react-icons/fa";
import { toast } from "react-toastify";
import {
  TASK_PRIORITY_OPTIONS,
  TASK_STATUS_COLUMNS,
  formatDateTime,
  getTaskStatusStyle,
  toDateTimeLocalValue,
  toUtcIsoOrNull,
} from "../../../../configs/taskHelpers";
import { GhostBtn, PrimaryBtn, SecondaryBtn } from "../../../../configs/UseBtn";
import {
  ActorIdentity,
  TaskDiscussionAndFiles,
} from "../../../shared/components/TaskInspectorSections";

export const CreateTaskModal = memo(
  ({ workspaceProjects, isPending, onClose, onCreate }) => {
    const firstProj = workspaceProjects[0] || null;
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [projectId, setProjectId] = useState(() => firstProj?.id || "");
    const [assigneeId, setAssigneeId] = useState(
      () => firstProj?.members[0]?.membershipId || ""
    );
    const [priority, setPriority] = useState("high");
    const [status, setStatus] = useState("todo");
    const [dueDate, setDueDate] = useState("");

    const activeProject =
      workspaceProjects.find((p) => p.id === projectId) || firstProj;
    const createModalMembers = activeProject?.members || [];

    const handleProjectSelectChange = (e) => {
      const nextProjId = e.target.value;
      setProjectId(nextProjId);
      const nextProject = workspaceProjects.find((p) => p.id === nextProjId);
      const currentValid = nextProject?.members.some(
        (m) => m.membershipId === assigneeId
      );
      if (!currentValid) {
        setAssigneeId(nextProject?.members[0]?.membershipId || "");
      }
    };

    const handleSubmit = (e) => {
      e.preventDefault();
      if (isPending) return;
      const trimmedTitle = title.trim();
      const targetProjectId = projectId || firstProj?.id;
      if (!trimmedTitle || !targetProjectId) {
        toast.error("Task title and project are required.");
        return;
      }

      onCreate({
        projectId: targetProjectId,
        payload: {
          title: trimmedTitle,
          description: description.trim(),
          assigned_to_id: assigneeId || null,
          priority,
          status,
          due_date: toUtcIsoOrNull(dueDate),
        },
      });
    };

    return (
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget && !isPending) {
            onClose();
          }
        }}
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2.5 sm:p-6 bg-background/80 backdrop-blur-md"
      >
        <div className="relative w-full max-w-lg max-h-[90dvh] flex flex-col bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl overflow-hidden">
          <div className="shrink-0 px-5 sm:px-6 pt-5 pb-4 flex items-center justify-between gap-3 border-b border-outline-variant/30">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-brand-orange/15 border border-brand-orange/30 text-brand-orange flex items-center justify-center shrink-0">
                <FaPlus className="text-base" />
              </div>
              <div className="min-w-0">
                <h3 className="text-headline-sm text-text-main font-bold">
                  Create &amp; Assign Task
                </h3>
                <p className="text-body-sm text-text-muted truncate">
                  Dispatch a deliverable to a workspace project squad.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={isPending}
              onClick={onClose}
              className="text-text-muted hover:text-text-main p-2 rounded-lg cursor-pointer shrink-0"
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
                value={title}
                onChange={(e) => setTitle(e.target.value)}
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
                disabled={isPending}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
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
                  disabled={isPending}
                  value={projectId}
                  onChange={handleProjectSelectChange}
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
                  disabled={isPending}
                  value={assigneeId}
                  onChange={(e) => setAssigneeId(e.target.value)}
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
                  disabled={isPending}
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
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
                  disabled={isPending}
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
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
                  disabled={isPending}
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="input-kinetic bg-surface-container-lowest"
                />
              </div>
            </div>

            </div>

            <div className="shrink-0 px-5 sm:px-6 py-4 border-t border-outline-variant/30 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2.5 bg-panel/95 dark:bg-surface-container">
              <SecondaryBtn
                type="button"
                disabled={isPending}
                onClick={onClose}
                text="Cancel"
                className="px-4 py-2.5 rounded-lg justify-center"
              />
              <PrimaryBtn
                type="submit"
                disabled={isPending}
                text={isPending ? "Creating..." : "Create Task"}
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

CreateTaskModal.displayName = "CreateTaskModal";

export const EditTaskInspectorModal = memo(
  ({
    task,
    workspaceId,
    workspaceProjects,
    currentUserId,
    isSaving,
    onClose,
    onSave,
    onNavigateProject,
    onRequestDelete,
  }) => {
    const [editTitle, setEditTitle] = useState(() => task.title || "");
    const [editDescription, setEditDescription] = useState(
      () => task.description || ""
    );
    const [editAssigneeId, setEditAssigneeId] = useState(
      () => task.assignedTo?.membership_id || ""
    );
    const [editPriority, setEditPriority] = useState(
      () => task.priority || "medium"
    );
    const [editStatus, setEditStatus] = useState(() => task.status || "todo");
    const [editDueDate, setEditDueDate] = useState(() =>
      toDateTimeLocalValue(task.dueDate)
    );

    const inspectedTaskProject = workspaceProjects.find(
      (p) => p.id === task.projectId
    );
    const editModalMembers = inspectedTaskProject?.members || [];

    const handleSubmit = (e) => {
      e.preventDefault();
      if (isSaving) return;
      const trimmedTitle = editTitle.trim();
      if (!trimmedTitle) {
        toast.error("Task title cannot be empty.");
        return;
      }

      onSave({
        projectId: task.projectId,
        taskId: task.id,
        payload: {
          title: trimmedTitle,
          description: editDescription.trim(),
          assigned_to_id: editAssigneeId || null,
          priority: editPriority,
          status: editStatus,
          due_date: toUtcIsoOrNull(editDueDate),
        },
      });
    };

    return (
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2.5 sm:p-6 bg-background/80 backdrop-blur-md"
      >
        <div className="relative w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl">
          <div className="shrink-0 px-5 sm:px-6 pt-5 pb-4 flex items-start justify-between gap-3 border-b border-outline-variant/30 bg-panel dark:bg-surface-container z-10">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded bg-brand-orange/15 text-brand-orange font-mono text-xs font-bold">
                #{task.shortCode}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold ${
                  getTaskStatusStyle(task.status).badgeClass
                }`}
              >
                {task.statusDisplay}
              </span>
              <span className="px-2.5 py-0.5 rounded bg-surface-container-lowest border border-outline-variant/40 text-xs font-mono text-brand-cyan">
                {task.projectCode} • {task.projectName}
              </span>
            </div>

            <button
              type="button"
              aria-label="Close task inspector"
              onClick={onClose}
              className="text-text-muted hover:text-text-main p-2 rounded-lg cursor-pointer shrink-0"
            >
              <FaTimes />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 sm:p-6 flex flex-col gap-6">
            {task.status === "in_review" && (
              <div className="p-3.5 rounded-xl bg-brand-cyan/10 border border-brand-cyan/30 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-mono font-bold text-brand-cyan uppercase">
                    Pending Manager Approval
                  </p>
                  <p className="text-body-sm text-text-muted mt-0.5">
                    Approve to mark completed or send back for revisions.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => {
                      setEditStatus("in_progress");
                      onSave({
                        projectId: task.projectId,
                        taskId: task.id,
                        payload: { status: "in_progress" },
                      });
                    }}
                    className="px-3 py-1.5 rounded-lg bg-surface-container-lowest hover:bg-card border border-outline-variant/50 text-xs font-mono font-semibold text-text-main transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Send Back
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => {
                      setEditStatus("completed");
                      onSave({
                        projectId: task.projectId,
                        taskId: task.id,
                        payload: { status: "completed" },
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-emerald text-white hover:brightness-110 text-xs font-mono font-semibold transition-all cursor-pointer disabled:opacity-50"
                  >
                    <FaCheck className="text-[10px]" />
                    <span>Approve &amp; Complete</span>
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-surface-container-lowest p-4 rounded-xl border border-outline-variant/30">
              <div>
                <span className="text-[10px] font-mono uppercase text-text-muted block mb-1.5">
                  Created / Assigned By
                </span>
                <ActorIdentity actor={task.assignedBy} emptyLabel="System" />
              </div>
              <div className="text-xs font-mono text-text-muted flex flex-col justify-center gap-1">
                <span>
                  Created:{" "}
                  <strong className="text-text-main">
                    {formatDateTime(task.createdAt) || "—"}
                  </strong>
                </span>
                <span>
                  Updated:{" "}
                  <strong className="text-text-main">
                    {formatDateTime(task.updatedAt) || "—"}
                  </strong>
                </span>
                {task.completedAt && (
                  <span className="text-brand-emerald font-semibold">
                    Completed: {formatDateTime(task.completedAt)}
                  </span>
                )}
              </div>
            </div>

            <form
              onSubmit={handleSubmit}
              className="flex flex-col gap-4 pb-5 border-b border-outline-variant/30"
            >
              <div className="flex flex-col gap-1.5">
                <label className="text-label-md text-text-main">
                  Title <span className="text-brand-orange">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="input-kinetic bg-surface-container-lowest"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-label-md text-text-main">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full p-3 rounded-lg bg-surface-container-lowest border border-outline-variant/40 text-text-main text-body-md focus:outline-none focus:border-brand-orange resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label className="text-label-md text-text-main">
                    Assignee
                  </label>
                  <select
                    value={editAssigneeId}
                    onChange={(e) => setEditAssigneeId(e.target.value)}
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
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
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
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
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
                    value={editPriority}
                    onChange={(e) => setEditPriority(e.target.value)}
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

              <div className="flex flex-col-reverse sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2.5 pt-2">
                <div className="flex flex-wrap items-center gap-2">
                  <SecondaryBtn
                    type="button"
                    onClick={() => onNavigateProject(task.projectId)}
                    text="Open Project"
                    icon={
                      <FaFolderOpen className="text-xs text-brand-orange" />
                    }
                    position="left"
                    className="flex-1 sm:flex-initial px-3.5 py-2.5 sm:py-2 rounded-lg text-xs justify-center"
                  />
                  <button
                    type="button"
                    onClick={() => onRequestDelete(task)}
                    className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 rounded-lg text-error bg-error/10 hover:bg-error/20 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <FaTrashAlt className="text-[11px]" />
                    <span>Delete Task</span>
                  </button>
                </div>

                <PrimaryBtn
                  type="submit"
                  disabled={isSaving}
                  text={isSaving ? "Saving..." : "Save Changes"}
                  icon={<FaCheck className="text-xs" />}
                  position="left"
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg text-xs justify-center disabled:opacity-60"
                />
              </div>
            </form>

            <TaskDiscussionAndFiles
              workspaceId={workspaceId}
              projectId={task.projectId}
              taskId={task.id}
              isManager={true}
              currentUserId={currentUserId}
            />
          </div>
        </div>
      </div>
    );
  }
);

EditTaskInspectorModal.displayName = "EditTaskInspectorModal";

export const DeleteTaskConfirmModal = memo(
  ({ task, isPending, onClose, onConfirm }) => {
    if (!task) return null;

    return (
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget && !isPending) {
            onClose();
          }
        }}
        className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-2.5 sm:p-6 bg-background/80 backdrop-blur-md"
      >
        <div className="w-full max-w-md max-h-[90dvh] flex flex-col overflow-hidden bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl">
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 sm:p-6 flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-error/15 border border-error/30 text-error flex items-center justify-center shrink-0">
              <FaExclamationTriangle className="text-base" />
            </div>
            <div className="min-w-0">
              <h3 className="text-headline-sm font-bold text-text-main">
                Delete Task #{task.shortCode}
              </h3>
              <p className="text-body-sm text-text-muted mt-1 break-words">
                Permanently delete{" "}
                <strong className="text-text-main">{task.title}</strong> and its
                comments and attachments?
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
              onClick={() =>
                onConfirm({ projectId: task.projectId, taskId: task.id })
              }
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-lg bg-error hover:brightness-110 text-white text-label-md font-semibold transition-all cursor-pointer disabled:opacity-60"
            >
              {isPending && <FaSpinner className="text-xs animate-spin" />}
              <span>{isPending ? "Deleting..." : "Delete Task"}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
);

DeleteTaskConfirmModal.displayName = "DeleteTaskConfirmModal";
