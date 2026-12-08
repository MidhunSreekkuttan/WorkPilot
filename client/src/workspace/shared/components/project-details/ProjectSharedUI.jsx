import { memo, useState } from "react";
import { resolveBackendUrl } from "../../../../configs/AxiosInstance";
import { getInitials, getRoleLabel } from "./projectDetailsHelpers";

export const UserAvatar = memo(
  ({
    src,
    name,
    sizeClass = "w-8 h-8",
    ringClass = "ring-2 ring-panel dark:ring-surface-container",
    title,
  }) => {
    const [failedSrc, setFailedSrc] = useState("");
    const resolvedSrc = resolveBackendUrl(src);
    const showImg = Boolean(resolvedSrc) && failedSrc !== resolvedSrc;

    if (showImg) {
      return (
        <img
          src={resolvedSrc}
          alt={name || "Team member"}
          title={title || name}
          onError={() => setFailedSrc(resolvedSrc)}
          className={`${sizeClass} rounded-full object-cover ${ringClass} shrink-0`}
        />
      );
    }

    return (
      <div
        title={title || name}
        className={`${sizeClass} rounded-full bg-brand-orange/15 text-brand-orange border border-brand-orange/30 text-[10px] font-mono font-bold flex items-center justify-center ${ringClass} shrink-0`}
      >
        {getInitials(name)}
      </div>
    );
  }
);

UserAvatar.displayName = "ProjectUserAvatar";

export const ActorIdentity = memo(({ actor, emptyLabel = "Unassigned" }) => {
  if (!actor) {
    return (
      <div className="flex items-center gap-2 min-w-0">
        <div className="w-7 h-7 rounded-full bg-card dark:bg-surface-container-highest border border-dashed border-outline-variant/50 text-text-placeholder text-[10px] font-mono flex items-center justify-center shrink-0">
          —
        </div>
        <span className="text-xs text-text-placeholder italic truncate">
          {emptyLabel}
        </span>
      </div>
    );
  }

  const roleText = getRoleLabel(actor);

  return (
    <div className="flex items-center gap-2 min-w-0">
      <UserAvatar
        src={actor.avatar_url}
        name={actor.full_name}
        sizeClass="w-7 h-7"
        ringClass="ring-1 ring-outline-variant/40"
      />
      <div className="min-w-0">
        <p className="text-xs font-semibold text-text-main truncate">
          {actor.full_name}
        </p>
        {roleText && (
          <p className="text-[11px] text-text-muted truncate">{roleText}</p>
        )}
      </div>
    </div>
  );
});

ActorIdentity.displayName = "ProjectActorIdentity";

