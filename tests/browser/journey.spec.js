import { test, expect } from "@playwright/test";

test("desktop: pause, camera orbit, real-time arrival, letter and replay", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.locator("#start")).toBeEnabled();
  await expect(page.locator("#scene canvas")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.__MESSENGER__?.source))
    .toBe("osrm");
  await page.screenshot({ path: "test-results/desktop.png", fullPage: true });
  await page.locator("#start").click();
  await expect
    .poll(() => page.evaluate(() => window.__MESSENGER__.traveled))
    .toBeGreaterThan(50);
  await page.locator("#start").click();
  const paused = await page.evaluate(() => window.__MESSENGER__.traveled);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__MESSENGER__.traveled)).toBe(paused);
  await expect(page.locator("#start")).toContainText("이어서 달리기");
  await page.locator("#camera").click();
  await expect(page.locator("#camera")).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(1200);
  await page.screenshot({ path: "test-results/overview.png", fullPage: true });
  await page.locator("#camera").click();
  const canvas = page.locator("#scene canvas");
  const rect = await canvas.boundingBox();
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    rect.x + rect.width / 2 + 100,
    rect.y + rect.height / 2 + 20,
    { steps: 8 },
  );
  await page.mouse.up();
  await page.mouse.wheel(0, -150);
  await page.locator("#start").click();
  await expect(page.locator("#letter-dialog")).toBeVisible({ timeout: 75000 });
  await expect(page.locator("#progress")).toHaveAttribute(
    "aria-valuenow",
    "100",
  );
  await expect(page.locator("#distance")).toHaveText("0 m");
  await expect(page.locator("#eta")).toHaveText("0 초");
  await page.screenshot({ path: "test-results/arrival.png", fullPage: true });
  await page.keyboard.press("Escape");
  await expect(page.locator("#letter-dialog")).not.toBeVisible();
  await page.locator("#start").click();
  await expect(page.locator("#letter-dialog")).toBeVisible();
  await page.locator("#letter-restart").click();
  await expect(page.locator("#letter-dialog")).not.toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.__MESSENGER__.state))
    .toBe("running");
  expect(await page.evaluate(() => window.__MESSENGER__.progress)).toBeLessThan(
    0.05,
  );
  expect(errors).toEqual([]);
  console.log("Renderer:", await page.evaluate(() => window.__MESSENGER__));
});

test("mobile: portrait layout, touch orbit, progress and restart", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.locator("#start")).toBeEnabled();
  await expect(page.locator("#scene canvas")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: "test-results/mobile.png", fullPage: true });
  await page.locator("#camera").tap();
  await expect(page.locator("#camera")).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(1500);
  await page.screenshot({
    path: "test-results/mobile-overview.png",
    fullPage: true,
  });
  await page.locator("#start").tap();
  await expect
    .poll(() => page.evaluate(() => window.__MESSENGER__.traveled))
    .toBeGreaterThan(30);
  await page.locator("#restart").tap();
  expect(await page.evaluate(() => window.__MESSENGER__.progress)).toBeLessThan(
    0.03,
  );
  expect(errors).toEqual([]);
  await context.close();
});

test("unavailable route uses labeled fallback without live network dependency", async ({
  page,
}) => {
  await page.route("**/data/osrm-response.json", (route) =>
    route.fulfill({ status: 503, body: "offline" }),
  );
  await page.goto("/");
  await expect(page.locator("#start")).toBeEnabled();
  await expect(page.locator("#route-source")).toContainText("대체 경로");
  expect(await page.evaluate(() => window.__MESSENGER__.source)).toBe(
    "fallback",
  );
});

test("WebGL failure explains recovery and disables delivery", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.includes("webgl") ? null : original.call(this, type, ...args);
    };
  });
  await page.goto("/");
  await expect(page.locator(".scene-error")).toBeVisible();
  await expect(page.locator("#start")).toBeDisabled();
});
