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
