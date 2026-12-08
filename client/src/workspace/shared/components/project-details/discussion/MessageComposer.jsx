import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  FaCode,
  FaPaperclip,
  FaPaperPlane,
  FaRegFileAlt,
  FaSmile,
  FaSpinner,
  FaTimes,
} from "react-icons/fa";
import { toast } from "react-toastify";
import { QUICK_EMOJIS } from "../../../../../components/chats/chatUtils";
import { formatFileSize } from "../../../../../configs/taskHelpers";
import { PrimaryBtn } from "../../../../../configs/UseBtn";

const MAX_LENGTH = 4000;
const MAX_FILE_SIZE = 25 * 1024 * 1024;

const MessageComposer = memo(
  ({
    projectName,
    disabled = false,
    onSendMessage,
    onEmitTyping,
    onEmitStopTyping,
  }) => {
    const [messageText, setMessageText] = useState("");
    const [selectedFile, setSelectedFile] = useState(null);
    const [showEmojiPicker, setShowEmojiPicker] = useState(false);
    const [isSending, setIsSending] = useState(false);
    const [isDragActive, setIsDragActive] = useState(false);

    const textareaRef = useRef(null);
    const fileInputRef = useRef(null);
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

    const validateAndSetFile = (file) => {
      if (!file) return;
      if (file.size > MAX_FILE_SIZE) {
        toast.error("File size cannot exceed 25 MB.");
        if (fileInputRef.current) fileInputRef.current.value = "";
        return;
      }
      setSelectedFile(file);
      textareaRef.current?.focus();
    };

    const handleFilePicked = (e) => {
      const file = e.target.files?.[0];
      validateAndSetFile(file);
    };

    const handleClearFile = () => {
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    };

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
      if ((!trimmed && !selectedFile) || isSending || disabled) return;

      setIsSending(true);
      setShowEmojiPicker(false);

      if (typingStopTimerRef.current) {
        clearTimeout(typingStopTimerRef.current);
        typingStopTimerRef.current = null;
      }
      onEmitStopTyping?.();

      try {
        const payload = selectedFile
          ? { content: trimmed, file: selectedFile }
          : trimmed;
        const sent = await onSendMessage(payload);
        if (sent !== false) {
          setMessageText("");
          handleClearFile();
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

    const handleDragOver = (e) => {
      if (disabled) return;
      e.preventDefault();
      if (!isDragActive) setIsDragActive(true);
    };

    const handleDragLeave = (e) => {
      e.preventDefault();
      setIsDragActive(false);
    };

    const handleDrop = (e) => {
      e.preventDefault();
      setIsDragActive(false);
      if (disabled) return;
      const droppedFile = e.dataTransfer?.files?.[0];
      if (droppedFile) validateAndSetFile(droppedFile);
    };

    const imagePreviewUrl = useMemo(() => {
      if (!selectedFile || !selectedFile.type?.startsWith("image/")) {
        return "";
      }
      return window.URL.createObjectURL(selectedFile);
    }, [selectedFile]);

    useEffect(() => {
      return () => {
        if (imagePreviewUrl) {
          window.URL.revokeObjectURL(imagePreviewUrl);
        }
      };
    }, [imagePreviewUrl]);

    const remainingChars = MAX_LENGTH - messageText.length;

    return (
      <form
        onSubmit={handleSubmit}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`p-3 sm:p-4 bg-panel dark:bg-surface-container border-t shrink-0 relative transition-colors ${
          isDragActive
            ? "border-brand-orange bg-brand-orange/5"
            : "border-outline-variant/40"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          aria-label="Attach file for project discussion"
          onChange={handleFilePicked}
          className="hidden"
        />

        {showEmojiPicker && (
          <div className="absolute bottom-18 right-2 sm:right-4 z-20 p-2 rounded-xl bg-panel dark:bg-surface-container-high border border-outline-variant/50 shadow-level-3 flex items-center gap-1.5 max-w-[calc(100vw-2rem)] overflow-x-auto no-scrollbar">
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

        {selectedFile && (
          <div className="mb-2.5 p-2.5 rounded-xl bg-card/80 dark:bg-surface-container-high border border-brand-orange/35 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {imagePreviewUrl ? (
                <img
                  src={imagePreviewUrl}
                  alt={selectedFile.name}
                  className="w-12 h-12 rounded-lg object-cover border border-outline-variant/40 shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-lg bg-brand-orange/15 text-brand-orange flex items-center justify-center shrink-0">
                  <FaRegFileAlt className="text-sm" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-body-sm font-semibold text-text-main truncate">
                  {selectedFile.name}
                </p>
                <p className="text-[11px] font-mono text-text-muted truncate">
                  {formatFileSize(selectedFile.size)} · Saved to{" "}
                  {projectName || "project"} &amp; marked in Workspace Files
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={isSending}
              onClick={handleClearFile}
              aria-label="Remove selected attachment"
              title="Remove attachment"
              className="p-1.5 rounded-lg text-text-muted hover:text-error hover:bg-error/10 transition-colors cursor-pointer shrink-0"
            >
              <FaTimes className="text-xs" />
            </button>
          </div>
        )}

        <div className="flex items-end gap-1.5 sm:gap-2">
          <button
            type="button"
            disabled={disabled || isSending}
            onClick={() => fileInputRef.current?.click()}
            aria-label="Upload file to project discussion"
            title="Attach & upload file to project (max 25 MB)"
            className={`p-2.5 rounded-xl border transition-colors cursor-pointer shrink-0 disabled:opacity-50 ${
              selectedFile
                ? "bg-brand-orange/15 text-brand-orange border-brand-orange/40"
                : "text-text-muted hover:text-brand-orange hover:bg-card bg-card/60 dark:bg-surface-container-high/50 border-outline-variant/40"
            }`}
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

          <div className="relative flex-1 min-w-0 flex items-end">
            <textarea
              ref={textareaRef}
              rows={1}
              name="projectMessageText"
              value={messageText}
              onChange={handleChange}
              onKeyDown={handleKeyDown}
              disabled={disabled}
              maxLength={MAX_LENGTH}
              placeholder={
                selectedFile
                  ? "Add an optional caption for this file..."
                  : `Message ${projectName || "project team"} or attach a file...`
              }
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
            disabled={(!messageText.trim() && !selectedFile) || isSending || disabled}
            text={isSending ? (selectedFile ? "Uploading" : "Sending") : "Send"}
            icon={
              isSending ? (
                <FaSpinner className="animate-spin text-xs" />
              ) : (
                <FaPaperPlane className="text-xs" />
              )
            }
            position="right"
            className="px-3.5 sm:px-4 py-2.5 min-h-[42px] rounded-xl text-label-md shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
          />
        </div>

        <div className="mt-1.5 px-1 flex items-center justify-between text-[11px] font-mono text-text-muted">
          <span className="hidden sm:inline">
            Enter to send · Shift+Enter for new line · Drag &amp; drop or click paperclip to upload project files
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
