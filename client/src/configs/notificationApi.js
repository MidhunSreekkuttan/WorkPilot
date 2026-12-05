import AxiosInstance from "./AxiosInstance";

export const fetchNotifications = async ({
  page = 1,
  pageSize = 15,
  isRead,
  category,
  workspaceId,
} = {}) => {
  const params = {
    page,
    page_size: pageSize,
  };

  if (typeof isRead === "boolean") {
    params.is_read = isRead ? "true" : "false";
  }

  if (category && category !== "all") {
    params.category = category;
  }

  if (workspaceId) {
    params.workspace_id = workspaceId;
  }

  const { data } = await AxiosInstance.get("/notifications/", { params });
  return data;
};

export const fetchUnreadCount = async ({ workspaceId } = {}) => {
  const params = workspaceId ? { workspace_id: workspaceId } : undefined;
  const { data } = await AxiosInstance.get("/notifications/unread-count/", {
    params,
  });
  return data;
};

export const markNotificationRead = async (notificationId) => {
  const { data } = await AxiosInstance.patch(
    `/notifications/${notificationId}/read/`
  );
  return data;
};

export const markAllNotificationsRead = async ({ workspaceId } = {}) => {
  const payload = workspaceId ? { workspace_id: workspaceId } : {};
  const params = workspaceId ? { workspace_id: workspaceId } : undefined;
  const { data } = await AxiosInstance.post(
    "/notifications/mark-all-read/",
    payload,
    { params }
  );
  return data;
};

export const deleteNotification = async (notificationId) => {
  await AxiosInstance.delete(`/notifications/${notificationId}/`);
  return notificationId;
};

export const fetchNotificationPreferences = async () => {
  const { data } = await AxiosInstance.get("/notifications/preferences/");
  return data;
};

export const updateNotificationPreferences = async (payload) => {
  const { data } = await AxiosInstance.patch(
    "/notifications/preferences/",
    payload
  );
  return data;
};

export const fetchMyWorkspaceInvitations = async () => {
  const { data } = await AxiosInstance.get("/workspace-invitations/mine/");
  return data;
};

export const acceptWorkspaceInvitationById = async (invitationId) => {
  const { data } = await AxiosInstance.post(
    `/workspace-invitations/${invitationId}/accept/`
  );
  return data;
};

export const declineWorkspaceInvitationById = async (invitationId) => {
  const { data } = await AxiosInstance.post(
    `/workspace-invitations/${invitationId}/decline/`
  );
  return data;
};

