import * as defaultDjangoClient from "../services/djangoClient.js";
import { getUserRoom } from "./notifications.js";

export function getProjectChatRoom(projectId) {
  return `project-chat:${String(projectId).trim()}`;
}

function normalizeId(value) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function normalizeParticipantIds(rawIds) {
  if (!Array.isArray(rawIds)) return [];
  const seen = new Set();
  const normalized = [];
  for (const rawId of rawIds) {
    const cleanId = normalizeId(rawId);
    if (cleanId && !seen.has(cleanId)) {
      seen.add(cleanId);
      normalized.push(cleanId);
    }
  }
  return normalized;
}

function emitToRooms(io, rooms, event, payload) {
  if (!io || rooms.length === 0) return;
  let target = io;
  for (const room of rooms) {
    target = target.to(room);
  }
  target.emit(event, payload);
}

function buildTargetRooms(projectId, participantIds) {
  const rooms = new Set();
  const cleanProjectId = normalizeId(projectId);
  if (cleanProjectId) {
    rooms.add(getProjectChatRoom(cleanProjectId));
  }
  for (const participantId of normalizeParticipantIds(participantIds)) {
    rooms.add(getUserRoom(participantId));
  }
  return Array.from(rooms);
}

export function evictUserFromProjectChatRoom(io, projectId, userId) {
  const cleanProjectId = normalizeId(projectId);
  const cleanUserId = normalizeId(userId);
  if (!io || !cleanProjectId || !cleanUserId) return;

  const projectRoom = getProjectChatRoom(cleanProjectId);
  const userRoom = getUserRoom(cleanUserId);

  if (typeof io.in === "function") {
    const target = io.in(userRoom);
    if (typeof target?.socketsLeave === "function") {
      target.socketsLeave(projectRoom);
    }
  }

  const socketsMap = io.sockets?.sockets;
  if (socketsMap && typeof socketsMap.values === "function") {
    for (const sock of socketsMap.values()) {
      if (normalizeId(sock?.userId) === cleanUserId) {
        sock.leave?.(projectRoom);
        sock.joinedRooms?.delete?.(projectRoom);
      }
    }
  }
}

export function evictUserFromAllProjectChatRooms(io, userId) {
  const cleanUserId = normalizeId(userId);
  if (!io || !cleanUserId) return;

  const socketsMap = io.sockets?.sockets;
  if (socketsMap && typeof socketsMap.values === "function") {
    for (const sock of socketsMap.values()) {
      if (normalizeId(sock?.userId) !== cleanUserId) continue;
      const rooms = Array.from(sock.rooms || sock.joinedRooms || []);
      for (const room of rooms) {
        if (typeof room === "string" && room.startsWith("project-chat:")) {
          sock.leave?.(room);
          sock.joinedRooms?.delete?.(room);
        }
      }
    }
  }
}

export function registerProjectChatHandlers(
  io,
  socket,
  { djangoClient = defaultDjangoClient } = {}
) {
  const userId = normalizeId(socket?.userId);
  if (!userId) return;

  // Map<projectId, { workspaceId: string, participantIds: Set<string> }>
  const joinedProjects = new Map();

  const handleJoin = async (payload = {}, ack) => {
    const workspaceId = normalizeId(payload?.workspaceId);
    const projectId = normalizeId(payload?.projectId);

    if (!workspaceId || !projectId) {
      ack?.({ ok: false, error: "workspaceId and projectId are required." });
      return;
    }

    const room = getProjectChatRoom(projectId);
    try {
      const discussion = await djangoClient.getProjectDiscussion(
        socket.authToken,
        workspaceId,
        projectId
      );
      const participantIds = normalizeParticipantIds(discussion?.participant_ids);

      socket.join(room);
      joinedProjects.set(projectId, {
        workspaceId,
        participantIds: new Set(participantIds),
      });

      ack?.({
        ok: true,
        discussion,
        participantIds,
      });
    } catch (error) {
      socket.leave?.(room);
      joinedProjects.delete(projectId);
      ack?.({
        ok: false,
        error: error.message || "Unable to join project discussion.",
        status: error.status || 403,
      });
    }
  };

  const handleLeave = (payload = {}, ack) => {
    const projectId = normalizeId(payload?.projectId);
    if (projectId) {
      socket.leave?.(getProjectChatRoom(projectId));
      joinedProjects.delete(projectId);
    }
    ack?.({ ok: true });
  };

  const handleSend = async (payload = {}, ack) => {
    const workspaceId = normalizeId(payload?.workspaceId);
    const projectId = normalizeId(payload?.projectId);
    const rawContent = typeof payload?.content === "string" ? payload.content : "";
    const trimmedContent = rawContent.trim();

    if (!workspaceId || !projectId) {
      ack?.({ ok: false, error: "workspaceId and projectId are required." });
      return;
    }
    if (!trimmedContent) {
      ack?.({ ok: false, error: "Message content cannot be empty." });
      return;
    }
    if (trimmedContent.length > 4000) {
      ack?.({ ok: false, error: "Message content cannot exceed 4000 characters." });
      return;
    }

    const room = getProjectChatRoom(projectId);
    try {
      const saved = await djangoClient.postProjectDiscussionMessage(
        socket.authToken,
        workspaceId,
        projectId,
        trimmedContent
      );

      const participantIds = normalizeParticipantIds(saved?.participant_ids);
      joinedProjects.set(projectId, {
        workspaceId,
        participantIds: new Set(participantIds),
      });
      socket.join?.(room);

      const eventPayload = {
        conversationId: saved.conversation_id || saved.message?.conversation_id,
        projectId: saved.project_id || projectId,
        workspaceId: saved.workspace_id || workspaceId,
        message: saved.message,
        readState: saved.read_state || null,
        readStates: Array.isArray(saved.read_states) ? saved.read_states : [],
        participantIds,
      };

      const targetRooms = buildTargetRooms(projectId, participantIds);
      emitToRooms(io, targetRooms, "project-chat:message", eventPayload);

      ack?.({
        ok: true,
        ...eventPayload,
      });
    } catch (error) {
      if (error?.status === 403 || error?.status === 404) {
        socket.leave?.(room);
        joinedProjects.delete(projectId);
      }
      ack?.({
        ok: false,
        error: error.message || "Failed to send project message.",
        status: error.status || 500,
      });
    }
  };

  const emitTypingEvent = (eventName, payload = {}) => {
    const workspaceId = normalizeId(payload?.workspaceId);
    const projectId = normalizeId(payload?.projectId);
    if (!projectId) return;

    const room = getProjectChatRoom(projectId);
    const isInRoom = socket.rooms
      ? socket.rooms.has(room)
      : socket.joinedRooms
        ? socket.joinedRooms.has(room)
        : joinedProjects.has(projectId);
    if (!isInRoom) return;

    const eventPayload = {
      workspaceId: workspaceId || joinedProjects.get(projectId)?.workspaceId || "",
      projectId,
      userId,
    };

    if (typeof socket.to === "function") {
      socket.to(room).emit(eventName, eventPayload);
    } else {
      io.to(room).emit(eventName, eventPayload);
    }
  };

  const handleRead = async (payload = {}, ack) => {
    const workspaceId = normalizeId(payload?.workspaceId);
    const projectId = normalizeId(payload?.projectId);
    const messageId = normalizeId(payload?.messageId) || null;

    if (!workspaceId || !projectId) {
      ack?.({ ok: false, error: "workspaceId and projectId are required." });
      return;
    }

    try {
      const result = await djangoClient.markProjectDiscussionRead(
        socket.authToken,
        workspaceId,
        projectId,
        messageId
      );

      const participantIds = normalizeParticipantIds(result?.participant_ids);
      const eventPayload = {
        conversationId: result.conversation_id,
        projectId: result.project_id || projectId,
        workspaceId: result.workspace_id || workspaceId,
        readerId: result.reader_id || userId,
        reader: result.reader || null,
        advanced: Boolean(result.advanced),
        unreadCount: result.unread_count ?? 0,
        readStates: Array.isArray(result.read_states) ? result.read_states : [],
        participantIds,
      };

      const targetRooms = buildTargetRooms(projectId, participantIds);
      emitToRooms(io, targetRooms, "project-chat:read", eventPayload);

      ack?.({
        ok: true,
        ...eventPayload,
      });
    } catch (error) {
      ack?.({
        ok: false,
        error: error.message || "Failed to mark project discussion read.",
        status: error.status || 500,
      });
    }
  };

  socket.on("project-chat:join", handleJoin);
  socket.on("project-chat:leave", handleLeave);
  socket.on("project-chat:send", handleSend);
  socket.on("project-chat:typing", (payload) =>
    emitTypingEvent("project-chat:typing", payload)
  );
  socket.on("project-chat:stop_typing", (payload) =>
    emitTypingEvent("project-chat:stop_typing", payload)
  );
  socket.on("project-chat:read", handleRead);
}
