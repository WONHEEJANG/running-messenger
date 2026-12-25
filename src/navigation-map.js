import * as maplibregl from "maplibre-gl";
import mapWorkerURL from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
maplibregl.setWorkerUrl(mapWorkerURL);
import "maplibre-gl/dist/maplibre-gl.css";
import { createMessengerLayer } from "./messenger.js";
import { angleDifference } from "./journey.js";

// 실제 벡터 지도 — TDS 라이트(Positron) 기본, 다크(Dark Matter) 전환 지원.
// 스타일 연결 실패 시 OpenFreeMap 같은 테마로 폴백한다.
export const STYLE_URLS = {
  light: {
    primary: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
    fallback: "https://tiles.openfreemap.org/styles/positron",
  },
  dark: {
    primary: "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
    fallback: "https://tiles.openfreemap.org/styles/dark",
  },
};

// 지도 레이어 색 — TDS 토큰(라이트) / 야간 내비(다크)
export const THEME_PAINT = {
  light: {
    background: "#F2F4F6",
    landcover: "#E3EEE4",
    landuse: "#E7F0E8",
    landuseResidential: "#ECEFF3",
    water: "#C9DCF5",
    building: "#E1E6EC",
    buildingOutline: "#D7DDE5",
    buildingTop: "#E9EDF2",
    roadCase: "#DCE1E8",
    roadFill: "#FFFFFF",
    roadPath: "#D2D8E1",
    rail: "#C6CDD8",
    boundary: "#D0D7E1",
    text: "#4E5968",
    textStrong: "#191F28",
    halo: "#FFFFFF",
    routePassed: "#B6BFCA",
    routeCasing: "#FFFFFF",
    routeRemaining: "#3182F6",
  },
  dark: {
    background: "#242830",
    landcover: "#252a32",
    landuse: "#252a32",
    landuseResidential: "#252a32",
    water: "#1f2a38",
    building: "#343c48",
    buildingOutline: "#485262",
    buildingTop: "#343c48",
    roadCase: "#353e4b",
    roadFill: "#697486",
    roadPath: "#4a5462",
    rail: "#4a5462",
    boundary: "#3b4553",
    text: "#cfd9e6",
    textStrong: "#f2f6fb",
    halo: "#1b2028",
    routePassed: "#8b929c",
    routeCasing: "#0b264c",
    routeRemaining: "#2b7fff",
  },
};

/** 테마 스타일 URL을 확인한다. Carto가 막히면 OpenFreeMap 대체 스타일을 쓴다. */
export async function resolveThemeStyle(name) {
  const key = name === "dark" ? "dark" : "light";
  const primary = STYLE_URLS[key].primary;
  try {
    const check = await fetch(primary, { signal: AbortSignal.timeout(8000) });
    if (!check.ok) throw new Error("style unavailable");
    await check.json();
    return { url: primary, fallback: false };
  } catch {
    return { url: STYLE_URLS[key].fallback, fallback: true };
  }
}

// 긴 경로일수록 카메라를 넓게 보고 전령을 키워 화면에서 보이게 한다.
function followProfile(distance) {
  if (distance >= 200000)
    return { zoom: 9.4, pitch: 34, boost: 2 ** (17.8 - 9.4) * 0.9 };
  if (distance >= 80000)
    return { zoom: 10.6, pitch: 38, boost: 2 ** (17.8 - 10.6) * 0.85 };
  if (distance >= 25000)
    return { zoom: 12.6, pitch: 46, boost: 2 ** (17.8 - 12.6) * 0.8 };
  if (distance >= 8000)
    return { zoom: 15.4, pitch: 54, boost: 2 ** (17.8 - 15.4) * 0.75 };
  return { zoom: 17.8, pitch: 58, boost: 1 };
}

export function applyTheme(map, themeName) {
  const t = THEME_PAINT[themeName] || THEME_PAINT.light;
  const layers = map.getStyle()?.layers || [];
  for (const layer of layers) {
    try {
      if (layer.type === "background") {
        map.setPaintProperty(layer.id, "background-color", t.background);
      } else if (layer.type === "fill") {
        if (
          ["landcover", "landuse", "park_national_park", "park_nature_reserve"].includes(
            layer.id,
          )
        )
          map.setPaintProperty(layer.id, "fill-color", t.landcover);
        else if (layer.id === "landuse_residential")
          map.setPaintProperty(layer.id, "fill-color", t.landuseResidential);
        else if (layer.id === "water")
          map.setPaintProperty(layer.id, "fill-color", t.water);
        else if (layer.id === "building")
          map.setPaintProperty(layer.id, "fill-color", t.building);
        else if (layer.id === "building-top") {
          map.setPaintProperty(layer.id, "fill-color", t.buildingTop);
          map.setPaintProperty(layer.id, "fill-outline-color", t.buildingOutline);
        }
      } else if (layer.type === "line") {
        const sourceLayer = layer["source-layer"];
        if (sourceLayer === "roads") {
          if (layer.id === "road_path")
            map.setPaintProperty(layer.id, "line-color", t.roadPath);
          else if (layer.id.includes("rail"))
            map.setPaintProperty(layer.id, "line-color", t.rail);
          else if (layer.id.includes("case"))
            map.setPaintProperty(layer.id, "line-color", t.roadCase);
          else map.setPaintProperty(layer.id, "line-color", t.roadFill);
        } else if (sourceLayer === "water") {
          map.setPaintProperty(layer.id, "line-color", t.water);
        } else if (sourceLayer === "boundaries") {
          map.setPaintProperty(layer.id, "line-color", t.boundary);
        }
      } else if (layer.type === "symbol" && layer.layout?.["text-field"]) {
        const localField = JSON.parse(
          JSON.stringify(layer.layout["text-field"]).replaceAll(
            '"name:en"',
            '"name:ko"',
          ),
        );
        map.setLayoutProperty(layer.id, "text-field", localField);
        map.setPaintProperty(
          layer.id,
          "text-color",
          /^place_/.test(layer.id) ? t.textStrong : t.text,
        );
        map.setPaintProperty(layer.id, "text-halo-color", t.halo);
        // 도로명·지명·건물번호를 조금 더 또렷하게(내비 가독성)
        const size = layer.layout["text-size"];
        const boost = (v) => Math.min(Math.round(v * 1.25), 17);
        if (/^(roadname|housenumber|place_|poi_)/.test(layer.id)) {
          if (typeof size === "number") {
            map.setLayoutProperty(layer.id, "text-size", boost(size));
          } else if (size?.stops) {
            map.setLayoutProperty(layer.id, "text-size", {
              ...size,
              stops: size.stops.map(([zoom, value]) => [zoom, boost(value)]),
            });
          }
        }
      }
    } catch {
      // 공급자 스타일 버전에 따라 없는 페인트 속성은 건너뛴다.
    }
  }
}

export async function createNavigationMap(
  container,
  route,
  getFrame,
  onModeChange,
  onNotice,
  options = {},
) {
  const originName = options.originName || "출발지";
  const destName = options.destName || "도착지";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const profile = followProfile(route.distance);
  let theme = options.theme === "dark" ? "dark" : "light";

  const resolvedStyles = {};
  const fallbackUsed = { light: false, dark: false };
  async function resolveStyle(name) {
    if (resolvedStyles[name]) return resolvedStyles[name];
    const resolved = await resolveThemeStyle(name);
    resolvedStyles[name] = resolved.url;
    if (resolved.fallback) fallbackUsed[name] = true;
    return resolvedStyles[name];
  }

  const initialStyle = await resolveStyle(theme);
  if (fallbackUsed[theme]) {
    onNotice?.("대체 지도로 연결했어요");
    options.onFallback?.(true);
  }

  const initial = route.sample(0);
  const map = new maplibregl.Map({
    container,
    style: initialStyle,
    center: initial.coordinate,
    zoom: profile.zoom,
    pitch: profile.pitch,
    bearing: initial.bearing,
    pixelRatio: Math.min(devicePixelRatio, 2),
    canvasContextAttributes: { antialias: true },
    attributionControl: false,
    maxPitch: 65,
    minZoom: 5,
    maxZoom: 20,
    dragRotate: true,
    touchZoomRotate: true,
  });
  let mode = "following",
    ready = false,
    disposed = false,
    returnUntil = 0;
  let lastRouteUpdate = -Infinity,
    lastArrowUpdate = -Infinity,
    lastTraveled = -1,
    lastArrowTraveled = -1,
    lastArrowPhase = -1;
  let tileResponses = 0,
    lastError = "",
    character;
  const bounds = new maplibregl.LngLatBounds();
  route.coordinates.forEach((p) => bounds.extend(p));
  const changeMode = (next) => {
    mode = next;
    onModeChange(next);
  };
  const padding = () => ({
    top: Math.round(container.clientHeight * 0.27),
    // 전령이 화면 아래쪽(저작권 문구·플로팅 버튼)에 겹치지 않게 추적 시점을 조금 올린다.
    bottom: 88,
    left: 0,
    right: 0,
  });
  map.setPadding(padding());
  const observer = new ResizeObserver(() => {
    map.resize();
    if (mode === "following") map.setPadding(padding());
  });
  observer.observe(container);
  map.on("sourcedata", (e) => {
    if (
      e.sourceId !== "passed" &&
      e.sourceId !== "remaining" &&
      e.isSourceLoaded
    )
      tileResponses++;
  });
  map.on("error", (e) => {
    lastError = e.error?.message || "지도 데이터를 읽지 못했습니다.";
    if (ready)
      onNotice?.("일부 지도 정보를 불러오지 못했어요. 네트워크를 확인해주세요.");
  });
  for (const event of ["dragstart", "zoomstart", "rotatestart", "pitchstart"]) {
    map.on(event, (e) => {
      if (!e.originalEvent) return;
      returnUntil = 0;
      changeMode("free");
    });
  }
  function follow(animated = false) {
    const p = getFrame().position;
    changeMode("following");
    map.stop();
    returnUntil = performance.now() + (reduced || !animated ? 0 : 900);
    map.easeTo({
      center: p.coordinate,
      zoom: profile.zoom,
      pitch: profile.pitch,
      bearing: p.bearing,
      padding: padding(),
      duration: reduced || !animated ? 0 : 850,
      essential: true,
    });
  }
  function overview() {
    if (mode === "overview") {
      follow(true);
      return;
    }
    map.stop();
    returnUntil = 0;
    changeMode("overview");
    map.fitBounds(bounds, {
      padding: {
        top: container.clientWidth < 700 ? 220 : 235,
        bottom: container.clientWidth < 700 ? 285 : 260,
        left: 45,
        right: 70,
      },
      pitch: 0,
      bearing: 0,
      duration: reduced ? 0 : 900,
      maxZoom: 15,
      absolutePadding: true,
      linear: true,
    });
  }

  const arrows = { type: "FeatureCollection", features: [] };
  const pointMarkers = [];
  let chevronUrl = null;

  function ensureChevronImage() {
    if (map.hasImage("route-chevron")) return;
    if (!chevronUrl) {
      const canvas = document.createElement("canvas");
      canvas.width = 28;
      canvas.height = 36;
      const ctx = canvas.getContext("2d");
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 4.5;
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(5, 25);
      ctx.lineTo(14, 13);
      ctx.lineTo(23, 25);
      ctx.stroke();
      chevronUrl = ctx.getImageData(0, 0, 28, 36);
    }
    map.addImage("route-chevron", chevronUrl, { pixelRatio: 2 });
  }

  function addOverlay() {
    const t = THEME_PAINT[theme] || THEME_PAINT.light;
    if (!map.getSource("passed")) {
      const split = route.split(0);
      map.addSource("passed", { type: "geojson", data: split.passed });
      map.addSource("remaining", { type: "geojson", data: split.remaining });
      map.addSource("route-arrows", { type: "geojson", data: arrows });
      for (const [id, source, color, width, opacity] of [
        ["passed", "passed", t.routePassed, 8, 0.9],
        ["remaining-casing", "remaining", t.routeCasing, 14, 0.75],
        ["remaining", "remaining", t.routeRemaining, 9, 1],
      ]) {
        map.addLayer({
          id,
          type: "line",
          source,
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": color,
            "line-width": width,
            "line-opacity": opacity,
          },
        });
      }
      ensureChevronImage();
      map.addLayer({
        id: "route-chevron",
        type: "symbol",
        source: "route-arrows",
        layout: {
          "icon-image": "route-chevron",
          "icon-size": 0.82,
          "icon-rotate": ["get", "bearing"],
          "icon-rotation-alignment": "map",
          "icon-pitch-alignment": "map",
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      });
    }
    if (!character) {
      character = createMessengerLayer(
        getFrame,
        reduced,
        options.character,
        profile.boost,
      );
    } else {
      character.setScale?.(profile.boost);
    }
    if (!map.getLayer("messenger-3d")) map.addLayer(character);
    ready = true;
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
        addOverlay();
        for (const [coordinate, name, className] of [
          [route.coordinates[0], originName, "home"],
          [route.coordinates.at(-1), destName, "station"],
        ]) {
          const element = document.createElement("div");
          element.className = "place-marker " + className;
          element.innerHTML = "<span></span><i></i>";
          element.querySelector("span").textContent = name;
          if (className === "home") element.classList.add("nearby");
          pointMarkers.push(
            new maplibregl.Marker({
              element,
              anchor: "bottom",
              offset: [0, -3],
            })
              .setLngLat(coordinate)
              .addTo(map),
          );
        }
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
    map.remove();
    throw error;
  }

  let themeSwitchId = 0;
  async function setTheme(nextTheme) {
    const next = nextTheme === "dark" ? "dark" : "light";
    if (next === theme) return;
    theme = next;
    const id = ++themeSwitchId;
    const url = await resolveStyle(theme);
    if (id !== themeSwitchId || disposed) return;
    if (fallbackUsed[theme]) {
      options.onFallback?.(true);
      onNotice?.("대체 지도로 연결했어요");
    }
    ready = false;
    map.once("style.load", () => {
      if (id !== themeSwitchId || disposed) return;
      applyTheme(map, theme);
      addOverlay();
      map.setPadding(mode === "following" ? padding() : padding());
    });
    map.setStyle(url);
  }

  return {
    map,
    follow,
    overview,
    north() {
      returnUntil = 0;
      changeMode("free");
      map.easeTo({ bearing: 0, duration: reduced ? 0 : 500 });
    },
    setCharacter(id) {
      character?.setCharacter?.(id);
    },
    setTheme,
    get theme() {
      return theme;
    },
    update(now, dt, force = false) {
      if (!ready) return;
      const frame = getFrame();
      if (pointMarkers.length === 2) {
        pointMarkers[0]
          .getElement()
          .classList.toggle(
            "nearby",
            mode !== "overview" && frame.traveled < 130,
          );
        pointMarkers[1]
          .getElement()
          .classList.toggle(
            "nearby",
            mode !== "overview" && route.distance - frame.traveled < 90,
          );
      }
      if (mode === "following" && now >= returnUntil) {
        const p = frame.position;
        const blend = force ? 1 : 1 - Math.exp(-dt * 10);
        const bearing =
          map.getBearing() +
          angleDifference(map.getBearing(), p.bearing) * blend;
        map.jumpTo({ center: p.coordinate, bearing });
      }
      const passedSource = map.getSource("passed");
      const remainingSource = map.getSource("remaining");
      if (
        passedSource &&
        remainingSource &&
        (force || now - lastRouteUpdate > 70) &&
        frame.traveled !== lastTraveled
      ) {
        const split = route.split(frame.traveled);
        passedSource.setData(split.passed);
        remainingSource.setData(split.remaining);
        lastTraveled = frame.traveled;
        lastRouteUpdate = now;
      }
      const arrowSource = map.getSource("route-arrows");
      if (arrowSource && (force || now - lastArrowUpdate > 100)) {
        const spacing = Math.max(
          14,
          Math.min(
            240,
            (50 *
              40075016 *
              Math.cos((frame.position.coordinate[1] * Math.PI) / 180)) /
              (512 * Math.pow(2, map.getZoom())),
          ),
        );
        const phase = reduced ? 0 : ((now / 1000) * 8) % spacing;
        if (
          force ||
          phase !== lastArrowPhase ||
          lastArrowTraveled !== frame.traveled
        ) {
          arrows.features = [];
          for (
            let d = frame.traveled + 9 + phase;
            d < route.distance - 5;
            d += spacing
          ) {
            const p = route.sample(d);
            arrows.features.push({
              type: "Feature",
              properties: { bearing: p.bearing },
              geometry: { type: "Point", coordinates: p.coordinate },
            });
          }
          arrowSource.setData(arrows);
          lastArrowPhase = phase;
          lastArrowTraveled = frame.traveled;
        }
        lastArrowUpdate = now;
      }
      map.triggerRepaint();
    },
    get diagnostics() {
      const p = map.project(getFrame().position.coordinate);
      return {
        mode,
        loaded: ready,
        zoom: map.getZoom(),
        pitch: map.getPitch(),
        bearing: map.getBearing(),
        characterScreen: { x: p.x, y: p.y },
        routeScreen: [
          map.project(route.coordinates[0]),
          map.project(route.coordinates.at(-1)),
        ].map((p) => ({
          x: p.x,
          y: p.y,
        })),
        tileResponses,
        style: resolvedStyles[theme] || STYLE_URLS[theme].primary,
        theme,
        lastMapError: lastError,
        visibleMapFeatures: map
          .queryRenderedFeatures()
          .filter(
            (f) => !["passed", "remaining", "route-arrows"].includes(f.source),
          ).length,
        ...(character?.diagnostics || {}),
      };
    },
    dispose() {
      disposed = true;
      observer.disconnect();
      pointMarkers.forEach((m) => m.remove());
      map.remove();
    },
  };
}
