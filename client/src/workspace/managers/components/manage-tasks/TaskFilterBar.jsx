import { memo, useEffect, useState } from "react";
import { FaFilter, FaSearch } from "react-icons/fa";
import {
  TASK_PRIORITY_OPTIONS,
  TASK_STATUS_COLUMNS,
} from "../../../../configs/taskHelpers";
import { GhostBtn } from "../../../../configs/UseBtn";

const TaskFilterBar = memo(
  ({
    workspaceProjects,
    projectFilter,
    statusFilter,
    priorityFilter,
    searchQuery,
    onProjectFilterChange,
    onStatusFilterChange,
    onPriorityFilterChange,
    onSearchChange,
    onReset,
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

    const handleResetClick = () => {
      setLocalSearch("");
      onReset();
    };

    const hasActiveFilters =
      statusFilter !== "all" ||
      priorityFilter !== "all" ||
      projectFilter !== "all" ||
      localSearch.trim() !== "";

    return (
      <section className="bg-panel dark:bg-surface-container rounded-2xl p-4 border border-outline-variant/40 shadow-level-2 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3.5">
        <div className="relative w-full lg:flex-1 min-w-0 flex items-center">
          <FaSearch className="absolute left-3.5 text-text-muted text-xs pointer-events-none" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder="Search by WP ID, title, assignee, creator, or project..."
            className="input-kinetic pl-9 bg-surface-container-lowest h-10"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          <div className="hidden sm:inline-flex items-center gap-1.5 text-label-md text-text-muted mr-1">
            <FaFilter className="text-xs text-brand-orange" />
            <span>Filters:</span>
          </div>

          <select
            aria-label="Filter by project"
            value={projectFilter}
            onChange={(e) => onProjectFilterChange(e.target.value)}
            className="h-10 px-3 rounded-lg bg-surface-container-lowest border border-outline-variant/50 text-body-sm text-text-main focus:outline-none focus:border-brand-orange cursor-pointer w-full sm:w-auto sm:max-w-[200px]"
          >
            <option value="all">All Projects</option>
            {workspaceProjects.map((proj) => (
              <option key={proj.id} value={proj.id}>
                {proj.code} • {proj.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
            className="h-10 px-3 rounded-lg bg-surface-container-lowest border border-outline-variant/50 text-body-sm text-text-main focus:outline-none focus:border-brand-orange cursor-pointer flex-1 sm:flex-initial min-w-[130px]"
          >
            <option value="all">All Statuses</option>
            {TASK_STATUS_COLUMNS.map((st) => (
              <option key={st.id} value={st.id}>
                {st.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => onPriorityFilterChange(e.target.value)}
            className="h-10 px-3 rounded-lg bg-surface-container-lowest border border-outline-variant/50 text-body-sm text-text-main focus:outline-none focus:border-brand-orange cursor-pointer flex-1 sm:flex-initial min-w-[130px]"
          >
            <option value="all">All Priorities</option>
            {TASK_PRIORITY_OPTIONS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label} Priority
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <GhostBtn
              type="button"
              onClick={handleResetClick}
              text="Reset"
              className="text-xs px-3 py-2 rounded-lg"
            />
          )}
        </div>
      </section>
    );
  }
);

TaskFilterBar.displayName = "TaskFilterBar";

export default TaskFilterBar;