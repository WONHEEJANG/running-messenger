import * as THREE from "three";
import {
  CHARACTER_IDS,
  DEFAULT_CHARACTER_ID,
} from "./payload.js";

export const CHARACTER_LIST = [
  { id: "santa", name: "산타 전령", tagline: "빨간 모자 · 선물 가방", emoji: "🎅" },
  { id: "sasin", name: "조선 사신", tagline: "사모 관모 · 두루마리", emoji: "📜" },
  { id: "rabbit", name: "하얀 토끼", tagline: "쫑긋 귀 · 우편 가방", emoji: "🐰" },
];

export function isCharacterId(id) {
  return CHARACTER_IDS.includes(id);
}

export function characterById(id) {
  return CHARACTER_LIST.find((item) => item.id === id) || CHARACTER_LIST[0];
}

export function avatarSvg(id) {
  const common = `xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="26" height="26" aria-hidden="true"`;
  const face = `<circle cx="24" cy="27" r="10.5" fill="#ffd9b8"/><circle cx="20" cy="27" r="1.5" fill="#242b37"/><circle cx="28" cy="27" r="1.5" fill="#242b37"/><circle cx="17" cy="30" r="1.8" fill="#f4a39c" opacity=".85"/><circle cx="31" cy="30" r="1.8" fill="#f4a39c" opacity=".85"/><path d="M21.5 31.5q2.5 2 5 0" stroke="#a36861" stroke-width="1.2" fill="none" stroke-linecap="round"/>`;
  if (id === "sasin") {
    return `<svg ${common}><path d="M8 46c1-7 7-11 16-11s15 4 16 11Z" fill="#2f6b63"/><path d="M17 46c2-5 5-7 7-7s5 2 7 7Z" fill="#f7f1e3"/>${face}<ellipse cx="24" cy="17.5" rx="14" ry="3" fill="#1d2028"/><path d="M16 17.5c0-5 3.5-8 8-8s8 3 8 8Z" fill="#1d2028"/><rect x="16" y="15.6" width="16" height="1.5" fill="#d7aa4c"/><path d="M10.5 15.5 5 13V9l6 2.5Z" fill="#1d2028"/><path d="M37.5 15.5 43 13V9l-6 2.5Z" fill="#1d2028"/></svg>`;
  }
  if (id === "rabbit") {
    return `<svg ${common}><path d="M8 46c1-7 7-11 16-11s15 4 16 11Z" fill="#e8e4da"/><ellipse cx="18" cy="11" rx="3.6" ry="9" fill="#f8f5ee" transform="rotate(-8 18 11)"/><ellipse cx="18" cy="12" rx="1.6" ry="5.5" fill="#f4b6bd" transform="rotate(-8 18 12)"/><ellipse cx="30" cy="11" rx="3.6" ry="9" fill="#f8f5ee" transform="rotate(8 30 11)"/><ellipse cx="30" cy="12" rx="1.6" ry="5.5" fill="#f4b6bd" transform="rotate(8 30 12)"/><circle cx="24" cy="27" r="11" fill="#fbf9f3"/><circle cx="20" cy="26.5" r="1.5" fill="#242b37"/><circle cx="28" cy="26.5" r="1.5" fill="#242b37"/><circle cx="17" cy="30" r="1.8" fill="#f6a7b3" opacity=".9"/><circle cx="31" cy="30" r="1.8" fill="#f6a7b3" opacity=".9"/><path d="M24 29.5l-1.5-1.3h3Z" fill="#f08fa0"/><path d="M21.5 31.5q2.5 1.8 5 0" stroke="#a36861" stroke-width="1.2" fill="none" stroke-linecap="round"/><path d="M12 42c4-1.5 8-2 12-2s8 .5 12 2" stroke="#7fd0b9" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg>`;
  }
  return `<svg ${common}><path d="M8 46c1-7 7-11 16-11s15 4 16 11Z" fill="#e83e4b"/><path d="M12 40c4-2 8-2.5 12-2.5s8 .5 12 2.5" stroke="#fff5e5" stroke-width="3" fill="none" stroke-linecap="round"/>${face}<path d="M13 18c1-6 5-10 11-10 5 0 8 3 9 6" fill="#ed4050"/><rect x="12.5" y="16.5" width="23" height="4.5" rx="2.2" fill="#fff7e9"/><circle cx="35" cy="10" r="3.4" fill="#fff7e9"/></svg>`;
}

function createKit() {
  const materials = new Map();
  const mat = (color) => {
    if (!materials.has(color))
      materials.set(
        color,
        new THREE.MeshStandardMaterial({ color, roughness: 0.8 }),
      );
    return materials.get(color);
  };
  const sphere = new THREE.SphereGeometry(1, 16, 12);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, 16);
  const body = new THREE.Group();
  const mesh = (geometry, color, p, scale, parent = body) => {
    const m = new THREE.Mesh(geometry, mat(color));
    m.position.set(...p);
    m.scale.set(...scale);
    parent.add(m);
    return m;
  };
  const ball = (color, p, scale, parent = body) =>
    mesh(sphere, color, p, scale, parent);
  const block = (color, p, scale, parent = body) =>
    mesh(box, color, p, scale, parent);
  const ring = (color, p, scale, parent = body) =>
    mesh(cylinder, color, p, scale, parent);
  const cone = (color, p, scale, parent = body) =>
    mesh(new THREE.ConeGeometry(1, 1, 16), color, p, scale, parent);
  return { body, mesh, ball, block, ring, cone };
}

function addFace(k, opts = {}) {
  const eye = opts.eyeScale || 1;
  for (const side of [-1, 1]) {
    k.ball("#242b37", [side * 0.29, 2.86, 0.744], [0.115 * eye, 0.15 * eye, 0.065]);
    k.ball("#ffffff", [side * 0.29 - 0.025, 2.91, 0.797], [0.035, 0.045, 0.017]);
    k.ball(opts.cheek || "#f09a94", [side * 0.51, 2.57, 0.7], [0.15, 0.09, 0.035]);
  }
  k.ball(opts.nose || "#ffbc9e", [0, 2.65, 0.82], [0.12, 0.11, 0.1]);
  const smile = k.mesh(
    new THREE.TorusGeometry(0.14, 0.025, 6, 12, Math.PI),
    "#a36861",
    [0, 2.48, 0.77],
    [1, 1, 1],
  );
  smile.rotation.z = Math.PI;
}

function buildSanta(k) {
  const { ball, block, ring, mesh } = k;
  ball("#e83e4b", [0, 1.48, 0], [0.66, 0.8, 0.52]);
  ring("#fff5e5", [0, 0.98, 0], [0.61, 0.17, 0.48]);
  ring("#e9ba55", [0, 1.45, 0], [0.665, 0.17, 0.535]);
  block("#f9d473", [0, 1.45, 0.55], [0.28, 0.25, 0.08]);
  block("#6b503b", [0, 1.45, 0.601], [0.13, 0.12, 0.02]);
  for (let i = 0; i < 2; i++)
    ball("#fff1d9", [0, 1.8 + i * 0.22, 0.49], [0.055, 0.055, 0.03]);
  ball("#ffdbb7", [0, 2.72, 0.05], [0.84, 0.87, 0.75]);
  for (const side of [-1, 1]) {
    ball("#ffd3ad", [side * 0.8, 2.67, 0.1], [0.16, 0.22, 0.19]);
  }
  addFace(k);
  for (let i = -2; i <= 2; i++)
    ball("#fff5e6", [i * 0.19, 2.24 + Math.abs(i) * 0.045, 0.55], [0.22, 0.2, 0.15]);
  // Soft beanie silhouette: no external model, texture or image.
  ball("#ed4050", [0, 3.42, -0.02], [0.84, 0.56, 0.75]);
  const hat = new THREE.Group();
  hat.position.set(0.22, 3.6, -0.04);
  hat.rotation.z = -0.48;
  k.body.add(hat);
  mesh(new THREE.ConeGeometry(0.48, 0.95, 16), "#ed4050", [0, 0.25, 0], [1, 1, 1], hat);
  ball("#fff7e9", [0.05, 0.76, 0], [0.23, 0.23, 0.23], hat);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    ball("#fff6e8", [Math.cos(a) * 0.78, 3.31, Math.sin(a) * 0.64], [0.18, 0.17, 0.16]);
  }
  const parcel = new THREE.Group();
  parcel.position.set(0, 1.85, -0.7);
  k.body.add(parcel);
  ball("#25835c", [0, 0, -0.05], [0.72, 0.76, 0.45], parcel);
  ball("#3fa573", [0.05, 0.64, -0.02], [0.26, 0.25, 0.23], parcel);
  ring("#e2b754", [0, 0.42, 0], [0.54, 0.1, 0.33], parcel);
  const letter = block("#fff0ca", [0.4, 0.53, -0.14], [0.48, 0.55, 0.07], parcel);
  letter.rotation.z = -0.2;
  const stripe = block("#dc635d", [0.42, 0.6, -0.19], [0.25, 0.05, 0.02], parcel);
  stripe.rotation.z = -0.2;
  const strap = block("#d9b255", [0, 1.85, 0.51], [0.13, 1.2, 0.06]);
  strap.rotation.z = -0.65;
  const limbs = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.64, 1.99, 0);
    k.body.add(arm);
    ball("#e83e4b", [side * 0.05, -0.26, 0], [0.24, 0.39, 0.25], arm);
    ring("#fff5e8", [side * 0.05, -0.51, 0], [0.235, 0.15, 0.235], arm);
    ball("#fff7e9", [side * 0.05, -0.69, 0.04], [0.245, 0.25, 0.25], arm);
    const leg = new THREE.Group();
    leg.position.set(side * 0.31, 0.98, 0);
    k.body.add(leg);
    ring("#dc3344", [0, -0.24, 0], [0.225, 0.48, 0.225], leg);
    ball("#222d3c", [0, -0.64, 0.12], [0.29, 0.25, 0.4], leg);
    limbs.push({ arm, leg, side });
  }
  return { body: k.body, parcel, limbs, characterId: "santa" };
}

function buildSasin(k) {
  const { ball, block, ring, mesh } = k;
  // 단령(관복) — deep teal robe with white collar and gold belt
  ball("#2f6b63", [0, 1.48, 0], [0.68, 0.82, 0.54]);
  for (const side of [-1, 1]) {
    const collar = block("#f6f1e4", [side * 0.14, 1.84, 0.5], [0.12, 0.44, 0.05]);
    collar.rotation.z = side * 0.42;
  }
  ring("#d7aa4c", [0, 1.16, 0], [0.66, 0.09, 0.53]);
  block("#e9c96a", [0, 1.48, 0.55], [0.27, 0.27, 0.04]);
  block("#2f6b63", [0, 1.48, 0.575], [0.15, 0.15, 0.02]);
  // head + hair
  ball("#ffdbb7", [0, 2.72, 0.05], [0.84, 0.87, 0.75]);
  for (const side of [-1, 1]) {
    ball("#23262d", [side * 0.66, 2.84, 0.12], [0.16, 0.3, 0.34]);
    ball("#ffd3ad", [side * 0.8, 2.67, 0.1], [0.16, 0.22, 0.19]);
  }
  addFace(k);
  // 사모 관모 — brim, crown, gold band and two wings
  ring("#1c1f27", [0, 3.46, 0.02], [0.9, 0.06, 0.8]);
  ball("#1c1f27", [0, 3.72, 0], [0.55, 0.4, 0.5]);
  ring("#d7aa4c", [0, 3.56, 0], [0.57, 0.045, 0.51]);
  block("#1c1f27", [0, 3.98, 0], [0.22, 0.16, 0.22]);
  for (const side of [-1, 1]) {
    const wing = block("#1c1f27", [side * 0.82, 3.42, -0.02], [0.34, 0.2, 0.035]);
    wing.rotation.z = side * -0.16;
  }
  // 두루마리 on the back
  const parcel = new THREE.Group();
  parcel.position.set(0, 1.78, -0.72);
  k.body.add(parcel);
  const paper = ring("#f3e6c8", [0, 0, 0], [0.17, 1.0, 0.17], parcel);
  paper.rotation.z = Math.PI / 2;
  const ribbon = ring("#c84b4b", [0, 0, 0], [0.185, 0.12, 0.185], parcel);
  ribbon.rotation.z = Math.PI / 2;
  for (const side of [-1, 1]) {
    const rod = ring("#8a5a34", [side * 0.56, 0, 0], [0.07, 0.16, 0.07], parcel);
    rod.rotation.z = Math.PI / 2;
    ball("#8a5a34", [side * 0.65, 0, 0], [0.09, 0.09, 0.09], parcel);
  }
  const strap = block("#d7aa4c", [0, 1.85, 0.51], [0.13, 1.2, 0.06]);
  strap.rotation.z = -0.65;
  const limbs = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.66, 1.99, 0);
    k.body.add(arm);
    ball("#2f6b63", [side * 0.05, -0.26, 0], [0.25, 0.4, 0.26], arm);
    ring("#f6f1e4", [side * 0.05, -0.5, 0], [0.24, 0.12, 0.24], arm);
    ball("#ffdbb7", [side * 0.05, -0.69, 0.04], [0.22, 0.23, 0.23], arm);
    const leg = new THREE.Group();
    leg.position.set(side * 0.31, 0.98, 0);
    k.body.add(leg);
    ring("#285a54", [0, -0.24, 0], [0.23, 0.48, 0.23], leg);
    ball("#1c1f27", [0, -0.64, 0.12], [0.3, 0.22, 0.42], leg);
    limbs.push({ arm, leg, side });
  }
  return { body: k.body, parcel, limbs, characterId: "sasin" };
}

function buildRabbit(k) {
  const { ball, block, ring, cone } = k;
  ball("#f8f5ee", [0, 1.48, 0], [0.68, 0.82, 0.55]);
  ball("#fffdf8", [0, 1.34, 0.36], [0.46, 0.5, 0.28]);
  ring("#7fd0b9", [0, 2.02, 0], [0.52, 0.13, 0.45]);
  ball("#ffd76a", [0, 1.9, 0.53], [0.1, 0.1, 0.08]);
  // head + long ears
  ball("#fbf9f3", [0, 2.72, 0.05], [0.84, 0.86, 0.75]);
  for (const side of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(side * 0.32, 3.42, -0.02);
    ear.rotation.z = side * 0.14;
    k.body.add(ear);
    ball("#f8f5ee", [0, 0.5, 0], [0.2, 0.62, 0.16], ear);
    ball("#f4b6bd", [0, 0.5, 0.08], [0.11, 0.42, 0.1], ear);
    ball("#ffd3ad", [side * 0.8, 2.67, 0.1], [0.16, 0.22, 0.19]);
  }
  addFace(k, { cheek: "#f6a7b3", eyeScale: 1.08 });
  ball("#f09fb0", [0, 2.65, 0.83], [0.085, 0.07, 0.06]);
  // fluffy tail
  ball("#fffdf8", [0, 1.15, -0.62], [0.25, 0.25, 0.25]);
  // mail satchel + carrot
  const parcel = new THREE.Group();
  parcel.position.set(0, 1.82, -0.68);
  k.body.add(parcel);
  ball("#6aa98f", [0, 0, -0.02], [0.62, 0.66, 0.42], parcel);
  ball("#8cc4ac", [0, 0.28, 0.18], [0.54, 0.28, 0.3], parcel);
  const letter = block("#fff0ca", [0.22, 0.32, -0.28], [0.44, 0.34, 0.06], parcel);
  letter.rotation.z = -0.2;
  const carrot = cone("#f28a3c", [-0.35, 0.42, -0.1], [0.12, 0.5, 0.12], parcel);
  carrot.rotation.z = 0.5;
  ball("#5eb369", [-0.53, 0.68, -0.1], [0.12, 0.16, 0.1], parcel);
  const strap = block("#5b9580", [0, 1.85, 0.52], [0.12, 1.2, 0.06]);
  strap.rotation.z = -0.65;
  const limbs = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.66, 1.99, 0);
    k.body.add(arm);
    ball("#f8f5ee", [side * 0.05, -0.26, 0], [0.24, 0.4, 0.25], arm);
    ball("#f4b6bd", [side * 0.05, -0.62, 0.05], [0.2, 0.2, 0.2], arm);
    const leg = new THREE.Group();
    leg.position.set(side * 0.31, 0.98, 0);
    k.body.add(leg);
    ring("#f0ece2", [0, -0.24, 0], [0.23, 0.48, 0.23], leg);
    ball("#f8f5ee", [0, -0.62, 0.16], [0.32, 0.24, 0.46], leg);
    ball("#f4b6bd", [0, -0.6, 0.38], [0.18, 0.13, 0.16], leg);
    limbs.push({ arm, leg, side });
  }
  return { body: k.body, parcel, limbs, characterId: "rabbit" };
}

export function createCharacter(id) {
  const kit = createKit();
  if (id === "sasin") return buildSasin(kit);
  if (id === "rabbit") return buildRabbit(kit);
  return buildSanta(kit);
}

function disposeObject(object) {
  if (!object) return;
  object.traverse?.((node) => {
    node.geometry?.dispose?.();
    if (node.material) {
      const list = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of list) {
        material.map?.dispose?.();
        material.dispose?.();
      }
    }
  });
}

export function createCharacterPreview(canvas) {
  let renderer,
    scene,
    camera,
    root,
    rafId = null,
    running = false,
    startedAt = 0,
    currentId = null;

  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    renderer.setSize(96, 96, false);
    scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight("#dbeaff", "#647493", 2.8));
    const light = new THREE.DirectionalLight("#fff5eb", 3.4);
    light.position.set(-3, 8, 6);
    scene.add(light);
    camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
    camera.position.set(0, 2.7, 10.2);
    camera.lookAt(0, 2.15, 0);
    root = new THREE.Group();
    scene.add(root);
  } catch {
    renderer = null;
  }

  function clearRoot() {
    if (!root) return;
    while (root.children.length) {
      const child = root.children.pop();
      disposeObject(child);
    }
  }

  function renderFrame(now) {
    if (!renderer || !canvas.isConnected) return;
    if (!startedAt) startedAt = now;
    const t = (now - startedAt) / 1000;
    root.rotation.y = Math.sin(t * 0.9) * 0.55;
    renderer.render(scene, camera);
  }

  function loop(now) {
    if (!running) return;
    renderFrame(now);
    rafId = requestAnimationFrame(loop);
  }

  function setCharacter(id) {
    if (!renderer) return;
    currentId = isCharacterId(id) ? id : DEFAULT_CHARACTER_ID;
    clearRoot();
    const { body } = createCharacter(currentId);
    root.add(body);
    renderFrame(performance.now());
  }

  return {
    available: Boolean(renderer),
    setCharacter,
    start() {
      if (!renderer) return;
      running = true;
      startedAt = 0;
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(loop);
    },
    stop() {
      running = false;
      cancelAnimationFrame(rafId);
    },
    dispose() {
      running = false;
      cancelAnimationFrame(rafId);
      clearRoot();
      renderer?.dispose();
      renderer = null;
    },
  };
}
