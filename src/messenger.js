import * as THREE from "three";
import { MercatorCoordinate } from "maplibre-gl";
import { angleDifference } from "./journey.js";

export function createMessengerLayer(getFrame, reducedMotion) {
  let renderer, scene, camera, courier, body, limbs, parcel, shadow;
  let heading = 0,
    time = 0,
    lastNow = 0,
    renderedFrames = 0;
  const localMatrix = new THREE.Matrix4();
  const rotation = new THREE.Matrix4().makeRotationX(Math.PI / 2);
  const projection = new THREE.Matrix4();
  let screenHeight = 0;
  return {
    id: "messenger-3d",
    type: "custom",
    renderingMode: "3d",
    onAdd(map, gl) {
      this.map = map;
      scene = new THREE.Scene();
      camera = new THREE.Camera();
      scene.add(new THREE.HemisphereLight("#dbeaff", "#647493", 2.8));
      const light = new THREE.DirectionalLight("#fff5eb", 3.4);
      light.position.set(-3, 8, 6);
      scene.add(light);
      renderer = new THREE.WebGLRenderer({
        canvas: map.getCanvas(),
        context: gl,
        antialias: true,
      });
      renderer.autoClear = false;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.25;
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
      function mesh(geometry, color, p, scale, parent = body) {
        const m = new THREE.Mesh(geometry, mat(color));
        m.position.set(...p);
        m.scale.set(...scale);
        parent.add(m);
        return m;
      }
      const ball = (color, p, scale, parent) =>
        mesh(sphere, color, p, scale, parent);
      const block = (color, p, scale, parent) =>
        mesh(box, color, p, scale, parent);
      const ring = (color, p, scale, parent) =>
        mesh(cylinder, color, p, scale, parent);
      courier = new THREE.Group();
      scene.add(courier);
      body = new THREE.Group();
      courier.add(body);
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
        ball("#242b37", [side * 0.29, 2.86, 0.744], [0.115, 0.15, 0.065]);
        ball(
          "#ffffff",
          [side * 0.29 - 0.025, 2.91, 0.797],
          [0.035, 0.045, 0.017],
        );
        ball("#f09a94", [side * 0.51, 2.57, 0.7], [0.15, 0.09, 0.035]);
      }
      ball("#ffbc9e", [0, 2.65, 0.82], [0.12, 0.11, 0.1]);
      const smile = mesh(
        new THREE.TorusGeometry(0.14, 0.025, 6, 12, Math.PI),
        "#a36861",
        [0, 2.48, 0.77],
        [1, 1, 1],
      );
      smile.rotation.z = Math.PI;
      for (let i = -2; i <= 2; i++)
        ball(
          "#fff5e6",
          [i * 0.19, 2.24 + Math.abs(i) * 0.045, 0.55],
          [0.22, 0.2, 0.15],
        );
      // Soft beanie silhouette: no external model, texture or image.
      ball("#ed4050", [0, 3.42, -0.02], [0.84, 0.56, 0.75]);
      const hat = new THREE.Group();
      hat.position.set(0.22, 3.6, -0.04);
      hat.rotation.z = -0.48;
      body.add(hat);
      mesh(
        new THREE.ConeGeometry(0.48, 0.95, 16),
        "#ed4050",
        [0, 0.25, 0],
        [1, 1, 1],
        hat,
      );
      ball("#fff7e9", [0.05, 0.76, 0], [0.23, 0.23, 0.23], hat);
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        ball(
          "#fff6e8",
          [Math.cos(a) * 0.78, 3.31, Math.sin(a) * 0.64],
          [0.18, 0.17, 0.16],
        );
      }
      parcel = new THREE.Group();
      parcel.position.set(0, 1.85, -0.7);
      body.add(parcel);
      ball("#25835c", [0, 0, -0.05], [0.72, 0.76, 0.45], parcel);
      ball("#3fa573", [0.05, 0.64, -0.02], [0.26, 0.25, 0.23], parcel);
      ring("#e2b754", [0, 0.42, 0], [0.54, 0.1, 0.33], parcel);
      const letter = block(
        "#fff0ca",
        [0.4, 0.53, -0.14],
        [0.48, 0.55, 0.07],
        parcel,
      );
      letter.rotation.z = -0.2;
      const stripe = block(
        "#dc635d",
        [0.42, 0.6, -0.19],
        [0.25, 0.05, 0.02],
        parcel,
      );
      stripe.rotation.z = -0.2;
      const strap = block("#d9b255", [0, 1.85, 0.51], [0.13, 1.2, 0.06]);
      strap.rotation.z = -0.65;
      limbs = [];
      for (const side of [-1, 1]) {
        const arm = new THREE.Group();
        arm.position.set(side * 0.64, 1.99, 0);
        body.add(arm);
        ball("#e83e4b", [side * 0.05, -0.26, 0], [0.24, 0.39, 0.25], arm);
        ring("#fff5e8", [side * 0.05, -0.51, 0], [0.235, 0.15, 0.235], arm);
        ball("#fff7e9", [side * 0.05, -0.69, 0.04], [0.245, 0.25, 0.25], arm);
        const leg = new THREE.Group();
        leg.position.set(side * 0.31, 0.98, 0);
        body.add(leg);
        ring("#dc3344", [0, -0.24, 0], [0.225, 0.48, 0.225], leg);
        ball("#222d3c", [0, -0.64, 0.12], [0.29, 0.25, 0.4], leg);
        limbs.push({ arm, leg, side });
      }
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 64;
      const ctx = canvas.getContext("2d");
      const gradient = ctx.createRadialGradient(32, 32, 3, 32, 32, 31);
      gradient.addColorStop(0, "#00000088");
      gradient.addColorStop(0.5, "#00000044");
      gradient.addColorStop(1, "#00000000");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 64, 64);
      const texture = new THREE.CanvasTexture(canvas);
      shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(3.1, 2.4),
        new THREE.MeshBasicMaterial({
          map: texture,
          transparent: true,
          depthWrite: false,
        }),
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.025;
      courier.add(shadow);
      heading = getFrame().position.bearing;
    },
    render(gl, args) {
      const now = performance.now();
      const dt = lastNow ? Math.min((now - lastNow) / 1000, 0.1) : 0;
      lastNow = now;
      time += dt;
      const { position, state, scrubbing } = getFrame();
      heading +=
        angleDifference(heading, position.bearing) * (1 - Math.exp(-dt * 12));
      courier.rotation.y = Math.PI - (heading * Math.PI) / 180;
      const moving = state === "running" && !scrubbing;
      body.position.y = reducedMotion
        ? 0
        : moving
          ? Math.abs(Math.sin(time * 11.5)) * 0.16
          : Math.sin(time * 2.4) * 0.035;
      body.rotation.x = moving && !reducedMotion ? 0.12 : 0;
      limbs.forEach(({ arm, leg, side }) => {
        const swing =
          moving && !reducedMotion ? Math.sin(time * 11.5) * 0.72 * side : 0;
        arm.rotation.x = -swing;
        leg.rotation.x = swing;
        if (state === "arrived") arm.rotation.x = -1.1;
      });
      parcel.rotation.x =
        moving && !reducedMotion ? Math.sin(time * 11.5) * 0.04 : 0;
      const coordinate = MercatorCoordinate.fromLngLat(
        position.coordinate,
        0.1,
      );
      const scale = coordinate.meterInMercatorCoordinateUnits() * 5.8;
      localMatrix
        .makeTranslation(coordinate.x, coordinate.y, coordinate.z)
        .scale(new THREE.Vector3(scale, -scale, scale))
        .multiply(rotation);
      projection.fromArray(args.defaultProjectionData.mainMatrix);
      camera.projectionMatrix.copy(projection).multiply(localMatrix);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      renderer.resetState();
      renderer.render(scene, camera);
      renderer.resetState();
      renderedFrames++;
      const foot = new THREE.Vector3(0, 0, 0).applyMatrix4(
        camera.projectionMatrix,
      );
      const head = new THREE.Vector3(0, 4.7, 0).applyMatrix4(
        camera.projectionMatrix,
      );
      screenHeight =
        (Math.abs(head.y - foot.y) * this.map.getContainer().clientHeight) / 2;
    },
    get diagnostics() {
      return {
        characterFrames: renderedFrames,
        characterHeight: Math.round(screenHeight),
        characterCalls: renderer?.info.render.calls || 0,
      };
    },
    onRemove() {
      const geometries = new Set(),
        materials = new Set();
      scene?.traverse((o) => {
        if (o.geometry) geometries.add(o.geometry);
        if (o.material) materials.add(o.material);
      });
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => {
        m.map?.dispose();
        m.dispose();
      });
      renderer?.dispose();
    },
  };
}
