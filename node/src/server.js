import http from "node:http";
import cors from "cors";
import express from "express";
import { Server } from "socket.io";

import { CLIENT_ORIGINS, JWT_SECRET, PORT } from "./config.js";
import { socketAuthMiddleware } from "./middleware/auth.js";
import { registerChatHandlers } from "./socket/chat.js";
import { createPresenceManager } from "./socket/presence.js";

if (!JWT_SECRET) {
  console.warn(
    "[workpilot-node] Warning: JWT_SECRET / DJANGO_SECRET_KEY is not configured; socket connections will fail authentication."
  );
}

const app = express();
app.use(
  cors({
    origin: CLIENT_ORIGINS,
    credentials: true,
  })
);
app.use(express.json());

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: CLIENT_ORIGINS,
    credentials: true,
  },
});

const presence = createPresenceManager(io);
io.use(socketAuthMiddleware);

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    onlineUsersCount: presence.getOnlineCount(),
  });
});

io.on("connection", (socket) => {
  presence.handleConnection(socket);
  presence.registerHandlers(socket);
  registerChatHandlers(io, socket, presence);

  socket.on("disconnect", () => {
    presence.handleDisconnect(socket);
  });
});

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
