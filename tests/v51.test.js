import { test } from "node:test";
import assert from "node:assert/strict";
import { LETTER_TEMPLATES, templateById } from "../src/templates.js";
import {
  RECENTS_KEY,
  RECENTS_LIMIT,
  loadRecentPlaces,
  saveRecentPlace,
  clearRecentPlaces,
} from "../src/recents.js";
import {
  clockText,
  planEtaText,
  composeEtaText,
  recipientEtaText,
} from "../src/eta.js";
import { shareHeadline, shareMetaText, shareMessage } from "../src/share.js";
import {
  LIMITS,
  normalizePayload,
  encodePayload,
  decodePayload,
  reversePayload,
  sealSymbol,
  SEALS,
  DEFAULT_SEAL_ID,
} from "../src/payload.js";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

const base = {
  s: "원희",
  r: "지영",
  o: { n: "서울역광장", c: [126.9707, 37.5547] },
  d: { n: "경복궁", c: [126.977, 37.5796] },
  t: "제주 가는 길에",
  b: "오늘 제주도에서 만나자!",
  ch: "sasin",
  md: "realtime",
  st: 1_800_000_000_000,
  du: 300,
};

test("v5.1 상황 템플릿: 고유 id, 글자 수 제한 안, 기본값 채우는 값", () => {
  assert.ok(LETTER_TEMPLATES.length >= 5);
  const ids = new Set(LETTER_TEMPLATES.map((item) => item.id));
  assert.equal(ids.size, LETTER_TEMPLATES.length);
  for (const item of LETTER_TEMPLATES) {
    assert.ok(item.label.length > 0 && item.label.length <= 8);
    assert.ok(item.title.length > 0 && item.title.length <= LIMITS.title);
    assert.ok(item.body.length > 0 && item.body.length <= LIMITS.body);
  }
  assert.equal(templateById("birthday")?.label, "생일");
  assert.equal(templateById("nope"), null);
});

test("v5.1 최근 보낸 곳: 저장·중복 제거·최대 개수·손상 데이터 무시", () => {
  const storage = memoryStorage();
  assert.deepEqual(loadRecentPlaces(storage), []);
  saveRecentPlace({ n: "경복궁", c: [126.977, 37.5796] }, storage);
  saveRecentPlace({ n: "운정중앙역", c: [126.72841, 37.71614] }, storage);
  // 같은 곳을 다시 보내면 맨 앞으로 오고 중복은 생기지 않는다.
  const moved = saveRecentPlace({ n: "경복궁", c: [126.977, 37.5796] }, storage);
  assert.deepEqual(
    moved.map((p) => p.n),
    ["경복궁", "운정중앙역"],
  );
  for (let i = 0; i < RECENTS_LIMIT + 3; i += 1) {
    saveRecentPlace({ n: `장소 ${i}`, c: [126 + i * 0.01, 37 + i * 0.01] }, storage);
  }
  const loaded = loadRecentPlaces(storage);
  assert.equal(loaded.length, RECENTS_LIMIT);
  assert.equal(loaded[0].n, `장소 ${RECENTS_LIMIT + 2}`);

  storage.setItem(RECENTS_KEY, "{broken");
  assert.deepEqual(loadRecentPlaces(storage), []);
  storage.setItem(
    RECENTS_KEY,
    JSON.stringify([{ n: "", c: [1, 2] }, { n: "ok", c: ["x", 2] }, 7, null]),
  );
  assert.deepEqual(loadRecentPlaces(storage), []);
  saveRecentPlace({ n: "", c: [0, 0] }, storage);
  clearRecentPlaces(storage);
  assert.deepEqual(loadRecentPlaces(storage), []);
});

test("v5.1 도착 예정 안내: 미리보기 45초 · 실시간 시각 · 실제 달리기 · 받는 사람 문구", () => {
  const now = 1_800_000_000_000;
  assert.match(planEtaText("preview"), /바로 보기/);
  assert.match(planEtaText("preview"), /45초/);
  const expectedClock = clockText(new Date(now + 300 * 1000));
  assert.equal(
    planEtaText("rt5", { nowMs: now }),
    `실시간 도착 · 지금 보내면 ${expectedClock} 도착`,
  );
  assert.match(composeEtaText("rt15", { nowMs: now }), /지금 보내면 .* 도착해요/);
  assert.match(planEtaText("run", { distanceMeters: 4000, nowMs: now }), /실제 달리기 30분/);
  assert.match(composeEtaText("preview"), /45초/);
  assert.equal(
    recipientEtaText({ state: "arrived", seconds: 0, remaining: 0 }),
    "편지가 지금 도착했어요",
  );
  assert.equal(
    recipientEtaText({ state: "running", seconds: 300, remaining: 4200 }),
    "5분 뒤 도착 · 4.2km 남음",
  );
  assert.equal(
    recipientEtaText({ state: "paused", seconds: 45, remaining: 800 }),
    "45초 뒤 도착 · 800m 남음",
  );
});

test("v5.1 공유 메시지: 받는 사람에게 보일 한 줄 + 링크", () => {
  const payload = normalizePayload(base);
  assert.equal(shareHeadline(payload), "원희님이 지영님에게 보낸 편지가 달려갑니다");
  assert.equal(shareMetaText(payload), "서울역광장 → 경복궁 · 5분 뒤 도착");
  assert.equal(
    shareMessage(payload, "https://example.com/#m=abc"),
    "원희님이 지영님에게 보낸 편지가 달려갑니다\nhttps://example.com/#m=abc",
  );
  const preview = normalizePayload({ ...base, md: "preview", du: 45 });
  assert.match(shareMetaText(preview), /바로 보기 · 45초/);
});

test("v5.1 봉투 인장: 기본 하트 · 선택 유지 · 모르는 값은 하트", async () => {
  assert.equal(DEFAULT_SEAL_ID, "heart");
  assert.equal(SEALS.length, 3);
  assert.equal(sealSymbol("flower"), "✿");
  assert.equal(sealSymbol("unknown"), "♥");
  const normalized = normalizePayload(base);
  assert.equal(normalized.seal, "heart");
  const flower = normalizePayload({ ...base, seal: "flower" });
  assert.equal(flower.seal, "flower");
  assert.equal(normalizePayload({ ...base, seal: "moon" }).seal, "heart");
  const encoded = await encodePayload(flower);
  assert.equal((await decodePayload(encoded)).seal, "flower");
  assert.equal(reversePayload(flower).seal, "flower");
});
