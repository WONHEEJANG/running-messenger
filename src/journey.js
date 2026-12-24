export const HOME = [126.7324, 37.7423];
export const STATION = [126.72841, 37.71614];
export const SPEED = 80;
export const WORLD_SCALE = 0.032;
const radians = Math.PI / 180;
export function project([longitude, latitude]) {
  return [
    (longitude - HOME[0]) * radians * 6371000 * Math.cos(HOME[1] * radians),
    -(latitude - HOME[1]) * radians * 6371000,
  ];
}
export function makeRoute(response) {
  const raw =
    response?.code === "Ok" && response.routes?.[0]?.geometry?.coordinates;
  const valid =
    Array.isArray(raw) &&
    raw.length > 1 &&
    raw.every(
      (p) => Array.isArray(p) && p.length >= 2 && p.every(Number.isFinite),
    ) &&
    raw.every(
      (p) => Math.abs(p[0] - HOME[0]) < 0.1 && Math.abs(p[1] - HOME[1]) < 0.1,
    );
  const coordinates = valid
    ? [HOME, ...raw, STATION]
    : Array.from({ length: 65 }, (_, i) => {
        const t = i / 64;
        return [
          HOME[0] +
            (STATION[0] - HOME[0]) * t +
            Math.sin(t * Math.PI * 2) * 0.0018,
          HOME[1] + (STATION[1] - HOME[1]) * t,
        ];
      });
  const points = coordinates
    .map(project)
    .filter(
      (p, i, all) =>
        i === 0 ||
        Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) > 0.01,
    );
  const cumulative = [0];
  for (let i = 1; i < points.length; i++)
    cumulative.push(
      cumulative[i - 1] +
        Math.hypot(
          points[i][0] - points[i - 1][0],
          points[i][1] - points[i - 1][1],
        ),
    );
  const distance = cumulative.at(-1);
  return {
    source: valid ? "osrm" : "fallback",
    points,
    distance,
    cumulative,
    sample(meters) {
      const d = Math.max(0, Math.min(distance, meters));
      let i = 1;
      while (i < cumulative.length - 1 && cumulative[i] < d) i++;
      const a = points[i - 1],
        b = points[i];
      const length = cumulative[i] - cumulative[i - 1];
      const t = (d - cumulative[i - 1]) / length;
      return {
        x: (a[0] + (b[0] - a[0]) * t) * WORLD_SCALE,
        z: (a[1] + (b[1] - a[1]) * t) * WORLD_SCALE,
        heading: Math.atan2(b[0] - a[0], b[1] - a[1]),
      };
    },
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
    if (this.state === "arrived") return;
    this.state = this.state === "running" ? "paused" : "running";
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
    return this.distance ? this.traveled / this.distance : 0;
  }
}
