import { memo, useState } from "react";
import { FaLayerGroup, FaUsers } from "react-icons/fa";
import { resolveBackendUrl } from "../../configs/AxiosInstance";
import { getInitials } from "../../configs/taskHelpers";

export const FriendAvatar = memo(({ src, name, online = false, sizeClass = "w-12 h-12" }) => {
  const [failedSrc, setFailedSrc] = useState("");
  const resolvedSrc = resolveBackendUrl(src);
  const showImage = Boolean(resolvedSrc) && failedSrc !== resolvedSrc;

  return (
    <div className="relative shrink-0">
      {showImage ? (
        <img
          src={resolvedSrc}
          alt={name || "User"}
          onError={() => setFailedSrc(resolvedSrc)}
          className={`${sizeClass} rounded-full object-cover ring-2 ring-surface-container-highest`}
        />
      ) : (
        <div
          className={`${sizeClass} rounded-full bg-brand-orange/15 text-brand-orange border border-brand-orange/30 font-mono font-bold text-sm flex items-center justify-center ring-2 ring-surface-container-highest`}
        >
          {getInitials(name)}
        </div>
      )}
      {online && (
        <span
          title="Online now"
          className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-brand-emerald border-2 border-panel dark:border-surface-container-low"
        />
      )}
    </div>
  );
});

FriendAvatar.displayName = "FriendAvatar";

export const SharedWorkspaceBadges = memo(({ person }) => {
  const sharedList = Array.isArray(person?.shared_workspaces)
    ? person.shared_workspaces
    : [];
  const mutualCount = Number(person?.mutual_friends_count) || 0;

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
      {sharedList.length > 0 ? (
        <>
          {sharedList.slice(0, 2).map((ws) => (
            <span
              key={ws.id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-brand-cyan/12 text-brand-cyan border border-brand-cyan/30 font-medium max-w-[150px] truncate"
            >
              <FaLayerGroup className="text-[10px] shrink-0" />
              <span className="truncate">{ws.name}</span>
            </span>
          ))}
          {sharedList.length > 2 && (
            <span className="px-1.5 py-0.5 rounded-md bg-card dark:bg-surface-container-highest text-text-muted font-mono">
              +{sharedList.length - 2} more
            </span>
          )}
        </>
      ) : (
        <span className="text-text-placeholder">No shared workspaces yet</span>
      )}

      {mutualCount > 0 && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-brand-emerald/12 text-brand-emerald border border-brand-emerald/30 font-mono">
          <FaUsers className="text-[10px]" />
          {mutualCount} mutual
        </span>
      )}
    </div>
  );
});

SharedWorkspaceBadges.displayName = "SharedWorkspaceBadges";

export const CardSkeletonGrid = memo(({ count = 6 }) => (
  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
    {Array.from({ length: count }).map((_, index) => (
      <div
        key={index}
        className="h-48 rounded-xl bg-card/50 dark:bg-surface-container-low border border-outline-variant/40 p-5 animate-pulse flex flex-col justify-between"
      >
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-full bg-card dark:bg-surface-container-highest shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-2/3 rounded bg-card dark:bg-surface-container-highest" />
            <div className="h-3 w-1/2 rounded bg-card/80 dark:bg-surface-container-highest/70" />
          </div>
        </div>
        <div className="h-3 w-4/5 rounded bg-card/70 dark:bg-surface-container-highest/60" />
        <div className="h-9 w-full rounded-lg bg-card dark:bg-surface-container-highest" />
      </div>
    ))}
  </div>
));

CardSkeletonGrid.displayName = "CardSkeletonGrid";

