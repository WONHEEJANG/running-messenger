# 뛰는 사신 v4 · Running Messenger

지도 위를 달리는 전령이 마음을 전하는 앱입니다. **TDS(Toss Design System) UI + MapLibre 실지도 + 실제 위치**로 v4를 새로 만들었고, **앱인토스(Apps in Toss) WebView 미니앱**으로 빌드(`.ait`)합니다.
기존 v3의 `#m=<deflate+base64url>` 링크 페이로드 형식은 그대로라 v3로 만든 편지 링크도 v4에서 열립니다.

## v4 — TDS · 실제 위치 · 앱인토스

### ① TDS UI (`@toss/tds-mobile` 2.5.1)
- **TDS Mobile(React 18)로 UI 레이어를 다시 작성**했습니다. 상단 경로 상태 카드(흰색 20px 라운드 카드, Toss Blue `#3182F6`), 지도 플로팅 버튼(나침반·전체 경로·지도 테마), 하단 진행 바(TDS `Slider` + 재생 버튼), 편지 쓰기 **TDS `BottomSheet`**, 도착 편지 시트, 우편함 시트가 모두 TDS 컴포넌트입니다.
- 폼은 TDS `TextField`·`TextArea`·`SearchField`·`SegmentedControl`(이동 속도) ·`Button`·`Toast`를 씁니다.
- 토스 앱 안에서는 `TDSMobileAITProvider`(safe area·UA 주입), 일반 웹에서는 `TDSMobileProvider` + `@toss/tds-colors/colors.light.css`(TDS 색상 토큰 `--adaptive*`)로 같은 화면을 그립니다.
- 글꼴은 Pretendard Variable(jsDelivr) — 토스 앱 밖에서도 같은 서체.
- 여전히 Three.js로 만든 전령 3종(**산타 전령 · 조선 사신 · 하얀 토끼**)과 3D 미리보기가 편지 쓰기 시트에 있습니다.

### ② 실제 지도 + 실제 위치
- **지도**: MapLibre GL + Carto 벡터 스타일. 밝은 **Positron**(기본)과 **Dark Matter**(우측 하단 🌙 버튼)를 전환합니다. 스타일 연결 실패 시 OpenFreeMap(positron/dark) 폴백 + 출처 표기.
- **내 위치**: 앱 진입 시 `@apps-in-toss/web-framework`의 `Device.getLocation`(앱인토스) → `navigator.geolocation`(웹) 순으로 실제 좌표를 받아 **출발지로 자동 세팅**하고 Nominatim 역지오코딩으로 동네/장소 이름을 표시합니다(도로명만 나오면 동(洞) 이름 사용).
  - 도착지는 내 위치에 맞춰 자동 선택: 서울역 반경 80km·서울역이 더 가까우면 **경복궁**, 그 외에는 **운정중앙역**.
  - 권한 거부·시간 초과·미지원 시 저장된 `다율동 우리 집 → 운정중앙역` 경로(60점·4,227.85m)로 폴백하고, 카드의 **`내 위치로 출발하기`** 칩으로 다시 요청할 수 있습니다. 편지 쓰기 시트의 `내 위치` 버튼도 같은 경로를 씁니다.
  - 장거리(예: 제주 → 운정중앙역 550km)는 카메라를 넓게(zoom 9.4) 보고 전령을 줌에 맞춰 키워 화면에서 보이게 합니다.
- **실제 경로**: 출발지↔도착지 사이 OSRM 실제 도로 경로를 3D 전령이 달립니다(실패 시 곡선 폴백 + `대체 경로` 배지).
- **장소 검색(Nominatim 한국어) · 지도에서 직접 찍기 · 프리셋 2종**(다율동 우리 집→운정중앙역, 서울역→경복궁).
- **이동 모드**: 미리보기 45초 / 실시간 5·15·30분 / 실제 달리기 8km/h. 실시간은 `sentAt` 기준으로 계산되어 링크를 늦게 열어도 그만큼 달려 있거나 도착해 있습니다.

### ③ 편지 · 공유 · 우편함
- 편지 쓰기 → 제목·본문(300자) → 전령 캐릭터(3D 미리보기) → 이동 속도 → **공유 링크 생성**(웹 `#m=...`, 앱인토스 `intoss://running-messenger?m=...` 딥링크).
- 받는 사람 화면: 실시간 배달·`지금 도착 보기` → 도착 편지 카드(봉인 열림 애니메이션, 보낸 사람·경로·거리·시간) → **`나도 답장 보내기`**(보낸이↔받는이·출발지↔도착지 반전, 제목 `Re:`) → **다시 보기**.
- **우편함**: 최근 10통 `localStorage`, 다시 열기.
- 앱인토스: `Share.createLink`(실패 시 웹 링크 폴백) · `Share.sendMessage` · `graniteEvent` `backEvent`(시트 닫기 → 없으면 `Screen.close`). `Environment.initialURL`(`schemeUri`)의 `m` 파라미터로 딥링크 진입을 읽습니다.

### ④ 앱인토스 빌드
- 설정: `apps-in-toss.config.ts` (SDK 3.x — `appName: "running-messenger"`, 권한 `geolocation`, `clipboard write`, 라이트 내비게이션 바(뒤로가기·제목), `webBundleDir: "dist"`).
- `npm run build` = `vite build && ait build` → 루트에 `running-messenger.ait` 생성. 웹만 빌드하려면 `npm run build:web`.
- 콘솔 제출 자료(로고 600×600·스크린샷 636×1048·앱 정보 초안)는 `store/` 폴더에 있습니다 → `store/apps-in-toss-submission.md`.

## 실행

```sh
export PATH="$HOME/.nvm/versions/node/v20.20.1/bin:$PATH"   # Node 20
npm install
npm run dev        # http://127.0.0.1:5173/
npm run build      # dist/ + running-messenger.ait
npm test           # node --test 단위 테스트 (27개)
npm run test:e2e   # Playwright (모바일 390×844 중심)
```

> 이 맥(원희 님 맥북)의 기본 Homebrew Node 대신 지정된 nvm Node를 씁니다. 최신 Node 26에서는 `vite build`가 힙 한도로 실패하므로 Node 20을 쓰세요.

CI/샌드박스에서 시스템 Chrome이 없으면 `PW_CHROME_PATH=<Chromium 실행 파일>`로 실행 파일을 지정할 수 있습니다.

## 라이브·배포

- **웹 라이브(공개) = v3 (`main`)** https://chatting-6339f.web.app — Firebase Hosting 사이트 `chatting-6339f`(프로젝트 `chatting-6339f`의 사이트 중 하나. `new-sillok` 사이트는 다른 앱이므로 건드리지 않는다).
- **v4(TDS) 배포는 `.ait`(앱인토스) 전용**: `@toss/tds-mobile`은 토스 앱 WebView·localhost 밖의 도메인에서 실행하면 런타임 가드로
  `@toss/tds-mobile은 앱인토스 개발에만 사용할 수 있어요.` 오류를 내고 멈춘다(2026-12-25 Firebase에 v4를 올렸다가 확인 후 v3로 롤백).
  일반 브라우저에서 v4를 보려면 `npm run dev`(127.0.0.1:5173)·`npm run preview`(127.0.0.1:4173) 로컬에서만.
- 편지 링크(`#m=…`)는 v3·v4 페이로드 형식이 같아 v4에서 만든 링크도 v3 웹에서 그대로 열린다 → 앱인토스 공유 실패 시 웹 폴백 링크로 사용.
- GitHub Pages: https://wonheejang.github.io/running-messenger/ (`main` push 시 `.github/workflows/deploy.yml` 배포, v3)

## 구조

```text
index.html                       #root + 메타/OG + Pretendard
apps-in-toss.config.ts           앱인토스 3.x 설정 (appName·권한·webBundleDir)
src/main.jsx                     React 진입 · TDS Provider(토스 앱/일반 웹 분기)
src/App.jsx                      지도·주행 루프·컨트롤·상태 카드·하단 바
src/ComposeSheet.jsx             TDS BottomSheet 편지 쓰기·장소 검색·공유 링크
src/LetterSheet.jsx              도착 편지 시트(봉인 애니메이션·답장·다시 보기)
src/MailboxSheet.jsx             우편함 시트
src/navigation-map.js            MapLibre 지도(라이트/다크 테마·경로·마커·카메라)
src/messenger.js                 전령 Three.js 커스텀 레이어
src/characters.js                전령 3종 모델 + 3D 미리보기
src/journey.js                   경로 투영·표본·방향 안내·Journey 상태
src/payload.js                   #m= 페이로드 인코딩/검증/답장 반전/실시간 진행률
src/geo.js                       Nominatim 검색·역지오코딩, OSRM 경로
src/location.js                  실제 위치 (앱인토스 Device.getLocation → 웹 geolocation)
src/toss.js                      앱인토스 SDK 헬퍼(딥링크·공유·뒤로가기)
src/places.js                    프리셋 2종·내 위치 기본 도착지 규칙
src/mailbox.js                   우편함 localStorage
src/icons.jsx · src/style.css    TDS 토큰 기반 스타일
public/data/osrm-response.json   v1 OSRM 응답(폴백 경로, 변경 없음)
store/                           앱인토스 제출 자료(로고·스크린샷·메타데이터)
tests/                           단위 테스트 + tests/browser/journey.spec.js
```

## 조작
- 하단 파란 재생 버튼: 출발/일시정지, 도착 후엔 편지 열기. 슬라이더: 드래그·방향키·Home·End로 이동.
- 지도를 드래그·회전·줌하면 자동 추적이 풀리고 `내 위치로`로 전령 추격 시점으로 돌아옵니다.
- 우측: 나침반(북쪽 정렬) · 전체 경로 보기/추적 복귀 · 지도 테마(라이트/다크).
- `편지 쓰기`: 출발지·도착지(검색·내 위치·지도에서 찍기·프리셋), 캐릭터, 속도, 공유 링크.
- 앱인토스 뒤로가기: 열린 시트를 닫고, 없으면 미니앱을 닫습니다.
