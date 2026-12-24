import * as maplibregl from "maplibre-gl";
import mapWorkerURL from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
maplibregl.setWorkerUrl(mapWorkerURL);
import "maplibre-gl/dist/maplibre-gl.css";
import { createMessengerLayer } from "./messenger.js";
import { angleDifference } from "./journey.js";

const STYLE =
  "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";
const FALLBACK_STYLE = "https://tiles.openfreemap.org/styles/dark";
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
  let selectedStyle = STYLE;
  try {
    const check = await fetch(STYLE, { signal: AbortSignal.timeout(8000) });
    if (!check.ok) throw new Error("style unavailable");
    // Keep the provider's style URL intact; MapLibre handles vector tiles and glyphs.
    await check.json();
  } catch {
    selectedStyle = FALLBACK_STYLE;
    onNotice("대체 다크 지도로 연결했어요");
    document.querySelector(".map-credit").innerHTML =
      '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a> · <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> · OpenMapTiles';
  }
  const initial = route.sample(0);
  const map = new maplibregl.Map({
    container,
    style: selectedStyle,
    center: initial.coordinate,
    zoom: 17.8,
    pitch: 58,
    bearing: initial.bearing,
    pixelRatio: Math.min(devicePixelRatio, 2),
    canvasContextAttributes: { antialias: true },
    attributionControl: false,
    maxPitch: 65,
    minZoom: 11,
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
    bottom: 0,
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
      onNotice("일부 지도 정보를 불러오지 못했어요. 네트워크를 확인해주세요.");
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
      zoom: 17.8,
      pitch: 58,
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
  const empty = { type: "FeatureCollection", features: [] };
  const arrows = { type: "FeatureCollection", features: [] };
  const pointMarkers = [];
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
        for (const layer of map.getStyle().layers) {
          if (layer.type === "background")
            map.setPaintProperty(layer.id, "background-color", "#242830");
          if (
            layer.type === "fill" &&
            ["landcover", "landuse", "landuse_residential"].includes(layer.id)
          )
            map.setPaintProperty(layer.id, "fill-color", "#252a32");
          if (layer.type === "fill" && layer.id.includes("building")) {
            map.setPaintProperty(layer.id, "fill-color", "#343c48");
            map.setPaintProperty(layer.id, "fill-outline-color", "#485262");
          }
          if (layer.type === "line" && layer["source-layer"] === "roads") {
            map.setPaintProperty(
              layer.id,
              "line-color",
              layer.id.includes("case") ? "#353e4b" : "#697486",
            );
          }
          if (layer.type === "symbol" && layer.layout?.["text-field"]) {
            const localField = JSON.parse(
              JSON.stringify(layer.layout["text-field"]).replaceAll(
                '"name:en"',
                '"name:ko"',
              ),
            );
            map.setLayoutProperty(layer.id, "text-field", localField);
            map.setPaintProperty(layer.id, "text-color", "#cfd9e6");
            map.setPaintProperty(layer.id, "text-halo-color", "#1b2028");
            // 도로명·지명·건물번호를 조금 더 또렷하게(내비 가독성)
            const size = layer.layout["text-size"];
            const boost = (v) => Math.min(Math.round(v * 1.3), 16);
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
        }
        const split = route.split(0);
        map.addSource("passed", { type: "geojson", data: split.passed });
        map.addSource("remaining", { type: "geojson", data: split.remaining });
        map.addSource("route-arrows", { type: "geojson", data: empty });
        for (const [id, color, width, opacity] of [
          ["passed", "#8b929c", 8, 0.9],
          ["remaining-casing", "#0b264c", 14, 0.7],
          ["remaining", "#2b7fff", 9, 1],
        ]) {
          map.addLayer({
            id,
            type: "line",
            source: id === "passed" ? "passed" : "remaining",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: {
              "line-color": color,
              "line-width": width,
              "line-opacity": opacity,
            },
          });
        }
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
        map.addImage("route-chevron", ctx.getImageData(0, 0, 28, 36), {
          pixelRatio: 2,
        });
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
        for (const [coordinate, name, className] of [
          [route.coordinates[0], originName, "home"],
          [route.coordinates.at(-1), destName, "station"],
        ]) {
          const element = document.createElement("div");
          element.className = "place-marker " + className;
          element.innerHTML = "<span>" + name + "</span><i></i>";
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
        character = createMessengerLayer(
          getFrame,
          reduced,
          options.character,
        );
        map.addLayer(character);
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
    map.remove();
    throw error;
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
    update(now, dt, force = false) {
      if (!ready) return;
      const frame = getFrame();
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
      if (mode === "following" && now >= returnUntil) {
        const p = frame.position;
        const blend = force ? 1 : 1 - Math.exp(-dt * 10);
        const bearing =
          map.getBearing() +
          angleDifference(map.getBearing(), p.bearing) * blend;
        map.jumpTo({ center: p.coordinate, bearing });
      }
      if (
        (force || now - lastRouteUpdate > 70) &&
        frame.traveled !== lastTraveled
      ) {
        const split = route.split(frame.traveled);
        map.getSource("passed").setData(split.passed);
        map.getSource("remaining").setData(split.remaining);
        lastTraveled = frame.traveled;
        lastRouteUpdate = now;
      }
      if (force || now - lastArrowUpdate > 100) {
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
          map.getSource("route-arrows").setData(arrows);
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
        style: selectedStyle,
        lastMapError: lastError,
        visibleMapFeatures: map
          .queryRenderedFeatures()
          .filter(
            (f) => !["passed", "remaining", "route-arrows"].includes(f.source),
          ).length,
        ...character.diagnostics,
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
