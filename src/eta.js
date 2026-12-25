import { durationForMode, formatDuration } from "./payload.js";
import { distanceText } from "./journey.js";

// v5.1 — 도착 예정 시각·남은 거리 안내 문구.
// 계획 카드·편지 쓰기·받는 사람 화면이 같은 규칙(미리보기 45초 / 실시간 5·15·30분 / 실제 달리기 8km/h)을 쓴다.

export function clockText(date) {
  try {
    return new Intl.DateTimeFormat("ko-KR", {
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  } catch {
    return "";
  }
}

export function arrivalForMode(modeId, { distanceMeters = 0, nowMs = Date.now() } = {}) {
  if (modeId === "preview") return null;
  const seconds = durationForMode(modeId, distanceMeters);
  return { seconds, date: new Date(nowMs + seconds * 1000) };
}

/** 경로 정하기 카드의 속도 선택 아래 한 줄 안내. */
export function planEtaText(modeId, { distanceMeters = 0, nowMs = Date.now() } = {}) {
  if (modeId === "preview") return "바로 보기 · 링크를 열면 45초 동안 달려요";
  const arrival = arrivalForMode(modeId, { distanceMeters, nowMs });
  const clock = clockText(arrival.date);
  if (modeId === "run") {
    return `실제 달리기 ${formatDuration(arrival.seconds)} · 지금 보내면 ${clock} 도착`;
  }
  return `실시간 도착 · 지금 보내면 ${clock} 도착`;
}

/** 편지 쓰기 시트의 속도 선택 아래 한 줄 안내. */
export function composeEtaText(modeId, { distanceMeters = 0, nowMs = Date.now() } = {}) {
  if (modeId === "preview") return "링크를 열면 45초 동안 전령이 달려서 도착해요";
  const arrival = arrivalForMode(modeId, { distanceMeters, nowMs });
  const clock = clockText(arrival.date);
  if (modeId === "run") {
    return `지금 보내면 약 ${formatDuration(arrival.seconds)} 뒤(${clock}) 도착해요`;
  }
  return `지금 보내면 ${clock}에 도착해요`;
}

/** 받는 사람 화면 상단 — 도착까지 남은 시간과 거리. */
export function recipientEtaText({ state, seconds, remaining }) {
  if (state === "arrived") return "편지가 지금 도착했어요";
  const time = formatDuration(Math.max(1, Math.ceil(Number(seconds) || 0)));
  return `${time} 뒤 도착 · ${distanceText(Math.max(0, Number(remaining) || 0))} 남음`;
}
