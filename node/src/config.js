import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Parse a .env file following python-dotenv semantics for unquoted `#`
 * characters inside secret keys (comments only after whitespace) and
 * last-duplicate-wins within the file.
 */
function loadPythonCompatibleEnv(filePath) {
  if (!fs.existsSync(filePath)) return;

  const parsed = {};
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const cleanLine = trimmed.startsWith("export ")
      ? trimmed.slice(7).trim()
      : trimmed;
    const eqIndex = cleanLine.indexOf("=");
    if (eqIndex <= 0) continue;

    const key = cleanLine.slice(0, eqIndex).trim();
    if (!key) continue;

    let value = cleanLine.slice(eqIndex + 1).trim();
    const isDoubleQuoted = value.startsWith('"') && value.endsWith('"') && value.length >= 2;
    const isSingleQuoted = value.startsWith("'") && value.endsWith("'") && value.length >= 2;

    if (isDoubleQuoted || isSingleQuoted) {
      value = value.slice(1, -1);
    } else {
      const commentIdx = value.search(/\s+#/);
      if (commentIdx !== -1) {
        value = value.slice(0, commentIdx).trimEnd();
      }
    }

    parsed[key] = value;
  }

  for (const [key, value] of Object.entries(parsed)) {
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

// Load node .env first, then fall back cleanly to backend/.env (or django/.env) without overriding.
loadPythonCompatibleEnv(path.resolve(__dirname, "../.env"));
loadPythonCompatibleEnv(path.resolve(__dirname, "../../backend/.env"));
loadPythonCompatibleEnv(path.resolve(__dirname, "../../django/.env"));

const rawOrigins =
  process.env.CLIENT_URL ||
  "http://localhost:5173,http://127.0.0.1:5173,http://localhost:1000,http://127.0.0.1:1000";

export const CLIENT_ORIGINS = rawOrigins
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

export const PORT = Number(process.env.PORT || 3000);
export const DJANGO_API_URL = (
  process.env.DJANGO_API_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

export const JWT_SECRET =
  process.env.JWT_SECRET || process.env.DJANGO_SECRET_KEY || "";

export const PRESENCE_GRACE_MS = Number(process.env.PRESENCE_GRACE_MS || 3000);

const rawInternalSecret =
  process.env.REALTIME_INTERNAL_SECRET ||
  process.env.NODE_INTERNAL_SECRET ||
  JWT_SECRET ||
  "workpilot-dev-internal-secret";

export const REALTIME_INTERNAL_SECRET = String(rawInternalSecret);

export const INTERNAL_AUTH_TOKEN = crypto
  .createHmac("sha256", REALTIME_INTERNAL_SECRET)
  .update("workpilot-node-internal")
  .digest("hex");