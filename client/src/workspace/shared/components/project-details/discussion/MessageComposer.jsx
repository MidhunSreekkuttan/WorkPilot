import { memo, useEffect, useRef, useState } from "react";
import {
  FaCode,
  FaPaperclip,
  FaPaperPlane,
  FaSmile,
  FaSpinner,
} from "react-icons/fa";
import { QUICK_EMOJIS } from "../../../../../components/chats/chatUtils";
import { PrimaryBtn } from "../../../../../configs/UseBtn";

const MAX_LENGTH = 4000;

const MessageComposer = memo(
  ({
    projectName,
    disabled = false,
    onSendMessage,
    onEmitTyping,
    onEmitStopTyping,
  }) => {
    const [messageText, setMessageText] = useState("");
    const [showEmojiPicker, setShowEmojiPicker] = useState(false);
    const [isSending, setIsSending] = useState(false);

    const textareaRef = useRef(null);
    const typingStopTimerRef = useRef(null);
    const lastTypingEmitRef = useRef(0);

    const resizeTextarea = () => {
      const el = textareaRef.current;
      if (!el) return;
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
    };

    useEffect(() => {
      resizeTextarea();
    }, [messageText]);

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
        onEmitStopTyping?.();
      };
    }, [onEmitStopTyping]);

    const handleChange = (e) => {
      const val = e.target.value;
      setMessageText(val);

      if (disabled) return;
      if (val.trim()) {
        const now = Date.now();
        if (now - lastTypingEmitRef.current > 1200) {
          onEmitTyping?.();
          lastTypingEmitRef.current = now;
        }
        if (typingStopTimerRef.current) {
          clearTimeout(typingStopTimerRef.current);
        }
        typingStopTimerRef.current = setTimeout(() => {
          onEmitStopTyping?.();
        }, 1800);
      } else {
        if (typingStopTimerRef.current) {
          clearTimeout(typingStopTimerRef.current);
        }
        onEmitStopTyping?.();
      }
    };

    const handleInsertSnippet = () => {
      setMessageText((prev) => {
        const suffix = prev && !prev.endsWith(" ") ? " " : "";
        return `${prev}${suffix}\`code\``;
      });
      textareaRef.current?.focus();
    };

    const handleInsertEmoji = (emoji) => {
      setMessageText((prev) => `${prev}${emoji}`);
      setShowEmojiPicker(false);
      textareaRef.current?.focus();
    };

    const submitMessage = async () => {
      const trimmed = messageText.trim();
      if (!trimmed || isSending || disabled) return;

      setIsSending(true);
      setShowEmojiPicker(false);

      if (typingStopTimerRef.current) {
        clearTimeout(typingStopTimerRef.current);
        typingStopTimerRef.current = null;
      }
      onEmitStopTyping?.();

      try {
        const sent = await onSendMessage(trimmed);
        if (sent !== false) {
          setMessageText("");
        }
      } finally {
        setIsSending(false);
        window.requestAnimationFrame(() => textareaRef.current?.focus());
      }
    };

    const handleSubmit = async (e) => {
      e.preventDefault();
      await submitMessage();
    };

    const handleKeyDown = (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        void submitMessage();
      }
    };

    const remainingChars = MAX_LENGTH - messageText.length;

    return (
      <form
        onSubmit={handleSubmit}
        className="p-3 sm:p-4 bg-panel dark:bg-surface-container border-t border-outline-variant/40 shrink-0 relative"
      >
        {showEmojiPicker && (
          <div className="absolute bottom-18 right-4 z-20 p-2 rounded-xl bg-panel dark:bg-surface-container-high border border-outline-variant/50 shadow-level-3 flex items-center gap-1.5">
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

        <div className="flex items-end gap-2">
          {/* Future attachment upload trigger slot */}
          <button
            type="button"
            disabled
            aria-label="Attachments coming soon"
            title="File attachments in discussion coming soon"
            className="p-2.5 rounded-xl text-text-placeholder bg-card/60 dark:bg-surface-container-high/50 border border-outline-variant/30 opacity-55 cursor-not-allowed shrink-0"
          >
            <FaPaperclip className="text-sm" />
          </button>

          <button
            type="button"
            onClick={handleInsertSnippet}
            disabled={disabled}
            aria-label="Insert inline code"
            title="Insert inline code"
            className="p-2.5 rounded-xl text-text-muted hover:text-brand-cyan hover:bg-card transition-colors cursor-pointer shrink-0 hidden sm:inline-flex disabled:opacity-50"
          >
            <FaCode className="text-sm" />
          </button>

          <div className="relative flex-1 flex items-end">
            <textarea
              ref={textareaRef}
              rows={1}
              name="projectMessageText"
              value={messageText}
              onChange={handleChange}
              onKeyDown={handleKeyDown}
              disabled={disabled}
              maxLength={MAX_LENGTH}
              placeholder={`Message ${projectName || "project team"}...`}
              className="input-kinetic pr-10 py-2.5 min-h-[42px] max-h-[132px] resize-none overflow-y-auto bg-surface-container-lowest leading-snug"
            />
            <button
              type="button"
              onClick={() => setShowEmojiPicker((prev) => !prev)}
              disabled={disabled}
              aria-label="Add emoji"
              title="Insert emoji"
              className="absolute right-3 bottom-2.5 text-text-muted hover:text-brand-orange transition-colors cursor-pointer disabled:opacity-50"
            >
              <FaSmile className="text-base" />
            </button>
          </div>

          <PrimaryBtn
            type="submit"
            disabled={!messageText.trim() || isSending || disabled}
            text={isSending ? "Sending" : "Send"}
            icon={
              isSending ? (
                <FaSpinner className="animate-spin text-xs" />
              ) : (
                <FaPaperPlane className="text-xs" />
              )
            }
            position="right"
            className="px-4 py-2.5 rounded-xl text-label-md shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
          />
        </div>

        <div className="mt-1.5 px-1 flex items-center justify-between text-[11px] font-mono text-text-muted">
          <span className="hidden sm:inline">
            Press Enter to send · Shift+Enter for new line
          </span>
          {remainingChars <= 400 && (
            <span
              className={
                remainingChars <= 100 ? "text-brand-amber font-semibold" : ""
              }
            >
              {remainingChars} characters left
            </span>
          )}
        </div>
      </form>
    );
  }
);

MessageComposer.displayName = "MessageComposer";

export default MessageComposer;