import { memo, useMemo } from "react";
import { FaFolderOpen } from "react-icons/fa";
import {
  TASK_STATUS_COLUMNS,
  getTaskStatusStyle,
} from "../../../../configs/taskHelpers";
import { PrimaryBtn } from "../../../../configs/UseBtn";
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
        <section className="bg-panel dark:bg-surface-container rounded-2xl p-12 border border-outline-variant/40 text-center flex flex-col items-center gap-3">
          <FaFolderOpen className="text-3xl text-text-placeholder" />
          <h2 className="text-title-md font-bold text-text-main">
            No projects exist in this workspace yet
          </h2>
          <p className="text-body-sm text-text-muted max-w-[40vw]">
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
        <section className="flex gap-4 overflow-x-auto pb-2 items-start">
          {TASK_STATUS_COLUMNS.map((col) => {
            const colTasks = tasksByStatus[col.id] || [];
            const colStyle = getTaskStatusStyle(col.id);

            return (
              <div
                key={col.id}
                className="min-w-[275px] flex-1 bg-panel dark:bg-surface-container rounded-2xl p-4 border border-outline-variant/40 shadow-level-2 flex flex-col gap-3.5 min-h-[420px]"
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
          <div className="p-10 text-center text-body-md text-text-muted">
            No tasks match your current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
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
        )}
      </section>
    );
  }
);

TaskTableOrBoard.displayName = "TaskTableOrBoard";

export default TaskTableOrBoard;