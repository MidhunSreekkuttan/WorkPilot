import AxiosInstance from "./AxiosInstance";

export const fetchProjectDiscussion = async (workspaceId, projectId) => {
  const { data } = await AxiosInstance.get(
    `/workspaces/${workspaceId}/projects/${projectId}/discussion/`
  );
  return data;
};

export const fetchProjectDiscussionMessages = async (
  workspaceId,
  projectId,
  { limit = 30, before = null } = {}
) => {
  const params = { limit };
  if (before) {
    params.before = before;
  }
  const { data } = await AxiosInstance.get(
    `/workspaces/${workspaceId}/projects/${projectId}/discussion/messages/`,
    { params }
  );
  return data;
};

export const sendProjectDiscussionMessageHttp = async (
  workspaceId,
  projectId,
  contentOrPayload
) => {
  const isObj =
    contentOrPayload &&
    typeof contentOrPayload === "object" &&
    !(contentOrPayload instanceof String);
  const content = isObj ? contentOrPayload.content || "" : contentOrPayload || "";
  const file = isObj ? contentOrPayload.file || null : null;
  const name = isObj ? contentOrPayload.name || "" : "";

  if (file) {
    const formData = new FormData();
    formData.append("file", file);
    if (content.trim()) {
      formData.append("content", content.trim());
    }
    if (name && name.trim()) {
      formData.append("name", name.trim());
    }
    const { data } = await AxiosInstance.post(
      `/workspaces/${workspaceId}/projects/${projectId}/discussion/messages/`,
      formData
    );
    return data;
  }

  const { data } = await AxiosInstance.post(
    `/workspaces/${workspaceId}/projects/${projectId}/discussion/messages/`,
    { content }
  );
  return data;
};

export const markProjectDiscussionReadHttp = async (
  workspaceId,
  projectId,
  messageId = null
) => {
  const payload = messageId ? { message_id: messageId } : {};
  const { data } = await AxiosInstance.post(
    `/workspaces/${workspaceId}/projects/${projectId}/discussion/read/`,
    payload
  );
  return data;
};

export const fetchProjectFiles = async (workspaceId, projectId, searchQuery = "") => {
  const params = {};
  if (searchQuery && searchQuery.trim()) {
    params.q = searchQuery.trim();
  }
  const { data } = await AxiosInstance.get(
    `/workspaces/${workspaceId}/projects/${projectId}/files/`,
    { params }
  );
  return data;
};

export const deleteProjectFile = async (workspaceId, projectId, fileId) => {
  await AxiosInstance.delete(
    `/workspaces/${workspaceId}/projects/${projectId}/files/${fileId}/`
  );
};

export const downloadProjectAttachmentFile = async (downloadPath, fallbackFilename) => {
  const response = await AxiosInstance.get(downloadPath, {
    responseType: "blob",
  });
  const blobUrl = window.URL.createObjectURL(response.data);
  const anchor = document.createElement("a");
  anchor.href = blobUrl;
  anchor.download = fallbackFilename || "attachment";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1000);
};

export const openProjectAttachmentFile = async (
  downloadPath,
  fallbackFilename = "attachment",
  contentType = ""
) => {
  const response = await AxiosInstance.get(downloadPath, {
    responseType: "blob",
  });
  const resolvedMime = (
    contentType ||
    response.data?.type ||
    "application/octet-stream"
  ).toLowerCase();
  const isInlinePreviewable =
    resolvedMime.includes("pdf") ||
    resolvedMime.startsWith("text/") ||
    resolvedMime.includes("json") ||
    resolvedMime.startsWith("image/") ||
    /\.(pdf|txt|md|csv|json|xml|html|png|jpe?g|gif|webp|svg)$/i.test(
      fallbackFilename || ""
    );

  const typedBlob = new Blob([response.data], {
    type: resolvedMime || "application/octet-stream",
  });
  const blobUrl = window.URL.createObjectURL(typedBlob);

  if (isInlinePreviewable) {
    const win = window.open(blobUrl, "_blank", "noopener,noreferrer");
    if (win) {
      window.setTimeout(() => window.URL.revokeObjectURL(blobUrl), 60000);
      return;
    }
  }

  const anchor = document.createElement("a");
  anchor.href = blobUrl;
  anchor.download = fallbackFilename || "attachment";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1000);
};

const blobPreviewCache = new Map();

export const getCachedAuthorizedPreview = (downloadPath) =>
  blobPreviewCache.get(downloadPath);

export const evictAuthorizedPreview = (downloadPath) => {
  if (!downloadPath) return;
  blobPreviewCache.delete(downloadPath);
};

export const loadAuthorizedPreview = (downloadPath) => {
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
