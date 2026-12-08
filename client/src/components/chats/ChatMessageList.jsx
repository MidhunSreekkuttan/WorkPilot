import { memo } from "react";
import { FaCheck, FaCheckDouble, FaComments } from "react-icons/fa";
import { SecondaryBtn } from "../../configs/UseBtn";
import ChatAvatar from "./ChatAvatar";
import { formatMessageTime } from "./chatUtils";

const SKELETON_ROWS = [
  { id: "sk-1", isMe: false, widthClass: "w-48 sm:w-64", heightClass: "h-11", delay: "0ms" },
  { id: "sk-2", isMe: true, widthClass: "w-40 sm:w-56", heightClass: "h-10", delay: "120ms" },
  { id: "sk-3", isMe: false, widthClass: "w-56 sm:w-80", heightClass: "h-16", delay: "240ms" },
  { id: "sk-4", isMe: true, widthClass: "w-36 sm:w-52", heightClass: "h-10", delay: "360ms" },
  { id: "sk-5", isMe: false, widthClass: "w-44 sm:w-60", heightClass: "h-12", delay: "480ms" },
];

const ChatSessionLoader = () => (
  <div
    role="status"
    aria-label="Syncing message history"
    className="py-4 space-y-5 select-none"
  >
    <div className="flex justify-center">
      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-card/80 dark:bg-surface-container-low border border-outline-variant/30 text-[11px] font-mono text-text-muted animate-pulse">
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
        <span>Syncing conversation...</span>
      </div>
    </div>

    {SKELETON_ROWS.map((row) => (
      <div
        key={row.id}
        className={`flex flex-col ${row.isMe ? "items-end" : "items-start"} animate-pulse`}
        style={{ animationDelay: row.delay }}
      >
        <div className="flex items-end gap-2.5 max-w-full">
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
        <div
          className={`h-2.5 w-12 rounded-full bg-outline-variant/25 mt-1.5 ${
            row.isMe ? "mr-1" : "ml-9"
          }`}
        />
      </div>
    ))}
  </div>
);

const MessageBubble = memo(({ msg, isMe, peerAvatar, peerName }) => (
  <div className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}>
    <div className="flex items-end gap-2 sm:gap-2.5 max-w-[88%] sm:max-w-[72%] min-w-0">
      {!isMe && (
        <ChatAvatar
          src={msg.sender_avatar_url || peerAvatar}
          name={peerName}
          sizeClass="w-7 h-7"
        />
      )}

      <div
        className={`px-4 py-3 rounded-2xl text-body-md leading-relaxed shadow-xs whitespace-pre-wrap break-words [overflow-wrap:anywhere] min-w-0 max-w-full ${
          isMe
            ? "bg-gradient-to-r from-brand-orange-light to-brand-orange-dark text-white rounded-br-xs shadow-orange-glow"
            : "bg-card dark:bg-surface-container-high text-text-main border border-outline-variant/40 rounded-bl-xs"
        }`}
      >
        <p>{msg.content}</p>
      </div>
    </div>

    <div
      className={`flex items-center gap-1.5 mt-1 text-[11px] font-mono text-text-muted ${
        isMe ? "pr-1" : "pl-9"
      }`}
    >
      <span>{formatMessageTime(msg.created_at)}</span>
      {isMe &&
        (msg.is_read ? (
          <FaCheckDouble title="Read" className="text-[10px] text-brand-cyan" />
        ) : (
          <FaCheck title="Sent" className="text-[10px] text-text-placeholder" />
        ))}
    </div>
  </div>
));

MessageBubble.displayName = "MessageBubble";

const ChatMessageList = memo(
  ({
    selectedContact,
    currentUserId,
    messages,
    hasMore,
    isLoadingInitial,
    isLoadingOlder,
    isPeerTyping,
    onLoadOlder,
    scrollContainerRef,
    messagesEndRef,
  }) => {
    return (
      <div
        ref={scrollContainerRef}
        className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3.5 sm:p-5 space-y-3.5 sm:space-y-4 bg-canvas/40 dark:bg-surface-container-lowest/40"
      >
        <div className="flex items-center justify-center my-1">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-card/80 dark:bg-surface-container-low border border-outline-variant/30 text-[11px] font-mono text-text-muted">
            <FaComments className="text-[10px] text-brand-cyan" />
            <span>DIRECT CHANNEL • {selectedContact.workspace.toUpperCase()}</span>
          </div>
        </div>

        {hasMore && (
          <div className="flex justify-center">
            <SecondaryBtn
              type="button"
              onClick={onLoadOlder}
              disabled={isLoadingOlder}
              text={isLoadingOlder ? "Loading..." : "Load earlier messages"}
              className="px-3.5 py-1.5 rounded-full text-xs font-mono"
            />
          </div>
        )}

        {isLoadingInitial ? (
          <ChatSessionLoader />
        ) : messages.length === 0 ? (
          <div className="py-16 text-center flex flex-col items-center gap-2">
            <p className="text-title-md font-semibold text-text-main">
              Start the conversation with {selectedContact.name}
            </p>
            <p className="text-body-sm text-text-muted max-w-md">
              Messages are saved persistently and delivered in real time when
              teammates are online.
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <MessageBubble
              key={msg.id}
              msg={msg}
              isMe={String(msg.sender_id) === currentUserId}
              peerAvatar={selectedContact.avatar}
              peerName={selectedContact.name}
            />
          ))
        )}

        {isPeerTyping && (
          <div className="flex items-center gap-2 pl-9 text-xs font-mono text-text-muted">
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
            <span>{selectedContact.name} is typing...</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>
    );
  }
);

ChatMessageList.displayName = "ChatMessageList";

export default ChatMessageList;

