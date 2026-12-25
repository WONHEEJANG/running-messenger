import { defineConfig } from "@apps-in-toss/web-framework/config";

// 앱인토스(Apps in Toss) WebView 미니앱 설정 — SDK 3.x
// appName은 콘솔에 등록한 앱 이름과 같아야 한다. (한 번 등록하면 바꿀 수 없음)
export default defineConfig({
  appName: "running-messenger",
  permissions: [
    { name: "geolocation", access: "access" },
    { name: "clipboard", access: "write" },
  ],
  navigationBar: {
    withBackButton: true,
    withHomeButton: false,
    withTitle: true,
    transparentBackground: false,
    theme: "light",
  },
  webView: {
    pullToRefreshEnabled: false,
    allowsBackForwardNavigationGestures: false,
    overScrollMode: "never",
  },
  webBundleDir: "dist",
});
