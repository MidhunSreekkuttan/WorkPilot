import { memo, useEffect, useState } from "react";
import { FaBolt, FaClipboardList, FaFolderOpen, FaPlus, FaSearch } from "react-icons/fa";
import { PrimaryBtn, SecondaryBtn } from "../../../../configs/UseBtn";
import RefreshDataButton from "../../../../components/RefreshDataButton";

const WorkspaceHeader = memo(
    ({
        workspaceId,
        workspaceSlug,
        workspaceName,
        isManager,
        attentionCount,
        deadlineSummary,
        searchQuery,
        onSearchChange,
        onNavigateProjects,
        onNavigateMyTasks,
        onOpenAssignModal,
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

        return (
            <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-primary-container/35 via-panel to-secondary-container/25 dark:from-surface-container-high dark:via-surface-container dark:to-surface-container-lowest border border-outline-variant/40 p-5 sm:p-7 shadow-level-2">
                <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-brand-orange/15 blur-3xl pointer-events-none" />
                <div className="absolute -bottom-24 left-1/3 w-64 h-64 rounded-full bg-brand-cyan/10 blur-3xl pointer-events-none" />

                <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                    <div className="flex flex-col gap-2.5 max-w-2xl">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-panel/90 dark:bg-surface-container-highest border border-outline-variant/40 text-label-caps text-brand-orange font-mono">
                                <span className="w-2 h-2 rounded-full bg-brand-orange animate-ping" />
                                {(workspaceSlug || "WORKSPACE").toUpperCase()} •{" "}
                                {isManager ? "MANAGER COMMAND" : "MEMBER VIEW"}
                            </span>

                            <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-label-caps font-mono border ${
                                    attentionCount === 0
                                        ? "bg-brand-emerald/15 border-brand-emerald/30 text-brand-emerald"
                                        : "bg-error/15 border-error/30 text-error"
                                }`}
                            >
                                <FaBolt className="text-[10px]" />
                                {attentionCount === 0
                                    ? "ON TRACK"
                                    : `${attentionCount} ATTENTION NEEDED`}
                            </span>

                            <span className="text-xs font-mono text-text-muted">
                                {deadlineSummary}
                            </span>
                        </div>

                        <h2 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight text-text-main">
                            {isManager
                                ? "Operational Command & Task Dispatch"
                                : "Workspace Overview & Sprint Progress"}
                        </h2>
                        <p className="text-body-md text-text-muted">
                            {isManager
                                ? "Monitor squad velocity, orchestrate project deliverables, and assign tasks in "
                                : "Track your assigned deliverables, inspect project progress, and stay synced with your squad in "}
                            <span className="text-text-main font-semibold font-mono">
                                {workspaceName || `Workspace #${workspaceId}`}
                            </span>
                            .
                        </p>
                    </div>

                    <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3 shrink-0">
                        <div className="relative flex items-center min-w-[200px]">
                            <FaSearch className="absolute left-3.5 text-text-muted text-xs pointer-events-none" />
                            <input
                                type="text"
                                value={localSearch}
                                onChange={(e) => setLocalSearch(e.target.value)}
                                placeholder="Filter projects or #WP-ID..."
                                className="input-kinetic pl-9 bg-surface-container-lowest h-10 text-body-sm"
                            />
                        </div>

                        <RefreshDataButton
                            queryKeys={[["workspace-overview", workspaceId]]}
                            compact
                            showTimestamp={false}
                        />

                        <SecondaryBtn
                            type="button"
                            onClick={onNavigateProjects}
                            text="Projects"
                            icon={<FaFolderOpen className="text-xs text-brand-cyan" />}
                            position="left"
                            className="px-4 py-2.5 rounded-lg text-label-md whitespace-nowrap"
                        />

                        {isManager ? (
                            <PrimaryBtn
                                type="button"
                                onClick={onOpenAssignModal}
                                text="Assign Task"
                                icon={<FaPlus className="text-xs" />}
                                position="left"
                                className="px-4 py-2.5 rounded-lg text-label-md whitespace-nowrap"
                            />
                        ) : (
                            <PrimaryBtn
                                type="button"
                                onClick={onNavigateMyTasks}
                                text="My Tasks"
                                icon={<FaClipboardList className="text-xs" />}
                                position="left"
                                className="px-4 py-2.5 rounded-lg text-label-md whitespace-nowrap"
                            />
                        )}
                    </div>
                </div>
            </section>
        );
    }
);

WorkspaceHeader.displayName = "WorkspaceHeader";

export default WorkspaceHeader;
