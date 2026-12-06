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

export const classifyPreviewKind = (filename = "", contentType = "") => {
  const lowerName = (filename || "").toLowerCase();
  const lowerMime = (contentType || "").toLowerCase();
  if (
    lowerMime.startsWith("image/") ||
    /\.(png|jpe?g|gif|webp|svg|bmp|ico)$/i.test(lowerName)
  ) {
    return "image";
  }
  if (lowerMime.includes("pdf") || lowerName.endsWith(".pdf")) {
    return "pdf";
  }
  if (
    lowerMime.startsWith("video/") ||
    /\.(mp4|webm|mov|m4v)$/i.test(lowerName)
  ) {
    return "video";
  }
  if (
    lowerMime.startsWith("audio/") ||
    /\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(lowerName)
  ) {
    return "audio";
  }
  if (
    lowerMime.includes("officedocument") ||
    lowerMime.includes("msword") ||
    lowerMime.includes("ms-excel") ||
    lowerMime.includes("ms-powerpoint") ||
    /\.(docx?|xlsx?|pptx?|odt|ods|odp|zip|rar|7z|tar|gz)$/i.test(lowerName)
  ) {
    return "unsupported";
  }
  if (
    lowerMime.startsWith("text/") ||
    lowerMime === "application/json" ||
    lowerMime.endsWith("+json") ||
    lowerMime === "application/xml" ||
    lowerMime.endsWith("+xml") ||
    lowerMime.includes("javascript") ||
    lowerMime.includes("yaml") ||
    /\.(txt|md|csv|json|js|jsx|ts|tsx|py|html|css|scss|yml|yaml|sql|xml|log|ini|conf|sh|env)$/i.test(
      lowerName
    )
  ) {
    return "text";
  }
  return "unsupported";
};

const MAX_TEXT_PREVIEW_CHARS = 250000;

const classifyFileCategory = (filename = "", contentType = "") => {
  const lowerName = (filename || "").toLowerCase();
  const lowerMime = (contentType || "").toLowerCase();
  if (lowerMime.includes("word") || /\.(docx?|rtf|odt)$/i.test(lowerName)) {
    return "word";
  }
  return "other";
};

export const fetchProjectFilePreview = async (
  downloadPath,
  fallbackFilename = "attachment",
  contentType = ""
) => {
  const initialKind = classifyPreviewKind(fallbackFilename, contentType);

  if (initialKind === "image") {
    const entry = await loadAuthorizedPreview(downloadPath);
    if (entry?.status !== "loaded" || !entry.url) {
      const err = new Error("Unable to load image preview.");
      if (entry?.httpStatus) {
        err.response = { status: entry.httpStatus };
      }
      throw err;
    }
    return {
      kind: "image",
      src: entry.url,
      revokeOnClose: false,
    };
  }

  if (initialKind === "unsupported") {
    return {
      kind: "unsupported",
      fileType: classifyFileCategory(fallbackFilename, contentType),
      revokeOnClose: false,
    };
  }

  const response = await AxiosInstance.get(downloadPath, {
    responseType: "blob",
  });
  const resolvedMime = (
    contentType ||
    response.data?.type ||
    "application/octet-stream"
  ).toLowerCase();
  const kind = classifyPreviewKind(fallbackFilename, resolvedMime);

  if (kind === "text") {
    const rawText = await response.data.text();
    const isTruncated = rawText.length > MAX_TEXT_PREVIEW_CHARS;
    return {
      kind: "text",
      textContent: isTruncated
        ? rawText.slice(0, MAX_TEXT_PREVIEW_CHARS)
        : rawText,
      isTruncated,
      revokeOnClose: false,
    };
  }

  const typedBlob = new Blob([response.data], {
    type:
      kind === "pdf"
        ? "application/pdf"
        : resolvedMime || "application/octet-stream",
  });
  const blobUrl = window.URL.createObjectURL(typedBlob);
  return {
    kind,
    src: blobUrl,
    revokeOnClose: true,
  };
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
    .catch((err) => {
      blobPreviewCache.delete(downloadPath);
      return {
        status: "error",
        url: "",
        httpStatus: err?.response?.status,
      };
    });

  blobPreviewCache.set(downloadPath, { status: "loading", promise });
  return promise;
};
