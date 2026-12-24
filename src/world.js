import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { WORLD_SCALE } from "./journey.js";

const palette = {
  grass: "#bdcc92",
  base: "#a0b77c",
  road: "#ede0ba",
  verge: "#d4d7aa",
  cream: "#f9edcd",
  roof: "#c78460",
  trunk: "#a1835c",
  leaf: "#8fa866",
  dark: "#435943",
  gold: "#e6b55e",
};
export function createWorld(container, route) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#dfe4ce");
  scene.fog = new THREE.Fog("#dfe4ce", 95, 240);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 500);
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: "low-power",
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.35;
  renderer.domElement.setAttribute(
    "aria-label",
    "파주의 작은 마을과 사자 모자를 쓴 편지 전령",
  );
  renderer.domElement.setAttribute("role", "img");
  container.replaceChildren(renderer.domElement);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.enablePan = false;
  controls.minDistance = 14;
  controls.maxDistance = 350;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.minPolarAngle = 0.07;
  controls.target.set(0, 2, 0);
  camera.position.set(20, 26, 33);
  scene.add(new THREE.HemisphereLight("#fff3dc", "#88985f", 2.3));
  const sun = new THREE.DirectionalLight("#ffe1ae", 3.2);
  sun.position.set(-35, 55, 15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, {
    left: -38,
    right: 38,
    top: 45,
    bottom: -45,
    near: 1,
    far: 150,
  });
  sun.shadow.normalBias = 0.06;
  sun.shadow.bias = -0.0002;
  scene.add(sun, sun.target);
  const staticWorld = new THREE.Group();
  scene.add(staticWorld);
  const materials = new Map();
  const material = (color) => {
    if (!materials.has(color))
      materials.set(
        color,
        new THREE.MeshStandardMaterial({ color, roughness: 0.92 }),
      );
    return materials.get(color);
  };
  const sphere = new THREE.SphereGeometry(1, 12, 8);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, 10);
  function mesh(geometry, color, position, scale, parent = staticWorld) {
    const m = new THREE.Mesh(geometry, material(color));
    m.position.set(...position);
    if (scale) m.scale.set(...scale);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  const ball = (color, p, s, parent) => mesh(sphere, color, p, s, parent);
  const block = (color, p, s, parent) => mesh(box, color, p, s, parent);
  const pole = (color, p, s, parent) => mesh(cylinder, color, p, s, parent);
  const pts = route.points.map(
    (p) => new THREE.Vector3(p[0] * WORLD_SCALE, 0.075, p[1] * WORLD_SCALE),
  );
  const bounds = new THREE.Box3().setFromPoints(pts);
  const center = bounds.getCenter(new THREE.Vector3());
  const width = Math.max(51, bounds.max.x - bounds.min.x + 34),
    depth = bounds.max.z - bounds.min.z + 30;
  const shape = new THREE.Shape(),
    w = width / 2,
    h = depth / 2,
    r = 8;
  shape.moveTo(-w + r, -h);
  shape.lineTo(w - r, -h);
  shape.quadraticCurveTo(w, -h, w, -h + r);
  shape.lineTo(w, h - r);
  shape.quadraticCurveTo(w, h, w - r, h);
  shape.lineTo(-w + r, h);
  shape.quadraticCurveTo(-w, h, -w, h - r);
  shape.lineTo(-w, -h + r);
  shape.quadraticCurveTo(-w, -h, -w + r, -h);
  const islandGeometry = new THREE.ExtrudeGeometry(shape, {
    depth: 2.4,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 1.1,
    bevelThickness: 0.7,
    curveSegments: 5,
  });
  islandGeometry.rotateX(-Math.PI / 2);
  mesh(islandGeometry, palette.base, [center.x, -3.2, center.z]);
  const turf = islandGeometry.clone();
  turf.scale(0.985, 0.13, 0.995);
  mesh(turf, palette.grass, [center.x, -0.42, center.z]);
  function roadSegment(a, b, color, breadth, y) {
    const length = a.distanceTo(b);
    const strip = block(
      color,
      [(a.x + b.x) / 2, y, (a.z + b.z) / 2],
      [breadth, 0.07, length + 0.08],
    );
    strip.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
    const join = pole(color, [a.x, y, a.z], [breadth / 2, 0.07, breadth / 2]);
    join.castShadow = false;
    strip.castShadow = false;
  }
  for (let i = 1; i < pts.length; i++) {
    roadSegment(pts[i - 1], pts[i], palette.verge, 3.5, 0.015);
    roadSegment(pts[i - 1], pts[i], palette.road, 2.5, 0.08);
  }
  const markerGeo = new THREE.CircleGeometry(0.075, 7);
  markerGeo.rotateX(-Math.PI / 2);
  for (let d = 0; d < route.distance; d += 28) {
    const p = route.sample(d);
    mesh(markerGeo, "#c8b783", [p.x, 0.131, p.z]);
  }
  let seed = 531;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  function tree(x, z, s = 1) {
    pole(palette.trunk, [x, 0.85 * s, z], [0.18 * s, 1.7 * s, 0.18 * s]);
    ball(palette.leaf, [x, 2.25 * s, z], [1.1 * s, 1.4 * s, 1.1 * s]);
    ball(
      "#a8bb77",
      [x - 0.42 * s, 2.55 * s, z + 0.2 * s],
      [0.77 * s, 0.95 * s, 0.8 * s],
    );
  }
  function house(x, z, color = palette.cream, s = 1) {
    block(color, [x, 1.2 * s, z], [2.8 * s, 2.4 * s, 2.5 * s]);
    const roof = mesh(
      new THREE.ConeGeometry(2.25, 1.5, 4),
      palette.roof,
      [x, 3.05 * s, z],
      [s, s, s],
    );
    roof.rotation.y = Math.PI / 4;
    block(
      "#e1ad61",
      [x - 0.65 * s, 1.3 * s, z + 1.26 * s],
      [0.65 * s, 0.8 * s, 0.03],
    );
    block(
      "#e1ad61",
      [x + 0.65 * s, 1.3 * s, z + 1.26 * s],
      [0.65 * s, 0.8 * s, 0.03],
    );
    block("#8b7757", [x, 0.65 * s, z + 1.27 * s], [0.55 * s, 1.3 * s, 0.04]);
    block(
      "#e8d7b2",
      [x + 0.7 * s, 3.6 * s, z - 0.5 * s],
      [0.4 * s, 1 * s, 0.45 * s],
    );
  }
  function lamp(x, z) {
    pole("#89916f", [x, 1.5, z], [0.055, 3, 0.055]);
    block("#89916f", [x + 0.25, 3, z], [0.6, 0.08, 0.1]);
    ball("#ffe4a0", [x + 0.5, 2.86, z], [0.19, 0.23, 0.19]);
  }
  function distanceToRoute(x, z) {
    let min = Infinity;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1],
        b = pts[i],
        dx = b.x - a.x,
        dz = b.z - a.z;
      const t = THREE.MathUtils.clamp(
        ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz),
        0,
        1,
      );
      min = Math.min(min, Math.hypot(x - a.x - t * dx, z - a.z - t * dz));
    }
    return min;
  }
  const start = pts[0],
    end = pts.at(-1);
  house(start.x - 6, start.z - 1.5, "#f6e0ab", 1.35);
  block("#d6cfac", [start.x - 4.5, -0.02, start.z + 3], [6.5, 0.15, 3]);
  for (let i = 0; i < 5; i++)
    block(
      "#efebce",
      [start.x - 9 + i * 1.1, 0.6, start.z + 2.5],
      [0.13, 1.2, 0.15],
    );
  block("#efebce", [start.x - 6.8, 0.75, start.z + 2.5], [4.7, 0.12, 0.12]);
  const stationX = end.x + 6,
    stationZ = end.z;
  block("#e1dabe", [stationX, 0.04, stationZ], [10, 0.2, 9]);
  block("#f1e5c9", [stationX, 1.8, stationZ], [7, 3.6, 4.5]);
  block("#6c8778", [stationX, 3.7, stationZ], [8.5, 0.4, 5.8]);
  for (let i = -1; i <= 1; i++)
    block(
      "#85a5a0",
      [stationX + i * 2.1, 1.6, stationZ + 2.27],
      [1.5, 2.5, 0.06],
    );
  block("#f7edce", [stationX, 2.9, stationZ + 2.32], [4.8, 0.65, 0.08]);
  const signCanvas = document.createElement("canvas");
  signCanvas.width = 512;
  signCanvas.height = 96;
  const ctx = signCanvas.getContext("2d");
  ctx.fillStyle = "#f7edce";
  ctx.fillRect(0, 0, 512, 96);
  ctx.fillStyle = "#425c44";
  ctx.font = "bold 52px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("운정중앙역", 256, 67);
  const signTexture = new THREE.CanvasTexture(signCanvas);
  signTexture.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(4.5, 0.75),
    new THREE.MeshBasicMaterial({ map: signTexture }),
  );
  sign.position.set(stationX, 2.9, stationZ + 2.38);
  scene.add(sign);
  for (let d = 160; d < route.distance - 100; d += 280) {
    const p = route.sample(d),
      nx = Math.cos(p.heading),
      nz = -Math.sin(p.heading);
    lamp(p.x + nx * 2.2, p.z + nz * 2.2);
  }
  for (let i = 0; i < 240; i++) {
    const x = center.x + (random() - 0.5) * (width - 7),
      z = center.z + (random() - 0.5) * (depth - 9);
    if (
      distanceToRoute(x, z) < 4 ||
      Math.hypot(x - start.x, z - start.z) < 11 ||
      Math.hypot(x - stationX, z - stationZ) < 9
    )
      continue;
    const choice = random();
    if (choice < 0.22)
      house(
        x,
        z,
        ["#f1e6c8", "#d9d9bd", "#e7c8a1"][i % 3],
        0.65 + random() * 0.3,
      );
    else if (choice < 0.88) tree(x, z, 0.6 + random() * 0.7);
    else ball("#a7ba7c", [x, 0.3, z], [1.2, 0.6, 0.85]);
  }
  // Merge static meshes by material to keep draw calls low.
  staticWorld.updateMatrixWorld(true);
  const batches = new Map();
  staticWorld.traverse((object) => {
    if (!object.isMesh) return;
    const key = object.material;
    if (!batches.has(key)) batches.set(key, []);
    const geometry = object.geometry.clone().applyMatrix4(object.matrixWorld);
    if (geometry.index) {
      const flat = geometry.toNonIndexed();
      geometry.dispose();
      batches.get(key).push(flat);
    } else batches.get(key).push(geometry);
  });
  scene.remove(staticWorld);
  for (const [mat, geometries] of batches) {
    const merged = mergeGeometries(geometries);
    const batch = new THREE.Mesh(merged, mat);
    batch.castShadow = true;
    batch.receiveShadow = true;
    scene.add(batch);
    geometries.forEach((g) => g.dispose());
  }
  const originalGeometries = new Set();
  staticWorld.traverse((o) => {
    if (o.isMesh) originalGeometries.add(o.geometry);
  });
  // Shared primitive geometries are reused by the animated meshes below.
  originalGeometries.forEach((g) => {
    if (![sphere, box, cylinder].includes(g)) g.dispose();
  });
  const clouds = [];
  for (let i = 0; i < 7; i++) {
    const group = new THREE.Group();
    scene.add(group);
    const x = center.x + (random() - 0.5) * width * 1.5,
      z = center.z + (random() - 0.5) * depth;
    group.position.set(x, 13 + random() * 8, z);
    for (let k = 0; k < 3; k++) {
      const cloud = ball(
        "#faf3df",
        [(k - 1) * 2, k === 1 ? 0.65 : 0, 0],
        [2.3, 1.1 + k * 0.14, 1.2],
        group,
      );
      cloud.castShadow = false;
    }
    clouds.push({ group, x });
  }
  const courier = new THREE.Group();
  scene.add(courier);
  const body = new THREE.Group();
  courier.add(body);
  ball("#63877b", [0, 1.62, 0], [0.66, 0.8, 0.51], body);
  ball("#e5ac55", [0, 2.78, 0.05], [1.01, 1.02, 0.85], body);
  ball("#ffe3b3", [0, 2.73, 0.48], [0.78, 0.76, 0.54], body);
  for (const side of [-1, 1]) {
    ball("#d49b4c", [side * 0.78, 3.46, 0.03], [0.3, 0.32, 0.25], body);
    ball("#f1c979", [side * 0.78, 3.47, 0.21], [0.16, 0.18, 0.07], body);
    ball("#3c4434", [side * 0.28, 2.86, 0.97], [0.105, 0.14, 0.07], body);
    ball(
      "#fff9dc",
      [side * 0.28 - 0.025, 2.91, 1.025],
      [0.033, 0.043, 0.02],
      body,
    );
    ball("#e9ac87", [side * 0.49, 2.59, 0.96], [0.13, 0.07, 0.025], body);
  }
  ball("#a17a45", [0, 3.48, 0.77], [0.12, 0.08, 0.06], body);
  const smile = mesh(
    new THREE.TorusGeometry(0.14, 0.025, 5, 10, Math.PI),
    "#9b8058",
    [0, 2.55, 1.015],
    [1, 1, 1],
    body,
  );
  smile.rotation.z = Math.PI;
  block("#91653e", [0, 1.65, -0.58], [1.14, 1.03, 0.44], body);
  block("#b38b5a", [0, 2.04, -0.62], [1.2, 0.24, 0.48], body);
  block("#dfc68b", [0, 1.8, -0.86], [0.18, 0.21, 0.04], body);
  const strap = block("#d7c69b", [0, 1.7, 0.5], [0.13, 1.35, 0.06], body);
  strap.rotation.z = -0.6;
  const limbs = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.65, 1.99, 0);
    body.add(arm);
    ball("#63877b", [side * 0.06, -0.3, 0], [0.23, 0.42, 0.23], arm);
    ball("#ffe0b0", [side * 0.06, -0.65, 0.04], [0.23, 0.23, 0.23], arm);
    const leg = new THREE.Group();
    leg.position.set(side * 0.32, 1.1, 0);
    body.add(leg);
    pole("#576b51", [0, -0.32, 0], [0.22, 0.65, 0.22], leg);
    ball("#f1e4bf", [0, -0.65, 0.15], [0.3, 0.23, 0.46], leg);
    limbs.push({ arm, leg, side });
  }
  const letter = new THREE.Group();
  body.add(letter);
  letter.position.set(0, 1.9, 1.2);
  letter.visible = false;
  block("#fff2cc", [0, 0, 0], [0.93, 0.62, 0.09], letter);
  const flap = mesh(
    new THREE.ConeGeometry(0.5, 0.35, 3),
    "#e4d0a0",
    [0, 0.18, 0.06],
    [1, 1, 0.12],
    letter,
  );
  flap.rotation.z = Math.PI;
  ball("#bd7651", [0, 0, 0.1], [0.11, 0.11, 0.035], letter);
  const particles = [];
  for (let i = 0; i < 28; i++) {
    const footprint = i % 3 === 0;
    const particle = new THREE.Mesh(
      footprint
        ? new THREE.CircleGeometry(0.13, 7)
        : new THREE.SphereGeometry(0.23, 6, 4),
      new THREE.MeshStandardMaterial({
        color: footprint ? "#9c9d72" : "#efe5cb",
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      }),
    );
    if (footprint) particle.rotation.x = -Math.PI / 2;
    particle.visible = false;
    scene.add(particle);
    particles.push({ mesh: particle, life: 0, footprint });
  }
  let overview = false,
    dragging = false,
    resumeAt = 0,
    lastEmission = 0,
    particleIndex = 0;
  let transitioning = false;
  controls.addEventListener("start", () => {
    dragging = true;
    transitioning = false;
  });
  controls.addEventListener("end", () => {
    dragging = false;
    resumeAt = performance.now() + 2200;
  });
  const followOffset = new THREE.Vector3(20, 26, 33);
  const overviewTarget = new THREE.Vector3(center.x, 0, center.z);
  const overviewOffset = new THREE.Vector3(15, depth * 1.07, depth * 0.35);
  const observer = new ResizeObserver(() => {
    const { width: cw, height: ch } = container.getBoundingClientRect();
    renderer.setSize(cw, ch);
    camera.aspect = cw / ch;
    camera.updateProjectionMatrix();
    overviewOffset.y = Math.max(depth * 1.65, (width / camera.aspect) * 1.65);
  });
  observer.observe(container);
  const homeLabel = document.querySelector("#home-label"),
    stationLabel = document.querySelector("#station-label");
  const labelPoint = new THREE.Vector3();
  function positionLabel(element, position) {
    labelPoint.copy(position).project(camera);
    const visible =
      labelPoint.z > -1 &&
      labelPoint.z < 1 &&
      Math.abs(labelPoint.x) < 0.85 &&
      Math.abs(labelPoint.y) < 0.82;
    element.hidden = !visible;
    if (visible)
      element.style.transform =
        "translate(-50%, -100%) translate(" +
        (labelPoint.x * 0.5 + 0.5) * container.clientWidth +
        "px, " +
        (-labelPoint.y * 0.5 + 0.5) * container.clientHeight +
        "px)";
  }
  const homeAnchor = new THREE.Vector3(start.x - 6, 6.4, start.z - 1.5);
  const stationAnchor = new THREE.Vector3(stationX, 5.8, stationZ);
  let arrivedTime = 0,
    previousState = "ready";
  return {
    setOverview(value) {
      overview = value;
      resumeAt = 0;
      transitioning = true;
    },
    reset() {
      arrivedTime = 0;
      lastEmission = 0;
      transitioning = true;
      particles.forEach((p) => {
        p.life = 0;
        p.mesh.visible = false;
      });
    },
    render(journey, dt, time) {
      const p = route.sample(journey.traveled);
      const moving = journey.state === "running";
      courier.position.set(p.x, 0.12, p.z);
      if (journey.state === "arrived") {
        arrivedTime += dt;
        courier.rotation.y = THREE.MathUtils.damp(
          courier.rotation.y,
          0.3,
          5,
          dt,
        );
        if (!reduced && arrivedTime < 1.2)
          courier.position.y +=
            Math.abs(Math.sin((arrivedTime * Math.PI) / 0.6)) * 1.5;
      } else {
        if (previousState === "arrived") arrivedTime = 0;
        const heading = journey.state === "ready" ? 0.4 : p.heading;
        const angle = Math.atan2(
          Math.sin(heading - courier.rotation.y),
          Math.cos(heading - courier.rotation.y),
        );
        courier.rotation.y += angle * (1 - Math.exp(-dt * 9));
        if (!reduced)
          courier.position.y += moving
            ? Math.abs(Math.sin(time * 12)) * 0.18
            : Math.sin(time * 2) * 0.035;
      }
      previousState = journey.state;
      body.rotation.x = moving && !reduced ? 0.12 : 0;
      limbs.forEach(({ arm, leg, side }) => {
        const swing = moving && !reduced ? Math.sin(time * 12) * 0.8 * side : 0;
        arm.rotation.x = -swing;
        leg.rotation.x = swing;
        if (journey.state === "arrived") arm.rotation.x = -1.1;
      });
      letter.visible = journey.state === "arrived";
      flap.rotation.x =
        journey.state === "arrived" ? -Math.min(1, arrivedTime) * 1.8 : 0;
      if (moving && !reduced && time - lastEmission > 0.075) {
        lastEmission = time;
        const particle = particles[particleIndex++ % particles.length];
        particle.life = 1;
        particle.mesh.visible = true;
        particle.mesh.position.set(
          p.x + Math.sin(time * 29) * 0.3,
          particle.footprint ? 0.14 : 0.25,
          p.z,
        );
        particle.mesh.scale.setScalar(1);
      }
      particles.forEach((particle) => {
        if (particle.life <= 0) return;
        particle.life = Math.max(
          0,
          particle.life - dt * (particle.footprint ? 0.2 : 1.8),
        );
        particle.mesh.material.opacity =
          particle.life * (particle.footprint ? 0.22 : 0.5);
        if (!particle.footprint) {
          particle.mesh.position.y += dt * 0.5;
          particle.mesh.scale.addScalar(dt * 0.5);
        }
        particle.mesh.visible = particle.life > 0;
      });
      if (!reduced)
        clouds.forEach(({ group, x }, i) => {
          group.position.x = x + Math.sin(time * 0.05 + i) * 1.8;
        });
      scene.fog.near = overview ? 240 : 95;
      scene.fog.far = overview ? 450 : 240;
      const target = overview
        ? overviewTarget
        : new THREE.Vector3(p.x, 1.4, p.z);
      if (!dragging && performance.now() > resumeAt) {
        const smoothing = 1 - Math.exp(-dt * 4);
        if (transitioning) {
          controls.target.lerp(target, smoothing);
          const desired = target
            .clone()
            .add(overview ? overviewOffset : followOffset);
          camera.position.lerp(desired, smoothing);
          if (camera.position.distanceTo(desired) < 0.1) transitioning = false;
        } else if (!overview) {
          if (resumeAt) {
            followOffset.copy(camera.position).sub(controls.target);
            resumeAt = 0;
          }
          const delta = target
            .clone()
            .sub(controls.target)
            .multiplyScalar(smoothing);
          controls.target.add(delta);
          camera.position.add(delta);
        }
      }
      sun.position.set(p.x - 35, 55, p.z + 15);
      sun.target.position.set(p.x, 0, p.z);
      sun.target.updateMatrixWorld();
      controls.update();
      positionLabel(homeLabel, homeAnchor);
      positionLabel(stationLabel, stationAnchor);
      renderer.render(scene, camera);
    },
    get diagnostics() {
      return {
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
      };
    },
    dispose() {
      observer.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        o.geometry?.dispose();
      });
      const allMaterials = new Set();
      scene.traverse((o) => {
        if (o.material) allMaterials.add(o.material);
      });
      allMaterials.forEach((m) => {
        m.map?.dispose();
        m.dispose();
      });
      renderer.dispose();
    },
  };
}
