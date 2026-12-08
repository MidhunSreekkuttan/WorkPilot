import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useNavigate } from "react-router-dom";
import { io } from "socket.io-client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import {
  fetchChatUnreadCount,
  fetchSocketToken,
  markConversationReadHttp,
  sendConversationMessageHttp,
} from "../configs/chatsApi";
import { fetchFriendRequests } from "../configs/friendsApi";
import {
  markProjectDiscussionReadHttp,
  sendProjectDiscussionMessageHttp,
} from "../configs/projectDiscussionApi";
import {
  applyFriendRemovedToCache,
  applyFriendRequestAcceptedToCache,
  applyFriendRequestClearedToCache,
  applyFriendRequestReceivedToCache,
  applyFriendRequestSentToCache,
  applyIncomingNotificationToCache,
  applyIncomingProjectMessageToCache,
  applyNotificationDeletedToCache,
  applyNotificationReadAllToCache,
  applyNotificationReadToCache,
  applyProjectMembershipChangedToCache,
  applyProjectReadStateToCache,
  applyWorkspaceFileDeletedToCache,
  applyWorkspaceInvitationAcceptedToCache,
  applyWorkspaceInvitationCreatedToCache,
  applyWorkspaceInvitationRemovedToCache,
  applyWorkspaceMemberRemovedToCache,
} from "../configs/realtimeCache";
import { useGlobalUserContext } from "./GlobalUserContext";

const SocketContext = createContext(null);
const EMPTY_ONLINE_SET = new Set();

const resolveSocketUrl = () => {
  const raw =
    import.meta.env.VITE_SOCKET_URL || import.meta.env.VITE_REALTIME_URL || "";
  const configured = raw.trim().replace(/^['"]|['"]$/g, "").replace(/\/+$/, "");
  if (!configured || !/^(https?|wss?):\/\//i.test(configured)) {
    return undefined;
  }
  return configured;
};

export const SocketContextProvider = ({ children }) => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { userData, isAuthenticated, isLoading } = useGlobalUserContext();
  const currentUserId = userData?.id ? String(userData.id) : null;

  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState(() => new Set());
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  const socketRef = useRef(null);
  const refreshingTokenRef = useRef(false);
  const authRetryCountRef = useRef(0);
  const hasConnectedOnceRef = useRef(false);
  const subscribersRef = useRef(new Map());
  const navigateRef = useRef(navigate);

  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  const subscribe = useCallback((event, handler) => {
    if (!event || typeof handler !== "function") {
      return () => { };
    }
    let set = subscribersRef.current.get(event);
    if (!set) {
      set = new Set();
      subscribersRef.current.set(event, set);
    }
    set.add(handler);
    return () => {
      const currentSet = subscribersRef.current.get(event);
      if (!currentSet) return;
      currentSet.delete(handler);
      if (currentSet.size === 0) {
        subscribersRef.current.delete(event);
      }
    };
  }, []);

  const notifySubscribers = useCallback((event, payload) => {
    const handlers = subscribersRef.current.get(event);
    if (!handlers || handlers.size === 0) return;
    for (const handler of handlers) {
      try {
        handler(payload);
      } catch {
        // Keep socket dispatch resilient across subscriber errors.
      }
    }
  }, []);

  const friendRequestsQuery = useQuery({
    queryKey: ["friend-requests"],
    queryFn: fetchFriendRequests,
    enabled: Boolean(!isLoading && isAuthenticated && currentUserId),
  });

  const refreshUnreadChatCount = useCallback(async () => {
    if (!isAuthenticated) {
      setUnreadChatCount(0);
      return 0;
    }
    try {
      const count = await fetchChatUnreadCount();
      setUnreadChatCount(count);
      queryClient.setQueryData(["chats", "unread-count"], count);
      return count;
    } catch {
      return 0;
    }
  }, [isAuthenticated, queryClient]);

  const refreshFriendRequests = useCallback(async () => {
    if (!isAuthenticated) {
      return { incoming: [], outgoing: [] };
    }
    try {
      await queryClient.invalidateQueries({
        queryKey: ["friend-requests"],
        refetchType: "all",
      });
      return queryClient.getQueryData(["friend-requests"]) || {
        incoming: [],
        outgoing: [],
      };
    } catch {
      return { incoming: [], outgoing: [] };
    }
  }, [isAuthenticated, queryClient]);

  const resyncRealtimeState = useCallback(
    (isReconnect) => {
      void refreshUnreadChatCount();
      const keysToInvalidate = [
        ["notifications-unread-count"],
        ["notifications-feed"],
        ["my-workspace-invitations"],
        ["friend-requests"],
        ["friends"],
        ["friends-discover"],
      ];
      if (isReconnect) {
        keysToInvalidate.push(
          ["chats"],
          ["workspace-projects"],
          ["project-details"],
          ["workspace-overview"]
        );
      }
      for (const queryKey of keysToInvalidate) {
        queryClient.invalidateQueries({
          queryKey,
          refetchType: "active",
        });
      }
    },
    [queryClient, refreshUnreadChatCount]
  );

  useEffect(() => {
    if (isLoading || !isAuthenticated || !currentUserId) {
      hasConnectedOnceRef.current = false;
      if (socketRef.current) {
        socketRef.current.removeAllListeners();
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      return undefined;
    }

    let cancelled = false;
    hasConnectedOnceRef.current = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        refreshUnreadChatCount();
      }
    });

    const connectSocket = async () => {
      let token = "";
      try {
        token = await fetchSocketToken();
      } catch {
        return;
      }

      if (cancelled || !token) return;

      const client = io(resolveSocketUrl(), {
        path: "/socket.io",
        withCredentials: true,
        auth: { token },
        transports: ["websocket", "polling"],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
      });

      socketRef.current = client;
      setSocket(client);

      const handleConnect = () => {
        if (cancelled) return;
        const isReconnect = hasConnectedOnceRef.current;
        hasConnectedOnceRef.current = true;
        authRetryCountRef.current = 0;
        setIsConnected(true);
        client.emit("presence:sync");
        resyncRealtimeState(isReconnect);
      };

      client.on("connect", handleConnect);

      client.on("disconnect", () => {
        if (cancelled) return;
        setIsConnected(false);
      });

      client.on("connect_error", async (err) => {
        if (cancelled) return;
        setIsConnected(false);
        const msg = String(err?.message || "");
        if (
          msg.toLowerCase().includes("unauthorized") &&
          !refreshingTokenRef.current &&
          authRetryCountRef.current < 2
        ) {
          refreshingTokenRef.current = true;
          authRetryCountRef.current += 1;
          try {
            const freshToken = await fetchSocketToken();
            if (!cancelled && freshToken) {
              client.auth = { token: freshToken };
              client.connect();
            }
          } catch {
            // Session expired or user logged out; GlobalUserContext handles redirect.
          } finally {
            refreshingTokenRef.current = false;
          }
        }
      });

      client.on("presence:list", (payload) => {
        if (cancelled) return;
        const ids = Array.isArray(payload?.onlineUserIds)
          ? payload.onlineUserIds.map(String)
          : [];
        setOnlineUsers(new Set(ids));
      });

      client.on("presence:update", (payload) => {
        if (cancelled || !payload?.userId) return;
        const targetId = String(payload.userId);
        setOnlineUsers((prev) => {
          const next = new Set(prev);
          if (payload.status === "online") {
            next.add(targetId);
          } else {
            next.delete(targetId);
          }
          return next;
        });
      });

      client.on("chat:message", (msg) => {
        if (cancelled || !msg) return;
        const fromOther = String(msg.sender_id) !== currentUserId;
        if (fromOther) {
          setUnreadChatCount((prev) => prev + 1);
          queryClient.invalidateQueries({
            queryKey: ["notifications-unread-count"],
            refetchType: "active",
          });
          queryClient.invalidateQueries({
            queryKey: ["notifications-feed"],
            refetchType: "active",
          });
        }

        const convId = msg.conversation_id ? String(msg.conversation_id) : "";
        if (convId) {
          queryClient.setQueryData(["chats", "messages", convId], (old) => {
            if (!old || !Array.isArray(old.messages)) return old;
            if (old.messages.some((m) => String(m.id) === String(msg.id))) {
              return old;
            }
            return {
              ...old,
              messages: [...old.messages, msg],
            };
          });

          let foundInList = false;
          queryClient.setQueryData(["chats", "conversations"], (oldList) => {
            if (!Array.isArray(oldList)) return oldList;
            const updated = oldList.map((conv) => {
              if (String(conv.id) !== convId) return conv;
              foundInList = true;
              return {
                ...conv,
                last_message: {
                  id: msg.id,
                  content: msg.content,
                  sender_id: msg.sender_id,
                  created_at: msg.created_at,
                  is_read: msg.is_read,
                },
                last_message_at: msg.created_at,
                unread_count: fromOther
                  ? (conv.unread_count || 0) + 1
                  : conv.unread_count,
                updated_at: msg.created_at,
              };
            });
            updated.sort(
              (a, b) =>
                new Date(b.last_message_at || b.updated_at || 0).getTime() -
                new Date(a.last_message_at || a.updated_at || 0).getTime()
            );
            return updated;
          });
          if (!foundInList) {
            queryClient.invalidateQueries({
              queryKey: ["chats", "conversations"],
              refetchType: "active",
            });
          }
        }
      });

      client.on("chat:read_receipt", (receipt) => {
        if (cancelled || !receipt) return;
        const convId = receipt.conversationId ? String(receipt.conversationId) : "";
        const idSet = new Set(
          Array.isArray(receipt.messageIds) ? receipt.messageIds : []
        );
        if (convId) {
          queryClient.setQueryData(["chats", "messages", convId], (old) => {
            if (!old || !Array.isArray(old.messages)) return old;
            return {
              ...old,
              messages: old.messages.map((m) =>
                idSet.size === 0 || idSet.has(m.id)
                  ? { ...m, is_read: true }
                  : m
              ),
            };
          });
          if (String(receipt.readerId) === currentUserId) {
            queryClient.setQueryData(["chats", "conversations"], (oldList) => {
              if (!Array.isArray(oldList)) return oldList;
              return oldList.map((conv) =>
                String(conv.id) === convId ? { ...conv, unread_count: 0 } : conv
              );
            });
          }
        }
        if (String(receipt.readerId) === currentUserId) {
          refreshUnreadChatCount();
        }
      });

      // Real-time notifications
      const invalidateProjectQueries = (wsId, projId = null, taskId = null) => {
        if (!wsId) return;
        const wId = String(wsId);
        const keys = [
          ["workspace-projects", wId],
          ["workspace-overview", wId],
          ["workspace-detail", wId],
          ["workspace-tasks", wId],
          ["my-tasks", wId],
          ["workspace-dashboard"],
          ["dashboard"],
        ];
        if (projId) {
          const pId = String(projId);
          keys.push(
            ["project-details", wId, pId],
            ["project-tasks", wId, pId],
            ["project-files", wId, pId]
          );
          if (taskId) {
            const tId = String(taskId);
            keys.push(
              ["task-comments", wId, pId, tId],
              ["task-attachments", wId, pId, tId]
            );
          }
        } else {
          keys.push(
            ["project-details", wId],
            ["project-tasks", wId],
            ["project-files", wId]
          );
        }
        keys.forEach((queryKey) => {
          queryClient.invalidateQueries({
            queryKey,
            refetchType: "all",
          });
        });
      };

      const invalidateWorkspaceFileQueries = (wsId, projId = null) => {
        if (!wsId) return;
        const wId = String(wsId);
        const keys = [
          ["workspace-files", wId],
          ["workspace-overview", wId],
          ["workspace-detail", wId],
          ["workspace-dashboard"],
          ["dashboard"],
        ];
        if (projId) {
          const pId = String(projId);
          keys.push(
            ["project-files", wId, pId],
            ["project-details", wId, pId],
            ["project-discussion", wId, pId],
            ["project-discussion-messages", wId, pId]
          );
        } else {
          keys.push(
            ["project-files", wId],
            ["project-details", wId],
            ["project-discussion", wId],
            ["project-discussion-messages", wId]
          );
        }
        keys.forEach((queryKey) => {
          queryClient.invalidateQueries({
            queryKey,
            refetchType: "active",
          });
        });
      };

      const TASK_NOTIFICATION_TYPES = new Set([
        "task_assigned",
        "task_status_updated",
        "task_review_requested",
        "task_revision_requested",
        "task_priority_changed",
        "task_deadline_changed",
        "task_comment_added",
        "task_mentioned",
        "task_attachment_uploaded",
      ]);

      client.on("workspace:file_changed", (payload) => {
        if (cancelled || !payload?.workspace_id) return;
        const wId = String(payload.workspace_id);
        const pId = payload.project_id ? String(payload.project_id) : null;

        if (payload.action === "deleted" && payload.file_id) {
          applyWorkspaceFileDeletedToCache(queryClient, {
            workspaceId: wId,
            projectId: pId,
            fileId: payload.file_id,
            sourceType: "project_file",
          });
        }

        if (queryClient.isMutating({ mutationKey: ["file-delete"] }) === 0) {
          invalidateWorkspaceFileQueries(wId, pId);
        }

        notifySubscribers("workspace:file_changed", payload);
      });

      client.on("project:task_changed", (payload) => {
        if (cancelled || !payload?.workspace_id) return;
        invalidateProjectQueries(
          payload.workspace_id,
          payload.project_id,
          payload.task_id
        );
        notifySubscribers("project:task_changed", payload);
      });

      client.on("notification:new", (payload) => {
        if (cancelled || !payload) return;
        const notif = payload?.notification || (payload?.id ? payload : null);
        applyIncomingNotificationToCache(queryClient, payload);
        queryClient.invalidateQueries({
          queryKey: ["dashboard"],
          refetchType: "active",
        });
        if (
          notif?.workspace_id &&
          notif.notification_type === "workspace_file_uploaded"
        ) {
          invalidateWorkspaceFileQueries(
            notif.workspace_id,
            notif.project_id || null
          );
        } else if (
          notif?.workspace_id &&
          (notif.notification_type === "project_member_added" ||
            notif.notification_type === "project_status_changed" ||
            TASK_NOTIFICATION_TYPES.has(notif.notification_type))
        ) {
          invalidateProjectQueries(
            notif.workspace_id,
            notif.project_id,
            notif.task_id
          );
        }
        notifySubscribers("notification:new", payload);

        if (
          notif?.id &&
          !notif.is_read &&
          notif.notification_type !== "friend_request_received" &&
          notif.notification_type !== "friend_request_accepted"
        ) {
          const title = notif.title || "New Notification";
          const text = notif.message ? `${title} — ${notif.message}` : title;
          toast.info(text, {
            toastId: `notification-${notif.id}`,
            autoClose: 4500,
            onClick: () => {
              if (notif.target_url && notif.target_url.startsWith("/")) {
                navigateRef.current(notif.target_url);
              }
            },
          });
        }
      });

      client.on("notification:read", (payload) => {
        if (cancelled || !payload) return;
        applyNotificationReadToCache(queryClient, payload);
        notifySubscribers("notification:read", payload);
      });

      client.on("notification:read_all", (payload) => {
        if (cancelled || !payload) return;
        applyNotificationReadAllToCache(queryClient, payload);
        notifySubscribers("notification:read_all", payload);
      });

      client.on("notification:deleted", (payload) => {
        if (cancelled || !payload) return;
        applyNotificationDeletedToCache(queryClient, payload);
        notifySubscribers("notification:deleted", payload);
      });

      // Real-time friend requests & connections
      client.on("friend_request:received", (payload) => {
        if (cancelled || !payload) return;
        applyFriendRequestReceivedToCache(queryClient, payload);
        notifySubscribers("friend_request:received", payload);

        if (payload?.id) {
          const senderName =
            payload?.sender?.full_name ||
            payload?.sender?.username ||
            "Someone";
          toast.info(`${senderName} sent you a friend request`, {
            toastId: `friend-req-received-${payload.id}`,
            autoClose: 4500,
            onClick: () => navigateRef.current("/friends?tab=requests"),
          });
        }
      });

      client.on("friend_request:sent", (payload) => {
        if (cancelled || !payload) return;
        applyFriendRequestSentToCache(queryClient, payload);
        notifySubscribers("friend_request:sent", payload);
      });

      client.on("friend_request:accepted", (payload) => {
        if (cancelled || !payload) return;
        applyFriendRequestAcceptedToCache(queryClient, payload);
        queryClient.invalidateQueries({
          queryKey: ["friends-discover"],
          refetchType: "all",
        });
        queryClient.invalidateQueries({
          queryKey: ["chats", "conversations"],
          refetchType: "active",
        });
        queryClient.invalidateQueries({
          queryKey: ["dashboard"],
          refetchType: "active",
        });
        notifySubscribers("friend_request:accepted", payload);

        const accepterId = payload?.accepted_by?.id
          ? String(payload.accepted_by.id)
          : "";
        if (accepterId && accepterId !== currentUserId) {
          const accepterName =
            payload?.accepted_by?.full_name ||
            payload?.friend?.full_name ||
            "Someone";
          toast.success(`${accepterName} accepted your friend request`, {
            toastId: `friend-req-accepted-${payload.request_id || payload.friend?.id || accepterId}`,
            autoClose: 4500,
            onClick: () => navigateRef.current("/friends"),
          });
        }
      });

      client.on("friend_request:declined", (payload) => {
        if (cancelled || !payload) return;
        applyFriendRequestClearedToCache(queryClient, payload);
        notifySubscribers("friend_request:declined", payload);
      });

      client.on("friend_request:cancelled", (payload) => {
        if (cancelled || !payload) return;
        applyFriendRequestClearedToCache(queryClient, payload);
        notifySubscribers("friend_request:cancelled", payload);
      });

      client.on("friend:removed", (payload) => {
        if (cancelled || !payload) return;
        applyFriendRemovedToCache(queryClient, payload);
        queryClient.invalidateQueries({
          queryKey: ["friends-discover"],
          refetchType: "all",
        });
        queryClient.invalidateQueries({
          queryKey: ["chats", "conversations"],
          refetchType: "active",
        });
        queryClient.invalidateQueries({
          queryKey: ["dashboard"],
          refetchType: "active",
        });
        notifySubscribers("friend:removed", payload);
      });

      const handleWorkspaceMemberJoinedEvent = (eventName, payload) => {
        if (cancelled || !payload) return;
        applyWorkspaceInvitationAcceptedToCache(
          queryClient,
          payload,
          currentUserId
        );

        const wsId = payload?.workspace_id
          ? String(payload.workspace_id)
          : null;
        const keysToInvalidate = [
          ["workspace"],
          ["workspace-dashboard"],
          ["dashboard"],
          ["friends"],
          ["friends-discover"],
          ["notifications-feed"],
          ["notifications-unread-count"],
          ["my-workspace-invitations"],
        ];
        if (wsId) {
          keysToInvalidate.push(
            ["workspace-invitations", wsId],
            ["workspace-members", wsId],
            ["workspace-overview", wsId]
          );
        } else {
          keysToInvalidate.push(
            ["workspace-invitations"],
            ["workspace-members"],
            ["workspace-overview"]
          );
        }

        keysToInvalidate.forEach((queryKey) => {
          queryClient.invalidateQueries({
            queryKey,
            refetchType: "all",
          });
        });

        notifySubscribers(eventName, payload);

        if (eventName === "workspace:invitation_accepted") {
          const acceptedUserId = payload?.invited_user_id
            ? String(payload.invited_user_id)
            : payload?.member?.user_id
              ? String(payload.member.user_id)
              : "";
          if (acceptedUserId && acceptedUserId !== String(currentUserId)) {
            const memberName =
              payload?.member?.full_name ||
              payload?.member?.email ||
              payload?.invited_email ||
              "A teammate";
            const wsName = payload?.workspace?.name || "your workspace";
            toast.success(`${memberName} joined "${wsName}".`, {
              toastId: `ws-invite-accepted-${payload.invitation_id || wsId || acceptedUserId}`,
              autoClose: 4500,
              onClick: wsId
                ? () => navigateRef.current(`/work-space/${wsId}/members`)
                : undefined,
            });
          }
        }
      };

      const handleWorkspaceInvitationRemovedEvent = (eventName, payload) => {
        if (cancelled || !payload) return;
        applyWorkspaceInvitationRemovedToCache(queryClient, payload);
        const wsId = payload?.workspace_id
          ? String(payload.workspace_id)
          : null;
        const keysToInvalidate = [
          wsId ? ["workspace-invitations", wsId] : ["workspace-invitations"],
          ["my-workspace-invitations"],
          ["friends"],
        ];
        keysToInvalidate.forEach((queryKey) => {
          queryClient.invalidateQueries({
            queryKey,
            refetchType: "active",
          });
        });
        notifySubscribers(eventName, payload);
      };

      client.on("workspace:invitation_created", (payload) => {
        if (cancelled || !payload) return;
        applyWorkspaceInvitationCreatedToCache(queryClient, payload);
        const wsId = payload?.workspace_id
          ? String(payload.workspace_id)
          : null;
        const keysToInvalidate = [
          wsId ? ["workspace-invitations", wsId] : ["workspace-invitations"],
          ["my-workspace-invitations"],
          ["friends"],
        ];
        keysToInvalidate.forEach((queryKey) => {
          queryClient.invalidateQueries({
            queryKey,
            refetchType: "active",
          });
        });
        notifySubscribers("workspace:invitation_created", payload);
      });

      client.on("workspace:invitation_accepted", (payload) => {
        handleWorkspaceMemberJoinedEvent(
          "workspace:invitation_accepted",
          payload
        );
      });

      client.on("workspace:member_joined", (payload) => {
        handleWorkspaceMemberJoinedEvent("workspace:member_joined", payload);
      });

      client.on("workspace:invitation_declined", (payload) => {
        handleWorkspaceInvitationRemovedEvent(
          "workspace:invitation_declined",
          payload
        );
      });

      client.on("workspace:invitation_cancelled", (payload) => {
        handleWorkspaceInvitationRemovedEvent(
          "workspace:invitation_cancelled",
          payload
        );
      });

      client.on("workspace:member_removed", (payload) => {
        if (cancelled || !payload) return;
        applyWorkspaceMemberRemovedToCache(queryClient, payload);
        const wsId = payload?.workspace_id
          ? String(payload.workspace_id)
          : null;
        const keysToInvalidate = [
          ["workspace"],
          ["workspace-dashboard"],
          ["dashboard"],
          ["friends"],
          wsId ? ["workspace-members", wsId] : ["workspace-members"],
          wsId ? ["workspace-overview", wsId] : ["workspace-overview"],
        ];
        keysToInvalidate.forEach((queryKey) => {
          queryClient.invalidateQueries({
            queryKey,
            refetchType: "active",
          });
        });
        queryClient.invalidateQueries({
          queryKey: ["friends-discover"],
          refetchType: "all",
        });
        notifySubscribers("workspace:member_removed", payload);
      });

      client.on("project:membership_changed", (payload) => {
        if (cancelled || !payload) return;
        applyProjectMembershipChangedToCache(
          queryClient,
          payload,
          currentUserId
        );
        invalidateProjectQueries(payload.workspace_id, payload.project_id);
        notifySubscribers("project:membership_changed", payload);

        if (
          payload.action === "removed" &&
          payload.user_id &&
          String(payload.user_id) === String(currentUserId)
        ) {
          toast.info(
            `You were removed from project "${payload.project_name || "project"}".`,
            {
              toastId: `project-member-removed-${payload.project_id}`,
              autoClose: 4500,
            }
          );
        }
      });
    };

    connectSocket();

    return () => {
      cancelled = true;
      hasConnectedOnceRef.current = false;
      if (socketRef.current) {
        socketRef.current.removeAllListeners();
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setSocket(null);
      setIsConnected(false);
    };
  }, [
    currentUserId,
    isAuthenticated,
    isLoading,
    notifySubscribers,
    queryClient,
    refreshUnreadChatCount,
    resyncRealtimeState,
  ]);

  const activeSocket = isAuthenticated ? socket : null;
  const activeIsConnected = isAuthenticated && isConnected;
  const activeOnlineUsers = isAuthenticated ? onlineUsers : EMPTY_ONLINE_SET;
  const activeUnreadChatCount = isAuthenticated ? unreadChatCount : 0;
  const activePendingFriendRequestsCount =
    isAuthenticated && Array.isArray(friendRequestsQuery.data?.incoming)
      ? friendRequestsQuery.data.incoming.length
      : 0;

  const isUserOnline = useCallback(
    (userId) => {
      if (!userId || !isAuthenticated) return false;
      const target = String(userId);
      if (target === currentUserId && activeIsConnected) {
        return true;
      }
      return activeOnlineUsers.has(target);
    },
    [isAuthenticated, currentUserId, activeIsConnected, activeOnlineUsers]
  );

  const joinConversation = useCallback((conversationId) => {
    const client = socketRef.current;
    if (!conversationId || !client?.connected) return Promise.resolve({ ok: false });
    return new Promise((resolve) => {
      client.emit("chat:join", { conversationId }, (ack) => {
        resolve(ack || { ok: false });
      });
    });
  }, []);

  const leaveConversation = useCallback((conversationId) => {
    const client = socketRef.current;
    if (!conversationId || !client?.connected) return;
    client.emit("chat:leave", { conversationId });
  }, []);

  const sendChatMessage = useCallback(async (conversationId, content) => {
    const client = socketRef.current;
    if (client?.connected) {
      return new Promise((resolve, reject) => {
        client.emit("chat:send", { conversationId, content }, (ack) => {
          if (ack?.ok && ack?.message) {
            resolve(ack.message);
          } else {
            reject(new Error(ack?.error || "Failed to send message."));
          }
        });
      });
    }
    return sendConversationMessageHttp(conversationId, content);
  }, []);

  const markConversationRead = useCallback(
    async (conversationId, messageIds) => {
      const client = socketRef.current;
      if (client?.connected) {
        return new Promise((resolve) => {
          client.emit("chat:read", { conversationId, messageIds }, (ack) => {
            refreshUnreadChatCount();
            resolve(ack || { ok: false });
          });
        });
      }
      const res = await markConversationReadHttp(conversationId, messageIds);
      refreshUnreadChatCount();
      return res;
    },
    [refreshUnreadChatCount]
  );

  const emitTyping = useCallback((conversationId) => {
    const client = socketRef.current;
    if (!conversationId || !client?.connected) return;
    client.emit("chat:typing", { conversationId });
  }, []);

  const emitStopTyping = useCallback((conversationId) => {
    const client = socketRef.current;
    if (!conversationId || !client?.connected) return;
    client.emit("chat:stop_typing", { conversationId });
  }, []);

  const hadProjectChatConnectedRef = useRef(false);

  useEffect(() => {
    if (!activeSocket) {
      hadProjectChatConnectedRef.current = false;
      return;
    }

    const handleProjectMessage = (payload) => {
      applyIncomingProjectMessageToCache(queryClient, payload, currentUserId);
    };

    const handleProjectRead = (payload) => {
      applyProjectReadStateToCache(queryClient, payload, currentUserId);
    };

    activeSocket.on("project-chat:message", handleProjectMessage);
    activeSocket.on("project-chat:read", handleProjectRead);

    return () => {
      activeSocket.off("project-chat:message", handleProjectMessage);
      activeSocket.off("project-chat:read", handleProjectRead);
    };
  }, [activeSocket, currentUserId, queryClient]);

  useEffect(() => {
    if (!activeIsConnected) return;
    if (hadProjectChatConnectedRef.current) {
      queryClient.invalidateQueries({ queryKey: ["project-discussion"] });
      queryClient.invalidateQueries({ queryKey: ["project-discussion-messages"] });
      queryClient.invalidateQueries({ queryKey: ["project-files"] });
    } else {
      hadProjectChatConnectedRef.current = true;
    }
  }, [activeIsConnected, queryClient]);

  const joinProjectDiscussion = useCallback(
    (workspaceId, projectId) => {
      if (!activeSocket || !activeIsConnected || !workspaceId || !projectId) {
        return Promise.resolve({ ok: false });
      }
      return new Promise((resolve) => {
        const timeout = window.setTimeout(() => resolve({ ok: false }), 5000);
        activeSocket.emit(
          "project-chat:join",
          { workspaceId, projectId },
          (res) => {
            window.clearTimeout(timeout);
            resolve(res || { ok: false });
          }
        );
      });
    },
    [activeIsConnected, activeSocket]
  );

  const leaveProjectDiscussion = useCallback(
    (projectId) => {
      if (!activeSocket || !projectId) return;
      activeSocket.emit("project-chat:leave", { projectId });
    },
    [activeSocket]
  );

  const sendProjectMessage = useCallback(
    async (workspaceId, projectId, contentOrPayload) => {
      if (!workspaceId || !projectId) {
        throw new Error("Workspace and project identifiers are required.");
      }

      const isObj =
        contentOrPayload &&
        typeof contentOrPayload === "object" &&
        !(contentOrPayload instanceof String);
      const content = isObj
        ? contentOrPayload.content || ""
        : contentOrPayload || "";
      const file = isObj ? contentOrPayload.file || null : null;
      const name = isObj ? contentOrPayload.name || "" : "";

      if (!file && activeSocket && activeSocket.connected) {
        const socketResponse = await new Promise((resolve) => {
          const timeout = window.setTimeout(
            () => resolve({ ok: false, timedOut: true }),
            8000
          );
          activeSocket.emit(
            "project-chat:send",
            { workspaceId, projectId, content },
            (res) => {
              window.clearTimeout(timeout);
              resolve(res || { ok: false });
            }
          );
        });

        if (socketResponse?.ok) {
          applyIncomingProjectMessageToCache(
            queryClient,
            socketResponse,
            currentUserId
          );
          return socketResponse;
        }

        if (!socketResponse?.timedOut) {
          const err = new Error(
            socketResponse?.error || "Failed to send message."
          );
          err.status = socketResponse?.status;
          throw err;
        }
      }

      const httpResponse = await sendProjectDiscussionMessageHttp(
        workspaceId,
        projectId,
        file ? { content, file, name } : content
      );
      applyIncomingProjectMessageToCache(
        queryClient,
        {
          workspaceId: httpResponse.workspace_id || workspaceId,
          projectId: httpResponse.project_id || projectId,
          conversationId: httpResponse.conversation_id,
          message: httpResponse.message,
          readState: httpResponse.read_state,
          readStates: httpResponse.read_states,
          participantIds: httpResponse.participant_ids,
        },
        currentUserId
      );

      if (file) {
        const wId = String(workspaceId);
        const pId = String(projectId);
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: ["project-files", wId, pId],
            refetchType: "all",
          }),
          queryClient.invalidateQueries({
            queryKey: ["workspace-files", wId],
            refetchType: "all",
          }),
          queryClient.invalidateQueries({
            queryKey: ["project-details", wId, pId],
            refetchType: "all",
          }),
          queryClient.invalidateQueries({
            queryKey: ["workspace-overview", wId],
            refetchType: "all",
          }),
          queryClient.invalidateQueries({
            queryKey: ["notifications-unread-count"],
            refetchType: "all",
          }),
          queryClient.invalidateQueries({
            queryKey: ["notifications-feed"],
            refetchType: "all",
          }),
        ]);
      }

      return httpResponse;
    },
    [activeSocket, currentUserId, queryClient]
  );

  const markProjectDiscussionRead = useCallback(
    async (workspaceId, projectId, messageId = null) => {
      if (!workspaceId || !projectId) return { ok: false };

      if (activeSocket && activeSocket.connected) {
        const socketResponse = await new Promise((resolve) => {
          const timeout = window.setTimeout(
            () => resolve({ ok: false, timedOut: true }),
            5000
          );
          activeSocket.emit(
            "project-chat:read",
            { workspaceId, projectId, messageId },
            (res) => {
              window.clearTimeout(timeout);
              resolve(res || { ok: false });
            }
          );
        });

        if (socketResponse?.ok) {
          applyProjectReadStateToCache(
            queryClient,
            socketResponse,
            currentUserId
          );
          return socketResponse;
        }
        if (!socketResponse?.timedOut) {
          return socketResponse;
        }
      }

      const httpResponse = await markProjectDiscussionReadHttp(
        workspaceId,
        projectId,
        messageId
      );
      applyProjectReadStateToCache(
        queryClient,
        {
          workspaceId: httpResponse.workspace_id || workspaceId,
          projectId: httpResponse.project_id || projectId,
          conversationId: httpResponse.conversation_id,
          readerId: httpResponse.reader_id || currentUserId,
          reader: httpResponse.reader,
          unreadCount: httpResponse.unread_count,
          readStates: httpResponse.read_states,
        },
        currentUserId
      );
      return httpResponse;
    },
    [activeSocket, currentUserId, queryClient]
  );

  const emitProjectTyping = useCallback(
    (workspaceId, projectId) => {
      if (!activeSocket || !activeSocket.connected || !projectId) return;
      activeSocket.emit("project-chat:typing", { workspaceId, projectId });
    },
    [activeSocket]
  );

  const emitProjectStopTyping = useCallback(
    (workspaceId, projectId) => {
      if (!activeSocket || !activeSocket.connected || !projectId) return;
      activeSocket.emit("project-chat:stop_typing", { workspaceId, projectId });
    },
    [activeSocket]
  );

  const value = {
    socket: activeSocket,
    isConnected: activeIsConnected,
    onlineUsers: activeOnlineUsers,
    onlineCount: activeOnlineUsers.size,
    isUserOnline,
    unreadChatCount: activeUnreadChatCount,
    pendingFriendRequestsCount: activePendingFriendRequestsCount,
    refreshUnreadChatCount,
    refreshFriendRequests,
    subscribe,
    joinConversation,
    leaveConversation,
    sendChatMessage,
    markConversationRead,
    emitTyping,
    emitStopTyping,
    joinProjectDiscussion,
    leaveProjectDiscussion,
    sendProjectMessage,
    markProjectDiscussionRead,
    emitProjectTyping,
    emitProjectStopTyping,
  };

  return (
    <SocketContext.Provider value={value}>{children}</SocketContext.Provider>
  );
};

export const useSocket = () => {
  const ctx = useContext(SocketContext);
  if (!ctx) {
    return {
      socket: null,
      isConnected: false,
      onlineUsers: new Set(),
      onlineCount: 0,
      isUserOnline: () => false,
      unreadChatCount: 0,
      pendingFriendRequestsCount: 0,
      refreshUnreadChatCount: async () => 0,
      refreshFriendRequests: async () => ({ incoming: [], outgoing: [] }),
      subscribe: () => () => { },
      joinConversation: async () => ({ ok: false }),
      leaveConversation: () => { },
      sendChatMessage: sendConversationMessageHttp,
      markConversationRead: markConversationReadHttp,
      emitTyping: () => { },
      emitStopTyping: () => { },
      joinProjectDiscussion: async () => ({ ok: false }),
      leaveProjectDiscussion: () => { },
      sendProjectMessage: sendProjectDiscussionMessageHttp,
      markProjectDiscussionRead: markProjectDiscussionReadHttp,
      emitProjectTyping: () => { },
      emitProjectStopTyping: () => { },
    };
  }
  return ctx;
};

export default SocketContextProvider;
