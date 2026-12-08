const PULSE_DELAYS = ["0ms", "90ms", "180ms", "270ms", "360ms", "450ms"];

const SyncPill = ({ label = "Syncing workspace..." }) => (
  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-card/80 dark:bg-surface-container-low border border-outline-variant/30 text-[11px] font-mono text-text-muted shrink-0">
    <span className="inline-flex gap-1">
      <span className="w-1.5 h-1.5 rounded-full bg-brand-orange animate-bounce" />
      <span
        className="w-1.5 h-1.5 rounded-full bg-brand-orange animate-bounce"
        style={{ animationDelay: "120ms" }}
      />
      <span
        className="w-1.5 h-1.5 rounded-full bg-brand-orange animate-bounce"
        style={{ animationDelay: "240ms" }}
      />
    </span>
    <span>{label}</span>
  </div>
);

const HeaderSkeleton = ({ label, hasCta = true }) => (
  <section className="bg-panel dark:bg-surface-container rounded-2xl p-5 sm:p-6 border border-outline-variant/40 shadow-level-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-pulse">
    <div className="flex items-center gap-3.5 min-w-0 flex-1">
      <div className="w-12 h-12 rounded-xl bg-brand-orange/15 border border-brand-orange/25 shrink-0" />
      <div className="space-y-2.5 flex-1 min-w-0 max-w-md">
        <div className="h-5 w-36 sm:w-64 max-w-full rounded-full bg-outline-variant/35" />
        <div className="h-3 w-44 sm:w-80 max-w-full rounded-full bg-outline-variant/25" />
      </div>
    </div>
    <div className="flex items-center gap-3 shrink-0">
      <SyncPill label={label} />
      {hasCta && (
        <div className="h-10 w-36 rounded-xl bg-brand-orange/20 border border-brand-orange/25" />
      )}
    </div>
  </section>
);

const KpiGridSkeleton = ({ count = 4 }) => {
  const colsClass =
    count === 3
      ? "grid-cols-1 sm:grid-cols-3"
      : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4";
  return (
    <section className={`grid ${colsClass} gap-4`}>
      {Array.from({ length: count }, (_, idx) => (
        <div
          key={`kpi-sk-${idx}`}
          className="bg-panel dark:bg-surface-container rounded-2xl p-5 border border-outline-variant/40 shadow-level-2 space-y-3 animate-pulse"
          style={{ animationDelay: PULSE_DELAYS[idx % PULSE_DELAYS.length] }}
        >
          <div className="flex items-center justify-between">
            <div className="h-3 w-24 rounded-full bg-outline-variant/30" />
            <div className="w-8 h-8 rounded-lg bg-outline-variant/25" />
          </div>
          <div className="h-7 w-16 rounded-lg bg-outline-variant/35" />
          <div className="h-2.5 w-32 rounded-full bg-outline-variant/20" />
        </div>
      ))}
    </section>
  );
};

const FilterBarSkeleton = ({ tabs = 3 }) => (
  <section className="bg-panel dark:bg-surface-container rounded-2xl p-4 border border-outline-variant/40 shadow-level-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3.5 animate-pulse">
    <div className="h-10 flex-1 rounded-xl bg-surface-container-lowest border border-outline-variant/30" />
    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar bg-surface-container-lowest p-1.5 rounded-xl border border-outline-variant/30">
      {Array.from({ length: tabs }, (_, idx) => (
        <div
          key={`tab-sk-${idx}`}
          className={`h-7 w-20 rounded-lg ${
            idx === 0 ? "bg-brand-orange/20" : "bg-outline-variant/20"
          }`}
        />
      ))}
    </div>
  </section>
);

const CardGridBodySkeleton = ({ count = 6 }) => (
  <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
    {Array.from({ length: count }, (_, idx) => (
      <div
        key={`card-sk-${idx}`}
        className="bg-panel dark:bg-surface-container rounded-2xl p-5 border border-outline-variant/40 shadow-level-2 space-y-4 animate-pulse"
        style={{ animationDelay: PULSE_DELAYS[idx % PULSE_DELAYS.length] }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-brand-cyan/15 border border-brand-cyan/25 shrink-0" />
            <div className="space-y-2 flex-1 min-w-0">
              <div className="h-4 w-3/4 rounded-full bg-outline-variant/35" />
              <div className="h-2.5 w-1/2 rounded-full bg-outline-variant/25" />
            </div>
          </div>
          <div className="h-5 w-14 rounded-full bg-brand-orange/15 shrink-0" />
        </div>

        <div className="space-y-2">
          <div className="h-2.5 w-full rounded-full bg-outline-variant/20" />
          <div className="h-2 w-full rounded-full bg-outline-variant/25 overflow-hidden">
            <div className="h-full w-2/5 rounded-full bg-brand-orange/30" />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-outline-variant/25">
          <div className="flex -space-x-2">
            {[0, 1, 2].map((avatarIdx) => (
              <div
                key={avatarIdx}
                className="w-7 h-7 rounded-full bg-outline-variant/30 ring-2 ring-panel dark:ring-surface-container"
              />
            ))}
          </div>
          <div className="h-7 w-20 rounded-lg bg-brand-orange/15" />
        </div>
      </div>
    ))}
  </section>
);

const TableBodySkeleton = ({ rows = 6 }) => (
  <section className="bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/40 shadow-level-2 overflow-hidden">
    <div className="h-11 bg-surface-container-low border-b border-outline-variant/40 px-5 flex items-center justify-between animate-pulse">
      <div className="h-2.5 w-28 rounded-full bg-outline-variant/30" />
      <div className="h-2.5 w-20 rounded-full bg-outline-variant/25" />
    </div>
    <div className="divide-y divide-outline-variant/25">
      {Array.from({ length: rows }, (_, idx) => (
        <div
          key={`row-sk-${idx}`}
          className="px-5 py-4 flex items-center justify-between gap-4 animate-pulse"
          style={{ animationDelay: PULSE_DELAYS[idx % PULSE_DELAYS.length] }}
        >
          <div className="flex items-center gap-3.5 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-full bg-card dark:bg-surface-container-high border border-outline-variant/30 shrink-0" />
            <div className="space-y-2 flex-1 min-w-0 max-w-xs">
              <div className="h-3.5 w-32 sm:w-40 max-w-full rounded-full bg-outline-variant/35" />
              <div className="h-2.5 w-40 sm:w-56 max-w-full rounded-full bg-outline-variant/25" />
            </div>
          </div>
          <div className="hidden sm:block h-6 w-20 rounded-full bg-brand-cyan/15" />
          <div className="hidden md:block h-3 w-16 rounded-full bg-outline-variant/25" />
          <div className="h-8 w-24 rounded-lg bg-outline-variant/20 shrink-0" />
        </div>
      ))}
    </div>
  </section>
);

const SplitPanelSkeleton = () => (
  <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
    <div className="lg:col-span-8 min-w-0 space-y-6">
      <CardGridBodySkeleton count={4} />
      <TaskStreamSkeleton count={4} />
    </div>
    <div className="lg:col-span-4 min-w-0 space-y-6">
      <div className="bg-panel dark:bg-surface-container rounded-2xl p-5 border border-outline-variant/40 shadow-level-2 space-y-3 animate-pulse">
        <div className="h-4 w-32 rounded-full bg-outline-variant/35" />
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={`roster-sk-${idx}`}
            className="p-2.5 rounded-xl bg-surface-container-low border border-outline-variant/25 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-outline-variant/30" />
              <div className="space-y-1.5">
                <div className="h-3 w-24 rounded-full bg-outline-variant/35" />
                <div className="h-2 w-16 rounded-full bg-outline-variant/20" />
              </div>
            </div>
            <div className="h-5 w-14 rounded bg-brand-orange/15" />
          </div>
        ))}
      </div>
    </div>
  </section>
);

const SettingsBodySkeleton = () => (
  <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
    <div className="lg:col-span-8 min-w-0 bg-panel dark:bg-surface-container rounded-2xl p-6 border border-outline-variant/40 shadow-level-2 space-y-5 animate-pulse">
      <div className="h-5 w-44 rounded-full bg-outline-variant/35" />
      <div className="space-y-2">
        <div className="h-3 w-28 rounded-full bg-outline-variant/25" />
        <div className="h-10 w-full rounded-xl bg-surface-container-lowest border border-outline-variant/30" />
      </div>
      <div className="space-y-2">
        <div className="h-3 w-28 rounded-full bg-outline-variant/25" />
        <div className="h-24 w-full rounded-xl bg-surface-container-lowest border border-outline-variant/30" />
      </div>
      <div className="flex gap-3">
        {[0, 1, 2, 3, 4].map((idx) => (
          <div key={idx} className="w-9 h-9 rounded-xl bg-outline-variant/30" />
        ))}
      </div>
      <div className="flex justify-end pt-2">
        <div className="h-10 w-36 rounded-xl bg-brand-orange/25" />
      </div>
    </div>
    <div className="lg:col-span-4 min-w-0 space-y-6">
      <div className="bg-panel dark:bg-surface-container rounded-2xl p-6 border border-outline-variant/40 shadow-level-2 space-y-3 animate-pulse">
        <div className="h-4 w-36 rounded-full bg-outline-variant/35" />
        {[0, 1, 2].map((idx) => (
          <div key={idx} className="h-10 w-full rounded-xl bg-surface-container-low" />
        ))}
      </div>
    </div>
  </section>
);

export const TaskStreamSkeleton = ({ count = 5 }) => (
  <div
    role="status"
    aria-label="Loading tasks"
    className="bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/40 shadow-level-2 divide-y divide-outline-variant/25 overflow-hidden"
  >
    {Array.from({ length: count }, (_, idx) => (
      <div
        key={`task-sk-${idx}`}
        className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-pulse"
        style={{ animationDelay: PULSE_DELAYS[idx % PULSE_DELAYS.length] }}
      >
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <div className="w-1 h-10 rounded-full bg-brand-orange/40 shrink-0" />
          <div className="space-y-2 flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <div className="h-4 w-16 rounded bg-brand-cyan/20" />
              <div className="h-4 w-14 rounded-full bg-brand-orange/20" />
            </div>
            <div className="h-4 w-3/4 max-w-md rounded-full bg-outline-variant/35" />
            <div className="h-2.5 w-36 sm:w-48 max-w-full rounded-full bg-outline-variant/20" />
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <div className="w-7 h-7 rounded-full bg-outline-variant/30" />
          <div className="h-6 w-20 rounded-full bg-outline-variant/25" />
        </div>
      </div>
    ))}
  </div>
);

export const InspectorListSkeleton = ({ count = 2, label = "Syncing..." }) => (
  <div role="status" aria-label={label} className="flex flex-col gap-2">
    {Array.from({ length: count }, (_, idx) => (
      <div
        key={`insp-sk-${idx}`}
        className="p-3 rounded-xl bg-surface-container-lowest border border-outline-variant/30 flex items-center justify-between gap-3 animate-pulse"
        style={{ animationDelay: PULSE_DELAYS[idx % PULSE_DELAYS.length] }}
      >
        <div className="flex items-center gap-2.5 flex-1 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-outline-variant/25 shrink-0" />
          <div className="space-y-1.5 flex-1 min-w-0">
            <div className="h-3 w-36 rounded-full bg-outline-variant/35" />
            <div className="h-2.5 w-24 rounded-full bg-outline-variant/20" />
          </div>
        </div>
        <div className="h-6 w-12 rounded-lg bg-outline-variant/20 shrink-0" />
      </div>
    ))}
  </div>
);

export const WorkspaceSkeleton = ({
  variant = "workspace",
  message = "Syncing workspace...",
}) => {
  const isFullHeight = variant === "overview";

  return (
    <div
      role="status"
      aria-label={message}
      className={`${
        isFullHeight ? "min-h-dvh py-6 sm:py-8" : "min-h-[calc(100dvh-7.5rem)] py-4 sm:py-6"
      } surface-level-0 text-text-main select-none w-full flex-1 flex flex-col min-w-0`}
    >
      <main className="max-w-[1440px] w-full min-w-0 mx-auto px-3 sm:px-6 lg:px-8 flex flex-col gap-5 sm:gap-6">
        <HeaderSkeleton label={message} hasCta={variant !== "settings"} />

        {(variant === "overview" ||
          variant === "workspace" ||
          variant === "projects" ||
          variant === "tasks" ||
          variant === "project-detail") && <KpiGridSkeleton count={4} />}

        {variant === "files" && <KpiGridSkeleton count={3} />}

        {(variant === "overview" ||
          variant === "projects" ||
          variant === "tasks" ||
          variant === "members" ||
          variant === "files") && <FilterBarSkeleton tabs={4} />}

        {(variant === "overview" || variant === "projects") && (
          <CardGridBodySkeleton count={6} />
        )}

        {(variant === "members" || variant === "files") && (
          <TableBodySkeleton rows={6} />
        )}

        {variant === "tasks" && <TaskStreamSkeleton count={6} />}

        {(variant === "workspace" || variant === "project-detail") && (
          <SplitPanelSkeleton />
        )}

        {variant === "settings" && <SettingsBodySkeleton />}
      </main>
    </div>
  );
};

export default WorkspaceSkeleton;