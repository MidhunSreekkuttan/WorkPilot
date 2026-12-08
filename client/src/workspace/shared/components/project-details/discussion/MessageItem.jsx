import { memo, useCallback, useState } from "react";
import {
  FaBan,
  FaCheck,
  FaCheckDouble,
  FaDownload,
  FaExpand,
  FaFileCode,
  FaFileImage,
  FaFilePdf,
  FaFileWord,
  FaRegFileAlt,
  FaSpinner,
} from "react-icons/fa";
import { toast } from "react-toastify";
import ChatAvatar from "../../../../../components/chats/ChatAvatar";
import { formatMessageTime } from "../../../../../components/chats/chatUtils";
import {
  downloadProjectAttachmentFile,
  fetchProjectFilePreview,
} from "../../../../../configs/projectDiscussionApi";
import { formatFileSize } from "../../../../../configs/taskHelpers";
import { AuthorizedAttachmentImage } from "./AuthorizedAttachmentImage";

const renderAttachmentIcon = (fileType) => {
  if (fileType === "pdf") return <FaFilePdf className="text-red-500 text-base" />;
  if (fileType === "image")
    return <FaFileImage className="text-brand-emerald text-base" />;
  if (fileType === "code")
    return <FaFileCode className="text-brand-cyan text-base" />;
  if (fileType === "word") return <FaFileWord className="text-blue-500 text-base" />;
  return <FaRegFileAlt className="text-brand-orange text-base" />;
};

const isImageAttachment = (attachment) =>
  Boolean(
    attachment &&
      (attachment.file_type === "image" ||
        (attachment.content_type || "").toLowerCase().startsWith("image/"))
  );

const MissingFileSign = ({ isMe = false, fileName = "" }) => (
  <div
    className={`px-3.5 py-2 rounded-2xl text-body-sm italic inline-flex items-center gap-2 border ${
      isMe
        ? "bg-card/85 dark:bg-surface-container-high/75 text-text-muted border-brand-orange/30 rounded-br-xs"
        : "bg-card/85 dark:bg-surface-container-high/75 text-text-muted border-outline-variant/45 rounded-bl-xs"
    }`}
  >
    <FaBan className="text-xs text-text-placeholder shrink-0" />
    <span>
      This file does not exist
      {fileName ? (
        <span className="not-italic font-mono text-[11px] opacity-80 ml-1.5">
          ({fileName})
        </span>
      ) : null}
    </span>
  </div>
);

const MessageItem = memo(
  ({
    msg,
    isMe = false,
    showSenderHeader = true,
    seenAtThisMessage = [],
    isReadByAnyone = false,
    onPreviewImage,
    onAttachmentMissing,
  }) => {
    const [isDownloading, setIsDownloading] = useState(false);
    const [isOpeningPreview, setIsOpeningPreview] = useState(false);
    const [missingAttachmentKey, setMissingAttachmentKey] = useState("");

    const visibleReaders = seenAtThisMessage.slice(0, 4);
    const extraReaders = Math.max(
      0,
      seenAtThisMessage.length - visibleReaders.length
    );
    const readerTooltip = seenAtThisMessage
      .map((reader) => reader.full_name)
      .join(", ");

    const attachment = msg.attachment || null;
    const attKey = attachment ? `${msg.id}-${attachment.id}` : "";
    const isFileMissingLocally = Boolean(attKey && missingAttachmentKey === attKey);
    const isDeletedAttachment = Boolean(
      msg.attachment_deleted ||
        isFileMissingLocally ||
        (!msg.content && !attachment)
    );
    const activeAttachment = isDeletedAttachment ? null : attachment;
    const isImage = isImageAttachment(activeAttachment);
    const deletedFileName =
      msg.deleted_attachment_name || attachment?.name || "";

    const markMissingAndSync = useCallback(() => {
      if (attKey) {
        setMissingAttachmentKey(attKey);
      }
      onAttachmentMissing?.();
    }, [attKey, onAttachmentMissing]);

    const handleDownloadAttachment = async (e) => {
      e?.stopPropagation?.();
      if (!activeAttachment?.download_path || isDownloading) return;
      setIsDownloading(true);
      try {
        await downloadProjectAttachmentFile(
          activeAttachment.download_path,
          activeAttachment.name
        );
      } catch (err) {
        const status = err?.response?.status;
        if (status === 404 || status === 400) {
          markMissingAndSync();
          toast.info("This file no longer exists.");
        } else {
          toast.error("Unable to download attachment.");
        }
      } finally {
        setIsDownloading(false);
      }
    };

    const handleOpenNonImageAttachment = async () => {
      if (!activeAttachment?.download_path || isOpeningPreview) return;
      setIsOpeningPreview(true);
      try {
        const preview = await fetchProjectFilePreview(
          activeAttachment.download_path,
          activeAttachment.name,
          activeAttachment.content_type
        );
        onPreviewImage?.({
          ...preview,
          name: activeAttachment.name,
          sizeBytes: activeAttachment.size_bytes,
          downloadPath: activeAttachment.download_path,
          senderName: msg.sender_name || (isMe ? "You" : "Teammate"),
          caption: msg.content || "",
        });
      } catch (err) {
        const status = err?.response?.status;
        if (status === 404 || status === 400) {
          markMissingAndSync();
          toast.info("This file no longer exists.");
        } else {
          toast.error("Unable to preview attachment.");
        }
      } finally {
        setIsOpeningPreview(false);
      }
    };

    const handleOpenLightbox = (resolvedSrc) => {
      if (!resolvedSrc || !activeAttachment) return;
      onPreviewImage?.({
        src: resolvedSrc,
        name: activeAttachment.name,
        sizeBytes: activeAttachment.size_bytes,
        downloadPath: activeAttachment.download_path,
        senderName: msg.sender_name || (isMe ? "You" : "Teammate"),
        caption: msg.content || "",
      });
    };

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

        <div className="flex items-end gap-2 sm:gap-2.5 max-w-[88%] sm:max-w-[74%] min-w-0">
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

          {isDeletedAttachment ? (
            <div className={`flex flex-col gap-1.5 min-w-0 ${isMe ? "items-end" : "items-start"}`}>
              {msg.content ? (
                <div
                  className={`px-4 py-2.5 rounded-2xl text-body-md leading-relaxed shadow-xs whitespace-pre-wrap break-words [overflow-wrap:anywhere] min-w-0 max-w-full ${
                    isMe
                      ? "bg-gradient-to-r from-brand-orange-light to-brand-orange-dark text-white rounded-br-xs shadow-orange-glow"
                      : "bg-card dark:bg-surface-container-high text-text-main border border-outline-variant/40 rounded-bl-xs"
                  }`}
                >
                  <p>{msg.content}</p>
                </div>
              ) : null}
              <MissingFileSign isMe={isMe} fileName={deletedFileName} />
            </div>
          ) : isImage ? (
            /* WhatsApp-style image + optional caption inside unified bubble */
            <div
              className={`p-1.5 rounded-2xl shadow-xs overflow-hidden max-w-[min(100%,280px)] sm:max-w-[330px] ${
                isMe
                  ? "bg-gradient-to-br from-brand-orange-light to-brand-orange-dark text-white rounded-br-xs shadow-orange-glow"
                  : "bg-card dark:bg-surface-container-high text-text-main border border-outline-variant/45 rounded-bl-xs"
              }`}
            >
              <div className="relative group rounded-xl overflow-hidden bg-black/15">
                <AuthorizedAttachmentImage
                  downloadPath={activeAttachment.download_path}
                  alt={activeAttachment.name}
                  onClick={handleOpenLightbox}
                  onMissing={markMissingAndSync}
                  className="w-full max-h-[280px] sm:max-h-[300px] object-cover cursor-pointer transition-transform duration-200 group-hover:scale-[1.02]"
                  fallbackClassName="w-full max-w-[240px] h-[160px] sm:h-[180px] rounded-xl"
                />

                <div className="absolute top-2 right-2 flex items-center gap-1.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={handleDownloadAttachment}
                    disabled={isDownloading}
                    title={`Download ${activeAttachment.name}`}
                    aria-label={`Download ${activeAttachment.name}`}
                    className="p-2 rounded-lg bg-black/65 hover:bg-black/85 text-white backdrop-blur-xs cursor-pointer"
                  >
                    {isDownloading ? (
                      <FaSpinner className="animate-spin text-xs" />
                    ) : (
                      <FaDownload className="text-xs" />
                    )}
                  </button>
                  <span
                    aria-hidden="true"
                    className="p-2 rounded-lg bg-black/65 text-white backdrop-blur-xs pointer-events-none"
                  >
                    <FaExpand className="text-xs" />
                  </span>
                </div>

                {!msg.content && (
                  <div className="absolute bottom-1.5 right-2 px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-xs text-[10px] font-mono text-white flex items-center gap-1 pointer-events-none">
                    <span>{formatMessageTime(msg.created_at)}</span>
                    {isMe &&
                      (isReadByAnyone ? (
                        <FaCheckDouble className="text-[9px] text-brand-cyan" />
                      ) : (
                        <FaCheck className="text-[9px] text-white/80" />
                      ))}
                  </div>
                )}
              </div>

              {msg.content ? (
                <div className="px-2.5 pt-2 pb-1 min-w-0">
                  <p className="text-body-md leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                    {msg.content}
                  </p>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 min-w-0 max-w-full">
              {msg.content ? (
                <div
                  className={`px-4 py-2.5 rounded-2xl text-body-md leading-relaxed shadow-xs whitespace-pre-wrap break-words [overflow-wrap:anywhere] min-w-0 max-w-full ${
                    isMe
                      ? "bg-gradient-to-r from-brand-orange-light to-brand-orange-dark text-white rounded-br-xs shadow-orange-glow"
                      : "bg-card dark:bg-surface-container-high text-text-main border border-outline-variant/40 rounded-bl-xs"
                  }`}
                >
                  <p>{msg.content}</p>
                </div>
              ) : null}

              {activeAttachment && (
                <div
                  onClick={handleOpenNonImageAttachment}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (
                      e.target === e.currentTarget &&
                      (e.key === "Enter" || e.key === " ")
                    ) {
                      e.preventDefault();
                      void handleOpenNonImageAttachment();
                    }
                  }}
                  title={`Preview ${activeAttachment.name}`}
                  className={`p-3 rounded-2xl border shadow-xs flex items-center justify-between gap-2.5 sm:gap-3 w-full min-w-0 max-w-full sm:w-[min(100%,320px)] sm:max-w-sm cursor-pointer transition-colors hover:border-brand-orange/50 ${
                    isMe
                      ? "bg-card dark:bg-surface-container-high border-brand-orange/35"
                      : "bg-card dark:bg-surface-container-high border-outline-variant/45"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div className="w-9 h-9 rounded-xl bg-panel dark:bg-surface-container border border-outline-variant/40 flex items-center justify-center shrink-0">
                      {isOpeningPreview ? (
                        <FaSpinner className="animate-spin text-brand-orange text-xs" />
                      ) : (
                        renderAttachmentIcon(activeAttachment.file_type)
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p
                        title={activeAttachment.name}
                        className="text-body-sm font-semibold text-text-main truncate"
                      >
                        {activeAttachment.name}
                      </p>
                      <p className="text-[11px] font-mono text-text-muted">
                        {formatFileSize(activeAttachment.size_bytes)} · Project
                        File
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleDownloadAttachment}
                    disabled={isDownloading}
                    title={`Download ${activeAttachment.name}`}
                    aria-label={`Download ${activeAttachment.name}`}
                    className="p-2 rounded-lg bg-panel dark:bg-surface-container border border-outline-variant/40 text-text-main hover:bg-brand-orange hover:text-white hover:border-brand-orange transition-colors cursor-pointer shrink-0 disabled:opacity-60"
                  >
                    {isDownloading ? (
                      <FaSpinner className="animate-spin text-xs" />
                    ) : (
                      <FaDownload className="text-xs" />
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {(msg.content || !isImage || isDeletedAttachment) && (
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
        )}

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
