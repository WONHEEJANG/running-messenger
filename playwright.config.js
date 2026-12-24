import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/browser",
  timeout: 60000,
  expect: { timeout: 20000 },
  fullyParallel: false,
  workers: 1,
  use: {
    channel: "chrome",
    baseURL: "http://127.0.0.1:5173/running-messenger/",
    viewport: { width: 1280, height: 720 },
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev",
    url: "http://127.0.0.1:5173/running-messenger/",
    reuseExistingServer: !process.env.CI,
  },
});
