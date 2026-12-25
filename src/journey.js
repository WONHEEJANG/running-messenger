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
export function isValidCoordinate(p) {
  return (
    Array.isArray(p) &&
    p.length >= 2 &&
    Number.isFinite(p[0]) &&
    Number.isFinite(p[1]) &&
    Math.abs(p[0]) <= 180 &&
    Math.abs(p[1]) <= 90
  );
}
export function haversineMeters(a, b) {
  const [lon1, lat1] = a,
    [lon2, lat2] = b;
  const dLat = (lat2 - lat1) * radians,
    dLon = (lon2 - lon1) * radians;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * radians) * Math.cos(lat2 * radians) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function buildRoute(input) {
  if (
    !Array.isArray(input) ||
    input.length < 2 ||
    input.some((p) => !isValidCoordinate(p))
  )
    throw new Error("저장한 배달 경로를 읽을 수 없습니다.");
  const coordinates = input.filter(
    (p, i, all) => i === 0 || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1],
  );
  if (coordinates.length < 2 || haversineMeters(coordinates[0], coordinates.at(-1)) < 1)
    throw new Error("배달 경로가 너무 짧습니다.");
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
    if (Math.abs(change) <= 38) continue;
    // 같은 교차로에서 연달아 잡히는 미세 꺾임은 한 번만 안내한다.
    const previous = turns.at(-1);
    if (previous && cumulative[i] - previous.meters < 15) {
      if (Math.abs(change) > Math.abs(previous.change)) {
        previous.meters = cumulative[i];
        previous.change = change;
      }
      continue;
    }
    turns.push({ meters: cumulative[i], change });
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
      // 아직 지나지 않은 가장 가까운 회전을 찾는다.
      const next = turns.find((t) => t.meters > meters + 3);
      if (next && next.meters - meters < 180)
        return {
          type: next.change > 0 ? "right" : "left",
          label: next.change > 0 ? "오른쪽으로" : "왼쪽으로",
          distance: next.meters - meters,
        };
      // 직진 안내의 거리는 남은 전체 거리가 아니라 다음 회전(없으면 도착지)까지의 거리다.
      return {
        type: "straight",
        label: "직진",
        distance: next ? next.meters - meters : distance - meters,
      };
    },
  };
  return route;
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
  return buildRoute([HOME, ...raw, STATION]);
}
export function routeFromOsrm(response, origin, destination) {
  const raw =
    response?.code === "Ok" && response.routes?.[0]?.geometry?.coordinates;
  if (
    !Array.isArray(raw) ||
    raw.length < 2 ||
    raw.some((p) => !isValidCoordinate(p))
  ) {
    throw new Error("실제 배달 경로를 읽을 수 없습니다.");
  }
  const route = buildRoute([origin, ...raw, destination]);
  // OSRM 자동차 기준 예상 시간(초). 경로 계획 카드에 그대로 보여준다.
  const seconds = Number(response?.routes?.[0]?.duration);
  if (Number.isFinite(seconds) && seconds > 0) route.osrmDuration = seconds;
  return route;
}
export function makeCurvedRoute(origin, destination, count = 30) {
  if (!isValidCoordinate(origin) || !isValidCoordinate(destination))
    throw new Error("배달 경로를 만들 수 없습니다.");
  const [x1, y1] = origin,
    [x2, y2] = destination;
  const dx = x2 - x1,
    dy = y2 - y1;
  const cx = (x1 + x2) / 2 - dy * 0.14,
    cy = (y1 + y2) / 2 + dx * 0.14;
  const coordinates = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count,
      u = 1 - t;
    coordinates.push([
      u * u * x1 + 2 * u * t * cx + t * t * x2,
      u * u * y1 + 2 * u * t * cy + t * t * y2,
    ]);
  }
  return buildRoute(coordinates);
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
  constructor(distance, speed = SPEED) {
    this.distance = distance;
    this.speed = Number.isFinite(speed) && speed > 0 ? speed : SPEED;
    this.reset();
  }
  reset() {
    this.traveled = 0;
    this.state = "ready";
  }
  setSpeed(speed) {
    if (Number.isFinite(speed) && speed > 0) this.speed = speed;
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
  syncElapsed(elapsedSeconds, durationSeconds) {
    if (
      !Number.isFinite(elapsedSeconds) ||
      !Number.isFinite(durationSeconds) ||
      durationSeconds <= 0
    )
      return;
    const progress = Math.min(1, Math.max(0, elapsedSeconds / durationSeconds));
    this.traveled = progress * this.distance;
    if (progress >= 1) this.state = "arrived";
    else if (progress <= 0) this.state = "ready";
    else this.state = "running";
  }
  update(seconds) {
    if (this.state !== "running" || !Number.isFinite(seconds) || seconds <= 0)
      return;
    this.traveled = Math.min(this.distance, this.traveled + this.speed * seconds);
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
