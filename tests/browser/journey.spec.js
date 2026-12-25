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

async function mobileContext(browser, { geo = SEOUL, initScript } = {}) {
  const context = await browser.newContext({
    ...MOBILE,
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
      let payload = { name: "", address: { quarter: "중구" } };
      if (
        Math.abs(lat - SEOUL.latitude) < 0.00005 &&
        Math.abs(lon - SEOUL.longitude) < 0.00005
      )
        payload = { name: "서울역광장", address: { quarter: "봉래동2가" } };
      else if (
        Math.abs(lat - JEJU.latitude) < 0.0005 &&
        Math.abs(lon - JEJU.longitude) < 0.0005
      )
        payload = { name: "용담삼동", address: { quarter: "용담삼동" } };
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
      const results = q.includes("광화문")
        ? [
            {
              name: "광화문",
              display_name: "광화문, 종로구, 서울특별시",
              lon: "126.9769",
              lat: "37.5759",
            },
          ]
        : [];
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify(results),
      });
      return;
    }
    await route.fulfill({ contentType: "application/json", body: "{}" });
  });
}

async function loaded(page) {
  await page.goto("./");
  await expect
    .poll(async () => (await state(page))?.state || null, { timeout: 60000 })
    .toBeTruthy();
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

const slider = (page) => page.locator('#app input[type="range"]');

test("모바일 390×844: 실제 위치 자동 반영·실지도·3D 전령·재생·스크러빙·도착·다시 달리기", async ({
  browser,
}) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await loaded(page);

  // 내 위치(서울역 좌표) → 출발지 자동 세팅 + 역지오코딩 + 서울권 도착지
  const initial = await state(page);
  expect(initial.context).toBe("demo");
  expect(initial.locState).toBe("ok");
  expect(initial.origin).toBe("서울역광장");
  expect(initial.destination).toBe("경복궁");
  expect(initial.originCoord).toEqual([126.9707, 37.5547]);
  // 이미 내 위치에서 출발하고 있으므로 '내 위치에서 출발' 칩은 보이지 않는다.
  await expect(page.locator("#my-location-chip")).toHaveCount(0);
  // 데모 편지에는 영어 장식 번호(DELIVERY 001)를 남기지 않는다.
  await expect(page.locator("#delivery-id")).toHaveCount(0);
  expect(initial.characterHeight).toBeGreaterThan(70);
  expect(initial.characterHeight).toBeLessThan(115);
  expect(initial.characterScreen.y / 844).toBeGreaterThan(0.58);
  expect(initial.characterScreen.y / 844).toBeLessThan(0.68);
  expect(initial.style).toContain("cartocdn.com/gl/positron-gl-style");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);

  // 주요 조작 버튼 터치 크기
  for (const selector of ["#play", "#overview", "#compass", "#theme-toggle"]) {
    const rect = await page.locator(selector).boundingBox();
    expect(rect.width, selector).toBeGreaterThanOrEqual(44);
    expect(rect.height, selector).toBeGreaterThanOrEqual(44);
  }
  for (const selector of ["#recenter", "#compose-open", "#mailbox-open"]) {
    const rect = await page.locator(selector).boundingBox();
    expect(rect.height, selector).toBeGreaterThanOrEqual(32);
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
  await page.mouse.click(
    box.x + box.width * 0.48,
    box.y + box.height / 2,
  );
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

  // 닫고 ← 키로 되돌리기 → 이어 달리기 → 다시 도착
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
  await loaded(page);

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
  await expect
    .poll(async () => (await stateSafe(page))?.context || null, {
      timeout: 60000,
    })
    .toBe("shared");
  await expect
    .poll(async () => (await stateSafe(page))?.state || null)
    .toBeTruthy();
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

test("장소 검색과 지도에서 직접 찍기로 출발지·도착지 바꾸기", async ({
  browser,
}) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await loaded(page);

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
  await expect(page.locator("#c-dest-name")).not.toHaveText("경복궁");

  // 출발지: 지도에서 직접 찍기
  await page.locator("#ep-origin .ep-change").tap();
  await page.locator("#c-pick-map").tap();
  await expect(page.locator("#pick-banner")).toBeVisible();
  await expect(page.locator("#pick-text")).toContainText("출발지");
  // 바텀시트와 딤이 완전히 닫힌 뒤에 지도를 누른다.
  await expect(page.locator("#c-origin-name")).toBeHidden();
  await page.waitForTimeout(400);
  await page.mouse.click(90, 300);
  await expect(page.locator("#c-origin-name")).toBeVisible({ timeout: 20000 });
  await expect(page.locator("#c-origin-name")).not.toHaveText("서울역광장");

  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("위치 권한 거부 시 프리셋 경로로 폴백하고 다시 요청할 수 있다", async ({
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
  await loaded(page);

  const fallback = await state(page);
  expect(fallback.locState).toBe("denied");
  expect(fallback.origin).toBe("다율동 우리 집");
  expect(fallback.destination).toBe("운정중앙역");
  expect(fallback.routePoints).toBe(60);
  expect(Math.round(fallback.distance)).toBe(4228);
  await expect(page.locator("#my-location-chip")).toHaveText("내 위치로 출발하기");

  await page.locator("#my-location-chip").tap();
  await expect(
    page.getByText("위치 권한이 꺼져 있어요").first(),
  ).toBeVisible({ timeout: 15000 });
  expect((await state(page)).locState).toBe("denied");

  expect(errors).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("제주 좌표: 내 위치가 출발지로 자동 반영되고 장거리 경로를 넓은 시점으로 달린다", async ({
  browser,
}) => {
  const context = await mobileContext(browser, { geo: JEJU });
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await loaded(page);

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

test("지도 테마 전환: 라이트 Positron ↔ 다크 Dark Matter", async ({
  browser,
}) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await loaded(page);
  expect((await state(page)).theme).toBe("light");

  await page.locator("#theme-toggle").tap();
  await expect.poll(async () => (await state(page)).theme).toBe("dark");
  await expect
    .poll(async () => (await state(page)).style)
    .toContain("dark-matter-gl-style");
  await expect
    .poll(async () => (await state(page)).loaded, { timeout: 20000 })
    .toBe(true);
  await expect
    .poll(async () => (await state(page)).characterFrames, { timeout: 20000 })
    .toBeGreaterThan(3);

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

test("잘못된 편지 링크는 안전한 안내를 보여주고 기본 데모로 돌아간다", async ({
  browser,
}) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  const { errors } = watch(page);
  await page.goto("./#m=%%%broken-link");
  await expect(page.locator("#link-error")).toBeVisible({ timeout: 20000 });
  await expect(page.locator("#link-error-message")).not.toBeEmpty();
  await page.getByRole("button", { name: "기본 데모로 돌아가기" }).tap();
  await expect
    .poll(
      async () => {
        try {
          return (await state(page))?.state || null;
        } catch {
          return null; // 새로고침 중에는 실행 컨텍스트가 잠시 사라진다.
        }
      },
      { timeout: 60000 },
    )
    .toBeTruthy();
  expect((await state(page)).context).toBe("demo");
  expect(errors).toEqual([]);
  await context.close();
});

test("모션 줄이기에서도 지도·키보드 스크러빙이 동작한다", async ({
  browser,
}) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { errors, local404 } = watch(page);
  await loaded(page);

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

test("Carto 스타일 연결 실패 시 OpenFreeMap 폴백과 출처 표기", async ({
  browser,
}) => {
  const context = await mobileContext(browser);
  const page = await context.newPage();
  await page.route(
    "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
    (route) => route.abort(),
  );
  const { errors, local404 } = watch(page);
  await loaded(page);

  expect((await state(page)).style).toContain("openfreemap.org");
  await expect(page.locator(".map-credit")).toContainText("OpenFreeMap");
  expect((await state(page)).characterCalls).toBeGreaterThan(0);
  // 일부러 막은 Carto 스타일 요청의 ERR_FAILED 콘솔 로그만 빼고 오류가 없어야 한다.
  expect(errors.filter((text) => !text.includes("ERR_FAILED"))).toEqual([]);
  expect(local404).toEqual([]);
  await context.close();
});

test("경로 파일도 위치도 없으면 안전한 오류 화면을 보여준다", async ({
  browser,
}) => {
  const context = await mobileContext(browser, {
    geo: null,
    initScript: () => {
      const error = { code: 1, message: "User denied Geolocation" };
      navigator.geolocation.getCurrentPosition = (_ok, fail) =>
        setTimeout(() => fail?.(error), 10);
    },
  });
  const page = await context.newPage();
  await page.route("**/data/osrm-response.json", (route) =>
    route.fulfill({ status: 503, body: "offline" }),
  );
  await page.goto("./");
  await expect(page.locator("#error-panel")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#error-message")).toContainText("저장한 경로");
  await context.close();
});

test("데스크톱 1280×720: 실지도·3D 전령과 반응형 HUD", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    locale: "ko-KR",
    geolocation: SEOUL,
    permissions: ["geolocation"],
  });
  await stubNominatim(context);
  const page = await context.newPage();
  const { errors, local404 } = watch(page);
  await loaded(page);

  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const initial = await state(page);
  expect(initial.origin).toBe("서울역광장");
  expect(initial.characterHeight).toBeGreaterThan(70);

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
  await loaded(page);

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
  expect(Math.max(...items.map((i) => i.width)) - Math.min(...items.map((i) => i.width))).toBeLessThan(1);
  const row = await page.locator(".time-picker label").evaluateAll((els) =>
    els.map((el) => Math.round(el.getBoundingClientRect().top)),
  );
  expect(new Set(row).size).toBe(1);

  // 본문 입력칸 좌우 패딩이 제목 입력칸과 정렬된다.
  const align = await page.evaluate(() => {
    const title = document.querySelector('input[placeholder="예: 제주 가는 길에"]').getBoundingClientRect();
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
  await loaded(page);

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
