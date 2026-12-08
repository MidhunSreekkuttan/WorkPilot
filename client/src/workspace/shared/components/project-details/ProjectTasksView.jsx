import { memo, useEffect, useMemo, useState } from "react";
import {
  FaArrowRight,
  FaCheck,
  FaColumns,
  FaExclamationTriangle,
  FaEye,
  FaListUl,
  FaLock,
  FaPaperclip,
  FaRegCommentDots,
  FaSearch,
  FaTasks,
} from "react-icons/fa";
import {
  TASK_LOCKED_TOOLTIP,
  canUserUpdateTaskStatus,
  getTaskLockedTooltip,
  getTaskSelectOptions,
  isTaskStatusLocked,
} from "../../../../configs/taskHelpers";
import { PrimaryBtn, SecondaryBtn } from "../../../../configs/UseBtn";
import { extractApiError } from "../../../../configs/workspaceHelpers";
import { TaskStreamSkeleton } from "../WorkspaceLoaders";
import { ActorIdentity } from "./ProjectSharedUI";
import {
  KANBAN_COLUMNS,
  formatDateOnly,
  formatDateTime,
  formatRelativeTime,
  getTaskPriorityStyle,
  getTaskStatusStyle,
} from "./projectDetailsHelpers";

const KanbanAuditCard = memo(({ task, isManager = false, onInspect }) => {
  const priStyle = getTaskPriorityStyle(task.priority);
  const dueLabel = formatDateOnly(task.dueDate);
  const isStatusLocked =
    task.isMine && isTaskStatusLocked(task, isManager);
  const lockedTooltip =
    getTaskLockedTooltip(task, isManager) || TASK_LOCKED_TOOLTIP;

  return (
    <button
      type="button"
      onClick={() => onInspect(task)}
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
        <span className="inline-flex items-center gap-1.5 text-xs font-mono text-text-muted font-semibold">
          {isStatusLocked && (
            <FaLock
              title={lockedTooltip}
              className={`text-[10px] ${
                task.status === "in_review"
                  ? "text-brand-cyan"
                  : "text-brand-emerald"
              }`}
            />
          )}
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
          <ActorIdentity actor={task.assignedTo} emptyLabel="Unassigned" />
        </div>
        <div className="text-[11px] text-text-muted flex items-center justify-between gap-2">
          <span className="truncate">
            By:{" "}
            <strong className="text-text-main">
              {task.assignedBy?.full_name || "—"}
            </strong>
          </span>
          <span
            className={`font-mono shrink-0 ${
              task.isOverdue ? "text-error font-semibold" : "text-text-muted"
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
});

KanbanAuditCard.displayName = "KanbanAuditCard";

const ListAuditRow = memo(
  ({
    task,
    isManager = false,
    isBusy = false,
    onInspect,
    onChangeTaskStatus,
  }) => {
    const stStyle = getTaskStatusStyle(task.status);
    const priStyle = getTaskPriorityStyle(task.priority);
    const dueLabel = formatDateTime(task.dueDate);
    const createdLabel = formatDateOnly(task.createdAt);
    const updatedLabel = formatRelativeTime(task.updatedAt);
    const completedLabel = formatDateTime(task.completedAt);
    const canEditStatus =
      Boolean(onChangeTaskStatus) && (isManager || task.isMine);
    const isStatusLocked = isTaskStatusLocked(task, isManager);
    const lockedTooltip =
      getTaskLockedTooltip(task, isManager) || TASK_LOCKED_TOOLTIP;
    const canModifyStatus =
      canEditStatus && canUserUpdateTaskStatus(task, isManager);
    const statusOptions = getTaskSelectOptions(task.status, isManager);
    const isManagerReview =
      isManager && canEditStatus && task.status === "in_review";

  return (
    <div className="p-4 sm:p-5 flex flex-col gap-4 hover:bg-card/30 dark:hover:bg-surface-container-low/60 transition-colors">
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

          <h3 className="text-title-md font-bold text-text-main mt-2 break-words">
            {task.title}
          </h3>
          <p className="text-body-sm text-text-muted mt-1 leading-relaxed break-words">
            {task.description || "No task description recorded."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start">
          {isManagerReview && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onChangeTaskStatus(task, "completed")}
              title="Approve & mark completed"
              className="inline-flex items-center gap-1 px-2.5 h-8 rounded-xl bg-brand-emerald/15 hover:bg-brand-emerald text-brand-emerald hover:text-white border border-brand-emerald/30 text-xs font-mono font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              <FaCheck className="text-[10px]" />
              <span>Approve</span>
            </button>
          )}
          {canEditStatus && (
            <div className="inline-flex items-center gap-1.5">
              <select
                aria-label={`Set status for ${task.title}`}
                value={task.status}
                disabled={isBusy || !canModifyStatus}
                title={isStatusLocked ? lockedTooltip : undefined}
                onChange={(e) => onChangeTaskStatus(task, e.target.value)}
                className="h-8 px-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant/50 text-xs font-mono text-text-main focus:outline-none focus:border-brand-orange cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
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
              {isStatusLocked && (
                <FaLock
                  title={lockedTooltip}
                  className={`text-xs ${
                    task.status === "in_review"
                      ? "text-brand-cyan"
                      : "text-brand-emerald"
                  }`}
                />
              )}
            </div>
          )}

          <SecondaryBtn
            type="button"
            onClick={() => onInspect(task)}
            text="Inspect Audit"
            icon={<FaEye className="text-xs text-brand-cyan" />}
            position="left"
            className="px-3.5 py-1.5 rounded-xl text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3 rounded-xl bg-surface-container-lowest border border-outline-variant/30">
        <div>
          <span className="text-[10px] font-mono uppercase text-text-muted block mb-1.5">
            Assigned By (Creator)
          </span>
          <ActorIdentity actor={task.assignedBy} emptyLabel="System" />
        </div>

        <div>
          <span className="text-[10px] font-mono uppercase text-text-muted block mb-1.5">
            Assigned To
          </span>
          <ActorIdentity actor={task.assignedTo} emptyLabel="Unassigned" />
        </div>

        <div className="flex flex-col justify-center gap-1 text-[11px] font-mono text-text-muted">
          <div>
            Due:{" "}
            <strong
              className={task.isOverdue ? "text-error" : "text-text-main"}
            >
              {dueLabel || "No due date"}
            </strong>
          </div>
          <div>
            Created:{" "}
            <strong className="text-text-main">{createdLabel || "—"}</strong> •
            Updated: <strong className="text-text-main">{updatedLabel}</strong>
          </div>
          <div>
            {completedLabel ? (
              <span className="text-brand-emerald font-semibold">
                Completed: {completedLabel}
              </span>
            ) : (
              <span>
                {task.commentsCount} comments • {task.attachmentsCount}{" "}
                attachments
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});

ListAuditRow.displayName = "ListAuditRow";

const ProjectTasksView = memo(
  ({
    isManager,
    tasksCtaLabel,
    tasks,
    filteredTasks,
    boardMode,
    statusFilter,
    priorityFilter,
    onlyMine,
    searchQuery,
    isTasksLoading,
    tasksForbidden,
    isTasksError,
    tasksError,
    pendingTaskIds,
    onChangeTaskStatus,
    onSearchChange,
    onStatusFilterChange,
    onPriorityFilterChange,
    onToggleOnlyMine,
    onBoardModeChange,
    onNavigateTasks,
    onRetryTasks,
    onResetFilters,
    onInspectTask,
  }) => {
    const [localSearch, setLocalSearch] = useState(searchQuery);

    useEffect(() => {
      const timer = setTimeout(() => {
        if (localSearch !== searchQuery) {
          onSearchChange(localSearch);
        }
      }, 180);
      return () => clearTimeout(timer);
    }, [localSearch, searchQuery, onSearchChange]);

    const handleResetAll = () => {
      setLocalSearch("");
      onResetFilters();
    };

    const tasksByStatus = useMemo(() => {
      const grouped = {};
      for (const col of KANBAN_COLUMNS) {
        grouped[col.id] = [];
      }
      for (const t of filteredTasks) {
        if (grouped[t.status]) {
          grouped[t.status].push(t);
        }
      }
      return grouped;
    }, [filteredTasks]);

    return (
      <div className="w-full min-w-0 flex flex-col gap-5">
        {/* Filter, Search & Read-Only Notice */}
        <div className="bg-panel dark:bg-surface-container rounded-2xl p-4 border border-outline-variant/40 shadow-level-2 flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative w-full sm:flex-1 min-w-0 flex items-center">
              <FaSearch className="absolute left-3.5 text-text-muted text-xs pointer-events-none" />
              <input
                type="text"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder="Search tasks by WP key, title, assignee, or creator..."
                className="input-kinetic pl-9 bg-surface-container-lowest h-9 text-body-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by task status"
                value={statusFilter}
                onChange={(e) => onStatusFilterChange(e.target.value)}
                className="input-kinetic h-9 bg-surface-container-lowest text-xs flex-1 sm:flex-initial sm:w-auto min-w-[125px] pr-8"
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
                onChange={(e) => onPriorityFilterChange(e.target.value)}
                className="input-kinetic h-9 bg-surface-container-lowest text-xs flex-1 sm:flex-initial sm:w-auto min-w-[125px] pr-8"
              >
                <option value="all">All Priorities</option>
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>

              <button
                type="button"
                onClick={onToggleOnlyMine}
                className={`px-3 h-9 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                  onlyMine
                    ? "bg-brand-orange/15 text-brand-orange border-brand-orange/40 font-semibold"
                    : "bg-surface-container-lowest text-text-muted border-outline-variant/40 hover:text-text-main"
                }`}
              >
                Assigned to Me
              </button>

              <div className="inline-flex items-center bg-surface-container-lowest p-1 rounded-xl border border-outline-variant/30">
                <button
                  type="button"
                  onClick={() => onBoardModeChange("list")}
                  title="List Audit View"
                  aria-label="List Audit View"
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    boardMode === "list"
                      ? "bg-panel dark:bg-surface-container-high text-brand-orange shadow-xs"
                      : "text-text-muted hover:text-text-main"
                  }`}
                >
                  <FaListUl className="text-sm" />
                </button>
                <button
                  type="button"
                  onClick={() => onBoardModeChange("kanban")}
                  title="Kanban Read-Only View"
                  aria-label="Kanban Read-Only View"
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    boardMode === "kanban"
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
              {isManager
                ? "Manager control active — update any task status, approve reviews, or inspect audit details."
                : "Assigned tasks can be updated here; submitting Complete routes to manager review and locks status until approved."}
            </span>
            <button
              type="button"
              onClick={onNavigateTasks}
              className="inline-flex items-center gap-1 text-brand-orange font-semibold hover:underline cursor-pointer"
            >
              <span>{tasksCtaLabel}</span>
              <FaArrowRight className="text-[10px]" />
            </button>
          </div>
        </div>

        {/* Tasks Body */}
        {isTasksLoading ? (
          <TaskStreamSkeleton count={5} />
        ) : tasksForbidden ? (
          <div className="bg-panel dark:bg-surface-container rounded-2xl p-8 border border-outline-variant/40 text-center flex flex-col items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-brand-cyan/15 border border-brand-cyan/30 text-brand-cyan flex items-center justify-center">
              <FaLock className="text-base" />
            </div>
            <h2 className="text-title-md font-bold text-text-main">
              Task Board Restricted to Project Contributors
            </h2>
            <p className="text-body-sm text-text-muted max-w-md">
              You are not assigned to this project yet. Only project
              contributors and workspace managers can inspect its task details.
            </p>
            <SecondaryBtn
              type="button"
              onClick={onNavigateTasks}
              text={tasksCtaLabel}
              icon={<FaArrowRight className="text-xs" />}
              position="right"
              className="px-4 py-2 rounded-xl text-xs mt-1"
            />
          </div>
        ) : isTasksError ? (
          <div className="bg-panel dark:bg-surface-container rounded-2xl p-8 border border-outline-variant/40 text-center flex flex-col items-center gap-3">
            <p className="text-body-sm text-text-muted">
              {extractApiError(tasksError, "Unable to load project tasks.")}
            </p>
            <PrimaryBtn
              type="button"
              onClick={onRetryTasks}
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
            <p className="text-body-sm text-text-muted max-w-md">
              {tasks.length === 0
                ? isManager
                  ? "Use Assign Task above to create the first deliverable on this project."
                  : "A workspace manager hasn't added tasks to this project yet."
                : "Try resetting your search query, status, or priority filters."}
            </p>
            {tasks.length > 0 && (
              <SecondaryBtn
                type="button"
                onClick={handleResetAll}
                text="Reset Filters"
                className="px-4 py-2 rounded-lg text-xs"
              />
            )}
          </div>
        ) : boardMode === "kanban" ? (
          <div className="w-full min-w-0 flex gap-4 overflow-x-auto snap-x snap-mandatory custom-scrollbar pb-3 items-start">
            {KANBAN_COLUMNS.map((col) => {
              const colTasks = tasksByStatus[col.id] || [];
              const colStyle = getTaskStatusStyle(col.id);

              return (
                <div
                  key={col.id}
                  className="min-w-[275px] w-[280px] sm:w-[290px] snap-start shrink-0 bg-panel dark:bg-surface-container rounded-2xl p-3.5 sm:p-4 border border-outline-variant/40 shadow-level-2 flex flex-col gap-3.5 min-h-[340px] sm:min-h-[360px]"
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
                      colTasks.map((task) => (
                        <KanbanAuditCard
                          key={task.id}
                          task={task}
                          isManager={isManager}
                          onInspect={onInspectTask}
                        />
                      ))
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
          <div className="bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/40 shadow-level-2 overflow-hidden divide-y divide-outline-variant/30">
            {filteredTasks.map((task) => (
              <ListAuditRow
                key={task.id}
                task={task}
                isManager={isManager}
                isBusy={Boolean(pendingTaskIds?.has(task.id))}
                onInspect={onInspectTask}
                onChangeTaskStatus={onChangeTaskStatus}
              />
            ))}
          </div>
        )}
      </div>
    );
  }
);

ProjectTasksView.displayName = "ProjectTasksView";

export default ProjectTasksView;