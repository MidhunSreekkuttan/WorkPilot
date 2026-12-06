import { DJANGO_API_URL, INTERNAL_AUTH_TOKEN } from "../config.js";

async function djangoRequest(token, path, options = {}) {
  const url = `${DJANGO_API_URL}${path}`;
  const response = await fetch(url, {
    method: options.method || "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  let data = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const detail =
      data?.detail ||
      data?.error ||
      data?.message ||
      `Django request failed with status ${response.status}`;
    const err = new Error(detail);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export function getConversation(token, conversationId) {
  return djangoRequest(
    token,
    `/api/chats/conversations/${encodeURIComponent(conversationId)}/`
  );
}

export function postMessage(token, conversationId, content, notifyOffline) {
  return djangoRequest(
    token,
    `/api/chats/conversations/${encodeURIComponent(conversationId)}/messages/`,
    {
      method: "POST",
      headers: {
        "X-WorkPilot-Internal-Auth": INTERNAL_AUTH_TOKEN,
      },
      body: {
        content,
        notify_offline: Boolean(notifyOffline),
      },
    }
  );
}

export function markConversationRead(token, conversationId, messageIds) {
  const body = Array.isArray(messageIds) ? { message_ids: messageIds } : {};
  return djangoRequest(
    token,
    `/api/chats/conversations/${encodeURIComponent(conversationId)}/read/`,
    {
      method: "POST",
      body,
    }
  );
}

export function getProjectDiscussion(token, workspaceId, projectId) {
  return djangoRequest(
    token,
    `/api/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(projectId)}/discussion/`,
    { method: "GET" }
  );
}

export function postProjectDiscussionMessage(token, workspaceId, projectId, content) {
  return djangoRequest(
    token,
    `/api/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(projectId)}/discussion/messages/`,
    {
      method: "POST",
      headers: {
        "X-WorkPilot-Internal-Auth": INTERNAL_AUTH_TOKEN,
      },
      body: { content },
    }
  );
}

export function markProjectDiscussionRead(token, workspaceId, projectId, messageId = null) {
  const body = messageId ? { message_id: messageId } : {};
  return djangoRequest(
    token,
    `/api/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(projectId)}/discussion/read/`,
    {
      method: "POST",
      body,
    }
  );
}

