import { haversineMeters, isValidCoordinate } from "./journey.js";

export const PAYLOAD_VERSION = 3;
export const HASH_PREFIX = "#m=";
export const CHARACTER_IDS = ["santa", "sasin", "rabbit"];
export const DEFAULT_CHARACTER_ID = "santa";
// v5.1 — 도착한 편지 봉투에 찍히는 인장. 모르는 값은 기본 하트로 돌린다.
export const SEALS = [
  { id: "heart", symbol: "♥", label: "하트" },
  { id: "flower", symbol: "✿", label: "꽃" },
  { id: "star", symbol: "★", label: "별" },
];
export const SEAL_IDS = SEALS.map((item) => item.id);
export const DEFAULT_SEAL_ID = "heart";
export function sealSymbol(id) {
  return (SEALS.find((item) => item.id === id) || SEALS[0]).symbol;
}
export const LIMITS = {
  name: 20,
  title: 40,
  body: 300,
  place: 48,
  previewSeconds: 45,
};
export const RUN_SPEED_MPS = 8000 / 3600;
export const TIME_MODES = [
  { id: "preview", label: "미리보기", detail: "약 45초에 완주" },
  { id: "rt5", label: "실시간 5분", detail: "5분 뒤 도착" },
  { id: "rt15", label: "실시간 15분", detail: "15분 뒤 도착" },
  { id: "rt30", label: "실시간 30분", detail: "30분 뒤 도착" },
  { id: "run", label: "실제 달리기", detail: "8km/h" },
];

export class PayloadError extends Error {
  constructor(message) {
    super(message);
    this.name = "PayloadError";
  }
}

const round6 = (value) => Math.round(value * 1e6) / 1e6;
const cleanText = (value) =>
  typeof value === "string" ? value.replace(/\r\n/g, "\n").trim() : "";

function normalizePlace(place) {
  if (!place || typeof place !== "object")
    throw new PayloadError("출발지와 도착지를 모두 정해주세요.");
  const name = cleanText(place.n).replace(/\s+/g, " ");
  if (!name) throw new PayloadError("장소 이름을 확인해주세요.");
  const coord = Array.isArray(place.c)
    ? [Number(place.c[0]), Number(place.c[1])]
    : null;
  if (!coord || !isValidCoordinate(coord))
    throw new PayloadError("장소 위치 정보가 올바르지 않아요.");
  return {
    n: name.slice(0, LIMITS.place),
    c: [round6(coord[0]), round6(coord[1])],
  };
}

export function normalizePayload(input) {
  if (!input || typeof input !== "object")
    throw new PayloadError("편지 정보를 읽을 수 없어요.");
  const s = cleanText(input.s).replace(/\s+/g, " ");
  const r = cleanText(input.r).replace(/\s+/g, " ");
  if (!s || !r)
    throw new PayloadError("보내는 사람과 받는 사람 이름을 모두 적어주세요.");
  if (s.length > LIMITS.name || r.length > LIMITS.name)
    throw new PayloadError(`이름은 ${LIMITS.name}자까지 적을 수 있어요.`);
  const o = normalizePlace(input.o);
  const d = normalizePlace(input.d);
  if (haversineMeters(o.c, d.c) < 20)
    throw new PayloadError("출발지와 도착지가 너무 가까워요.");
  const t = cleanText(input.t);
  if (!t) throw new PayloadError("편지 제목을 적어주세요.");
  if (t.length > LIMITS.title)
    throw new PayloadError(`제목은 ${LIMITS.title}자까지 적을 수 있어요.`);
  const b = cleanText(input.b);
  if (!b) throw new PayloadError("편지 본문을 적어주세요.");
  if (b.length > LIMITS.body)
    throw new PayloadError(`본문은 ${LIMITS.body}자까지 적을 수 있어요.`);
  const ch = CHARACTER_IDS.includes(input.ch) ? input.ch : DEFAULT_CHARACTER_ID;
  const seal = SEAL_IDS.includes(input.seal) ? input.seal : DEFAULT_SEAL_ID;
  const md = input.md === "realtime" ? "realtime" : "preview";
  let du = Number(input.du);
  if (md === "realtime") {
    if (!Number.isFinite(du) || du < 30 || du > 86400)
      throw new PayloadError("이동 시간 정보가 올바르지 않아요.");
  } else if (!Number.isFinite(du) || du < 10 || du > 300) {
    du = LIMITS.previewSeconds;
  }
  const stValue = Number(input.st);
  const st =
    Number.isFinite(stValue) && stValue > 0 ? Math.round(stValue) : Date.now();
  return {
    v: PAYLOAD_VERSION,
    s,
    r,
    o,
    d,
    t,
    b,
    ch,
    seal,
    md,
    st,
    du: Math.round(du),
  };
}

export function durationForMode(modeId, distanceMeters) {
  if (modeId === "preview") return LIMITS.previewSeconds;
  if (modeId === "rt5") return 300;
  if (modeId === "rt15") return 900;
  if (modeId === "rt30") return 1800;
  if (modeId === "run") {
    const d =
      Number.isFinite(distanceMeters) && distanceMeters > 0
        ? distanceMeters
        : 4200;
    return Math.max(60, Math.round(d / RUN_SPEED_MPS));
  }
  return LIMITS.previewSeconds;
}

export function modeFromPayload(payload) {
  if (payload.md !== "realtime") return "preview";
  if (payload.du === 300) return "rt5";
  if (payload.du === 900) return "rt15";
  if (payload.du === 1800) return "rt30";
  return "run";
}

export function isRealtime(payload) {
  return payload.md === "realtime";
}

export function realtimeProgress(payload, nowMs = Date.now()) {
  const total = Number(payload?.du) * 1000;
  if (!Number.isFinite(total) || total <= 0) return 0;
  const elapsed = nowMs - Number(payload.st);
  return Math.min(1, Math.max(0, elapsed / total));
}

export function realtimeRemaining(payload, nowMs = Date.now()) {
  const remaining = (Number(payload.st) + Number(payload.du) * 1000 - nowMs) / 1000;
  if (!Number.isFinite(remaining)) return 0;
  return Math.max(0, Math.ceil(remaining));
}

export function formatDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (total < 60) return `${total}초`;
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  if (minutes < 60) return rest ? `${minutes}분 ${rest}초` : `${minutes}분`;
  const hours = Math.floor(minutes / 60);
  const mm = minutes % 60;
  return mm ? `${hours}시간 ${mm}분` : `${hours}시간`;
}

export function reversePayload(payload, now = Date.now()) {
  if (!payload || typeof payload !== "object")
    throw new PayloadError("답장할 편지 정보를 읽을 수 없어요.");
  const originalTitle = cleanText(payload.t) || "편지";
  const title = (originalTitle.startsWith("Re: ")
    ? originalTitle
    : "Re: " + originalTitle
  ).slice(0, LIMITS.title);
  return {
    v: PAYLOAD_VERSION,
    s: cleanText(payload.r),
    r: cleanText(payload.s),
    o: {
      n: payload.d?.n || "",
      c: Array.isArray(payload.d?.c) ? [...payload.d.c] : payload.d?.c,
    },
    d: {
      n: payload.o?.n || "",
      c: Array.isArray(payload.o?.c) ? [...payload.o.c] : payload.o?.c,
    },
    t: title,
    b: "",
    ch: CHARACTER_IDS.includes(payload.ch) ? payload.ch : DEFAULT_CHARACTER_ID,
    seal: SEAL_IDS.includes(payload.seal) ? payload.seal : DEFAULT_SEAL_ID,
    md: payload.md === "realtime" ? "realtime" : "preview",
    st: now,
    du: Number(payload.du) || LIMITS.previewSeconds,
  };
}

export function deliveryCode(payload) {
  const stamp = Number(payload?.st) || 0;
  return String(stamp % 100000).padStart(5, "0");
}

export function mailboxId(payload, direction = "sent") {
  return `${direction}-${Number(payload?.st) || 0}-${cleanText(payload?.s)}-${cleanText(payload?.r)}`;
}

function bytesToBase64Url(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk)
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function pipeBytes(bytes, stream) {
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  let writeError = null;
  const writeDone = (async () => {
    try {
      await writer.write(bytes);
      await writer.close();
    } catch (error) {
      writeError = error;
      try {
        await writer.abort(error);
      } catch {
        // 이미 닫힌 스트림이면 무시한다.
      }
    }
  })();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value?.length) {
        chunks.push(value);
        total += value.length;
      }
    }
  } catch (error) {
    try {
      await reader.cancel(error);
    } catch {
      // 이미 닫힌 스트림이면 무시한다.
    }
    await writeDone;
    throw error;
  }
  await writeDone;
  if (writeError) throw writeError;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

async function compressBytes(bytes) {
  if (typeof CompressionStream !== "function")
    throw new Error("CompressionStream unavailable");
  return pipeBytes(bytes, new CompressionStream("deflate-raw"));
}

async function decompressBytes(bytes) {
  if (typeof DecompressionStream !== "function")
    throw new PayloadError("이 브라우저에서는 압축된 편지 링크를 열 수 없어요.");
  return pipeBytes(bytes, new DecompressionStream("deflate-raw"));
}

export async function encodePayload(payload, { compress = true } = {}) {
  const normalized = normalizePayload(payload);
  const bytes = new TextEncoder().encode(JSON.stringify(normalized));
  if (compress) {
    try {
      const compressed = await compressBytes(bytes);
      return "z" + bytesToBase64Url(compressed);
    } catch {
      // 압축을 지원하지 않는 환경에서는 아래의 일반 인코딩으로 넘어간다.
    }
  }
  return "p" + bytesToBase64Url(bytes);
}

export async function decodePayload(encoded) {
  if (typeof encoded !== "string" || !encoded.trim())
    throw new PayloadError("편지 링크가 비어 있어요.");
  let value = encoded.trim();
  if (value.startsWith("#")) value = value.slice(1);
  if (value.startsWith("m=")) value = value.slice(2);
  value = value.split("&")[0];
  try {
    value = decodeURIComponent(value);
  } catch {
    // 이미 디코딩된 값이면 그대로 사용한다.
  }
  if (!value) throw new PayloadError("편지 링크가 비어 있어요.");
  try {
    let bytes;
    if (value[0] === "z")
      bytes = await decompressBytes(base64UrlToBytes(value.slice(1)));
    else if (value[0] === "p") bytes = base64UrlToBytes(value.slice(1));
    else bytes = base64UrlToBytes(value);
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new PayloadError("편지 링크가 손상됐어요.");
    }
    return normalizePayload(data);
  } catch (error) {
    if (error instanceof PayloadError) throw error;
    throw new PayloadError(
      "편지 링크를 읽을 수 없어요. 링크가 잘렸거나 올바르지 않아요.",
    );
  }
}

export function extractEncodedFromHash(hash) {
  if (typeof hash !== "string" || !hash) return null;
  const trimmed = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!trimmed) return null;
  if (trimmed.startsWith("m=")) return trimmed.slice(2).split("&")[0] || null;
  try {
    const query = trimmed.includes("?") ? trimmed.slice(trimmed.indexOf("?") + 1) : trimmed;
    const params = new URLSearchParams(query);
    const value = params.get("m");
    return value || null;
  } catch {
    return null;
  }
}

export async function decodeShareHash(hash) {
  const encoded = extractEncodedFromHash(hash);
  if (!encoded) throw new PayloadError("편지 링크가 비어 있어요.");
  return decodePayload(encoded);
}

export function shareUrlFor(encoded, loc = globalThis.location) {
  const origin =
    loc.origin && loc.origin !== "null"
      ? loc.origin
      : `${loc.protocol}//${loc.host}`;
  const path = loc.pathname || "/";
  return `${origin}${path}${HASH_PREFIX}${encoded}`;
}

export async function makeShareLink(payload, loc = globalThis.location, options) {
  const encoded = await encodePayload(payload, options);
  const url = shareUrlFor(encoded, loc);
  return { encoded, url };
}
