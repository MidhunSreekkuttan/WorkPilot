import AxiosInstance from "./AxiosInstance";

export const fetchFriends = async (search = "") => {
  const params = search.trim() ? { search: search.trim() } : undefined;
  const { data } = await AxiosInstance.get("/friends/", { params });
  return data;
};

export const fetchFriendRequests = async () => {
  const { data } = await AxiosInstance.get("/friends/requests/");
  return data;
};

export const discoverUsers = async (query = "") => {
  const params = query.trim() ? { q: query.trim() } : undefined;
  const { data } = await AxiosInstance.get("/friends/discover/", { params });
  return data;
};

export const sendFriendRequest = async (payload) => {
  const { data } = await AxiosInstance.post("/friends/requests/", payload);
  return data;
};

export const acceptFriendRequest = async (requestId) => {
  const { data } = await AxiosInstance.post(
    `/friends/requests/${requestId}/accept/`
  );
  return data;
};

export const declineFriendRequest = async (requestId) => {
  const { data } = await AxiosInstance.post(
    `/friends/requests/${requestId}/decline/`
  );
  return data;
};

export const cancelFriendRequest = async (requestId) => {
  await AxiosInstance.delete(`/friends/requests/${requestId}/`);
  return requestId;
};

export const removeFriend = async (userId) => {
  await AxiosInstance.delete(`/friends/${userId}/`);
  return userId;
};