# 뛰는 사신 v2 · Running Messenger

실제 파주 다크 지도 위를 작은 산타 전령이 달려 편지를 전합니다. **MapLibre GL + Carto Dark Matter + Three.js 커스텀 레이어**로 v1의 디오라마를 전면 교체했습니다. API 키 없이 동작하며 소리는 없습니다.

## 실행

이 맥의 기본 Homebrew Node 대신 지정된 nvm Node를 사용합니다.

```sh
export PATH="$HOME/.nvm/versions/node/v20.20.1/bin:$PATH"
cd ~/Projects/running-messenger
npm install
npm run dev
```

개발 주소: [http://localhost:5173/running-messenger/](http://localhost:5173/running-messenger/)

```sh
npm run build     # dist/ 생성
npm run preview   # http://localhost:4173/running-messenger/
npm test          # 경로·상태·스크러빙 단위 테스트
npm run test:e2e  # 설치된 Google Chrome으로 데스크톱·모바일 검증
```

지도 타일·스타일·지명 글리프를 받으려면 인터넷 연결이 필요합니다. 캐릭터 모델과 UI 아이콘은 외부 파일을 사용하지 않습니다.

## 조작

- 하단 파란 재생 버튼 또는 우측 재생 버튼으로 출발합니다. 다시 누르면 일시정지·재개합니다.
- 진행률 슬라이더를 드래그하거나 방향키·Home·End로 이동하면 전령과 지나온/남은 경로가 즉시 바뀝니다. 재생 중 드래그할 때는 이동을 잠깐 멈추고 놓은 위치에서 이어 달립니다. 일시정지 상태는 유지합니다.
- 지도를 드래그·회전·핀치 줌하면 자동 추적이 해제됩니다. **내 위치로**를 누르면 전령 뒤의 추격 시점으로 복귀합니다. 실제 기기의 GPS를 요청하지 않습니다.
- 우측 지도 아이콘 또는 상단 뒤로 아이콘은 전체 경로 보기입니다. 지도 아이콘을 다시 누르면 추격 시점으로 돌아갑니다.
- 나침반은 현재 지도 방위를 표시합니다. 누르면 북쪽으로 정렬하고 자유 탐색 상태가 됩니다.
- 우측 다시 뛰기와 편지의 **다시 달리기**는 0%에서 새 배달을 시작합니다.
- 도착하면 봉인이 열리는 편지 카드가 나타납니다. Esc·닫기·바깥 클릭으로 닫고 재생 버튼으로 다시 열 수 있습니다. 슬라이더를 뒤로 이동하면 이전 구간부터 다시 달릴 수도 있습니다.

## 경로·캐릭터·지도

- 출발: 다율동 해오름마을 5단지 `(37.7423, 126.7324)`.
- 도착: 운정중앙역 `(37.71614, 126.72841)`.
- `public/data/osrm-response.json`은 v1 파일을 **수정 없이** 보존합니다. OSRM 응답 58점에 원래 양끝점을 더한 60점, 로컬 미터 평면 투영 총거리 **4,227.85m**입니다. 속도 **80m/s**, 완주 약 **53초**입니다. 체험을 위한 속도이며 실제 보행 안내가 아닙니다.
- 산타 모자·코트·장갑·부츠·초록 편지 보따리를 Three.js 기본 도형으로 만듭니다. MapLibre의 MercatorCoordinate·커스텀 레이어 행렬로 지면에 붙이고 지도와 WebGL 컨텍스트를 공유합니다. 바닥 그림자는 캔버스 그라데이션 디스크입니다.
- 기본 시점: zoom 17.8 / pitch 58°, 진행 방향을 부드럽게 따라가는 bearing. 지면상의 전령 위치는 화면 세로 약 63.5%, 캐릭터 높이는 기본 시점에서 약 90px입니다.
- 남은 경로는 파랑, 지나온 경로는 회색입니다. 생성한 흰 셰브론을 경로 위에 일정 간격으로 배치하고 앞으로 흐르게 합니다. 경로/화살표 데이터 갱신은 약 10~14Hz, 지도와 캐릭터는 프레임에 맞춰 렌더링합니다.
- 원본 Carto 스타일 URL·벡터 소스·도로와 지명 배치를 사용하며, 내비게이션 가독성을 위해 배경·건물·도로·문자의 색 대비와 한국어 이름 우선순위를 조정합니다. 초기 스타일 연결 실패 시 OpenFreeMap Dark를 사용합니다.
- DPR은 최대 2, 저폴리 캐릭터·가짜 그림자를 사용합니다. `prefers-reduced-motion`에서는 팔다리·바운스·셰브론 흐름·편지 장식 모션을 줄입니다. 숨겨진 탭에서는 배달 진행을 멈춥니다.

## 구조

```text
index.html                       전체 화면 HUD·슬라이더·편지 dialog
src/main.js                      UI·배달 루프·스크러빙·오류 처리
src/journey.js                   경로 투영·표본·분할·방향 안내·상태
src/navigation-map.js            벡터 지도·경로/셰브론·추격/전체 보기
src/messenger.js                 산타 전령 Three.js 커스텀 레이어
src/icons.js                     인라인 SVG 아이콘
src/style.css                    다크 내비게이션·반응형 HUD
public/data/osrm-response.json   변경하지 않은 v1 OSRM 응답
vite.config.js                   루트(base "/")·VITE_BASE 환경변수·5173 포트
playwright.config.js             Google Chrome 테스트 설정
tests/                          단위·브라우저 테스트
HANDOFF.md                      구현·검증·후속 과제
```

## GitHub Pages

배포 URL: [https://wonheejang.github.io/running-messenger/](https://wonheejang.github.io/running-messenger/)

`main` 브랜치에 push하면 `.github/workflows/deploy.yml`(GitHub Actions)이 `npm ci` → `npm run build` → `actions/deploy-pages`로 `dist/`를 GitHub Pages에 배포합니다. 기본 빌드는 `base: "/"`이고, GitHub Actions 빌드(`GITHUB_ACTIONS=true`)에서만 `/running-messenger/`로 자동 전환합니다(`VITE_BASE` 환경변수로 직접 지정 가능). 경로 JSON은 `import.meta.env.BASE_URL`로 읽고, 진입 스크립트는 상대 경로, 지도 worker는 Vite의 `?url` 자산 처리를 사용해 같은 서브패스에서 로드합니다. SPA의 별도 하위 라우트는 없습니다.

지도 라이브러리는 MapLibre GL JS 6.23.1입니다. Node 20 호환을 위해 전이 의존성 `@mapbox/jsonlint-lines-primitives`를 2.0.2로 고정했습니다(2.0.3은 Node 22 이상을 요구). 지도 런타임 API는 변경하지 않습니다.

## Firebase Hosting

배포 URL: [https://chatting-6339f.web.app](https://chatting-6339f.web.app)

2026-12-25에 오랫동안 쓰지 않던 기존 Firebase 프로젝트 `chatting-6339f`(2019년 생성, 기본 사이트가 Firebase 기본 환영 페이지였음)를 재활용해 Hosting을 추가했습니다. 같은 프로젝트의 다른 사이트 `new-sillok.web.app`은 건드리지 않습니다(`firebase.json`의 `hosting.site`를 `chatting-6339f`로 고정).

```sh
npm run build
firebase deploy --only hosting --project chatting-6339f
```

루트(`/`)에서 서비스되므로 기본 `base`(`"/"`)로 빌드해 배포합니다. `firebase.json`은 `public: "dist"`, SPA rewrite, 정적 자산 1시간 캐시입니다.

## 출처

- 지도: [Carto Dark Matter](https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json), **© OpenStreetMap contributors © CARTO**. [OpenStreetMap 저작권](https://www.openstreetmap.org/copyright) · [CARTO 표시 조건](https://carto.com/attributions).
- 대체 스타일: [OpenFreeMap Dark](https://tiles.openfreemap.org/styles/dark), © OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors.
- 저장 경로: [OSRM](https://project-osrm.org/), 원본 지도 데이터는 [ODbL](https://opendatacommons.org/licenses/odbl/) 조건을 따릅니다. 공개 라우터의 실제 보행 프로필 여부는 미확인입니다.
- [MapLibre 커스텀 레이어 문서](https://maplibre.org/maplibre-gl-js/docs/API/interfaces/CustomLayerInterface/).
