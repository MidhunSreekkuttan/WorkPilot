const MONTH_FORMATTER = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
});

export const formatRelativeTime = (dateValue) => {
    if (!dateValue) return "Just now";
    const timestamp = new Date(dateValue).getTime();
    if (Number.isNaN(timestamp)) return "Just now";

    const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
    if (minutes < 1) return "Just now";
    if (minutes < 60) return `${minutes}m ago`;

    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;

    const days = Math.floor(hours / 24);
    return `${days}d ago`;
};

export const formatShortDate = (dateValue) => {
    if (!dateValue) return null;
    const dateOnlyMatch =
        typeof dateValue === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue);
    const parsed = dateOnlyMatch
        ? new Date(
              Number(dateOnlyMatch[1]),
              Number(dateOnlyMatch[2]) - 1,
              Number(dateOnlyMatch[3])
          )
        : new Date(dateValue);
    if (Number.isNaN(parsed.getTime())) return null;
    return MONTH_FORMATTER.format(parsed);
};

export const formatTaskDue = (dueDate, completed) => {
    if (completed) return "Completed";
    const formatted = formatShortDate(dueDate);
    return formatted ? `Due ${formatted}` : "No due date";
};

export const getProjectVisualStyle = (status) => {
    switch (status) {
        case "completed":
            return {
                badgeClass: "badge-completed",
                barColor: "from-brand-emerald to-teal-400",
            };
        case "active":
            return {
                badgeClass: "badge-in-progress",
                barColor: "from-brand-orange to-amber-400",
            };
        case "on_hold":
            return {
                badgeClass: "badge-review",
                barColor: "from-brand-cyan to-sky-400",
            };
        default:
            return {
                badgeClass:
                    "bg-card dark:bg-surface-container-highest text-text-muted border border-outline-variant/40",
                barColor: "from-text-muted/60 to-text-muted/40",
            };
    }
};

export const getTaskStatusBadgeClass = (status) => {
    switch (status) {
        case "completed":
            return "badge-completed";
        case "in_review":
            return "badge-review";
        case "blocked":
            return "bg-error/15 text-error border border-error/30";
        case "todo":
            return "bg-card dark:bg-surface-container-highest text-text-muted border border-outline-variant/40";
        default:
            return "badge-in-progress";
    }
};

export const getActivityDotColor = (action) => {
    if (!action) return "bg-brand-orange";
    if (action.includes("delete") || action.includes("removed")) return "bg-error";
    if (action.includes("create") || action.includes("completed")) return "bg-brand-emerald";
    if (action.includes("comment") || action.includes("attachment")) return "bg-brand-cyan";
    return "bg-brand-orange";
};

