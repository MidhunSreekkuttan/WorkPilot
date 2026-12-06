import { memo } from "react";
import { FaCheck, FaCheckDouble } from "react-icons/fa";
import ChatAvatar from "../../../../../components/chats/ChatAvatar";
import { formatMessageTime } from "../../../../../components/chats/chatUtils";

const MessageItem = memo(
  ({
    msg,
    isMe = false,
    showSenderHeader = true,
    seenAtThisMessage = [],
    isReadByAnyone = false,
  }) => {
    const visibleReaders = seenAtThisMessage.slice(0, 4);
    const extraReaders = Math.max(
      0,
      seenAtThisMessage.length - visibleReaders.length
    );
    const readerTooltip = seenAtThisMessage
      .map((reader) => reader.full_name)
      .join(", ");

    return (
      <div className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}>
        {!isMe && showSenderHeader && (
          <div className="flex items-center gap-2 pl-9 mb-1">
            <span className="text-label-md font-semibold text-text-main">
              {msg.sender_name || "Teammate"}
            </span>
            {msg.sender_role === "manager" && (
              <span className="px-1.5 py-0.5 rounded bg-brand-cyan/15 text-brand-cyan border border-brand-cyan/30 font-mono text-[10px] uppercase tracking-wide">
                Manager
              </span>
            )}
          </div>
        )}

        <div className="flex items-end gap-2.5 max-w-[85%] sm:max-w-[74%]">
          {!isMe && (
            <div className="w-7 shrink-0 mb-0.5">
              {showSenderHeader ? (
                <ChatAvatar
                  src={msg.sender_avatar_url}
                  name={msg.sender_name}
                  sizeClass="w-7 h-7"
                />
              ) : null}
            </div>
          )}

          <div
            className={`px-4 py-2.5 rounded-2xl text-body-md leading-relaxed shadow-xs whitespace-pre-wrap break-words ${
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
            (isReadByAnyone ? (
              <FaCheckDouble
                title={
                  readerTooltip
                    ? `Seen by ${readerTooltip}`
                    : "Read by team member"
                }
                className="text-[10px] text-brand-cyan"
              />
            ) : (
              <FaCheck
                title="Sent"
                className="text-[10px] text-text-placeholder"
              />
            ))}
        </div>

        {seenAtThisMessage.length > 0 && (
          <div
            title={`Seen by ${readerTooltip}`}
            className={`flex items-center gap-1 mt-1 ${isMe ? "pr-1" : "pl-9"}`}
          >
            <div className="flex items-center -space-x-1">
              {visibleReaders.map((reader) => (
                <div
                  key={reader.user_id}
                  className="rounded-full ring-1 ring-panel dark:ring-surface-container"
                >
                  <ChatAvatar
                    src={reader.avatar_url}
                    name={reader.full_name}
                    sizeClass="w-4 h-4"
                  />
                </div>
              ))}
            </div>
            {extraReaders > 0 && (
              <span className="text-[10px] font-mono text-text-muted">
                +{extraReaders}
              </span>
            )}
          </div>
        )}
      </div>
    );
  }
);

MessageItem.displayName = "MessageItem";

export default MessageItem;