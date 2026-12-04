import jwt from "jsonwebtoken";
import { JWT_SECRET } from "../config.js";

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== "string") {
    return cookies;
  }

  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

function extractSocketToken(socket) {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === "string" && authToken.trim()) {
    return authToken.trim();
  }

  const authHeader = socket.handshake.headers?.authorization;
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }

  const cookies = parseCookies(socket.handshake.headers?.cookie);
  if (typeof cookies.access_token === "string" && cookies.access_token.trim()) {
    return cookies.access_token.trim();
  }

  return null;
}

export function socketAuthMiddleware(socket, next) {
  if (!JWT_SECRET) {
    return next(new Error("Server JWT configuration is missing."));
  }

  const token = extractSocketToken(socket);
  if (!token) {
    return next(new Error("Unauthorized: Authentication token is required."));
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    const userId = payload?.user_id ? String(payload.user_id) : null;
    if (!userId) {
      return next(new Error("Unauthorized: Token missing user_id claim."));
    }

    socket.userId = userId;
    socket.authToken = token;
    return next();
  } catch (err) {
    const message =
      err?.name === "TokenExpiredError"
        ? "Unauthorized: Token expired."
        : "Unauthorized: Invalid token.";
    return next(new Error(message));
  }
}