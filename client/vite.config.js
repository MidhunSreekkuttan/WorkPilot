
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

const djangoProxyTarget =
  process.env.DJANGO_PROXY_TARGET || "http://127.0.0.1:8000";
const realtimeProxyTarget =
  process.env.REALTIME_PROXY_TARGET || "http://127.0.0.1:3000";

export default defineConfig({
  plugins: [react(), tailwindcss()],

  server: {
    proxy: {
      "/api": {
        target: djangoProxyTarget,
        changeOrigin: true,
        secure: false,
      },
      "/socket.io": {
        target: realtimeProxyTarget,
        changeOrigin: true,
        ws: true,
      },
    },

    headers: {
      "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
    },
  },
});
