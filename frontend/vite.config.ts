import { defineConfig } from "vite";
const api = "http://127.0.0.1:" + (process.env.API_PORT || 4000);
export default defineConfig({
  server: {
    fs: {
      deny: [
        ".env",
        ".env.*",
        "**/.local/**",
        "**/.git/**",
        "**/backend/**",
        "**/*.{crt,pem}",
      ],
    },
    port: Number(process.env.WEB_PORT || 5173),
    strictPort: true,
    proxy: {
      "/docs": api,
      "/openapi.json": api,
      "/api": api,
      "/socket.io": { target: api, ws: true },
    },
  },
  esbuild: { jsx: "automatic" },
});
