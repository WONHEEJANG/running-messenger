import { defineConfig } from "@playwright/test";

// 로컬(맥) 기본은 설치된 Google Chrome(channel: "chrome").
// CI/샌드박스처럼 Chrome이 없으면 PW_CHROME_PATH로 Chromium 실행 파일을 지정한다.
const executablePath = process.env.PW_CHROME_PATH || undefined;

export default defineConfig({
  testDir: "./tests/browser",
  timeout: 90000,
  expect: { timeout: 30000 },
  fullyParallel: false,
  workers: 1,
  use: {
    ...(executablePath
      ? {
          launchOptions: {
            executablePath,
            args: [
              "--no-sandbox",
              "--use-gl=angle",
              "--use-angle=swiftshader",
              "--enable-unsafe-swiftshader",
              "--ignore-gpu-blocklist",
            ],
          },
        }
      : { channel: "chrome" }),
    baseURL: "http://127.0.0.1:5173/",
    viewport: { width: 1280, height: 720 },
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev",
    url: "http://127.0.0.1:5173/",
    reuseExistingServer: !process.env.CI,
  },
});
