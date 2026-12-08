import { memo } from "react";
import { FaComments, FaLayerGroup, FaUserMinus } from "react-icons/fa";
import { FriendAvatar, SharedWorkspaceBadges } from "./FriendSharedUI";

const FriendCard = memo(
  ({
    friend,
    isOnline,
    invitableWorkspaces = [],
    canInvite,
    inviteDisabledReason = "",
    onMessage,
    onInvite,
    onRemove,
  }) => {
    const isInvitable =
      typeof canInvite === "boolean"
        ? canInvite
        : invitableWorkspaces.length > 0;
    return (
      <div className="bg-card/50 dark:bg-surface-container-low rounded-xl p-4 sm:p-5 border border-outline-variant/40 shadow-level-2 card-kinetic-interactive flex flex-col justify-between gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <FriendAvatar
              src={friend.avatar_url}
              name={friend.full_name}
              online={isOnline}
            />
            <div className="min-w-0">
              <h2 className="text-title-md font-bold text-text-main truncate leading-snug">
                {friend.full_name}
              </h2>
              <p className="text-xs font-mono text-text-muted truncate">
                @{friend.username}
                {friend.job_title ? ` • ${friend.job_title}` : ""}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onRemove(friend)}
            title="Remove friend"
            aria-label={`Remove ${friend.full_name}`}
            className="p-2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-text-placeholder hover:text-error hover:bg-error/10 transition-colors cursor-pointer shrink-0"
          >
            <FaUserMinus className="text-xs" />
          </button>
        </div>

        <SharedWorkspaceBadges person={friend} />

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onMessage(friend)}
            className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-panel/80 dark:bg-surface-container border border-outline-variant/40 text-label-md font-semibold text-text-main hover:border-brand-orange hover:text-brand-orange hover:bg-brand-orange/5 transition-all cursor-pointer"
          >
            <FaComments className="text-xs" />
            <span>Message</span>
          </button>

          <button
            type="button"
            disabled={!isInvitable}
            onClick={() => {
              if (isInvitable) onInvite(friend);
            }}
            title={
              isInvitable
                ? "Invite to Workspace"
                : inviteDisabledReason || "No eligible workspaces to invite"
            }
            aria-label={
              isInvitable
                ? `Invite ${friend.full_name || friend.email} to workspace`
                : inviteDisabledReason || "Invite unavailable"
            }
            className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border text-xs font-semibold transition-all shrink-0 ${
              isInvitable
                ? "bg-brand-cyan/12 text-brand-cyan border-brand-cyan/30 hover:bg-brand-cyan/20 cursor-pointer"
                : "bg-surface-container/70 text-text-muted border-outline-variant/30 opacity-45 cursor-not-allowed"
            }`}
          >
            <FaLayerGroup className="text-xs" />
            <span>Invite</span>
          </button>
        </div>
      </div>
    );
  }
);

FriendCard.displayName = "FriendCard";

export default FriendCard;