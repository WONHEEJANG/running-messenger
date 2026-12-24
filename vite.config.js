import { defineConfig } from "vite";
export default defineConfig({
  base: "/running-messenger/",
  server: { port: 5173, strictPort: true },
  build: {
    rollupOptions: {
      output: { manualChunks: { three: ["three"], maplibre: ["maplibre-gl"] } },
    },
  },
});
