export const HOME = [126.7324, 37.7423];
export const STATION = [126.72841, 37.71614];
export const SPEED = 80;
const radians = Math.PI / 180;
export function project([longitude, latitude]) {
  return [
    (longitude - HOME[0]) * radians * 6371000 * Math.cos(HOME[1] * radians),
    -(latitude - HOME[1]) * radians * 6371000,
  ];
}
export function angleDifference(from, to) {
  return ((to - from + 540) % 360) - 180;
}
export function makeRoute(response) {
  const raw =
    response?.code === "Ok" && response.routes?.[0]?.geometry?.coordinates;
  if (
    !Array.isArray(raw) ||
    raw.length < 2 ||
    raw.some(
      (p) =>
        !Array.isArray(p) ||
        p.length < 2 ||
        !p.every(Number.isFinite) ||
        Math.abs(p[0] - HOME[0]) > 0.1 ||
        Math.abs(p[1] - HOME[1]) > 0.1,
    )
  ) {
    throw new Error("저장한 배달 경로를 읽을 수 없습니다.");
  }
  const coordinates = [HOME, ...raw, STATION].filter(
    (p, i, all) => i === 0 || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1],
  );
  const points = coordinates.map(project);
  const cumulative = [0];
  const bearings = [];
  for (let i = 1; i < points.length; i++) {
    const dx = points[i][0] - points[i - 1][0],
      dz = points[i][1] - points[i - 1][1];
    cumulative.push(cumulative[i - 1] + Math.hypot(dx, dz));
    bearings.push((Math.atan2(dx, -dz) / radians + 360) % 360);
  }
  const distance = cumulative.at(-1);
  const turns = [];
  for (let i = 1; i < bearings.length; i++) {
    const change = angleDifference(bearings[i - 1], bearings[i]);
    if (Math.abs(change) > 38) turns.push({ meters: cumulative[i], change });
  }
  const route = {
    coordinates,
    points,
    cumulative,
    bearings,
    distance,
    sample(meters) {
      const d = Math.max(0, Math.min(distance, meters));
      let i = 1;
      while (i < cumulative.length - 1 && cumulative[i] < d) i++;
      const t = (d - cumulative[i - 1]) / (cumulative[i] - cumulative[i - 1]);
      const a = coordinates[i - 1],
        b = coordinates[i];
      return {
        coordinate: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
        bearing: bearings[i - 1],
        index: i,
      };
    },
    split(meters) {
      const p = route.sample(meters);
      const before = [...coordinates.slice(0, p.index), p.coordinate];
      const after = [p.coordinate, ...coordinates.slice(p.index)];
      return { passed: line(before), remaining: line(after) };
    },
    guidance(meters) {
      if (meters >= distance)
        return { type: "arrived", label: "도착했어요", distance: 0 };
      const turn = turns.find(
        (t) => t.meters > meters + 3 && t.meters - meters < 180,
      );
      if (turn)
        return {
          type: turn.change > 0 ? "right" : "left",
          label: turn.change > 0 ? "오른쪽으로" : "왼쪽으로",
          distance: turn.meters - meters,
        };
      return { type: "straight", label: "직진", distance: distance - meters };
    },
  };
  return route;
}
function line(coordinates) {
  if (coordinates.length < 2) coordinates = [coordinates[0], coordinates[0]];
  return {
    type: "Feature",
    properties: {},
    geometry: { type: "LineString", coordinates },
  };
}
export class Journey {
  constructor(distance) {
    this.distance = distance;
    this.reset();
  }
  reset() {
    this.traveled = 0;
    this.state = "ready";
  }
  toggle() {
    if (this.state !== "arrived")
      this.state = this.state === "running" ? "paused" : "running";
  }
  seek(progress) {
    if (!Number.isFinite(progress)) return;
    this.traveled = Math.min(1, Math.max(0, progress)) * this.distance;
    if (this.traveled >= this.distance) this.state = "arrived";
    else if (this.state !== "running")
      this.state = this.traveled === 0 ? "ready" : "paused";
  }
  update(seconds) {
    if (this.state !== "running" || !Number.isFinite(seconds) || seconds <= 0)
      return;
    this.traveled = Math.min(this.distance, this.traveled + SPEED * seconds);
    if (this.traveled >= this.distance) this.state = "arrived";
  }
  get remaining() {
    return Math.max(0, this.distance - this.traveled);
  }
  get progress() {
    return this.traveled / this.distance;
  }
}
export function distanceText(meters) {
  return meters >= 1000
    ? (meters / 1000).toFixed(1) + "km"
    : Math.ceil(meters) + "m";
}
