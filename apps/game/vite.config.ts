import { defineConfig } from "vite";

export default defineConfig({
  root: "src/client",
  build: { outDir: "../../dist", emptyOutDir: true, chunkSizeWarningLimit: 1200 },
  server: {
    port: 7621,
    proxy: {
      "/api/game": "http://127.0.0.1:7620",
      "/ws/game": { target: "ws://127.0.0.1:7620", ws: true, changeOrigin: false },
    },
  },
});
