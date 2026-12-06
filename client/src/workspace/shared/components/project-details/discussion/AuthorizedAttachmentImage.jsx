import { memo, useEffect, useState } from "react";
import { FaBan, FaDownload, FaSpinner, FaTimes } from "react-icons/fa";
import { toast } from "react-toastify";
import AxiosInstance from "../../../../../configs/AxiosInstance";
import { downloadProjectAttachmentFile } from "../../../../../configs/projectDiscussionApi";
import { formatFileSize } from "../../../../../configs/taskHelpers";

const blobPreviewCache = new Map();

const loadAuthorizedPreview = (downloadPath) => {
  const existing = blobPreviewCache.get(downloadPath);
  if (existing?.status === "loaded" && existing.url) {
    return Promise.resolve({ status: "loaded", url: existing.url });
  }
  if (existing?.promise) {
    return existing.promise;
  }

  const promise = AxiosInstance.get(downloadPath, { responseType: "blob" })
    .then((resp) => {
      const url = window.URL.createObjectURL(resp.data);
      const entry = { status: "loaded", url };
      if (blobPreviewCache.size >= 120) {
        const oldestKey = blobPreviewCache.keys().next().value;
        const oldest = blobPreviewCache.get(oldestKey);
        if (oldest?.url) window.URL.revokeObjectURL(oldest.url);
        blobPreviewCache.delete(oldestKey);
      }
      blobPreviewCache.set(downloadPath, entry);
      return entry;
    })
    .catch(() => {
      blobPreviewCache.delete(downloadPath);
      return { status: "error", url: "" };
    });

  blobPreviewCache.set(downloadPath, { status: "loading", promise });
  return promise;
};

export const AuthorizedAttachmentImage = memo(
  ({
    downloadPath,
    alt = "Attachment image",
    className = "",
    fallbackClassName = "",
    onClick,
    onMissing,
  }) => {
    const cached = blobPreviewCache.get(downloadPath);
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
          className={`flex items-center justify-center gap-1.5 bg-surface-container-low text-text-muted text-xs font-mono px-3 ${fallbackClassName}`}
        >
          <FaBan className="text-[11px]" />
          <span>Image unavailable</span>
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

  const handleDownload = async () => {
    if (!preview.downloadPath || isDownloading) return;
    setIsDownloading(true);
    try {
      await downloadProjectAttachmentFile(preview.downloadPath, preview.name);
    } catch {
      toast.error("Unable to download image.");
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
      aria-label={preview.name || "Image preview"}
      className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex flex-col justify-between p-4 sm:p-6"
    >
      <div className="flex items-center justify-between gap-4 text-white">
        <div className="min-w-0">
          <p className="text-body-md font-semibold truncate">
            {preview.name || "Image"}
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
              aria-label="Download image"
              title="Download image"
              className="p-2.5 rounded-xl bg-white/10 hover:bg-brand-orange text-white transition-colors cursor-pointer disabled:opacity-60"
            >
              {isDownloading ? (
                <FaSpinner className="animate-spin text-sm" />
              ) : (
                <FaDownload className="text-sm" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close image preview"
            title="Close (Esc)"
            className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
          >
            <FaTimes className="text-sm" />
          </button>
        </div>
      </div>

      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className="flex-1 flex items-center justify-center min-h-0 py-4"
      >
        <img
          src={preview.src}
          alt={preview.name || "Preview"}
          className="max-h-[78vh] max-w-[92vw] object-contain rounded-xl shadow-2xl select-none"
        />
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
