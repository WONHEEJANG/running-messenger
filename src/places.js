import { HOME, STATION, haversineMeters } from "./journey.js";

// 프리셋 2종 — 다율동 우리 집 → 운정중앙역, 서울역 → 경복궁
export const PLACES = {
  home: { n: "다율동 우리 집", c: [...HOME] },
  station: { n: "운정중앙역", c: [...STATION] },
  seoulStation: { n: "서울역", c: [126.9707, 37.5547] },
  gyeongbokgung: { n: "경복궁", c: [126.977, 37.5796] },
};

export const PRESETS = {
  "home-station": {
    label: "다율동 우리 집 → 운정중앙역",
    origin: PLACES.home,
    dest: PLACES.station,
  },
  "seoul-palace": {
    label: "서울역 → 경복궁",
    origin: PLACES.seoulStation,
    dest: PLACES.gyeongbokgung,
  },
};

export const PRESET_LIST = Object.entries(PRESETS).map(([id, preset]) => ({
  id,
  ...preset,
}));

export const clonePlace = (place) => ({
  n: place.n,
  c: [place.c[0], place.c[1]],
});

/**
 * 내 위치를 출발지로 삼을 때 기본 도착지.
 * 서울권(서울역 80km 이내)이고 서울역이 집보다 가까우면 경복궁, 그 밖에는 운정중앙역.
 */
export function demoDestinationFor(coord) {
  const homeDistance = haversineMeters(coord, HOME);
  const seoulDistance = haversineMeters(coord, PLACES.seoulStation.c);
  if (seoulDistance <= homeDistance && seoulDistance <= 80000) {
    return clonePlace(PLACES.gyeongbokgung);
  }
  return clonePlace(PLACES.station);
}
