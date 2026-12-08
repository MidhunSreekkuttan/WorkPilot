import { memo, useEffect, useRef, useState } from "react";
import { FaCode, FaPaperPlane, FaSmile, FaSpinner } from "react-icons/fa";
import { PrimaryBtn } from "../../configs/UseBtn";
import { QUICK_EMOJIS } from "./chatUtils";

const ChatMessageInput = memo(
  ({
    conversationId,
    recipientName,
    onSendMessage,
    onEmitTyping,
    onEmitStopTyping,
  }) => {
    const [messageText, setMessageText] = useState("");
    const [showEmojiPicker, setShowEmojiPicker] = useState(false);
    const [isSending, setIsSending] = useState(false);

    const inputRef = useRef(null);
    const typingStopTimerRef = useRef(null);
    const lastTypingEmitRef = useRef(0);

    useEffect(() => {
      const timer = setTimeout(() => inputRef.current?.focus(), 80);
      return () => clearTimeout(timer);
    }, [conversationId]);

    useEffect(() => {
      const onKeyDown = (e) => {
        if (e.key === "Escape" && showEmojiPicker) {
          e.stopPropagation();
          setShowEmojiPicker(false);
        }
      };
      window.addEventListener("keydown", onKeyDown, true);
      return () => window.removeEventListener("keydown", onKeyDown, true);
    }, [showEmojiPicker]);

    useEffect(() => {
      return () => {
        if (typingStopTimerRef.current) {
          clearTimeout(typingStopTimerRef.current);
        }
      };
    }, []);

    const handleMessageInputChange = (e) => {
      const val = e.target.value;
      setMessageText(val);

      if (!conversationId) return;
      if (val.trim()) {
        const now = Date.now();
        if (now - lastTypingEmitRef.current > 1200) {
          onEmitTyping(conversationId);
          lastTypingEmitRef.current = now;
        }
        if (typingStopTimerRef.current) {
          clearTimeout(typingStopTimerRef.current);
        }
        typingStopTimerRef.current = setTimeout(() => {
          onEmitStopTyping(conversationId);
        }, 1800);
      } else {
        onEmitStopTyping(conversationId);
      }
    };

    const handleInsertSnippet = () => {
      setMessageText((prev) => {
        const suffix = prev && !prev.endsWith(" ") ? " " : "";
        return `${prev}${suffix}\`code\``;
      });
      inputRef.current?.focus();
    };

    const handleInsertEmoji = (emoji) => {
      setMessageText((prev) => `${prev}${emoji}`);
      setShowEmojiPicker(false);
      inputRef.current?.focus();
    };

    const handleSubmit = async (e) => {
      e.preventDefault();
      const trimmed = messageText.trim();
      if (!trimmed || !conversationId || isSending) return;

      setIsSending(true);
      setShowEmojiPicker(false);

      if (typingStopTimerRef.current) {
        clearTimeout(typingStopTimerRef.current);
        typingStopTimerRef.current = null;
      }
      onEmitStopTyping(conversationId);

      try {
        const sent = await onSendMessage(conversationId, trimmed);
        if (sent !== false) {
          setMessageText("");
        }
        inputRef.current?.focus();
      } finally {
        setIsSending(false);
      }
    };

    return (
      <form
        onSubmit={handleSubmit}
        className="p-2.5 sm:p-4 bg-panel dark:bg-surface-container border-t border-outline-variant/40 flex items-center gap-2 sm:gap-2.5 shrink-0 relative"
      >
        {showEmojiPicker && (
          <div className="absolute bottom-16 right-2 sm:right-4 z-20 p-2 rounded-xl bg-panel dark:bg-surface-container-high border border-outline-variant/50 shadow-level-3 flex items-center gap-1.5 max-w-[calc(100vw-2rem)] overflow-x-auto no-scrollbar">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => handleInsertEmoji(emoji)}
                className="w-8 h-8 rounded-lg hover:bg-card flex items-center justify-center text-base cursor-pointer transition-transform hover:scale-110"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={handleInsertSnippet}
          aria-label="Insert inline code"
          title="Insert inline code"
          className="p-2.5 rounded-lg text-text-muted hover:text-brand-cyan hover:bg-card transition-colors cursor-pointer shrink-0 hidden sm:inline-flex"
        >
          <FaCode className="text-sm" />
        </button>

        <div className="relative flex-1 min-w-0 flex items-center">
          <input
            ref={inputRef}
            type="text"
            name="messageText"
            value={messageText}
            onChange={handleMessageInputChange}
            maxLength={4000}
            placeholder={`Message ${recipientName}...`}
            className="input-kinetic pr-10 bg-surface-container-lowest"
          />
          <button
            type="button"
            onClick={() => setShowEmojiPicker((prev) => !prev)}
            aria-label="Add emoji"
            title="Insert emoji"
            className="absolute right-3 text-text-muted hover:text-brand-orange transition-colors cursor-pointer"
          >
            <FaSmile className="text-base" />
          </button>
        </div>

        <PrimaryBtn
          type="submit"
          disabled={!messageText.trim() || isSending}
          text={isSending ? "Sending" : "Send"}
          icon={
            isSending ? (
              <FaSpinner className="animate-spin text-xs" />
            ) : (
              <FaPaperPlane className="text-xs" />
            )
          }
          position="right"
          className="px-3.5 sm:px-4 py-2.5 min-h-[42px] rounded-lg text-label-md shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
        />
      </form>
    );
  }
);

ChatMessageInput.displayName = "ChatMessageInput";

export default ChatMessageInput;