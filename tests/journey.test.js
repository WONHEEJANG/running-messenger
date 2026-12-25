import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  makeRoute,
  Journey,
  HOME,
  STATION,
  SPEED,
  angleDifference,
} from "../src/journey.js";
const response = JSON.parse(
  readFileSync(new URL("../public/data/osrm-response.json", import.meta.url)),
);
const route = makeRoute(response);
test("unaltered OSRM polyline connects exact endpoints and measures 4227.85 meters", () => {
  assert.equal(response.routes[0].geometry.coordinates.length, 58);
  assert.equal(route.coordinates.length, 60);
  assert.ok(Math.abs(route.distance - 4227.852508) < 0.001);
  assert.deepEqual(route.sample(0).coordinate, HOME);
  assert.deepEqual(route.sample(route.distance).coordinate, STATION);
  assert.deepEqual(route.sample(-100), route.sample(0));
  assert.deepEqual(route.sample(Infinity), route.sample(route.distance));
});
test("pause, resume and 80m/s movement remain independent of frame subdivision", () => {
  const a = new Journey(route.distance),
    b = new Journey(route.distance);
  a.update(2);
  assert.equal(a.traveled, 0);
  a.toggle();
  b.toggle();
  a.update(10);
  for (let i = 0; i < 600; i++) b.update(1 / 60);
  assert.ok(Math.abs(a.traveled - b.traveled) < 1e-8);
  assert.equal(a.traveled, SPEED * 10);
  a.toggle();
  a.update(10);
  assert.equal(a.traveled, 800);
  a.toggle();
  a.update(100);
  assert.equal(a.state, "arrived");
  assert.equal(a.remaining, 0);
});
test("scrubbing clamps progress, preserves playback, leaves arrival, and resets cleanly", () => {
  const j = new Journey(route.distance);
  j.toggle();
  j.seek(0.5);
  assert.equal(j.state, "running");
  assert.equal(j.remaining, route.distance / 2);
  j.seek(2);
  assert.equal(j.state, "arrived");
  assert.equal(j.progress, 1);
  j.seek(0.2);
  assert.equal(j.state, "paused");
  j.seek(-1);
  assert.equal(j.progress, 0);
  assert.equal(j.state, "ready");
  j.seek(NaN);
  assert.equal(j.progress, 0);
  j.reset();
  assert.equal(j.remaining, route.distance);
});
test("passed and remaining lines share the interpolated position without losing endpoints", () => {
  for (const progress of [0, 0.123, 0.5, 0.99, 1]) {
    const split = route.split(route.distance * progress);
    assert.deepEqual(split.passed.geometry.coordinates[0], HOME);
    assert.deepEqual(split.remaining.geometry.coordinates.at(-1), STATION);
    assert.deepEqual(
      split.passed.geometry.coordinates.at(-1),
      split.remaining.geometry.coordinates[0],
    );
    assert.ok(
      split.passed.geometry.coordinates.length >= 2 &&
        split.remaining.geometry.coordinates.length >= 2,
    );
  }
});
test("direction instructions detect real turns and use shortest bearing rotation", () => {
  assert.equal(angleDifference(350, 10), 20);
  assert.equal(angleDifference(10, 350), -20);
  assert.equal(route.guidance(route.distance).type, "arrived");
  assert.ok(
    Array.from(
      { length: 100 },
      (_, i) => route.guidance((route.distance * i) / 100).type,
    ).includes("left"),
  );
});

test("straight guidance measures distance to the next turn, not the destination", () => {
  // 저장 경로: 96m(좌회전), 334m(좌회전), 704m(우회전)…
  const straight = route.guidance(100);
  assert.equal(straight.type, "straight");
  assert.equal(straight.label, "직진");
  // 직진 거리는 다음 회전(334m)까지 234m — 도착지까지 남은 4128m가 아니다.
  assert.ok(Math.abs(straight.distance - 234.36) < 0.5);
  assert.ok(straight.distance < route.distance - 100 - 3000);
  // 다음 회전 180m 안쪽에 들어오면 회전 안내로 바뀐다.
  const turn = route.guidance(300);
  assert.equal(turn.type, "left");
  assert.ok(Math.abs(turn.distance - 34.36) < 0.5);
});
test("malformed route data fails clearly instead of fabricating a real route", () => {
  for (const data of [
    undefined,
    {},
    { code: "NoRoute" },
    {
      code: "Ok",
      routes: [
        {
          geometry: {
            coordinates: [
              [0, 0],
              [1, 1],
            ],
          },
        },
      ],
    },
  ]) {
    assert.throws(() => makeRoute(data), /경로/);
  }
});

import {
  buildRoute,
  makeCurvedRoute,
  routeFromOsrm,
  haversineMeters,
  isValidCoordinate,
  Journey as JourneyV3,
} from "../src/journey.js";

test("v3: custom OSRM routes and curved fallback routes connect the chosen endpoints", () => {
  const origin = [126.9707, 37.5547];
  const destination = [126.977, 37.5796];
  const curved = makeCurvedRoute(origin, destination, 20);
  assert.equal(curved.coordinates.length, 21);
  assert.deepEqual(curved.coordinates[0], origin);
  assert.deepEqual(curved.coordinates.at(-1), destination);
  assert.ok(curved.distance > haversineMeters(origin, destination));
  assert.equal(curved.guidance(curved.distance).type, "arrived");
  const osrm = routeFromOsrm(
    {
      code: "Ok",
      routes: [
        {
          geometry: {
            coordinates: [
              [126.9707, 37.5547],
              [126.974, 37.566],
              [126.977, 37.5796],
            ],
          },
        },
      ],
    },
    origin,
    destination,
  );
  assert.equal(osrm.coordinates[0][0], origin[0]);
  assert.equal(osrm.coordinates.at(-1)[1], destination[1]);
  assert.ok(osrm.distance > 2000);
  assert.throws(() => routeFromOsrm({ code: "NoRoute" }, origin, destination), /경로/);
  assert.throws(() => buildRoute([[0, 0]]), /경로/);
  assert.equal(isValidCoordinate([200, 10]), false);
});

test("v5: OSRM 자동차 예상 시간(초)을 경로에 붙이고, 없으면 붙이지 않는다", () => {
  const origin = [126.9707, 37.5547];
  const destination = [126.977, 37.5796];
  const geometry = {
    coordinates: [
      [126.9707, 37.5547],
      [126.974, 37.566],
      [126.977, 37.5796],
    ],
  };
  const withDuration = routeFromOsrm(
    { code: "Ok", routes: [{ geometry, duration: 742.6, distance: 4202 }] },
    origin,
    destination,
  );
  assert.equal(withDuration.osrmDuration, 742.6);
  const withoutDuration = routeFromOsrm(
    { code: "Ok", routes: [{ geometry }] },
    origin,
    destination,
  );
  assert.equal(withoutDuration.osrmDuration, undefined);
  const curved = makeCurvedRoute(origin, destination);
  assert.equal(curved.osrmDuration, undefined);
});

test("v3: Journey custom speed and realtime elapsed sync", () => {
  const j = new JourneyV3(4000, 200);
  j.toggle();
  j.update(5);
  assert.equal(j.traveled, 1000);
  const live = new JourneyV3(4000, 4000 / 600);
  live.syncElapsed(0, 600);
  assert.equal(live.state, "ready");
  live.syncElapsed(300, 600);
  assert.equal(live.state, "running");
  assert.equal(live.traveled, 2000);
  live.syncElapsed(600, 600);
  assert.equal(live.state, "arrived");
  assert.equal(live.remaining, 0);
  live.syncElapsed(1200, 600);
  assert.equal(live.progress, 1);
  live.syncElapsed(-5, 600);
  assert.equal(live.progress, 0);
  j.seek(0.25);
  assert.equal(j.state, "running");
  assert.equal(j.remaining, 3000);
});
