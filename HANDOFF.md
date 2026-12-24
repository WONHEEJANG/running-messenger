# 인수인계 · 뛰는 사신 v2

## 이번 변경

BRIEF_V2.md를 기준으로 v1의 파스텔 종이 UI와 절차적 마을·OrbitControls·world.js를 제거했다. API 키 없는 MapLibre 실지도 위에 Three.js 산타 전령을 놓고 전체 화면 다크 내비게이션으로 교체했다.

- Carto Dark Matter 스타일 URL `curl -sI` HTTP 200 확인. 공급자 소스·도로·지명 레이아웃을 유지하고 다크 차콜 대비와 현지 이름 우선순위를 조정.
- Three.js 커스텀 레이어: 같은 WebGL 컨텍스트, MercatorCoordinate 지면 위치, 카메라 행렬 결합. 큰 얼굴·산타 모자·빨간 코트·흰 장갑·부츠·초록 자루·편지·팔다리 스윙·바운스·가짜 원 그림자. 외부 모델·이미지·소리 없음.
- 기본 zoom 17.8, pitch 58°, 전령 지면 위치 y≈63.5%. 기본 시점에서 전령 높이 약 90px. 지도 bearing과 몸 방향을 부드럽게 회전.
- 원본 경로 JSON은 그대로 유지. 원래 양끝점 포함 60점 / 4,227.8525m / 80m/s / 약 53초.
- 파란 남은 경로·회색 지나온 경로, 생성한 흰 셰브론의 전방 흐름. 약 10~14Hz GeoJSON 갱신.
- 상단 파란 방향 안내, 우측 나침반·전체 경로·재생·재시작, 내 위치로 버튼, 하단 시간/거리/도착 시각·네이티브 range 슬라이더.
- 지도 직접 조작 시 추적 해제. 내 위치로·전체 경로 토글로 명시적으로 복귀. GPS 권한 요청 없음.
- 스크러빙 즉시 반영, 재생 여부 유지, 100% 도착 편지·재열기·뒤로 스크럽·재출발. 키보드 Home·End·방향키 지원.
- 키 없는 벡터 지도, 스타일 연결 실패 시 OpenFreeMap 대체, 경로 읽기 실패 안내, 숨겨진 탭 정지, DPR≤2, 모션 감소 설정.
- `/running-messenger/` base 설정. 모든 경로 JSON·worker·JS/CSS 자산을 서브패스로 처리. MapLibre 6의 별도 ESM worker를 `?url`로 번들링.
- MapLibre 6의 기본 내보내기 변경에 맞춰 ESM namespace import 사용. Node 22를 요구하는 전이 jsonlint 2.0.3은 Node 20 호환 2.0.2로 override.

## 검증

- `npm test`: 6개 통과. 원본 58점→60점·거리·양끝점, 등속/정지/재개, 스크러빙 범위/도착 탈출, 경로 분할 연결성, 좌우 안내·방위각 최단 회전, 잘못된 JSON 거부.
- `npm run build`: 성공. MapLibre·Three.js·지도 worker를 분리해 dist 생성. MapLibre 청크가 Vite 기본 500kB를 넘는 비차단 경고는 남는다.
- `npm run test:e2e`: 5개 통과. 설치된 Google Chrome에서 실제 타일과 3D 전령을 렌더링하며 데스크톱 1280×720 / 모바일 390×844, 시작·정지·재개·스크러빙·도착·편지·재시작·지도 탐색/복귀·전체 경로·키보드·모션 감소·경로 실패 검증.
- 화면 캡처: `test-results/v2-desktop.png`, `v2-mobile.png`, `v2-overview.png`, `v2-mobile-overview.png`, `v2-letter.png`. 테스트 산출물이므로 git에서 제외.
- 초기 렌더링 표본: 캐릭터 약 90px, y≈63.5%, 약 57 draw calls(캐릭터 레이어만). 장면·기기·시점에 따라 달라짐.
- dev `http://localhost:5173/running-messenger/`: HTTP 200.
- production preview 서브패스도 Chrome에서 확인. HTML·JS·CSS·경로 JSON·지도 worker 모두 HTTP 200, 페이지 오류·로컬 404 없음. test-results/v2-production-mobile.png에 캡처.
- Carto 스타일 요청을 강제로 실패시킨 테스트에서 OpenFreeMap 지도·3D 레이어·출처 표시 확인.
- 원본 `public/data/osrm-response.json`에 git diff 없음.

## 검토 중 수정한 문제

- MapLibre 6 ESM worker 기본 상대 URL이 Vite 의존성 사전 번들 경로에서 404가 되어 명시적 `?url` 자산으로 교체.
- 전체 경로 보기에서 기존 추적 padding이 누적되지 않도록 `absolutePadding` 적용.
- 카메라 easeTo 직후 오래된 moveend 이벤트가 추적을 조기에 재개하는 상황을 피하도록 복귀 구간을 시간으로 관리. 재시작 후 전령이 화면 안에 돌아오는 검증 추가.
- 출발/도착 지점 라벨이 전령을 가리지 않도록 가까운 지점 마커를 숨김.

## 후속 과제·제한

1. 실제 iPhone Safari/Android에서 멀티터치·장시간 실행·메모리·저사양 성능 확인. 현재 모바일 검증은 Chrome 터치 에뮬레이션이다.
2. 지도 타일·스타일·글리프는 네트워크와 공급자 가용성에 의존한다. 오프라인 타일 저장은 구현하지 않았다. 일부 타일 실패는 알림으로 안내한다.
3. 공개 OSRM 프로필은 실제 보행 경로임을 보장하지 않는다. 실제 보행 안내가 필요하면 전용 프로필/경로 검수가 먼저다.
4. 수신자·편지 편집·서버 전달·공유·저장은 이번 범위 밖이다. 현재는 기본 편지 한 통이다.
5. 배포됨: `https://wonheejang.github.io/running-messenger/` — `main` push 시 GitHub Actions(`.github/workflows/deploy.yml`)가 자동 배포. 2026-12-25 실사이트 검증: HTTP 200, 콘솔 에러 0, 실패 요청 0.

## 배포 후 보정 (2026-12-25)

- `public/favicon.svg` 추가 + `index.html`에 `<link rel="icon">` — 브라우저가 `/favicon.ico`를 요청해 콘솔에 404가 하나 남던 것을 제거.
- 도로명·건물번호·지명(`roadname*`·`housenumber`·`place_*`·`poi_*`) 라벨 글자 크기를 1.3배(최대 16px)로 올리고 색을 `#cfd9e6`·halo `#1b2028`로 조정 — 내비 가독성.

## Firebase Hosting 이전 (2026-12-25)

- 재활용 프로젝트: `chatting-6339f` (2019-06-04 생성). 기본 사이트 `https://chatting-6339f.web.app`는 2019-07-04 Firebase 기본 환영 페이지(3파일)뿐이던 곳. 프로젝트 안의 별도 사이트 `new-sillok.web.app`(2026-07-16 배포)은 그대로 유지.
- `firebase.json`: `hosting.site: "chatting-6339f"`, `public: "dist"`, SPA rewrite, 정적 자산 `Cache-Control: public, max-age=3600`. `.firebaserc` default `chatting-6339f`.
- `vite.config.js`: `base`는 기본 `"/"`, `GITHUB_ACTIONS`일 때만 `"/running-messenger/"`(또는 `VITE_BASE` 지정). 워크플로우 파일은 그대로 두고 기존 GitHub Pages URL을 유지.
- 배포: `npm run build && firebase deploy --only hosting --project chatting-6339f` → 2026-12-25 실사이트 검증: HTTP 200, 콘솔 에러 0, 404·실패 요청 0, 지도 타일 196개·3D 전령·HUD 정상. 모바일 390×844 캡처 `downloads/rm_firebase_mobile_run.png`.

## 환경

`export PATH="$HOME/.nvm/versions/node/v20.20.1/bin:$PATH"` 적용 필수. Node v20.20.1 / npm 10.8.2. dev 포트 5173 고정. 테스트는 시스템 Google Chrome 설치가 필요하다.
