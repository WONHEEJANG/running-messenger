import { formatDuration } from "./payload.js";

// 공유 시트·메신저 미리보기에 쓰는 문구 (v5.1).
export function shareHeadline(payload) {
  return `${payload.s}님이 ${payload.r}님에게 보낸 편지가 달려갑니다`;
}

export function shareMetaText(payload) {
  const realtime = payload.md === "realtime";
  const time = realtime
    ? `${formatDuration(payload.du)} 뒤 도착`
    : "바로 보기 · 45초";
  return `${payload.o.n} → ${payload.d.n} · ${time}`;
}

export function shareMessage(payload, url) {
  return `${shareHeadline(payload)}\n${url}`;
}
