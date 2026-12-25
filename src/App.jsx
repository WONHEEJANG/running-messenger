import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button, Slider, Toast } from "@toss/tds-mobile";
import { createNavigationMap } from "./navigation-map.js";
import {
  Journey,
  makeRoute,
  distanceText,
  haversineMeters,
} from "./journey.js";
import {
  LIMITS,
  DEFAULT_CHARACTER_ID,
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
import { locate, locateFailureMessage } from "./location.js";
import { getEntryScheme, subscribeTossBack, closeTossScreen } from "./toss.js";
import {
  PLACES,
  clonePlace,
  demoDestinationFor,
} from "./places.js";
import Icon from "./icons.jsx";
import ComposeSheet from "./ComposeSheet.jsx";
import LetterSheet from "./LetterSheet.jsx";
import MailboxSheet from "./MailboxSheet.jsx";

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
  const [letterOpen, setLetterOpen] = useState(false);
  const [picking, setPicking] = useState(null);
  const pickingRef = useRef(null);
  const [mailbox, setMailbox] = useState([]);
  const [openFreeMapCredit, setOpenFreeMapCredit] = useState(false);
  const phaseRef = useRef(phase);
  const sheetRef = useRef(sheet);
  const letterOpenRef = useRef(letterOpen);
  const navigatingRef = useRef(false);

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
  const handlePickRef = useRef(null);
  const refreshUiRef = useRef(null);

  useEffect(() => {
    locRef.current = loc;
  }, [loc]);
  useEffect(() => {
    pickingRef.current = picking;
  }, [picking]);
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
    overlayRef.current =
      phase !== "ready" ||
      Boolean(sheet) ||
      letterOpen ||
      Boolean(picking);
  }, [phase, sheet, letterOpen, picking]);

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

  const attachMap = useCallback((nav) => {
    nav.map.on("click", (event) => {
      const kind = pickingRef.current;
      if (kind && handlePickRef.current) handlePickRef.current(kind, event.lngLat);
    });
  }, []);

  const handleMapPick = useCallback(
    async (kind, lngLat) => {
      const coord = [
        Number(lngLat.lng.toFixed(6)),
        Number(lngLat.lat.toFixed(6)),
      ];
      setPicking(null);
      pickingRef.current = null;
      notify("장소 이름을 찾고 있어요…");
      const place = await reversePlace(coord);
      setCompose((current) => ({
        ...(current || {}),
        [kind]: { n: place.n, c: place.c },
        activeEndpoint: null,
        step: "edit",
        error: "",
      }));
      setSheet("compose");
      notify(kind === "origin" ? "출발지를 정했어요" : "도착지를 정했어요");
    },
    [notify],
  );
  handlePickRef.current = handleMapPick;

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
      attachMap(nav);
      setupJourney();
      refreshUI();
      if (result.fallback)
        notify("실제 경로를 불러오지 못해 곡선 경로로 안내해요");
    },
    [attachMap, getFrame, notify, refreshUI, setupJourney],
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

  /* --------------------------------- Boot --------------------------------- */

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setMailbox(loadMailbox());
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
        let context;
        let route;
        if (decoded) {
          context = {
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
          route = result.route;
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
        } else {
          // 데모: 앱 진입 시 실제 내 위치를 출발지로 자동 세팅
          let origin = clonePlace(PLACES.home);
          let dest = clonePlace(PLACES.station);
          let fallback = false;
          const found = await locate();
          if (cancelled) return;
          if (found.ok) {
            const place = await reversePlace(found.coord);
            if (cancelled) return;
            origin = { n: place.n, c: found.coord };
            dest = demoDestinationFor(found.coord);
            const nextLoc = { state: "ok", place: origin };
            setLoc(nextLoc);
            locRef.current = nextLoc;
            const result = await fetchRoute(origin.c, dest.c, {
              signal: AbortSignal.timeout(12000),
            });
            if (cancelled) return;
            route = result.route;
            fallback = result.fallback;
            if (fallback)
              notify("실제 경로를 불러오지 못해 곡선 경로로 안내해요");
          } else {
            setLoc({ state: found.reason || "unavailable", place: null });
            const response = await fetch(
              BASE_URL + "data/osrm-response.json",
              { signal: AbortSignal.timeout(8000) },
            );
            if (!response.ok)
              throw new Error(
                "저장한 경로를 읽지 못했어요. 페이지를 다시 열어주세요.",
              );
            route = makeRoute(await response.json());
          }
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
          context = {
            kind: "demo",
            payload,
            fallback,
            realtime: false,
            replaying: false,
            skipped: false,
          };
        }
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
        attachMap(nav);
        setPhase("ready");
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

  /* ------------------------------ Animation ------------------------------ */

  useEffect(() => {
    if (phase !== "ready") return undefined;
    const loop = (now) => {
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
        const journey = journeyRef.current;
        const route = routeRef.current;
        const context = ctxRef.current;
        const nav = navRef.current;
        if (!journey || !route || !context || !nav) return null;
        return {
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
      if (sheetRef.current) {
        setSheet(null);
        return;
      }
      if (letterOpenRef.current) {
        setLetterOpen(false);
        return;
      }
      if (pickingRef.current) {
        setPicking(null);
        return;
      }
      closeTossScreen();
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(rafRef.current);
      navRef.current?.dispose();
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
    navRef.current?.setTheme?.(next);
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
  }, []);

  const startPickMap = useCallback((kind) => {
    setSheet(null);
    setPicking(kind);
  }, []);

  const cancelPick = useCallback(() => {
    setPicking(null);
    setSheet("compose");
  }, []);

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

  return (
    <div
      className={`rm-app rm-theme-${theme}`}
      data-theme={theme}
      data-phase={phase}
      id="app"
    >
      <div
        id="map"
        ref={mapElRef}
        className={`rm-map${picking ? " is-picking" : ""}`}
        aria-label={ctx ? `${ctx.payload.o.n}에서 ${ctx.payload.d.n}까지의 실제 지도` : "실제 지도"}
      />
      <div className="map-shade" aria-hidden="true" />

      {phase === "loading" && (
        <div className="rm-loading" role="status">
          <span className="rm-spinner" aria-hidden="true" />
          편지가 달려갈 길을 찾고 있어요
        </div>
      )}

      {phase === "ready" && ctx && !picking && (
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

      {phase === "ready" && ctx && (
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
              <span id="compass-needle" className="compass-needle" ref={compassNeedleRef}>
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

      {phase === "ready" && picking && (
        <div id="pick-banner" className="pick-banner" role="status">
          <span id="pick-text">
            지도를 눌러 {picking === "origin" ? "출발지" : "도착지"}를
            정해주세요
          </span>
          <button id="pick-cancel" type="button" onClick={cancelPick}>
            취소
          </button>
        </div>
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
            <Button color="primary" variant="fill" onClick={returnHome}>
              기본 데모로 돌아가기
            </Button>
          </div>
        </div>
      )}

      <ComposeSheet
        open={sheet === "compose"}
        compose={compose}
        updateCompose={updateCompose}
        onClose={() => setSheet(null)}
        onPickMap={startPickMap}
        onSent={handleSent}
        onView={navigateTo}
        onAgain={() => openCompose()}
        notify={notify}
      />

      <LetterSheet
        open={letterOpen && phase === "ready" && Boolean(ctx)}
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
