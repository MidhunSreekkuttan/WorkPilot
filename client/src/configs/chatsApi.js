import AxiosInstance from "./AxiosInstance";

export const fetchSocketToken = async () => {
  const { data } = await AxiosInstance.get("/auth/socket-token/");
  return data?.token || "";
};

export const fetchConversations = async () => {
  const { data } = await AxiosInstance.get("/chats/conversations/");
  return data;
};

export const openConversation = async (recipientId) => {
  const { data } = await AxiosInstance.post("/chats/conversations/", {
    recipient_id: recipientId,
  });
  return data;
};

export const fetchConversationMessages = async (
  conversationId,
  { limit = 50, before } = {}
) => {
  const params = { limit };
  if (before) {
    params.before = before;
  }
  const { data } = await AxiosInstance.get(
    `/chats/conversations/${conversationId}/messages/`,
    { params }
  );
  return data;
};

export const sendConversationMessageHttp = async (conversationId, content) => {
  const { data } = await AxiosInstance.post(
    `/chats/conversations/${conversationId}/messages/`,
    { content }
  );
  return data;
};

export const markConversationReadHttp = async (conversationId, messageIds) => {
  const payload = Array.isArray(messageIds) ? { message_ids: messageIds } : {};
  const { data } = await AxiosInstance.post(
    `/chats/conversations/${conversationId}/read/`,
    payload
  );
  return data;
};

export const fetchChatUnreadCount = async () => {
  const { data } = await AxiosInstance.get("/chats/unread-count/");
  return Number(data?.unread_count) || 0;
};

