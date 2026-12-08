import { memo } from "react";
import {
    FaArrowRight,
    FaChartLine,
    FaCheck,
    FaCheckCircle,
    FaClock,
    FaExclamationTriangle,
    FaHistory,
    FaLayerGroup,
    FaLock,
    FaRegFileAlt,
    FaTasks,
    FaUsers,
} from "react-icons/fa";
import {
    TASK_LOCKED_TOOLTIP,
    canUserUpdateTaskStatus,
    isTaskCompletedLocked,
} from "../../../../configs/taskHelpers";
import { GhostBtn, SecondaryBtn } from "../../../../configs/UseBtn";
import MemberAvatar from "./MemberAvatar";
import {
    formatTaskDue,
    getTaskStatusBadgeClass,
} from "./workspaceHomeHelpers";

const ProjectMatrixCard = memo(({ project, onOpenProject }) => {
    const visibleMembers = project.members.slice(0, 4);
    const extraMembers = Math.max(0, project.memberCount - visibleMembers.length);
    const isLocked = project.canAccess === false;

    return (
        <div
            onClick={isLocked ? undefined : () => onOpenProject(project.id)}
            title={
                isLocked
                    ? "You must be added to this project to view its details"
                    : undefined
            }
            aria-disabled={isLocked}
            className={`rounded-xl p-4 sm:p-5 border shadow-level-2 flex flex-col justify-between gap-4 ${
                isLocked
                    ? "bg-card/35 dark:bg-surface-container-low/65 border-outline-variant/30 opacity-85 cursor-not-allowed select-none"
                    : "bg-card/50 dark:bg-surface-container-low border-outline-variant/40 card-kinetic-interactive cursor-pointer group"
            }`}
        >
            <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                        <span className="px-2 py-0.5 rounded bg-panel dark:bg-surface-container-highest border border-outline-variant/40 text-[11px] font-mono text-text-muted shrink-0">
                            {project.code}
                        </span>
                        <span className="text-label-md text-text-muted truncate">
                            Lead: {project.createdByName}
                        </span>
                    </div>
                    <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold shrink-0 ${project.statusClass}`}
                    >
                        {project.statusDisplay}
                    </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                    <h3
                        className={`text-title-md font-bold ${
                            isLocked
                                ? "text-text-main/90"
                                : "text-text-main group-hover:text-brand-orange transition-colors"
                        }`}
                    >
                        {project.name}
                    </h3>
                    {isLocked && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-container-highest border border-outline-variant/40 text-[10px] font-mono font-semibold text-text-muted shrink-0">
                            <FaLock className="text-[9px]" />
                            Project Members Only
                        </span>
                    )}
                </div>

                <p className="text-body-sm text-text-muted line-clamp-2">
                    {project.description || "No description added yet."}
                </p>
            </div>

            <div className="flex flex-col gap-2.5 pt-2 border-t border-outline-variant/25">
                <div className="flex items-center justify-between text-body-sm">
                    <span className="text-text-muted font-mono text-xs">
                        {project.tasksDone}/{project.tasksTotal} tasks
                    </span>
                    <span className="font-mono font-bold text-text-main text-xs">
                        {project.progress}%
                    </span>
                </div>

                <div className="w-full h-1.5 rounded-full bg-panel dark:bg-surface-container-highest overflow-hidden">
                    <div
                        style={{ width: `${project.progress}%` }}
                        className={`h-full rounded-full bg-gradient-to-r ${project.barColor}`}
                    />
                </div>

                <div className="flex items-center justify-between pt-1">
                    <div className="flex -space-x-2">
                        {visibleMembers.map((member) => (
                            <MemberAvatar
                                key={member.membershipId}
                                src={member.avatarUrl}
                                name={member.fullName}
                                sizeClass="w-6 h-6"
                                ringClass="ring-2 ring-panel dark:ring-surface-container-low"
                            />
                        ))}
                        {extraMembers > 0 && (
                            <div className="w-6 h-6 rounded-full ring-2 ring-panel dark:ring-surface-container-low bg-card dark:bg-surface-container-highest text-text-muted text-[10px] font-bold flex items-center justify-center">
                                +{extraMembers}
                            </div>
                        )}
                    </div>
                    <div className="flex items-center gap-2.5">
                        <span className="text-[11px] font-mono text-text-muted flex items-center gap-1">
                            <FaClock className="text-[10px] text-brand-orange" />
                            {project.dueDate ? `Due ${project.dueDate}` : "No due date"}
                        </span>
                        {isLocked && (
                            <button
                                type="button"
                                disabled
                                title="You must be added to this project to view its details"
                                className="inline-flex items-center gap-1 text-[11px] font-mono text-text-muted opacity-60 cursor-not-allowed"
                            >
                                <FaLock className="text-[9px]" />
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
});

ProjectMatrixCard.displayName = "ProjectMatrixCard";

const SprintQueueRow = memo(({ task, isManager, isPending, onToggleTask }) => {
    const isCompletedLocked = isTaskCompletedLocked(task, isManager);
    const canToggle = canUserUpdateTaskStatus(task, isManager);
    const isHighOrUrgent =
        task.priority === "high" || task.priority === "urgent";

    return (
        <div
            className={`p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 table-row-kinetic ${
                isHighOrUrgent && !task.completed ? "priority-bar-left" : ""
            }`}
        >
            <div className="flex items-start sm:items-center gap-3 min-w-0">
                <div className="relative flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                    {canToggle ? (
                        <>
                            <input
                                type="checkbox"
                                checked={task.completed}
                                disabled={isPending}
                                onChange={() => onToggleTask(task)}
                                aria-label={`Mark ${task.shortCode} complete`}
                                className="peer checkbox-kinetic disabled:opacity-60"
                            />
                            <FaCheck className="absolute text-[9px] text-white opacity-0 peer-checked:opacity-100 pointer-events-none transition-opacity" />
                        </>
                    ) : isCompletedLocked && task.isMine ? (
                        <span
                            title={TASK_LOCKED_TOOLTIP}
                            aria-label={TASK_LOCKED_TOOLTIP}
                            className="w-[18px] h-[18px] rounded bg-brand-emerald/20 border border-brand-emerald/45 flex items-center justify-center text-brand-emerald cursor-not-allowed"
                        >
                            <FaLock className="text-[9px]" />
                        </span>
                    ) : (
                        <span
                            title="Assigned to another teammate"
                            className="w-[18px] h-[18px] rounded bg-card dark:bg-surface-container-high border border-outline-variant/40 flex items-center justify-center text-text-placeholder"
                        >
                            <FaLock className="text-[9px]" />
                        </span>
                    )}
                </div>

                <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-mono font-bold text-brand-orange">
                            #{task.shortCode}
                        </span>
                        <p
                            className={`text-body-md font-semibold truncate ${
                                task.completed
                                    ? "line-through text-text-muted"
                                    : "text-text-main"
                            }`}
                        >
                            {task.title}
                        </p>
                        {task.isMine && (
                            <span className="px-1.5 py-0.2 rounded bg-brand-cyan/15 text-brand-cyan text-[10px] font-mono font-semibold">
                                YOU
                            </span>
                        )}
                    </div>
                    <div className="flex items-center gap-2 text-body-sm text-text-muted mt-0.5 flex-wrap">
                        <span>{task.projectName}</span>
                        <span>•</span>
                        <span>
                            {task.assignee
                                ? `Assigned to ${task.assignee.fullName}`
                                : "Unassigned"}
                        </span>
                        <span>•</span>
                        <span className="font-mono text-[11px]">
                            {formatTaskDue(task.dueDate, task.completed)}
                        </span>
                    </div>
                </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pl-7 sm:pl-0">
                {isHighOrUrgent && !task.completed && (
                    <span className="px-2 py-0.5 rounded bg-error/15 text-error border border-error/30 text-[10px] font-mono font-bold uppercase flex items-center gap-1">
                        <FaExclamationTriangle className="text-[9px]" />
                        {task.priorityDisplay}
                    </span>
                )}

                <span
                    title={
                        isCompletedLocked && task.isMine
                            ? TASK_LOCKED_TOOLTIP
                            : undefined
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-medium ${getTaskStatusBadgeClass(
                        task.status
                    )}`}
                >
                    {task.statusDisplay}
                    {isCompletedLocked && task.isMine && (
                        <FaLock className="text-[9px]" />
                    )}
                </span>

                {task.assignee ? (
                    <MemberAvatar
                        src={task.assignee.avatarUrl}
                        name={task.assignee.fullName}
                        sizeClass="w-7 h-7"
                        ringClass="ring-1 ring-outline-variant/50"
                    />
                ) : (
                    <div
                        title="Unassigned"
                        className="w-7 h-7 rounded-full bg-card dark:bg-surface-container-highest border border-outline-variant/40 text-text-muted text-[10px] font-mono flex items-center justify-center shrink-0"
                    >
                        --
                    </div>
                )}
            </div>
        </div>
    );
});

SprintQueueRow.displayName = "SprintQueueRow";

const PROJECT_FILTER_TABS = [
    { id: "all", label: "All" },
    { id: "active", label: "Active" },
    { id: "draft", label: "Draft" },
    { id: "on_hold", label: "On Hold" },
    { id: "completed", label: "Completed" },
];

const TASK_FILTER_TABS = [
    { id: "all", label: "All Squad" },
    { id: "mine", label: "Assigned to Me" },
    { id: "high", label: "High / Urgent" },
];

const WorkspaceTaskBoard = memo(
    ({
        isManager,
        totalProjectsCount,
        totalTasksCount,
        filteredProjects,
        filteredTasks,
        projectFilter,
        taskFilter,
        pendingTaskIds,
        weeklyAvg,
        velocityBars,
        openTasksCount,
        attentionCount,
        blockedTasksCount,
        overdueTasksCount,
        squadRoster,
        activities,
        onProjectFilterChange,
        onTaskFilterChange,
        onResetProjectFilters,
        onOpenProject,
        onNavigateProjects,
        onNavigateTasks,
        onNavigateMembers,
        onNavigateFiles,
        onToggleTask,
    }) => {
        return (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                {/* LEFT / CENTER COLUMN (8 COLS) */}
                <div className="xl:col-span-8 flex flex-col gap-6">
                    {/* A. ACTIVE PROJECTS MATRIX */}
                    <section className="bg-panel dark:bg-surface-container rounded-2xl p-5 sm:p-6 border border-outline-variant/40 shadow-level-2 flex flex-col gap-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                                <FaLayerGroup className="text-brand-orange text-base" />
                                <div>
                                    <h2 className="text-headline-sm text-text-main font-bold">
                                        Active Workspace Projects
                                    </h2>
                                    <p className="text-body-sm text-text-muted">
                                        Shared project boards across this workspace
                                    </p>
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 bg-card/70 dark:bg-surface-container-lowest p-1 rounded-xl border border-outline-variant/30">
                                {PROJECT_FILTER_TABS.map((tab) => {
                                    const active = projectFilter === tab.id;
                                    return (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            onClick={() => onProjectFilterChange(tab.id)}
                                            className={`px-2.5 py-1 rounded-lg text-label-md transition-colors cursor-pointer ${
                                                active
                                                    ? "bg-panel dark:bg-surface-container-high text-brand-orange font-semibold shadow-xs"
                                                    : "text-text-muted hover:text-text-main"
                                            }`}
                                        >
                                            {tab.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {filteredProjects.length > 0 ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {filteredProjects.map((project) => (
                                    <ProjectMatrixCard
                                        key={project.id}
                                        project={project}
                                        onOpenProject={onOpenProject}
                                    />
                                ))}
                            </div>
                        ) : (
                            <div className="p-8 rounded-xl border border-dashed border-outline-variant/40 text-center flex flex-col items-center gap-3">
                                <p className="text-body-md text-text-muted">
                                    {totalProjectsCount === 0
                                        ? "No projects have been created in this workspace yet."
                                        : "No projects match your current filter."}
                                </p>
                                {totalProjectsCount === 0 ? (
                                    <SecondaryBtn
                                        type="button"
                                        onClick={onNavigateProjects}
                                        text="Open Projects"
                                        className="px-4 py-2 rounded-lg text-label-md"
                                    />
                                ) : (
                                    <SecondaryBtn
                                        type="button"
                                        onClick={onResetProjectFilters}
                                        text="Reset Filters"
                                        className="px-4 py-2 rounded-lg text-label-md"
                                    />
                                )}
                            </div>
                        )}
                    </section>

                    {/* B. SPRINT EXECUTION QUEUE */}
                    <section className="bg-panel dark:bg-surface-container rounded-2xl p-5 sm:p-6 border border-outline-variant/40 shadow-level-2 flex flex-col gap-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                                <FaTasks className="text-brand-orange text-base" />
                                <div>
                                    <h2 className="text-headline-sm text-text-main font-bold">
                                        Sprint Execution Queue
                                    </h2>
                                    <p className="text-body-sm text-text-muted">
                                        {isManager
                                            ? "Manager mode: assign, audit, or toggle any squad task"
                                            : "Member mode: view squad queue and check off tasks assigned to you"}
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-2 flex-wrap">
                                <div className="flex items-center gap-1 bg-card/70 dark:bg-surface-container-lowest p-1 rounded-xl border border-outline-variant/30">
                                    {TASK_FILTER_TABS.map((tab) => (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            onClick={() => onTaskFilterChange(tab.id)}
                                            className={`px-2.5 py-1 rounded-lg text-label-md transition-colors cursor-pointer ${
                                                taskFilter === tab.id
                                                    ? "bg-panel dark:bg-surface-container-high text-brand-orange font-semibold shadow-xs"
                                                    : "text-text-muted hover:text-text-main"
                                            }`}
                                        >
                                            {tab.label}
                                        </button>
                                    ))}
                                </div>

                                <GhostBtn
                                    type="button"
                                    onClick={onNavigateTasks}
                                    text={isManager ? "Manage Tasks" : "My Tasks"}
                                    icon={<FaArrowRight className="text-[10px]" />}
                                    position="right"
                                    className="text-label-md px-3 py-1.5"
                                />
                            </div>
                        </div>

                        <div className="divide-y divide-outline-variant/30 border border-outline-variant/30 rounded-xl overflow-hidden bg-surface-container-lowest/50">
                            {filteredTasks.length > 0 ? (
                                filteredTasks.map((task) => (
                                    <SprintQueueRow
                                        key={task.id}
                                        task={task}
                                        isManager={isManager}
                                        isPending={pendingTaskIds.has(task.id)}
                                        onToggleTask={onToggleTask}
                                    />
                                ))
                            ) : (
                                <div className="p-8 text-center text-body-md text-text-muted">
                                    {totalTasksCount === 0
                                        ? "No tasks have been created in this workspace yet."
                                        : "No tasks match your current filter."}
                                </div>
                            )}
                        </div>
                    </section>
                </div>

                {/* RIGHT COLUMN (4 COLS) */}
                <aside className="xl:col-span-4 flex flex-col gap-6">
                    {/* A. TASK VELOCITY TELEMETRY */}
                    <section className="bg-panel dark:bg-surface-container rounded-2xl p-5 border border-outline-variant/40 shadow-level-2 flex flex-col gap-4">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <FaChartLine className="text-brand-cyan text-sm" />
                                <h3 className="text-title-md font-bold text-text-main">
                                    Weekly Completion Trend
                                </h3>
                            </div>
                            <span className="badge-completed text-label-caps px-2 py-0.5 rounded">
                                {weeklyAvg} / wk Avg
                            </span>
                        </div>

                        <div className="grid grid-cols-5 gap-2.5 items-end h-32 pt-4 px-2 bg-surface-container-lowest/70 rounded-xl border border-outline-variant/30 p-3">
                            {velocityBars.map((bar) => {
                                const barHeight =
                                    bar.completedCount > 0 ? Math.max(14, bar.pct) : 4;
                                return (
                                    <div
                                        key={bar.label}
                                        title={`${bar.rangeLabel}: ${bar.completedCount} completed, ${bar.createdCount} created`}
                                        className="flex flex-col items-center gap-1.5 h-full justify-end"
                                    >
                                        <span className="text-[10px] font-mono text-text-muted">
                                            {bar.completedCount}
                                        </span>
                                        <div
                                            style={{ height: `${barHeight}%` }}
                                            className={`w-full rounded-t-md transition-all ${
                                                bar.completedCount === 0
                                                    ? "bg-outline-variant/30"
                                                    : bar.active
                                                    ? "bg-gradient-to-t from-brand-orange-dark to-amber-400 shadow-orange-glow"
                                                    : "bg-brand-cyan/30 hover:bg-brand-cyan/50"
                                            }`}
                                        />
                                        <span
                                            className={`text-[11px] font-mono whitespace-nowrap ${
                                                bar.active
                                                    ? "text-brand-orange font-bold"
                                                    : "text-text-muted"
                                            }`}
                                        >
                                            {bar.label}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>

                        <div className="flex items-center justify-between text-body-sm text-text-muted pt-1">
                            <span>Open Queue: {openTasksCount} tasks</span>
                            {attentionCount > 0 ? (
                                <span className="text-error font-mono font-semibold flex items-center gap-1">
                                    <FaExclamationTriangle className="text-xs" />
                                    {blockedTasksCount} Blocked • {overdueTasksCount} Overdue
                                </span>
                            ) : (
                                <span className="text-brand-emerald font-mono font-semibold flex items-center gap-1">
                                    <FaCheckCircle className="text-xs" /> No Blocked Tasks
                                </span>
                            )}
                        </div>
                    </section>

                    {/* B. ACTIVE SQUAD ROSTER */}
                    <section className="bg-panel dark:bg-surface-container rounded-2xl p-5 border border-outline-variant/40 shadow-level-2 flex flex-col gap-4">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <FaUsers className="text-brand-orange text-sm" />
                                <h3 className="text-title-md font-bold text-text-main">
                                    Squad Roster ({squadRoster.length})
                                </h3>
                            </div>
                            {isManager && (
                                <button
                                    type="button"
                                    onClick={onNavigateMembers}
                                    className="text-label-md text-brand-orange hover:underline cursor-pointer"
                                >
                                    Manage
                                </button>
                            )}
                        </div>

                        <div className="flex flex-col gap-3">
                            {squadRoster.map((member) => (
                                <div
                                    key={member.id}
                                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-card/50 dark:bg-surface-container-low border border-outline-variant/30"
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className="relative shrink-0">
                                            <MemberAvatar
                                                src={member.avatarUrl}
                                                name={member.name}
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
                                            <p className="text-label-lg text-text-main font-semibold truncate">
                                                {member.name}
                                            </p>
                                            <p className="text-body-sm text-text-muted truncate">
                                                {member.roleLabel}
                                            </p>
                                        </div>
                                    </div>

                                    <span
                                        title={member.currentTaskTitle || undefined}
                                        className="px-2 py-0.5 rounded bg-brand-orange/15 text-brand-orange border border-brand-orange/30 text-[11px] font-mono font-semibold shrink-0"
                                    >
                                        {member.currentTaskCode
                                            ? member.currentTaskCode
                                            : member.activeTasksCount > 0
                                            ? `${member.activeTasksCount} active`
                                            : "Idle"}
                                    </span>
                                </div>
                            ))}
                        </div>

                        <SecondaryBtn
                            type="button"
                            onClick={onNavigateFiles}
                            text="Workspace Shared Files"
                            icon={<FaRegFileAlt className="text-xs text-brand-cyan" />}
                            position="left"
                            className="w-full py-2.5 rounded-xl text-label-md"
                        />
                    </section>

                    {/* C. LIVE TELEMETRY & ACTIVITY STREAM */}
                    <section className="bg-panel dark:bg-surface-container rounded-2xl p-5 border border-outline-variant/40 shadow-level-2 flex flex-col gap-4">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <FaHistory className="text-brand-orange text-sm" />
                                <h3 className="text-title-md font-bold text-text-main">
                                    Recent Activities
                                </h3>
                            </div>
                            <span className="text-[11px] font-mono text-text-muted">
                                WORKSPACE LOG
                            </span>
                        </div>

                        {activities.length > 0 ? (
                            <div className="relative flex flex-col gap-4 pl-3">
                                <div className="absolute left-[15px] top-2.5 bottom-2.5 w-[1.5px] bg-outline-variant/40" />

                                {activities.map((ev) => (
                                    <div
                                        key={ev.id}
                                        className="relative flex items-start justify-between gap-2.5"
                                    >
                                        <div className="flex items-start gap-3 min-w-0">
                                            <span
                                                className={`relative z-10 mt-1.5 w-2 h-2 rounded-full shrink-0 ring-4 ring-panel dark:ring-surface-container ${ev.dotColor}`}
                                            />
                                            <p className="text-body-sm text-text-muted leading-snug">
                                                <strong className="text-text-main font-semibold">
                                                    {ev.actorName}
                                                </strong>{" "}
                                                {ev.summary}
                                            </p>
                                        </div>
                                        <span className="text-[11px] font-mono text-text-muted shrink-0">
                                            {ev.time}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="text-body-sm text-text-muted py-4 text-center border border-dashed border-outline-variant/30 rounded-xl">
                                No activity recorded in this workspace yet.
                            </p>
                        )}
                    </section>
                </aside>
            </div>
        );
    }
);

WorkspaceTaskBoard.displayName = "WorkspaceTaskBoard";

export default WorkspaceTaskBoard;
