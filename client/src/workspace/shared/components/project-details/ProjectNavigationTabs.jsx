import { memo } from "react";
import {
  FaComments,
  FaFolderOpen,
  FaLayerGroup,
  FaTasks,
} from "react-icons/fa";

const TABS = [
  { id: "overview", label: "Overview", Icon: FaLayerGroup },
  { id: "tasks", label: "Tasks", Icon: FaTasks },
  { id: "discussion", label: "Discussion", Icon: FaComments },
  { id: "files", label: "Files", Icon: FaFolderOpen },
];

const ProjectNavigationTabs = memo(
  ({
    activeTab = "overview",
    onSelectTab,
    tasksCount = 0,
    unreadDiscussionCount = 0,
    filesCount = 0,
  }) => {
    const formattedUnread =
      unreadDiscussionCount > 99 ? "99+" : unreadDiscussionCount;

    return (
      <nav
        aria-label="Project sections"
        className="bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/40 p-1.5 shadow-level-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
      >
        {TABS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;

          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectTab(id)}
              className={`relative inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-label-md font-semibold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                isActive
                  ? "bg-brand-orange text-white shadow-orange-glow"
                  : "text-text-muted hover:text-text-main hover:bg-card/80 dark:hover:bg-surface-container-high/80"
              }`}
            >
              <Icon
                className={`text-sm ${
                  isActive ? "text-white" : "text-text-placeholder"
                }`}
              />
              <span>{label}</span>

              {id === "tasks" && tasksCount > 0 && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-bold ${
                    isActive
                      ? "bg-white/20 text-white"
                      : "bg-card dark:bg-surface-container-high text-text-muted border border-outline-variant/30"
                  }`}
                >
                  {tasksCount}
                </span>
              )}

              {id === "discussion" && unreadDiscussionCount > 0 && (
                <span
                  aria-label={`${unreadDiscussionCount} unread discussion messages`}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-bold ${
                    isActive
                      ? "bg-white text-brand-orange"
                      : "bg-brand-orange text-white shadow-orange-glow"
                  }`}
                >
                  {formattedUnread}
                </span>
              )}

              {id === "files" && filesCount > 0 && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-bold ${
                    isActive
                      ? "bg-white/20 text-white"
                      : "bg-card dark:bg-surface-container-high text-text-muted border border-outline-variant/30"
                  }`}
                >
                  {filesCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    );
  }
);

ProjectNavigationTabs.displayName = "ProjectNavigationTabs";

export default ProjectNavigationTabs;