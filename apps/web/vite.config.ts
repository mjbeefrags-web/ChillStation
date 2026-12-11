import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const server = process.env.CHILL_SERVER ?? "http://127.0.0.1:8765";

// The app is served by the ChillStation server at /app/. In development Vite
// proxies the API to a running server (python -m chillstation serve).
export default defineConfig({
  base: "/app/",
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: server, changeOrigin: false },
      "/pair": { target: server, changeOrigin: false },
    },
  },
  build: {
    outDir: "dist",
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: { react: ["react", "react-dom", "react-router"], three: ["three"] },
      },
    },
  },
});
