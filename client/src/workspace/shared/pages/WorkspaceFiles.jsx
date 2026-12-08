import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Helmet } from "react-helmet-async";
import { useNavigate, useOutletContext, useParams, useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import {
  FaCloudUploadAlt,
  FaDownload,
  FaExclamationTriangle,
  FaFileCode,
  FaFileImage,
  FaFilePdf,
  FaFileWord,
  FaFolderOpen,
  FaGlobe,
  FaRegFileAlt,
  FaSearch,
  FaSpinner,
  FaTimes,
  FaTrashAlt,
} from "react-icons/fa";
import AxiosInstance from "../../../configs/AxiosInstance";
import {
  downloadProjectAttachmentFile,
  fetchProjectFilePreview,
} from "../../../configs/projectDiscussionApi";
import WorkspaceSkeleton from "../components/WorkspaceLoaders";
import {
  formatDateTime,
  formatFileSize,
  formatRelativeTime,
} from "../../../configs/taskHelpers";
import { GhostBtn, PrimaryBtn, SecondaryBtn } from "../../../configs/UseBtn";
import { createOptimisticFileDeleteHandlers } from "../../../configs/realtimeCache";
import { extractApiError } from "../../../configs/workspaceHelpers";
import { useGlobalUserContext } from "../../../context/GlobalUserContext";
import { useFetchApi, useMutateApi } from "../../../coustom-hooks/UseCallApi";
import { UserAvatar } from "../components/TaskInspectorSections";
import {
  AuthorizedAttachmentImage,
  FilePreviewModal,
} from "../components/project-details/discussion/AuthorizedAttachmentImage";

const FILE_TYPE_FILTERS = [
  { id: "all", label: "All Files" },
  { id: "pdf", label: "PDF" },
  { id: "code", label: "Code & Docs" },
  { id: "word", label: "Word" },
  { id: "image", label: "Images" },
  { id: "other", label: "Other" },
];

const FILE_TYPE_LABELS = {
  pdf: "PDF",
  code: "CODE / TEXT",
  word: "WORD",
  image: "IMAGE",
  other: "FILE",
};

const getFileIcon = (type) => {
  if (type === "pdf") return <FaFilePdf className="text-red-500 text-lg" />;
  if (type === "code")
    return <FaFileCode className="text-brand-cyan text-lg" />;
  if (type === "word") return <FaFileWord className="text-blue-500 text-lg" />;
  if (type === "image")
    return <FaFileImage className="text-brand-emerald text-lg" />;
  return <FaRegFileAlt className="text-brand-orange text-lg" />;
};

const WorkspaceFiles = () => {
  const { workspaceId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fileInputRef = useRef(null);
  const { userData } = useGlobalUserContext();
  const outletContext = useOutletContext() || {};
  const rawRole = outletContext.role || "member";
  const normalizedRole = Array.isArray(rawRole) ? rawRole[0] : rawRole;
  const isManager = normalizedRole === "manager";
  const workspaceName =
    outletContext.workspace?.name || `Workspace #${workspaceId}`;

  const [typeFilter, setTypeFilter] = useState("all");
  const [scopeFilter, setScopeFilter] = useState("all");
  const [searchQueryParams, setSearchQueryParams] = useSearchParams()
  const [searchQuery, setSearchQuery] = useState(() => searchQueryParams.get("search-project") || "");
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [customFileName, setCustomFileName] = useState("");
  const [uploadProjectId, setUploadProjectId] = useState("");
  const [fileToDelete, setFileToDelete] = useState(null);
  const [previewFile, setPreviewFile] = useState(null);
  const [openingFileId, setOpeningFileId] = useState(null);
  const [downloadingFileId, setDownloadingFileId] = useState(null);

  const handleSearchQuery = useCallback((searchQuery) => {
    setSearchQuery(searchQuery?.trim())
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
    data: filesResponse,
    isLoading,
    isError,
    error,
    refetch,
  } = useFetchApi(
    ["workspace-files", workspaceId],
    `/workspaces/${workspaceId}/files/`,
    {
      enabled: Boolean(workspaceId),
    }
  );

  const { data: projectsResponse } = useFetchApi(
    ["workspace-projects", workspaceId],
    `/workspaces/${workspaceId}/projects/`,
    {
      enabled: Boolean(workspaceId),
    }
  );

  const fileInvalidationKeys = () => [
    ["workspace-files", workspaceId],
    ["project-files", workspaceId],
    ["project-details", workspaceId],
    ["project-discussion", workspaceId],
    ["project-discussion-messages", workspaceId],
    ["workspace-overview", workspaceId],
    ["workspace-detail", workspaceId],
    ["workspace-dashboard"],
    ["dashboard"],
    ["notifications-unread-count"],
    ["notifications-feed"],
  ];

  const invalidateWorkspaceFileQueries = async () => {
    const keys = fileInvalidationKeys();
    await Promise.all(
      keys.map((queryKey) =>
        queryClient.invalidateQueries({
          queryKey,
          refetchType: "active",
        })
      )
    );
  };

  const uploadFileMutation = useMutateApi(
    ({ file, name, projectId }) => {
      const formData = new FormData();
      formData.append("file", file);
      if (name) {
        formData.append("name", name);
      }
      if (projectId) {
        formData.append("project_id", projectId);
      }
      return AxiosInstance.post(`/workspaces/${workspaceId}/files/`, formData);
    },
    {
      invalidateKeys: fileInvalidationKeys,
      refetchType: "active",
      onSuccess: (response) => {
        toast.success(`Uploaded "${response?.data?.name || "document"}".`);
        setSelectedFile(null);
        setCustomFileName("");
        setUploadProjectId("");
        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
        setIsUploadModalOpen(false);
      },
      onError: (err) => {
        toast.error(extractApiError(err, "Unable to upload document."));
      },
    }
  );

  const deleteFileMutation = useMutation({
    mutationKey: ["file-delete"],
    mutationFn: (target) => {
      const fileId = target?.id ?? target;
      return AxiosInstance.delete(`/workspaces/${workspaceId}/files/${fileId}/`);
    },
    ...createOptimisticFileDeleteHandlers({
      queryClient,
      resolveTarget: (target) => ({
        workspaceId,
        projectId: target?.projectId ?? null,
        fileId: target?.id ?? target,
        sourceType: "project_file",
      }),
      invalidate: invalidateWorkspaceFileQueries,
      onClose: () => setFileToDelete(null),
      onSuccessToast: () => toast.success("Document removed from workspace."),
      onAlreadyRemovedToast: () => toast.info("Document was already removed."),
      onErrorToast: (err) =>
        toast.error(extractApiError(err, "Unable to delete document.")),
    }),
  });

  useEffect(() => {
    const anyModalOpen = Boolean(isUploadModalOpen || fileToDelete);
    document.body.style.overflow = anyModalOpen ? "hidden" : "";

    const handleEsc = (e) => {
      if (e.key === "Escape") {
        if (!uploadFileMutation.isPending) setIsUploadModalOpen(false);
        if (!deleteFileMutation.isPending) setFileToDelete(null);
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleEsc);
    };
  }, [
    isUploadModalOpen,
    fileToDelete,
    uploadFileMutation.isPending,
    deleteFileMutation.isPending,
  ]);

  if (isLoading && !filesResponse) {
    return (
      <WorkspaceSkeleton
        variant="files"
        message="Loading workspace files..."
      />
    );
  }

  if (isError || !filesResponse?.data) {
    return (
      <div className="min-h-[calc(100dvh-7.5rem)] flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-body-md text-text-muted max-w-md">
          {extractApiError(
            error,
            "We could not load workspace files. Please try again."
          )}
        </p>
        <div className="flex items-center gap-3">
          <SecondaryBtn
            type="button"
            onClick={() => navigate(`/work-space/${workspaceId}`)}
            text="Back to Overview"
            className="px-4 py-2.5 rounded-xl"
          />
          <PrimaryBtn
            type="button"
            onClick={() => refetch()}
            text="Try Again"
            className="px-5 py-2.5 rounded-xl"
          />
        </div>
      </div>
    );
  }

  const rawProjects = Array.isArray(projectsResponse?.data)
    ? projectsResponse.data
    : [];
  const accessibleProjects = rawProjects
    .filter((p) => isManager || p.can_access !== false)
    .map((p) => ({
      id: String(p.id),
      name: p.name || "Untitled Project",
      code:
        p.code ||
        `PRJ-${String(p.id).split("-")[0].slice(0, 4).toUpperCase()}`,
    }));
  const accessibleProjectIds = new Set(accessibleProjects.map((p) => p.id));

  const rawFiles = Array.isArray(filesResponse.data) ? filesResponse.data : [];
  const files = rawFiles.map((f) => ({
    id: f.id,
    name: f.name || "Untitled File",
    fileType: f.file_type || "other",
    contentType: f.content_type || "",
    scope: f.scope || (f.project_id ? "project" : "workspace"),
    projectId: f.project_id ? String(f.project_id) : null,
    projectName: f.project_name || null,
    projectCode: f.project_code || null,
    sizeBytes: Number(f.size_bytes) || 0,
    uploadedById: f.uploaded_by ? String(f.uploaded_by) : null,
    uploaderName: f.uploaded_by_name || "Member",
    uploaderEmail: f.uploaded_by_email || "",
    uploaderAvatarUrl: f.uploaded_by_avatar_url || "",
    uploadedAt: f.uploaded_at,
    downloadPath: `/workspaces/${workspaceId}/files/${f.id}/download/`,
  }));

  const handleOpenFile = async (file) => {
    if (!file?.downloadPath || openingFileId) return;
    setOpeningFileId(file.id);
    try {
      const preview = await fetchProjectFilePreview(
        file.downloadPath,
        file.name,
        file.contentType
      );
      setPreviewFile({
        ...preview,
        name: file.name,
        sizeBytes: file.sizeBytes,
        downloadPath: file.downloadPath,
        senderName: file.uploaderName,
      });
    } catch (err) {
      toast.error(
        err?.response?.data?.detail ||
          "Could not preview file. Check your access and try again."
      );
    } finally {
      setOpeningFileId(null);
    }
  };

  const handleDownloadFile = async (file) => {
    if (!file?.downloadPath || downloadingFileId) return;
    setDownloadingFileId(file.id);
    try {
      await downloadProjectAttachmentFile(file.downloadPath, file.name);
    } catch (err) {
      toast.error(
        err?.response?.data?.detail ||
          "Could not download file. Check your access and try again."
      );
    } finally {
      setDownloadingFileId(null);
    }
  };

  const projectFilterOptions = Array.from(
    files.reduce((map, file) => {
      if (file.projectId && !map.has(file.projectId)) {
        map.set(file.projectId, {
          id: file.projectId,
          name: file.projectName || "Project",
          code: file.projectCode || "PRJ",
        });
      }
      return map;
    }, new Map()).values()
  );

  const q = searchQuery.trim().toLowerCase();
  const filteredFiles = files.filter((file) => {
    if (typeFilter !== "all" && file.fileType !== typeFilter) return false;
    if (scopeFilter === "workspace" && file.scope !== "workspace") return false;
    if (scopeFilter === "project" && file.scope !== "project") return false;
    if (
      scopeFilter !== "all" &&
      scopeFilter !== "workspace" &&
      scopeFilter !== "project" &&
      file.projectId !== scopeFilter
    ) {
      return false;
    }
    if (!q) return true;
    return (
      file.name.toLowerCase().includes(q) ||
      file.fileType.toLowerCase().includes(q) ||
      file.uploaderName.toLowerCase().includes(q) ||
      file.uploaderEmail.toLowerCase().includes(q) ||
      (file.projectName || "").toLowerCase().includes(q) ||
      (file.projectCode || "").toLowerCase().includes(q)
    );
  });

  const totalStorageBytes = files.reduce((sum, f) => sum + f.sizeBytes, 0);

  const handleFilePicked = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      toast.error("File size cannot exceed 25 MB.");
      e.target.value = "";
      return;
    }
    setSelectedFile(file);
    if (!customFileName.trim()) {
      setCustomFileName(file.name);
    }
  };

  const handleUploadSubmit = (e) => {
    e.preventDefault();
    if (!selectedFile || uploadFileMutation.isPending) {
      if (!selectedFile) toast.error("Please select a file to upload.");
      return;
    }
    uploadFileMutation.mutate({
      file: selectedFile,
      name: customFileName.trim(),
      projectId: uploadProjectId || null,
    });
  };

  return (
    <>
      <Helmet>
        <title>WorkPilot | Files • {workspaceName}</title>
      </Helmet>

      <div className="min-h-[calc(100dvh-7.5rem)] w-full flex-1 flex flex-col min-w-0 surface-level-0 text-text-main selection:bg-brand-orange selection:text-white">
        <main className="max-w-[1440px] w-full min-w-0 mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 flex flex-col gap-5 sm:gap-6">
          {/* Header Banner */}
          <section className="bg-panel dark:bg-surface-container rounded-2xl p-4 sm:p-6 border border-outline-variant/40 shadow-level-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-brand-orange/15 border border-brand-orange/30 text-brand-orange flex items-center justify-center shrink-0">
                <FaFolderOpen className="text-lg sm:text-xl" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-headline-sm sm:text-headline-md font-extrabold text-text-main">
                    Workspace Repository Files
                  </h1>
                  <span className="px-2.5 py-0.5 rounded-full bg-card dark:bg-surface-container-highest border border-outline-variant/40 text-xs font-mono text-text-muted">
                    {files.length} {files.length === 1 ? "file" : "files"} •{" "}
                    {formatFileSize(totalStorageBytes)}
                  </span>
                </div>
                <p className="text-body-sm text-text-muted mt-0.5">
                  Upload, download, and share documents across {workspaceName}.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
              <PrimaryBtn
                type="button"
                onClick={() => setIsUploadModalOpen(true)}
                text="Upload Document"
                icon={<FaCloudUploadAlt className="text-base" />}
                position="left"
                className="w-full sm:w-auto min-h-[42px] px-5 py-2.5 sm:py-3 rounded-xl text-label-md sm:text-label-lg shadow-orange-glow justify-center shrink-0"
              />
            </div>
          </section>

          {/* Search & File-Type Filter Bar */}
          <section className="bg-panel dark:bg-surface-container rounded-2xl p-4 border border-outline-variant/40 shadow-level-2 flex flex-col gap-3.5">
            <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
              <div className="relative w-full md:flex-1 min-w-0 flex items-center">
                <FaSearch className="absolute left-3.5 text-text-muted text-xs pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => handleSearchQuery(e.target.value)}
                  placeholder="Search workspace files by name, project, type, or uploader..."
                  className="input-kinetic pl-9 bg-surface-container-lowest h-10"
                />
              </div>

              <select
                aria-label="Filter by file scope or project"
                value={scopeFilter}
                onChange={(e) => setScopeFilter(e.target.value)}
                className="input-kinetic h-10 bg-surface-container-lowest text-body-sm md:w-64 pr-8"
              >
                <option value="all">All Scopes (Workspace + Projects)</option>
                <option value="workspace">Workspace-wide only</option>
                <option value="project">Project Files only</option>
                {projectFilterOptions.map((proj) => (
                  <option key={proj.id} value={proj.id}>
                    {proj.code} · {proj.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 md:pb-0">
              {FILE_TYPE_FILTERS.map((tab) => {
                const count =
                  tab.id === "all"
                    ? files.length
                    : files.filter((f) => f.fileType === tab.id).length;

                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTypeFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-label-md whitespace-nowrap inline-flex items-center gap-1.5 transition-all cursor-pointer ${typeFilter === tab.id
                      ? "bg-panel dark:bg-surface-container-high text-brand-orange font-semibold shadow-xs"
                      : "text-text-muted hover:text-text-main"
                      }`}
                  >
                    <span>{tab.label}</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-card dark:bg-surface-container-highest text-text-muted">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Files Table & Mobile Cards */}
          <section className="bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/40 shadow-level-2 overflow-hidden">
            {/* Mobile / Tablet Card List */}
            <div className="lg:hidden divide-y divide-outline-variant/25">
              {filteredFiles.length > 0 ? (
                filteredFiles.map((file) => {
                  const canDelete =
                    isManager ||
                    (userData?.id &&
                      file.uploadedById === String(userData.id));
                  const canOpenProject = Boolean(
                    file.projectId && accessibleProjectIds.has(file.projectId)
                  );
                  const isImage =
                    file.fileType === "image" ||
                    file.contentType.toLowerCase().startsWith("image/");
                  const isOpening = openingFileId === file.id;
                  const isDownloading = downloadingFileId === file.id;

                  return (
                    <div
                      key={file.id}
                      onClick={() => handleOpenFile(file)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (
                          e.target === e.currentTarget &&
                          (e.key === "Enter" || e.key === " ")
                        ) {
                          e.preventDefault();
                          void handleOpenFile(file);
                        }
                      }}
                      aria-label={`Preview ${file.name}`}
                      className="p-4 flex flex-col gap-3 hover:bg-card/50 dark:hover:bg-surface-container-high/40 transition-colors cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          {isImage && file.downloadPath ? (
                            <AuthorizedAttachmentImage
                              downloadPath={file.downloadPath}
                              alt={file.name}
                              compact
                              className="w-10 h-10 rounded-lg object-cover border border-outline-variant/40 shrink-0"
                              fallbackClassName="w-10 h-10 rounded-lg border border-outline-variant/30 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-surface-container-lowest border border-outline-variant/30 flex items-center justify-center shrink-0">
                              {isOpening ? (
                                <FaSpinner className="animate-spin text-brand-orange text-sm" />
                              ) : (
                                getFileIcon(file.fileType)
                              )}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-text-main truncate">
                              {file.name}
                            </p>
                            <p className="text-xs font-mono text-text-muted mt-0.5">
                              {FILE_TYPE_LABELS[file.fileType] || "FILE"} ·{" "}
                              {formatFileSize(file.sizeBytes)} ·{" "}
                              {formatRelativeTime(file.uploadedAt)}
                            </p>
                          </div>
                        </div>

                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center gap-1.5 shrink-0"
                        >
                          <button
                            type="button"
                            onClick={() => handleDownloadFile(file)}
                            disabled={isDownloading}
                            aria-label={`Download ${file.name}`}
                            className="p-2.5 min-w-[38px] min-h-[38px] rounded-lg bg-card hover:bg-brand-orange hover:text-white text-text-main transition-colors inline-flex items-center justify-center cursor-pointer disabled:opacity-60"
                          >
                            {isDownloading ? (
                              <FaSpinner className="animate-spin text-xs" />
                            ) : (
                              <FaDownload className="text-xs" />
                            )}
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setFileToDelete(file)}
                              aria-label={`Delete ${file.name}`}
                              className="p-2.5 min-w-[38px] min-h-[38px] rounded-lg text-text-muted hover:text-error hover:bg-error/10 transition-colors inline-flex items-center justify-center cursor-pointer"
                            >
                              <FaTrashAlt className="text-xs" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant/25">
                        {file.projectId ? (
                          canOpenProject ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                navigate(
                                  `/work-space/${workspaceId}/projects/${file.projectId}?tab=files`
                                );
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-cyan/15 text-brand-cyan border border-brand-cyan/30 hover:bg-brand-cyan hover:text-white text-xs font-mono font-semibold transition-colors cursor-pointer max-w-[210px]"
                            >
                              <FaFolderOpen className="text-[10px] shrink-0" />
                              <span className="truncate">
                                {file.projectCode} · {file.projectName}
                              </span>
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-cyan/15 text-brand-cyan border border-brand-cyan/30 text-xs font-mono font-semibold max-w-[210px]">
                              <FaFolderOpen className="text-[10px] shrink-0" />
                              <span className="truncate">
                                {file.projectCode} · {file.projectName}
                              </span>
                            </span>
                          )
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-card dark:bg-surface-container-highest text-text-muted border border-outline-variant/40 text-xs font-mono">
                            <FaGlobe className="text-[10px]" />
                            <span>Workspace-wide</span>
                          </span>
                        )}

                        <div className="flex items-center gap-2 min-w-0">
                          <UserAvatar
                            src={file.uploaderAvatarUrl}
                            name={file.uploaderName}
                            sizeClass="w-6 h-6"
                          />
                          <span className="text-xs text-text-muted truncate max-w-[140px]">
                            {file.uploaderName}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="py-12 px-4 text-center text-text-muted">
                  {files.length === 0
                    ? "No documents uploaded to this workspace yet."
                    : "No repository documents found matching your filter."}
                </div>
              )}
            </div>

            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant/40 bg-surface-container-low text-label-caps text-text-muted">
                    <th className="py-3.5 px-5">Document Name</th>
                    <th className="py-3.5 px-5">Project / Scope</th>
                    <th className="py-3.5 px-5">Type</th>
                    <th className="py-3.5 px-5">File Size</th>
                    <th className="py-3.5 px-5">Uploaded</th>
                    <th className="py-3.5 px-5">Uploader</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/25 text-body-md">
                  {filteredFiles.length > 0 ? (
                    filteredFiles.map((file) => {
                      const canDelete =
                        isManager ||
                        (userData?.id &&
                          file.uploadedById === String(userData.id));
                      const canOpenProject = Boolean(
                        file.projectId && accessibleProjectIds.has(file.projectId)
                      );

                      const isImage =
                        file.fileType === "image" ||
                        file.contentType.toLowerCase().startsWith("image/");
                      const isOpening = openingFileId === file.id;
                      const isDownloading = downloadingFileId === file.id;

                      return (
                        <tr
                          key={file.id}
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
                          aria-label={`Preview ${file.name}`}
                          title={`Click to preview ${file.name}`}
                          className="table-row-kinetic cursor-pointer hover:bg-card/60 dark:hover:bg-surface-container-high/45 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
                        >
                          <td className="py-4 px-5">
                            <div className="flex items-center gap-3 min-w-0">
                              {isImage && file.downloadPath ? (
                                <AuthorizedAttachmentImage
                                  downloadPath={file.downloadPath}
                                  alt={file.name}
                                  compact
                                  className="w-10 h-10 rounded-lg object-cover border border-outline-variant/40 shrink-0"
                                  fallbackClassName="w-10 h-10 rounded-lg border border-outline-variant/30 shrink-0"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-lg bg-surface-container-lowest border border-outline-variant/30 flex items-center justify-center shrink-0">
                                  {isOpening ? (
                                    <FaSpinner className="animate-spin text-brand-orange text-sm" />
                                  ) : (
                                    getFileIcon(file.fileType)
                                  )}
                                </div>
                              )}
                              <span
                                title={file.name}
                                className="font-semibold text-text-main truncate max-w-xs xl:max-w-md"
                              >
                                {file.name}
                              </span>
                            </div>
                          </td>

                          <td className="py-4 px-5">
                            {file.projectId ? (
                              canOpenProject ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    navigate(
                                      `/work-space/${workspaceId}/projects/${file.projectId}?tab=files`
                                    );
                                  }}
                                  title={`Open ${file.projectName || "project"} files`}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-cyan/15 text-brand-cyan border border-brand-cyan/30 hover:bg-brand-cyan hover:text-white text-xs font-mono font-semibold transition-colors cursor-pointer max-w-[220px]"
                                >
                                  <FaFolderOpen className="text-[10px] shrink-0" />
                                  <span className="truncate">
                                    {file.projectCode} · {file.projectName}
                                  </span>
                                </button>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-cyan/15 text-brand-cyan border border-brand-cyan/30 text-xs font-mono font-semibold max-w-[220px]">
                                  <FaFolderOpen className="text-[10px] shrink-0" />
                                  <span className="truncate">
                                    {file.projectCode} · {file.projectName}
                                  </span>
                                </span>
                              )
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-card dark:bg-surface-container-highest text-text-muted border border-outline-variant/40 text-xs font-mono">
                                <FaGlobe className="text-[10px]" />
                                <span>Workspace-wide</span>
                              </span>
                            )}
                          </td>

                          <td className="py-4 px-5">
                            <span className="px-2.5 py-0.5 rounded bg-card dark:bg-surface-container-highest text-xs font-mono text-text-muted">
                              {FILE_TYPE_LABELS[file.fileType] || "FILE"}
                            </span>
                          </td>

                          <td className="py-4 px-5 font-mono text-xs text-text-muted">
                            {formatFileSize(file.sizeBytes)}
                          </td>

                          <td
                            title={formatDateTime(file.uploadedAt) || ""}
                            className="py-4 px-5 font-mono text-xs text-text-muted"
                          >
                            {formatRelativeTime(file.uploadedAt)}
                          </td>

                          <td className="py-4 px-5">
                            <div className="flex items-center gap-2 min-w-0">
                              <UserAvatar
                                src={file.uploaderAvatarUrl}
                                name={file.uploaderName}
                                sizeClass="w-7 h-7"
                              />
                              <span className="text-body-sm text-text-main truncate">
                                {file.uploaderName}
                              </span>
                            </div>
                          </td>

                          <td
                            onClick={(e) => e.stopPropagation()}
                            className="py-4 px-5 text-right"
                          >
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleDownloadFile(file)}
                                disabled={isDownloading}
                                title={`Download ${file.name}`}
                                aria-label={`Download ${file.name}`}
                                className="p-2 rounded-lg bg-card hover:bg-brand-orange hover:text-white text-text-main transition-colors inline-flex items-center justify-center cursor-pointer disabled:opacity-60"
                              >
                                {isDownloading ? (
                                  <FaSpinner className="animate-spin text-xs" />
                                ) : (
                                  <FaDownload className="text-xs" />
                                )}
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => setFileToDelete(file)}
                                  title="Delete file"
                                  aria-label={`Delete ${file.name}`}
                                  className="p-2 rounded-lg text-text-muted hover:text-error hover:bg-error/10 transition-colors cursor-pointer"
                                >
                                  <FaTrashAlt className="text-xs" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-12 text-center text-text-muted"
                      >
                        {files.length === 0
                          ? "No documents uploaded to this workspace yet."
                          : "No repository documents found matching your filter."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </main>

        {/* UPLOAD MODAL */}
        {isUploadModalOpen && (
          <div
            onClick={(e) => {
              if (
                e.target === e.currentTarget &&
                !uploadFileMutation.isPending
              ) {
                setIsUploadModalOpen(false);
              }
            }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2.5 sm:p-6 bg-background/80 backdrop-blur-md"
          >
            <div className="relative w-full max-w-lg max-h-[90dvh] flex flex-col bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl overflow-hidden">
              <div className="shrink-0 px-5 sm:px-6 pt-5 pb-4 flex items-center justify-between gap-3 border-b border-outline-variant/30">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-brand-orange/15 border border-brand-orange/30 text-brand-orange flex items-center justify-center shrink-0">
                    <FaCloudUploadAlt className="text-lg" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-headline-sm font-bold text-text-main">
                      Upload Repository File
                    </h3>
                    <p className="text-body-sm text-text-muted truncate">
                      Share specifications, assets, or documentation (max 25
                      MB).
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={uploadFileMutation.isPending}
                  onClick={() => setIsUploadModalOpen(false)}
                  className="text-text-muted hover:text-text-main p-2 rounded-lg cursor-pointer shrink-0"
                >
                  <FaTimes />
                </button>
              </div>

              <form
                onSubmit={handleUploadSubmit}
                className="flex flex-col flex-1 min-h-0"
              >
                <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 sm:p-6 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-label-md text-text-main">
                    Select File <span className="text-brand-orange">*</span>
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    required
                    disabled={uploadFileMutation.isPending}
                    onChange={handleFilePicked}
                    className="w-full p-3 rounded-xl bg-surface-container-lowest border border-dashed border-outline-variant/60 text-body-sm text-text-muted file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-brand-orange/15 file:text-brand-orange hover:file:bg-brand-orange hover:file:text-white cursor-pointer"
                  />
                  {selectedFile && (
                    <span className="text-xs font-mono text-brand-cyan">
                      Selected: {selectedFile.name} (
                      {formatFileSize(selectedFile.size)})
                    </span>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-label-md text-text-main">
                    Document Name (Optional override)
                  </label>
                  <input
                    type="text"
                    maxLength={255}
                    disabled={uploadFileMutation.isPending}
                    value={customFileName}
                    onChange={(e) => setCustomFileName(e.target.value)}
                    placeholder="Defaults to selected filename..."
                    className="input-kinetic bg-surface-container-lowest"
                  />
                </div>

                {accessibleProjects.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-label-md text-text-main">
                      Scope / Project (Optional)
                    </label>
                    <select
                      disabled={uploadFileMutation.isPending}
                      value={uploadProjectId}
                      onChange={(e) => setUploadProjectId(e.target.value)}
                      className="input-kinetic bg-surface-container-lowest"
                    >
                      <option value="">Entire Workspace (Workspace-wide)</option>
                      {accessibleProjects.map((proj) => (
                        <option key={proj.id} value={proj.id}>
                          {proj.code} · {proj.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                </div>

                <div className="shrink-0 px-5 sm:px-6 py-4 border-t border-outline-variant/30 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2.5 bg-panel/95 dark:bg-surface-container">
                  <GhostBtn
                    type="button"
                    disabled={uploadFileMutation.isPending}
                    onClick={() => setIsUploadModalOpen(false)}
                    text="Cancel"
                    className="px-4 py-2.5 sm:py-2 rounded-lg justify-center"
                  />
                  <PrimaryBtn
                    type="submit"
                    disabled={!selectedFile || uploadFileMutation.isPending}
                    text={
                      uploadFileMutation.isPending
                        ? "Uploading..."
                        : "Upload File"
                    }
                    icon={
                      uploadFileMutation.isPending ? (
                        <FaSpinner className="text-xs animate-spin" />
                      ) : (
                        <FaCloudUploadAlt className="text-xs" />
                      )
                    }
                    position="left"
                    className="px-5 py-2.5 rounded-lg shadow-orange-glow justify-center disabled:opacity-60"
                  />
                </div>
              </form>
            </div>
          </div>
        )}

        {/* CONFIRM DELETE FILE MODAL */}
        {fileToDelete && (
          <div
            onClick={(e) => {
              if (
                e.target === e.currentTarget &&
                !deleteFileMutation.isPending
              ) {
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
                    Delete Document
                  </h3>
                  <p className="text-body-sm text-text-muted mt-1 break-words">
                    Remove{" "}
                    <strong className="text-text-main">
                      {fileToDelete.name}
                    </strong>{" "}
                    ({formatFileSize(fileToDelete.sizeBytes)}) from{" "}
                    {workspaceName}?
                  </p>
                </div>
              </div>

              <div className="shrink-0 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2 px-5 sm:px-6 py-4 border-t border-outline-variant/30 bg-panel/95 dark:bg-surface-container">
                <GhostBtn
                  type="button"
                  disabled={deleteFileMutation.isPending}
                  onClick={() => setFileToDelete(null)}
                  text="Cancel"
                  className="px-4 py-2.5 sm:py-2 rounded-lg justify-center"
                />
                <button
                  type="button"
                  disabled={deleteFileMutation.isPending}
                  onClick={() => deleteFileMutation.mutate(fileToDelete)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-lg bg-error hover:brightness-110 text-white text-label-md font-semibold transition-all cursor-pointer disabled:opacity-60"
                >
                  {deleteFileMutation.isPending && (
                    <FaSpinner className="text-xs animate-spin" />
                  )}
                  <span>
                    {deleteFileMutation.isPending
                      ? "Deleting..."
                      : "Delete File"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        <FilePreviewModal
          preview={previewFile}
          onClose={() => setPreviewFile(null)}
        />
      </div>
    </>
  );
};

export default WorkspaceFiles;