import { memo } from "react";
import { FaComments, FaUsers } from "react-icons/fa";
import ChatAvatar from "../../../../../components/chats/ChatAvatar";

const DiscussionHeader = memo(
  ({
    projectName,
    participants = [],
    onlineCount = 0,
    isConnected = false,
    isUserOnline,
    showParticipants = false,
    onToggleParticipants,
  }) => {
    const visibleStack = participants.slice(0, 4);
    const extraCount = Math.max(0, participants.length - visibleStack.length);

    return (
      <div className="px-3.5 sm:px-5 py-3 sm:py-3.5 bg-panel dark:bg-surface-container border-b border-outline-variant/40 flex items-center justify-between gap-2.5 sm:gap-3 shrink-0">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-brand-orange/15 text-brand-orange border border-brand-orange/30 flex items-center justify-center shrink-0">
            <FaComments className="text-base" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-title-md font-semibold text-text-main truncate">
                Project Discussion
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-mono border ${
                  isConnected
                    ? "bg-brand-emerald/10 text-brand-emerald border-brand-emerald/30"
                    : "bg-brand-amber/10 text-brand-amber border-brand-amber/30"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isConnected
                      ? "bg-brand-emerald animate-pulse"
                      : "bg-brand-amber"
                  }`}
                />
                {isConnected ? "Live Sync" : "Reconnecting..."}
              </span>
            </div>
            <p className="text-body-sm text-text-muted truncate">
              {projectName} · {participants.length} participant
              {participants.length === 1 ? "" : "s"} · {onlineCount} online
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {visibleStack.length > 0 && (
            <div className="hidden sm:flex items-center -space-x-2">
              {visibleStack.map((member) => {
                const online = Boolean(isUserOnline?.(member.id));
                return (
                  <div
                    key={member.id}
                    title={`${member.full_name} (${online ? "Online" : "Offline"})`}
                    className="relative"
                  >
                    <ChatAvatar
                      src={member.avatar_url}
                      name={member.full_name}
                      sizeClass="w-8 h-8"
                    />
                    <span
                      className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-panel dark:border-surface-container ${
                        online ? "bg-brand-emerald" : "bg-outline-variant"
                      }`}
                    />
                  </div>
                );
              })}
              {extraCount > 0 && (
                <div className="w-8 h-8 rounded-full bg-card dark:bg-surface-container-high border border-outline-variant/50 text-[11px] font-mono font-semibold text-text-muted flex items-center justify-center">
                  +{extraCount}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onToggleParticipants}
            aria-expanded={showParticipants}
            className={`inline-flex items-center gap-2 px-3 py-1.5 min-h-[38px] rounded-xl border text-label-md font-medium transition-colors cursor-pointer ${
              showParticipants
                ? "bg-brand-orange/15 text-brand-orange border-brand-orange/35"
                : "bg-card dark:bg-surface-container-high text-text-main border-outline-variant/40 hover:border-brand-orange/40"
            }`}
          >
            <FaUsers className="text-xs" />
            <span className="hidden md:inline">Members</span>
            <span className="font-mono text-[11px]">{participants.length}</span>
          </button>
        </div>
      </div>
    );
  }
);

DiscussionHeader.displayName = "DiscussionHeader";

export default DiscussionHeader;