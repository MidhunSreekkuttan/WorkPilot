import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import { Server } from "socket.io";

import { CLIENT_ORIGINS, JWT_SECRET, PORT, PRESENCE_GRACE_MS } from "./config.js";
import { socketAuthMiddleware } from "./middleware/auth.js";
import { registerChatHandlers } from "./socket/chat.js";
import {
  createInternalEmitHandler,
  registerNotificationHandlers,
} from "./socket/notifications.js";
import { createPresenceManager } from "./socket/presence.js";
import {
  evictUserFromAllProjectChatRooms,
  evictUserFromProjectChatRoom,
  registerProjectChatHandlers,
} from "./socket/projectChat.js";

const ALLOWED_CORS_ORIGINS = [
  ...CLIENT_ORIGINS,
  /^https:\/\/work-pilot.*\.vercel\.app$/,
];

export function createRealtimeServer({ graceMs = PRESENCE_GRACE_MS } = {}) {
  const app = express();
  app.use(
    cors({
      origin: ALLOWED_CORS_ORIGINS,
      credentials: true,
    })
  );
  app.use(express.json({ limit: "1mb" }));

  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: ALLOWED_CORS_ORIGINS,
      credentials: true,
    },
  });

  const presence = createPresenceManager(io, graceMs);
  io.use(socketAuthMiddleware);

  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      onlineUsersCount: presence.getOnlineCount(),
    });
  });

  app.post(
    "/internal/events/emit",
    createInternalEmitHandler(io, undefined, {
      onDispatch(dispatch) {
        if (
          dispatch.event === "project:membership_changed" &&
          dispatch.payload?.action === "removed" &&
          dispatch.payload?.project_id
        ) {
          const removedUserId =
            dispatch.payload?.target_user_id || dispatch.payload?.user_id;
          if (removedUserId) {
            evictUserFromProjectChatRoom(
              io,
              dispatch.payload.project_id,
              removedUserId
            );
          }
        } else if (dispatch.event === "workspace:member_removed") {
          const removedUserId =
            dispatch.payload?.target_user_id || dispatch.payload?.user_id;
          if (removedUserId) {
            evictUserFromAllProjectChatRooms(io, removedUserId);
          }
        }
      },
    })
  );

  io.on("connection", (socket) => {
    presence.handleConnection(socket);
    presence.registerHandlers(socket);
    registerNotificationHandlers(io, socket);
    registerChatHandlers(io, socket, presence);
    registerProjectChatHandlers(io, socket);

    socket.on("disconnect", () => {
      presence.handleDisconnect(socket);
    });
  });

  return { app, httpServer, io, presence };
}

const isEntrypoint =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  if (!JWT_SECRET) {
    console.warn(
      "[workpilot-node] Warning: JWT_SECRET / DJANGO_SECRET_KEY is not configured; socket connections will fail authentication."
    );
  }

  const { httpServer, io } = createRealtimeServer();

  httpServer.listen(PORT, () => {
    console.log(`WorkPilot realtime server running on port ${PORT}`);
  });

  const shutdown = () => {
    io.close(() => {
      httpServer.close(() => process.exit(0));
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}