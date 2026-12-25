import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Firebase Hosting·앱인토스(.ait)는 루트(/), GitHub Pages는 /running-messenger/ 서브패스에서 서비스한다.
// 기본은 루트, GitHub Actions 빌드에서만 서브패스. VITE_BASE로 직접 지정할 수도 있다.
const base = process.env.VITE_BASE || (process.env.GITHUB_ACTIONS ? "/running-messenger/" : "/");

export default defineConfig({
  base,
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          three: ["three"],
          maplibre: ["maplibre-gl"],
          // TDS(+React·Emotion)는 한 덩어리로 — 앱 코드(index)와 분리해 캐시를 오래 유지한다.
          tds: ["@toss/tds-mobile", "@toss/tds-mobile-ait", "@emotion/react"],
        },
      },
    },
  },
});
