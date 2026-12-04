import { PRESENCE_GRACE_MS } from "../config.js";

export function createPresenceManager(io, graceMs = PRESENCE_GRACE_MS) {
  const onlineUsers = new Map();
  const disconnectTimers = new Map();

  const getOnlineUserIds = () => Array.from(onlineUsers.keys());
  const isUserOnline = (userId) => Boolean(userId && onlineUsers.has(String(userId)));
  const getOnlineCount = () => onlineUsers.size;

  const handleConnection = (socket) => {
    const userId = String(socket.userId);
    socket.join(`user:${userId}`);

    const pendingTimer = disconnectTimers.get(userId);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      disconnectTimers.delete(userId);
    }

    const wasOnline = onlineUsers.has(userId);
    if (!wasOnline) {
      onlineUsers.set(userId, new Set());
    }
    onlineUsers.get(userId).add(socket.id);

    // Send full initial online snapshot only to the connecting socket.
    socket.emit("presence:list", { onlineUserIds: getOnlineUserIds() });

    if (!wasOnline) {
      socket.broadcast.emit("presence:update", { userId, status: "online" });
    }
  };

  const registerHandlers = (socket) => {
    socket.on("presence:sync", (ack) => {
      const onlineUserIds = getOnlineUserIds();
      socket.emit("presence:list", { onlineUserIds });
      if (typeof ack === "function") {
        ack({ ok: true, onlineUserIds });
      }
    });
  };

  const handleDisconnect = (socket) => {
    const userId = String(socket.userId || "");
    if (!userId) return;

    const sockets = onlineUsers.get(userId);
    if (!sockets) return;

    sockets.delete(socket.id);
    if (sockets.size > 0) {
      return;
    }

    const existingTimer = disconnectTimers.get(userId);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    // Wait briefly before marking offline so page reloads do not flicker.
    const timer = setTimeout(() => {
      disconnectTimers.delete(userId);
      const currentSockets = onlineUsers.get(userId);
      if (!currentSockets || currentSockets.size === 0) {
        onlineUsers.delete(userId);
        io.emit("presence:update", { userId, status: "offline" });
      }
    }, graceMs);

    disconnectTimers.set(userId, timer);
  };

  return {
    getOnlineUserIds,
    isUserOnline,
    getOnlineCount,
    handleConnection,
    registerHandlers,
    handleDisconnect,
  };
}