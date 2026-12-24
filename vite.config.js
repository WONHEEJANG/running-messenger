import { defineConfig } from "vite";

// Firebase Hosting은 루트(/), GitHub Pages는 /running-messenger/ 서브패스에서 서비스한다.
// 기본은 루트, GitHub Actions 빌드에서만 서브패스. VITE_BASE로 직접 지정할 수도 있다.
const base = process.env.VITE_BASE || (process.env.GITHUB_ACTIONS ? "/running-messenger/" : "/");

export default defineConfig({
  base,
  server: { port: 5173, strictPort: true },
  build: {
    rollupOptions: {
      output: { manualChunks: { three: ["three"], maplibre: ["maplibre-gl"] } },
    },
  },
});
