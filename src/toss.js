// 앱인토스(Apps in Toss) WebView 브리지 헬퍼.
// 일반 웹 브라우저에는 호스트 상수(window.__appsInTossConstants)가 없으므로 SDK를 부르지 않는다.

export const APP_NAME = "running-messenger";

export function isTossEnv() {
  return (
    typeof window !== "undefined" && Boolean(window.__appsInTossConstants)
  );
}

/** 앱에 처음 진입한 스킴 URL (intoss://... 또는 intoss-private://...) */
export function getEntryScheme() {
  if (!isTossEnv()) return "";
  try {
    const constants = window.__appsInTossConstants;
    return String(
      constants.schemeUri || constants.initialURL || constants.entryScheme || "",
    );
  } catch {
    return "";
  }
}

export function getDeploymentId() {
  if (!isTossEnv()) return "";
  try {
    return String(window.__appsInTossConstants.deploymentId || "");
  } catch {
    return "";
  }
}

let sdkPromise = null;

/** Toss WebView 안에서만 SDK를 지연 로드한다. 일반 브라우저에서는 null. */
export function loadTossSdk() {
  if (!isTossEnv()) return Promise.resolve(null);
  if (!sdkPromise) {
    sdkPromise = import("@apps-in-toss/web-framework").catch(() => null);
  }
  return sdkPromise;
}

/**
 * 편지 페이로드가 담긴 앱인토스 공유 링크를 만든다.
 * 실패하면(출시 전 테스트 번들 등) null을 돌려주고 호출한 쪽이 웹 링크를 쓴다.
 */
export async function createTossShareLink(encoded) {
  const sdk = await loadTossSdk();
  if (!sdk?.Share?.createLink) return null;
  try {
    const path = `intoss://${APP_NAME}?m=${encoded}`;
    const link = await sdk.Share.createLink({ path });
    return typeof link === "string" && link ? link : null;
  } catch {
    return null;
  }
}

/** 토스 네이티브 공유 시트를 연다. */
export async function sendTossShare(message) {
  const sdk = await loadTossSdk();
  if (!sdk?.Share?.sendMessage) return false;
  try {
    await sdk.Share.sendMessage({ message });
    return true;
  } catch {
    return false;
  }
}

/** 뒤로가기 버튼(네이티브 backEvent)을 구독한다. 구독 해제 함수를 돌려준다. */
export function subscribeTossBack(handler) {
  if (!isTossEnv()) return () => {};
  let unsubscribe = () => {};
  let cancelled = false;
  loadTossSdk().then((sdk) => {
    if (cancelled || !sdk?.graniteEvent?.addEventListener) return;
    try {
      unsubscribe = sdk.graniteEvent.addEventListener("backEvent", {
        onEvent: () => handler(),
        onError: () => {},
      });
    } catch {
      unsubscribe = () => {};
    }
  });
  return () => {
    cancelled = true;
    try {
      unsubscribe?.();
    } catch {
      // ignore
    }
  };
}

/** 미니앱 화면을 닫는다 (뒤로가기로 더 갈 곳이 없을 때). */
export async function closeTossScreen() {
  const sdk = await loadTossSdk();
  try {
    await sdk?.Screen?.close?.();
  } catch {
    // ignore
  }
}
