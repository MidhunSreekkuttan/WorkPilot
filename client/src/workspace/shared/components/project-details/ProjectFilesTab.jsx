import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FaComments,
  FaDownload,
  FaExclamationTriangle,
  FaExternalLinkAlt,
  FaFileCode,
  FaFileImage,
  FaFilePdf,
  FaFileWord,
  FaFolderOpen,
  FaPaperclip,
  FaRedo,
  FaRegFileAlt,
  FaSearch,
  FaSpinner,
  FaTrashAlt,
} from "react-icons/fa";
import { toast } from "react-toastify";
import {
  deleteProjectFile,
  downloadProjectAttachmentFile,
  fetchProjectFilePreview,
  fetchProjectFiles,
} from "../../../../configs/projectDiscussionApi";
import { createOptimisticFileDeleteHandlers } from "../../../../configs/realtimeCache";
import {
  formatFileSize,
  formatRelativeTime,
} from "../../../../configs/taskHelpers";
import { GhostBtn, PrimaryBtn, SecondaryBtn } from "../../../../configs/UseBtn";
import { extractApiError } from "../../../../configs/workspaceHelpers";
import {
  AuthorizedAttachmentImage,
  FilePreviewModal,
} from "./discussion/AuthorizedAttachmentImage";

const classifyFileType = (filename = "", contentType = "") => {
  const lowerName = filename.toLowerCase();
  const lowerMime = contentType.toLowerCase();
  if (lowerMime.includes("pdf") || lowerName.endsWith(".pdf")) return "pdf";
  if (
    lowerMime.startsWith("image/") ||
    /\.(png|jpe?g|gif|webp|svg|bmp)$/.test(lowerName)
  ) {
    return "image";
  }
  if (lowerMime.includes("word") || /\.(docx?|rtf|odt)$/.test(lowerName)) {
    return "word";
  }
  if (
    lowerMime.startsWith("text/") ||
    lowerMime.includes("json") ||
    /\.(txt|md|csv|json|js|jsx|ts|tsx|py|html|css|yml|yaml|sql|xml)$/.test(
      lowerName
    )
  ) {
    return "code";
  }
  return "other";
};

const renderFileIcon = (type) => {
  if (type === "pdf") return <FaFilePdf className="text-red-500 text-lg" />;
  if (type === "image")
    return <FaFileImage className="text-brand-emerald text-lg" />;
  if (type === "code")
    return <FaFileCode className="text-brand-cyan text-lg" />;
  if (type === "word") return <FaFileWord className="text-blue-500 text-lg" />;
  return <FaRegFileAlt className="text-brand-orange text-lg" />;
};

const ProjectFilesTab = memo(
  ({
    workspaceId,
    projectId,
    projectName = "",
    onOpenTask,
    onOpenDiscussion,
    onNavigateWorkspaceFiles,
    onUnauthorized,
  }) => {
    const queryClient = useQueryClient();

    const [searchQueryParams, setSearchQueryParams] = useSearchParams()
    const [searchQuery, setSearchQuery] = useState(() => searchQueryParams.get("search-files") || "");
    const [sourceFilter, setSourceFilter] = useState("all");
    const [downloadingKey, setDownloadingKey] = useState(null);
    const [openingKey, setOpeningKey] = useState(null);
    const [fileToDelete, setFileToDelete] = useState(null);
    const [previewImage, setPreviewImage] = useState(null);

    const handlesearchQuery = useCallback((searchQuery) => {
      setSearchQuery(searchQuery)
      setSearchQueryParams((prev) => {
        if (searchQuery) {
          prev.set("search-files", searchQuery)
        } else {
          prev.delete("search-files")
        }
        return prev
      })
    }, [setSearchQueryParams])

    const {
      data,
      isLoading,
      error,
      refetch,
    } = useQuery({
      queryKey: ["project-files", String(workspaceId), String(projectId)],
      queryFn: () => fetchProjectFiles(workspaceId, projectId),
      enabled: Boolean(workspaceId && projectId),
      refetchOnMount: "always",
      retry: (failureCount, err) => {
        const code = err?.response?.status;
        if (code === 403 || code === 404) {
          onUnauthorized?.(err);
          return false;
        }
        return failureCount < 1;
      },
    });

    const invalidateAllFileQueries = async () => {
      const wId = String(workspaceId);
      const pId = String(projectId);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["project-files", wId, pId],
          refetchType: "active",
        }),
        queryClient.invalidateQueries({
          queryKey: ["project-details", wId, pId],
          refetchType: "active",
        }),
        queryClient.invalidateQueries({
          queryKey: ["project-discussion", wId, pId],
          refetchType: "active",
        }),
        queryClient.invalidateQueries({
          queryKey: ["project-discussion-messages", wId, pId],
          refetchType: "active",
        }),
        queryClient.invalidateQueries({
          queryKey: ["workspace-files", wId],
          refetchType: "active",
        }),
        queryClient.invalidateQueries({
          queryKey: ["workspace-overview", wId],
          refetchType: "active",
        }),
        queryClient.invalidateQueries({
          queryKey: ["workspace-dashboard"],
          refetchType: "active",
        }),
        queryClient.invalidateQueries({
          queryKey: ["dashboard"],
          refetchType: "active",
        }),
      ]);
    };

    const deleteMutation = useMutation({
      mutationKey: ["file-delete"],
      mutationFn: (fileId) => deleteProjectFile(workspaceId, projectId, fileId),
      ...createOptimisticFileDeleteHandlers({
        queryClient,
        resolveTarget: (fileId) => ({
          workspaceId,
          projectId,
          fileId,
          sourceType: "project_file",
        }),
        invalidate: invalidateAllFileQueries,
        onClose: () => setFileToDelete(null),
        onSuccessToast: () => toast.success("Project file removed."),
        onAlreadyRemovedToast: () =>
          toast.info("This file was already removed."),
        onErrorToast: (err) =>
          toast.error(extractApiError(err, "Unable to remove project file.")),
      }),
    });

    useEffect(() => {
      document.body.style.overflow = fileToDelete ? "hidden" : "";
      const handleEsc = (e) => {
        if (e.key === "Escape" && !deleteMutation.isPending) {
          setFileToDelete(null);
        }
      };
      window.addEventListener("keydown", handleEsc);
      return () => {
        document.body.style.overflow = "";
        window.removeEventListener("keydown", handleEsc);
      };
    }, [deleteMutation.isPending, fileToDelete]);

    const files = useMemo(
      () => (Array.isArray(data?.results) ? data.results : []),
      [data]
    );

    const discussionFilesCount = useMemo(
      () =>
        files.filter(
          (file) => (file.source_type || "task_attachment") === "project_file"
        ).length,
      [files]
    );
    const taskAttachmentsCount = files.length - discussionFilesCount;

    const filteredFiles = useMemo(() => {
      const q = searchQuery.trim().toLowerCase();
      return files.filter((file) => {
        const sourceType = file.source_type || "task_attachment";
        if (sourceFilter !== "all" && sourceType !== sourceFilter) {
          return false;
        }
        if (!q) return true;
        const fileName = file.name || file.original_filename || "";
        return (
          fileName.toLowerCase().includes(q) ||
          (file.task_title || "").toLowerCase().includes(q) ||
          (file.uploaded_by_name || "").toLowerCase().includes(q)
        );
      });
    }, [files, searchQuery, sourceFilter]);

    const handleDownload = async (file) => {
      const itemKey = `${file.source_type || "att"}-${file.id}`;
      if (!file?.download_path || downloadingKey) return;
      setDownloadingKey(itemKey);
      try {
        await downloadProjectAttachmentFile(
          file.download_path,
          file.name || file.original_filename
        );
      } catch (err) {
        toast.error(
          err?.response?.data?.detail ||
          "Could not download file. Check your access and try again."
        );
      } finally {
        setDownloadingKey(null);
      }
    };

    const handleOpenFile = async (file) => {
      const displayName = file.name || file.original_filename || "Untitled";
      const sourceType = file.source_type || "task_attachment";
      const itemKey = `${sourceType}-${file.id}`;
      if (!file?.download_path || openingKey) return;

      setOpeningKey(itemKey);
      try {
        const preview = await fetchProjectFilePreview(
          file.download_path,
          displayName,
          file.content_type
        );
        setPreviewImage({
          ...preview,
          name: displayName,
          sizeBytes: file.size_bytes,
          downloadPath: file.download_path,
          senderName: file.uploaded_by_name,
        });
      } catch (err) {
        toast.error(
          err?.response?.data?.detail ||
          "Could not preview file. Check your access and try again."
        );
      } finally {
        setOpeningKey(null);
      }
    };

    return (
      <>
        <section
          aria-label="Project Files"
          className="bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/40 shadow-level-2 overflow-hidden"
        >
          <div className="p-4 sm:p-5 border-b border-outline-variant/40 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-brand-cyan/15 text-brand-cyan border border-brand-cyan/30 flex items-center justify-center shrink-0">
                <FaFolderOpen className="text-base" />
              </div>
              <div>
                <h2 className="text-title-md font-semibold text-text-main">
                  Project Files &amp; Media
                </h2>
                <p className="text-body-sm text-text-muted">
                  {files.length} shared file{files.length === 1 ? "" : "s"} ·
                  marked under {projectName || "this project"} in Workspace
                  Files
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
              {onOpenDiscussion && (
                <SecondaryBtn
                  type="button"
                  onClick={onOpenDiscussion}
                  text="Share File in Discussion"
                  icon={<FaComments className="text-xs text-brand-orange" />}
                  position="left"
                  className="px-3.5 py-2 rounded-xl text-label-md"
                />
              )}
              {onNavigateWorkspaceFiles && (
                <SecondaryBtn
                  type="button"
                  onClick={onNavigateWorkspaceFiles}
                  text="Workspace Files"
                  icon={<FaExternalLinkAlt className="text-xs" />}
                  position="right"
                  className="px-3.5 py-2 rounded-xl text-label-md"
                />
              )}
            </div>
          </div>

          {files.length > 0 && (
            <div className="px-4 sm:px-5 py-3 bg-card/40 dark:bg-surface-container-low/50 border-b border-outline-variant/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-text-placeholder" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => handlesearchQuery(e.target.value)}
                  placeholder="Search files by name, uploader, task..."
                  className="input-kinetic pl-9 py-2 text-body-sm bg-surface-container-lowest"
                />
              </div>

              <select
                aria-label="Filter files by source"
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                className="input-kinetic py-2 text-body-sm bg-surface-container-lowest w-full sm:w-56 pr-8"
              >
                <option value="all">All Files ({files.length})</option>
                <option value="project_file">
                  From Discussion ({discussionFilesCount})
                </option>
                <option value="task_attachment">
                  Task Attachments ({taskAttachmentsCount})
                </option>
              </select>
            </div>
          )}

          <div className="p-4 sm:p-5">
            {isLoading ? (
              <div className="space-y-3 py-2">
                {[1, 2, 3].map((row) => (
                  <div
                    key={row}
                    className="h-16 rounded-xl bg-card/70 dark:bg-surface-container-high/50 border border-outline-variant/30 animate-pulse"
                  />
                ))}
              </div>
            ) : error ? (
              <div className="py-12 text-center flex flex-col items-center gap-3">
                <FaExclamationTriangle className="text-red-500 text-xl" />
                <p className="text-body-sm text-text-muted">
                  {error?.response?.data?.detail ||
                    "Unable to load project files."}
                </p>
                <SecondaryBtn
                  type="button"
                  onClick={() => refetch()}
                  text="Retry"
                  icon={<FaRedo className="text-xs" />}
                  className="px-4 py-2 rounded-xl text-label-md"
                />
              </div>
            ) : files.length === 0 ? (
              /* WhatsApp-style empty media state directing to Discussion tab */
              <div className="py-16 px-4 text-center flex flex-col items-center gap-3.5">
                <div className="w-16 h-16 rounded-full bg-brand-orange/12 text-brand-orange border border-brand-orange/25 flex items-center justify-center relative">
                  <FaComments className="text-2xl" />
                  <span className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-panel dark:bg-surface-container border border-outline-variant/50 flex items-center justify-center text-brand-cyan shadow-xs">
                    <FaPaperclip className="text-xs" />
                  </span>
                </div>
                <div className="space-y-1.5 max-w-md">
                  <h3 className="text-title-md font-semibold text-text-main">
                    No files or media shared yet
                  </h3>
                  <p className="text-body-sm text-text-muted leading-relaxed">
                    Send photos or documents in the{" "}
                    <strong className="text-text-main">Discussion</strong> tab
                    and they&apos;ll show up right here automatically — just
                    like chat media.
                  </p>
                </div>
                {onOpenDiscussion && (
                  <PrimaryBtn
                    type="button"
                    onClick={onOpenDiscussion}
                    text="Go to Discussion to Share Files"
                    icon={<FaComments className="text-xs" />}
                    position="left"
                    className="px-5 py-2.5 rounded-xl text-label-md shadow-orange-glow mt-1"
                  />
                )}
              </div>
            ) : filteredFiles.length === 0 ? (
              <div className="py-12 text-center flex flex-col items-center gap-2">
                <p className="text-title-sm font-semibold text-text-main">
                  {searchQuery.trim()
                    ? `No files matching "${searchQuery.trim()}"`
                    : sourceFilter === "project_file"
                      ? "No files shared in Discussion yet"
                      : "No task attachments in this project yet"}
                </p>
                <p className="text-body-sm text-text-muted">
                  {searchQuery.trim()
                    ? "Try clearing or changing your search keywords or filter."
                    : "Switch the source filter to view other files in this project."}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredFiles.map((file) => {
                  const displayName =
                    file.name || file.original_filename || "Untitled";
                  const sourceType = file.source_type || "task_attachment";
                  const itemKey = `${sourceType}-${file.id}`;
                  const type =
                    file.file_type ||
                    classifyFileType(displayName, file.content_type);
                  const isImage =
                    type === "image" ||
                    (file.content_type || "").toLowerCase().startsWith("image/");
                  const isDownloading = downloadingKey === itemKey;
                  const isOpening = openingKey === itemKey;

                  return (
                    <div
                      key={itemKey}
                      onClick={() => handleOpenFile(file)}
                      onKeyDown={(e) => {
                        if (
                          e.target === e.currentTarget &&
                          (e.key === "Enter" || e.key === " ")
                        ) {
                          e.preventDefault();
                          void handleOpenFile(file);
                        }
                      }}
                      tabIndex={0}
                      role="button"
                      aria-label={`Preview ${displayName}`}
                      title={`Click to preview ${displayName}`}
                      className="p-3.5 rounded-xl bg-card/60 dark:bg-surface-container-high/50 border border-outline-variant/35 hover:border-brand-orange/45 hover:bg-card dark:hover:bg-surface-container-high transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
                    >
                      <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                        {isImage && file.download_path ? (
                          <AuthorizedAttachmentImage
                            downloadPath={file.download_path}
                            alt={displayName}
                            compact
                            className="w-11 h-11 rounded-xl object-cover border border-outline-variant/40 shrink-0"
                            fallbackClassName="w-11 h-11 rounded-xl border border-outline-variant/40 shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-xl bg-panel dark:bg-surface-container border border-outline-variant/40 flex items-center justify-center shrink-0">
                            {isOpening ? (
                              <FaSpinner className="animate-spin text-brand-orange text-sm" />
                            ) : (
                              renderFileIcon(type)
                            )}
                          </div>
                        )}

                        <div className="min-w-0">
                          <p className="text-body-md font-semibold text-text-main truncate">
                            {displayName}
                          </p>
                          <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-xs font-mono text-text-muted mt-0.5">
                            <span>{formatFileSize(file.size_bytes)}</span>
                            <span>·</span>
                            <span>by {file.uploaded_by_name}</span>
                            <span>·</span>
                            <span>{formatRelativeTime(file.uploaded_at)}</span>
                          </div>
                        </div>
                      </div>

                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="flex flex-wrap sm:flex-nowrap items-center justify-end gap-2 shrink-0 w-full sm:w-auto"
                      >
                        {file.task_id && onOpenTask && (
                          <button
                            type="button"
                            onClick={() => onOpenTask(file.task_id)}
                            className="px-2.5 py-1.5 min-h-[36px] rounded-lg bg-panel dark:bg-surface-container border border-outline-variant/40 hover:border-brand-orange/45 text-xs font-mono text-text-muted hover:text-brand-orange transition-colors cursor-pointer max-w-[160px] sm:max-w-[190px] truncate"
                            title={`Open task: ${file.task_title}`}
                          >
                            {file.task_short_code} · {file.task_title}
                          </button>
                        )}

                        <SecondaryBtn
                          type="button"
                          onClick={() => handleDownload(file)}
                          disabled={isDownloading}
                          text={isDownloading ? "Downloading" : "Download"}
                          icon={
                            isDownloading ? (
                              <FaSpinner className="animate-spin text-xs" />
                            ) : (
                              <FaDownload className="text-xs" />
                            )
                          }
                          className="px-3.5 py-1.5 min-h-[36px] rounded-lg text-label-sm"
                        />

                        {sourceType === "project_file" && file.can_delete && (
                          <button
                            type="button"
                            onClick={() => setFileToDelete(file)}
                            title={`Delete ${displayName}`}
                            aria-label={`Delete ${displayName}`}
                            className="p-2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-text-muted hover:text-error hover:bg-error/10 transition-colors cursor-pointer"
                          >
                            <FaTrashAlt className="text-xs" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <FilePreviewModal
          preview={previewImage}
          onClose={() => setPreviewImage(null)}
        />

        {/* CONFIRM DELETE PROJECT FILE MODAL */}
        {fileToDelete && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget && !deleteMutation.isPending) {
                setFileToDelete(null);
              }
            }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2.5 sm:p-6 bg-background/80 backdrop-blur-md"
          >
            <div className="w-full max-w-md max-h-[90dvh] flex flex-col overflow-hidden bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl">
              <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 sm:p-6 flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-error/15 border border-error/30 text-error flex items-center justify-center shrink-0">
                  <FaExclamationTriangle className="text-base" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-headline-sm font-bold text-text-main">
                    Delete Project File
                  </h3>
                  <p className="text-body-sm text-text-muted mt-1 break-words">
                    Remove{" "}
                    <strong className="text-text-main">
                      {fileToDelete.name || fileToDelete.original_filename}
                    </strong>{" "}
                    ({formatFileSize(fileToDelete.size_bytes)}) from{" "}
                    {projectName || "this project"} and Workspace Files?
                  </p>
                </div>
              </div>

              <div className="shrink-0 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2 px-5 sm:px-6 py-4 border-t border-outline-variant/30 bg-panel/95 dark:bg-surface-container">
                <GhostBtn
                  type="button"
                  disabled={deleteMutation.isPending}
                  onClick={() => setFileToDelete(null)}
                  text="Cancel"
                  className="px-4 py-2.5 sm:py-2 rounded-lg justify-center"
                />
                <button
                  type="button"
                  disabled={deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate(fileToDelete.id)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-lg bg-error hover:brightness-110 text-white text-label-md font-semibold transition-all cursor-pointer disabled:opacity-60"
                >
                  {deleteMutation.isPending && (
                    <FaSpinner className="text-xs animate-spin" />
                  )}
                  <span>
                    {deleteMutation.isPending ? "Deleting..." : "Delete File"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }
);

ProjectFilesTab.displayName = "ProjectFilesTab";

export default ProjectFilesTab;