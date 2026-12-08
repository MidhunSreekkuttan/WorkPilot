import { memo } from "react";

const WorkspaceQuickStats = memo(({ kpiCards }) => {
    return (
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4">
            {kpiCards.map((card) => {
                const Icon = card.icon;
                return (
                    <div
                        key={card.id}
                        className="bg-panel dark:bg-surface-container rounded-2xl p-4 sm:p-5 border border-outline-variant/40 shadow-level-2 card-kinetic-interactive flex flex-col justify-between gap-3"
                    >
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-label-md text-text-muted font-medium">
                                {card.label}
                            </span>
                            <div
                                className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${card.accent}`}
                            >
                                <Icon className="text-sm" />
                            </div>
                        </div>

                        <div className="flex items-baseline justify-between gap-2">
                            <span className="text-2xl sm:text-3xl font-extrabold font-display text-text-main tracking-tight">
                                {card.value}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-card dark:bg-surface-container-highest text-[11px] font-mono font-semibold text-brand-orange">
                                {card.delta}
                            </span>
                        </div>

                        <p className="text-body-sm text-text-muted border-t border-outline-variant/25 pt-2">
                            {card.subtext}
                        </p>
                    </div>
                );
            })}
        </section>
    );
});

WorkspaceQuickStats.displayName = "WorkspaceQuickStats";

export default WorkspaceQuickStats;