# 인수인계 · 뛰는 사신 v4 (앱인토스 · TDS · 실위치)

## 이번 변경 (v3 → v4)

지시: **"앱인토스로 내주고, ui는 tds로 만들어주고, 실제 지도랑 실제 위치 활용하는걸로 디벨롭해"**

1. **TDS UI 전면 전환** — 바닐라 DOM/CSS(v3) → React 18 + `@toss/tds-mobile` 2.5.1 / `@toss/tds-mobile-ait` 2.5.1 / `@emotion/react` / `@toss/tds-colors` 0.1.0.
   - TDS 컴포넌트: `BottomSheet`(편지 쓰기·도착 편지·우편함), `Button`, `TextField`, `TextArea`, `SearchField`, `SegmentedControl`, `Slider`, `Toast`.
   - 토스 앱: `TDSMobileAITProvider`(safe area·UA 주입). 일반 웹: `TDSMobileProvider` + `colors.light.css`의 `--adaptive*` 토큰. (TDSMobileAITProvider는 일반 브라우저에서 `getSafeAreaInsets`가 브리지 상수를 읽다 console.error를 남기므로 토스 환경에서만 쓴다.)
   - TDS 글로벌 리셋이 body 폰트를 Toss 전용 폰트로 덮으므로 `body { font-family: Pretendard … !important }` + Pretendard Variable CDN으로 맞췄다.
   - TDS `Button display="full"`은 borderRadius 0이라 둥근 버튼이 필요한 곳은 `display="block"`을 쓴다.
2. **실제 위치** — `src/location.js`: 앱인토스 `Device.getLocation({accuracy: Balanced})` → `navigator.geolocation` 폴백(+ 자체 9.5s 타임아웃 경쟁: 권한 창이 응답 없이 떠 있어도 폴백). 앱 진입 시 내 위치를 출발지로 자동 세팅 + `reversePlaceName`으로 동네/장소명 표시(도로명만 나오면 동 이름). 도착지는 서울역 80km 이내·서울역이 더 가까우면 경복궁, 아니면 운정중앙역(`src/places.js`). 거부 시 저장 경로(다율동→운정중앙역)로 폴백, 카드의 `내 위치로 출발하기` 칩으로 재요청.
3. **실제 지도** — Carto Positron(라이트 기본)/Dark Matter(다크 토글) + OpenFreeMap 폴백. 레이어 색을 테마별로 재적용, 스타일 전환 시 오버레이(경로·셰브론·전령 레이어) 재구성. 장거리 경로는 zoom/pitch/전령 스케일을 자동 조정(`followProfile`), `minZoom` 5.
4. **앱인토스** — `apps-in-toss.config.ts`(SDK 3.x, appName `running-messenger`, 권한 geolocation·clipboard write, 라이트 내비게이션 바+뒤로가기+제목, webBundleDir dist). `src/toss.js`: `Environment.initialURL`(`window.__appsInTossConstants.schemeUri`)의 `m` 파싱, `Share.createLink`(실패 시 `https://chatting-6339f.web.app/#m=...` 폴백), `Share.sendMessage`, `graniteEvent` backEvent → 시트 닫기/`Screen.close`.
5. **v3 자산 유지** — `#m=` 페이로드 형식·`payload.js`·`journey.js`·`mailbox.js`·`characters.js`·`messenger.js` 유지. `geo.js`에 `reversePlaceName` 추가.
6. 파일 정리: `src/main.js`, `src/icons.js`(바닐라) 삭제 → `src/main.jsx`, `src/icons.jsx`, `App.jsx`, `ComposeSheet.jsx`, `LetterSheet.jsx`, `MailboxSheet.jsx`, `places.js`, `location.js`, `toss.js`, `style.css`(전면 재작성).

## 검증 (2026-12-25, Node 20.20.1)
- `npm test`: 27개 통과 (journey 6 + payload + mailbox + places 3 + geo 4).
- `npm run build:web`: vite build 성공 — dist 약 2.9MB(gzip ~800KB), tds 1.17MB·maplibre 1.01MB·three 495KB·index 182KB.
- `npx ait build`: 성공 — `running-messenger.ait` 1.49MB(1,491,054 B, deploymentId `01a2ab46-13a5-7fe4-b869-febfff792ea7`, 2026-12-25 빌드). 압축 해제 100MB 제한 여유.
- `npm run test:e2e` (Playwright, 390×844 모바일 중심 + 데스크톱 1개): **11개 통과** —
  모바일 주행·스크러빙·도착·다시 달리기 / 편지 쓰기→링크→실시간 수신→도착 편지→답장→우편함 / 장소 검색·지도 찍기 / 권한 거부 폴백+재요청 / 제주 좌표 자동 반영(554km·zoom 9.4) / 테마 전환 / 잘못된 링크 / 모션 줄이기 / Carto 실패→OpenFreeMap / 경로·위치 없음 오류 화면 / 데스크톱 1280×720. 콘솔 에러 0·로컬 404 0.
- 앱인토스 환경 모의(`window.__appsInTossConstants.schemeUri = intoss://running-messenger?m=…`)로 딥링크 진입 → 편지 열림, `Share.createLink` 실패 시 웹 링크 폴백, TDSMobileAITProvider 경로 콘솔 에러 0 확인.
- 빌드 `.ait` 내용: dist + 설정. 콘솔 업로드·토스 앱 테스트·검토 요청은 **하지 않았다** — 콘솔 로그인/등록(사업자·약관)과 토스 앱 테스트가 원희 님 몫.

## 환경 메모
- Node 20.20.1 필수 (`$HOME/.nvm/versions/node/v20.20.1/bin`). Node 26.15.1은 vite build 중 heap OOM으로 죽는다.
- 샌드박스에서 E2E를 돌릴 땐 `PW_CHROME_PATH`(Chromium 실행 파일)와 `LD_LIBRARY_PATH`(libnss3 등)가 필요했다.
- TDS BottomSheet: 닫힘 애니메이션이 끝나야 딤이 사라진다. 닫자마자 지도를 누르는 테스트는 시트가 hidden 된 뒤 클릭해야 한다.
- **TDS 도메인 가드**: `@toss/tds-mobile` 번들에 난독화된 런타임 가드가 있어 localhost가 아닌 일반 도메인에서 실행하면
  `Error: @toss/tds-mobile은 앱인토스 개발에만 사용할 수 있어요.`로 앱이 즉시 중단된다. → v4(TDS)는 `.ait`(토스 앱 WebView) 전용.
  2026-12-25 Firebase `chatting-6339f` 사이트에 v4를 배포했다가 이 오류를 확인하고 v3(main 빌드)로 롤백(deploy)했다. 현재 웹 라이브는 v3.
  v3·v4 페이로드 형식은 같아서 v4에서 만든 `#m=` 링크가 v3 웹에서 그대로 열리는 것을 확인했다(공유 실패 시 웹 폴백용).

## QA 패스 (2026-12-25) — 디테일 UI 전수 QA 및 수정

- **안내 거리 기준 수정**: `route.guidance()`의 `직진` 거리가 남은 전체 거리(예: 3.9km)로 나오던 것을 **다음 회전까지의 거리**(없으면 도착지까지)로 고쳤다. 같은 교차로의 15m 이내 미세 꺾임은 한 번만 안내한다. → 편지의 `총 4.3km`와 혼동되던 `직진 3.9km` 불일치 해소.
- **주행 HUD**: 이미 내 위치에서 출발 중일 때 `내 위치에서 출발` 칩 숨김(도착 후에도 숨김) · 데모의 `DELIVERY 001` 제거/공유 편지는 `편지 #번호` · 도착 시 `0m` 제거 · 다크 모드에서 지도뿐 아니라 HUD(카드·하단 바·칩)까지 야간 토큰 적용.
- **편지 쓰기**: 본문 좌우 패딩 4→24px 정렬 · TDS SegmentedControl 5항목을 한 줄 균등 폭으로(375px 포함 잘림 0) · 검증 오류가 스크롤 없이 고정 표시 · 검색 결과 자동 스크롤 · 주요 버튼/칩 터치 영역 44px.
- **도착 편지**: 헤더 `DELIVERED WITH LOVE` → `도착한 편지` · 긴 이름이 메타 표를 넘치지 않게 줄바꿈.
- **우편함**: 편지별 삭제 버튼(48px) 추가 · 좌우 패딩 정렬.
- **토스트**: 주행 중 100ms 리렌더로 TDS Toast 타이머가 계속 리셋돼 사라지지 않던 문제 수정(안정 콜백+자체 타이머) · 하단 바/시트 CTA를 가리지 않게 위치 보정.
- **카메라**: 추적 시점에 bottom padding 88px을 줘 소형 iPhone SE(375×667)에서 3D 전령이 저작권 문구와 겹치지 않게 함.
- **접근성**: 보조 텍스트 색 대비 상향(#8b95a1→#66707e), 키보드 포커스 링 TDS 리셋에 밀리던 문제 수정.
- 검증: 단위 29개 통과 · Playwright E2E 13개 통과(Nominatim 스텁으로 이름 테스트 고정) · `npm run build` 성공.
- 새 `running-messenger.ait`: 1,491,922 B · deploymentId `01a2ab80-aa26-7908-a514-67ffd86f4d3d` (`downloads/running-messenger.ait`). `store/screenshots/01~04.png` 갱신.
- 증적: `downloads/rm_qa_before_after.png`, `rm_qa_after_run.png`, `rm_qa_after_se.png`, `rm_qa_after_compose.png`, `rm_qa_after_dark.png`.

## 남은 일 (원희 님)
1. 앱인토스 콘솔에서 앱 등록 — appName은 **`running-messenger`** (설정과 일치해야 함, 한 번 등록하면 변경 불가), 앱 이름 `뛰는 사신`.
2. `running-messenger.ait` 업로드 → 토스 앱 테스트(QR) → 검토 요청 → 출시.
3. 콘솔 입력용 메타데이터·로고·스크린샷: `store/apps-in-toss-submission.md`, `store/`.
4. **`main`에 머지하지 말 것**: `main`은 v3 웹(chatting-6339f.web.app·GitHub Pages)이라 TDS 가드가 없는 v3가 라이브다. v4 branch(`feat/apps-in-toss-tds`)는 `.ait` 빌드용으로 둔다. (머지하면 GitHub Pages도 v4가 되어 TDS 가드로 깨진다.)
