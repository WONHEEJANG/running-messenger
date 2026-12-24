import "./style.css";
import { Journey, makeRoute, SPEED } from "./journey.js";
import { createWorld } from "./world.js";

const $ = (selector) => document.querySelector(selector);
const start = $("#start");
const restart = $("#restart");
const dialog = $("#letter-dialog");
let journey,
  world,
  overview = false,
  arrivalElapsed = 0,
  arrivalShown = false;
let lastTime = 0,
  animationTime = 0;
let frameId, renderedState;
const format = (value) => Math.ceil(value).toLocaleString("ko-KR");

function refreshUI() {
  const state = journey.state;
  if (renderedState !== state) {
    const titles = {
      ready: "한 통의 마음,<br/>배달을 시작할까요?",
      running: "작은 발걸음에,<br/>마음을 싣고 있어요.",
      paused: "잠깐의 쉼도,<br/>여정의 일부니까요.",
      arrived: "당신의 마음이,<br/>무사히 도착했어요.",
    };
    $("#delivery-title").innerHTML = titles[state];
    renderedState = state;
  }
  const percentage = Math.floor(journey.progress * 100);
  $("#percentage").innerHTML = percentage + "<span>%</span>";
  $("#progress-fill").style.width = journey.progress * 100 + "%";
  $("#progress").setAttribute("aria-valuenow", percentage);
  $("#distance").innerHTML = format(journey.remaining) + "<small> m</small>";
  $("#eta").innerHTML =
    Math.ceil(journey.remaining / SPEED) + "<small> 초</small>";
  const labels = {
    ready: [
      "편지 보내기 · 출발",
      "↗",
      "사신이 신발 끈을 묶고 있어요",
      "출발을 기다리는 중",
    ],
    running: [
      "잠깐 쉬어가기",
      "Ⅱ",
      "당신의 마음을 품고 달리는 중",
      "편지를 배달하고 있어요",
    ],
    paused: [
      "이어서 달리기",
      "↗",
      "잠시 숨을 고르고 있어요",
      "잠시 쉬어가는 중",
    ],
    arrived: [
      "도착한 편지 열기",
      "✉",
      "마음이 무사히 도착했어요",
      "운정중앙역 · 배달 완료",
    ],
  };
  const [label, icon, description, mapStatus] = labels[state];
  $("#start-label").textContent = label;
  $("#start-icon").textContent = icon;
  if ($("#journey-state").textContent !== description)
    $("#journey-state").textContent = description;
  $("#map-status").textContent = mapStatus;
  restart.disabled = state === "ready";
}
function reset(andRun = false) {
  dialog.close();
  journey.reset();
  world.reset();
  arrivalElapsed = 0;
  arrivalShown = false;
  if (andRun) journey.toggle();
  lastTime = 0;
  refreshUI();
}
function openLetter() {
  if (!dialog.open) dialog.showModal();
}
start.addEventListener("click", () => {
  if (journey.state === "arrived") {
    arrivalShown = true;
    openLetter();
    return;
  }
  journey.toggle();
  refreshUI();
});
restart.addEventListener("click", () => reset(true));
$("#letter-restart").addEventListener("click", () => reset(true));
$("#close-letter").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", (event) => {
  const rect = dialog.getBoundingClientRect();
  if (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  )
    dialog.close();
});
$("#camera").addEventListener("click", (event) => {
  if (!world) return;
  overview = !overview;
  world.setOverview(overview);
  event.currentTarget.setAttribute("aria-pressed", String(overview));
  event.currentTarget.innerHTML =
    '<span aria-hidden="true">⌖</span> ' +
    (overview ? "사신 따라가기" : "전체 지도");
});
function animate(now) {
  if (document.hidden) {
    lastTime = 0;
    frameId = requestAnimationFrame(animate);
    return;
  }
  const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.1) : 0;
  lastTime = now;
  animationTime += dt;
  journey.update(dt);
  if (journey.state === "arrived" && !arrivalShown) {
    arrivalElapsed += dt;
    if (arrivalElapsed >= 1.6) {
      arrivalShown = true;
      openLetter();
    }
  }
  refreshUI();
  world.render(journey, dt, animationTime);
  frameId = requestAnimationFrame(animate);
}
async function init() {
  let response;
  try {
    const request = await fetch(
      import.meta.env.BASE_URL + "data/osrm-response.json",
      { signal: AbortSignal.timeout(5000) },
    );
    if (request.ok) response = await request.json();
  } catch {
    /* An offline/malformed route gets a clearly labeled local fallback. */
  }
  const route = makeRoute(response);
  journey = new Journey(route.distance);
  $("#route-source").textContent =
    route.source === "osrm"
      ? "OSRM · © OpenStreetMap contributors"
      : "곡선 대체 경로 · 연출용";
  $("#route-source").title =
    "배경 건물은 절차적 연출입니다. 실제 보행 안내 경로가 아닙니다.";
  try {
    world = createWorld($("#scene"), route);
    start.disabled = false;
    refreshUI();
    frameId = requestAnimationFrame(animate);
    // Read-only observability for smoke tests and local performance checks.
    Object.defineProperty(window, "__MESSENGER__", {
      configurable: true,
      get: () => ({
        state: journey.state,
        traveled: journey.traveled,
        distance: route.distance,
        source: route.source,
        progress: journey.progress,
        overview,
        ...world.diagnostics,
      }),
    });
    rendererEvents();
  } catch (error) {
    console.error("3D 마을을 만들 수 없습니다.", error);
    $("#scene").innerHTML =
      '<div class="scene-error"><strong>작은 마을을 열지 못했어요.</strong><p>WebGL을 지원하는 브라우저에서 하드웨어 가속을 켠 후 다시 열어주세요.</p><button type="button" onclick="location.reload()">다시 열기 ↻</button></div>';
    $("#start-label").textContent = "3D 화면을 확인해주세요";
    $("#journey-state").textContent = "WebGL을 사용할 수 없어요";
    $("#camera").disabled = true;
  }
}
function rendererEvents() {
  $("#scene canvas").addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    cancelAnimationFrame(frameId);
    if (journey.state === "running") journey.toggle();
    refreshUI();
    $("#map-status").textContent = "3D 연결 복구 중 · 잠시 기다려주세요";
  });
  $("#scene canvas").addEventListener("webglcontextrestored", () =>
    location.reload(),
  );
}
window.addEventListener("pagehide", () => {
  cancelAnimationFrame(frameId);
  world?.dispose();
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});
init();
