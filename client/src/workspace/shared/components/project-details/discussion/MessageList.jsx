import { Fragment, memo, useMemo } from "react";
import {
  FaArrowDown,
  FaComments,
  FaExclamationTriangle,
  FaRedo,
} from "react-icons/fa";
import { SecondaryBtn } from "../../../../../configs/UseBtn";
import MessageItem from "./MessageItem";
import TypingIndicator from "./TypingIndicator";

const SKELETON_ROWS = [
  { id: "sk-1", isMe: false, widthClass: "w-48 sm:w-64", heightClass: "h-11", delay: "0ms" },
  { id: "sk-2", isMe: true, widthClass: "w-40 sm:w-56", heightClass: "h-10", delay: "120ms" },
  { id: "sk-3", isMe: false, widthClass: "w-56 sm:w-80", heightClass: "h-16", delay: "240ms" },
  { id: "sk-4", isMe: true, widthClass: "w-36 sm:w-52", heightClass: "h-10", delay: "360ms" },
];

const formatDayDivider = (isoValue) => {
  if (!isoValue) return "";
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();
  const todayKey = now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (date.toDateString() === todayKey) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString([], {
    month: "short",
    day: "numeric",
    year: date.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
};

const isDifferentDay = (isoA, isoB) => {
  if (!isoA) return true;
  if (!isoB) return true;
  const dateA = new Date(isoA);
  const dateB = new Date(isoB);
  if (Number.isNaN(dateA.getTime()) || Number.isNaN(dateB.getTime())) {
    return false;
  }
  return dateA.toDateString() !== dateB.toDateString();
};

const shouldShowSenderHeader = (prevMsg, currentMsg) => {
  if (!prevMsg) return true;
  if (String(prevMsg.sender_id) !== String(currentMsg.sender_id)) return true;
  if (isDifferentDay(prevMsg.created_at, currentMsg.created_at)) return true;
  const diffMs =
    new Date(currentMsg.created_at).getTime() -
    new Date(prevMsg.created_at).getTime();
  return diffMs > 3 * 60 * 1000;
};

const DiscussionLoader = () => (
  <div
    role="status"
    aria-label="Loading project discussion messages"
    className="py-4 space-y-5 select-none"
  >
    <div className="flex justify-center">
      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-card/80 dark:bg-surface-container-low border border-outline-variant/30 text-[11px] font-mono text-text-muted animate-pulse">
        <span>Syncing project discussion...</span>
      </div>
    </div>
    {SKELETON_ROWS.map((row) => (
      <div
        key={row.id}
        className={`flex flex-col ${row.isMe ? "items-end" : "items-start"} animate-pulse`}
        style={{ animationDelay: row.delay }}
      >
        <div className="flex items-end gap-2.5">
          {!row.isMe && (
            <div className="w-7 h-7 rounded-full bg-card dark:bg-surface-container-high border border-outline-variant/30 shrink-0 mb-1" />
          )}
          <div
            className={`${row.widthClass} ${row.heightClass} rounded-2xl border ${
              row.isMe
                ? "bg-brand-orange/15 border-brand-orange/25 rounded-br-xs"
                : "bg-card/80 dark:bg-surface-container-high/80 border-outline-variant/35 rounded-bl-xs"
            }`}
          />
        </div>
      </div>
    ))}
  </div>
);

const MessageList = memo(
  ({
    projectName,
    messages = [],
    readStates = [],
    currentUserId = "",
    hasMore = false,
    isLoadingInitial = false,
    isLoadingOlder = false,
    error = null,
    onRetry,
    onLoadOlder,
    typingUsers = [],
    scrollContainerRef,
    messagesEndRef,
    onScroll,
    pendingNewBelowCount = 0,
    showScrollToBottom = false,
    onJumpToLatest,
    onPreviewImage,
    onAttachmentMissing,
  }) => {
    // Map furthest-read message ID -> reader array, excluding current user on their own read receipt pills.
    const { readersByMessageId, maxOtherReadTs } = useMemo(() => {
      const byMsg = new Map();
      let maxTs = 0;

      for (const state of readStates || []) {
        if (!state || String(state.user_id) === String(currentUserId)) continue;
        const msgId = state.last_read_message_id
          ? String(state.last_read_message_id)
          : null;
        if (msgId) {
          const list = byMsg.get(msgId) || [];
          list.push(state);
          byMsg.set(msgId, list);
        }
        const rawTs = state.last_read_message_created_at || state.last_read_at;
        if (rawTs) {
          const parsed = new Date(rawTs).getTime();
          if (!Number.isNaN(parsed) && parsed > maxTs) {
            maxTs = parsed;
          }
        }
      }

      return { readersByMessageId: byMsg, maxOtherReadTs: maxTs };
    }, [currentUserId, readStates]);

    return (
      <div className="relative flex-1 min-h-0 flex flex-col">
        <div
          ref={scrollContainerRef}
          onScroll={onScroll}
          className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3.5 sm:p-5 space-y-3 sm:space-y-3.5 bg-canvas/40 dark:bg-surface-container-lowest/40"
        >
          <div className="flex items-center justify-center my-1">
            <div className="inline-flex items-center gap-2 max-w-full px-3 py-1 rounded-full bg-card/80 dark:bg-surface-container-low border border-outline-variant/30 text-[11px] font-mono text-text-muted">
              <FaComments className="text-[10px] text-brand-orange shrink-0" />
              <span className="truncate">PROJECT CHANNEL · {(projectName || "PROJECT").toUpperCase()}</span>
            </div>
          </div>

          {hasMore && (
            <div className="flex justify-center pt-1">
              <SecondaryBtn
                type="button"
                onClick={onLoadOlder}
                disabled={isLoadingOlder}
                text={isLoadingOlder ? "Loading older..." : "Load earlier messages"}
                className="px-3.5 py-1.5 rounded-full text-xs font-mono"
              />
            </div>
          )}

          {isLoadingInitial ? (
            <DiscussionLoader />
          ) : error ? (
            <div className="py-12 px-4 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-red-500/10 text-red-500 border border-red-500/25 flex items-center justify-center">
                <FaExclamationTriangle className="text-base" />
              </div>
              <div className="space-y-1 max-w-md">
                <p className="text-title-sm font-semibold text-text-main">
                  Unable to load project discussion
                </p>
                <p className="text-body-sm text-text-muted">
                  {error?.response?.data?.detail ||
                    error?.response?.data?.error ||
                    error?.message ||
                    "Something went wrong while fetching messages."}
                </p>
              </div>
              {onRetry && (
                <SecondaryBtn
                  type="button"
                  onClick={onRetry}
                  text="Try again"
                  icon={<FaRedo className="text-xs" />}
                  className="px-4 py-2 rounded-xl text-label-md"
                />
              )}
            </div>
          ) : messages.length === 0 ? (
            <div className="py-16 px-4 text-center flex flex-col items-center gap-2.5">
              <div className="w-12 h-12 rounded-2xl bg-brand-orange/15 text-brand-orange border border-brand-orange/30 flex items-center justify-center">
                <FaComments className="text-lg" />
              </div>
              <p className="text-title-md font-semibold text-text-main">
                Start the discussion for {projectName || "this project"}
              </p>
              <p className="text-body-sm text-text-muted max-w-md">
                Share project updates, coordinate handoffs, and keep everyone aligned in
                real time.
              </p>
            </div>
          ) : (
            messages.map((msg, index) => {
              const prevMsg = index > 0 ? messages[index - 1] : null;
              const showDateDivider =
                !prevMsg || isDifferentDay(prevMsg.created_at, msg.created_at);
              const isMe = String(msg.sender_id) === String(currentUserId);
              const msgTime = new Date(msg.created_at).getTime();
              const isReadByAnyone =
                isMe && !Number.isNaN(msgTime) && maxOtherReadTs >= msgTime;
              const seenAtThisMessage = (
                readersByMessageId.get(String(msg.id)) || []
              ).filter(
                (reader) => String(reader.user_id) !== String(msg.sender_id)
              );

              return (
                <Fragment key={msg.id}>
                  {showDateDivider && (
                    <div className="flex items-center justify-center my-2">
                      <span className="px-3 py-0.5 rounded-full bg-card dark:bg-surface-container-high border border-outline-variant/40 text-[11px] font-mono text-text-muted">
                        {formatDayDivider(msg.created_at)}
                      </span>
                    </div>
                  )}

                  <MessageItem
                    msg={msg}
                    isMe={isMe}
                    showSenderHeader={shouldShowSenderHeader(prevMsg, msg)}
                    seenAtThisMessage={seenAtThisMessage}
                    isReadByAnyone={isReadByAnyone}
                    onPreviewImage={onPreviewImage}
                    onAttachmentMissing={onAttachmentMissing}
                  />
                </Fragment>
              );
            })
          )}

          <div ref={messagesEndRef} />
        </div>

        <TypingIndicator typingUsers={typingUsers} />

        {(showScrollToBottom || pendingNewBelowCount > 0) && (
          <button
            type="button"
            onClick={onJumpToLatest}
            className="absolute bottom-14 right-4 z-10 inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-panel dark:bg-surface-container-high border border-brand-orange/45 text-brand-orange shadow-level-2 text-label-sm font-semibold hover:bg-brand-orange hover:text-white transition-colors cursor-pointer"
          >
            <FaArrowDown className="text-[11px]" />
            <span>
              {pendingNewBelowCount > 0
                ? `${pendingNewBelowCount} new message${
                    pendingNewBelowCount === 1 ? "" : "s"
                  }`
                : "Latest"}
            </span>
          </button>
        )}
      </div>
    );
  }
);

MessageList.displayName = "MessageList";

export default MessageList;
