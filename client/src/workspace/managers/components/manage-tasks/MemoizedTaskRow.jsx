import { memo } from "react";
import {
  FaCalendarAlt,
  FaCheck,
  FaExclamationTriangle,
  FaFolderOpen,
  FaPaperclip,
  FaRegCommentDots,
  FaTrashAlt,
} from "react-icons/fa";
import {
  TASK_STATUS_COLUMNS,
  formatDateOnly,
  getNextCycleStatus,
  getTaskPriorityStyle,
} from "../../../../configs/taskHelpers";
import {
  ActorIdentity,
  UserAvatar,
} from "../../../shared/components/TaskInspectorSections";

export const KanbanTaskCard = memo(
  ({ task, isBusy, onOpenTaskModal, onStatusChange }) => {
    const priStyle = getTaskPriorityStyle(task.priority);
    const dueLabel = formatDateOnly(task.dueDate);

    return (
      <div
        onClick={() => onOpenTaskModal(task)}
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
            <span className="truncate">{task.projectName}</span>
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
              name={task.assignedTo?.full_name || "Unassigned"}
              sizeClass="w-6 h-6"
            />
            <span className="text-xs text-text-main font-medium truncate">
              {task.assignedTo?.full_name || "Unassigned"}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`text-[11px] font-mono flex items-center gap-1 ${
                task.isOverdue ? "text-error font-semibold" : "text-text-muted"
              }`}
            >
              <FaCalendarAlt className="text-[10px] text-brand-orange" />
              {dueLabel || "No due"}
            </span>

            {task.status === "in_review" ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={(e) => {
                    e.stopPropagation();
                    onStatusChange(task, "in_progress");
                  }}
                  title="Send back to In Progress"
                  className="px-2 py-1 rounded bg-surface-container-highest hover:bg-card text-text-muted hover:text-text-main border border-outline-variant/40 text-[10px] font-mono font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  Revise
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={(e) => {
                    e.stopPropagation();
                    onStatusChange(task, "completed");
                  }}
                  title="Approve & mark completed"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-brand-emerald/15 hover:bg-brand-emerald text-brand-emerald hover:text-white text-[10px] font-mono font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <FaCheck className="text-[8px]" />
                  {isBusy ? "..." : "Approve"}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isBusy}
                onClick={(e) => {
                  e.stopPropagation();
                  onStatusChange(task, getNextCycleStatus(task.status));
                }}
                title="Advance task status"
                className="px-2 py-1 rounded bg-brand-orange/15 hover:bg-brand-orange text-brand-orange hover:text-white text-[10px] font-mono font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                {isBusy ? "..." : "Advance →"}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
);

KanbanTaskCard.displayName = "KanbanTaskCard";

const MemoizedTaskRow = memo(
  ({
    task,
    isBusy,
    onOpenTaskModal,
    onStatusChange,
    onNavigateProject,
    onRequestDelete,
  }) => {
    const priStyle = getTaskPriorityStyle(task.priority);
    const dueLabel = formatDateOnly(task.dueDate);

    return (
      <tr
        onClick={() => onOpenTaskModal(task)}
        className="table-row-kinetic cursor-pointer"
      >
        <td className="py-3.5 px-4">
          <div className="flex items-start gap-2.5">
            <span className="font-mono font-bold text-brand-orange text-xs mt-0.5 shrink-0">
              #{task.shortCode}
            </span>
            <div>
              <p className="font-semibold text-text-main">{task.title}</p>
              <span className="text-[11px] font-mono text-text-muted">
                Assigned by {task.assignedBy?.full_name || "Manager"} •{" "}
                {task.commentsCount} comments • {task.attachmentsCount} files
              </span>
            </div>
          </div>
        </td>
        <td className="py-3.5 px-4">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onNavigateProject(task.projectId);
            }}
            className="text-brand-cyan hover:underline font-medium cursor-pointer text-left"
          >
            <span className="font-mono text-xs">{task.projectCode}</span> •{" "}
            {task.projectName}
          </button>
        </td>
        <td className="py-3.5 px-4">
          <ActorIdentity actor={task.assignedTo} emptyLabel="Unassigned" />
        </td>
        <td className="py-3.5 px-4">
          <span
            className={`px-2.5 py-0.5 rounded text-xs font-mono font-semibold ${priStyle.badgeClass}`}
          >
            {priStyle.label}
          </span>
        </td>
        <td className="py-3.5 px-4" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center gap-1.5">
            <select
              aria-label={`Status for ${task.title}`}
              value={task.status}
              disabled={isBusy}
              onChange={(e) => onStatusChange(task, e.target.value)}
              className="h-8 px-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant/50 text-xs font-mono text-text-main focus:outline-none focus:border-brand-orange cursor-pointer disabled:opacity-60"
            >
              {TASK_STATUS_COLUMNS.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.label}
                </option>
              ))}
            </select>
            {task.status === "in_review" && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onStatusChange(task, "completed")}
                title="Approve & mark completed"
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-brand-emerald/15 hover:bg-brand-emerald text-brand-emerald hover:text-white border border-brand-emerald/30 text-[11px] font-mono font-bold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
              >
                <FaCheck className="text-[9px]" />
                <span>Approve</span>
              </button>
            )}
          </div>
        </td>
        <td className="py-3.5 px-4 font-mono text-xs">
          <span
            className={
              task.isOverdue ? "text-error font-semibold" : "text-text-muted"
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
              onClick={() => onOpenTaskModal(task)}
              className="px-2.5 py-1 rounded bg-card hover:bg-card-hover text-text-main text-xs font-mono transition-colors cursor-pointer"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => onRequestDelete(task)}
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
  }
);

MemoizedTaskRow.displayName = "MemoizedTaskRow";

export default MemoizedTaskRow;