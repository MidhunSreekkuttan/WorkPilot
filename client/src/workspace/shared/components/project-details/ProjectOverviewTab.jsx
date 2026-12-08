import { memo } from "react";
import {
  FaArrowRight,
  FaCalendarAlt,
  FaCheckCircle,
  FaComments,
  FaFolderOpen,
  FaTasks,
} from "react-icons/fa";
import { formatRelativeTime } from "../../../../configs/taskHelpers";
import {
  PROJECT_STATUS_OPTIONS,
  getProjectStatusStyle,
} from "./projectDetailsHelpers";

const ProjectOverviewTab = memo(
  ({
    rawProject,
    tasks = [],
    isManager = false,
    isUpdatingProject = false,
    projectStartLabel,
    projectDueLabel,
    tasksDone = 0,
    tasksTotal = 0,
    progressPct = 0,
    breakdownMetrics = [],
    unreadDiscussionCount = 0,
    lastDiscussionMessage = null,
    filesCount = 0,
    onChangeProjectStatus,
    onSwitchTab,
    onInspectTask,
    sidebar,
  }) => {
    const previewTasks = tasks.slice(0, 5);
    const projectVisual = getProjectStatusStyle(rawProject?.status);

    return (
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 min-w-0 space-y-6">
          <section className="bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/40 p-4 sm:p-6 shadow-level-1 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-title-md font-semibold text-text-main">
                  Project Overview & Execution Health
                </h2>
                <p className="text-body-sm text-text-muted mt-0.5">
                  Scope summary, delivery progress, and active workstreams.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isManager && onChangeProjectStatus ? (
                  <select
                    aria-label="Update project status"
                    value={rawProject?.status || "active"}
                    disabled={isUpdatingProject}
                    onChange={(e) => onChangeProjectStatus(e.target.value)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-mono font-semibold cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand-orange/40 disabled:opacity-60 ${projectVisual.badgeClass}`}
                  >
                    {PROJECT_STATUS_OPTIONS.map((opt) => (
                      <option
                        key={opt.id}
                        value={opt.id}
                        className="bg-panel dark:bg-surface-container text-text-main"
                      >
                        Status: {opt.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-mono font-semibold ${projectVisual.badgeClass}`}
                  >
                    {rawProject?.status_display || rawProject?.status || "Active"}
                  </span>
                )}

                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-brand-emerald/10 border border-brand-emerald/25 text-brand-emerald font-mono text-xs font-semibold">
                  <FaCheckCircle className="text-[11px]" />
                  <span>
                    {tasksDone}/{tasksTotal} completed ({progressPct}%)
                  </span>
                </div>
              </div>
            </div>

            {rawProject?.description ? (
              <p className="text-body-md text-text-muted leading-relaxed break-words bg-card/50 dark:bg-surface-container-low/60 p-4 rounded-xl border border-outline-variant/30">
                {rawProject.description}
              </p>
            ) : null}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              <div className="p-3 sm:p-3.5 rounded-xl bg-card/60 dark:bg-surface-container-high/50 border border-outline-variant/30 min-w-0">
                <span className="text-[11px] font-mono text-text-muted uppercase">
                  Start Date
                </span>
                <p className="text-label-md font-semibold text-text-main mt-1 flex items-center gap-1.5 min-w-0">
                  <FaCalendarAlt className="text-brand-cyan text-xs shrink-0" />
                  <span className="truncate">{projectStartLabel || "Not set"}</span>
                </p>
              </div>
              <div className="p-3 sm:p-3.5 rounded-xl bg-card/60 dark:bg-surface-container-high/50 border border-outline-variant/30 min-w-0">
                <span className="text-[11px] font-mono text-text-muted uppercase">
                  Target Due
                </span>
                <p className="text-label-md font-semibold text-text-main mt-1 flex items-center gap-1.5 min-w-0">
                  <FaCalendarAlt className="text-brand-orange text-xs shrink-0" />
                  <span className="truncate">{projectDueLabel || "Not set"}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSwitchTab("discussion")}
                className="p-3 sm:p-3.5 rounded-xl bg-card/60 dark:bg-surface-container-high/50 border border-outline-variant/30 hover:border-brand-orange/45 text-left transition-colors cursor-pointer min-w-0"
              >
                <span className="text-[11px] font-mono text-text-muted uppercase flex items-center justify-between gap-1">
                  <span className="truncate">Discussion</span>
                  {unreadDiscussionCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-brand-orange text-white text-[10px] shrink-0">
                      {unreadDiscussionCount} new
                    </span>
                  )}
                </span>
                <p className="text-label-md font-semibold text-text-main mt-1 flex items-center gap-1.5 truncate">
                  <FaComments className="text-brand-orange text-xs shrink-0" />
                  <span className="truncate">
                    {lastDiscussionMessage
                      ? lastDiscussionMessage.attachment
                        ? `${lastDiscussionMessage.sender_name}: ${lastDiscussionMessage.attachment.name}`
                        : lastDiscussionMessage.sender_name
                      : "Open channel"}
                  </span>
                </p>
              </button>
              <button
                type="button"
                onClick={() => onSwitchTab("files")}
                className="p-3 sm:p-3.5 rounded-xl bg-card/60 dark:bg-surface-container-high/50 border border-outline-variant/30 hover:border-brand-cyan/45 text-left transition-colors cursor-pointer min-w-0"
              >
                <span className="text-[11px] font-mono text-text-muted uppercase block truncate">
                  Project Files
                </span>
                <p className="text-label-md font-semibold text-text-main mt-1 flex items-center gap-1.5">
                  <FaFolderOpen className="text-brand-cyan text-xs shrink-0" />
                  <span className="truncate">{filesCount} attached</span>
                </p>
              </button>
            </div>

            {breakdownMetrics.length > 0 && (
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between text-xs font-mono text-text-muted">
                  <span>WORKLOAD DISTRIBUTION</span>
                  <span>{tasksTotal} total tasks</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {breakdownMetrics.map((metric) => (
                    <div
                      key={metric.label}
                      className="p-3 rounded-xl bg-canvas/50 dark:bg-surface-container-lowest/60 border border-outline-variant/30"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-mono text-text-muted">
                          {metric.label}
                        </span>
                        <span
                          className={`text-title-sm font-bold font-mono ${metric.colorClass || "text-text-main"}`}
                        >
                          {metric.value}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/40 p-4 sm:p-6 shadow-level-1 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <FaTasks className="text-brand-orange text-sm" />
                <h3 className="text-title-md font-semibold text-text-main">
                  Active Project Tasks
                </h3>
              </div>

              <button
                type="button"
                onClick={() => onSwitchTab("tasks")}
                className="inline-flex items-center gap-1.5 text-label-md font-semibold text-brand-orange hover:underline cursor-pointer"
              >
                <span>View all {tasksTotal}</span>
                <FaArrowRight className="text-xs" />
              </button>
            </div>

            {previewTasks.length === 0 ? (
              <p className="text-body-sm text-text-muted py-4">
                No tasks have been created in this project yet.
              </p>
            ) : (
              <div className="space-y-2">
                {previewTasks.map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => onInspectTask(task)}
                    className="w-full text-left p-3.5 rounded-xl bg-card/55 dark:bg-surface-container-high/45 border border-outline-variant/35 hover:border-brand-orange/45 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-body-md font-medium text-text-main truncate">
                        {task.title}
                      </p>
                      <p className="text-xs font-mono text-text-muted mt-0.5">
                        #{task.shortCode} ·{" "}
                        {task.assignedTo?.full_name || "Unassigned"} · updated{" "}
                        {formatRelativeTime(task.updatedAt || task.createdAt)}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-panel dark:bg-surface-container border border-outline-variant/40 text-xs font-mono text-text-muted shrink-0">
                      {task.statusDisplay || task.status}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="xl:col-span-4 min-w-0">{sidebar}</div>
      </div>
    );
  }
);

ProjectOverviewTab.displayName = "ProjectOverviewTab";

export default ProjectOverviewTab;
