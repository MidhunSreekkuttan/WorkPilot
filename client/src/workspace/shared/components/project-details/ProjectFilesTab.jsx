import { memo, useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  FaDownload,
  FaExclamationTriangle,
  FaExternalLinkAlt,
  FaFileCode,
  FaFileImage,
  FaFilePdf,
  FaFileWord,
  FaFolderOpen,
  FaRedo,
  FaRegFileAlt,
  FaSearch,
  FaSpinner,
} from "react-icons/fa";
import { toast } from "react-toastify";
import {
  downloadProjectAttachmentFile,
  fetchProjectFiles,
} from "../../../../configs/projectDiscussionApi";
import {
  formatFileSize,
  formatRelativeTime,
} from "../../../../configs/taskHelpers";
import { SecondaryBtn } from "../../../../configs/UseBtn";
import { useSearchParams } from "react-router-dom";

const TYPE_FILTERS = [
  { id: "all", label: "All" },
  { id: "pdf", label: "PDF" },
  { id: "image", label: "Images" },
  { id: "code", label: "Code & Text" },
  { id: "word", label: "Docs" },
  { id: "other", label: "Other" },
];

const classifyFileType = (filename = "", contentType = "") => {
  const lowerName = filename.toLowerCase();
  const lowerMime = contentType.toLowerCase();
  if (lowerMime.includes("pdf") || lowerName.endsWith(".pdf")) return "pdf";
  if (lowerMime.startsWith("image/") || /\.(png|jpe?g|gif|webp|svg)$/.test(lowerName)) {
    return "image";
  }
  if (
    lowerMime.includes("word") ||
    /\.(docx?|rtf|odt)$/.test(lowerName)
  ) {
    return "word";
  }
  if (
    lowerMime.startsWith("text/") ||
    lowerMime.includes("json") ||
    /\.(txt|md|csv|json|js|jsx|ts|tsx|py|html|css|yml|yaml)$/.test(lowerName)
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
    onOpenTask,
    onNavigateWorkspaceFiles,
    onUnauthorized,
  }) => {
    const [searchQueryParams, setSearchQueryParams] = useSearchParams()
    const [searchQuery, setSearchQuery] = useState(() => searchQueryParams.get("search-files") || "");
    const [typeFilter, setTypeFilter] = useState("all");
    const [downloadingId, setDownloadingId] = useState(null);

    const handleSearchQuery = useCallback((searchQuery) => {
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
      retry: (failureCount, err) => {
        const code = err?.response?.status;
        if (code === 403 || code === 404) {
          onUnauthorized?.(err);
          return false;
        }
        return failureCount < 1;
      },
    });

    const files = useMemo(
      () => (Array.isArray(data?.results) ? data.results : []),
      [data]
    );

    const filteredFiles = useMemo(() => {
      const q = searchQuery.trim().toLowerCase();
      return files.filter((file) => {
        const category = classifyFileType(
          file.original_filename,
          file.content_type
        );
        if (typeFilter !== "all" && category !== typeFilter) return false;
        if (!q) return true;
        return (
          (file.original_filename || "").toLowerCase().includes(q) ||
          (file.task_title || "").toLowerCase().includes(q) ||
          (file.uploaded_by_name || "").toLowerCase().includes(q)
        );
      });
    }, [files, searchQuery, typeFilter]);

    const handleDownload = async (file) => {
      if (!file?.download_path || downloadingId) return;
      setDownloadingId(file.id);
      try {
        await downloadProjectAttachmentFile(
          file.download_path,
          file.original_filename
        );
      } catch (err) {
        toast.error(
          err?.response?.data?.detail ||
          "Could not download attachment. Check your access and try again."
        );
      } finally {
        setDownloadingId(null);
      }
    };

    return (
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
                Project Attachments
              </h2>
              <p className="text-body-sm text-text-muted">
                Files attached across tasks inside this project ({files.length}{" "}
                total)
              </p>
            </div>
          </div>

          {onNavigateWorkspaceFiles && (
            <SecondaryBtn
              type="button"
              onClick={onNavigateWorkspaceFiles}
              text="Open Workspace Files"
              icon={<FaExternalLinkAlt className="text-xs" />}
              position="right"
              className="px-3.5 py-2 rounded-xl text-label-md self-start md:self-auto"
            />
          )}
        </div>

        <div className="px-4 sm:px-5 py-3.5 bg-card/40 dark:bg-surface-container-low/50 border-b border-outline-variant/30 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {TYPE_FILTERS.map((filter) => (
              <button
                key={filter.id}
                type="button"
                onClick={() => setTypeFilter(filter.id)}
                className={`px-3 py-1.5 rounded-lg text-label-sm font-medium transition-colors cursor-pointer ${typeFilter === filter.id
                  ? "bg-brand-orange text-white shadow-orange-glow"
                  : "bg-card dark:bg-surface-container-high text-text-muted hover:text-text-main border border-outline-variant/30"
                  }`}
              >
                {filter.label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72">
            <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-text-placeholder" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchQuery(e.target.value)}
              placeholder="Search filename, task, uploader..."
              className="input-kinetic pl-9 py-2 text-body-sm bg-surface-container-lowest"
            />
          </div>
        </div>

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
                {error?.response?.data?.detail || "Unable to load project files."}
              </p>
              <SecondaryBtn
                type="button"
                onClick={() => refetch()}
                text="Retry"
                icon={<FaRedo className="text-xs" />}
                className="px-4 py-2 rounded-xl text-label-md"
              />
            </div>
          ) : filteredFiles.length === 0 ? (
            <div className="py-14 text-center flex flex-col items-center gap-2">
              <div className="w-12 h-12 rounded-2xl bg-card dark:bg-surface-container-high border border-outline-variant/40 flex items-center justify-center text-text-placeholder">
                <FaFolderOpen className="text-lg" />
              </div>
              <p className="text-title-sm font-semibold text-text-main">
                {files.length === 0
                  ? "No project attachments yet"
                  : "No matching files found"}
              </p>
              <p className="text-body-sm text-text-muted max-w-[40vw]">
                {files.length === 0
                  ? "Attachments uploaded inside tasks in this project appear here automatically."
                  : "Try adjusting the file type filter or search keywords."}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredFiles.map((file) => {
                const type = classifyFileType(
                  file.original_filename,
                  file.content_type
                );
                const isDownloading = downloadingId === file.id;

                return (
                  <div
                    key={file.id}
                    className="p-3.5 rounded-xl bg-card/60 dark:bg-surface-container-high/50 border border-outline-variant/35 hover:border-brand-cyan/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start sm:items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-panel dark:bg-surface-container border border-outline-variant/40 flex items-center justify-center shrink-0">
                        {renderFileIcon(type)}
                      </div>

                      <div className="min-w-0">
                        <p className="text-body-md font-semibold text-text-main truncate">
                          {file.original_filename}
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

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      {file.task_id && onOpenTask && (
                        <button
                          type="button"
                          onClick={() => onOpenTask(file.task_id)}
                          className="px-2.5 py-1.5 rounded-lg bg-panel dark:bg-surface-container border border-outline-variant/40 hover:border-brand-orange/45 text-xs font-mono text-text-muted hover:text-brand-orange transition-colors cursor-pointer max-w-[190px] truncate"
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
                        className="px-3.5 py-1.5 rounded-lg text-label-sm"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    );
  }
);

ProjectFilesTab.displayName = "ProjectFilesTab";

export default ProjectFilesTab;
