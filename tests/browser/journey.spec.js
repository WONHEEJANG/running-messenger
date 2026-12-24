import { test, expect } from "@playwright/test";
const state = (page) => page.evaluate(() => window.__MESSENGER__);
async function loaded(page) {
  await page.goto("./");
  await expect(page.locator("#play")).toBeEnabled();
  await expect
    .poll(async () => (await state(page))?.characterFrames || 0)
    .toBeGreaterThan(5);
  await expect
    .poll(async () => (await state(page))?.visibleMapFeatures || 0)
    .toBeGreaterThan(5);
}
test("Chrome desktop: real tiles, 3D layer, playback, scrub, arrival and replay", async ({
  page,
}) => {
  const errors = [],
    local404 = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => {
    if (response.url().includes("127.0.0.1:5173") && response.status() === 404)
      local404.push(response.url());
  });
  await loaded(page);
  const initial = await state(page);
  expect(initial.routePoints).toBe(60);
  expect(initial.characterHeight).toBeGreaterThan(70);
  expect(initial.characterHeight).toBeLessThan(111);
  expect(initial.characterScreen.y / 720).toBeGreaterThan(0.6);
  expect(initial.characterScreen.y / 720).toBeLessThan(0.65);
  await page.screenshot({ path: "test-results/v2-desktop.png" });
  await page.locator("#play").click();
  await expect
    .poll(async () => (await state(page)).traveled)
    .toBeGreaterThan(80);
  await page.locator("#play-float").click();
  const paused = (await state(page)).traveled;
  await page.waitForTimeout(350);
  expect((await state(page)).traveled).toBe(paused);
  const slider = await page.locator("#scrubber").boundingBox();
  await page.mouse.click(
    slider.x + slider.width * 0.48,
    slider.y + slider.height / 2,
  );
  expect((await state(page)).progress).toBeGreaterThan(0.4);
  expect((await state(page)).progress).toBeLessThan(0.55);
  expect((await state(page)).state).toBe("paused");
  await page.locator("#overview").click();
  await expect.poll(async () => (await state(page)).mode).toBe("overview");
  await page.waitForTimeout(1200);
  const overview = await state(page);
  for (const point of overview.routeScreen) {
    expect(point.y).toBeGreaterThan(220);
    expect(point.y).toBeLessThan(535);
  }
  await page.screenshot({ path: "test-results/v2-overview.png" });
  await page.locator("#recenter").click();
  await expect.poll(async () => (await state(page)).mode).toBe("following");
  await page.waitForTimeout(1000);
  await page.mouse.move(600, 350);
  await page.mouse.down();
  await page.mouse.move(710, 380, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).mode).toBe("free");
  await page.locator("#recenter").click();
  await expect.poll(async () => (await state(page)).mode).toBe("following");
  await page.locator("#scrubber").focus();
  await page.keyboard.press("End");
  await expect(page.locator("#letter-dialog")).toBeVisible();
  expect((await state(page)).state).toBe("arrived");
  await expect(page.locator("#distance-left")).toHaveText("0m");
  await page.screenshot({ path: "test-results/v2-letter.png" });
  await page.keyboard.press("Escape");
  await page.locator("#scrubber").focus();
  await page.keyboard.press("ArrowLeft");
  expect((await state(page)).state).toBe("paused");
  await page.locator("#play").click();
  await expect(page.locator("#letter-dialog")).toBeVisible();
  await page.locator("#letter-restart").click();
  expect((await state(page)).progress).toBeLessThan(0.03);
  expect((await state(page)).state).toBe("running");
  await page.waitForTimeout(1300);
  const afterRestart = await state(page);
  expect(afterRestart.characterScreen.x).toBeGreaterThan(610);
  expect(afterRestart.characterScreen.x).toBeLessThan(670);
  expect(afterRestart.characterScreen.y).toBeGreaterThan(435);
  expect(afterRestart.characterScreen.y).toBeLessThan(480);
  expect(afterRestart.characterCalls).toBeGreaterThan(0);
  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  console.log("Desktop map:", await state(page));
});
test("Chrome mobile 390×844: layout, touch controls, manual map and recenter", async ({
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
  await loaded(page);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  for (const selector of [
    "#play",
    "#play-float",
    "#overview",
    "#compass",
    "#restart",
    "#recenter",
    "#back",
  ]) {
    const rect = await page.locator(selector).boundingBox();
    expect(rect.width).toBeGreaterThanOrEqual(44);
    expect(rect.height).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: "test-results/v2-mobile.png" });
  await page.locator("#play").tap();
  await expect
    .poll(async () => (await state(page)).traveled)
    .toBeGreaterThan(30);
  await page.locator("#play-float").tap();
  await page.locator("#overview").tap();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: "test-results/v2-mobile-overview.png" });
  await page.locator("#overview").tap();
  await expect.poll(async () => (await state(page)).mode).toBe("following");
  await page.locator("#compass").tap();
  await expect.poll(async () => (await state(page)).mode).toBe("free");
  await page.locator("#recenter").tap();
  await page.locator("#restart").tap();
  expect((await state(page)).progress).toBeLessThan(0.03);
  expect(errors).toEqual([]);
  await context.close();
});
test("route error is visible and cannot start a delivery", async ({ page }) => {
  await page.route("**/data/osrm-response.json", (r) =>
    r.fulfill({ status: 503, body: "offline" }),
  );
  await page.goto("./");
  await expect(page.locator("#error-panel")).toBeVisible();
  await expect(page.locator("#play")).toBeDisabled();
});
test("reduced motion retains a working map and native keyboard scrubbing", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loaded(page);
  await page.locator("#scrubber").focus();
  await page.keyboard.press("ArrowRight");
  expect((await state(page)).progress).toBe(0.001);
  await page.locator("#overview").click();
  expect((await state(page)).mode).toBe("overview");
  await page.locator("#recenter").click();
  expect((await state(page)).mode).toBe("following");
});
test("Carto style connection failure loads OpenFreeMap with correct attribution", async ({
  page,
}) => {
  await page.route(
    "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
    (r) => r.abort(),
  );
  await loaded(page);
  expect((await state(page)).style).toContain("openfreemap.org");
  await expect(page.locator(".map-credit")).toContainText("OpenFreeMap");
  expect((await state(page)).characterCalls).toBeGreaterThan(0);
});
