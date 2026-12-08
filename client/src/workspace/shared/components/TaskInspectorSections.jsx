import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import {
  FaCheck,
  FaDownload,
  FaPaperclip,
  FaPen,
  FaRegCommentDots,
  FaSpinner,
  FaTimes,
  FaTrashAlt,
  FaUpload,
} from "react-icons/fa";
import AxiosInstance, { downloadAuthorizedFile, resolveBackendUrl } from "../../../configs/AxiosInstance";
import {
  formatFileSize,
  formatRelativeTime,
  getActorRoleLabel,
  getInitials,
  getTaskInvalidationKeys,
} from "../../../configs/taskHelpers";
import { extractApiError } from "../../../configs/workspaceHelpers";
import { createOptimisticFileDeleteHandlers } from "../../../configs/realtimeCache";
import { useFetchApi, useMutateApi } from "../../../coustom-hooks/UseCallApi";
import { InspectorListSkeleton } from "./WorkspaceLoaders";

export const UserAvatar = ({
  src,
  name,
  sizeClass = "w-7 h-7",
  ringClass = "ring-1 ring-outline-variant/40",
  title,
}) => {
  const [failedSrc, setFailedSrc] = useState("");
  const resolvedSrc = resolveBackendUrl(src);

  if (resolvedSrc && failedSrc !== resolvedSrc) {
    return (
      <img
        src={resolvedSrc}
        alt={name || "Team member"}
        title={title || name}
        onError={() => setFailedSrc(resolvedSrc)}
        className={`${sizeClass} rounded-full object-cover ${ringClass} shrink-0`}
      />
    );
  }

  return (
    <div
      title={title || name}
      className={`${sizeClass} rounded-full bg-brand-orange/15 text-brand-orange border border-brand-orange/30 text-[10px] font-mono font-bold flex items-center justify-center ${ringClass} shrink-0`}
    >
      {getInitials(name)}
    </div>
  );
};

export const ActorIdentity = ({ actor, emptyLabel = "Unassigned" }) => {
  if (!actor) {
    return (
      <div className="flex items-center gap-2 min-w-0">
        <div className="w-7 h-7 rounded-full bg-card dark:bg-surface-container-highest border border-dashed border-outline-variant/50 text-text-placeholder text-[10px] font-mono flex items-center justify-center shrink-0">
          —
        </div>
        <span className="text-xs text-text-placeholder italic truncate">
          {emptyLabel}
        </span>
      </div>
    );
  }

  const roleText = getActorRoleLabel(actor);

  return (
    <div className="flex items-center gap-2 min-w-0">
      <UserAvatar
        src={actor.avatar_url}
        name={actor.full_name}
        sizeClass="w-7 h-7"
        ringClass="ring-1 ring-outline-variant/40"
      />
      <div className="min-w-0">
        <p className="text-xs font-semibold text-text-main truncate">
          {actor.full_name}
        </p>
        {roleText && (
          <p className="text-[11px] text-text-muted truncate">{roleText}</p>
        )}
      </div>
    </div>
  );
};

export const TaskDiscussionAndFiles = ({
  workspaceId,
  projectId,
  taskId,
  isManager = false,
  currentUserId = null,
}) => {
  const fileInputRef = useRef(null);
  const queryClient = useQueryClient();

  const [commentText, setCommentText] = useState("");
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editingContent, setEditingContent] = useState("");
  const [pendingCommentId, setPendingCommentId] = useState(null);
  const [pendingAttachmentId, setPendingAttachmentId] = useState(null);

  const commentsQueryKey = ["task-comments", workspaceId, projectId, taskId];
  const attachmentsQueryKey = [
    "task-attachments",
    workspaceId,
    projectId,
    taskId,
  ];

  const { data: commentsResponse, isLoading: isCommentsLoading } = useFetchApi(
    commentsQueryKey,
    `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/comments/`,
    {
      enabled: Boolean(workspaceId && projectId && taskId),
    }
  );

  const { data: attachmentsResponse, isLoading: isAttachmentsLoading } =
    useFetchApi(
      attachmentsQueryKey,
      `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/attachments/`,
      {
        enabled: Boolean(workspaceId && projectId && taskId),
      }
    );

  const commentInvalidateKeys = () => [
    commentsQueryKey,
    ...getTaskInvalidationKeys(workspaceId, projectId, {
      taskId,
      includeNotifications: true,
    }),
  ];

  const attachmentInvalidateKeys = () => {
    const keys = [
      attachmentsQueryKey,
      ...getTaskInvalidationKeys(workspaceId, projectId, {
        taskId,
        includeNotifications: true,
      }),
    ];
    if (workspaceId && projectId) {
      keys.push(["project-files", String(workspaceId), String(projectId)]);
    }
    return keys;
  };

  const addCommentMutation = useMutateApi(
    (content) =>
      AxiosInstance.post(
        `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/comments/`,
        { content }
      ),
    {
      invalidateKeys: commentInvalidateKeys,
      onSuccess: () => {
        setCommentText("");
        toast.success("Comment posted.");
      },
      onError: (err) => {
        toast.error(extractApiError(err, "Unable to post comment."));
      },
    }
  );

  const updateCommentMutation = useMutateApi(
    ({ commentId, content }) =>
      AxiosInstance.patch(
        `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/comments/${commentId}/`,
        { content }
      ),
    {
      invalidateKeys: commentInvalidateKeys,
      onSuccess: () => {
        setEditingCommentId(null);
        setEditingContent("");
        toast.success("Comment updated.");
      },
      onError: (err) => {
        toast.error(extractApiError(err, "Unable to update comment."));
      },
      onSettled: () => setPendingCommentId(null),
    }
  );

  const deleteCommentMutation = useMutateApi(
    (commentId) =>
      AxiosInstance.delete(
        `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/comments/${commentId}/`
      ),
    {
      invalidateKeys: commentInvalidateKeys,
      onSuccess: () => {
        toast.success("Comment deleted.");
      },
      onError: (err) => {
        toast.error(extractApiError(err, "Unable to delete comment."));
      },
      onSettled: () => setPendingCommentId(null),
    }
  );

  const uploadAttachmentMutation = useMutateApi(
    (file) => {
      const formData = new FormData();
      formData.append("file", file);
      return AxiosInstance.post(
        `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/attachments/`,
        formData,
        { headers: { "Content-Type": undefined } }
      );
    },
    {
      invalidateKeys: attachmentInvalidateKeys,
      onSuccess: () => {
        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
        toast.success("Attachment uploaded.");
      },
      onError: (err) => {
        toast.error(extractApiError(err, "Unable to upload attachment."));
      },
    }
  );

  const deleteAttachmentMutation = useMutation({
    mutationKey: ["file-delete"],
    mutationFn: (attachmentId) =>
      AxiosInstance.delete(
        `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/attachments/${attachmentId}/`
      ),
    ...createOptimisticFileDeleteHandlers({
      queryClient,
      resolveTarget: (attachmentId) => ({
        workspaceId,
        projectId,
        fileId: attachmentId,
        sourceType: "task_attachment",
        taskId,
      }),
      invalidate: async () => {
        const keys = attachmentInvalidateKeys();
        await Promise.all(
          keys.map((queryKey) =>
            queryClient.invalidateQueries({ queryKey, refetchType: "active" })
          )
        );
      },
      onSuccessToast: () => toast.success("Attachment removed."),
      onAlreadyRemovedToast: () => toast.info("Attachment was already removed."),
      onErrorToast: (err) =>
        toast.error(extractApiError(err, "Unable to remove attachment.")),
    }),
    onSettled: () => setPendingAttachmentId(null),
  });

  const comments = Array.isArray(commentsResponse?.data)
    ? commentsResponse.data
    : [];
  const attachments = Array.isArray(attachmentsResponse?.data)
    ? attachmentsResponse.data
    : [];

  const handleAddComment = (e) => {
    e.preventDefault();
    const cleaned = commentText.trim();
    if (!cleaned || addCommentMutation.isPending) return;
    addCommentMutation.mutate(cleaned);
  };

  const handleSaveCommentEdit = (commentId) => {
    const cleaned = editingContent.trim();
    if (!cleaned || updateCommentMutation.isPending) return;
    setPendingCommentId(commentId);
    updateCommentMutation.mutate({ commentId, content: cleaned });
  };

  const handleFileSelected = (e) => {
    const file = e.target.files?.[0];
    if (!file || uploadAttachmentMutation.isPending) return;
    if (file.size > 25 * 1024 * 1024) {
      toast.error("File size cannot exceed 25 MB.");
      e.target.value = "";
      return;
    }
    uploadAttachmentMutation.mutate(file);
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Attachments Section */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FaPaperclip className="text-xs text-brand-cyan" />
            <h4 className="text-label-md font-bold text-text-main">
              Attachments ({attachments.length})
            </h4>
          </div>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={handleFileSelected}
            />
            <button
              type="button"
              disabled={uploadAttachmentMutation.isPending}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-card hover:bg-card-hover border border-outline-variant/40 text-xs font-mono text-text-main transition-colors cursor-pointer disabled:opacity-60"
            >
              {uploadAttachmentMutation.isPending ? (
                <FaSpinner className="animate-spin text-[10px]" />
              ) : (
                <FaUpload className="text-[10px] text-brand-cyan" />
              )}
              <span>
                {uploadAttachmentMutation.isPending
                  ? "Uploading..."
                  : "Upload File"}
              </span>
            </button>
          </div>
        </div>

        {isAttachmentsLoading ? (
          <InspectorListSkeleton count={2} label="Loading attachments..." />
        ) : attachments.length === 0 ? (
          <p className="text-xs text-text-muted bg-surface-container-lowest p-3 rounded-xl border border-outline-variant/30">
            No files attached yet (max 25 MB per file).
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {attachments.map((att) => {
              const canDelete =
                isManager ||
                (currentUserId &&
                  String(att.uploaded_by) === String(currentUserId));
              const isBusy = pendingAttachmentId === att.id;

              return (
                <div
                  key={att.id}
                  className="p-3 rounded-xl bg-surface-container-lowest border border-outline-variant/30 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-text-main truncate">
                      {att.original_filename}
                    </p>
                    <p className="text-[11px] text-text-muted font-mono">
                      {formatFileSize(att.size_bytes)} • Uploaded by{" "}
                      {att.uploaded_by_name}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await downloadAuthorizedFile(
                            `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/attachments/${att.id}/download/`,
                            att.original_filename
                          );
                        } catch {
                          toast.error("Failed to download attachment.");
                        }
                      }}
                      title="Download attachment"
                      className="p-2 min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-brand-cyan hover:bg-brand-cyan/10 transition-colors cursor-pointer"
                    >
                      <FaDownload />
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        disabled={isBusy}
                        title="Delete attachment"
                        onClick={() => {
                          setPendingAttachmentId(att.id);
                          deleteAttachmentMutation.mutate(att.id);
                        }}
                        className="p-2 min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-text-muted hover:text-error hover:bg-error/10 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {isBusy ? (
                          <FaSpinner className="animate-spin" />
                        ) : (
                          <FaTrashAlt />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Comments Section */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <FaRegCommentDots className="text-xs text-brand-orange" />
          <h4 className="text-label-md font-bold text-text-main">
            Comments ({comments.length})
          </h4>
        </div>

        <form onSubmit={handleAddComment} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <input
            type="text"
            value={commentText}
            disabled={addCommentMutation.isPending}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder="Write a status update or comment..."
            className="input-kinetic bg-surface-container-lowest h-10 sm:h-9 text-body-sm flex-1 min-w-0"
          />
          <button
            type="submit"
            disabled={!commentText.trim() || addCommentMutation.isPending}
            className="w-full sm:w-auto px-4 h-10 sm:h-9 rounded-lg btn-primary text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
          >
            {addCommentMutation.isPending ? "Posting..." : "Post"}
          </button>
        </form>

        {isCommentsLoading ? (
          <InspectorListSkeleton count={2} label="Loading comments..." />
        ) : comments.length === 0 ? (
          <p className="text-xs text-text-muted bg-surface-container-lowest p-3 rounded-xl border border-outline-variant/30">
            No comments yet.
          </p>
        ) : (
          <div className="flex flex-col gap-2 max-h-56 overflow-y-auto custom-scrollbar pr-1">
            {comments.map((comment) => {
              const canModify =
                isManager ||
                (currentUserId &&
                  String(comment.author) === String(currentUserId));
              const isEditing = editingCommentId === comment.id;
              const isBusy = pendingCommentId === comment.id;

              return (
                <div
                  key={comment.id}
                  className="p-3 rounded-xl bg-surface-container-lowest border border-outline-variant/30 flex flex-col gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <strong className="text-text-main truncate">
                        {comment.author_name}
                      </strong>
                      <span className="text-[11px] font-mono text-text-muted shrink-0">
                        {formatRelativeTime(comment.created_at)}
                      </span>
                    </div>

                    {canModify && !isEditing && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          title="Edit comment"
                          onClick={() => {
                            setEditingCommentId(comment.id);
                            setEditingContent(comment.content);
                          }}
                          className="p-1 rounded text-text-muted hover:text-brand-orange transition-colors cursor-pointer"
                        >
                          <FaPen className="text-[10px]" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          title="Delete comment"
                          onClick={() => {
                            setPendingCommentId(comment.id);
                            deleteCommentMutation.mutate(comment.id);
                          }}
                          className="p-1 rounded text-text-muted hover:text-error transition-colors cursor-pointer"
                        >
                          {isBusy ? (
                            <FaSpinner className="animate-spin text-[10px]" />
                          ) : (
                            <FaTrashAlt className="text-[10px]" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  {isEditing ? (
                    <div className="flex items-center gap-2 mt-1">
                      <input
                        type="text"
                        value={editingContent}
                        onChange={(e) => setEditingContent(e.target.value)}
                        className="input-kinetic bg-panel h-8 text-xs flex-1 min-w-0"
                      />
                      <button
                        type="button"
                        disabled={isBusy || !editingContent.trim()}
                        onClick={() => handleSaveCommentEdit(comment.id)}
                        className="p-2 min-w-[32px] min-h-[32px] flex items-center justify-center rounded bg-brand-emerald/15 text-brand-emerald hover:bg-brand-emerald hover:text-white transition-colors cursor-pointer shrink-0"
                      >
                        <FaCheck className="text-[10px]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCommentId(null);
                          setEditingContent("");
                        }}
                        className="p-2 min-w-[32px] min-h-[32px] flex items-center justify-center rounded bg-card text-text-muted hover:text-text-main transition-colors cursor-pointer shrink-0"
                      >
                        <FaTimes className="text-[10px]" />
                      </button>
                    </div>
                  ) : (
                    <p className="text-body-sm text-text-muted whitespace-pre-wrap">
                      {comment.content}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

