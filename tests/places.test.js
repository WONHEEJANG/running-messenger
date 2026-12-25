import test from "node:test";
import assert from "node:assert/strict";
import {
  PLACES,
  PRESETS,
  PRESET_LIST,
  clonePlace,
  demoDestinationFor,
} from "../src/places.js";
import { HOME, STATION } from "../src/journey.js";

test("fast presets keep home→station and seoul station→palace", () => {
  assert.equal(PRESETS["home-station"].origin.n, "다율동 우리 집");
  assert.equal(PRESETS["home-station"].dest.n, "운정중앙역");
  assert.equal(PRESETS["seoul-palace"].origin.n, "서울역");
  assert.equal(PRESETS["seoul-palace"].dest.n, "경복궁");
  assert.equal(PRESET_LIST.length, 2);
  assert.deepEqual(PRESETS["home-station"].origin.c, HOME);
  assert.deepEqual(PRESETS["home-station"].dest.c, STATION);
});

test("clonePlace copies the coordinate array", () => {
  const copy = clonePlace(PLACES.station);
  copy.c[0] = 0;
  assert.notEqual(PLACES.station.c[0], 0);
  assert.equal(copy.n, "운정중앙역");
});

test("demo destination: home area goes to station, Seoul goes to palace, Jeju goes home", () => {
  assert.equal(demoDestinationFor(HOME).n, "운정중앙역");
  assert.equal(
    demoDestinationFor(PLACES.seoulStation.c).n,
    "경복궁",
  );
  // 제주 용담동 — 서울역에서 80km 넘게 떨어져 있으므로 운정중앙역(집) 방향
  assert.equal(demoDestinationFor([126.5031, 33.5178]).n, "운정중앙역");
});
