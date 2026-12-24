import { isValidCoordinate, makeCurvedRoute, routeFromOsrm } from "./journey.js";

const NOMINATIM_BASE = "https://nominatim.openstreetmap.org";
const OSRM_BASE = "https://router.project-osrm.org";

async function fetchWithTimeout(url, { signal, timeout = 8000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    try {
      controller.abort(new DOMException("timeout", "TimeoutError"));
    } catch {
      controller.abort();
    }
  }, timeout);
  const forwardAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) forwardAbort();
    else signal.addEventListener("abort", forwardAbort, { once: true });
  }
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", forwardAbort);
  }
}

export function shortPlaceName(item, fallback = "") {
  const raw = String(
    item?.name || item?.display_name?.split(",")[0] || "",
  ).trim();
  return raw || fallback;
}

export async function searchPlaces(query, { signal, limit = 5 } = {}) {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = `${NOMINATIM_BASE}/search?format=jsonv2&q=${encodeURIComponent(q)}&accept-language=ko&countrycodes=kr&limit=${limit}&addressdetails=0`;
  const response = await fetchWithTimeout(url, { signal, timeout: 8000 });
  if (!response.ok)
    throw new Error("장소 검색 서버가 응답하지 않아요. 잠시 후 다시 시도해주세요.");
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error("장소 검색 결과를 읽지 못했어요.");
  return data
    .map((item) => ({
      name: shortPlaceName(item, q),
      full: String(item.display_name || item.name || q),
      c: [Number(item.lon), Number(item.lat)],
    }))
    .filter((place) => isValidCoordinate(place.c));
}

export async function reversePlace(coord, { signal } = {}) {
  const [lon, lat] = coord;
  const fallback = {
    n: `지도에서 고른 곳 (${lat.toFixed(3)}, ${lon.toFixed(3)})`,
    c: [lon, lat],
  };
  try {
    const url = `${NOMINATIM_BASE}/reverse?format=jsonv2&lat=${lat}&lon=${lon}&accept-language=ko&zoom=17`;
    const response = await fetchWithTimeout(url, { signal, timeout: 6000 });
    if (!response.ok) throw new Error("reverse failed");
    const item = await response.json();
    const name = shortPlaceName(item, "");
    if (!name) return fallback;
    return { n: name, c: [lon, lat] };
  } catch (error) {
    if (signal?.aborted) throw error;
    return fallback;
  }
}

export async function fetchRoute(origin, destination, { signal } = {}) {
  const url = `${OSRM_BASE}/route/v1/driving/${origin[0]},${origin[1]};${destination[0]},${destination[1]}?overview=full&geometries=geojson&alternatives=false&steps=false`;
  try {
    const response = await fetchWithTimeout(url, { signal, timeout: 9000 });
    if (!response.ok) throw new Error("경로 서버 응답 오류");
    const data = await response.json();
    return { route: routeFromOsrm(data, origin, destination), fallback: false };
  } catch (error) {
    if (signal?.aborted) throw error;
    return {
      route: makeCurvedRoute(origin, destination),
      fallback: true,
      reason: error?.message || "경로를 불러오지 못했어요",
    };
  }
}
