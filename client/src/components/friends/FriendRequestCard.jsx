import { memo } from "react";
import { FaCheck, FaSpinner, FaTimes } from "react-icons/fa";
import { formatRelativeTime } from "../../configs/taskHelpers";
import { GhostBtn } from "../../configs/UseBtn";
import { FriendAvatar, SharedWorkspaceBadges } from "./FriendSharedUI";

const FriendRequestCard = memo(
  ({
    req,
    variant = "incoming",
    isOnline,
    isBusy,
    isAcceptPending = false,
    onAccept,
    onDecline,
    onCancel,
  }) => {
    const person = variant === "incoming" ? req.sender : req.receiver;
    if (!person) return null;

    if (variant === "outgoing") {
      return (
        <div className="bg-card/40 dark:bg-surface-container-low rounded-xl p-4 sm:px-5 border border-outline-variant/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <FriendAvatar
              src={person.avatar_url}
              name={person.full_name}
              online={isOnline}
            />
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-title-md font-bold text-text-main truncate">
                  {person.full_name}
                </p>
                <span className="text-xs font-mono text-text-muted">
                  @{person.username}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-brand-orange/12 text-brand-orange border border-brand-orange/30 text-[10px] font-mono font-semibold">
                  Pending
                </span>
              </div>
              <p className="text-xs text-text-muted">
                Sent {formatRelativeTime(req.created_at)}
                {person.job_title ? ` • ${person.job_title}` : ""}
              </p>
            </div>
          </div>

          <GhostBtn
            type="button"
            disabled={isBusy}
            onClick={() => onCancel(req.id)}
            text={isBusy ? "Cancelling..." : "Cancel Request"}
            icon={
              isBusy ? (
                <FaSpinner className="animate-spin text-xs" />
              ) : (
                <FaTimes className="text-xs" />
              )
            }
            position="left"
            className="text-xs w-full sm:w-auto min-h-[40px] px-3.5 py-2 border border-outline-variant/40 rounded-lg text-error hover:text-error justify-center sm:self-center disabled:opacity-55 disabled:cursor-not-allowed"
          />
        </div>
      );
    }

    return (
      <div className="bg-card/60 dark:bg-surface-container-low rounded-xl p-4 sm:px-5 border border-outline-variant/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <FriendAvatar
            src={person.avatar_url}
            name={person.full_name}
            online={isOnline}
          />
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-title-md font-bold text-text-main truncate">
                {person.full_name}
              </p>
              <span className="text-xs font-mono text-text-muted">
                @{person.username}
              </span>
              <span className="text-[11px] font-mono text-text-placeholder">
                • {formatRelativeTime(req.created_at)}
              </span>
            </div>
            {person.job_title && (
              <p className="text-xs text-text-muted truncate">{person.job_title}</p>
            )}
            <SharedWorkspaceBadges person={person} />
          </div>
        </div>

        <div className="flex items-center gap-2.5 w-full sm:w-auto sm:self-center shrink-0">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onAccept(req.id)}
            className="flex-1 sm:flex-initial min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-brand-emerald/15 text-brand-emerald border border-brand-emerald/40 hover:bg-brand-emerald/25 disabled:opacity-55 disabled:cursor-not-allowed transition-all cursor-pointer"
          >
            {isBusy && isAcceptPending ? (
              <FaSpinner className="animate-spin text-xs" />
            ) : (
              <FaCheck className="text-xs" />
            )}
            <span>Accept</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => onDecline(req.id)}
            className="flex-1 sm:flex-initial min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-error/15 text-error border border-error/40 hover:bg-error/25 disabled:opacity-55 disabled:cursor-not-allowed transition-all cursor-pointer"
          >
            <FaTimes className="text-xs" />
            <span>Decline</span>
          </button>
        </div>
      </div>
    );
  }
);

FriendRequestCard.displayName = "FriendRequestCard";

export default FriendRequestCard;

