import * as THREE from "three";
import { MercatorCoordinate } from "maplibre-gl";
import { angleDifference } from "./journey.js";
import { createCharacter, isCharacterId } from "./characters.js";
import { DEFAULT_CHARACTER_ID } from "./payload.js";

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

export function createMessengerLayer(
  getFrame,
  reducedMotion,
  initialCharacter = DEFAULT_CHARACTER_ID,
  scaleBoost = 1,
) {
  let scaleMultiplier =
    Number.isFinite(scaleBoost) && scaleBoost > 0 ? scaleBoost : 1;
  let renderer, scene, camera, courier, body, parcel, shadow;
  let limbs = [];
  let characterId = isCharacterId(initialCharacter)
    ? initialCharacter
    : DEFAULT_CHARACTER_ID;
  let heading = 0,
    time = 0,
    lastNow = 0,
    renderedFrames = 0;
  const localMatrix = new THREE.Matrix4();
  const rotation = new THREE.Matrix4().makeRotationX(Math.PI / 2);
  const projection = new THREE.Matrix4();
  let screenHeight = 0;

  function mountCharacter(id) {
    const nextId = isCharacterId(id) ? id : DEFAULT_CHARACTER_ID;
    if (body) {
      courier.remove(body);
      disposeObject(body);
    }
    const built = createCharacter(nextId);
    characterId = built.characterId;
    body = built.body;
    parcel = built.parcel;
    limbs = built.limbs;
    courier.add(body);
  }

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
      courier = new THREE.Group();
      scene.add(courier);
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
      mountCharacter(characterId);
      heading = getFrame().position.bearing;
    },
    setCharacter(id) {
      if (!courier) {
        characterId = isCharacterId(id) ? id : DEFAULT_CHARACTER_ID;
        return;
      }
      mountCharacter(id);
    },
    setScale(boost) {
      if (Number.isFinite(boost) && boost > 0) scaleMultiplier = boost;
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
      const bounce = moving && !reducedMotion ? Math.abs(Math.sin(time * 11.5)) : 0;
      body.position.y = reducedMotion
        ? 0
        : moving
          ? bounce * 0.18
          : Math.sin(time * 2.4) * 0.035;
      body.rotation.x = moving && !reducedMotion ? 0.12 : 0;
      body.rotation.z =
        moving && !reducedMotion ? Math.sin(time * 11.5) * 0.035 : 0;
      shadow.scale.setScalar(moving && !reducedMotion ? 1 - bounce * 0.22 : 1);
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
      const scale =
        coordinate.meterInMercatorCoordinateUnits() * 5.8 * scaleMultiplier;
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
        character: characterId,
      };
    },
    onRemove() {
      disposeObject(scene);
      renderer?.dispose();
    },
  };
}
