// 최근 보낸 곳 — 이 기기에만 저장하는 최근 도착지 목록(v5.1).
// 우편함과 같은 localStorage에 남고, 다음 편지를 보낼 때 한 번에 다시 고른다.
export const RECENTS_KEY = "running-messenger:recents:v1";
export const RECENTS_LIMIT = 5;

function isPlace(value) {
  return (
    value &&
    typeof value === "object" &&
    typeof value.n === "string" &&
    value.n.trim().length > 0 &&
    Array.isArray(value.c) &&
    value.c.length === 2 &&
    Number.isFinite(Number(value.c[0])) &&
    Number.isFinite(Number(value.c[1]))
  );
}

const cleanPlace = (place) => ({
  n: place.n.trim().slice(0, 48),
  c: [Number(place.c[0]), Number(place.c[1])],
});

const samePlace = (a, b) =>
  a.n === b.n &&
  Math.abs(a.c[0] - b.c[0]) < 0.00005 &&
  Math.abs(a.c[1] - b.c[1]) < 0.00005;

export function loadRecentPlaces(storage = globalThis.localStorage) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(RECENTS_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter(isPlace).map(cleanPlace).slice(0, RECENTS_LIMIT);
  } catch {
    return [];
  }
}

export function saveRecentPlace(place, storage = globalThis.localStorage) {
  if (!storage || !isPlace(place)) return loadRecentPlaces(storage);
  const entry = cleanPlace(place);
  const rest = loadRecentPlaces(storage).filter((item) => !samePlace(item, entry));
  const next = [entry, ...rest].slice(0, RECENTS_LIMIT);
  try {
    storage.setItem(RECENTS_KEY, JSON.stringify(next));
  } catch {
    // 저장 공간이 가득 찬 경우에는 조용히 넘어간다.
  }
  return next;
}

export function clearRecentPlaces(storage = globalThis.localStorage) {
  try {
    storage?.removeItem(RECENTS_KEY);
  } catch {
    // ignore
  }
}
