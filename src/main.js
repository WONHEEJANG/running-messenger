import "./style.css";
import {
  Journey,
  makeRoute,
  haversineMeters,
  SPEED,
  distanceText,
  HOME,
  STATION,
} from "./journey.js";
import { createNavigationMap } from "./navigation-map.js";
import { icon } from "./icons.js";
import {
  CHARACTER_LIST,
  avatarSvg,
  createCharacterPreview,
} from "./characters.js";
import {
  LIMITS,
  TIME_MODES,
  DEFAULT_CHARACTER_ID,
  PayloadError,
  normalizePayload,
  decodeShareHash,
  makeShareLink,
  reversePayload,
  realtimeRemaining,
  formatDuration,
  durationForMode,
  modeFromPayload,
  deliveryCode,
  mailboxId,
} from "./payload.js";
import { searchPlaces, reversePlace, fetchRoute } from "./geo.js";
import { loadMailbox, saveMailboxEntry } from "./mailbox.js";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        ch
      ],
  );

const DEMO_BODY =
  "바쁜 하루 속에서도\n네 생각이 나서 편지를 보냈어.\n\n조금 돌아오고, 조금 느렸지만\n전하고 싶은 마음만큼은 그대로야.\n\n오늘 하루도 수고했어.\n우리, 곧 만나자.";
const DEMO_PAYLOAD = {
  v: 3,
  s: "다율동",
  r: "운정중앙역",
  o: { n: "다율동 우리 집", c: HOME },
  d: { n: "운정중앙역", c: STATION },
  t: "오늘도, 잘 도착했어.",
  b: DEMO_BODY,
  ch: DEFAULT_CHARACTER_ID,
  md: "preview",
  st: Date.now(),
  du: LIMITS.previewSeconds,
};
const PRESETS = {
  "home-station": {
    origin: { n: "다율동 우리 집", c: [...HOME] },
    dest: { n: "운정중앙역", c: [...STATION] },
  },
  "seoul-palace": {
    origin: { n: "서울역", c: [126.9707, 37.5547] },
    dest: { n: "경복궁", c: [126.977, 37.5796] },
  },
};

let context = null;
let route = null;
let journey = null;
let navigation = null;
let preview3d = null;
let scrubbing = false;
let wasRunning = false;
let lastTime = 0;
let lastUI = 0;
let frameId = null;
let arrivalElapsed = 0;
let arrivalShown = false;
let toastTimer = null;
let previousState = null;
let previousMode = null;
let picking = null;
let hydrateDone = false;

const compose = {
  origin: null,
  dest: null,
  character: DEFAULT_CHARACTER_ID,
  timeMode: "preview",
  activeEndpoint: null,
  results: [],
  link: null,
  step: "edit",
  busy: false,
  searchTimer: null,
  searchCtrl: null,
  searchSeq: 0,
};

const dialog = () => $("#letter-dialog");
const composeDialog = () => $("#compose-dialog");
const mailboxDialog = () => $("#mailbox-dialog");
const scrubber = () => $("#scrubber");

function hydrateIcons() {
  if (hydrateDone) return;
  hydrateDone = true;
  for (const element of $$("[data-icon]"))
    element.innerHTML = icon(element.dataset.icon);
}

function notice(message) {
  const toast = $("#toast");
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 3200);
}

function getFrame() {
  return {
    position: route.sample(journey.traveled),
    state: journey.state,
    traveled: journey.traveled,
    scrubbing,
  };
}

function mapMode(mode) {
  const overview = $("#overview");
  overview.setAttribute("aria-pressed", String(mode === "overview"));
  overview.setAttribute(
    "aria-label",
    mode === "overview" ? "추격 시점으로 돌아가기" : "전체 경로 보기",
  );
  $("#recenter").classList.toggle("is-detached", mode !== "following");
}

function isLiveMode() {
  return Boolean(context?.realtime && !context.replaying);
}

function demoContext() {
  return {
    kind: "demo",
    payload: normalizePayload(DEMO_PAYLOAD),
    fallback: false,
    realtime: false,
    replaying: false,
    skipped: false,
  };
}

function sharedContext(payload) {
  return {
    kind: "shared",
    payload,
    fallback: false,
    realtime: payload.md === "realtime",
    replaying: false,
    skipped: false,
  };
}

function setupJourney() {
  const p = context.payload;
  arrivalElapsed = 0;
  arrivalShown = false;
  scrubbing = false;
  previousState = null;
  previousMode = null;
  lastTime = 0;
  if (context.kind === "demo") {
    journey = new Journey(route.distance, SPEED);
  } else if (isLiveMode()) {
    journey = new Journey(route.distance, route.distance / p.du);
    journey.syncElapsed((Date.now() - p.st) / 1000, p.du);
  } else {
    const duration = context.replaying ? Math.min(p.du, 60) : p.du;
    journey = new Journey(route.distance, route.distance / duration);
    if (context.kind === "shared" && !context.replaying)
      journey.state = "running";
  }
  const sc = scrubber();
  if (sc) sc.disabled = Boolean(isLiveMode());
}

function setupChrome() {
  const p = context.payload;
  const shared = context.kind === "shared";
  const live = context.realtime;
  document.body.classList.toggle("is-shared", shared);
  $("#mode-badge").textContent = live ? "실시간" : "미리보기";
  $("#mode-badge").classList.toggle("is-live", live);
  $("#fallback-badge").hidden = !context.fallback;
  $("#delivery-id").textContent = shared
    ? "LETTER " + deliveryCode(p)
    : "DELIVERY 001";
  $("#route-sender").textContent = p.s;
  $("#route-recipient").textContent = p.r;
  $("#route-from").textContent = p.o.n;
  $("#route-to").textContent = p.d.n;
  document.title = shared
    ? `${p.s} → ${p.r} — 뛰는 사신`
    : "뛰는 사신 — 마음이 달려가는 편지";
  $("#speed-caption").textContent = live
    ? `실시간 · ${formatDuration(p.du)}`
    : shared
      ? `${formatDuration(p.du)} 미리보기`
      : "80m/s의 작은 기적";
  $("#skip-arrival").hidden = !shared;
  $("#map").setAttribute(
    "aria-label",
    shared ? `${p.o.n}에서 ${p.d.n}까지의 실제 지도` : "파주 실제 지도",
  );
}

function refreshUI() {
  if (!journey || !route) return;
  const p = context.payload;
  const live = isLiveMode();
  const state = journey.state;
  const progress = Math.round(journey.progress * 100);
  const seconds = live
    ? realtimeRemaining(p)
    : Math.ceil(journey.remaining / journey.speed);
  $("#time-left").innerHTML =
    seconds >= 60
      ? Math.floor(seconds / 60) +
        "<small>분</small> " +
        (seconds % 60) +
        "<small>초</small>"
      : seconds + "<small>초</small>";
  $("#distance-left").textContent = distanceText(journey.remaining);
  const arrival = live
    ? new Date(p.st + p.du * 1000)
    : new Date(Date.now() + seconds * 1000);
  const clock = new Intl.DateTimeFormat("ko-KR", {
    hour: "numeric",
    minute: "2-digit",
  }).format(arrival);
  $("#arrival-clock").textContent =
    state === "arrived" ? "배달 완료" : clock + " 도착";
  const guidance = route.guidance(journey.traveled);
  if ($("#direction").textContent !== guidance.label) {
    $("#direction").textContent = guidance.label;
    $("#turn-icon").innerHTML = icon(guidance.type);
  }
  const distance = distanceText(guidance.distance);
  $("#turn-distance").innerHTML = distance.replace(
    /(km|m)$/,
    "<span>$1</span>",
  );
  const sc = scrubber();
  if (!scrubbing && !sc.disabled)
    sc.value = String(Math.round(journey.progress * 1000));
  sc.style.setProperty("--progress", journey.progress * 100 + "%");
  sc.setAttribute(
    "aria-valuetext",
    progress + "% 배달, " + distanceText(journey.remaining) + " 남음",
  );
  $("#percent").textContent = progress + "%";

  const modeKey = `${context.kind}:${live ? "live" : "preview"}:${context.replaying ? "replay" : "first"}`;
  if (previousState !== state || previousMode !== modeKey) {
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
    $("#run-status").innerHTML = "<i></i>" + status;

    const demo = context.kind === "demo";
    const captions = live
      ? {
          ready: `${p.s} → ${p.r} · 출발 준비`,
          running: `${p.s} → ${p.r} · 실시간으로 달려오는 중`,
          paused: "서두르지 않아도, 마음은 꼭 도착하니까요",
          arrived: "편지가 무사히 도착했어요. 봉인을 열어보세요",
        }
      : demo
        ? {
            ready: "당신의 마음을 품고, 운정중앙역으로",
            running: "편지 한 통, 발걸음으로 전하는 안부",
            paused: "서두르지 않아도, 마음은 꼭 도착하니까요",
            arrived: "편지가 무사히 도착했어요. 봉인을 열어보세요",
          }
        : {
            ready: `${p.s} → ${p.r} · 출발 준비`,
            running: `${p.s} → ${p.r} · 마음이 달려가는 중`,
            paused: "서두르지 않아도, 마음은 꼭 도착하니까요",
            arrived: "편지가 무사히 도착했어요. 봉인을 열어보세요",
          };
    $("#guide-caption").textContent =
      captions[state] || captions.ready;
    $("#progress-label").textContent = {
      ready: demo ? "편지를 보내볼까요?" : "편지가 출발할 준비가 됐어요",
      running: "마음을 전하는 중",
      paused: "잠시 숨을 고르고 있어요",
      arrived: `${distanceText(route.distance)}를 달려온 마음`,
    }[state];
    for (const button of $$(".play-control")) {
      button.innerHTML = icon(
        state === "running" ? "pause" : state === "arrived" ? "mail" : "play",
      );
      button.setAttribute(
        "aria-label",
        {
          ready: "달리기 시작",
          running: "일시정지",
          paused: "이어서 달리기",
          arrived: "도착한 편지 열기",
        }[state],
      );
    }
    previousState = state;
    previousMode = modeKey;
  }
}

function populateLetter() {
  const p = context.payload;
  const shared = context.kind === "shared";
  const totalSeconds =
    context.kind === "demo" ? route.distance / SPEED : p.du;
  $("#letter-kicker").textContent = `${p.d.n}에 마음이 도착했어요`;
  $("#letter-title").textContent = p.t;
  $("#letter-body").textContent = p.b;
  $("#letter-sender").textContent = p.s;
  $("#letter-recipient").textContent = p.r;
  $("#letter-route").textContent = `${p.o.n} → ${p.d.n}`;
  $("#letter-stats").textContent = `총 ${distanceText(route.distance)} · ${formatDuration(totalSeconds)}`;
  $("#letter-sign").textContent = shared
    ? `— ${p.s} 드림`
    : "다율동에서, 마음을 담아";
  $("#letter-restart-label").textContent = shared ? "다시 보기" : "다시 달리기";
}

function openLetter() {
  populateLetter();
  const d = dialog();
  if (!d.open) {
    d.showModal();
    d.focus({ preventScroll: true });
  }
  const envelope = d.querySelector(".envelope");
  envelope.classList.remove("is-opening");
  void envelope.offsetWidth;
  envelope.classList.add("is-opening");
}

function restart() {
  if (!journey) return;
  dialog().close();
  if (context.kind === "shared") {
    context.replaying = true;
    context.skipped = false;
    setupJourney();
    journey.toggle();
    scrubbing = false;
    navigation?.follow(true);
    arrivalElapsed = 0;
    arrivalShown = false;
    $("#mode-badge").textContent = "미리보기";
    $("#mode-badge").classList.remove("is-live");
    $("#speed-caption").textContent = "다시 보기";
    refreshUI();
    notice("편지 배달을 처음부터 다시 보여드려요");
  } else {
    journey.reset();
    journey.toggle();
    arrivalElapsed = 0;
    arrivalShown = false;
    scrubbing = false;
    navigation?.follow(true);
    lastTime = 0;
    refreshUI();
    notice("새로운 마음을 품고, 다시 출발해요");
  }
}

function skipToArrival() {
  if (!journey) return;
  if (isLiveMode()) context.skipped = true;
  journey.seek(1);
  if (journey.state !== "arrived") journey.state = "arrived";
  arrivalShown = false;
  arrivalElapsed = 0.85;
  lastTime = 0;
  refreshUI();
  navigation?.update(performance.now(), 0, true);
}

function navigateTo(url) {
  if (!url) return;
  const targetBase = url.split("#")[0];
  if (targetBase === location.href.split("#")[0]) {
    history.replaceState(null, "", url);
    location.reload();
  } else {
    location.href = url;
  }
}

/* ---------------- Mailbox ---------------- */

function refreshMailboxBadge() {
  const list = loadMailbox();
  const badge = $("#mailbox-count");
  if (!badge) return;
  badge.textContent = list.length ? String(list.length) : "";
  badge.hidden = !list.length;
}

function openMailbox() {
  const list = loadMailbox();
  const ul = $("#mailbox-list");
  if (!list.length) {
    ul.innerHTML =
      '<li class="mailbox-empty">아직 주고받은 편지가 없어요.<br/>첫 편지를 보내보세요.</li>';
  } else {
    ul.innerHTML = list
      .map(
        (item, index) => `
      <li><button type="button" class="mailbox-item" data-index="${index}">
        <span class="mailbox-dir ${item.direction}">${item.direction === "sent" ? "보냄" : "받음"}</span>
        <span class="mailbox-copy"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.sender)} → ${escapeHtml(item.recipient)} · ${escapeHtml(item.origin)} → ${escapeHtml(item.dest)}</small></span>
        <span class="mailbox-arrow">${icon("chevron")}</span>
      </button></li>`,
      )
      .join("");
  }
  if (!mailboxDialog().open) {
    mailboxDialog().showModal();
    mailboxDialog().focus({ preventScroll: true });
  }
}

function recordReceived(payload) {
  saveMailboxEntry({
    id: mailboxId(payload, "received"),
    direction: "received",
    at: Date.now(),
    sender: payload.s,
    recipient: payload.r,
    origin: payload.o.n,
    dest: payload.d.n,
    title: payload.t,
    url: location.href,
  });
  refreshMailboxBadge();
}

/* ---------------- Compose ---------------- */

function updateBodyCount() {
  const count = $("#c-body-count");
  if (count) count.textContent = `${$("#c-body").value.length} / ${LIMITS.body}`;
}

function showComposeError(message) {
  const box = $("#compose-error");
  box.textContent = message;
  box.hidden = !message;
  if (message) box.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function clearComposeError() {
  const box = $("#compose-error");
  if (box && !box.hidden) {
    box.hidden = true;
    box.textContent = "";
  }
}

function renderEndpoints() {
  $("#c-origin-name").textContent = compose.origin?.n || "출발지를 정해주세요";
  $("#c-dest-name").textContent = compose.dest?.n || "도착지를 정해주세요";
  $("#ep-origin").classList.toggle("is-active", compose.activeEndpoint === "origin");
  $("#ep-dest").classList.toggle("is-active", compose.activeEndpoint === "dest");
}

function renderCharacterChips() {
  $("#c-characters").innerHTML = CHARACTER_LIST.map(
    (item) => `
      <button type="button" class="char-chip ${item.id === compose.character ? "is-selected" : ""}" data-character="${item.id}" role="radio" aria-checked="${item.id === compose.character}">
        <span class="char-avatar">${avatarSvg(item.id)}</span>
        <span class="char-copy"><strong>${item.name}</strong><small>${item.tagline}</small></span>
        <span class="char-check">${icon("check")}</span>
      </button>`,
  ).join("");
}

function renderTimeOptions() {
  $("#c-time").innerHTML = TIME_MODES.map((mode) => {
    const selected = mode.id === compose.timeMode;
    const detail = mode.id === "run" ? "8km/h" : mode.detail;
    return `<label class="time-chip ${selected ? "is-selected" : ""}"><input type="radio" name="c-time" value="${mode.id}" ${selected ? "checked" : ""}/><span><strong>${mode.label}</strong><small>${detail}</small></span></label>`;
  }).join("");
}

function showComposeStep(step) {
  compose.step = step;
  const edit = step === "edit";
  $("#compose-edit").hidden = !edit;
  $("#compose-link").hidden = edit;
  $("#compose-foot").hidden = !edit;
  $("#compose-title").textContent = edit ? "편지 쓰기" : "공유 링크가 준비됐어요";
  $("#compose-subtitle").textContent = edit
    ? "링크 하나면 마음이 달려갑니다"
    : "받는 사람에게 이 링크를 보내주세요";
  composeDialog().scrollTop = 0;
}

function syncPreview() {
  if (!preview3d) preview3d = createCharacterPreview($("#c-preview"));
  const canvas = $("#c-preview");
  if (preview3d?.available) {
    canvas.hidden = false;
    preview3d.setCharacter(compose.character);
    preview3d.start();
  } else {
    canvas.hidden = true;
  }
}

function openCompose(prefill = null) {
  compose.origin = prefill?.origin
    ? { n: prefill.origin.n, c: [...prefill.origin.c] }
    : { n: "다율동 우리 집", c: [...HOME] };
  compose.dest = prefill?.dest
    ? { n: prefill.dest.n, c: [...prefill.dest.c] }
    : { n: "운정중앙역", c: [...STATION] };
  compose.character = prefill?.character || DEFAULT_CHARACTER_ID;
  compose.timeMode = prefill?.timeMode || "preview";
  compose.activeEndpoint = null;
  compose.link = null;
  compose.results = [];
  compose.busy = false;
  $("#c-sender").value = prefill?.sender || "";
  $("#c-recipient").value = prefill?.recipient || "";
  $("#c-title").value = prefill?.title || "";
  $("#c-body").value = prefill?.body || "";
  $("#c-search").value = "";
  $("#c-results").innerHTML = "";
  setSearchStatus("");
  $("#place-panel").hidden = true;
  renderEndpoints();
  renderCharacterChips();
  renderTimeOptions();
  updateBodyCount();
  clearComposeError();
  setBusy(false);
  showComposeStep("edit");
  if (!composeDialog().open) {
    composeDialog().showModal();
    composeDialog().focus({ preventScroll: true });
  }
  syncPreview();
  composeDialog().scrollTop = 0;
}

function closeCompose() {
  abortSearch();
  preview3d?.stop();
  if (composeDialog().open) composeDialog().close();
}

function setBusy(busy) {
  compose.busy = busy;
  const button = $("#c-generate");
  button.disabled = busy;
  button.textContent = busy ? "경로 확인 중…" : "공유 링크 만들기";
}

function setSearchStatus(message) {
  const status = $("#c-search-status");
  status.textContent = message || "";
  status.hidden = !message;
}

function abortSearch() {
  clearTimeout(compose.searchTimer);
  compose.searchTimer = null;
  if (compose.searchCtrl) {
    compose.searchCtrl.abort();
    compose.searchCtrl = null;
  }
}

function updateEndpointHighlight() {
  $("#ep-origin").classList.toggle("is-active", compose.activeEndpoint === "origin");
  $("#ep-dest").classList.toggle("is-active", compose.activeEndpoint === "dest");
}

function openPlacePanel(kind) {
  const panel = $("#place-panel");
  if (!panel.hidden && compose.activeEndpoint === kind) {
    closePlacePanel();
    return;
  }
  compose.activeEndpoint = kind;
  panel.hidden = false;
  panel.dataset.endpoint = kind;
  $("#place-panel-title").textContent =
    kind === "origin" ? "출발지 찾기" : "도착지 찾기";
  $("#c-search").value = "";
  $("#c-results").innerHTML = "";
  compose.results = [];
  setSearchStatus("");
  updateEndpointHighlight();
  panel.scrollIntoView({ block: "nearest", behavior: "smooth" });
  setTimeout(() => {
    if (!panel.hidden) $("#c-search").focus({ preventScroll: true });
  }, 80);
}

function closePlacePanel() {
  compose.activeEndpoint = null;
  $("#place-panel").hidden = true;
  setSearchStatus("");
  $("#c-results").innerHTML = "";
  abortSearch();
  updateEndpointHighlight();
}

function setEndpoint(kind, place) {
  if (!place || !place.c) return;
  compose[kind] = { n: place.n, c: [place.c[0], place.c[1]] };
  renderEndpoints();
}

function choosePlace(result) {
  if (!result || !compose.activeEndpoint) return;
  setEndpoint(compose.activeEndpoint, { n: result.name, c: result.c });
  closePlacePanel();
  clearComposeError();
}

async function runSearch(query) {
  const seq = ++compose.searchSeq;
  if (compose.searchCtrl) compose.searchCtrl.abort();
  const controller = new AbortController();
  compose.searchCtrl = controller;
  setSearchStatus("장소를 찾고 있어요…");
  try {
    const results = await searchPlaces(query, { signal: controller.signal });
    if (seq !== compose.searchSeq) return;
    compose.results = results;
    if (!results.length) {
      setSearchStatus("검색 결과가 없어요. 다른 이름으로 찾아보세요.");
      $("#c-results").innerHTML = "";
      return;
    }
    setSearchStatus(`${results.length}곳을 찾았어요`);
    $("#c-results").innerHTML = results
      .map(
        (result, index) => `
      <li><button type="button" class="place-result" data-index="${index}">
        <span class="place-pin">${icon("pin")}</span>
        <span class="place-copy"><strong>${escapeHtml(result.name)}</strong><small>${escapeHtml(result.full)}</small></span>
      </button></li>`,
      )
      .join("");
  } catch (error) {
    if (error?.name === "AbortError") return;
    if (seq !== compose.searchSeq) return;
    setSearchStatus("장소 검색에 실패했어요. 잠시 후 다시 시도해주세요.");
    $("#c-results").innerHTML = "";
  }
}

async function useMyLocation() {
  if (!("geolocation" in navigator)) {
    setSearchStatus("이 브라우저에서는 위치를 사용할 수 없어요.");
    return;
  }
  setSearchStatus("내 위치를 찾고 있어요…");
  try {
    const position = await new Promise((resolve, reject) =>
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: 9000,
        maximumAge: 60000,
      }),
    );
    const coord = [position.coords.longitude, position.coords.latitude];
    const place = await reversePlace(coord);
    choosePlace({ name: place.n, full: `${place.n} · 현재 위치`, c: coord });
  } catch {
    setSearchStatus(
      "위치를 가져올 수 없어요. 권한을 확인하거나 장소를 검색해주세요.",
    );
  }
}

function startMapPick() {
  if (!compose.activeEndpoint) return;
  picking = compose.activeEndpoint;
  const label = picking === "origin" ? "출발지" : "도착지";
  $("#pick-text").textContent = `지도를 눌러 ${label}를 정해주세요`;
  $("#pick-banner").hidden = false;
  $("#map").classList.add("is-picking");
  preview3d?.stop();
  if (composeDialog().open) composeDialog().close();
}

function stopPicking() {
  picking = null;
  $("#pick-banner").hidden = true;
  $("#map").classList.remove("is-picking");
}

function reopenComposeAfterPick() {
  renderEndpoints();
  if (!composeDialog().open) {
    composeDialog().showModal();
    composeDialog().focus({ preventScroll: true });
  }
  syncPreview();
}

function cancelMapPick() {
  stopPicking();
  reopenComposeAfterPick();
}

async function handleMapPick(lngLat) {
  const kind = picking;
  if (!kind) return;
  const coord = [Number(lngLat.lng.toFixed(6)), Number(lngLat.lat.toFixed(6))];
  $("#pick-text").textContent = "장소 이름을 찾고 있어요…";
  const place = await reversePlace(coord);
  stopPicking();
  compose.activeEndpoint = null;
  $("#place-panel").hidden = true;
  setEndpoint(kind, { n: place.n, c: place.c });
  clearComposeError();
  reopenComposeAfterPick();
}

function applyPreset(key) {
  const preset = PRESETS[key];
  if (!preset) return;
  compose.origin = { n: preset.origin.n, c: [...preset.origin.c] };
  compose.dest = { n: preset.dest.n, c: [...preset.dest.c] };
  closePlacePanel();
  renderEndpoints();
  clearComposeError();
}

function readComposeInputs() {
  return {
    sender: $("#c-sender").value.trim(),
    recipient: $("#c-recipient").value.trim(),
    title: $("#c-title").value.trim(),
    body: $("#c-body").value.trim(),
  };
}

function validateCompose() {
  const { sender, recipient, title, body } = readComposeInputs();
  if (!compose.origin || !compose.dest)
    return "출발지와 도착지를 모두 정해주세요.";
  if (haversineMeters(compose.origin.c, compose.dest.c) < 20)
    return "출발지와 도착지가 너무 가까워요.";
  if (!sender) return "보내는 사람 이름을 적어주세요.";
  if (!recipient) return "받는 사람 이름을 적어주세요.";
  if (sender.length > LIMITS.name || recipient.length > LIMITS.name)
    return `이름은 ${LIMITS.name}자까지 적을 수 있어요.`;
  if (!title) return "편지 제목을 적어주세요.";
  if (title.length > LIMITS.title)
    return `제목은 ${LIMITS.title}자까지 적을 수 있어요.`;
  if (!body) return "편지 본문을 적어주세요.";
  if (body.length > LIMITS.body)
    return `본문은 ${LIMITS.body}자까지 적을 수 있어요.`;
  return "";
}

async function generateLink(event) {
  event?.preventDefault();
  if (compose.busy) return;
  const error = validateCompose();
  if (error) {
    showComposeError(error);
    return;
  }
  hideComposeErrorSafe();
  setBusy(true);
  try {
    const { sender, recipient, title, body } = readComposeInputs();
    const mode = compose.timeMode;
    let duration;
    if (mode === "run") {
      let distance = haversineMeters(compose.origin.c, compose.dest.c) * 1.28;
      try {
        const result = await fetchRoute(compose.origin.c, compose.dest.c);
        distance = result.route.distance;
      } catch {
        // 거리 예측값으로 계속 진행한다.
      }
      duration = durationForMode("run", distance);
    } else {
      duration = durationForMode(mode);
    }
    const payload = normalizePayload({
      v: 3,
      s: sender,
      r: recipient,
      o: { n: compose.origin.n, c: compose.origin.c },
      d: { n: compose.dest.n, c: compose.dest.c },
      t: title,
      b: body,
      ch: compose.character,
      md: mode === "preview" ? "preview" : "realtime",
      st: Date.now(),
      du: duration,
    });
    const { url } = await makeShareLink(payload, window.location);
    compose.link = { url, payload };
    $("#c-link-url").value = url;
    const modeLabel =
      mode === "preview"
        ? `미리보기 · ${formatDuration(duration)}`
        : `실시간 도착 · ${formatDuration(duration)}`;
    $("#c-link-summary").textContent =
      `${payload.s} → ${payload.r}\n${payload.o.n} → ${payload.d.n}\n${modeLabel} · 링크 ${url.length}자`;
    saveMailboxEntry({
      id: mailboxId(payload, "sent"),
      direction: "sent",
      at: Date.now(),
      sender: payload.s,
      recipient: payload.r,
      origin: payload.o.n,
      dest: payload.d.n,
      title: payload.t,
      url,
    });
    refreshMailboxBadge();
    showComposeStep("link");
  } catch (error) {
    showComposeError(
      error instanceof PayloadError
        ? error.message
        : "링크를 만들지 못했어요. 잠시 후 다시 시도해주세요.",
    );
  } finally {
    setBusy(false);
  }
}

function hideComposeErrorSafe() {
  const box = $("#compose-error");
  if (box) box.hidden = true;
}

async function copyLink() {
  const url = compose.link?.url;
  if (!url) return false;
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    const input = $("#c-link-url");
    input.focus();
    input.select();
    input.setSelectionRange(0, url.length);
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    if (!ok) {
      notice("링크를 길게 눌러 직접 복사해주세요");
      return false;
    }
  }
  notice("링크를 복사했어요");
  return true;
}

async function shareLink() {
  const url = compose.link?.url;
  if (!url) return;
  const payload = compose.link.payload;
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({
        title: "뛰는 사신 — 마음이 달려가는 편지",
        text: `${payload.s}님이 ${payload.r}님에게 보낸 편지가 달려갑니다`,
        url,
      });
      return;
    } catch (error) {
      if (error?.name === "AbortError") return;
    }
  }
  await copyLink();
}

function replyToLetter() {
  if (!context) return;
  const draft = reversePayload(context.payload, Date.now());
  dialog().close();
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
}

function showLinkError(message) {
  $("#loading")?.remove();
  $("#link-error-message").textContent =
    message || "편지 링크가 손상됐거나 올바르지 않아요.";
  $("#link-error").hidden = false;
  for (const button of $$(
    ".play-control, #restart, #overview, #back, #compass, #recenter, #compose-open, #skip-arrival",
  ))
    button.disabled = true;
}

function fail(error) {
  console.error("배달 지도를 열 수 없습니다.", error);
  $("#loading")?.remove();
  $("#error-message").textContent =
    error?.message || "WebGL을 지원하는 브라우저와 인터넷 연결이 필요해요.";
  $("#error-panel").hidden = false;
  for (const button of $$(
    ".play-control, #restart, #overview, #back, #compass, #recenter",
  ))
    button.disabled = true;
}

/* ---------------- Animation ---------------- */

function animate(now) {
  if (document.hidden) {
    lastTime = 0;
    frameId = requestAnimationFrame(animate);
    return;
  }
  const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.25) : 0;
  lastTime = now;
  const live = isLiveMode();
  if (!scrubbing) {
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
  if (journey.state === "arrived" && !arrivalShown && !scrubbing) {
    arrivalElapsed += dt;
    if (arrivalElapsed > 1) {
      arrivalShown = true;
      openLetter();
    }
  }
  navigation.update(now, dt);
  if (now - lastUI > 100) {
    refreshUI();
    lastUI = now;
  }
  $("#compass-needle").style.transform =
    "rotate(" + -navigation.map.getBearing() + "deg)";
  frameId = requestAnimationFrame(animate);
}

/* ---------------- Init ---------------- */

async function init() {
  hydrateIcons();
  refreshMailboxBadge();
  const hash = location.hash;
  let decoded = null;
  const hasShareHash =
    hash && (hash.startsWith("#m=") || /[?&]m=/.test(hash));
  if (hasShareHash) {
    try {
      decoded = await decodeShareHash(hash);
    } catch (error) {
      showLinkError(
        error instanceof PayloadError ? error.message : undefined,
      );
      return;
    }
  }
  context = decoded ? sharedContext(decoded) : demoContext();
  try {
    if (context.kind === "demo") {
      const request = await fetch(
        import.meta.env.BASE_URL + "data/osrm-response.json",
        { signal: AbortSignal.timeout(8000) },
      );
      if (!request.ok)
        throw new Error("저장한 경로를 읽지 못했어요. 페이지를 다시 열어주세요.");
      route = makeRoute(await request.json());
    } else {
      const result = await fetchRoute(context.payload.o.c, context.payload.d.c, {
        signal: AbortSignal.timeout(12000),
      });
      route = result.route;
      context.fallback = result.fallback;
      if (result.fallback)
        notice("실제 경로를 불러오지 못해 곡선 경로로 안내해요");
      recordReceived(context.payload);
    }
    setupJourney();
    setupChrome();
    navigation = await createNavigationMap(
      $("#map"),
      route,
      getFrame,
      mapMode,
      notice,
      {
        originName: context.payload.o.n,
        destName: context.payload.d.n,
        character: context.payload.ch,
      },
    );
    navigation.map.on("click", (event) => {
      if (picking) handleMapPick(event.lngLat);
    });
    $("#loading")?.remove();
    for (const button of $$(".play-control, #restart")) button.disabled = false;
    if (!isLiveMode()) scrubber().disabled = false;
    refreshUI();
    Object.defineProperty(window, "__MESSENGER__", {
      configurable: true,
      get: () => ({
        state: journey.state,
        traveled: journey.traveled,
        distance: route.distance,
        progress: journey.progress,
        coordinate: route.sample(journey.traveled).coordinate,
        routePoints: route.coordinates.length,
        scrubbing,
        context: context.kind,
        realtime: context.realtime && !context.replaying,
        replaying: context.replaying,
        skipped: context.skipped,
        fallback: context.fallback,
        sender: context.payload.s,
        recipient: context.payload.r,
        origin: context.payload.o.n,
        destination: context.payload.d.n,
        character: context.payload.ch,
        duration: context.payload.du,
        ...navigation.diagnostics,
      }),
    });
    frameId = requestAnimationFrame(animate);
    navigation.map.getCanvas().addEventListener("webglcontextlost", () => {
      cancelAnimationFrame(frameId);
      if (journey.state === "running" && !isLiveMode()) journey.toggle();
      refreshUI();
      notice("지도 연결을 복구하고 있어요");
    });
    navigation.map
      .getCanvas()
      .addEventListener("webglcontextrestored", () => location.reload());
  } catch (error) {
    fail(error);
  }
}

/* ---------------- Events ---------------- */

function bindEvents() {
  for (const button of $$(".play-control"))
    button.addEventListener("click", () => {
      if (!journey) return;
      if (journey.state === "arrived") {
        arrivalShown = true;
        openLetter();
        return;
      }
      journey.toggle();
      refreshUI();
    });
  $("#restart").addEventListener("click", restart);
  $("#letter-restart").addEventListener("click", restart);
  $("#letter-reply").addEventListener("click", replyToLetter);
  $("#close-letter").addEventListener("click", () => dialog().close());
  dialog().addEventListener("click", (event) => {
    const rect = dialog().getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      dialog().close();
  });
  $("#overview").addEventListener("click", () => navigation?.overview());
  $("#back").addEventListener("click", () => navigation?.overview());
  $("#recenter").addEventListener("click", () => {
    navigation?.follow(true);
    notice("전령의 발걸음을 따라갑니다");
  });
  $("#compass").addEventListener("click", () => navigation?.north());
  $("#reload").addEventListener("click", () => location.reload());
  $("#skip-arrival").addEventListener("click", skipToArrival);
  $("#compose-open").addEventListener("click", () => openCompose());
  $("#mailbox-open").addEventListener("click", openMailbox);
  $("#mailbox-close").addEventListener("click", () => mailboxDialog().close());
  mailboxDialog().addEventListener("click", (event) => {
    const rect = mailboxDialog().getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      mailboxDialog().close();
  });
  $("#mailbox-list").addEventListener("click", (event) => {
    const target = event.target.closest(".mailbox-item");
    if (!target) return;
    const entry = loadMailbox()[Number(target.dataset.index)];
    if (entry) {
      mailboxDialog().close();
      navigateTo(entry.url);
    }
  });

  scrubber().addEventListener("pointerdown", () => {
    if (isLiveMode()) return;
    scrubbing = true;
    wasRunning = journey.state === "running";
  });
  scrubber().addEventListener("input", () => {
    if (isLiveMode() || !journey) return;
    journey.seek(Number(scrubber().value) / 1000);
    if (journey.state !== "arrived") {
      arrivalShown = false;
      arrivalElapsed = 0;
    }
    refreshUI();
    navigation?.update(performance.now(), 0, true);
  });
  function endScrub() {
    if (!scrubbing) return;
    scrubbing = false;
    if (wasRunning && journey.state !== "arrived") journey.state = "running";
    lastTime = 0;
    refreshUI();
  }
  scrubber().addEventListener("change", endScrub);
  window.addEventListener("pointerup", endScrub);
  window.addEventListener("pointercancel", endScrub);

  $("#compose-close").addEventListener("click", closeCompose);
  $("#compose-cancel").addEventListener("click", closeCompose);
  $("#compose-form").addEventListener("submit", generateLink);
  composeDialog().addEventListener("click", (event) => {
    const rect = composeDialog().getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      closeCompose();
  });
  composeDialog().addEventListener("close", () => {
    preview3d?.stop();
    abortSearch();
  });
  $("#c-body").addEventListener("input", updateBodyCount);
  for (const id of ["#c-sender", "#c-recipient", "#c-title", "#c-body"])
    $(id).addEventListener("input", clearComposeError);

  for (const button of $$(".ep-change"))
    button.addEventListener("click", () =>
      openPlacePanel(button.dataset.endpoint),
    );
  $("#place-panel").addEventListener("click", (event) => {
    if (event.target.closest("#place-panel-close")) closePlacePanel();
  });
  $("#c-search").addEventListener("input", (event) => {
    const query = event.target.value.trim();
    abortSearch();
    if (query.length < 2) {
      $("#c-results").innerHTML = "";
      setSearchStatus(query ? "두 글자 이상 입력해주세요" : "");
      return;
    }
    setSearchStatus("장소를 찾고 있어요…");
    compose.searchTimer = setTimeout(() => runSearch(query), 380);
  });
  $("#c-results").addEventListener("click", (event) => {
    const target = event.target.closest(".place-result");
    if (!target) return;
    const result = compose.results[Number(target.dataset.index)];
    if (result) choosePlace(result);
  });
  $("#c-geolocate").addEventListener("click", useMyLocation);
  $("#c-pick-map").addEventListener("click", startMapPick);
  $("#c-place-cancel").addEventListener("click", closePlacePanel);
  $("#pick-cancel").addEventListener("click", cancelMapPick);
  $(".preset-row").addEventListener("click", (event) => {
    const target = event.target.closest("[data-preset]");
    if (target) applyPreset(target.dataset.preset);
  });
  $("#c-characters").addEventListener("click", (event) => {
    const target = event.target.closest(".char-chip");
    if (!target) return;
    compose.character = target.dataset.character;
    for (const chip of $$("#c-characters .char-chip")) {
      const selected = chip.dataset.character === compose.character;
      chip.classList.toggle("is-selected", selected);
      chip.setAttribute("aria-checked", String(selected));
    }
    preview3d?.setCharacter(compose.character);
    preview3d?.start();
  });
  $("#c-time").addEventListener("change", (event) => {
    const input = event.target.closest('input[name="c-time"]');
    if (!input) return;
    compose.timeMode = input.value;
    for (const chip of $$("#c-time .time-chip"))
      chip.classList.toggle(
        "is-selected",
        chip.querySelector("input")?.value === compose.timeMode,
      );
  });
  $("#c-copy").addEventListener("click", async () => {
    const ok = await copyLink();
    if (!ok) return;
    const button = $("#c-copy");
    button.textContent = "복사됨";
    setTimeout(() => {
      button.textContent = "복사";
    }, 1800);
  });
  $("#c-share").addEventListener("click", shareLink);
  $("#c-view").addEventListener("click", () => {
    if (compose.link?.url) navigateTo(compose.link.url);
  });
  $("#c-again").addEventListener("click", () => openCompose());
  $("#link-error-home").addEventListener("click", () => {
    history.replaceState(null, "", location.pathname + location.search);
    location.reload();
  });
}

window.addEventListener("pagehide", () => {
  cancelAnimationFrame(frameId);
  clearTimeout(toastTimer);
  preview3d?.dispose();
  navigation?.dispose();
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});

bindEvents();
init();
