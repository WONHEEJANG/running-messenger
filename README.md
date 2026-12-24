# 뛰는 사신 · Running Messenger

편지 한 통을 품은 작은 전령이 **다율동 우리 집 → 운정중앙역**으로 달리는 Three.js 웹 프로토타입입니다. 절차적으로 만든 초록 마을, 사자 모자 전령, 따뜻한 저녁빛과 종이색 UI를 담았습니다.

## 실행

Node.js 20.19 이상이 필요합니다. 이 맥에서는 기본 Homebrew Node 대신 아래 경로를 먼저 적용합니다.

```sh
export PATH="$HOME/.nvm/versions/node/v20.20.1/bin:$PATH"
cd ~/Projects/running-messenger
npm install
npm run dev
```

[http://localhost:5173](http://localhost:5173)에서 엽니다. 개발 서버는 로컬에서만 접근하며 5173 포트를 고정 사용합니다.

```sh
npm run build     # dist/ 정적 배포 결과물
npm run preview   # 빌드 결과 확인 (기본 4173)
npm test          # 좌표·거리·이동·배달 상태 단위 테스트
npx playwright install chromium  # 브라우저 테스트 최초 1회
npm run test:e2e  # 실제 WebGL 데스크톱/모바일 및 오류 복구 테스트
```

## 체험

- **편지 보내기 · 출발**로 달리기를 시작하고 **잠깐 쉬어가기 / 이어서 달리기**로 제어합니다.
- 기본 시점은 전령을 따라갑니다. 드래그로 회전하고 휠·두 손가락 핀치로 확대합니다. 직접 조작 후 약 2.2초가 지나면 선택한 각도와 배율을 유지하며 다시 따라갑니다.
- **전체 지도** 버튼은 섬 전체를 내려다보는 시점으로 전환합니다. 다시 누르면 추적 시점으로 돌아옵니다.
- 도착하면 전령이 점프하고 봉투를 꺼내 봉인을 연 뒤 편지 카드가 나타납니다.
- Esc·닫기 버튼·카드 바깥 클릭으로 닫고, **도착한 편지 열기**로 다시 읽을 수 있습니다. **한 번 더 마음 보내기 / 처음부터 다시 달리기**는 즉시 새 배달을 시작합니다.
- 모바일은 지도를 위에, 배달 정보를 아래에 배치합니다. `prefers-reduced-motion`에서는 달리기 팔다리·점프·먼지·구름의 장식 모션을 줄입니다.
- 소리는 없습니다. 외부 모델·사진·폰트·음원도 사용하지 않습니다.

## 경로와 시간

- 출발: 다율동 해오름마을 5단지, `(37.7423, 126.7324)`
- 도착: 운정중앙역, `(37.71614, 126.72841)`
- BRIEF의 [OSRM 요청](https://router.project-osrm.org/route/v1/foot/126.7324,37.7423;126.72841,37.71614?overview=full&geometries=geojson) 응답을 한 번 받아 `public/data/osrm-response.json`에 보관했습니다. 앱 실행 시에는 이 로컬 JSON만 읽습니다.
- 받은 도로 폴리라인은 **58개 좌표, OSRM 거리 4,128.6m**입니다. 원래 출발·도착 좌표와 스냅된 도로 좌표 사이에 짧은 연결 구간을 넣고, 위경도를 미터 평면으로 투영해 계산한 앱의 총거리는 **4,227.85m**입니다.
- 요청서의 약 3km / 35초는 예상치입니다. 실제 저장 경로를 유지해 **80m/s에서 약 53초**로 표시합니다. 이 속도는 빠르게 체험하기 위한 연출입니다.
- [OSRM 문서](https://project-osrm.org/docs/v5.24.0/api/#general-options)에 따르면 이동 프로필은 서버 데이터 준비 시 정해집니다. 공개 서버의 `/foot/` 문자열만으로 보행 전용 경로를 보장할 수 없습니다. 실제 보행 안내용이 아닙니다.
- 집·역의 위치는 지정 좌표를 사용하고, 건물·나무·가로등의 배치는 연출입니다. 역 앞 광장과 도로 끝이 연결됩니다.
- JSON을 못 읽거나 좌표가 유효하지 않으면 지정 출발·도착점을 잇는 약 3km 곡선으로 대체하며 화면에 표시합니다.
- 도로 데이터: [OSRM](https://project-osrm.org/) · [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL](https://opendatacommons.org/licenses/odbl/). 저장 JSON은 해당 데이터 출처와 조건을 따릅니다.

## 구조

```text
BRIEF.md                         원래 요구사항
index.html                       한국어 UI·접근성·편지 dialog
src/main.js                      초기화·UI·프레임 루프·오류 처리
src/journey.js                   좌표 투영·경로 표본·배달 상태 (순수 JS)
src/world.js                     지형·건물·전령·카메라·애니메이션
src/style.css                    반응형 화면·종이색 스타일
public/data/osrm-response.json   저장된 원본 OSRM 응답
tests/journey.test.js            거리와 상태 단위 테스트
tests/browser/journey.spec.js    Playwright 실제 사용자 흐름
vite.config.js                   Vite·Three.js 청크 분리
playwright.config.js             브라우저 테스트 설정
HANDOFF.md                      구현 결과·검증·후속 과제
```

정적 마을은 재질별로 지오메트리를 병합하고, 나무·전령은 저폴리곤 기본 도형을 사용합니다. DPR 1.7, 그림자 맵 1024px, 28개 재사용 파티클로 렌더링 비용을 제한합니다. 경로는 구간 길이의 누적값으로 표본을 추출하므로 프레임 수나 폴리라인 좌표 밀도에 따라 속도가 바뀌지 않습니다.

탭이 숨겨지면 배달을 멈추며, 돌아오면 같은 지점에서 이어갑니다. 화면에는 마지막 수신자에게 보여줄 기본 편지만 있고, 로그인·실제 메시지 송수신·서버 저장은 구현 범위에 포함되지 않습니다.
