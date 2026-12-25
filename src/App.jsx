import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button, Slider, Toast } from "@toss/tds-mobile";
import { createNavigationMap } from "./navigation-map.js";
import { createPlanMap } from "./plan-map.js";
import {
  Journey,
  distanceText,
  haversineMeters,
} from "./journey.js";
import {
  LIMITS,
  TIME_MODES,
  DEFAULT_CHARACTER_ID,
  DEFAULT_SEAL_ID,
  PayloadError,
  normalizePayload,
  decodePayload,
  reversePayload,
  realtimeRemaining,
  formatDuration,
  modeFromPayload,
  deliveryCode,
  mailboxId,
  extractEncodedFromHash,
} from "./payload.js";
import { reversePlace, fetchRoute } from "./geo.js";
import { loadMailbox, saveMailboxEntry, removeMailboxEntry } from "./mailbox.js";
import { loadRecentPlaces, saveRecentPlace } from "./recents.js";
import { planEtaText, recipientEtaText } from "./eta.js";
import { locate, locateFailureMessage } from "./location.js";
import { getEntryScheme, subscribeTossBack, closeTossScreen } from "./toss.js";
import {
  PLACES,
  clonePlace,
  demoDestinationFor,
} from "./places.js";
import { CHARACTER_LIST, avatarSvg } from "./characters.js";
import Icon from "./icons.jsx";
import ComposeSheet, { TIME_SHORT } from "./ComposeSheet.jsx";
import LetterSheet from "./LetterSheet.jsx";
import MailboxSheet from "./MailboxSheet.jsx";
import SearchOverlay from "./SearchOverlay.jsx";

const BASE_URL = import.meta.env.BASE_URL;

const DEMO_BODY =
  "바쁜 하루 속에서도\n네 생각이 나서 편지를 보냈어.\n\n조금 돌아오고, 조금 느렸지만\n전하고 싶은 마음만큼은 그대로야.\n\n오늘 하루도 수고했어.\n우리, 곧 만나자.";

const INITIAL_UI = {
  state: "ready",
  traveled: 0,
  progress: 0,
  remaining: 0,
  seconds: LIMITS.previewSeconds,
  arrivalText: "",
  direction: { type: "straight", label: "직진", distance: 0 },
  live: false,
};

const INITIAL_PLAN = {
  origin: null,
  dest: null,
  character: DEFAULT_CHARACTER_ID,
  timeMode: "preview",
  route: null,
  distance: 0,
  duration: 0,
  fallback: false,
  routeState: "idle",
  routeError: "",
};

function inAppUrl(encoded) {
  return `${location.origin}${location.pathname}#m=${encoded}`;
}

function extractEntryEncoded() {
  if (typeof location !== "undefined") {
    const fromHash = extractEncodedFromHash(location.hash);
    if (fromHash) return fromHash;
    try {
      const fromSearch = new URLSearchParams(location.search).get("m");
      if (fromSearch) return fromSearch;
    } catch {
      // ignore
    }
  }
  const scheme = getEntryScheme();
  if (scheme) {
    const queryAt = scheme.indexOf("?");
    if (queryAt >= 0) {
      const encoded = extractEncodedFromHash(scheme.slice(queryAt));
      if (encoded) return encoded;
    }
    const hashAt = scheme.indexOf("#");
    if (hashAt >= 0) {
      const encoded = extractEncodedFromHash(scheme.slice(hashAt));
      if (encoded) return encoded;
    }
  }
  return null;
}

function durationMinutesText(seconds) {
  const total = Math.max(60, Math.round(seconds || 0));
  if (total < 3600) return `${Math.max(1, Math.round(total / 60))}분`;
  const h = Math.floor(total / 3600);
  const m = Math.round((total % 3600) / 60);
  return m ? `${h}시간 ${m}분` : `${h}시간`;
}

function labelsFor(context, state, routeDistance) {
  const live = context.realtime && !context.replaying;
  const p = context.payload;
  const demo = context.kind === "demo";
  const status = live
    ? {
        ready: "실시간 대기",
        running: "실시간 이동 중",
        paused: "잠시 멈춤",
        arrived: "도착 완료",
      }[state]
    : {
        ready: "출발 준비",
        running: "배달 중",
        paused: "잠시 쉬는 중",
        arrived: "배달 완료",
      }[state];
  const caption = live
    ? {
        ready: `${p.s} → ${p.r} · 출발 준비`,
        running: `${p.s} → ${p.r} · 실시간으로 달려오는 중`,
        paused: "서두르지 않아도, 마음은 꼭 도착하니까요",
        arrived: "편지가 무사히 도착했어요. 봉인을 열어보세요",
      }[state]
    : demo
      ? {
          ready: `당신의 마음을 품고, ${p.d.n}으로`,
          running: "편지 한 통, 발걸음으로 전하는 안부",
          paused: "서두르지 않아도, 마음은 꼭 도착하니까요",
          arrived: "편지가 무사히 도착했어요. 봉인을 열어보세요",
        }[state]
      : {
          ready: `${p.s} → ${p.r} · 출발 준비`,
          running: `${p.s} → ${p.r} · 마음이 달려가는 중`,
          paused: "서두르지 않아도, 마음은 꼭 도착하니까요",
          arrived: "편지가 무사히 도착했어요. 봉인을 열어보세요",
        }[state];
  const progressLabel = {
    ready: demo ? "편지를 보내볼까요?" : "편지가 출발할 준비가 됐어요",
    running: "마음을 전하는 중",
    paused: "잠시 숨을 고르고 있어요",
    arrived: `${distanceText(routeDistance)}를 달려온 마음`,
  }[state];
  return { status, caption, progressLabel };
}

function secondsLabel(seconds) {
  if (seconds >= 60) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return (
      <>
        {m}
        <small>분</small>
        {s > 0 && (
          <>
            {" "}
            {s}
            <small>초</small>
          </>
        )}
      </>
    );
  }
  return (
    <>
      {seconds}
      <small>초</small>
    </>
  );
}

export default function App() {
  const [phase, setPhase] = useState("loading");
  const [errorText, setErrorText] = useState("");
  const [linkErrorText, setLinkErrorText] = useState("");
  const [ctx, setCtx] = useState(null);
  const ctxRef = useRef(null);
  const [ui, setUi] = useState(INITIAL_UI);
  const [routeDistance, setRouteDistance] = useState(0);
  const [toast, setToast] = useState({ open: false, text: "", key: 0 });
  const [theme, setTheme] = useState("light");
  const themeRef = useRef("light");
  const [mapMode, setMapMode] = useState("following");
  const [loc, setLoc] = useState({ state: "idle", place: null });
  const locRef = useRef(loc);
  const [sheet, setSheet] = useState(null);
  const [compose, setCompose] = useState(null);
  const composeRef = useRef(null);
  const [letterOpen, setLetterOpen] = useState(false);
  const [mailbox, setMailbox] = useState([]);
  const [recents, setRecents] = useState([]);
  const [openFreeMapCredit, setOpenFreeMapCredit] = useState(false);
  const phaseRef = useRef(phase);
  const sheetRef = useRef(sheet);
  const letterOpenRef = useRef(letterOpen);
  const navigatingRef = useRef(false);

  // v5: view = 경로 정하기(plan) · 가운데 핀 피커(pick) · 주행(journey)
  const [view, setView] = useState("loading");
  const viewRef = useRef("loading");
  const changeView = useCallback((next) => {
    viewRef.current = next;
    setView(next);
  }, []);

  const [plan, setPlan] = useState(null);
  const planRef = useRef(null);
  const [pick, setPick] = useState(null);
  const pickRef = useRef(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchOpenRef = useRef(false);
  const [mapPad, setMapPad] = useState({ top: 84, bottom: 300 });
  const mapPadRef = useRef(mapPad);
  const planMapRef = useRef(null);
  const planMapSeqRef = useRef(0);
  const planRouteSeqRef = useRef(0);
  const pickBootRef = useRef(null);
  const pickTimerRef = useRef(null);
  const pickResolveSeqRef = useRef(0);
  // 프로그램이 지도를 옮기는 동안(패딩 변경·jumpTo·탭 이동)에는 moveend 를 사용자 이동으로 보지 않는다.
  const pickSuppressUntilRef = useRef(0);
  const pickDebugRef = useRef({ programmatic: 0, moveEnds: 0, suppressed: 0 });
  const demoBusyRef = useRef(false);
  const planTopRef = useRef(null);
  const planBottomRef = useRef(null);

  const mapElRef = useRef(null);
  const compassNeedleRef = useRef(null);
  const routeRef = useRef(null);
  const journeyRef = useRef(null);
  const navRef = useRef(null);
  const rafRef = useRef(null);
  const lastTimeRef = useRef(0);
  const lastUiRef = useRef(0);
  const scrubbingRef = useRef(false);
  const wasRunningRef = useRef(false);
  const arrivalRef = useRef({ elapsed: 0, shown: false });
  const overlayRef = useRef(false);
  const refreshUiRef = useRef(null);

  useEffect(() => {
    locRef.current = loc;
  }, [loc]);
  useEffect(() => {
    pickRef.current = pick;
  }, [pick]);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  useEffect(() => {
    sheetRef.current = sheet;
  }, [sheet]);
  useEffect(() => {
    letterOpenRef.current = letterOpen;
  }, [letterOpen]);
  useEffect(() => {
    searchOpenRef.current = searchOpen;
  }, [searchOpen]);
  useEffect(() => {
    composeRef.current = compose;
  }, [compose]);
  useEffect(() => {
    document.documentElement.dataset.rmView = view;
  }, [view]);
  useLayoutEffect(() => {
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty("--plan-pad-top", `${mapPad.top}px`);
    rootStyle.setProperty("--plan-pad-bottom", `${mapPad.bottom}px`);
  }, [mapPad]);
  useEffect(() => {
    overlayRef.current =
      phase !== "ready" ||
      Boolean(sheet) ||
      letterOpen ||
      Boolean(pick) ||
      searchOpen;
  }, [phase, sheet, letterOpen, pick, searchOpen]);

  const notify = useCallback((text) => {
    if (!text) return;
    setToast({ open: true, text, key: Date.now() });
  }, []);
  const closeToast = useCallback(() => {
    setToast((current) => (current.open ? { ...current, open: false } : current));
  }, []);
  // TDS Toast는 onClose가 바뀌면 닫힘 타이머가 다시 시작된다(주행 중 100ms 리렌더로
  // 타이머가 계속 리셋되는 것을 막기 위해) 여기서도 한 번 더 확실히 닫아 준다.
  useEffect(() => {
    if (!toast.open) return undefined;
    const timer = setTimeout(closeToast, 2600);
    return () => clearTimeout(timer);
  }, [toast.open, toast.text, toast.key, closeToast]);

  const patchContext = useCallback((patch) => {
    const current = ctxRef.current;
    if (!current) return;
    Object.assign(current, patch);
    setCtx({ ...current });
  }, []);

  const getFrame = useCallback(() => {
    const route = routeRef.current;
    const journey = journeyRef.current;
    return {
      position: route.sample(journey.traveled),
      state: journey.state,
      traveled: journey.traveled,
      scrubbing: scrubbingRef.current,
    };
  }, []);

  const refreshUI = useCallback(() => {
    const journey = journeyRef.current;
    const route = routeRef.current;
    const context = ctxRef.current;
    if (!journey || !route || !context) return;
    const p = context.payload;
    const live = context.realtime && !context.replaying;
    const seconds = live
      ? realtimeRemaining(p)
      : Math.ceil(journey.remaining / journey.speed);
    const arrival = live
      ? new Date(p.st + p.du * 1000)
      : new Date(Date.now() + seconds * 1000);
    let arrivalText = "";
    try {
      const clock = new Intl.DateTimeFormat("ko-KR", {
        hour: "numeric",
        minute: "2-digit",
      }).format(arrival);
      arrivalText = journey.state === "arrived" ? "배달 완료" : `${clock} 도착`;
    } catch {
      arrivalText = journey.state === "arrived" ? "배달 완료" : "";
    }
    setUi({
      state: journey.state,
      traveled: journey.traveled,
      progress: journey.progress,
      remaining: journey.remaining,
      seconds,
      arrivalText,
      direction: route.guidance(journey.traveled),
      live,
    });
  }, []);
  refreshUiRef.current = refreshUI;

  const setupJourney = useCallback(() => {
    const context = ctxRef.current;
    const route = routeRef.current;
    if (!context || !route) return;
    const p = context.payload;
    arrivalRef.current = { elapsed: 0, shown: false };
    scrubbingRef.current = false;
    lastTimeRef.current = 0;
    const live = context.realtime && !context.replaying;
    if (context.kind === "demo") {
      journeyRef.current = new Journey(
        route.distance,
        route.distance / LIMITS.previewSeconds,
      );
    } else if (live) {
      journeyRef.current = new Journey(route.distance, route.distance / p.du);
      journeyRef.current.syncElapsed((Date.now() - p.st) / 1000, p.du);
    } else {
      const duration = context.replaying ? Math.min(p.du, 60) : p.du;
      journeyRef.current = new Journey(route.distance, route.distance / duration);
      if (context.kind === "shared" && !context.replaying)
        journeyRef.current.state = "running";
    }
    refreshUI();
  }, [refreshUI]);

  /* ------------------------------ Demo route ------------------------------ */

  const rebuildDemoFrom = useCallback(
    async (coord) => {
      const place = await reversePlace(coord);
      const origin = { n: place.n, c: coord };
      const dest = demoDestinationFor(coord);
      const result = await fetchRoute(origin.c, dest.c, {
        signal: AbortSignal.timeout(12000),
      });
      const previous = ctxRef.current;
      const payload = normalizePayload({
        v: 3,
        s: "나",
        r: dest.n,
        o: origin,
        d: dest,
        t: previous?.payload?.t || "오늘도, 잘 도착했어.",
        b: previous?.payload?.b || DEMO_BODY,
        ch: previous?.payload?.ch || DEFAULT_CHARACTER_ID,
        md: "preview",
        st: Date.now(),
        du: LIMITS.previewSeconds,
      });
      const nextContext = {
        kind: "demo",
        payload,
        fallback: result.fallback,
        realtime: false,
        replaying: false,
        skipped: false,
      };
      ctxRef.current = nextContext;
      setCtx({ ...nextContext });
      routeRef.current = result.route;
      setRouteDistance(result.route.distance);
      setupJourney();
      navRef.current?.dispose();
      navRef.current = null;
      const nav = await createNavigationMap(
        mapElRef.current,
        result.route,
        getFrame,
        setMapMode,
        notify,
        {
          originName: origin.n,
          destName: dest.n,
          character: payload.ch,
          theme: themeRef.current,
          onFallback: () => setOpenFreeMapCredit(true),
        },
      );
      navRef.current = nav;
      refreshUI();
      if (result.fallback)
        notify("실제 경로를 불러오지 못해 곡선 경로로 안내해요");
    },
    [getFrame, notify, refreshUI, setupJourney],
  );

  const retryLocate = useCallback(async () => {
    if (locRef.current.state === "locating") return;
    setLoc({ state: "locating", place: null });
    notify("내 위치를 찾고 있어요…");
    const result = await locate();
    if (result.ok) {
      const place = await reversePlace(result.coord);
      const nextLoc = { state: "ok", place: { n: place.n, c: result.coord } };
      setLoc(nextLoc);
      locRef.current = nextLoc;
      const context = ctxRef.current;
      if (context?.kind === "demo" && phaseRef.current === "ready") {
        notify("내 위치에서 출발하는 길로 바꿨어요");
        try {
          await rebuildDemoFrom(result.coord);
        } catch {
          notify("경로를 다시 만들지 못했어요. 잠시 후 다시 시도해주세요.");
        }
      } else {
        notify("내 위치를 확인했어요");
      }
    } else {
      setLoc({ state: result.reason || "unavailable", place: null });
      notify(locateFailureMessage(result));
    }
  }, [notify, rebuildDemoFrom]);

  /* --------------------------- Plan (지도 탐색) --------------------------- */

  const patchPlan = useCallback((patch) => {
    const cur = planRef.current || INITIAL_PLAN;
    const next = {
      ...cur,
      ...(typeof patch === "function" ? patch(cur) : patch),
    };
    planRef.current = next;
    setPlan(next);
    return next;
  }, []);

  const updatePick = useCallback((patch) => {
    const cur = pickRef.current;
    if (!cur) return;
    const next = typeof patch === "function" ? patch(cur) : { ...cur, ...patch };
    pickRef.current = next;
    setPick(next);
  }, []);

  // 위치 권한이 없어 출발지가 비어 있을 때: 지금 지도 가운데를 출발지로 잡는다.
  const ensurePlanOrigin = useCallback(async () => {
    let p = planRef.current || INITIAL_PLAN;
    if (p.origin) return p;
    const center = planMapRef.current?.getCenter?.() || PLACES.home.c;
    const coord = [Number(center[0].toFixed(6)), Number(center[1].toFixed(6))];
    const rp = await reversePlace(coord);
    p = patchPlan({ origin: { n: rp.n, c: coord, full: rp.full || "" } });
    notify("지도 가운데를 출발지로 잡았어요");
    return p;
  }, [notify, patchPlan]);

  const programmaticPickMove = useCallback((coord, zoom) => {
    pickDebugRef.current.programmatic += 1;
    pickSuppressUntilRef.current = performance.now() + 800;
    planMapRef.current?.setCenter(coord, zoom, false);
  }, []);

  const schedulePickResolve = useCallback((coord) => {
    clearTimeout(pickTimerRef.current);
    const seq = ++pickResolveSeqRef.current;
    pickTimerRef.current = setTimeout(async () => {
      if (!pickRef.current) return;
      const place = await reversePlace(coord);
      const latest = pickRef.current;
      if (!latest || seq !== pickResolveSeqRef.current) return;
      // 그 사이 사용자가 지도를 또 움직였으면 늦게 온 응답은 버린다.
      if (
        Math.abs(latest.coord[0] - coord[0]) > 0.00005 ||
        Math.abs(latest.coord[1] - coord[1]) > 0.00005
      )
        return;
      const next = {
        ...latest,
        name: place.n,
        full: place.full || "",
        status: "resolved",
      };
      pickRef.current = next;
      setPick(next);
    }, 400);
  }, []);

  const handlePlanMoveEnd = useCallback(
    (center) => {
      if (viewRef.current !== "pick" || !pickRef.current) return;
      pickDebugRef.current.moveEnds += 1;
      if (performance.now() < pickSuppressUntilRef.current) {
        pickDebugRef.current.suppressed += 1;
        return;
      }
      const coord = [Number(center[0].toFixed(6)), Number(center[1].toFixed(6))];
      updatePick({ coord, status: "resolving", name: "", full: "" });
      schedulePickResolve(coord);
    },
    [schedulePickResolve, updatePick],
  );

  const handlePlanClick = useCallback(
    (coord) => {
      if (viewRef.current !== "pick" || !pickRef.current) return;
      const c = [Number(coord[0].toFixed(6)), Number(coord[1].toFixed(6))];
      updatePick({ coord: c, status: "resolving", name: "", full: "" });
      // 지도를 누른 곳으로 핀을 옮긴다(핀은 항상 지도 가운데).
      pickSuppressUntilRef.current = performance.now() + 600;
      const zoom = planMapRef.current?.getZoom?.();
      planMapRef.current?.setCenter(c, zoom, true);
      schedulePickResolve(c);
    },
    [schedulePickResolve, updatePick],
  );

  const refreshPlanRoute = useCallback(
    async (p) => {
      const seq = ++planRouteSeqRef.current;
      const map = planMapRef.current;
      if (!p.origin || !p.dest) {
        map?.setRoute(null);
        patchPlan({
          route: null,
          distance: 0,
          duration: 0,
          fallback: false,
          routeState: "idle",
          routeError: "",
        });
        return;
      }
      if (haversineMeters(p.origin.c, p.dest.c) < 20) {
        map?.setRoute(null);
        patchPlan({
          route: null,
          distance: 0,
          duration: 0,
          fallback: false,
          routeState: "error",
          routeError: "출발지와 도착지가 너무 가까워요. 조금 더 멀리 골라주세요.",
        });
        return;
      }
      map?.setRoute(null);
      patchPlan({ routeState: "loading", routeError: "" });
      let result;
      try {
        result = await fetchRoute(p.origin.c, p.dest.c, {
          signal: AbortSignal.timeout(12000),
        });
      } catch {
        if (seq !== planRouteSeqRef.current) return;
        patchPlan({
          route: null,
          distance: 0,
          duration: 0,
          routeState: "error",
          routeError: "경로를 찾지 못했어요. 잠시 후 다시 시도해주세요.",
        });
        return;
      }
      if (seq !== planRouteSeqRef.current) return;
      const route = result.route;
      const duration = Number.isFinite(route.osrmDuration)
        ? route.osrmDuration
        : Math.max(60, Math.round(route.distance / 6.9));
      planMapRef.current?.setRoute(route);
      planMapRef.current?.fitRoute(route);
      patchPlan({
        route,
        distance: route.distance,
        duration,
        fallback: result.fallback,
        routeState: "ready",
        routeError: "",
      });
      if (result.fallback)
        notify("실제 경로를 불러오지 못해 곡선 경로로 안내해요");
    },
    [notify, patchPlan],
  );

  const mountPlanMap = useCallback(
    async ({ center, zoom }) => {
      const seq = ++planMapSeqRef.current;
      const map = await createPlanMap(mapElRef.current, {
        center,
        zoom,
        theme: themeRef.current,
        onMoveEnd: handlePlanMoveEnd,
        onClick: handlePlanClick,
        onFallback: () => setOpenFreeMapCredit(true),
        onNotice: notify,
      });
      if (seq !== planMapSeqRef.current) {
        map.dispose();
        return null;
      }
      planMapRef.current = map;
      map.setPadding(mapPadRef.current);
      const p = planRef.current;
      if (p) {
        map.setMarkers({ origin: p.origin, dest: p.dest });
        if (p.route) map.setRoute(p.route);
      }
      return map;
    },
    [handlePlanClick, handlePlanMoveEnd, notify],
  );

  const startPick = useCallback(
    async (target, kind) => {
      const p = planRef.current || INITIAL_PLAN;
      const comp = composeRef.current;
      const existing =
        target === "compose"
          ? kind === "origin"
            ? comp?.origin
            : comp?.dest
          : kind === "origin"
            ? p.origin
            : p.dest;
      setSearchOpen(false);
      setSheet(null);

      if (!planMapRef.current) {
        // 주행 화면 위에서 연 피커(편지 쓰기의 지도 찍기): 주행 지도를 내리고
        // 경로 정하기 지도로 바꾼 뒤 가운데 핀을 띄운다.
        navRef.current?.dispose();
        navRef.current = null;
        setLetterOpen(false);
        if (target === "compose" && comp?.origin && comp?.dest) {
          patchPlan({
            origin: { n: comp.origin.n, c: [...comp.origin.c] },
            dest: { n: comp.dest.n, c: [...comp.dest.c] },
            routeError: "",
          });
        }
        changeView("plan");
        try {
          await mountPlanMap({
            center:
              existing?.c || comp?.origin?.c || p.origin?.c || PLACES.home.c,
            zoom: existing ? 16.5 : 16.2,
          });
        } catch {
          notify("지도를 열지 못했어요. 잠시 후 다시 시도해주세요.");
          return;
        }
      }

      const mapCenter = planMapRef.current?.getCenter?.() || PLACES.home.c;
      const center = existing?.c || p.origin?.c || mapCenter;
      const next = {
        target,
        kind,
        coord: [center[0], center[1]],
        name: existing?.n || "",
        full: existing?.full || "",
        status: existing?.n ? "resolved" : "idle",
      };
      pickBootRef.current = {
        coord: [center[0], center[1]],
        zoom: existing ? 16.5 : 16.2,
        hadName: Boolean(existing?.n),
      };
      // 피커로 바뀌며 패딩이 달라질 때 생기는 moveend는 사용자 이동이 아니다.
      pickSuppressUntilRef.current = performance.now() + 900;
      pickRef.current = next;
      setPick(next);
      changeView("pick");
    },
    [changeView, mountPlanMap, notify, patchPlan],
  );

  const cancelPick = useCallback(() => {
    const cur = pickRef.current;
    clearTimeout(pickTimerRef.current);
    pickResolveSeqRef.current += 1;
    pickRef.current = null;
    setPick(null);
    changeView("plan");
    if (cur?.target === "compose") setSheet("compose");
  }, [changeView]);

  const confirmPick = useCallback(() => {
    const cur = pickRef.current;
    if (!cur || cur.status !== "resolved" || !cur.name) return;
    clearTimeout(pickTimerRef.current);
    pickResolveSeqRef.current += 1;
    const place = {
      n: cur.name,
      c: [cur.coord[0], cur.coord[1]],
      full: cur.full || "",
    };
    pickRef.current = null;
    setPick(null);
    changeView("plan");
    if (cur.target === "compose") {
      const nextCompose = {
        ...(composeRef.current || {}),
        [cur.kind]: { n: place.n, c: place.c },
        activeEndpoint: null,
        search: "",
        results: [],
        searchStatus: "",
        error: "",
      };
      composeRef.current = nextCompose;
      setCompose(nextCompose);
      // 피커를 닫은 뒤 깔리는 경로 정하기 지도도 같은 경로를 보여준다.
      if (nextCompose.origin && nextCompose.dest) {
        const nextPlan = patchPlan({
          origin: { n: nextCompose.origin.n, c: nextCompose.origin.c },
          dest: { n: nextCompose.dest.n, c: nextCompose.dest.c },
          routeError: "",
        });
        planMapRef.current?.setMarkers({
          origin: nextPlan.origin,
          dest: nextPlan.dest,
        });
        refreshPlanRoute(nextPlan);
      }
      setSheet("compose");
      notify(cur.kind === "origin" ? "출발지를 정했어요" : "도착지를 정했어요");
      return;
    }
    const p = planRef.current || INITIAL_PLAN;
    const next = patchPlan({ [cur.kind]: place, routeError: "" });
    planMapRef.current?.setMarkers({ origin: next.origin, dest: next.dest });
    refreshPlanRoute(next);
    notify(cur.kind === "origin" ? "출발지를 정했어요" : "도착지를 정했어요");
  }, [changeView, notify, patchPlan, refreshPlanRoute]);

  const swapPlan = useCallback(() => {
    const p = planRef.current;
    if (!p || (!p.origin && !p.dest)) return;
    const next = patchPlan({
      origin: p.dest,
      dest: p.origin,
      routeError: "",
    });
    planMapRef.current?.setMarkers({ origin: next.origin, dest: next.dest });
    refreshPlanRoute(next);
    if (next.origin && next.dest) notify("출발지와 도착지를 바꿨어요");
  }, [notify, patchPlan, refreshPlanRoute]);

  const swapFromPick = useCallback(() => {
    const cur = pickRef.current;
    if (!cur) return;
    const p = planRef.current || INITIAL_PLAN;
    const nextKind = cur.kind === "dest" ? "origin" : "dest";
    const nextPlan = patchPlan({
      origin: p.dest,
      dest: p.origin,
      routeError: "",
    });
    planMapRef.current?.setMarkers({
      origin: nextPlan.origin,
      dest: nextPlan.dest,
    });
    const nextPick = { ...cur, kind: nextKind };
    pickRef.current = nextPick;
    setPick(nextPick);
    notify(
      nextKind === "dest"
        ? "이제 도착지를 고르고 있어요"
        : "이제 출발지를 고르고 있어요",
    );
  }, [notify, patchPlan]);

  const handleSearchPick = useCallback(
    async (place) => {
      setSearchOpen(false);
      // 가운데 핀 피커에서 검색한 경우: 핀을 그 장소로 옮기고 주소를 바로 보여준다.
      if (viewRef.current === "pick" && pickRef.current) {
        const coord = [
          Number(place.c[0].toFixed(6)),
          Number(place.c[1].toFixed(6)),
        ];
        clearTimeout(pickTimerRef.current);
        pickResolveSeqRef.current += 1;
        pickSuppressUntilRef.current = performance.now() + 800;
        planMapRef.current?.setCenter(coord, 16.5, true);
        updatePick({
          coord,
          name: place.name || place.n,
          full: place.full || "",
          status: "resolved",
        });
        return;
      }
      const dest = {
        n: place.name || place.n,
        c: [place.c[0], place.c[1]],
        full: place.full || "",
      };
      let p = planRef.current || INITIAL_PLAN;
      if (!p.origin) {
        // 위치 권한이 없을 때: 지금 지도 가운데를 출발지로 잡는다.
        const center =
          planMapRef.current?.getCenter?.() || PLACES.home.c;
        const coord = [
          Number(center[0].toFixed(6)),
          Number(center[1].toFixed(6)),
        ];
        const rp = await reversePlace(coord);
        p = patchPlan({
          origin: { n: rp.n, c: coord, full: rp.full || "" },
        });
        notify("지도 가운데를 출발지로 잡았어요");
      }
      p = patchPlan({ dest, routeError: "" });
      planMapRef.current?.setMarkers({ origin: p.origin, dest: p.dest });
      planMapRef.current?.flyTo(dest.c, { zoom: 15.2 });
      refreshPlanRoute(p);
    },
    [notify, patchPlan, refreshPlanRoute, updatePick],
  );

  const locateForPlan = useCallback(async () => {
    if (locRef.current.state === "locating") return;
    const searching = { state: "locating", place: locRef.current.place };
    locRef.current = searching;
    setLoc(searching);
    notify("내 위치를 찾고 있어요…");
    const result = await locate();
    if (!result.ok) {
      const fail = { state: result.reason || "unavailable", place: null };
      locRef.current = fail;
      setLoc(fail);
      notify(locateFailureMessage(result));
      return;
    }
    const place = await reversePlace(result.coord);
    const origin = { n: place.n, c: result.coord, full: place.full || "" };
    const ok = { state: "ok", place: { n: place.n, c: result.coord } };
    locRef.current = ok;
    setLoc(ok);
    const p = patchPlan({ origin, routeError: "" });
    planMapRef.current?.setMarkers({ origin: p.origin, dest: p.dest });
    planMapRef.current?.flyTo(result.coord, { zoom: 15.2 });
    refreshPlanRoute(p);
    notify("내 위치를 출발지로 정했어요");
  }, [notify, patchPlan, refreshPlanRoute]);

  // v5.1 최근 보낸 곳 — 한 번 눌러 도착지로 다시 잡고 경로를 찾는다.
  const handleRecentPick = useCallback(
    async (place) => {
      const dest = {
        n: place.n,
        c: [Number(place.c[0]), Number(place.c[1])],
        full: place.full || "",
      };
      let p = await ensurePlanOrigin();
      p = patchPlan({ dest, routeError: "" });
      planMapRef.current?.setMarkers({ origin: p.origin, dest: p.dest });
      planMapRef.current?.flyTo(dest.c, { zoom: 15.2 });
      refreshPlanRoute(p);
    },
    [ensurePlanOrigin, patchPlan, refreshPlanRoute],
  );

  /* --------------------------------- Boot --------------------------------- */

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setMailbox(loadMailbox());
      setRecents(loadRecentPlaces());
      const encoded = extractEntryEncoded();
      let decoded = null;
      if (encoded) {
        try {
          decoded = await decodePayload(encoded);
        } catch (error) {
          if (cancelled) return;
          setLinkErrorText(
            error instanceof PayloadError
              ? error.message
              : "편지 링크가 손상됐거나 올바르지 않아요.",
          );
          setPhase("linkError");
          return;
        }
      }
      try {
        if (decoded) {
          // 공유 링크(#m=)로 열면 받는 사람 화면(주행)으로 바로 들어간다.
          const context = {
            kind: "shared",
            payload: decoded,
            fallback: false,
            realtime: decoded.md === "realtime",
            replaying: false,
            skipped: false,
            encoded,
          };
          const result = await fetchRoute(decoded.o.c, decoded.d.c, {
            signal: AbortSignal.timeout(12000),
          });
          const route = result.route;
          context.fallback = result.fallback;
          if (result.fallback)
            notify("실제 경로를 불러오지 못해 곡선 경로로 안내해요");
          saveMailboxEntry({
            id: mailboxId(decoded, "received"),
            direction: "received",
            at: Date.now(),
            sender: decoded.s,
            recipient: decoded.r,
            origin: decoded.o.n,
            dest: decoded.d.n,
            title: decoded.t,
            url: inAppUrl(encoded),
          });
          setMailbox(loadMailbox());
          if (cancelled) return;
          ctxRef.current = context;
          setCtx({ ...context });
          routeRef.current = route;
          setRouteDistance(route.distance);
          setupJourney();
          const nav = await createNavigationMap(
            mapElRef.current,
            route,
            getFrame,
            setMapMode,
            notify,
            {
              originName: context.payload.o.n,
              destName: context.payload.d.n,
              character: context.payload.ch,
              theme: themeRef.current,
              onFallback: () => setOpenFreeMapCredit(true),
            },
          );
          if (cancelled) {
            nav.dispose();
            return;
          }
          navRef.current = nav;
          changeView("journey");
          setPhase("ready");
        } else {
          // v5: 고정 데모 대신 지도 탐색(경로 정하기)으로 진입한다.
          let origin = null;
          let center = clonePlace(PLACES.home).c;
          let zoom = 12.4;
          const found = await locate();
          if (cancelled) return;
          if (found.ok) {
            const place = await reversePlace(found.coord);
            if (cancelled) return;
            origin = {
              n: place.n,
              c: [found.coord[0], found.coord[1]],
              full: place.full || "",
            };
            center = found.coord;
            zoom = 15.2;
            const ok = { state: "ok", place: { n: place.n, c: found.coord } };
            locRef.current = ok;
            setLoc(ok);
          } else {
            const fail = { state: found.reason || "unavailable", place: null };
            locRef.current = fail;
            setLoc(fail);
          }
          const initialPlan = {
            ...INITIAL_PLAN,
            origin,
            character: DEFAULT_CHARACTER_ID,
          };
          planRef.current = initialPlan;
          setPlan({ ...initialPlan });
          changeView("plan");
          const map = await createPlanMap(mapElRef.current, {
            center,
            zoom,
            theme: themeRef.current,
            onMoveEnd: handlePlanMoveEnd,
            onClick: handlePlanClick,
            onFallback: () => setOpenFreeMapCredit(true),
            onNotice: notify,
          });
          if (cancelled) {
            map.dispose();
            return;
          }
          planMapRef.current = map;
          map.setPadding(mapPadRef.current);
          map.setMarkers({ origin, dest: null });
          setPhase("ready");
        }
      } catch (error) {
        if (cancelled) return;
        console.error("배달 지도를 열 수 없습니다.", error);
        setErrorText(
          error?.message ||
            "WebGL을 지원하는 브라우저와 인터넷 연결이 필요해요.",
        );
        setPhase("error");
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ----------------------- Plan map padding / pin ----------------------- */

  // 지도 가운데(패딩을 뺀 보이는 영역의 중심)를 핀 자리로 쓴다.
  useLayoutEffect(() => {
    if (phase !== "ready" || (view !== "plan" && view !== "pick"))
      return undefined;
    const measure = () => {
      const topRect = planTopRef.current?.getBoundingClientRect();
      const bottomRect = planBottomRef.current?.getBoundingClientRect();
      const top = topRect ? Math.round(topRect.bottom + 10) : 84;
      const bottom = bottomRect
        ? Math.round(window.innerHeight - bottomRect.top + 8)
        : 300;
      if (mapPadRef.current.top === top && mapPadRef.current.bottom === bottom)
        return;
      mapPadRef.current = { top, bottom };
      setMapPad({ top, bottom });
      planMapRef.current?.setPadding({ top, bottom });
      const currentPlan = planRef.current;
      if (viewRef.current === "pick" && pickRef.current) {
        // 피커에 막 들어가는 중이면(jumpTo 전) 패딩 변경으로 생긴 중심을 주소로 찾지 않는다.
        if (pickBootRef.current) return;
        pickSuppressUntilRef.current = performance.now() + 500;
        const center = planMapRef.current?.getCenter?.();
        if (center) {
          const coord = [
            Number(center[0].toFixed(6)),
            Number(center[1].toFixed(6)),
          ];
          updatePick({ coord });
          schedulePickResolve(coord);
        }
      } else if (
        viewRef.current === "plan" &&
        currentPlan?.routeState === "ready" &&
        currentPlan?.route
      ) {
        // 카드 높이가 바뀌면(setPadding 이 fit 애니메이션을 가로채므로) 경로 전체가 다시 보이게 맞춘다.
        planMapRef.current?.fitRoute(currentPlan.route);
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (planTopRef.current) observer.observe(planTopRef.current);
    if (planBottomRef.current) observer.observe(planBottomRef.current);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [phase, view, schedulePickResolve, updatePick]);

  // 피커에 들어가면 지도를 고른 곳(또는 내 위치)으로 옮기고 주소를 찾는다.
  // (패딩은 앞선 layout effect가 이미 적용했다. pick 상태 변경으로 취소되지 않게 여기서 바로 옮긴다.)
  useEffect(() => {
    if (view !== "pick" || !pick) return;
    const boot = pickBootRef.current;
    if (!boot) return;
    pickBootRef.current = null;
    programmaticPickMove(boot.coord, boot.zoom);
    if (!boot.hadName) schedulePickResolve(boot.coord);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, pick]);

  /* ------------------------------ Animation ------------------------------ */

  useEffect(() => {
    if (phase !== "ready") return undefined;
    const loop = (now) => {
      if (viewRef.current !== "journey") {
        lastTimeRef.current = 0;
        rafRef.current = requestAnimationFrame(loop);
        return;
      }
      if (document.hidden) {
        lastTimeRef.current = 0;
        rafRef.current = requestAnimationFrame(loop);
        return;
      }
      if (!lastTimeRef.current) lastTimeRef.current = now;
      const dt = lastTimeRef.current
        ? Math.min((now - lastTimeRef.current) / 1000, 0.25)
        : 0;
      lastTimeRef.current = now;
      const journey = journeyRef.current;
      const context = ctxRef.current;
      if (journey && context) {
        const live = context.realtime && !context.replaying;
        if (!scrubbingRef.current) {
          if (live) {
            if (!context.skipped)
              journey.syncElapsed(
                (Date.now() - context.payload.st) / 1000,
                context.payload.du,
              );
          } else {
            journey.update(dt);
          }
        }
        if (
          journey.state === "arrived" &&
          !arrivalRef.current.shown &&
          !scrubbingRef.current
        ) {
          arrivalRef.current.elapsed += dt;
          if (arrivalRef.current.elapsed > 1) {
            arrivalRef.current.shown = true;
            setLetterOpen(true);
          }
        }
      }
      navRef.current?.update(now, dt);
      if (compassNeedleRef.current && navRef.current)
        compassNeedleRef.current.style.transform = `rotate(${-navRef.current.map.getBearing()}deg)`;
      if (now - lastUiRef.current > 100 && !overlayRef.current) {
        lastUiRef.current = now;
        refreshUiRef.current?.();
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [phase]);

  /* ---------------------------- Diagnostics ---------------------------- */

  useEffect(() => {
    if (phase !== "ready") return undefined;
    Object.defineProperty(window, "__MESSENGER__", {
      configurable: true,
      get: () => {
        const currentView = viewRef.current;
        if (currentView === "plan" || currentView === "pick") {
          const pm = planMapRef.current;
          const p = planRef.current || INITIAL_PLAN;
          const pk = pickRef.current;
          const dx = pm ? pm.diagnostics : {};
          return {
            view: currentView,
            ...dx,
            origin: p.origin?.n || "",
            originCoord: p.origin?.c || null,
            destination: p.dest?.n || "",
            destCoord: p.dest?.c || null,
            distance: p.distance || 0,
            duration: p.duration || 0,
            routePoints: dx.routePoints || 0,
            routeState: p.routeState || "idle",
            fallback: Boolean(p.fallback),
            character: p.character,
            timeMode: p.timeMode,
            locState: locRef.current.state,
            pick: pk
              ? {
                  target: pk.target,
                  kind: pk.kind,
                  coord: pk.coord,
                  name: pk.name,
                  full: pk.full,
                  status: pk.status,
                }
              : null,
            pad: mapPadRef.current,
            pickDebug: {
              ...pickDebugRef.current,
              bootPending: pickBootRef.current ? 1 : 0,
              now: Math.round(performance.now()),
              suppressUntil: Math.round(pickSuppressUntilRef.current),
            },
          };
        }
        const journey = journeyRef.current;
        const route = routeRef.current;
        const context = ctxRef.current;
        const nav = navRef.current;
        if (!journey || !route || !context || !nav)
          return { view: currentView };
        return {
          view: currentView,
          state: journey.state,
          traveled: journey.traveled,
          distance: route.distance,
          progress: journey.progress,
          coordinate: route.sample(journey.traveled).coordinate,
          routePoints: route.coordinates.length,
          scrubbing: scrubbingRef.current,
          context: context.kind,
          realtime: context.realtime && !context.replaying,
          replaying: context.replaying,
          skipped: context.skipped,
          fallback: context.fallback,
          sender: context.payload.s,
          recipient: context.payload.r,
          origin: context.payload.o.n,
          destination: context.payload.d.n,
          originCoord: context.payload.o.c,
          destCoord: context.payload.d.c,
          character: context.payload.ch,
          duration: context.payload.du,
          locState: locRef.current.state,
          theme: nav.theme,
          ...nav.diagnostics,
        };
      },
    });
    return () => {
      delete window.__MESSENGER__;
    };
  }, [phase]);

  useEffect(() => {
    if (!ctx) return;
    const p = ctx.payload;
    document.title =
      ctx.kind === "shared"
        ? `${p.s} → ${p.r} — 뛰는 사신`
        : "뛰는 사신 — 마음이 달려가는 편지";
  }, [ctx]);

  /* --------------------------- Back (Toss) --------------------------- */

  useEffect(() => {
    const unsubscribe = subscribeTossBack(() => {
      if (searchOpenRef.current) {
        setSearchOpen(false);
        return;
      }
      if (sheetRef.current) {
        setSheet(null);
        return;
      }
      if (letterOpenRef.current) {
        setLetterOpen(false);
        return;
      }
      if (pickRef.current) {
        cancelPick();
        return;
      }
      closeTossScreen();
    });
    return unsubscribe;
  }, [cancelPick]);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(rafRef.current);
      clearTimeout(pickTimerRef.current);
      navRef.current?.dispose();
      planMapRef.current?.dispose();
    };
  }, []);

  /* ------------------------------ Controls ------------------------------ */

  const togglePlay = useCallback(() => {
    const journey = journeyRef.current;
    if (!journey) return;
    if (journey.state === "arrived") {
      arrivalRef.current.shown = true;
      setLetterOpen(true);
      return;
    }
    journey.toggle();
    refreshUI();
  }, [refreshUI]);

  const skipToArrival = useCallback(() => {
    const journey = journeyRef.current;
    const context = ctxRef.current;
    if (!journey) return;
    if (context?.realtime && !context.replaying) patchContext({ skipped: true });
    journey.seek(1);
    if (journey.state !== "arrived") journey.state = "arrived";
    arrivalRef.current = { elapsed: 0.85, shown: false };
    lastTimeRef.current = 0;
    refreshUI();
    navRef.current?.update(performance.now(), 0, true);
  }, [patchContext, refreshUI]);

  const restart = useCallback(() => {
    const journey = journeyRef.current;
    const context = ctxRef.current;
    if (!journey || !context) return;
    setLetterOpen(false);
    if (context.kind === "shared") {
      patchContext({ replaying: true, skipped: false });
      setupJourney();
      journeyRef.current.toggle();
      scrubbingRef.current = false;
      navRef.current?.follow(true);
      refreshUI();
      notify("편지 배달을 처음부터 다시 보여드려요");
    } else {
      journey.reset();
      journey.toggle();
      arrivalRef.current = { elapsed: 0, shown: false };
      scrubbingRef.current = false;
      navRef.current?.follow(true);
      lastTimeRef.current = 0;
      refreshUI();
      notify("새로운 마음을 품고, 다시 출발해요");
    }
  }, [notify, patchContext, refreshUI, setupJourney]);

  const onScrubStart = useCallback(() => {
    const journey = journeyRef.current;
    const context = ctxRef.current;
    if (!journey || !context) return;
    if (context.realtime && !context.replaying) return;
    scrubbingRef.current = true;
    wasRunningRef.current = journey.state === "running";
  }, []);

  const onScrubValue = useCallback(
    (value) => {
      const journey = journeyRef.current;
      const context = ctxRef.current;
      if (!journey || !context) return;
      if (context.realtime && !context.replaying) return;
      journey.seek(value / 1000);
      if (journey.state !== "arrived") {
        arrivalRef.current = { elapsed: 0, shown: false };
      }
      refreshUI();
      navRef.current?.update(performance.now(), 0, true);
    },
    [refreshUI],
  );

  const endScrub = useCallback(() => {
    if (!scrubbingRef.current) return;
    scrubbingRef.current = false;
    const journey = journeyRef.current;
    if (journey && wasRunningRef.current && journey.state !== "arrived")
      journey.state = "running";
    lastTimeRef.current = 0;
    refreshUI();
  }, [refreshUI]);

  useEffect(() => {
    window.addEventListener("pointerup", endScrub);
    window.addEventListener("pointercancel", endScrub);
    return () => {
      window.removeEventListener("pointerup", endScrub);
      window.removeEventListener("pointercancel", endScrub);
    };
  }, [endScrub]);

  const toggleTheme = useCallback(() => {
    const next = themeRef.current === "dark" ? "light" : "dark";
    themeRef.current = next;
    setTheme(next);
    if (viewRef.current === "plan" || viewRef.current === "pick")
      planMapRef.current?.setTheme?.(next);
    else navRef.current?.setTheme?.(next);
  }, []);

  /* -------------------------------- Compose -------------------------------- */

  const defaultOriginForCompose = useCallback(() => {
    const current = locRef.current;
    if (current?.state === "ok" && current.place)
      return clonePlace(current.place);
    return clonePlace(PLACES.home);
  }, []);

  const openCompose = useCallback(
    (prefill = null) => {
      const origin = prefill?.origin
        ? clonePlace(prefill.origin)
        : defaultOriginForCompose();
      const dest = prefill?.dest
        ? clonePlace(prefill.dest)
        : demoDestinationFor(origin.c);
      setCompose({
        sender: prefill?.sender ?? "",
        recipient: prefill?.recipient ?? "",
        title: prefill?.title ?? "",
        body: prefill?.body ?? "",
        origin,
        dest,
        character: prefill?.character ?? DEFAULT_CHARACTER_ID,
        timeMode: prefill?.timeMode ?? "preview",
        seal: prefill?.seal ?? DEFAULT_SEAL_ID,
        activeEndpoint: null,
        search: "",
        results: [],
        searchStatus: "",
        step: "edit",
        busy: false,
        link: null,
        error: "",
      });
      setSheet("compose");
    },
    [defaultOriginForCompose],
  );

  const handlePlanCompose = useCallback(() => {
    const p = planRef.current;
    if (!p?.origin || !p?.dest || p.routeState !== "ready") return;
    openCompose({
      origin: p.origin,
      dest: p.dest,
      character: p.character,
      timeMode: p.timeMode,
    });
  }, [openCompose]);

  const updateCompose = useCallback((patch) => {
    setCompose((current) => {
      if (!current) return current;
      const next = typeof patch === "function" ? patch(current) : patch;
      return { ...current, ...next };
    });
  }, []);

  const handleSent = useCallback((payload, encoded) => {
    saveMailboxEntry({
      id: mailboxId(payload, "sent"),
      direction: "sent",
      at: Date.now(),
      sender: payload.s,
      recipient: payload.r,
      origin: payload.o.n,
      dest: payload.d.n,
      title: payload.t,
      url: inAppUrl(encoded),
    });
    setMailbox(loadMailbox());
    setRecents(saveRecentPlace(payload.d));
  }, []);

  const startPickFromCompose = useCallback(
    (kind) => {
      startPick("compose", kind);
    },
    [startPick],
  );

  const replyToLetter = useCallback(() => {
    const context = ctxRef.current;
    if (!context) return;
    const draft = reversePayload(context.payload, Date.now());
    setLetterOpen(false);
    openCompose({
      origin: draft.o,
      dest: draft.d,
      sender: draft.s,
      recipient: draft.r,
      title: draft.t,
      body: draft.b,
      character: draft.ch,
      timeMode: modeFromPayload(context.payload),
      seal: context.payload.seal || DEFAULT_SEAL_ID,
    });
  }, [openCompose]);

  const openMailbox = useCallback(() => {
    setMailbox(loadMailbox());
    setSheet("mailbox");
  }, []);

  const deleteFromMailbox = useCallback(
    (id) => {
      setMailbox(removeMailboxEntry(id));
      notify("우편함에서 삭제했어요");
    },
    [notify],
  );

  // v5.1 우편함에서 바로 다시 보내기(보낸 편지) · 답장 쓰기(받은 편지).
  const resendFromMailbox = useCallback(
    async (entry) => {
      try {
        const target = new URL(entry.url, location.href);
        const encoded =
          extractEncodedFromHash(target.hash) ||
          new URLSearchParams(target.search).get("m");
        if (!encoded) throw new Error("missing mail payload");
        const payload = await decodePayload(encoded);
        setSheet(null);
        if (entry.direction === "received") {
          const draft = reversePayload(payload, Date.now());
          openCompose({
            origin: draft.o,
            dest: draft.d,
            sender: draft.s,
            recipient: draft.r,
            title: draft.t,
            body: draft.b,
            character: draft.ch,
            timeMode: modeFromPayload(payload),
            seal: payload.seal || DEFAULT_SEAL_ID,
          });
        } else {
          openCompose({
            origin: payload.o,
            dest: payload.d,
            sender: payload.s,
            recipient: payload.r,
            title: payload.t,
            body: payload.b,
            character: payload.ch,
            timeMode: modeFromPayload(payload),
            seal: payload.seal || DEFAULT_SEAL_ID,
          });
        }
      } catch {
        notify("편지를 다시 불러오지 못했어요. 링크가 손상됐을 수 있어요");
      }
    },
    [notify, openCompose],
  );

  const navigateTo = useCallback((url) => {
    if (!url) return;
    if (navigatingRef.current) return;
    navigatingRef.current = true;
    try {
      const target = new URL(url, location.href);
      if (
        target.origin + target.pathname ===
          location.origin + location.pathname &&
        target.hash
      ) {
        history.replaceState(null, "", target.hash);
        location.reload();
      } else {
        location.href = target.href;
      }
    } catch {
      navigatingRef.current = false;
    }
  }, []);

  const returnHome = useCallback(() => {
    history.replaceState(null, "", location.pathname + location.search);
    location.reload();
  }, []);

  /* --------------------- Plan ↔ Journey 전환 (예시 경로) --------------------- */

  const showDemoRoute = useCallback(async () => {
    if (demoBusyRef.current) return;
    demoBusyRef.current = true;
    try {
      const p = planRef.current;
      const origin = p?.origin
        ? { n: p.origin.n, c: [p.origin.c[0], p.origin.c[1]] }
        : clonePlace(PLACES.home);
      const dest = p?.origin
        ? demoDestinationFor(origin.c)
        : clonePlace(PLACES.station);
      notify("예시 경로를 준비하고 있어요…");
      const result = await fetchRoute(origin.c, dest.c, {
        signal: AbortSignal.timeout(12000),
      });
      planMapSeqRef.current += 1;
      planMapRef.current?.dispose();
      planMapRef.current = null;
      const payload = normalizePayload({
        v: 3,
        s: "나",
        r: dest.n,
        o: origin,
        d: dest,
        t: "오늘도, 잘 도착했어.",
        b: DEMO_BODY,
        ch: DEFAULT_CHARACTER_ID,
        md: "preview",
        st: Date.now(),
        du: LIMITS.previewSeconds,
      });
      const nextContext = {
        kind: "demo",
        payload,
        fallback: result.fallback,
        realtime: false,
        replaying: false,
        skipped: false,
      };
      ctxRef.current = nextContext;
      setCtx({ ...nextContext });
      routeRef.current = result.route;
      setRouteDistance(result.route.distance);
      // 전령 레이어가 지도에 붙는 순간 getFrame()을 부르므로 여정을 먼저 만든다.
      setupJourney();
      navRef.current?.dispose();
      navRef.current = null;
      const nav = await createNavigationMap(
        mapElRef.current,
        result.route,
        getFrame,
        setMapMode,
        notify,
        {
          originName: origin.n,
          destName: dest.n,
          character: payload.ch,
          theme: themeRef.current,
          onFallback: () => setOpenFreeMapCredit(true),
        },
      );
      navRef.current = nav;
      refreshUI();
      changeView("journey");
      if (result.fallback)
        notify("실제 경로를 불러오지 못해 곡선 경로로 안내해요");
    } catch (error) {
      console.error("예시 경로를 열 수 없습니다.", error);
      notify("예시 경로를 열지 못했어요. 잠시 후 다시 시도해주세요.");
      if (!planMapRef.current && viewRef.current === "plan") {
        try {
          await mountPlanMap({
            center: planRef.current?.origin?.c || PLACES.home.c,
            zoom: 14.6,
          });
        } catch {
          // 지도 재연결도 실패하면 다음 시도에서 다시 연다.
        }
      }
    } finally {
      demoBusyRef.current = false;
    }
  }, [changeView, getFrame, mountPlanMap, notify, refreshUI, setupJourney]);

  const backToPlan = useCallback(async () => {
    const context = ctxRef.current;
    if (viewRef.current !== "journey" || context?.kind !== "demo") return;
    navRef.current?.dispose();
    navRef.current = null;
    setLetterOpen(false);
    const p = planRef.current;
    changeView("plan");
    try {
      const map = await mountPlanMap({
        center: p?.origin?.c || p?.dest?.c || PLACES.home.c,
        zoom: p?.dest ? 13.6 : 14.6,
      });
      if (!map) return;
      map.setPadding(mapPadRef.current);
      if (p?.route) map.setRoute(p.route);
    } catch (error) {
      console.error("지도를 다시 열 수 없습니다.", error);
      notify("지도를 다시 열지 못했어요. 잠시 후 다시 시도해주세요.");
    }
  }, [changeView, mountPlanMap, notify]);

  /* --------------------------------- Render --------------------------------- */

  const live = Boolean(ctx && ctx.realtime && !ctx.replaying);
  const labels = useMemo(
    () => (ctx ? labelsFor(ctx, ui.state, routeDistance) : null),
    [ctx, ui.state, routeDistance],
  );
  const p = ctx?.payload;
  const percent = Math.round((ui.progress || 0) * 100);
  const modeLabel = ctx
    ? live
      ? `실시간 · ${formatDuration(p.du)}`
      : ctx.kind === "shared"
        ? ctx.replaying
          ? `다시 보기 · ${formatDuration(Math.min(p.du, 60))}`
          : `${formatDuration(p.du)} 미리보기`
        : "45초 미리보기"
    : "";
  const atMyLocation = Boolean(
    ctx &&
      ctx.kind === "demo" &&
      loc.state === "ok" &&
      loc.place &&
      haversineMeters(ctx.payload.o.c, loc.place.c) < 30,
  );
  const planView = phase === "ready" && (view === "plan" || view === "pick");
  const journeyView = phase === "ready" && view === "journey" && Boolean(ctx);
  const pPlan = plan;

  return (
    <div
      className={`rm-app rm-theme-${theme}`}
      data-theme={theme}
      data-phase={phase}
      data-view={view}
      id="app"
      style={{
        "--plan-pad-top": `${mapPad.top}px`,
        "--plan-pad-bottom": `${mapPad.bottom}px`,
      }}
    >
      <div
        id="map"
        ref={mapElRef}
        className={`rm-map${view === "pick" ? " is-picking" : ""}`}
        aria-label={
          journeyView
            ? `${ctx.payload.o.n}에서 ${ctx.payload.d.n}까지의 실제 지도`
            : "실제 지도"
        }
      />
      <div className="map-shade" aria-hidden="true" />

      {phase === "loading" && (
        <div className="rm-loading" role="status">
          <span className="rm-spinner" aria-hidden="true" />
          편지가 달려갈 길을 찾고 있어요
        </div>
      )}

      {journeyView && (
        <header className="guidance-card">
          <div className="route-heading">
            <span className="route-mark" aria-hidden="true">
              <Icon name="mail" size={18} />
            </span>
            <div className="route-heading-copy">
              <div className="route-people" id="route-people">
                <span id="route-sender">{p.s}</span>
                <span className="route-separator">→</span>
                <span id="route-recipient">{p.r}</span>
                <span
                  id="mode-badge"
                  className={`mode-badge${live ? " is-live" : ""}`}
                >
                  {live ? "실시간" : "미리보기"}
                </span>
              </div>
              <div className="route-places">
                <span className="stop-dot home-dot" />
                <span id="route-from">{p.o.n}</span>
                <span className="route-separator">→</span>
                <span className="stop-dot station-dot" />
                <span id="route-to">{p.d.n}</span>
              </div>
            </div>
          </div>
          <div className="guidance-body">
            <div id="turn-icon" className="turn-icon">
              <Icon name={ui.direction.type} size={24} strokeWidth={2.4} />
            </div>
            <div className="direction-copy">
              <h1 id="direction">{ui.direction.label}</h1>
              {ui.state !== "arrived" && (
                <div id="turn-distance">
                  {distanceText(ui.direction.distance)}
                </div>
              )}
            </div>
            <span id="run-status" className="run-status">
              <i />
              {labels.status}
            </span>
          </div>
          <div className="guidance-foot">
            <span className="foot-mail" aria-hidden="true">
              <Icon name="mail" size={15} />
            </span>
            <span id="guide-caption">{labels.caption}</span>
            <span
              id="fallback-badge"
              className="fallback-badge"
              hidden={!ctx.fallback}
            >
              대체 경로
            </span>
            {ctx.kind === "shared" && (
              <span className="delivery-id" id="delivery-id">
                편지 #{deliveryCode(p)}
              </span>
            )}
          </div>
          {ctx.kind === "shared" && (
            <div id="recipient-eta" className="recipient-eta" role="status">
              <Icon name="clock" size={13} />
              <span>
                {recipientEtaText({
                  state: ui.state,
                  seconds: ui.seconds,
                  remaining: ui.remaining,
                })}
              </span>
            </div>
          )}
          {ctx.kind === "demo" &&
            ui.state !== "arrived" &&
            !atMyLocation && (
              <button
                id="my-location-chip"
                type="button"
                className={`loc-chip${loc.state === "ok" ? " is-ok" : ""}`}
                onClick={retryLocate}
                disabled={loc.state === "locating"}
              >
                <Icon name="locate" size={13} />
                {loc.state === "ok"
                  ? "내 위치에서 출발"
                  : loc.state === "locating"
                    ? "내 위치 찾는 중…"
                    : "내 위치로 출발하기"}
              </button>
            )}
        </header>
      )}

      {journeyView && (
        <>
          <nav className="map-controls" aria-label="지도 조작">
            <button
              id="compass"
              type="button"
              className="floating-button compass-button"
              aria-label="지도를 북쪽으로 정렬"
              onClick={() => navRef.current?.north()}
            >
              <span className="north-letter">N</span>
              <span
                id="compass-needle"
                className="compass-needle"
                ref={compassNeedleRef}
              >
                <Icon name="compass" size={18} />
              </span>
            </button>
            <button
              id="overview"
              type="button"
              className="floating-button"
              aria-label={
                mapMode === "overview"
                  ? "추격 시점으로 돌아가기"
                  : "전체 경로 보기"
              }
              aria-pressed={mapMode === "overview"}
              onClick={() => navRef.current?.overview()}
            >
              <Icon name="overview" size={22} />
            </button>
            <button
              id="theme-toggle"
              type="button"
              className="floating-button"
              aria-label={theme === "dark" ? "밝은 지도로 보기" : "어두운 지도로 보기"}
              aria-pressed={theme === "dark"}
              onClick={toggleTheme}
            >
              <Icon name={theme === "dark" ? "sun" : "moon"} size={21} />
            </button>
          </nav>

          <div className="bottom-area">
            <div className="bottom-stack">
              <div className="map-credit">
                <a
                  href="https://www.openstreetmap.org/copyright"
                  target="_blank"
                  rel="noreferrer"
                >
                  © OpenStreetMap contributors
                </a>
                {openFreeMapCredit ? (
                  <>
                    <span>·</span>
                    <a
                      href="https://openfreemap.org"
                      target="_blank"
                      rel="noreferrer"
                    >
                      OpenFreeMap
                    </a>
                    <span>· OpenMapTiles</span>
                  </>
                ) : (
                  <>
                    <span>©</span>
                    <a
                      href="https://carto.com/attributions"
                      target="_blank"
                      rel="noreferrer"
                    >
                      CARTO
                    </a>
                  </>
                )}
              </div>
              <div className="floating-row">
                <button
                  id="recenter"
                  type="button"
                  className={`pill-button recenter-button${mapMode !== "following" ? " is-detached" : ""}`}
                  aria-label="전령의 현재 위치로 돌아가기"
                  onClick={() => {
                    navRef.current?.follow(true);
                    notify("전령의 발걸음을 따라갑니다");
                  }}
                >
                  <Icon name="locate" size={15} />
                  내 위치로
                </button>
                {ctx.kind === "shared" && ui.state !== "arrived" && (
                  <button
                    id="skip-arrival"
                    type="button"
                    className="pill-button skip-arrival"
                    onClick={skipToArrival}
                  >
                    <Icon name="arrived" size={15} />
                    지금 도착 보기
                  </button>
                )}
                {ctx.kind === "demo" && (
                  <button
                    id="demo-back"
                    type="button"
                    className="pill-button demo-back"
                    onClick={backToPlan}
                  >
                    <Icon name="back" size={15} />
                    경로 다시 고르기
                  </button>
                )}
              </div>
            </div>

            <section className="bottom-bar" aria-label="배달 진행 정보">
              <div className="trip-summary">
                <strong id="time-left">{secondsLabel(ui.seconds)}</strong>
                <span className="summary-dot">·</span>
                <span id="distance-left">{distanceText(ui.remaining)}</span>
                <span className="summary-dot">·</span>
                <span id="arrival-clock">{ui.arrivalText}</span>
              </div>
              <div className="playback-row">
                <button
                  id="play"
                  type="button"
                  className="primary-play"
                  aria-label={
                    {
                      ready: "달리기 시작",
                      running: "일시정지",
                      paused: "이어서 달리기",
                      arrived: "도착한 편지 열기",
                    }[ui.state] || "달리기 시작"
                  }
                  onClick={togglePlay}
                  disabled={!routeDistance}
                >
                  <Icon
                    name={
                      ui.state === "running"
                        ? "pause"
                        : ui.state === "arrived"
                          ? "mail"
                          : "play"
                    }
                    size={22}
                  />
                </button>
                <div className="slider-wrap">
                  <Slider
                    aria-label="배달 진행 위치"
                    aria-valuetext={`${percent}% 배달, ${distanceText(ui.remaining)} 남음`}
                    value={Math.round((ui.progress || 0) * 1000)}
                    minValue={0}
                    maxValue={1000}
                    disabled={live}
                    color="#3182F6"
                    onPointerDown={onScrubStart}
                    onTouchStart={onScrubStart}
                    onChange={(event) => onScrubValue(Number(event.target.value))}
                  />
                  <div className="slider-labels">
                    <span id="progress-label">{labels.progressLabel}</span>
                    <span id="percent">{percent}%</span>
                  </div>
                </div>
              </div>
              <div className="bar-footer">
                <span className="speed-caption" id="speed-caption">
                  {modeLabel}
                </span>
                <div className="bar-actions">
                  <button
                    id="mailbox-open"
                    type="button"
                    className="mailbox-open"
                    aria-label="우편함 열기"
                    onClick={openMailbox}
                  >
                    <Icon name="inbox" size={18} />
                    <span>우편함</span>
                    <span
                      id="mailbox-count"
                      className="mailbox-count"
                      hidden={!mailbox.length}
                    >
                      {mailbox.length || ""}
                    </span>
                  </button>
                  <Button
                    id="compose-open"
                    type="button"
                    size="small"
                    color="primary"
                    variant="fill"
                    onClick={() => openCompose()}
                  >
                    <span className="btn-with-icon">
                      <Icon name="compose" size={16} />
                      편지 쓰기
                    </span>
                  </Button>
                </div>
              </div>
            </section>
          </div>
        </>
      )}

      {planView && (
        <>
          <div className="plan-top" ref={planTopRef}>
            <button
              id="plan-search-bar"
              type="button"
              className="plan-search-bar"
              onClick={() => setSearchOpen(true)}
            >
              <Icon name="search" size={20} />
              <span>
                {view === "pick"
                  ? pick?.kind === "origin"
                    ? "출발지를 검색해보세요"
                    : "도착지를 검색해보세요"
                  : "어디로 사신을 보낼까요?"}
              </span>
            </button>
            {view === "pick" && (
              <div
                id="pick-banner"
                className="pick-banner pick-banner-slim"
                role="status"
              >
                <span id="pick-text">
                  지도를 움직여{" "}
                  {pick?.kind === "origin" ? "출발지" : "도착지"}를 맞춰보세요
                </span>
                <button id="pick-cancel" type="button" onClick={cancelPick}>
                  취소
                </button>
              </div>
            )}
          </div>

          {view === "plan" && (
            <nav className="map-controls plan-controls" aria-label="지도 조작">
              <button
                id="plan-locate"
                type="button"
                className="floating-button"
                aria-label="내 위치를 출발지로 정하기"
                onClick={locateForPlan}
              >
                <Icon name="locate" size={20} />
              </button>
              <button
                id="theme-toggle"
                type="button"
                className="floating-button"
                aria-label={theme === "dark" ? "밝은 지도로 보기" : "어두운 지도로 보기"}
                aria-pressed={theme === "dark"}
                onClick={toggleTheme}
              >
                <Icon name={theme === "dark" ? "sun" : "moon"} size={21} />
              </button>
            </nav>
          )}

          {view === "pick" && (
            <div id="center-pin" className="center-pin" aria-hidden="true">
              <span className="center-pin-pulse" />
              <svg
                className="center-pin-icon"
                viewBox="0 0 44 56"
                width="44"
                height="56"
              >
                <path
                  d="M22 2C11.5 2 3 10.4 3 20.8 3 35 22 54 22 54s19-19 19-33.2C41 10.4 32.5 2 22 2Z"
                  fill="#3182F6"
                  stroke="#ffffff"
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
                <circle cx="22" cy="21" r="7" fill="#ffffff" />
              </svg>
            </div>
          )}

          <div className="plan-bottom" ref={planBottomRef}>
            <div className="map-credit">
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
              >
                © OpenStreetMap contributors
              </a>
              {openFreeMapCredit ? (
                <>
                  <span>·</span>
                  <a
                    href="https://openfreemap.org"
                    target="_blank"
                    rel="noreferrer"
                  >
                    OpenFreeMap
                  </a>
                  <span>· OpenMapTiles</span>
                </>
              ) : (
                <>
                  <span>©</span>
                  <a
                    href="https://carto.com/attributions"
                    target="_blank"
                    rel="noreferrer"
                  >
                    CARTO
                  </a>
                </>
              )}
            </div>

            {view === "plan" && pPlan && (
              <section id="plan-card" className="plan-card" aria-label="경로 정하기">
                <div className="plan-endpoints">
                  <div className="plan-ep-rows">
                    <button
                      id="plan-origin"
                      type="button"
                      className="plan-endpoint"
                      onClick={() => startPick("plan", "origin")}
                    >
                      <span className="stop-dot home-dot" />
                      <span className="pe-copy">
                        <small>출발지</small>
                        <strong id="plan-origin-name">
                          {pPlan.origin?.n || "출발지를 정해주세요"}
                        </strong>
                      </span>
                      <span className="pe-edit">
                        {pPlan.origin ? "변경" : "고르기"}
                      </span>
                    </button>
                    <span className="plan-ep-divider" aria-hidden="true" />
                    <button
                      id="plan-dest"
                      type="button"
                      className="plan-endpoint"
                      onClick={() => startPick("plan", "dest")}
                    >
                      <span className="stop-dot station-dot" />
                      <span className="pe-copy">
                        <small>도착지</small>
                        <strong id="plan-dest-name">
                          {pPlan.dest?.n || "도착지를 골라주세요"}
                        </strong>
                      </span>
                      <span className="pe-edit">
                        {pPlan.dest ? "변경" : "고르기"}
                      </span>
                    </button>
                  </div>
                  <button
                    id="plan-swap"
                    type="button"
                    className="plan-swap"
                    aria-label="출발지와 도착지 바꾸기"
                    onClick={swapPlan}
                  >
                    <Icon name="swap" size={20} />
                  </button>
                </div>

                {!pPlan.dest && recents.length > 0 && (
                  <section className="plan-recents" aria-label="최근 보낸 곳">
                    <div className="section-label">최근 보낸 곳</div>
                    <div id="plan-recents" className="plan-recent-row">
                      {recents.slice(0, 3).map((place, index) => (
                        <button
                          key={`${place.n}-${place.c[0]}-${place.c[1]}`}
                          type="button"
                          className="chip recent-chip"
                          data-recent-index={index}
                          onClick={() => handleRecentPick(place)}
                        >
                          <Icon name="clock" size={13} />
                          <span>{place.n}</span>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {pPlan.routeState === "loading" && (
                  <div
                    id="plan-route-summary"
                    className="plan-route-summary is-loading"
                    role="status"
                  >
                    <span className="search-spinner" aria-hidden="true" />
                    경로를 찾고 있어요…
                  </div>
                )}
                {pPlan.routeState === "error" && (
                  <div
                    id="plan-route-summary"
                    className="plan-route-summary is-error"
                    role="alert"
                  >
                    {pPlan.routeError}
                  </div>
                )}
                {pPlan.routeState === "ready" && pPlan.route && (
                  <>
                    <div id="plan-route-summary" className="plan-route-summary">
                      <strong id="plan-distance">
                        {distanceText(pPlan.distance)}
                      </strong>
                      <span className="summary-dot">·</span>
                      <span id="plan-duration">
                        자동차 약 {durationMinutesText(pPlan.duration)}
                      </span>
                      {pPlan.fallback && (
                        <span id="plan-fallback" className="fallback-badge">
                          대체 경로
                        </span>
                      )}
                    </div>

                    <section className="plan-character" aria-label="전령 캐릭터 선택">
                      <div className="section-label">전령 캐릭터</div>
                      <div
                        id="plan-characters"
                        className="plan-char-row"
                        role="radiogroup"
                        aria-label="전령 캐릭터"
                      >
                        {CHARACTER_LIST.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            role="radio"
                            aria-checked={item.id === pPlan.character}
                            className={`plan-char${item.id === pPlan.character ? " is-selected" : ""}`}
                            data-plan-character={item.id}
                            onClick={() => patchPlan({ character: item.id })}
                          >
                            <span
                              className="char-avatar"
                              dangerouslySetInnerHTML={{
                                __html: avatarSvg(item.id),
                              }}
                            />
                            <span className="plan-char-name">{item.name}</span>
                          </button>
                        ))}
                      </div>
                    </section>

                    <section className="plan-speed" aria-label="이동 속도 선택">
                      <div className="section-label">이동 속도</div>
                      <div
                        id="plan-speed"
                        className="plan-seg"
                        role="radiogroup"
                        aria-label="이동 속도"
                      >
                        {TIME_MODES.map((mode) => (
                          <button
                            key={mode.id}
                            type="button"
                            role="radio"
                            aria-checked={pPlan.timeMode === mode.id}
                            className={`plan-seg-item${pPlan.timeMode === mode.id ? " is-selected" : ""}`}
                            data-time-mode={mode.id}
                            onClick={() => patchPlan({ timeMode: mode.id })}
                          >
                            {TIME_SHORT[mode.id] || mode.label}
                          </button>
                        ))}
                      </div>
                    </section>

                    <p id="plan-eta" className="plan-eta" role="status">
                      <Icon name="clock" size={14} />
                      <span>
                        {planEtaText(pPlan.timeMode, {
                          distanceMeters: pPlan.distance,
                        })}
                      </span>
                    </p>

                    <Button
                      id="plan-compose"
                      type="button"
                      size="large"
                      color="primary"
                      variant="fill"
                      display="block"
                      onClick={handlePlanCompose}
                    >
                      <span className="btn-with-icon">
                        <Icon name="compose" size={18} />
                        편지 쓰기 →
                      </span>
                    </Button>
                  </>
                )}
                {!pPlan.dest &&
                  pPlan.routeState !== "loading" &&
                  pPlan.routeState !== "error" && (
                    <p id="plan-hint" className="plan-hint">
                      위 검색창에서 찾거나, 도착지를 눌러 지도에서 골라보세요
                    </p>
                  )}
                <button
                  id="demo-route"
                  type="button"
                  className="demo-route"
                  onClick={showDemoRoute}
                >
                  예시 경로 보기
                </button>
              </section>
            )}

            {view === "pick" && pick && (
              <section
                id="pick-card"
                className="pick-card"
                aria-label={pick.kind === "origin" ? "출발지 고르기" : "도착지 고르기"}
              >
                <div className="pick-head">
                  <small id="pick-kind">
                    {pick.kind === "origin" ? "출발지" : "도착지"}
                  </small>
                  <strong id="pick-name" aria-live="polite">
                    {pick.status === "resolved" && pick.name
                      ? pick.name
                      : "주소를 찾고 있어요…"}
                  </strong>
                  <span id="pick-full" className="pick-full">
                    {pick.full}
                  </span>
                </div>
                <div className="pick-actions">
                  <button
                    id="pick-confirm"
                    type="button"
                    className="pick-confirm"
                    disabled={pick.status !== "resolved" || !pick.name}
                    onClick={confirmPick}
                  >
                    <Icon name="pin" size={18} />
                    {pick.kind === "origin"
                      ? "이 위치로 출발지 설정"
                      : "이 위치로 도착지 설정"}
                  </button>
                  <button
                    id="pick-swap"
                    type="button"
                    className="pick-swap"
                    aria-label="출발지와 도착지 스왑"
                    onClick={swapFromPick}
                  >
                    <Icon name="swap" size={20} />
                  </button>
                </div>
                <p className="pick-hint">
                  지도를 움직이거나 탭해서 위치를 옮길 수 있어요
                </p>
              </section>
            )}
          </div>
        </>
      )}

      {phase === "error" && (
        <div id="error-panel" className="error-panel" role="alert">
          <span className="error-icon" aria-hidden="true">
            <Icon name="mail" size={28} />
          </span>
          <h2>지도를 열지 못했어요</h2>
          <p id="error-message">{errorText}</p>
          <Button color="primary" variant="fill" onClick={() => location.reload()}>
            다시 열기
          </Button>
        </div>
      )}

      {phase === "linkError" && (
        <div id="link-error" className="link-error-overlay" role="alert">
          <div className="link-error-card">
            <span className="error-icon" aria-hidden="true">
              <Icon name="mail" size={28} />
            </span>
            <h2>편지 링크를 열 수 없어요</h2>
            <p id="link-error-message">{linkErrorText}</p>
            <p id="link-error-hint" className="link-error-hint">
              링크가 잘렸다면 보낸 사람에게 전체 링크를 다시 받아주세요.
            </p>
            <Button color="primary" variant="fill" onClick={returnHome}>
              기본 화면으로 돌아가기
            </Button>
          </div>
        </div>
      )}

      <SearchOverlay
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onPick={handleSearchPick}
      />

      <ComposeSheet
        open={sheet === "compose"}
        compose={compose}
        updateCompose={updateCompose}
        onClose={() => setSheet(null)}
        onPickMap={startPickFromCompose}
        onSent={handleSent}
        onView={navigateTo}
        onAgain={() => openCompose()}
        notify={notify}
      />

      <LetterSheet
        open={letterOpen && view === "journey" && Boolean(ctx)}
        context={ctx}
        routeDistance={routeDistance}
        onClose={() => setLetterOpen(false)}
        onReply={replyToLetter}
        onRestart={restart}
      />

      <MailboxSheet
        open={sheet === "mailbox"}
        mailbox={mailbox}
        onClose={() => setSheet(null)}
        onDelete={deleteFromMailbox}
        onResend={resendFromMailbox}
        onOpen={(entry) => {
          setSheet(null);
          navigateTo(entry.url);
        }}
      />

      <Toast
        open={toast.open}
        text={toast.text}
        position="bottom"
        duration={2800}
        onClose={closeToast}
      />
    </div>
  );
}
