import { test } from "node:test";
import assert from "node:assert/strict";
import {
  encodePayload,
  decodePayload,
  decodeShareHash,
  extractEncodedFromHash,
  normalizePayload,
  reversePayload,
  realtimeProgress,
  realtimeRemaining,
  durationForMode,
  formatDuration,
  modeFromPayload,
  shareUrlFor,
  makeShareLink,
  PayloadError,
  LIMITS,
  mailboxId,
} from "../src/payload.js";

const base = {
  s: "원희",
  r: "지영",
  o: { n: "다율동 우리 집", c: [126.7324, 37.7423] },
  d: { n: "운정중앙역", c: [126.72841, 37.71614] },
  t: "제주 가는 길에 🍊",
  b: "오늘 제주도에서 만나자!\n바다 보고 싶어 🌊✈️",
  ch: "sasin",
  md: "preview",
  st: 1766620000000,
  du: 45,
};

test("payload round-trips Korean, emoji and newlines in both compressed and plain form", async () => {
  const normalized = normalizePayload(base);
  const z = await encodePayload(base);
  const p = await encodePayload(base, { compress: false });
  assert.ok(z.startsWith("z"));
  assert.ok(p.startsWith("p"));
  assert.deepEqual(await decodePayload(z), normalized);
  assert.deepEqual(await decodePayload(p), normalized);
  assert.match(z, /^[A-Za-z0-9_-]+$/);
  assert.match(p, /^[A-Za-z0-9_-]+$/);
});

test("compression reduces long Korean letters and still decodes exactly", async () => {
  const long = {
    ...base,
    b: ("오늘 하루도 고생 많았어. 밥 잘 챙겨 먹고, 우리 다음 주에 같이 바다 보러 가자. ".repeat(8)).slice(0, 280),
  };
  const z = await encodePayload(long);
  const p = await encodePayload(long, { compress: false });
  assert.ok(z.length < p.length, `expected compressed (${z.length}) < plain (${p.length})`);
  const decoded = await decodePayload(z);
  assert.equal(decoded.b, normalizePayload(long).b);
});

test("share URL helpers build and parse #m=<base64url> links", async () => {
  const loc = { origin: "https://chatting-6339f.web.app", pathname: "/" };
  const { encoded, url } = await makeShareLink(base, loc);
  assert.equal(url, `https://chatting-6339f.web.app/#m=${encoded}`);
  assert.equal(shareUrlFor(encoded, loc), url);
  assert.equal(extractEncodedFromHash(`#m=${encoded}`), encoded);
  assert.equal(extractEncodedFromHash(`#foo=1&m=${encoded}`), encoded);
  assert.deepEqual(await decodeShareHash(new URL(url).hash), normalizePayload(base));
});

test("invalid or truncated links fail with a friendly PayloadError", async () => {
  const { encoded } = await makeShareLink(base, {
    origin: "https://chatting-6339f.web.app",
    pathname: "/",
  });
  const broken = [
    "",
    "#m=",
    "#m=!!!",
    "#m=" + encoded.slice(0, Math.floor(encoded.length / 2)),
    "#m=" + Buffer.from(JSON.stringify({ v: 3, s: "a" }), "utf8").toString("base64url"),
    "#m=" + Buffer.from(JSON.stringify({ ...base, o: { n: "x", c: [999, 999] } }), "utf8").toString("base64url"),
  ];
  for (const hash of broken) {
    await assert.rejects(() => decodeShareHash(hash), (error) => {
      assert.ok(error instanceof PayloadError, `expected PayloadError for ${hash.slice(0, 24)}`);
      assert.ok(error.message.length > 4);
      return true;
    });
  }
  await assert.rejects(() => decodeShareHash(""), PayloadError);
});

test("payload validation enforces names, title, body, distance and limits", () => {
  assert.throws(() => normalizePayload({ ...base, s: "" }), /이름/);
  assert.throws(() => normalizePayload({ ...base, r: "가".repeat(21) }), /20자/);
  assert.throws(() => normalizePayload({ ...base, t: "   " }), /제목/);
  assert.throws(() => normalizePayload({ ...base, t: "가".repeat(41) }), /40자/);
  assert.throws(() => normalizePayload({ ...base, b: " \n " }), /본문/);
  assert.throws(() => normalizePayload({ ...base, b: "가".repeat(301) }), /300자/);
  assert.throws(
    () => normalizePayload({ ...base, d: { n: "같은 곳", c: base.o.c } }),
    /가까워요/,
  );
  const fallback = normalizePayload({ ...base, ch: "unknown", du: undefined, md: "preview" });
  assert.equal(fallback.ch, "santa");
  assert.equal(fallback.du, LIMITS.previewSeconds);
  assert.equal(fallback.v, 3);
  const extra = normalizePayload({ ...base, md: "whatever" });
  assert.equal(extra.md, "preview");
  assert.throws(
    () => normalizePayload({ ...base, md: "realtime", du: 5 }),
    /이동 시간/,
  );
});

test("realtime mode progress and remaining time follow sentAt and duration", () => {
  const realtime = normalizePayload({ ...base, md: "realtime", du: 900, st: 1_000_000 });
  assert.equal(realtimeProgress(realtime, 1_000_000), 0);
  assert.equal(realtimeProgress(realtime, 1_000_000 + 450_000), 0.5);
  assert.ok(Math.abs(realtimeProgress(realtime, 1_000_000 + 899_000) - 899 / 900) < 1e-9);
  assert.equal(realtimeProgress(realtime, 1_000_000 + 900_000), 1);
  assert.equal(realtimeProgress(realtime, 2_000_000), 1);
  assert.equal(realtimeProgress(realtime, 999_000), 0);
  assert.equal(realtimeRemaining(realtime, 1_000_000), 900);
  assert.equal(realtimeRemaining(realtime, 1_000_000 + 120_000), 780);
  assert.equal(realtimeRemaining(realtime, 1_000_000 + 999_000), 0);
});

test("duration modes map to preview seconds and realtime arrival times", () => {
  assert.equal(durationForMode("preview"), 45);
  assert.equal(durationForMode("rt5"), 300);
  assert.equal(durationForMode("rt15"), 900);
  assert.equal(durationForMode("rt30"), 1800);
  assert.equal(durationForMode("run", 4444.4), Math.round(4444.4 / (8000 / 3600)));
  assert.equal(durationForMode("run"), Math.round(4200 / (8000 / 3600)));
  assert.equal(modeFromPayload({ md: "preview", du: 45 }), "preview");
  assert.equal(modeFromPayload({ md: "realtime", du: 300 }), "rt5");
  assert.equal(modeFromPayload({ md: "realtime", du: 900 }), "rt15");
  assert.equal(modeFromPayload({ md: "realtime", du: 1800 }), "rt30");
  assert.equal(modeFromPayload({ md: "realtime", du: 2000 }), "run");
  assert.equal(formatDuration(45), "45초");
  assert.equal(formatDuration(300), "5분");
  assert.equal(formatDuration(330), "5분 30초");
  assert.equal(formatDuration(3600), "1시간");
});

test("reply reverses sender/recipient and origin/destination without mutating the original", () => {
  const original = normalizePayload(base);
  const snapshot = JSON.parse(JSON.stringify(original));
  const draft = reversePayload(original, 1_800_000_000_000);
  assert.equal(draft.s, base.r);
  assert.equal(draft.r, base.s);
  assert.equal(draft.o.n, base.d.n);
  assert.deepEqual(draft.o.c, base.d.c);
  assert.equal(draft.d.n, base.o.n);
  assert.deepEqual(draft.d.c, base.o.c);
  assert.equal(draft.t, "Re: 제주 가는 길에 🍊");
  assert.equal(draft.b, "");
  assert.equal(draft.st, 1_800_000_000_000);
  assert.equal(draft.ch, base.ch);
  assert.equal(draft.md, base.md);
  assert.equal(draft.du, base.du);
  assert.deepEqual(original, snapshot);
  const longTitle = reversePayload({ ...original, t: "가".repeat(40) });
  assert.equal(longTitle.t.length, LIMITS.title);
  const twice = reversePayload(reversePayload(original, 1));
  assert.equal(twice.t, "Re: 제주 가는 길에 🍊");
});

test("mailbox ids are stable and direction-aware", () => {
  const payload = normalizePayload(base);
  assert.equal(mailboxId(payload, "sent"), mailboxId(payload, "sent"));
  assert.notEqual(mailboxId(payload, "sent"), mailboxId(payload, "received"));
});
