import { test, expect } from "@playwright/test";

const SEOUL = { latitude: 37.5547, longitude: 126.9707 };
const JEJU = { latitude: 33.5178, longitude: 126.5031 };
const MOBILE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: "ko-KR",
};

const state = (page) =>
  page.evaluate(() => window.__MESSENGER__ || null);

// 새로고침(공유 링크 직접 보기·돌아가기) 중에는 실행 컨텍스트가 잠시 사라진다.
const stateSafe = async (page) => {
  try {
    return await state(page);
  } catch {
    return null;
  }
};

const watch = (page) => {
  const errors = [];
  const local404 = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push("pageerror: " + error.message));
  page.on("response", (response) => {
    const url = response.url();
    if (url.startsWith("http://127.0.0.1:5173") && response.status() >= 400)
      local404.push(response.status() + " " + url);
  });
  return { errors, local404 };
};

async function mobileContext(browser, { geo = SEOUL, initScript, viewport } = {}) {
  const context = await browser.newContext({
    ...MOBILE,
    ...(viewport ? { viewport } : {}),
    ...(geo
      ? { geolocation: geo, permissions: ["geolocation"] }
      : {}),
  });
  if (initScript) await context.addInitScript(initScript);
  await stubNominatim(context);
  return context;
}

// 역지오코딩·장소 검색은 외부 공개 서버라 응답이 바뀔 수 있다. 이름 테스트가 흔들리지 않도록 고정한다.
async function stubNominatim(context) {
  await context.route("https://nominatim.openstreetmap.org/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/reverse")) {
      const lat = Number(url.searchParams.get("lat"));
      const lon = Number(url.searchParams.get("lon"));
      let payload = {
        name: "",
        address: { quarter: "중구" },
        display_name: "중구, 서울특별시, 대한민국",
      };
      if (
        Math.abs(lat - SEOUL.latitude) < 0.00005 &&
        Math.abs(lon - SEOUL.longitude) < 0.00005
      )
        payload = {
          name: "서울역광장",
          address: { quarter: "봉래동2가" },
          display_name: "서울역광장, 봉래동2가, 중구, 서울특별시, 대한민국",
        };
      else if (
        Math.abs(lat - JEJU.latitude) < 0.0005 &&
        Math.abs(lon - JEJU.longitude) < 0.0005
      )
        payload = { name: "용담삼동", address: { quarter: "용담삼동" } };
      else if (
        Math.abs(lat - 33.3276629) < 0.0008 &&
        Math.abs(lon - 126.8370802) < 0.0008
      )
        payload = {
          name: "표선해수욕장",
          address: { quarter: "표선리" },
          display_name:
            "표선해수욕장, 표선동서로, 표선리, 표선면, 서귀포시, 제주특별자치도, 대한민국",
        };
      else if (lat > 37.72 && lat < 37.76 && lon > 126.71 && lon < 126.75)
        payload = {
          name: "다율동",
          address: { quarter: "다율동", city: "파주시" },
          display_name: "다율동, 파주시, 경기도, 대한민국",
        };
      else if (lat > 37.54 && lat < 37.60 && lon > 126.95 && lon < 127.0)
        payload = { name: "", address: { quarter: "중구" } };
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
      return;
    }
    if (url.pathname.startsWith("/search")) {
      const q = url.searchParams.get("q") || "";
      const table = [
        ["광화문", "광화문", "광화문, 종로구, 서울특별시", "126.9769", "37.5759"],
        [
          "표선",
          "표선해수욕장",
          "표선해수욕장, 표선동서로, 표선리, 표선면, 서귀포시, 제주특별자치도, 대한민국",
          "126.8370802",
          "33.3276629",
        ],
        [
          "성산",
          "성산일출봉",
          "성산일출봉, 성산읍, 서귀포시, 제주특별자치도, 대한민국",
          "126.9425",
          "33.4581",
        ],
        [
          "강남",
          "강남역",
          "강남역, 강남대로, 서초구, 서울특별시, 대한민국",
          "127.0276",
          "37.4979",
        ],
      ];
      const results = table
        .filter(([key]) => q.includes(key))
        .map(([, name, display_name, lon, lat]) => ({
          name,
          display_name,
          lon,
          lat,
        }));
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify(results),
      });
      return;
    }
    await route.fulfill({ contentType: "application/json", body: "{}" });
  });
}

// v5 기본 진입: 경로 정하기(plan) 지도가 준비될 때까지.
async function waitPlan(page) {
  await expect
    .poll(async () => (await state(page))?.view || null, { timeout: 60000 })
    .toBe("plan");
  await expect
    .poll(async () => (await state(page))?.loaded || false, { timeout: 30000 })
    .toBe(true);
  await expect
    .poll(async () => (await state(page))?.visibleMapFeatures || 0, {
      timeout: 30000,
    })
    .toBeGreaterThan(5);
}

// '예시 경로 보기'로 기존 데모 주행(3D 전령)에 들어간다.
async function enterDemo(page) {
  await page.locator("#demo-route").tap();
  await expect
    .poll(async () => (await state(page))?.view || null, { timeout: 60000 })
    .toBe("journey");
  await expect
    .poll(async () => (await state(page))?.context || null, { timeout: 10000 })
    .toBe("demo");
  await expect
    .poll(async () => (await state(page))?.characterFrames || 0, {
      timeout: 30000,
    })
    .toBeGreaterThan(3);
  await expect
    .poll(async () => (await state(page))?.visibleMapFeatures || 0, {
      timeout: 30000,
    })
    .toBeGreaterThan(5);
}

async function waitJourney(page, contextKind = "shared") {
  await expect
    .poll(async () => (await stateSafe(page))?.context || null, {
      timeout: 60000,
    })
    .toBe(contextKind);
  await expect
    .poll(async () => (await stateSafe(page))?.state || null)
    .toBeTruthy();
  await expect
    .poll(async () => (await state(page))?.characterFrames || 0, {
      timeout: 30000,
    })
    .toBeGreaterThan(3);
}

// 경로를 정하기 지도에서 검색으로 도착지를 고른다.
async function searchDestination(page, query, resultIndex = 0) {
  await page.locator("#plan-search-bar").tap();
  await page.waitForSelector("#search-overlay");
  await page.fill('input[placeholder*="장소·주소"]', query);
  await expect
    .poll(async () => page.locator("#search-results .search-result").count(), {
      timeout: 15000,
    })
    .toBeGreaterThan(resultIndex);
  await page.locator("#search-results .search-result").nth(resultIndex).tap();
  await expect(page.locator("#search-overlay")).toHaveCount(0);
  await expect
    .poll(async () => (await state(page))?.routeState || null, {
      timeout: 25000,
    })
    .toBe("ready");
  await page.waitForTimeout(900);
}

const slider = (page) => page.locator('#app input[type="range"]');

test("v5 진입: 고정 데모 대신 지도 탐색 — 내 위치 출발지 자동·검색바·도착지 CTA·터치 크기", async ({
  browser,
}) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await page.goto("./");
  await waitPlan(page);
  await page.waitForTimeout(400);

  const initial = await state(page);
  expect(initial.view).toBe("plan");
  expect(initial.locState).toBe("ok");
  expect(initial.origin).toBe("서울역광장");
  expect(initial.originCoord).toEqual([126.9707, 37.5547]);
  expect(initial.destination).toBe("");
  expect(initial.routePoints).toBe(0);
  expect(initial.routeState).toBe("idle");
  expect(initial.character).toBe("santa");
  expect(initial.timeMode).toBe("preview");
  expect(initial.zoom).toBeGreaterThan(14.5);
  expect(initial.center[0]).toBeCloseTo(126.9707, 3);
  expect(initial.center[1]).toBeCloseTo(37.5547, 3);
  expect(initial.style).toContain("cartocdn.com/gl/positron-gl-style");

  // 상단 검색바와 하단 경로 카드
  await expect(page.locator("#plan-search-bar")).toContainText(
    "어디로 사신을 보낼까요?",
  );
  await expect(page.locator("#plan-origin-name")).toHaveText("서울역광장");
  await expect(page.locator("#plan-dest-name")).toHaveText("도착지를 골라주세요");
  await expect(page.locator("#demo-route")).toBeVisible();
  await expect(page.locator("#plan-card .plan-endpoint")).toHaveCount(2);

  // 주요 버튼 터치 크기
  for (const selector of [
    "#plan-search-bar",
    "#plan-origin",
    "#plan-dest",
    "#plan-swap",
    "#plan-locate",
    "#theme-toggle",
    "#demo-route",
  ]) {
    const rect = await page.locator(selector).boundingBox();
    expect(rect.height, selector).toBeGreaterThanOrEqual(44);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);

  // 도착지가 없을 때는 경로 요약·편지 쓰기 CTA가 없다.
  await expect(page.locator("#plan-route-summary")).toHaveCount(0);
  await expect(page.locator("#plan-compose")).toHaveCount(0);
  await expect(page.locator("#plan-hint")).toBeVisible();

  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("장소 검색 → 도착지 설정 → OSRM 경로·거리·예상 시간 → 캐릭터·속도 고르고 편지 쓰기 → 받는 사람 화면", async ({
  browser,
}) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await page.goto("./");
  await waitPlan(page);

  // 검색 오버레이: 추천 검색어 칩 + 키워드 검색
  await page.locator("#plan-search-bar").tap();
  await page.waitForSelector("#search-overlay");
  await expect(page.locator("#search-overlay .search-chip")).toHaveCount(4);
  await page.fill('input[placeholder*="장소·주소"]', "강남역");
  await expect
    .poll(async () => page.locator("#search-results .search-result").count(), {
      timeout: 15000,
    })
    .toBe(1);
  await expect(page.locator("#search-results .search-result").first()).toContainText(
    "강남역",
  );
  await expect(page.locator("#search-results .search-result").first()).toContainText(
    "서울특별시 서초구",
  );
  await page.screenshot({ path: "test-results/shot_search_results.png" });
  await page.locator("#search-results .search-result").first().tap();

  await expect(page.locator("#search-overlay")).toHaveCount(0);
  await expect
    .poll(async () => (await state(page))?.routeState || null, { timeout: 25000 })
    .toBe("ready");
  await page.waitForTimeout(1000);

  const ready = await state(page);
  expect(ready.destination).toBe("강남역");
  expect(ready.destCoord).toEqual([127.0276, 37.4979]);
  expect(ready.distance).toBeGreaterThan(5000);
  expect(ready.duration).toBeGreaterThan(60);
  expect(ready.routePoints).toBeGreaterThan(30);
  // 경로 전체가 카드와 검색바 사이에 보이게 지도가 맞춰졌다.
  expect(ready.zoom).toBeLessThan(14);
  expect(ready.centerScreen.y).toBeGreaterThan(ready.pad.top);
  expect(ready.centerScreen.y).toBeLessThan(400);

  // 하단 카드: 거리·예상 시간·캐릭터·속도·편지 쓰기
  await expect(page.locator("#plan-dest-name")).toHaveText("강남역");
  await expect(page.locator("#plan-distance")).toHaveText(
    ready.distance >= 1000
      ? (ready.distance / 1000).toFixed(1) + "km"
      : Math.ceil(ready.distance) + "m",
  );
  await expect(page.locator("#plan-duration")).toContainText("자동차 약");
  await expect(page.locator("#plan-characters [role=radio]")).toHaveCount(3);
  await expect(page.locator("#plan-speed [role=radio]")).toHaveCount(5);

  // 캐릭터·속도 선택
  await page.locator('button[data-plan-character="sasin"]').tap();
  await expect(
    page.locator('button[data-plan-character="sasin"]'),
  ).toHaveAttribute("aria-checked", "true");
  await page.locator('button[data-time-mode="rt5"]').tap();
  await expect(
    page.locator('button[data-time-mode="rt5"]'),
  ).toHaveAttribute("aria-checked", "true");
  expect((await state(page)).character).toBe("sasin");
  expect((await state(page)).timeMode).toBe("rt5");

  // 속도 칩 5개가 한 줄에 같은 너비로 들어간다.
  const segItems = await page
    .locator("#plan-speed [role=radio]")
    .evaluateAll((els) =>
      els.map((el) => ({
        width: el.getBoundingClientRect().width,
        top: Math.round(el.getBoundingClientRect().top),
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      })),
    );
  expect(new Set(segItems.map((i) => i.top)).size).toBe(1);
  expect(
    Math.max(...segItems.map((i) => i.width)) -
      Math.min(...segItems.map((i) => i.width)),
  ).toBeLessThan(1.5);
  for (const item of segItems) {
    expect(item.scrollWidth).toBeLessThanOrEqual(item.clientWidth + 1);
  }

  // 편지 쓰기 → 선택한 캐릭터·속도·경로가 그대로 이어진다.
  await page.locator("#plan-compose").tap();
  await expect(page.locator("#c-origin-name")).toBeVisible();
  await expect(page.locator("#c-origin-name")).toHaveText("서울역광장");
  await expect(page.locator("#c-dest-name")).toHaveText("강남역");
  await expect(
    page.locator('button[data-character="sasin"]'),
  ).toHaveAttribute("aria-checked", "true");
  await expect(
    page.getByRole("radio", { name: "5분", exact: true }),
  ).toBeChecked();

  await page.fill('input[placeholder="예: 원희"]', "원희");
  await page.fill('input[placeholder="예: 지영"]', "지영");
  await page.fill('input[placeholder="예: 제주 가는 길에"]', "강남에서 만나자");
  await page.fill("textarea", "오늘 퇴근하고 강남역에서 보자!");
  await page.getByRole("button", { name: "공유 링크 만들기" }).tap();
  await expect(page.locator("#c-link-url")).toBeVisible({ timeout: 20000 });
  const link = await page.inputValue("#c-link-url");
  expect(link).toContain("#m=");

  // 직접 보기 → 공유 링크 수신(주행) 화면 그대로 재생
  await page.locator("#c-view").tap();
  await waitJourney(page, "shared");
  const shared = await state(page);
  expect(shared.realtime).toBe(true);
  expect(shared.origin).toBe("서울역광장");
  expect(shared.destination).toBe("강남역");
  expect(shared.sender).toBe("원희");
  expect(shared.recipient).toBe("지영");
  expect(shared.character).toBe("sasin");
  expect(shared.duration).toBe(300);
  await expect(page.locator("#mode-badge")).toHaveText("실시간");
  await expect(page.locator("#route-to")).toHaveText("강남역");

  // 지금 도착 보기 → 도착 편지
  await page.locator("#skip-arrival").tap();
  await expect(page.locator("#letter-title")).toBeVisible({ timeout: 15000 });
  await expect(page.locator("#letter-title")).toHaveText("강남에서 만나자");
  await expect(page.locator("#letter-route")).toContainText("서울역광장 → 강남역");
  await expect(page.locator("#letter-stats")).toContainText("5분");

  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("가운데 핀 피커: 드래그·지도 탭으로 도착지 옮기기 → 역지오코딩 주소 → 스왑 → 설정 → 경로 갱신", async ({
  browser,
}) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await page.goto("./");
  await waitPlan(page);
  await searchDestination(page, "표선해수욕장");

  const afterSearch = await state(page);
  expect(afterSearch.destination).toBe("표선해수욕장");
  expect(afterSearch.destCoord).toEqual([126.8370802, 33.3276629]);
  expect(afterSearch.distance).toBeGreaterThan(100000);
  expect(afterSearch.zoom).toBeLessThan(9);

  // 도착지 카드 탭 → 가운데 핀 피커
  await page.locator("#plan-dest").tap();
  await expect(page.locator("#pick-card")).toBeVisible();
  await expect(page.locator("#center-pin")).toBeVisible();
  await expect(page.locator("#pick-banner")).toBeVisible();
  await expect(page.locator("#pick-text")).toContainText("도착지");
  await expect
    .poll(async () => (await state(page))?.pick?.status || null, { timeout: 15000 })
    .toBe("resolved");
  await page.waitForTimeout(400);

  // 핀 끝이 지도 중심(패딩을 뺀 보이는 영역의 한가운데)에 정확히 놓인다.
  const pinBox = await page.locator("#center-pin").boundingBox();
  const enter = await state(page);
  expect(enter.view).toBe("pick");
  expect(Math.abs(pinBox.x + pinBox.width / 2 - enter.centerScreen.x)).toBeLessThan(2);
  expect(Math.abs(pinBox.y + pinBox.height - enter.centerScreen.y)).toBeLessThan(3);
  await expect(page.locator("#pick-name")).toHaveText("표선해수욕장");
  await expect(page.locator("#pick-confirm")).toContainText("이 위치로 도착지 설정");
  for (const selector of ["#pick-confirm", "#pick-swap", "#pick-cancel"]) {
    const rect = await page.locator(selector).boundingBox();
    expect(rect.height, selector).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: "test-results/shot_pick_dest.png" });

  // 지도 드래그 → 핀 위치 이동 → 400ms 뒤 역지오코딩 주소 표시
  await page.mouse.move(220, 520);
  await page.mouse.down();
  await page.mouse.move(80, 320, { steps: 12 });
  await page.mouse.up();
  await expect
    .poll(
      async () => {
        const s = await state(page);
        return s.pick?.status === "resolved" &&
          (Math.abs(s.pick.coord[0] - enter.pick.coord[0]) > 0.0005 ||
            Math.abs(s.pick.coord[1] - enter.pick.coord[1]) > 0.0005);
      },
      { timeout: 12000 },
    )
    .toBe(true);
  const dragged = await state(page);
  expect(dragged.view).toBe("pick");
  expect(dragged.pick.coord[0]).toBeCloseTo(dragged.center[0], 4);
  expect(dragged.pick.coord[1]).toBeCloseTo(dragged.center[1], 4);
  await expect(page.locator("#pick-name")).toHaveText("중구");
  await expect(page.locator("#pick-full")).toHaveText("서울특별시 중구");
  const pinBox2 = await page.locator("#center-pin").boundingBox();
  expect(Math.abs(pinBox2.x + pinBox2.width / 2 - dragged.centerScreen.x)).toBeLessThan(2);
  expect(Math.abs(pinBox2.y + pinBox2.height - dragged.centerScreen.y)).toBeLessThan(3);

  // 지도 직접 탭 → 핀 바로 이동
  await page.mouse.click(120, 260);
  await expect
    .poll(
      async () => {
        const s = await state(page);
        return s.pick?.status === "resolved" &&
          (Math.abs(s.pick.coord[0] - dragged.pick.coord[0]) > 0.0003 ||
            Math.abs(s.pick.coord[1] - dragged.pick.coord[1]) > 0.0003);
      },
      { timeout: 12000 },
    )
    .toBe(true);
  const tapped = await state(page);
  expect(tapped.pick.coord[0]).toBeCloseTo(tapped.center[0], 4);
  expect(tapped.pick.coord[1]).toBeCloseTo(tapped.center[1], 4);
  expect(tapped.pick.name.length).toBeGreaterThan(1);
  await page.screenshot({ path: "test-results/shot_pick_tapped.png" });

  // 출발지/도착지 스왑: 핀 종류와 두 지점이 함께 바뀐다.
  const beforeSwap = await state(page);
  await page.locator("#pick-swap").tap();
  await expect(page.locator("#pick-text")).toContainText("출발지");
  await expect(page.locator("#pick-confirm")).toContainText("이 위치로 출발지 설정");
  const swapped = await state(page);
  expect(swapped.pick.kind).toBe("origin");
  expect(swapped.origin).toBe("표선해수욕장");
  expect(swapped.destination).toBe("서울역광장");
  expect(swapped.pick.coord).toEqual(beforeSwap.pick.coord);
  await page.locator("#pick-swap").tap();
  await expect(page.locator("#pick-text")).toContainText("도착지");

  const beforeConfirm = await state(page);
  const pickName = beforeConfirm.pick.name;
  await page.locator("#pick-confirm").tap();
  await expect
    .poll(async () => (await state(page))?.view || null, { timeout: 5000 })
    .toBe("plan");
  await expect
    .poll(async () => (await state(page))?.routeState || null, { timeout: 25000 })
    .toBe("ready");
  await page.waitForTimeout(900);
  const confirmed = await state(page);
  expect(confirmed.destination).toBe(pickName);
  expect(confirmed.destCoord).toEqual(beforeConfirm.pick.coord);
  expect(confirmed.origin).toBe("서울역광장");
  // 새 도착지로 경로가 다시 그려진다.
  expect(confirmed.distance).not.toBe(afterSearch.distance);
  await expect(page.locator("#plan-dest-name")).toHaveText(pickName);
  await expect(page.locator("#plan-distance")).toBeVisible();
  await expect(page.locator("#plan-compose")).toBeVisible();

  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("핀 피커에서도 상단 검색바로 장소를 찾아 핀을 옮기고 도착지로 설정한다", async ({
  browser,
}) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await page.goto("./");
  await waitPlan(page);

  await page.locator("#plan-dest").tap();
  await expect(page.locator("#center-pin")).toBeVisible();
  await expect
    .poll(async () => (await state(page))?.pick?.status || null, { timeout: 15000 })
    .toBe("resolved");
  // 피커에서도 상단 검색바가 그대로 있다.
  await expect(page.locator("#plan-search-bar")).toContainText(
    "도착지를 검색해보세요",
  );
  await expect(page.locator("#pick-banner")).toBeVisible();

  await page.locator("#plan-search-bar").tap();
  await page.waitForSelector("#search-overlay");
  await page.fill('input[placeholder*="장소·주소"]', "성산일출봉");
  await expect
    .poll(async () => page.locator("#search-results .search-result").count(), {
      timeout: 15000,
    })
    .toBe(1);
  await page
    .locator("#search-results .search-result")
    .first()
    .tap();

  await expect(page.locator("#search-overlay")).toHaveCount(0);
  await expect(page.locator("#center-pin")).toBeVisible();
  await expect(page.locator("#pick-name")).toHaveText("성산일출봉");
  await page.waitForTimeout(700);
  const moved = await state(page);
  expect(moved.view).toBe("pick");
  expect(moved.pick.coord).toEqual([126.9425, 33.4581]);
  expect(moved.center[0]).toBeCloseTo(126.9425, 3);
  expect(moved.center[1]).toBeCloseTo(33.4581, 3);
  const pinBox = await page.locator("#center-pin").boundingBox();
  expect(
    Math.abs(pinBox.x + pinBox.width / 2 - moved.centerScreen.x),
  ).toBeLessThan(2);
  expect(
    Math.abs(pinBox.y + pinBox.height - moved.centerScreen.y),
  ).toBeLessThan(3);
  await expect(page.locator("#pick-confirm")).toBeEnabled();

  await page.locator("#pick-confirm").tap();
  await expect
    .poll(async () => (await state(page))?.routeState || null, { timeout: 25000 })
    .toBe("ready");
  const done = await state(page);
  expect(done.view).toBe("plan");
  expect(done.destination).toBe("성산일출봉");
  expect(done.destCoord).toEqual([126.9425, 33.4581]);
  expect(done.distance).toBeGreaterThan(100000);
  await expect(page.locator("#plan-dest-name")).toHaveText("성산일출봉");
  await expect(page.locator("#plan-compose")).toBeVisible();

  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("예시 경로 보기 → 데모 주행(재생·스크러빙·도착·다시 달리기) → 경로 다시 고르기", async ({
  browser,
}) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await page.goto("./");
  await waitPlan(page);
  await enterDemo(page);

  const initial = await state(page);
  expect(initial.context).toBe("demo");
  expect(initial.origin).toBe("서울역광장");
  expect(initial.destination).toBe("경복궁");
  expect(initial.originCoord).toEqual([126.9707, 37.5547]);
  // 이미 내 위치에서 출발하고 있으므로 '내 위치에서 출발' 칩은 보이지 않는다.
  await expect(page.locator("#my-location-chip")).toHaveCount(0);
  await expect(page.locator("#delivery-id")).toHaveCount(0);
  expect(initial.characterHeight).toBeGreaterThan(70);
  expect(initial.characterHeight).toBeLessThan(115);
  expect(initial.characterScreen.y / 844).toBeGreaterThan(0.58);
  expect(initial.characterScreen.y / 844).toBeLessThan(0.68);
  expect(initial.style).toContain("cartocdn.com/gl/positron-gl-style");
  await expect(page.locator("#demo-back")).toBeVisible();

  for (const selector of ["#play", "#overview", "#compass", "#theme-toggle"]) {
    const rect = await page.locator(selector).boundingBox();
    expect(rect.width, selector).toBeGreaterThanOrEqual(44);
    expect(rect.height, selector).toBeGreaterThanOrEqual(44);
  }

  // 재생 → 일시정지
  await page.locator("#play").tap();
  await expect
    .poll(async () => (await state(page)).traveled)
    .toBeGreaterThan(80);
  await page.locator("#play").tap();
  const paused = (await state(page)).traveled;
  await page.waitForTimeout(350);
  expect((await state(page)).traveled).toBe(paused);
  expect((await state(page)).state).toBe("paused");

  // 슬라이더(스크러빙)
  const box = await slider(page).boundingBox();
  await page.mouse.click(box.x + box.width * 0.48, box.y + box.height / 2);
  expect((await state(page)).progress).toBeGreaterThan(0.4);
  expect((await state(page)).progress).toBeLessThan(0.55);
  expect((await state(page)).state).toBe("paused");

  // 전체 경로 보기 ↔ 추격 복귀
  await page.locator("#overview").tap();
  await expect.poll(async () => (await state(page)).mode).toBe("overview");
  await page.waitForTimeout(1100);
  const overview = await state(page);
  for (const point of overview.routeScreen) {
    expect(point.y).toBeGreaterThan(190);
    expect(point.y).toBeLessThan(575);
  }
  await page.locator("#recenter").tap();
  await expect.poll(async () => (await state(page)).mode).toBe("following");
  await page.waitForTimeout(900);

  // 지도 직접 조작 → 자유 탐색 → 내 위치로(추격 복귀)
  await page.mouse.move(200, 400);
  await page.mouse.down();
  await page.mouse.move(260, 430, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).mode).toBe("free");
  await page.locator("#recenter").tap();
  await expect.poll(async () => (await state(page)).mode).toBe("following");

  // 키보드 End → 도착 편지
  await slider(page).focus();
  await page.keyboard.press("End");
  await expect(page.locator("#letter-title")).toBeVisible({ timeout: 15000 });
  expect((await state(page)).state).toBe("arrived");
  await expect(page.locator("#distance-left")).toHaveText("0m");
  await expect(page.locator("#letter-reply")).toBeVisible();
  await expect(page.locator("#letter-restart")).toBeVisible();

  // 닫고 ← 키로 되돌리기 → 이어 달리기 → 다시 도착 → 다시 달리기
  await page.locator("#close-letter").tap();
  await expect(page.locator("#letter-title")).toBeHidden();
  await slider(page).focus();
  await page.keyboard.press("ArrowLeft");
  expect((await state(page)).state).toBe("paused");
  await page.locator("#play").tap();
  await expect(page.locator("#letter-title")).toBeVisible({ timeout: 15000 });
  await page.locator("#letter-restart").tap();
  expect((await state(page)).progress).toBeLessThan(0.03);
  expect((await state(page)).state).toBe("running");
  await page.waitForTimeout(1200);
  const afterRestart = await state(page);
  expect(afterRestart.characterCalls).toBeGreaterThan(0);
  expect(afterRestart.traveled).toBeGreaterThan(20);
  await page.locator("#play").tap(); // 일시정지

  // 경로 다시 고르기 → 탐색 화면(plan) 복귀
  await page.locator("#demo-back").tap();
  await waitPlan(page);
  const back = await state(page);
  expect(back.view).toBe("plan");
  expect(back.origin).toBe("서울역광장");
  expect(back.destination).toBe("");
  await expect(page.locator("#plan-search-bar")).toBeVisible();
  await expect(page.locator("#plan-card")).toBeVisible();

  // 다시 예시 경로 보기도 동작한다.
  await enterDemo(page);
  expect((await state(page)).context).toBe("demo");

  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("편지 쓰기(TDS 바텀시트) → 링크 → 받는 사람 실시간 화면 → 도착 편지 → 답장 → 우편함", async ({
  browser,
}) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await page.goto("./");
  await waitPlan(page);
  await enterDemo(page);

  await page.locator("#compose-open").tap();
  await expect(page.locator("#c-origin-name")).toBeVisible();
  // 출발지 기본값 = 내 위치, 도착지 기본값 = 서울권 프리셋
  await expect(page.locator("#c-origin-name")).toHaveText("서울역광장");
  await expect(page.locator("#c-dest-name")).toHaveText("경복궁");

  await page.fill('input[placeholder="예: 원희"]', "원희");
  await page.fill('input[placeholder="예: 지영"]', "지영");
  await page.fill('input[placeholder="예: 제주 가는 길에"]', "제주 가는 길에");
  await page.fill("textarea", "오늘 제주도에서 만나자! 바다 보고 싶어");
  await expect(page.locator("#c-body-count")).toContainText("22 / 300");

  // 캐릭터 선택 + 3D 미리보기 캔버스
  await page.locator('button[data-character="sasin"]').tap();
  await expect(page.locator('button[data-character="sasin"]')).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.locator("#c-preview")).toBeVisible();

  // 이동 속도: 실시간 5분 (TDS SegmentedControl — 보이는 항목을 누른다)
  await page.locator(".time-picker").getByText("5분", { exact: true }).tap();
  await expect(
    page.getByRole("radio", { name: "5분", exact: true }),
  ).toBeChecked();
  await expect(page.locator(".time-detail")).toContainText("5분 뒤 도착");

  await page.getByRole("button", { name: "공유 링크 만들기" }).tap();
  await expect(page.locator("#c-link-url")).toBeVisible({ timeout: 20000 });
  const link = await page.inputValue("#c-link-url");
  expect(link).toContain("#m=");
  expect(link.length).toBeGreaterThan(80);
  await expect(page.locator("#c-link-summary")).toContainText("실시간 도착 · 5분");
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("running-messenger:mailbox:v1") || "[]").length,
    ),
  ).toBe(1);

  // 직접 보기 → 받는 사람 화면(실시간)
  await page.locator("#c-view").tap();
  await waitJourney(page, "shared");
  const shared = await state(page);
  expect(shared.realtime).toBe(true);
  expect(shared.sender).toBe("원희");
  expect(shared.recipient).toBe("지영");
  expect(shared.character).toBe("sasin");
  expect(shared.duration).toBe(300);
  await expect(page.locator("#mode-badge")).toHaveText("실시간");
  await expect(page.locator("#route-sender")).toHaveText("원희");
  await expect(page.locator("#route-recipient")).toHaveText("지영");
  await expect
    .poll(async () => (await state(page)).progress, { timeout: 10000 })
    .toBeGreaterThan(0.001);

  // 지금 도착 보기 → 도착 편지 카드
  await page.locator("#skip-arrival").tap();
  await expect(page.locator("#letter-title")).toBeVisible({ timeout: 15000 });
  await expect(page.locator("#letter-title")).toHaveText("제주 가는 길에");
  await expect(page.locator("#letter-body")).toContainText("오늘 제주도에서 만나자");
  await expect(page.locator("#letter-sender")).toHaveText("원희");
  await expect(page.locator("#letter-recipient")).toHaveText("지영");
  await expect(page.locator("#letter-route")).toContainText("서울역광장 → 경복궁");
  await expect(page.locator("#letter-stats")).toContainText("총 4.3km · 5분");

  // 나도 답장 보내기 → 보낸이/받는이·출발지/도착지 반전 + 제목 Re:
  await page.locator("#letter-reply").tap();
  await expect(page.locator("#c-origin-name")).toBeVisible();
  await expect(page.locator('input[placeholder="예: 원희"]')).toHaveValue("지영");
  await expect(page.locator('input[placeholder="예: 지영"]')).toHaveValue("원희");
  await expect(page.locator('input[placeholder="예: 제주 가는 길에"]')).toHaveValue(
    "Re: 제주 가는 길에",
  );
  await expect(page.locator("#c-origin-name")).toHaveText("경복궁");
  await expect(page.locator("#c-dest-name")).toHaveText("서울역광장");
  await page.getByRole("button", { name: "편지 쓰기 닫기" }).tap();
  await expect(page.locator("#c-origin-name")).toBeHidden();

  // 우편함: 받은 편지 1통 + 보낸 편지 1통
  await page.locator("#mailbox-open").tap();
  await expect(page.locator("#mailbox-list")).toBeVisible();
  const items = page.locator("#mailbox-list .mailbox-item");
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText("제주 가는 길에");
  await page.locator("#mailbox-close").tap();
  await expect(page.locator("#mailbox-list")).toBeHidden();

  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("편지 쓰기 속 장소 검색과 가운데 핀으로 출발지 바꾸기", async ({ browser }) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await page.goto("./");
  await waitPlan(page);
  await enterDemo(page);

  await page.locator("#compose-open").tap();
  await page.locator("#ep-dest .ep-change").tap();
  await expect(page.locator("#place-panel")).toBeVisible();
  await page.fill(
    'input[placeholder="장소 검색 (예: 서울역, 경복궁)"]',
    "광화문",
  );
  await expect
    .poll(async () => page.locator("#c-results .place-result").count(), {
      timeout: 15000,
    })
    .toBeGreaterThan(0);
  await page.locator("#c-results .place-result").first().tap();
  await expect(page.locator("#place-panel")).toBeHidden();
  await expect(page.locator("#c-dest-name")).toHaveText("광화문");

  // 출발지: 지도에서 직접 찍기 → 가운데 핀 피커(코랩 타깃 = compose)
  await page.locator("#ep-origin .ep-change").tap();
  await page.locator("#c-pick-map").tap();
  await expect(page.locator("#c-origin-name")).toBeHidden();
  await expect(page.locator("#center-pin")).toBeVisible();
  await expect
    .poll(async () => (await state(page))?.pick?.status || null, { timeout: 15000 })
    .toBe("resolved");
  await expect(page.locator("#pick-name")).toHaveText("서울역광장");
  await page.waitForTimeout(500);

  // 핀을 다른 곳으로 옮긴 뒤 설정
  const enter = await state(page);
  await page.mouse.move(200, 500);
  await page.mouse.down();
  await page.mouse.move(90, 330, { steps: 10 });
  await page.mouse.up();
  await expect
    .poll(
      async () => {
        const s = await state(page);
        return s.pick?.status === "resolved" &&
          (Math.abs(s.pick.coord[0] - enter.pick.coord[0]) > 0.0005 ||
            Math.abs(s.pick.coord[1] - enter.pick.coord[1]) > 0.0005);
      },
      { timeout: 12000 },
    )
    .toBe(true);
  await expect(page.locator("#pick-name")).not.toHaveText("서울역광장");
  const moved = await state(page);
  await page.locator("#pick-confirm").tap();

  // 편지 쓰기 시트로 돌아오고 출발지가 바뀌었다.
  await expect(page.locator("#c-origin-name")).toBeVisible({ timeout: 8000 });
  await expect(page.locator("#c-origin-name")).toHaveText(moved.pick.name);
  await expect(page.locator("#c-dest-name")).toHaveText("광화문");

  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("위치 권한 거부: 지도 중심에서 출발지·도착지 고르기 + 예시 경로 + 내 위치로 출발하기", async ({
  browser,
}) => {
  const context = await mobileContext(browser, {
    geo: null,
    initScript: () => {
      const error = { code: 1, message: "User denied Geolocation" };
      navigator.geolocation.getCurrentPosition = (_ok, fail) =>
        setTimeout(() => fail?.(error), 20);
    },
  });
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await page.goto("./");
  await waitPlan(page);
  await page.waitForTimeout(300);

  const denied = await state(page);
  expect(denied.locState).toBe("denied");
  expect(denied.origin).toBe("");
  expect(denied.originCoord).toBeNull();
  expect(denied.destination).toBe("");
  // 권한이 없어도 지도는 기본 중심(다율동)에서 자유롭게 고를 수 있다.
  expect(denied.center[0]).toBeCloseTo(126.7324, 3);
  expect(denied.center[1]).toBeCloseTo(37.7423, 3);
  await expect(page.locator("#plan-origin-name")).toHaveText("출발지를 정해주세요");
  await expect(page.locator("#plan-dest-name")).toHaveText("도착지를 골라주세요");

  // 예시 경로 보기 → 다율동 우리 집 → 운정중앙역 저장 경로
  await enterDemo(page);
  const fallback = await state(page);
  expect(fallback.origin).toBe("다율동 우리 집");
  expect(fallback.destination).toBe("운정중앙역");
  expect(fallback.originCoord).toEqual([126.7324, 37.7423]);
  expect(Math.round(fallback.distance)).toBe(4228);
  await expect(page.locator("#my-location-chip")).toHaveText("내 위치로 출발하기");
  await page.locator("#my-location-chip").tap();
  await expect(
    page.getByText("위치 권한이 꺼져 있어요").first(),
  ).toBeVisible({ timeout: 15000 });
  expect((await state(page)).locState).toBe("denied");

  // 경로 다시 고르기 → 검색으로 도착지를 고르면 지도 가운데가 출발지가 된다.
  await page.locator("#demo-back").tap();
  await waitPlan(page);
  await searchDestination(page, "강남역");
  const routed = await state(page);
  expect(routed.locState).toBe("denied");
  expect(routed.origin).toBe("다율동");
  expect(routed.originCoord[0]).toBeCloseTo(126.7324, 2);
  expect(routed.destination).toBe("강남역");
  expect(routed.distance).toBeGreaterThan(10000);

  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("제주 좌표: 내 위치가 출발지로 자동 반영되고 장거리 주행은 넓은 시점으로 달린다", async ({
  browser,
}) => {
  const context = await mobileContext(browser, { geo: JEJU });
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await page.goto("./");
  await waitPlan(page);

  const plan = await state(page);
  expect(plan.locState).toBe("ok");
  expect(plan.originCoord).toEqual([126.5031, 33.5178]);
  expect(plan.origin).toBe("용담삼동");
  expect(plan.center[0]).toBeCloseTo(126.5031, 3);
  expect(plan.center[1]).toBeCloseTo(33.5178, 3);
  await expect(page.locator("#plan-origin-name")).toHaveText("용담삼동");

  await enterDemo(page);
  const jeju = await state(page);
  expect(jeju.locState).toBe("ok");
  expect(jeju.originCoord).toEqual([126.5031, 33.5178]);
  expect(jeju.origin).not.toBe("다율동 우리 집");
  expect(jeju.origin.length).toBeGreaterThan(1);
  expect(jeju.destination).toBe("운정중앙역");
  expect(jeju.distance).toBeGreaterThan(200000);
  expect(jeju.routePoints).toBeGreaterThan(100);
  expect(jeju.zoom).toBeLessThan(12);
  expect(jeju.characterHeight).toBeGreaterThan(18);
  await expect(page.locator("#route-from")).toHaveText(jeju.origin);
  await expect(page.locator("#my-location-chip")).toHaveCount(0);

  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("지도 테마 전환: 탐색·피커·주행 모두 라이트 Positron ↔ 다크 Dark Matter", async ({
  browser,
}) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await page.goto("./");
  await waitPlan(page);
  expect((await state(page)).theme).toBe("light");

  await page.locator("#theme-toggle").tap();
  await expect.poll(async () => (await state(page)).theme).toBe("dark");
  await expect
    .poll(async () => (await state(page)).style)
    .toContain("dark-matter-gl-style");
  await expect
    .poll(async () => (await state(page)).loaded, { timeout: 20000 })
    .toBe(true);
  await page.waitForTimeout(600);
  expect(await state(page)).toMatchObject({ theme: "dark", loaded: true });

  // 피커도 다크 유지
  await page.locator("#plan-dest").tap();
  await expect(page.locator("#center-pin")).toBeVisible();
  await expect
    .poll(async () => (await state(page))?.pick?.status || null, { timeout: 15000 })
    .toBe("resolved");
  expect((await state(page)).theme).toBe("dark");
  await page.locator("#pick-cancel").tap();
  await expect.poll(async () => (await state(page)).view).toBe("plan");

  // 예시 경로(주행)도 다크로 이어진다
  await page.locator("#demo-route").tap();
  await expect
    .poll(async () => (await state(page))?.view || null, { timeout: 60000 })
    .toBe("journey");
  await expect
    .poll(async () => (await state(page))?.characterFrames || 0, { timeout: 30000 })
    .toBeGreaterThan(3);
  await expect
    .poll(async () => (await state(page)).loaded, { timeout: 20000 })
    .toBe(true);
  expect((await state(page)).theme).toBe("dark");

  // 주행에서 라이트로 전환
  await page.locator("#theme-toggle").tap();
  await expect.poll(async () => (await state(page)).theme).toBe("light");
  await expect
    .poll(async () => (await state(page)).style)
    .toContain("positron-gl-style");
  await expect
    .poll(async () => (await state(page)).loaded, { timeout: 20000 })
    .toBe(true);

  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("잘못된 편지 링크는 안전한 안내를 보여주고 기본(경로 정하기) 화면으로 돌아간다", async ({
  browser,
}) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  const { errors } = watch(page);
  await page.goto("./#m=%%%broken-link");
  await expect(page.locator("#link-error")).toBeVisible({ timeout: 20000 });
  await expect(page.locator("#link-error-message")).not.toBeEmpty();
  await page.getByRole("button", { name: "기본 화면으로 돌아가기" }).tap();
  await expect
    .poll(
      async () => {
        try {
          const s = await state(page);
          return s?.view === "plan" && s?.loaded ? "plan" : null;
        } catch {
          return null; // 새로고침 중에는 실행 컨텍스트가 잠시 사라진다.
        }
      },
      { timeout: 60000 },
    )
    .toBe("plan");
  expect(errors).toEqual([]);
  await context.close();
});

test("모션 줄이기에서도 탐색·핀 설정과 주행 스크러빙·전체 경로가 동작한다", async ({
  browser,
}) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { errors, local404 } = watch(page);
  await page.goto("./");
  await waitPlan(page);

  await page.locator("#plan-dest").tap();
  await expect
    .poll(async () => (await state(page))?.pick?.status || null, { timeout: 15000 })
    .toBe("resolved");
  // 핀을 지도 탭으로 옮겨 출발지와 다른 곳을 도착지로 정한다.
  const pickStart = await state(page);
  await page.mouse.click(120, 260);
  await expect
    .poll(
      async () => {
        const s = await state(page);
        return (
          s.pick?.status === "resolved" &&
          (Math.abs(s.pick.coord[0] - pickStart.pick.coord[0]) > 0.0003 ||
            Math.abs(s.pick.coord[1] - pickStart.pick.coord[1]) > 0.0003)
        );
      },
      { timeout: 12000 },
    )
    .toBe(true);
  await page.locator("#pick-confirm").tap();
  await expect.poll(async () => (await state(page)).view).toBe("plan");
  await expect
    .poll(async () => (await state(page))?.routeState || null, { timeout: 25000 })
    .toBe("ready");

  await enterDemo(page);
  await slider(page).focus();
  await page.keyboard.press("ArrowRight");
  expect((await state(page)).progress).toBeCloseTo(0.001, 5);
  await page.locator("#overview").tap();
  await expect.poll(async () => (await state(page)).mode).toBe("overview");
  await page.locator("#recenter").tap();
  await expect.poll(async () => (await state(page)).mode).toBe("following");
  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("Carto 스타일 연결 실패 시 OpenFreeMap 폴백과 출처 표기 (탐색 지도 + 주행)", async ({
  browser,
}) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  await page.route(
    "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
    (route) => route.abort(),
  );
  const { errors, local404 } = watch(page);
  await page.goto("./");
  await waitPlan(page);

  expect((await state(page)).style).toContain("openfreemap.org");
  await expect(page.locator(".map-credit")).toContainText("OpenFreeMap");

  await enterDemo(page);
  expect((await state(page)).style).toContain("openfreemap.org");
  await expect(page.locator(".map-credit")).toContainText("OpenFreeMap");
  expect((await state(page)).characterCalls).toBeGreaterThan(0);
  // 일부러 막은 Carto 스타일 요청의 ERR_FAILED 콘솔 로그만 빼고 오류가 없어야 한다.
  expect(errors.filter((text) => !text.includes("ERR_FAILED"))).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("375×667 소형 화면: 탐색 카드·검색·핀 피커가 넘치지 않고 핀이 지도 중심에 맞는다", async ({
  browser,
}) => {
  const context = await mobileContext(browser, {
    viewport: { width: 375, height: 667 },
  });
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await page.goto("./");
  await waitPlan(page);
  await page.waitForTimeout(400);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);

  await searchDestination(page, "강남역");
  const plan = await state(page);
  const cardBox = await page.locator("#plan-card").boundingBox();
  const topBox = await page.locator(".plan-top").boundingBox();
  // 카드가 화면 안에 들어오고, 검색바와 카드 사이에 지도가 보인다.
  expect(cardBox.y + cardBox.height).toBeLessThanOrEqual(667 + 1);
  expect(cardBox.y - (topBox.y + topBox.height)).toBeGreaterThan(120);
  expect(
    await page.evaluate(() => {
      const card = document.querySelector("#plan-card");
      return card.scrollWidth <= card.clientWidth + 1;
    }),
  ).toBe(true);
  const composeBox = await page.locator("#plan-compose").boundingBox();
  expect(composeBox.height).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: "test-results/shot_se_plan.png" });

  // 검색 오버레이가 화면 폭을 넘지 않는다.
  await page.locator("#plan-search-bar").tap();
  await page.waitForSelector("#search-overlay");
  expect(
    await page.evaluate(() => {
      const overlay = document.querySelector("#search-overlay");
      return overlay.scrollWidth <= window.innerWidth + 1;
    }),
  ).toBe(true);
  await page.locator("#search-back").tap();
  await expect(page.locator("#search-overlay")).toHaveCount(0);

  // 핀 피커
  await page.locator("#plan-dest").tap();
  await expect
    .poll(async () => (await state(page))?.pick?.status || null, { timeout: 15000 })
    .toBe("resolved");
  await page.waitForTimeout(400);
  const pick = await state(page);
  const pinBox = await page.locator("#center-pin").boundingBox();
  expect(Math.abs(pinBox.x + pinBox.width / 2 - pick.centerScreen.x)).toBeLessThan(2);
  expect(Math.abs(pinBox.y + pinBox.height - pick.centerScreen.y)).toBeLessThan(3);
  const pickCard = await page.locator("#pick-card").boundingBox();
  expect(pickCard.y).toBeGreaterThan(pinBox.y + pinBox.height);
  expect(pickCard.y + pickCard.height).toBeLessThanOrEqual(667 + 1);
  await page.screenshot({ path: "test-results/shot_se_pick.png" });

  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("다크 모드 HUD: 탐색 카드·피커 카드도 어두운 토큰으로 통일된다", async ({
  browser,
}) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await page.goto("./");
  await waitPlan(page);
  await page.locator("#theme-toggle").tap();
  await expect
    .poll(async () => {
      const s = await state(page);
      return s.theme === "dark" && s.loaded;
    }, { timeout: 20000 })
    .toBe(true);
  await searchDestination(page, "강남역");

  const colors = await page.evaluate(() => {
    const parse = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
    const lum = ([r, g, b]) => {
      const f = (v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const contrast = (a, b) => {
      const [l1, l2] = [lum(parse(a)), lum(parse(b))].sort((x, y) => y - x);
      return (l1 + 0.05) / (l2 + 0.05);
    };
    const card = getComputedStyle(document.querySelector("#plan-card"));
    const name = getComputedStyle(document.querySelector("#plan-origin-name"));
    const hint = getComputedStyle(document.querySelector(".demo-route"));
    return {
      cardBg: card.backgroundColor,
      nameColor: name.color,
      hintColor: hint.color,
      nameContrast: contrast(name.color, card.backgroundColor),
      hintContrast: contrast(hint.color, card.backgroundColor),
    };
  });
  const bg = colors.cardBg.match(/[\d.]+/g).map(Number);
  expect(bg[0]).toBeLessThan(60); // 어두운 카드
  expect(colors.nameContrast).toBeGreaterThan(4.2);
  expect(colors.hintContrast).toBeGreaterThan(4.2);
  await page.screenshot({ path: "test-results/shot_dark_plan.png" });

  await page.locator("#plan-dest").tap();
  await expect
    .poll(async () => (await state(page))?.pick?.status || null, { timeout: 15000 })
    .toBe("resolved");
  const pickBg = await page.evaluate(
    () => getComputedStyle(document.querySelector("#pick-card")).backgroundColor,
  );
  expect(Number(pickBg.match(/[\d.]+/g)[0])).toBeLessThan(60);
  await page.screenshot({ path: "test-results/shot_dark_pick.png" });

  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("데스크톱 1280×720: 탐색 지도·카드 폭·반응형 HUD", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    locale: "ko-KR",
    geolocation: SEOUL,
    permissions: ["geolocation"],
    hasTouch: true,
  });
  await stubNominatim(context);
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await page.goto("./");
  await waitPlan(page);

  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
  const initial = await state(page);
  expect(initial.origin).toBe("서울역광장");
  await expect(page.locator("#plan-card")).toBeVisible();
  const cardBox = await page.locator("#plan-card").boundingBox();
  expect(cardBox.width).toBeLessThanOrEqual(520);
  await searchDestination(page, "강남역");
  await expect(page.locator("#plan-compose")).toBeVisible();

  await enterDemo(page);
  expect((await state(page)).characterHeight).toBeGreaterThan(70);
  await page.locator("#play").click();
  await expect
    .poll(async () => (await state(page)).traveled)
    .toBeGreaterThan(120);
  await page.locator("#overview").click();
  await expect.poll(async () => (await state(page)).mode).toBe("overview");
  await page.locator("#overview").click();
  await expect.poll(async () => (await state(page)).mode).toBe("following");

  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("편지 쓰기 검증 오류가 스크롤 없이 보이고 속도 선택은 한 줄로 고르게 들어간다", async ({
  browser,
}) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await page.goto("./");
  await waitPlan(page);
  await enterDemo(page);

  await page.locator("#compose-open").tap();
  await expect(page.locator("#c-origin-name")).toBeVisible();
  await page.getByRole("button", { name: "공유 링크 만들기" }).tap();
  await expect(page.locator("#compose-error")).toHaveText(
    "보내는 사람 이름을 적어주세요.",
  );
  await expect(page.locator("#compose-error")).toBeInViewport();

  // 이동 속도 5개 항목이 줄바꿈 없이 같은 너비로 한 줄에 들어간다.
  const items = await page.locator(".time-picker label").evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      const text = el.querySelector("[role=text]")?.getBoundingClientRect();
      return {
        width: r.width,
        height: r.height,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        textWidth: text?.width || 0,
      };
    }),
  );
  expect(items.length).toBe(5);
  for (const item of items) {
    expect(item.height).toBeLessThan(44);
    expect(item.scrollWidth).toBeLessThanOrEqual(item.clientWidth);
    expect(item.textWidth).toBeLessThanOrEqual(item.width);
  }
  expect(
    Math.max(...items.map((i) => i.width)) - Math.min(...items.map((i) => i.width)),
  ).toBeLessThan(1);
  const row = await page
    .locator(".time-picker label")
    .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(new Set(row).size).toBe(1);

  // 본문 입력칸 좌우 패딩이 제목 입력칸과 정렬된다.
  const align = await page.evaluate(() => {
    const title = document
      .querySelector('input[placeholder="예: 제주 가는 길에"]')
      .getBoundingClientRect();
    const sub = document.querySelector(".compose-body .sheet-sub").getBoundingClientRect();
    const ep = document.querySelector(".endpoint-card").getBoundingClientRect();
    return { titleLeft: title.left, subLeft: sub.left, epLeft: ep.left };
  });
  expect(align.epLeft).toBeGreaterThanOrEqual(30);
  expect(Math.abs(align.epLeft - 34)).toBeLessThan(2);
  expect(Math.abs(align.subLeft - 34)).toBeLessThan(2);

  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("우편함 편지 삭제와 토스트 자동 닫힘", async ({ browser }) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await page.goto("./");
  await waitPlan(page);
  await enterDemo(page);

  await page.evaluate(() => {
    const list = [0, 1, 2].map((i) => ({
      id: `sent-${i}`,
      direction: i % 2 ? "received" : "sent",
      at: Date.now() - i * 1000,
      sender: "원희",
      recipient: "지영",
      origin: "서울역광장",
      dest: "경복궁",
      title: `지울 편지 ${i}`,
      url: `#m=abc${i}`,
    }));
    localStorage.setItem("running-messenger:mailbox:v1", JSON.stringify(list));
  });
  await page.locator("#mailbox-open").tap();
  await expect(page.locator("#mailbox-list .mailbox-item")).toHaveCount(3);
  const deleteButtons = page.locator("#mailbox-list .mailbox-delete");
  const delBox = await deleteButtons.first().boundingBox();
  expect(delBox.width).toBeGreaterThanOrEqual(44);
  expect(delBox.height).toBeGreaterThanOrEqual(44);
  await deleteButtons.first().tap();
  await expect(page.locator("#mailbox-list .mailbox-item")).toHaveCount(2);
  await expect(page.locator("#mailbox-list")).not.toContainText("지울 편지 0");
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("running-messenger:mailbox:v1") || "[]").length,
    ),
  ).toBe(2);
  await page.locator("#mailbox-close").tap();
  await expect(page.locator("#mailbox-list")).toBeHidden();

  // 토스트는 잠시 뒤 스스로 닫힌다.
  await page.locator("#recenter").tap();
  const toast = page
    .locator('#tds-mobile-portal-container div[aria-live="polite"]')
    .filter({ hasText: "전령의 발걸음을 따라갑니다" })
    .first();
  await expect(toast).toBeVisible();
  const toastBox = await toast.boundingBox();
  expect(toastBox).toBeTruthy();
  // 하단 바(진행 정보)를 가리지 않는다.
  const barBox = await page.locator(".bottom-bar").boundingBox();
  expect(toastBox.y + toastBox.height).toBeLessThanOrEqual(barBox.y);
  await expect(toast).toHaveCount(0, { timeout: 6000 });

  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("v5.1 편지 여정: 상황 템플릿·인장·예상 도착 → 공유 미리보기·안내 → 받는 사람 도착 예정 → 최근 보낸 곳", async ({
  browser,
}) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await page.goto("./");
  await waitPlan(page);
  await searchDestination(page, "강남역");

  // 계획 카드: 미리보기/실시간 도착 예정 안내
  await expect(page.locator("#plan-eta")).toContainText("바로 보기");
  await expect(page.locator("#plan-eta")).toContainText("45초");
  await page.locator('button[data-time-mode="rt5"]').tap();
  await expect(page.locator("#plan-eta")).toContainText("실시간 도착");
  await expect(page.locator("#plan-eta")).toContainText("지금 보내면");
  await expect(page.locator("#plan-eta")).toContainText("도착");

  // 편지 쓰기: 한 줄 상황 템플릿 → 제목·본문 채움
  await page.locator("#plan-compose").tap();
  await expect(page.locator("#c-origin-name")).toBeVisible();
  await expect(page.locator("#c-templates .template-chip")).toHaveCount(7);
  await page.locator('button[data-template="thanks"]').tap();
  await expect(page.locator('input[placeholder="예: 제주 가는 길에"]')).toHaveValue(
    "항상 고마워",
  );
  await expect(page.locator("textarea")).toHaveValue(/말로는 잘 못 했는데/);
  await expect(page.locator("#c-body-count")).toContainText("/ 300");
  await page.fill('input[placeholder="예: 원희"]', "원희");
  await page.fill('input[placeholder="예: 지영"]', "지영");

  // 봉투 인장 선택 + 속도 아래 예상 도착 시각
  await page.locator('button[data-seal="star"]').tap();
  await expect(page.locator('button[data-seal="star"]')).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.locator(".time-detail")).toContainText("5분 뒤 도착");
  await expect(page.locator("#c-eta")).toContainText("지금 보내면");
  await expect(page.locator("#c-eta")).toContainText("도착해요");

  // 공유 시트: 미리보기 카드·링크 만료/프라이버시 안내·한 번에 복사
  await page.getByRole("button", { name: "공유 링크 만들기" }).tap();
  await expect(page.locator("#c-link-url")).toBeVisible({ timeout: 20000 });
  await expect(page.locator("#c-share-headline")).toHaveText(
    "원희님이 지영님에게 보낸 편지가 달려갑니다",
  );
  await expect(page.locator("#c-share-meta")).toHaveText(
    "서울역광장 → 강남역 · 5분 뒤 도착",
  );
  await expect(page.locator("#c-link-notice")).toContainText(
    "서버가 아닌 링크 안에 담겨",
  );
  await expect(page.locator("#c-link-notice")).toContainText("만료 기간이 없어요");
  await expect(page.locator("#c-link-notice")).toContainText("5분 뒤 도착해요");
  await page.locator("#c-copy-message").tap();
  await expect(page.locator("#c-copy-message")).toContainText("복사됐어요");

  // 받는 사람 화면: 도착 예정 시간·남은 거리 안내
  await page.locator("#c-view").tap();
  await waitJourney(page, "shared");
  await expect(page.locator("#recipient-eta")).toContainText("뒤 도착");
  await expect(page.locator("#recipient-eta")).toContainText("남음");

  // 도착 편지: 선택한 인장이 봉투에 찍힌다
  await page.locator("#skip-arrival").tap();
  await expect(page.locator("#letter-title")).toBeVisible({ timeout: 15000 });
  await expect(page.locator("#letter-title")).toHaveText("항상 고마워");
  await expect(page.locator("#letter-seal")).toHaveText("★");

  // 답장: 인장 유지 + 보낸이/받는이 반전
  await page.locator("#letter-reply").tap();
  await expect(page.locator("#c-origin-name")).toBeVisible();
  await expect(page.locator('input[placeholder="예: 원희"]')).toHaveValue("지영");
  await expect(page.locator('input[placeholder="예: 지영"]')).toHaveValue("원희");
  await expect(page.locator('input[placeholder="예: 제주 가는 길에"]')).toHaveValue(
    "Re: 항상 고마워",
  );
  await expect(page.locator('button[data-seal="star"]')).toHaveAttribute(
    "aria-checked",
    "true",
  );

  // 경로 정하기로 돌아오면 최근 보낸 곳에서 한 번에 다시 고른다
  await page.goto("./");
  await waitPlan(page);
  await page.waitForTimeout(400);
  const recents = page.locator("#plan-recents .recent-chip");
  await expect(recents).toHaveCount(1);
  await expect(recents.first()).toContainText("강남역");
  await recents.first().tap();
  await expect
    .poll(async () => (await state(page))?.routeState || null, { timeout: 25000 })
    .toBe("ready");
  expect((await state(page)).destination).toBe("강남역");

  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("v5.1 우편함: 보낸/받은 편지 탭과 다시 보내기·답장 동선", async ({ browser }) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await page.goto("./");
  await waitPlan(page);
  await searchDestination(page, "강남역");

  await page.locator("#plan-compose").tap();
  await expect(page.locator("#c-origin-name")).toBeVisible();
  await page.fill('input[placeholder="예: 원희"]', "원희");
  await page.fill('input[placeholder="예: 지영"]', "지영");
  await page.fill('input[placeholder="예: 제주 가는 길에"]', "제주 가는 길에");
  await page.fill("textarea", "오늘 제주도에서 만나자! 바다 보고 싶어");
  await page.locator('button[data-seal="flower"]').tap();
  await page.locator(".time-picker").getByText("5분", { exact: true }).tap();
  await page.getByRole("button", { name: "공유 링크 만들기" }).tap();
  await expect(page.locator("#c-link-url")).toBeVisible({ timeout: 20000 });
  await page.locator("#c-view").tap();
  await waitJourney(page, "shared");

  // 편지 닫고 우편함 열기 (보낸 1 · 받은 1)
  await page.locator("#skip-arrival").tap();
  await expect(page.locator("#letter-title")).toBeVisible({ timeout: 15000 });
  await page.locator("#close-letter").tap();
  await expect(page.locator("#close-letter")).toBeHidden();
  await page.locator("#mailbox-open").tap();
  await expect(page.locator("#mailbox-list .mailbox-item")).toHaveCount(2);
  await expect(page.locator('[data-mailbox-filter="all"]')).toContainText(/전체\s*2/);
  await expect(page.locator('[data-mailbox-filter="sent"]')).toContainText(
    /보낸 편지\s*1/,
  );
  await expect(page.locator('[data-mailbox-filter="received"]')).toContainText(
    /받은 편지\s*1/,
  );

  // 보낸 편지 탭 → 다시 보내기: 본문·인장 그대로 새 편지 쓰기로
  await page.locator('[data-mailbox-filter="sent"]').tap();
  await expect(page.locator("#mailbox-list .mailbox-item")).toHaveCount(1);
  await expect(page.locator("#mailbox-list .mailbox-item").first()).toContainText(
    "보냄",
  );
  await page.locator("#mailbox-list .mailbox-resend").first().tap();
  await expect(page.locator("#c-origin-name")).toBeVisible({ timeout: 8000 });
  await expect(page.locator('input[placeholder="예: 제주 가는 길에"]')).toHaveValue(
    "제주 가는 길에",
  );
  await expect(page.locator("textarea")).toHaveValue(
    "오늘 제주도에서 만나자! 바다 보고 싶어",
  );
  await expect(page.locator('button[data-seal="flower"]')).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.getByRole("button", { name: "편지 쓰기 닫기" }).tap();
  await expect(page.locator("#c-origin-name")).toBeHidden();

  // 받은 편지 탭 → 답장 쓰기: 보낸이/받는이·경로 반전, 제목 Re:
  await page.locator("#mailbox-open").tap();
  await page.locator('[data-mailbox-filter="received"]').tap();
  await expect(page.locator("#mailbox-list .mailbox-item")).toHaveCount(1);
  await page.locator("#mailbox-list .mailbox-resend").first().tap();
  await expect(page.locator("#c-origin-name")).toBeVisible({ timeout: 8000 });
  await expect(page.locator('input[placeholder="예: 원희"]')).toHaveValue("지영");
  await expect(page.locator('input[placeholder="예: 지영"]')).toHaveValue("원희");
  await expect(page.locator('input[placeholder="예: 제주 가는 길에"]')).toHaveValue(
    "Re: 제주 가는 길에",
  );
  await page.getByRole("button", { name: "편지 쓰기 닫기" }).tap();

  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});
