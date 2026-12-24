import "./style.css";
import { Journey, makeRoute, SPEED, distanceText } from "./journey.js";
import { createNavigationMap } from "./navigation-map.js";
import { icon } from "./icons.js";

const $ = (selector) => document.querySelector(selector);
for (const element of document.querySelectorAll("[data-icon]"))
  element.innerHTML = icon(element.dataset.icon);
const dialog = $("#letter-dialog"),
  scrubber = $("#scrubber");
let journey,
  route,
  navigation,
  scrubbing = false,
  wasRunning = false;
let lastTime = 0,
  lastUI = 0,
  frameId,
  arrivalElapsed = 0,
  arrivalShown = false;
let toastTimer, previousState;
const getFrame = () => ({
  position: route.sample(journey.traveled),
  state: journey.state,
  traveled: journey.traveled,
  scrubbing,
});
function notice(message) {
  $("#toast").textContent = message;
  $("#toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $("#toast").hidden = true;
  }, 3200);
}
function mapMode(mode) {
  $("#overview").setAttribute("aria-pressed", String(mode === "overview"));
  $("#overview").setAttribute(
    "aria-label",
    mode === "overview" ? "추격 시점으로 돌아가기" : "전체 경로 보기",
  );
  $("#recenter").classList.toggle("is-detached", mode !== "following");
}
function refreshUI() {
  const state = journey.state,
    progress = Math.round(journey.progress * 100);
  const seconds = Math.ceil(journey.remaining / SPEED);
  $("#time-left").innerHTML =
    seconds >= 60
      ? Math.floor(seconds / 60) +
        "<small>분</small> " +
        (seconds % 60) +
        "<small>초</small>"
      : seconds + "<small>초</small>";
  $("#distance-left").textContent = distanceText(journey.remaining);
  const arrival = new Date(Date.now() + seconds * 1000);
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
  if (!scrubbing) scrubber.value = String(Math.round(journey.progress * 1000));
  scrubber.style.setProperty("--progress", journey.progress * 100 + "%");
  scrubber.setAttribute(
    "aria-valuetext",
    progress + "% 배달, " + distanceText(journey.remaining) + " 남음",
  );
  $("#percent").textContent = progress + "%";
  if (previousState !== state) {
    const status = {
      ready: "출발 준비",
      running: "배달 중",
      paused: "잠시 쉬는 중",
      arrived: "배달 완료",
    }[state];
    $("#run-status").innerHTML = "<i></i>" + status;
    $("#guide-caption").textContent = {
      ready: "당신의 마음을 품고, 운정중앙역으로",
      running: "편지 한 통, 발걸음으로 전하는 안부",
      paused: "서두르지 않아도, 마음은 꼭 도착하니까요",
      arrived: "편지가 무사히 도착했어요. 봉인을 열어보세요",
    }[state];
    $("#progress-label").textContent = {
      ready: "편지를 보내볼까요?",
      running: "마음을 전하는 중",
      paused: "잠시 숨을 고르고 있어요",
      arrived: "4.2km를 달려온 마음",
    }[state];
    for (const button of document.querySelectorAll(".play-control")) {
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
  }
}
function openLetter() {
  if (!dialog.open) dialog.showModal();
}
function restart() {
  if (!journey) return;
  dialog.close();
  journey.reset();
  journey.toggle();
  arrivalElapsed = 0;
  arrivalShown = false;
  scrubbing = false;
  navigation.follow(true);
  lastTime = 0;
  refreshUI();
  notice("새로운 마음을 품고, 다시 출발해요");
}
for (const button of document.querySelectorAll(".play-control"))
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
$("#overview").addEventListener("click", () => navigation?.overview());
$("#back").addEventListener("click", () => navigation?.overview());
$("#recenter").addEventListener("click", () => {
  navigation?.follow(true);
  notice("전령의 발걸음을 따라갑니다");
});
$("#compass").addEventListener("click", () => navigation?.north());
$("#reload").addEventListener("click", () => location.reload());
scrubber.addEventListener("pointerdown", () => {
  scrubbing = true;
  wasRunning = journey.state === "running";
});
scrubber.addEventListener("input", () => {
  journey.seek(Number(scrubber.value) / 1000);
  if (journey.state !== "arrived") {
    arrivalShown = false;
    arrivalElapsed = 0;
  }
  refreshUI();
  navigation.update(performance.now(), 0, true);
});
function endScrub() {
  if (!scrubbing) return;
  scrubbing = false;
  if (wasRunning && journey.state !== "arrived") journey.state = "running";
  lastTime = 0;
  refreshUI();
}
scrubber.addEventListener("change", endScrub);
window.addEventListener("pointerup", endScrub);
window.addEventListener("pointercancel", endScrub);
function animate(now) {
  if (document.hidden) {
    lastTime = 0;
    frameId = requestAnimationFrame(animate);
    return;
  }
  const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.25) : 0;
  lastTime = now;
  if (!scrubbing) journey.update(dt);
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
function fail(error) {
  console.error("배달 지도를 열 수 없습니다.", error);
  $("#loading")?.remove();
  $("#error-message").textContent =
    error.message || "WebGL을 지원하는 브라우저와 인터넷 연결이 필요해요.";
  $("#error-panel").hidden = false;
  for (const button of document.querySelectorAll(
    ".play-control, #restart, #overview, #back, #compass, #recenter",
  ))
    button.disabled = true;
}
async function init() {
  try {
    const request = await fetch(
      import.meta.env.BASE_URL + "data/osrm-response.json",
      { signal: AbortSignal.timeout(8000) },
    );
    if (!request.ok)
      throw new Error("저장한 경로를 읽지 못했어요. 페이지를 다시 열어주세요.");
    route = makeRoute(await request.json());
    journey = new Journey(route.distance);
    navigation = await createNavigationMap(
      $("#map"),
      route,
      getFrame,
      mapMode,
      notice,
    );
    $("#loading")?.remove();
    for (const button of document.querySelectorAll(".play-control, #restart"))
      button.disabled = false;
    scrubber.disabled = false;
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
        ...navigation.diagnostics,
      }),
    });
    frameId = requestAnimationFrame(animate);
    navigation.map.getCanvas().addEventListener("webglcontextlost", () => {
      cancelAnimationFrame(frameId);
      if (journey.state === "running") journey.toggle();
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
window.addEventListener("pagehide", () => {
  cancelAnimationFrame(frameId);
  clearTimeout(toastTimer);
  navigation?.dispose();
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});
init();
