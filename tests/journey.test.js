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
