import { memo, useEffect, useState } from "react";
import {
  FaBan,
  FaDownload,
  FaFileWord,
  FaRegFileAlt,
  FaSpinner,
  FaTimes,
  FaVolumeUp,
} from "react-icons/fa";
import { toast } from "react-toastify";
import {
  downloadProjectAttachmentFile,
  getCachedAuthorizedPreview,
  loadAuthorizedPreview,
} from "../../../../../configs/projectDiscussionApi";
import { formatFileSize } from "../../../../../configs/taskHelpers";

export const AuthorizedAttachmentImage = memo(
  ({
    downloadPath,
    alt = "Attachment image",
    className = "",
    fallbackClassName = "",
    compact = false,
    onClick,
    onMissing,
  }) => {
    const cached = getCachedAuthorizedPreview(downloadPath);
    const [resolved, setResolved] = useState(() =>
      cached?.status === "loaded"
        ? { path: downloadPath, status: "loaded", url: cached.url }
        : { path: downloadPath, status: "loading", url: "" }
    );

    useEffect(() => {
      if (!downloadPath) return undefined;
      let cancelled = false;

      loadAuthorizedPreview(downloadPath).then((entry) => {
        if (cancelled) return;
        setResolved({
          path: downloadPath,
          status: entry.status,
          url: entry.url,
        });
        if (entry.status === "error") {
          onMissing?.();
        }
      });

      return () => {
        cancelled = true;
      };
    }, [downloadPath, onMissing]);

    const current =
      resolved.path === downloadPath
        ? resolved
        : cached?.status === "loaded"
          ? { status: "loaded", url: cached.url }
          : { status: "loading", url: "" };

    if (current.status === "loading") {
      return (
        <div
          className={`flex items-center justify-center bg-surface-container-low animate-pulse ${fallbackClassName}`}
        >
          <FaSpinner className="animate-spin text-text-muted text-sm" />
        </div>
      );
    }

    if (current.status === "error" || !current.url) {
      return (
        <div
          title="Image unavailable"
          className={`flex items-center justify-center gap-1.5 bg-surface-container-low text-text-muted text-xs font-mono ${
            compact ? "" : "px-3"
          } ${fallbackClassName}`}
        >
          <FaBan className="text-[11px] shrink-0" />
          {!compact && <span>Image unavailable</span>}
        </div>
      );
    }

    return (
      <img
        src={current.url}
        alt={alt}
        onClick={() => onClick?.(current.url)}
        className={className}
      />
    );
  }
);

AuthorizedAttachmentImage.displayName = "AuthorizedAttachmentImage";

export const ImageLightboxModal = memo(({ preview, onClose }) => {
  const [isDownloading, setIsDownloading] = useState(false);

  useEffect(() => {
    const srcToRevoke = preview?.revokeOnClose ? preview.src : null;
    return () => {
      if (srcToRevoke) {
        window.URL.revokeObjectURL(srcToRevoke);
      }
    };
  }, [preview]);

  useEffect(() => {
    if (!preview) return undefined;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose, preview]);

  if (!preview) return null;

  const previewKind = preview.kind || "image";

  const handleDownload = async () => {
    if (!preview.downloadPath || isDownloading) return;
    setIsDownloading(true);
    try {
      await downloadProjectAttachmentFile(preview.downloadPath, preview.name);
    } catch {
      toast.error("Unable to download file.");
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={preview.name || "File preview"}
      className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex flex-col justify-between p-3 sm:p-6"
    >
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-4 text-white shrink-0">
        <div className="min-w-0 flex-1">
          <p className="text-body-md font-semibold truncate">
            {preview.name || "File Preview"}
          </p>
          <p className="text-xs font-mono text-white/70 truncate">
            {preview.senderName ? `${preview.senderName} · ` : ""}
            {preview.sizeBytes ? formatFileSize(preview.sizeBytes) : ""}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {preview.downloadPath && (
            <button
              type="button"
              onClick={handleDownload}
              disabled={isDownloading}
              aria-label={`Download ${preview.name || "file"}`}
              title="Download file"
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[38px] rounded-xl bg-white/12 hover:bg-brand-orange text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              {isDownloading ? (
                <FaSpinner className="animate-spin text-xs" />
              ) : (
                <FaDownload className="text-xs" />
              )}
              <span>{isDownloading ? "Downloading..." : "Download"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close file preview"
            title="Close (Esc)"
            className="p-2.5 min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
          >
            <FaTimes className="text-sm" />
          </button>
        </div>
      </div>

      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className="flex-1 flex items-center justify-center min-h-0 py-3 sm:py-4"
      >
        {previewKind === "image" && (
          <img
            src={preview.src}
            alt={preview.name || "Preview"}
            className="max-h-[78dvh] max-w-[94vw] sm:max-w-[92vw] object-contain rounded-xl shadow-2xl select-none"
          />
        )}

        {previewKind === "pdf" && (
          <iframe
            src={preview.src}
            title={preview.name || "PDF Preview"}
            className="w-full max-w-5xl h-[78dvh] rounded-xl bg-white shadow-2xl border border-white/15"
          />
        )}

        {previewKind === "text" && (
          <div className="w-full max-w-5xl h-[78dvh] rounded-xl bg-[#0d1117] border border-white/15 shadow-2xl flex flex-col overflow-hidden text-left">
            {preview.isTruncated && (
              <div className="px-4 py-2 bg-brand-orange/20 border-b border-brand-orange/35 text-xs font-mono text-amber-200 shrink-0">
                Showing first 250,000 characters — click Download for the full file.
              </div>
            )}
            <pre className="flex-1 overflow-auto p-4 sm:p-5 text-xs sm:text-sm font-mono leading-relaxed text-slate-100 whitespace-pre-wrap break-words custom-scrollbar">
              {preview.textContent || "(Empty file)"}
            </pre>
          </div>
        )}

        {previewKind === "video" && (
          <video
            controls
            src={preview.src}
            className="max-h-[78dvh] max-w-[94vw] sm:max-w-[92vw] rounded-xl shadow-2xl bg-black"
          />
        )}

        {previewKind === "audio" && (
          <div className="w-full max-w-md rounded-2xl bg-surface-container border border-white/15 p-5 sm:p-6 shadow-2xl flex flex-col items-center gap-4 text-center text-white">
            <div className="w-14 h-14 rounded-2xl bg-brand-cyan/20 text-brand-cyan border border-brand-cyan/35 flex items-center justify-center">
              <FaVolumeUp className="text-2xl" />
            </div>
            <p className="text-body-md font-semibold break-all">
              {preview.name || "Audio file"}
            </p>
            <audio controls src={preview.src} className="w-full" />
          </div>
        )}

        {previewKind === "unsupported" && (
          <div className="w-full max-w-md rounded-2xl bg-panel dark:bg-surface-container border border-white/15 p-7 shadow-2xl flex flex-col items-center gap-4 text-center">
            <div className="w-14 h-14 rounded-2xl bg-card dark:bg-surface-container-high border border-outline-variant/40 flex items-center justify-center">
              {preview.fileType === "word" ? (
                <FaFileWord className="text-blue-500 text-2xl" />
              ) : (
                <FaRegFileAlt className="text-brand-orange text-2xl" />
              )}
            </div>
            <div className="space-y-1 min-w-0 max-w-full">
              <p className="text-title-sm font-semibold text-text-main break-all">
                {preview.name || "Document"}
              </p>
              <p className="text-body-sm text-text-muted">
                Inline preview is not available for this file format.
              </p>
              {preview.sizeBytes ? (
                <p className="text-xs font-mono text-text-placeholder pt-0.5">
                  {formatFileSize(preview.sizeBytes)}
                </p>
              ) : null}
            </div>
            {preview.downloadPath && (
              <button
                type="button"
                onClick={handleDownload}
                disabled={isDownloading}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-orange hover:brightness-110 text-white text-label-md font-semibold shadow-orange-glow transition-all cursor-pointer disabled:opacity-60"
              >
                {isDownloading ? (
                  <FaSpinner className="animate-spin text-xs" />
                ) : (
                  <FaDownload className="text-xs" />
                )}
                <span>{isDownloading ? "Downloading..." : "Download File"}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {preview.caption ? (
        <div className="max-w-2xl mx-auto px-4 py-2 rounded-xl bg-black/60 border border-white/10 text-center text-body-sm text-white/95">
          {preview.caption}
        </div>
      ) : (
        <div />
      )}
    </div>
  );
});

ImageLightboxModal.displayName = "ImageLightboxModal";

export const FilePreviewModal = ImageLightboxModal;