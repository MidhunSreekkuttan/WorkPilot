import {
  getConversation,
  markConversationRead,
  postMessage,
} from "../services/djangoClient.js";

function emitToConversationParticipants(io, conversationId, participantIds, event, payload) {
  let target = io.to(`conv:${conversationId}`);
  if (Array.isArray(participantIds)) {
    for (const pid of participantIds) {
      if (pid) {
        target = target.to(`user:${String(pid)}`);
      }
    }
  }
  target.emit(event, payload);
}

export function registerChatHandlers(io, socket, presence) {
  const joinedParticipantsByConv = new Map();

  const ensureConversationAccess = async (conversationId) => {
    const convKey = String(conversationId || "").trim();
    if (!convKey) {
      throw new Error("conversationId is required.");
    }
    if (joinedParticipantsByConv.has(convKey)) {
      return joinedParticipantsByConv.get(convKey);
    }
    const conversation = await getConversation(socket.authToken, convKey);
    const participantIds = Array.isArray(conversation?.participant_ids)
      ? conversation.participant_ids.map(String)
      : [];
    joinedParticipantsByConv.set(convKey, participantIds);
    return participantIds;
  };

  socket.on("chat:join", async (payload, ack) => {
    try {
      const conversationId = String(payload?.conversationId || "").trim();
      const participantIds = await ensureConversationAccess(conversationId);
      socket.join(`conv:${conversationId}`);
      if (typeof ack === "function") {
        ack({ ok: true, conversationId, participantIds });
      }
    } catch (err) {
      if (typeof ack === "function") {
        ack({ ok: false, error: err?.message || "Failed to join conversation." });
      }
    }
  });

  socket.on("chat:leave", (payload) => {
    const conversationId = String(payload?.conversationId || "").trim();
    if (!conversationId) return;
    socket.leave(`conv:${conversationId}`);
  });

  socket.on("chat:send", async (payload, ack) => {
    try {
      const conversationId = String(payload?.conversationId || "").trim();
      const content = String(payload?.content || "").trim();
      if (!conversationId || !content) {
        throw new Error("conversationId and message content are required.");
      }

      const participantIds = await ensureConversationAccess(conversationId);
      const recipientId = participantIds.find((id) => id !== socket.userId) || null;
      const notifyOffline = recipientId ? !presence.isUserOnline(recipientId) : false;

      const savedMessage = await postMessage(
        socket.authToken,
        conversationId,
        content,
        notifyOffline
      );

      const finalParticipants = Array.isArray(savedMessage?.participant_ids)
        ? savedMessage.participant_ids.map(String)
        : participantIds;
      joinedParticipantsByConv.set(conversationId, finalParticipants);

      emitToConversationParticipants(
        io,
        conversationId,
        finalParticipants,
        "chat:message",
        savedMessage
      );

      if (typeof ack === "function") {
        ack({ ok: true, message: savedMessage });
      }
    } catch (err) {
      if (typeof ack === "function") {
        ack({ ok: false, error: err?.message || "Failed to send message." });
      }
    }
  });

  socket.on("chat:typing", async (payload) => {
    try {
      const conversationId = String(payload?.conversationId || "").trim();
      if (!conversationId) return;
      await ensureConversationAccess(conversationId);
      socket.to(`conv:${conversationId}`).emit("chat:typing", {
        conversationId,
        userId: socket.userId,
      });
    } catch {
      // Ignore unauthorized or malformed typing notifications cleanly.
    }
  });

  socket.on("chat:stop_typing", async (payload) => {
    try {
      const conversationId = String(payload?.conversationId || "").trim();
      if (!conversationId) return;
      await ensureConversationAccess(conversationId);
      socket.to(`conv:${conversationId}`).emit("chat:stop_typing", {
        conversationId,
        userId: socket.userId,
      });
    } catch {
      // Ignore unauthorized or malformed typing notifications cleanly.
    }
  });

  socket.on("chat:read", async (payload, ack) => {
    try {
      const conversationId = String(payload?.conversationId || "").trim();
      if (!conversationId) {
        throw new Error("conversationId is required.");
      }

      const messageIds = Array.isArray(payload?.messageIds)
        ? payload.messageIds
        : undefined;
      const result = await markConversationRead(
        socket.authToken,
        conversationId,
        messageIds
      );

      const participantIds = Array.isArray(result?.participant_ids)
        ? result.participant_ids.map(String)
        : joinedParticipantsByConv.get(conversationId) || [];

      const receiptPayload = {
        conversationId,
        readerId: String(result?.reader_id || socket.userId),
        messageIds: result?.message_ids || [],
        readAt: result?.read_at || null,
      };

      if (receiptPayload.messageIds.length > 0) {
        emitToConversationParticipants(
          io,
          conversationId,
          participantIds,
          "chat:read_receipt",
          receiptPayload
        );
      }

      if (typeof ack === "function") {
        ack({ ok: true, ...receiptPayload });
      }
    } catch (err) {
      if (typeof ack === "function") {
        ack({ ok: false, error: err?.message || "Failed to mark messages read." });
      }
    }
  });
}

