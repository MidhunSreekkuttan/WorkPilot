import crypto from "node:crypto";

import { REALTIME_INTERNAL_SECRET } from "../config.js";

export function getUserRoom(userId) {
  return `user:${String(userId).trim()}`;
}

function constantTimeMatch(provided, expected) {
  if (!provided || !expected) return false;
  const providedDigest = crypto
    .createHash("sha256")
    .update(String(provided))
    .digest();
  const expectedDigest = crypto
    .createHash("sha256")
    .update(String(expected))
    .digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

function validateSingleDispatch(rawItem) {
  if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) {
    return { valid: false, error: "Event dispatch entry must be a JSON object." };
  }

  const event = typeof rawItem.event === "string" ? rawItem.event.trim() : "";
  if (!event || event.length > 128) {
    return { valid: false, error: "A valid event name string is required." };
  }

  const hasUserIdsProp = rawItem.userIds !== undefined && rawItem.userIds !== null;
  if (hasUserIdsProp && !Array.isArray(rawItem.userIds)) {
    return { valid: false, error: "userIds must be an array of user IDs." };
  }

  const rooms = new Set();
  if (typeof rawItem.room === "string" && rawItem.room.trim()) {
    rooms.add(rawItem.room.trim());
  }

  if (Array.isArray(rawItem.userIds)) {
    for (const rawId of rawItem.userIds) {
      if (rawId === null || rawId === undefined) continue;
      const cleanedId = String(rawId).trim();
      if (cleanedId) {
        rooms.add(getUserRoom(cleanedId));
      }
    }
  }

  if (rooms.size === 0) {
    return {
      valid: false,
      error: "At least one target in userIds or room is required.",
    };
  }

  const payload = rawItem.payload === undefined ? {} : rawItem.payload;
  return {
    valid: true,
    dispatch: {
      rooms: Array.from(rooms),
      event,
      payload,
    },
  };
}

export function validateInternalEmitBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { valid: false, error: "Request body must be a JSON object." };
  }

  if (body.events !== undefined) {
    if (!Array.isArray(body.events) || body.events.length === 0) {
      return { valid: false, error: "events must be a non-empty array." };
    }
    const dispatches = [];
    for (const item of body.events) {
      const checked = validateSingleDispatch(item);
      if (!checked.valid) {
        return checked;
      }
      dispatches.push(checked.dispatch);
    }
    return { valid: true, dispatches };
  }

  const checked = validateSingleDispatch(body);
  if (!checked.valid) {
    return checked;
  }
  return { valid: true, dispatches: [checked.dispatch] };
}

export function emitInternalDispatches(io, dispatches, { onDispatch } = {}) {
  let targetCount = 0;
  for (const dispatch of dispatches) {
    let target = io;
    for (const targetRoom of dispatch.rooms) {
      target = target.to(targetRoom);
      targetCount += 1;
    }
    target.emit(dispatch.event, dispatch.payload);
    if (typeof onDispatch === "function") {
      onDispatch(dispatch);
    }
  }
  return targetCount;
}

export function createInternalEmitHandler(
  io,
  secret = REALTIME_INTERNAL_SECRET,
  options = {}
) {
  return (req, res) => {
    const rawHeader = req.get?.("X-Internal-Secret") ?? req.headers?.["x-internal-secret"];
    const providedSecret = typeof rawHeader === "string" ? rawHeader.trim() : "";

    if (!providedSecret) {
      return res.status(401).json({ error: "Missing X-Internal-Secret header." });
    }

    if (!constantTimeMatch(providedSecret, secret)) {
      return res.status(403).json({ error: "Invalid internal secret." });
    }

    const validation = validateInternalEmitBody(req.body);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.error });
    }

    const targetCount = emitInternalDispatches(io, validation.dispatches, options);
    return res.status(200).json({
      ok: true,
      emitted: validation.dispatches.length,
      targets: targetCount,
    });
  };
}

export function registerNotificationHandlers(_io, socket) {
  // presence.handleConnection already joins `user:${userId}`; only join if missing.
  if (socket?.userId) {
    const userRoom = getUserRoom(socket.userId);
    if (!socket.rooms?.has?.(userRoom)) {
      socket.join(userRoom);
    }
  }
}