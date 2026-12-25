import { isValidCoordinate } from "./journey.js";
import { isTossEnv, loadTossSdk } from "./toss.js";

// 실제 위치: 앱인토스 `Device.getLocation(getCurrentLocation)` 우선 →
// 일반 웹/브라우저는 navigator.geolocation 폴백.

function readGeolocationErrorCode(error) {
  const code = error?.code;
  if (code === 1 || code === "PERMISSION_DENIED") return "denied";
  if (code === 3 || code === "TIMEOUT") return "timeout";
  return "unavailable";
}

function isTossPermissionError(sdk, error) {
  if (!error) return false;
  try {
    if (
      sdk?.GetCurrentLocationPermissionError &&
      error instanceof sdk.GetCurrentLocationPermissionError
    )
      return true;
  } catch {
    // ignore
  }
  const code = String(error?.code || "");
  const name = String(error?.name || "");
  return (
    ["PERMISSION_DENIED", "OS_PERMISSION_DENIED", "NOT_ALLOWED"].includes(code) ||
    /permission/i.test(name)
  );
}

function webLocate({ timeout = 9000 } = {}) {
  return new Promise((resolve, reject) => {
    if (
      typeof navigator === "undefined" ||
      !navigator.geolocation?.getCurrentPosition
    ) {
      reject({ reason: "unsupported" });
      return;
    }
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };
    // 브라우저가 권한 창을 띄운 채 멈춰 있어도 일정 시간 뒤엔 폴백하도록 보장한다.
    const timer = setTimeout(
      () => finish(reject, { reason: "timeout" }),
      timeout + 500,
    );
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const coord = [
          position.coords.longitude,
          position.coords.latitude,
        ];
        if (!isValidCoordinate(coord)) {
          finish(reject, { reason: "invalid" });
          return;
        }
        finish(resolve, {
          coord,
          accuracy: Number.isFinite(position.coords.accuracy)
            ? position.coords.accuracy
            : null,
          source: "web",
        });
      },
      (error) => finish(reject, { reason: readGeolocationErrorCode(error) }),
      { enableHighAccuracy: true, timeout, maximumAge: 60000 },
    );
  });
}

/**
 * 현재 위치를 한 번 가져온다.
 * 성공: { ok: true, coord: [lon, lat], accuracy, source: "toss" | "web" }
 * 실패: { ok: false, reason: "denied" | "timeout" | "unavailable" | "unsupported" | "invalid", source }
 */
export async function locate({ timeout = 9000 } = {}) {
  if (isTossEnv()) {
    const sdk = await loadTossSdk();
    if (sdk?.Device?.getLocation) {
      try {
        const accuracy = sdk.Accuracy?.Balanced ?? 3;
        const location = await sdk.Device.getLocation({ accuracy });
        const coord = [
          Number(location?.coords?.longitude),
          Number(location?.coords?.latitude),
        ];
        if (isValidCoordinate(coord)) {
          const acc = Number(location?.coords?.accuracy);
          return {
            ok: true,
            coord,
            accuracy: Number.isFinite(acc) ? acc : null,
            source: "toss",
          };
        }
        return { ok: false, reason: "invalid", source: "toss" };
      } catch (error) {
        if (isTossPermissionError(sdk, error)) {
          return { ok: false, reason: "denied", source: "toss" };
        }
        // 권한 거부가 아닌 브리지 오류라면 웹 geolocation으로 한 번 더 시도한다.
      }
    }
  }
  try {
    const result = await webLocate({ timeout });
    return { ok: true, ...result };
  } catch (error) {
    return {
      ok: false,
      reason: error?.reason || "unavailable",
      source: "web",
    };
  }
}

/** 위치 권한을 다시 요청한다(앱인토스는 권한 다이얼로그, 웹은 geolocation 재요청). */
export async function requestLocationPermission() {
  if (isTossEnv()) {
    const sdk = await loadTossSdk();
    const fn = sdk?.Device?.getLocation;
    if (fn?.openPermissionDialog) {
      try {
        const status = await fn.openPermissionDialog();
        return status;
      } catch {
        // ignore
      }
    }
  }
  return null;
}

export function locateFailureMessage(result) {
  switch (result?.reason) {
    case "denied":
      return "위치 권한이 꺼져 있어요. 권한을 허용하면 내 위치에서 출발할 수 있어요.";
    case "timeout":
      return "위치를 찾는 데 시간이 오래 걸려요. 잠시 후 다시 시도해주세요.";
    case "unsupported":
      return "이 환경에서는 위치를 사용할 수 없어요. 장소 검색이나 지도에서 직접 찍어주세요.";
    case "invalid":
      return "위치 정보를 읽지 못했어요. 장소 검색이나 지도에서 직접 찍어주세요.";
    default:
      return "위치를 가져올 수 없어요. 장소 검색이나 지도에서 직접 찍어주세요.";
  }
}
