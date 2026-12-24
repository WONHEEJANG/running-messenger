import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  makeRoute,
  project,
  HOME,
  STATION,
  Journey,
  SPEED,
  WORLD_SCALE,
} from "../src/journey.js";
const response = JSON.parse(
  readFileSync(new URL("../public/data/osrm-response.json", import.meta.url)),
);
test("saved route connects the exact requested endpoints with physical length", () => {
  const route = makeRoute(response);
  assert.equal(route.source, "osrm");
  assert.ok(route.distance > 4000 && route.distance < 4500);
  assert.deepEqual(route.points[0], project(HOME));
  assert.deepEqual(route.points.at(-1), project(STATION));
  assert.deepEqual(route.sample(-100), route.sample(0));
  assert.deepEqual(route.sample(Infinity), route.sample(route.distance));
  const final = route.sample(route.distance);
  assert.ok(Math.abs(final.x - project(STATION)[0] * WORLD_SCALE) < 1e-8);
  assert.ok(Math.abs(final.z - project(STATION)[1] * WORLD_SCALE) < 1e-8);
});
test("movement traverses segments at constant distance, independent of frame subdivision", () => {
  const a = new Journey(4000),
    b = new Journey(4000);
  a.toggle();
  b.toggle();
  a.update(10);
  for (let i = 0; i < 600; i++) b.update(1 / 60);
  assert.ok(Math.abs(a.traveled - b.traveled) < 1e-8);
  assert.equal(a.traveled, SPEED * 10);
});
test("ready, pause, resume, arrival and reset cannot leak progress", () => {
  const j = new Journey(3000);
  j.update(1);
  assert.equal(j.traveled, 0);
  j.toggle();
  j.update(2);
  assert.equal(j.traveled, 160);
  j.toggle();
  j.update(20);
  assert.equal(j.traveled, 160);
  j.toggle();
  j.update(-10);
  j.update(NaN);
  assert.equal(j.traveled, 160);
  j.update(100);
  assert.equal(j.state, "arrived");
  assert.equal(j.remaining, 0);
  assert.equal(j.progress, 1);
  j.toggle();
  assert.equal(j.state, "arrived");
  j.reset();
  assert.equal(j.state, "ready");
  assert.equal(j.traveled, 0);
});
test("missing or invalid route provides finite, exact-ended fallback", () => {
  for (const invalid of [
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
    const route = makeRoute(invalid);
    assert.equal(route.source, "fallback");
    assert.ok(route.distance > 2900 && route.distance < 3400);
    assert.ok(Number.isFinite(route.sample(1500).x));
    assert.ok(Math.abs(route.points.at(-1)[0] - project(STATION)[0]) < 1e-8);
  }
});
