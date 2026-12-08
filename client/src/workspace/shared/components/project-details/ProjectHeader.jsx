import { memo } from "react";
import {
  FaArrowLeft,
  FaArrowRight,
  FaCalendarAlt,
  FaCheckCircle,
  FaClock,
  FaExclamationTriangle,
  FaEye,
  FaPen,
  FaPlus,
  FaSpinner,
  FaUserPlus,
} from "react-icons/fa";
import { PrimaryBtn, SecondaryBtn } from "../../../../configs/UseBtn";
import { PROJECT_STATUS_OPTIONS } from "./projectDetailsHelpers";
import { ActorIdentity, UserAvatar } from "./ProjectSharedUI";

const ProjectHeader = memo(
  ({
    rawProject,
    projectCode,
    projectVisual,
    projectStartLabel,
    projectDueLabel,
    projectCreatedLabel,
    projectUpdatedLabel,
    projectMembers,
    projectLead,
    tasksDone,
    tasksTotal,
    progressPct,
    breakdownMetrics,
    isManager,
    isUpdatingProject = false,
    tasksCtaLabel,
    onBackToProjects,
    onNavigateTasks,
    onOpenAssignModal,
    onOpenMemberModal,
    onOpenEditModal,
    onChangeProjectStatus,
  }) => {
    return (
      <section className="bg-panel dark:bg-surface-container rounded-2xl p-4 sm:p-6 border border-outline-variant/40 shadow-level-2 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackToProjects}
            className="inline-flex items-center gap-2 text-label-md text-text-muted hover:text-brand-orange transition-colors cursor-pointer"
          >
            <FaArrowLeft className="text-xs" />
            <span>Back to Workspace Projects</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {isManager && onChangeProjectStatus ? (
              <div className="inline-flex items-center gap-1.5">
                <select
                  aria-label="Project status"
                  value={rawProject.status}
                  disabled={isUpdatingProject}
                  onChange={(e) => onChangeProjectStatus(e.target.value)}
                  className={`px-3 py-1 rounded-full text-xs font-mono font-semibold cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand-orange/40 disabled:opacity-60 ${projectVisual.badgeClass}`}
                >
                  {PROJECT_STATUS_OPTIONS.map((opt) => (
                    <option
                      key={opt.id}
                      value={opt.id}
                      className="bg-panel dark:bg-surface-container text-text-main"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
                {isUpdatingProject && (
                  <FaSpinner className="text-xs text-brand-orange animate-spin" />
                )}
              </div>
            ) : (
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-mono font-semibold ${projectVisual.badgeClass}`}
              >
                {rawProject.status_display || rawProject.status}
              </span>
            )}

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
              onClick={onNavigateTasks}
              text={tasksCtaLabel}
              icon={<FaArrowRight className="text-xs text-brand-orange" />}
              position="right"
              className="px-3.5 py-1.5 rounded-xl text-xs"
            />
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
          <div className="flex flex-col gap-2.5 max-w-3xl w-full min-w-0">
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
                  className={`text-[10px] ${
                    rawProject.is_overdue ? "text-error" : "text-brand-orange"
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

            <h1 className="text-2xl sm:text-3xl font-extrabold font-display text-text-main tracking-tight break-words">
              {rawProject.name}
            </h1>
            <p className="text-body-md text-text-muted leading-relaxed break-words">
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
                  title={`${m.fullName} (${m.jobTitle || m.workspaceRole})`}
                />
              ))}
              {projectMembers.length > 5 && (
                <div className="w-8 h-8 rounded-full ring-2 ring-panel dark:ring-surface-container bg-card dark:bg-surface-container-highest text-text-muted text-[10px] font-bold flex items-center justify-center">
                  +{projectMembers.length - 5}
                </div>
              )}
            </div>

            {isManager ? (
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <PrimaryBtn
                  type="button"
                  onClick={onOpenAssignModal}
                  text="Assign Task"
                  icon={<FaPlus className="text-xs" />}
                  position="left"
                  className="px-4 py-2.5 min-h-[40px] rounded-xl text-label-md"
                />
                <SecondaryBtn
                  type="button"
                  onClick={onOpenMemberModal}
                  text="Add Contributor"
                  icon={<FaUserPlus className="text-xs text-brand-orange" />}
                  position="left"
                  className="px-4 py-2.5 min-h-[40px] rounded-xl text-label-md"
                />
                {onOpenEditModal && (
                  <SecondaryBtn
                    type="button"
                    onClick={onOpenEditModal}
                    text="Edit Project"
                    icon={<FaPen className="text-[11px] text-brand-cyan" />}
                    position="left"
                    className="px-4 py-2.5 min-h-[40px] rounded-xl text-label-md"
                  />
                )}
              </div>
            ) : (
              <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/40 text-xs font-mono text-text-muted">
                <FaEye className="text-brand-cyan text-sm" />
                <span>Project Member • Update assigned tasks under role rules</span>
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
    );
  }
);

ProjectHeader.displayName = "ProjectHeader";

export default ProjectHeader;
