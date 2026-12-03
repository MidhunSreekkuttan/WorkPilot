import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { io } from "socket.io-client";
import {
  fetchChatUnreadCount,
  fetchSocketToken,
  markConversationReadHttp,
  sendConversationMessageHttp,
} from "../configs/chatsApi";
import { useGlobalUserContext } from "./GlobalUserContext";

const SocketContext = createContext(null);
const EMPTY_ONLINE_SET = new Set();

const resolveSocketUrl = () => {
  const configured = import.meta.env.VITE_SOCKET_URL?.trim();
  if (configured) return configured;
  return undefined;
};

export const SocketContextProvider = ({ children }) => {
  const { userData, isAuthenticated, isLoading } = useGlobalUserContext();
  const currentUserId = userData?.id ? String(userData.id) : null;

  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState(() => new Set());
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  const socketRef = useRef(null);
  const refreshingTokenRef = useRef(false);
  const authRetryCountRef = useRef(0);

  const refreshUnreadChatCount = useCallback(async () => {
    if (!isAuthenticated) {
      setUnreadChatCount(0);
      return 0;
    }
    try {
      const count = await fetchChatUnreadCount();
      setUnreadChatCount(count);
      return count;
    } catch {
      return 0;
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (isLoading || !isAuthenticated || !currentUserId) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      return undefined;
    }

    let cancelled = false;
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

      client.on("connect", () => {
        if (cancelled) return;
        authRetryCountRef.current = 0;
        setIsConnected(true);
        client.emit("presence:sync");
      });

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
        if (String(msg.sender_id) !== currentUserId) {
          setUnreadChatCount((prev) => prev + 1);
        }
      });

      client.on("chat:read_receipt", (receipt) => {
        if (cancelled || !receipt) return;
        if (String(receipt.readerId) === currentUserId) {
          refreshUnreadChatCount();
        }
      });
    };

    connectSocket();

    return () => {
      cancelled = true;
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setSocket(null);
      setIsConnected(false);
    };
  }, [currentUserId, isAuthenticated, isLoading, refreshUnreadChatCount]);

  const activeSocket = isAuthenticated ? socket : null;
  const activeIsConnected = isAuthenticated && isConnected;
  const activeOnlineUsers = isAuthenticated ? onlineUsers : EMPTY_ONLINE_SET;
  const activeUnreadChatCount = isAuthenticated ? unreadChatCount : 0;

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

  const value = {
    socket: activeSocket,
    isConnected: activeIsConnected,
    onlineUsers: activeOnlineUsers,
    onlineCount: activeOnlineUsers.size,
    isUserOnline,
    unreadChatCount: activeUnreadChatCount,
    refreshUnreadChatCount,
    joinConversation,
    leaveConversation,
    sendChatMessage,
    markConversationRead,
    emitTyping,
    emitStopTyping,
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
      refreshUnreadChatCount: async () => 0,
      joinConversation: async () => ({ ok: false }),
      leaveConversation: () => {},
      sendChatMessage: sendConversationMessageHttp,
      markConversationRead: markConversationReadHttp,
      emitTyping: () => {},
      emitStopTyping: () => {},
    };
  }
  return ctx;
};

export default SocketContextProvider;