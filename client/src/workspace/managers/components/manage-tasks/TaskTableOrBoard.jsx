import { memo, useMemo } from "react";
import { FaCalendarAlt, FaCheck, FaFolderOpen, FaPaperclip, FaRegCommentDots, FaTrashAlt } from "react-icons/fa";
import {
  TASK_STATUS_COLUMNS,
  formatDateOnly,
  getTaskPriorityStyle,
  getTaskStatusStyle,
} from "../../../../configs/taskHelpers";
import { PrimaryBtn } from "../../../../configs/UseBtn";
import { ActorIdentity } from "../../../shared/components/TaskInspectorSections";
import MemoizedTaskRow, { KanbanTaskCard } from "./MemoizedTaskRow";

const TaskTableOrBoard = memo(
  ({
    workspaceProjectsCount,
    viewMode,
    filteredTasks,
    pendingTaskIds,
    onOpenTaskModal,
    onStatusChange,
    onNavigateProject,
    onRequestDelete,
    onGoToProjects,
  }) => {
    const tasksByStatus = useMemo(() => {
      const grouped = {};
      for (const col of TASK_STATUS_COLUMNS) {
        grouped[col.id] = [];
      }
      for (const task of filteredTasks) {
        if (grouped[task.status]) {
          grouped[task.status].push(task);
        }
      }
      return grouped;
    }, [filteredTasks]);

    if (workspaceProjectsCount === 0) {
      return (
        <section className="bg-panel dark:bg-surface-container rounded-2xl p-6 sm:p-12 border border-outline-variant/40 text-center flex flex-col items-center gap-3">
          <FaFolderOpen className="text-3xl text-text-placeholder" />
          <h2 className="text-title-md font-bold text-text-main">
            No projects exist in this workspace yet
          </h2>
          <p className="text-body-sm text-text-muted max-w-md">
            Create a project board first so tasks can be assigned to a project
            and contributors.
          </p>
          <PrimaryBtn
            type="button"
            onClick={onGoToProjects}
            text="Go to Workspace Projects"
            className="px-4 py-2.5 rounded-xl text-xs mt-1"
          />
        </section>
      );
    }

    if (viewMode === "kanban") {
      return (
        <section className="w-full min-w-0 flex gap-4 overflow-x-auto snap-x snap-mandatory custom-scrollbar pb-3 items-start">
          {TASK_STATUS_COLUMNS.map((col) => {
            const colTasks = tasksByStatus[col.id] || [];
            const colStyle = getTaskStatusStyle(col.id);

            return (
              <div
                key={col.id}
                className="min-w-[280px] sm:min-w-[295px] flex-1 snap-start bg-panel dark:bg-surface-container rounded-2xl p-3.5 sm:p-4 border border-outline-variant/40 shadow-level-2 flex flex-col gap-3.5 min-h-[380px] sm:min-h-[420px]"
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
                    colTasks.map((task) => (
                      <KanbanTaskCard
                        key={task.id}
                        task={task}
                        isBusy={pendingTaskIds.has(task.id)}
                        onOpenTaskModal={onOpenTaskModal}
                        onStatusChange={onStatusChange}
                      />
                    ))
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
      );
    }

    return (
      <section className="bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/40 shadow-level-2 overflow-hidden">
        {filteredTasks.length === 0 ? (
          <div className="p-8 sm:p-10 text-center text-body-md text-text-muted">
            No tasks match your current filters.
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-outline-variant/25">
              {filteredTasks.map((task) => {
                const isBusy = pendingTaskIds.has(task.id);
                const priStyle = getTaskPriorityStyle(task.priority);
                const dueLabel = formatDateOnly(task.dueDate);

                return (
                  <div
                    key={task.id}
                    onClick={() => onOpenTaskModal(task)}
                    className="p-4 flex flex-col gap-3 hover:bg-card/50 dark:hover:bg-surface-container-high/40 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-brand-orange text-xs">
                            #{task.shortCode}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold ${priStyle.badgeClass}`}
                          >
                            {priStyle.label}
                          </span>
                        </div>
                        <p className="font-semibold text-text-main mt-1 leading-snug">
                          {task.title}
                        </p>
                      </div>

                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => onOpenTaskModal(task)}
                          className="px-2.5 py-1.5 min-h-[34px] rounded-lg bg-card hover:bg-card-hover text-text-main text-xs font-mono transition-colors cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDelete(task)}
                          aria-label={`Delete ${task.title}`}
                          className="p-2 min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-text-muted hover:text-error hover:bg-error/10 transition-colors cursor-pointer"
                        >
                          <FaTrashAlt className="text-xs" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigateProject(task.projectId);
                        }}
                        className="text-brand-cyan hover:underline font-medium cursor-pointer text-left truncate max-w-full"
                      >
                        <span className="font-mono">{task.projectCode}</span> •{" "}
                        {task.projectName}
                      </button>

                      <div className="flex items-center gap-2.5 font-mono text-[11px] text-text-muted shrink-0">
                        <span className="inline-flex items-center gap-1">
                          <FaRegCommentDots className="text-[10px]" />
                          {task.commentsCount}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <FaPaperclip className="text-[10px]" />
                          {task.attachmentsCount}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 ${
                            task.isOverdue
                              ? "text-error font-semibold"
                              : "text-text-muted"
                          }`}
                        >
                          <FaCalendarAlt className="text-[10px] text-brand-orange" />
                          {dueLabel || "No due date"}
                        </span>
                      </div>
                    </div>

                    <div
                      className="pt-2.5 border-t border-outline-variant/25 flex flex-wrap items-center justify-between gap-2.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <ActorIdentity
                        actor={task.assignedTo}
                        emptyLabel="Unassigned"
                      />

                      <div className="flex items-center gap-1.5 ml-auto">
                        <select
                          aria-label={`Status for ${task.title}`}
                          value={task.status}
                          disabled={isBusy}
                          onChange={(e) => onStatusChange(task, e.target.value)}
                          className="h-9 px-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant/50 text-xs font-mono text-text-main focus:outline-none focus:border-brand-orange cursor-pointer disabled:opacity-60"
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
                            className="inline-flex items-center gap-1 h-9 px-2.5 rounded-lg bg-brand-emerald/15 hover:bg-brand-emerald text-brand-emerald hover:text-white border border-brand-emerald/30 text-[11px] font-mono font-bold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                          >
                            <FaCheck className="text-[9px]" />
                            <span>Approve</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto">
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
                  {filteredTasks.map((task) => (
                    <MemoizedTaskRow
                      key={task.id}
                      task={task}
                      isBusy={pendingTaskIds.has(task.id)}
                      onOpenTaskModal={onOpenTaskModal}
                      onStatusChange={onStatusChange}
                      onNavigateProject={onNavigateProject}
                      onRequestDelete={onRequestDelete}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    );
  }
);

TaskTableOrBoard.displayName = "TaskTableOrBoard";

export default TaskTableOrBoard;