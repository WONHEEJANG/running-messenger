import { createRoot } from "react-dom/client";
import { TDSMobileProvider } from "@toss/tds-mobile";
import { TDSMobileAITProvider } from "@toss/tds-mobile-ait";
import "@toss/tds-colors/colors.light.css";
import App from "./App.jsx";
import "./style.css";
import { isTossEnv } from "./toss.js";

const BRAND_PRIMARY = "#3182F6";

function browserUserAgent() {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  return {
    appVersion: undefined,
    batteryModePreference: undefined,
    colorPreference: "light",
    fontA11y: undefined,
    fontScale: 100,
    isAndroid: /Android/i.test(ua),
    isIOS: /iPhone|iPad|iPod/i.test(ua),
    isTossApp: false,
    locale: "ko-KR",
    navbarPreference: undefined,
    pureSafeArea: undefined,
    safeArea: undefined,
    safeAreaBottomTransparency: undefined,
  };
}

const root = createRoot(document.getElementById("root"));

if (isTossEnv()) {
  // 토스 앱 WebView: 앱인토스 전용 Provider (safe area·UA 주입)
  root.render(
    <TDSMobileAITProvider brandPrimaryColor={BRAND_PRIMARY}>
      <App />
    </TDSMobileAITProvider>,
  );
} else {
  // 일반 웹: TDS Mobile Provider만 사용한다(AIT Provider는 토스 브리지 상수를 읽는다).
  root.render(
    <TDSMobileProvider
      userAgent={browserUserAgent()}
      token={{ color: { primary: BRAND_PRIMARY } }}
      config={{}}
    >
      <App />
    </TDSMobileProvider>,
  );
}
