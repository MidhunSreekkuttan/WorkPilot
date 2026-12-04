import { useCallback, useEffect, useMemo, useState } from "react";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { FaSyncAlt } from "react-icons/fa";

const formatRelativeTime = (timestamp) => {
    if (!timestamp || timestamp <= 0) return "";
    const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
    if (diffSeconds < 15) return "Updated just now";
    if (diffSeconds < 60) return `Updated ${diffSeconds}s ago`;
    const diffMinutes = Math.floor(diffSeconds / 60);
    if (diffMinutes < 60) return `Updated ${diffMinutes}m ago`;
    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) return `Updated ${diffHours}h ago`;
    return "Updated >1d ago";
};

const matchesAnyPrefix = (queryKey, targets) => {
    if (!Array.isArray(targets) || targets.length === 0) return true;
    const keyArr = Array.isArray(queryKey) ? queryKey : [queryKey];
    return targets.some((target) => {
        const prefix = Array.isArray(target) ? target : [target];
        return prefix.every((segment, index) => keyArr[index] === segment);
    });
};

/**
 * Reusable manual cache invalidation & background-sync status indicator.
 * Works seamlessly with staleTime: Infinity so users always know data freshness
 * and can force a live reload on demand.
 */
const RefreshDataButton = ({
    queryKeys = [],
    onRefresh,
    label = "Refresh",
    compact = false,
    showTimestamp = true,
    className = "",
}) => {
    const queryClient = useQueryClient();
    const [manualPending, setManualPending] = useState(false);
    const [updatedLabel, setUpdatedLabel] = useState("");

    const serializedTargets = useMemo(() => JSON.stringify(queryKeys), [queryKeys]);

    const activeFetchingCount = useIsFetching({
        predicate: (query) => matchesAnyPrefix(query.queryKey, queryKeys),
    });

    const isRefreshing = manualPending || activeFetchingCount > 0;

    const computeLatestLabel = useCallback(() => {
        const targets = JSON.parse(serializedTargets);
        const queries = queryClient.getQueryCache().findAll({
            predicate: (query) => matchesAnyPrefix(query.queryKey, targets),
        });
        let latest = 0;
        for (const q of queries) {
            if (q.state.dataUpdatedAt > latest) {
                latest = q.state.dataUpdatedAt;
            }
        }
        setUpdatedLabel(formatRelativeTime(latest));
    }, [queryClient, serializedTargets]);

    useEffect(() => {
        const initialTimer = setTimeout(computeLatestLabel, 0);
        const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
            if (event?.type === "updated") {
                computeLatestLabel();
            }
        });
        const intervalId = setInterval(computeLatestLabel, 30000);
        return () => {
            clearTimeout(initialTimer);
            clearInterval(intervalId);
            unsubscribe();
        };
    }, [queryClient, computeLatestLabel]);

    const handleRefresh = useCallback(async () => {
        if (isRefreshing) return;
        setManualPending(true);
        try {
            const targets = JSON.parse(serializedTargets);
            if (targets.length > 0) {
                await Promise.all(
                    targets.map((key) =>
                        queryClient.invalidateQueries({
                            queryKey: Array.isArray(key) ? key : [key],
                            refetchType: "all",
                        })
                    )
                );
            } else {
                await queryClient.invalidateQueries({ refetchType: "all" });
            }
            if (typeof onRefresh === "function") {
                await onRefresh();
            }
        } finally {
            setManualPending(false);
            computeLatestLabel();
        }
    }, [isRefreshing, serializedTargets, queryClient, onRefresh, computeLatestLabel]);

    return (
        <div className={`inline-flex items-center gap-2 ${className}`}>
            {showTimestamp && updatedLabel && (
                <span
                    className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-mono text-text-muted/85 px-2.5 py-1 rounded-full bg-panel/70 border border-outline-variant/25"
                    title="Cached snapshot timestamp"
                >
                    <span
                        className={`w-1.5 h-1.5 rounded-full ${
                            isRefreshing
                                ? "bg-brand-cyan animate-ping"
                                : "bg-brand-emerald"
                        }`}
                    />
                    {isRefreshing ? "Syncing..." : updatedLabel}
                </span>
            )}
            <button
                type="button"
                onClick={handleRefresh}
                disabled={isRefreshing}
                title={
                    updatedLabel
                        ? `${updatedLabel} — Click to fetch latest data`
                        : "Refresh latest data"
                }
                aria-label={label || "Refresh latest data"}
                className={`inline-flex items-center justify-center gap-2 rounded-xl border border-outline-variant/40 bg-panel hover:bg-card hover:border-brand-cyan/40 text-text-muted hover:text-text-main transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait ${
                    compact ? "p-2 text-xs" : "px-3 py-2 text-xs font-semibold"
                }`}
            >
                <FaSyncAlt
                    className={`text-brand-cyan transition-transform ${
                        isRefreshing ? "animate-spin" : ""
                    }`}
                />
                {!compact && label && <span>{isRefreshing ? "Refreshing..." : label}</span>}
            </button>
        </div>
    );
};

export default RefreshDataButton;