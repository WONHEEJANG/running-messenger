import * as maplibregl from "maplibre-gl";
import mapWorkerURL from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
maplibregl.setWorkerUrl(mapWorkerURL);
import "maplibre-gl/dist/maplibre-gl.css";
import { STYLE_URLS, THEME_PAINT, applyTheme, resolveThemeStyle } from "./navigation-map.js";

// 경로를 정하는 지도(출발지·도착지 선택 · 가운데 핀 피커 · 경로 미리보기).
// 주행 화면(navigation-map.js)과 달리 3D 전령·추격 카메라 없이 평면 지도만 쓴다.
export async function createPlanMap(container, options = {}) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let theme = options.theme === "dark" ? "dark" : "light";
  let styleUrl = STYLE_URLS[theme].primary;
  let fallbackUsed = false;

  const initialCenter = options.center || [126.7324, 37.7423];
  const initialZoom = Number.isFinite(options.zoom) ? options.zoom : 13;

  const first = await resolveThemeStyle(theme);
  styleUrl = first.url;
  fallbackUsed = first.fallback;
  if (fallbackUsed) {
    options.onNotice?.("대체 지도로 연결했어요");
    options.onFallback?.(true);
  }

  const map = new maplibregl.Map({
    container,
    style: styleUrl,
    center: initialCenter,
    zoom: initialZoom,
    pitch: 0,
    bearing: 0,
    pixelRatio: Math.min(devicePixelRatio, 2),
    canvasContextAttributes: { antialias: true },
    attributionControl: false,
    maxPitch: 0,
    minZoom: 5,
    maxZoom: 20,
    dragRotate: false,
    pitchWithRotate: false,
    touchZoomRotate: true,
  });
  map.touchZoomRotate.disableRotation();

  let ready = false;
  let disposed = false;
  let tileResponses = 0;
  let lastError = "";
  let fitCalls = 0;
  let padCalls = 0;
  let routeGeo = null;
  // 핀·flyTo 가 화면에서 가운데로 오도록, 위(상단 바)와 아래(하단 카드)를 비워 둔 패딩.
  // 좌우는 대칭(24px)이라 가로 가운데는 그대로다.
  let pad = { top: 84, bottom: 300, left: 24, right: 24 };
  const appliedPad = { ...pad };

  const observer = new ResizeObserver(() => {
    map.resize();
  });
  observer.observe(container);

  map.on("sourcedata", (e) => {
    if (e.sourceId !== "plan-route" && e.isSourceLoaded) tileResponses++;
  });
  map.on("error", (e) => {
    lastError = e.error?.message || "지도 데이터를 읽지 못했습니다.";
    if (ready)
      options.onNotice?.("일부 지도 정보를 불러오지 못했어요. 네트워크를 확인해주세요.");
  });
  map.on("moveend", () => {
    if (disposed) return;
    const c = map.getCenter();
    options.onMoveEnd?.([c.lng, c.lat], { zoom: map.getZoom() });
  });
  map.on("click", (e) => {
    if (disposed) return;
    options.onClick?.([e.lngLat.lng, e.lngLat.lat]);
  });

  function routeFeature(route) {
    if (!route) return { type: "FeatureCollection", features: [] };
    return {
      type: "Feature",
      properties: {},
      geometry: { type: "LineString", coordinates: route.coordinates },
    };
  }

  function addRouteLayers() {
    const t = THEME_PAINT[theme] || THEME_PAINT.light;
    if (!map.getSource("plan-route")) {
      map.addSource("plan-route", {
        type: "geojson",
        data: routeFeature(null),
      });
    }
    if (!map.getLayer("plan-route-casing")) {
      map.addLayer({
        id: "plan-route-casing",
        type: "line",
        source: "plan-route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": t.routeCasing, "line-width": 14, "line-opacity": 0.85 },
      });
    }
    if (!map.getLayer("plan-route")) {
      map.addLayer({
        id: "plan-route",
        type: "line",
        source: "plan-route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": t.routeRemaining, "line-width": 9, "line-opacity": 1 },
      });
    }
    if (routeGeo) map.getSource("plan-route")?.setData(routeGeo);
  }

  const loaded = new Promise((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          new Error(
            "지도 연결이 지연되고 있어요. 인터넷 연결을 확인한 뒤 다시 열어주세요.",
          ),
        ),
      25000,
    );
    map.once("load", () => {
      clearTimeout(timer);
      if (disposed) return;
      try {
        applyTheme(map, theme);
        addRouteLayers();
        map.setPadding(appliedPad);
        ready = true;
        resolve();
      } catch (error) {
        reject(error);
      }
    });
    map.once("remove", () => {
      clearTimeout(timer);
      reject(new Error("지도 연결이 종료됐어요."));
    });
  });

  try {
    await loaded;
  } catch (error) {
    observer.disconnect();
    try {
      map.remove();
    } catch {
      // ignore
    }
    throw error;
  }

  let themeSwitchId = 0;
  async function setTheme(nextTheme) {
    const next = nextTheme === "dark" ? "dark" : "light";
    if (next === theme) return;
    theme = next;
    const id = ++themeSwitchId;
    const resolved = await resolveThemeStyle(theme);
    if (id !== themeSwitchId || disposed) return;
    styleUrl = resolved.url;
    if (resolved.fallback && !fallbackUsed) {
      fallbackUsed = true;
      options.onFallback?.(true);
      options.onNotice?.("대체 지도로 연결했어요");
    }
    ready = false;
    map.once("style.load", () => {
      if (id !== themeSwitchId || disposed) return;
      applyTheme(map, theme);
      addRouteLayers();
      map.setPadding(appliedPad);
      ready = true;
    });
    map.setStyle(styleUrl);
  }

  const markers = { origin: null, dest: null };
  function makeMarker(kind, place) {
    const element = document.createElement("div");
    element.className =
      "place-marker " + (kind === "origin" ? "home" : "station");
    element.innerHTML = "<span></span><i></i>";
    element.querySelector("span").textContent = place.n;
    return new maplibregl.Marker({ element, anchor: "bottom", offset: [0, -3] })
      .setLngLat(place.c)
      .addTo(map);
  }

  return {
    map,
    get theme() {
      return theme;
    },
    setPadding(next) {
      const merged = {
        top: Number.isFinite(next?.top) ? next.top : pad.top,
        bottom: Number.isFinite(next?.bottom) ? next.bottom : pad.bottom,
        left: 24,
        right: 24,
      };
      padCalls += 1;
      pad = merged;
      appliedPad.top = merged.top;
      appliedPad.bottom = merged.bottom;
      appliedPad.left = merged.left;
      appliedPad.right = merged.right;
      if (!disposed) map.setPadding(appliedPad);
    },
    getCenter() {
      const c = map.getCenter();
      return [c.lng, c.lat];
    },
    getZoom() {
      return map.getZoom();
    },
    setCenter(coord, zoom, animated = false) {
      if (disposed) return;
      const opts = {
        center: coord,
        ...(Number.isFinite(zoom) ? { zoom } : {}),
        padding: appliedPad,
        pitch: 0,
        bearing: 0,
      };
      if (animated && !reduced) {
        map.easeTo({ ...opts, duration: 280, essential: true });
      } else {
        map.jumpTo(opts);
      }
    },
    flyTo(coord, { zoom, duration } = {}) {
      if (disposed) return;
      map.stop();
      map.flyTo({
        center: coord,
        zoom: Number.isFinite(zoom) ? zoom : map.getZoom(),
        padding: appliedPad,
        pitch: 0,
        bearing: 0,
        speed: 1.6,
        curve: 1.3,
        duration: reduced ? 0 : duration ?? 700,
        essential: true,
      });
    },
    setRoute(route) {
      routeGeo = route ? routeFeature(route) : null;
      if (!disposed) map.getSource("plan-route")?.setData(routeFeature(route));
    },
    fitRoute(route) {
      if (disposed || !route?.coordinates?.length) return;
      fitCalls += 1;
      const bounds = new maplibregl.LngLatBounds();
      route.coordinates.forEach((p) => bounds.extend(p));
      map.stop();
      map.fitBounds(bounds, {
        padding: {
          // 출발·도착 마커 라벨(핀 위쪽 ~36px)까지 보이게 위쪽에 조금 더 준다.
          top: appliedPad.top + 46,
          bottom: appliedPad.bottom + 10,
          // 좌우는 대칭으로 넓게: 마커 라벨이 화면 가장자리·플로팅 버튼에 잘리지 않게.
          left: appliedPad.left + 56,
          right: appliedPad.right + 56,
        },
        // MapLibre v6는 기본 모드에서 현재 패딩과 fit 패딩을 합산해 버려
        // 패딩이 큰 화면에서는 bounds를 맞출 수 없다고 판단한다. 절대값으로 준다.
        absolutePadding: true,
        maxZoom: 16.2,
        duration: reduced ? 0 : 650,
        pitch: 0,
        bearing: 0,
        linear: true,
      });
    },
    setMarkers({ origin, dest } = {}) {
      for (const kind of ["origin", "dest"]) {
        const place = kind === "origin" ? origin : dest;
        const existing = markers[kind];
        if (!place) {
          existing?.remove();
          markers[kind] = null;
          continue;
        }
        const same =
          existing &&
          existing.__name === place.n &&
          existing.__coord?.[0] === place.c[0] &&
          existing.__coord?.[1] === place.c[1];
        if (same) continue;
        existing?.remove();
        const marker = makeMarker(kind, place);
        marker.__name = place.n;
        marker.__coord = [place.c[0], place.c[1]];
        markers[kind] = marker;
      }
    },
    setTheme,
    get diagnostics() {
      const center = map.getCenter();
      const screen = map.project(center);
      return {
        loaded: ready,
        zoom: map.getZoom(),
        center: [center.lng, center.lat],
        centerScreen: { x: screen.x, y: screen.y },
        padding: map.getPadding(),
        pitch: map.getPitch(),
        bearing: map.getBearing(),
        tileResponses,
        fitCalls,
        padCalls,
        style: styleUrl,
        theme,
        lastMapError: lastError,
        routePoints: routeGeo?.geometry?.coordinates?.length || 0,
        visibleMapFeatures: map
          .queryRenderedFeatures()
          .filter((f) => !["plan-route"].includes(f.source)).length,
      };
    },
    dispose() {
      disposed = true;
      observer.disconnect();
      for (const kind of ["origin", "dest"]) {
        markers[kind]?.remove();
        markers[kind] = null;
      }
      try {
        map.remove();
      } catch {
        // ignore
      }
    },
  };
}
