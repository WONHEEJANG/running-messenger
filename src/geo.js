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

/**
 * 역지오코딩 결과에서 사람이 읽기 좋은 동네/장소 이름을 고른다.
 * 도로명만 잡히면(예: "광양11길") 동네 이름(quarter 등)을 쓴다.
 */
export function reversePlaceName(item) {
  if (!item || typeof item !== "object") return "";
  const address = item.address || {};
  const hood =
    address.quarter ||
    address.neighbourhood ||
    address.suburb ||
    address.village ||
    address.town ||
    address.hamlet ||
    address.city_district ||
    address.borough ||
    "";
  const name = String(item.name || "").trim();
  if (name) {
    if (address.road && name === address.road && hood) return String(hood);
    return name;
  }
  return String(
    hood || address.city || address.county || address.province || "",
  ).trim();
}

/**
 * Nominatim display_name 은 "가장 좁은 곳 → 넓은 곳" 순서(예: 표선해수욕장, 표선동서로, …,
 * 제주특별자치도, 대한민국)라 한국어 주소 순서(시·도 → 시·군·구 → 동·면)로 뒤집어 보여준다.
 */
function displayParts(item) {
  const display = String(item?.display_name || "").trim();
  if (!display) return [];
  return display
    .split(",")
    .map((part) => part.trim().replace(/^\d{5}\s+/, ""))
    .filter(Boolean)
    .filter((part) => !/^\d{5}$/.test(part))
    .filter((part) => !/^(대한민국|South Korea|Korea|Republic of Korea)$/i.test(part));
}

export function formatFullAddress(item) {
  // 가장 넓은 행정구역(시·도)까지 남기려고 뒤쪽 5개를 쓴다.
  return displayParts(item).slice(-5).reverse().join(" ");
}

export function formatSearchAddress(item, name) {
  const parts = displayParts(item);
  if (parts.length && name && parts[0] === name) parts.shift();
  return parts.slice(0, 4).reverse().join(" ");
}

export async function searchPlaces(query, { signal, limit = 6 } = {}) {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = `${NOMINATIM_BASE}/search?format=jsonv2&q=${encodeURIComponent(q)}&accept-language=ko&countrycodes=kr&limit=${limit}&addressdetails=0`;
  const response = await fetchWithTimeout(url, { signal, timeout: 8000 });
  if (!response.ok)
    throw new Error("장소 검색 서버가 응답하지 않아요. 잠시 후 다시 시도해주세요.");
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error("장소 검색 결과를 읽지 못했어요.");
  return data
    .map((item) => {
      const name = shortPlaceName(item, q);
      return {
        name,
        full: formatSearchAddress(item, name) || String(item.display_name || item.name || q),
        c: [Number(item.lon), Number(item.lat)],
      };
    })
    .filter((place) => isValidCoordinate(place.c));
}

export async function reversePlace(coord, { signal } = {}) {
  const [lon, lat] = coord;
  const fallback = {
    n: `지도에서 고른 곳 (${lat.toFixed(3)}, ${lon.toFixed(3)})`,
    c: [lon, lat],
    full: "",
  };
  try {
    const url = `${NOMINATIM_BASE}/reverse?format=jsonv2&lat=${lat}&lon=${lon}&accept-language=ko&zoom=17`;
    const response = await fetchWithTimeout(url, { signal, timeout: 6000 });
    if (!response.ok) throw new Error("reverse failed");
    const item = await response.json();
    const name = reversePlaceName(item) || shortPlaceName(item, "");
    if (!name) return fallback;
    return {
      n: name,
      c: [lon, lat],
      full: formatFullAddress(item) || String(item.display_name || ""),
    };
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
