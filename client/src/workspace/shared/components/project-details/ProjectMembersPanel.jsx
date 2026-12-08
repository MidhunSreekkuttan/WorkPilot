import { memo } from "react";
import {
  FaArrowRight,
  FaFolderOpen,
  FaHistory,
  FaPlus,
  FaRegFileAlt,
  FaTerminal,
  FaUserCheck,
  FaUserMinus,
  FaUsers,
} from "react-icons/fa";
import { UserAvatar } from "./ProjectSharedUI";

const ProjectMembersPanel = memo(
  ({
    projectMembers,
    recentActivities,
    isManager,
    tasksCtaLabel,
    onOpenMemberModal,
    onRequestRemoveContributor,
    onNavigateTasks,
    onNavigateFiles,
    onNavigateAllProjects,
  }) => {
    return (
      <aside className="w-full min-w-0 flex flex-col gap-6">
        {/* 1. Project Squad Roster */}
        <section className="bg-panel dark:bg-surface-container rounded-2xl p-4 sm:p-5 border border-outline-variant/40 shadow-level-2 flex flex-col gap-4">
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
                onClick={onOpenMemberModal}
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
                  className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/30 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-3"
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
                        className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-panel dark:border-surface-container ${
                          member.online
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
                          className={`px-1.5 py-0.2 rounded text-[9px] font-mono uppercase font-bold ${
                            member.workspaceRole === "manager"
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
                      onClick={() => onRequestRemoveContributor(member)}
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
        <section className="bg-panel dark:bg-surface-container rounded-2xl p-4 sm:p-5 border border-outline-variant/40 shadow-level-2 flex flex-col gap-4">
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
                      <strong className="font-semibold">{ev.actorName}</strong>{" "}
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
            onClick={onNavigateTasks}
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
            onClick={onNavigateFiles}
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
            onClick={onNavigateAllProjects}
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
    );
  }
);

ProjectMembersPanel.displayName = "ProjectMembersPanel";

export default ProjectMembersPanel;

