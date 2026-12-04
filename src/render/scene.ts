import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  DATA_DISKS,
  DISK_PITCH_IN,
  DISK_RADIUS_IN,
  DISK_THICKNESS_IN,
} from "../sim/constants";
import { formatAddress, recordSlot } from "../sim/address";
import type { ArmPose } from "../sim/access";
import type { PoseName, ViewState } from "../sim/view";

/** World units are inches. Spindle is left of center so the arm has room. */
const SPINDLE_X = -6;
const STACK_Y = 38;
const WAY_X = 16.2;

export function diskCenterY(index: number): number {
  const mid = (DATA_DISKS - 1) / 2;
  return STACK_Y + (mid - index) * DISK_PITCH_IN;
}

interface Pose {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
}

const POSES: Record<PoseName, Pose> = {
  establish: pose(72, 46, 158, -4, 32, 0, 26),
  quarter: pose(48, 58, 102, -10, 38, 0, 28),
  stack: pose(22, 54, 48, -10, 42, 0, 30),
  gap: pose(20, diskCenterY(24) + DISK_PITCH_IN / 2, 28, SPINDLE_X, diskCenterY(24) + DISK_PITCH_IN / 2, -1, 30),
  work: pose(34, 50, 64, -4, 38, 0, 28),
  workB: pose(26, 46, 56, -8, 36, 0, 28),
  pullback: pose(40, 62, 108, -8, 40, 0, 26),
  payoff: pose(22, 68, 118, -10, 42, 0, 24),
};

function pose(px: number, py: number, pz: number, tx: number, ty: number, tz: number, fov: number): Pose {
  return {
    position: new THREE.Vector3(px, py, pz),
    target: new THREE.Vector3(tx, ty, tz),
    fov,
  };
}

function paintMaterial(color: number, roughness = 0.55): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness: 0.14,
    clearcoat: 0.22,
    clearcoatRoughness: 0.45,
    side: THREE.DoubleSide,
  });
}

function metal(color: number, roughness: number, metalness = 0.86): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness,
    clearcoat: 0.08,
    clearcoatRoughness: 0.3,
  });
}

function hash(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function platterTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const size = 2048;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("canvas 2d unavailable");
  const image = ctx.createImageData(size, size);
  const data = image.data;
  const cx = (size - 1) / 2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = x - cx;
      const dy = y - cx;
      const r = Math.hypot(dx, dy) / cx;
      const i = (y * size + x) * 4;
      if (r > 1) {
        data[i + 3] = 0;
        continue;
      }
      const n = hash(x, y);
      let red: number;
      let green: number;
      let blue: number;
      if (r < 0.175) {
        const ang = Math.atan2(dy, dx);
        const brush = 0.65 + 0.35 * Math.sin(ang * 48);
        const bolt = boltDark(r, ang);
        const v = (156 + brush * 22 + n * 12) * bolt;
        red = v;
        green = v + 3;
        blue = v + 8;
      } else {
        const inBand = r > 0.545 && r < 0.965;
        const groove = inBand ? Math.pow(0.5 + 0.5 * Math.sin(r * 860), 2) : 0.55 + 0.45 * Math.sin(r * 90);
        const ang = Math.atan2(dy, dx);
        const sector = 0.5 + 0.5 * Math.cos(ang * 5);
        const base = 74 + groove * 34 + n * 18 + sector * 5;
        red = base + 36;
        green = base + 4;
        blue = base - 18;
        if (r > 0.975) {
          red = 168;
          green = 164;
          blue = 156;
        }
      }
      data[i] = clamp255(red);
      data[i + 1] = clamp255(green);
      data[i + 2] = clamp255(blue);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

function boltDark(r: number, ang: number): number {
  if (r < 0.07 || r > 0.15) return 1;
  for (let k = 0; k < 6; k += 1) {
    const a = (k / 6) * Math.PI * 2;
    const dx = r * Math.cos(ang) - 0.11 * Math.cos(a);
    const dy = r * Math.sin(ang) - 0.11 * Math.sin(a);
    if (dx * dx + dy * dy < 0.0009) return 0.45;
  }
  return 1;
}

function clamp255(v: number): number {
  return Math.max(0, Math.min(255, v));
}

function makeAddressTexture(): { texture: THREE.CanvasTexture; paint: (text: string, hot: boolean) => void } {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 180;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas 2d unavailable");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  let last = "";
  const paint = (text: string, hot: boolean) => {
    const key = `${text}:${hot ? 1 : 0}`;
    if (key === last) return;
    last = key;
    ctx.fillStyle = "#1a120c";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#3a2418";
    for (let i = 0; i < 5; i += 1) {
      ctx.fillRect(28 + i * 120, 28, 100, 124);
    }
    ctx.font = "700 92px Georgia, 'Times New Roman', serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = hot ? "#ffb15e" : "#e7c49a";
    for (let i = 0; i < 5; i += 1) {
      ctx.fillText(text[i] ?? "0", 78 + i * 120, 96);
    }
    texture.needsUpdate = true;
  };
  paint("00000", false);
  return { texture, paint };
}

function box(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  cast = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export interface MachineView {
  resize(width: number, height: number, pixelRatio: number): void;
  apply(state: ViewState, square: boolean): void;
  render(): void;
  setOrbitEnabled(enabled: boolean): void;
  dispose(): void;
}

export function createView(canvas: HTMLCanvasElement, options?: { fast?: boolean }): MachineView {
  const fast = options?.fast ?? false;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !fast,
    alpha: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: true,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = !fast;
  renderer.shadowMap.type = fast ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x101216, 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x101216);
  scene.fog = new THREE.Fog(0x101216, 90, 230);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.28;

  const camera = new THREE.PerspectiveCamera(28, 1, 0.25, 800);

  const hemi = new THREE.HemisphereLight(0xd5e2f2, 0x2a241c, 0.55);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfff4e4, 1.85);
  key.position.set(48, 86, 36);
  key.castShadow = true;
  key.shadow.mapSize.set(fast ? 1024 : 2048, fast ? 1024 : 2048);
  key.shadow.camera.near = 20;
  key.shadow.camera.far = 220;
  key.shadow.camera.left = -55;
  key.shadow.camera.right = 55;
  key.shadow.camera.top = 55;
  key.shadow.camera.bottom = -55;
  key.shadow.bias = -0.00025;
  key.shadow.normalBias = 0.04;
  key.target.position.set(SPINDLE_X, STACK_Y, 0);
  scene.add(key, key.target);

  const rim = new THREE.DirectionalLight(0xb7d0ff, 1.35);
  rim.position.set(-40, 48, -28);
  scene.add(rim);

  const practical = new THREE.PointLight(0xffc48a, 36, 70, 2);
  practical.position.set(SPINDLE_X + 2, 58, 6);
  scene.add(practical);

  const fill = new THREE.PointLight(0xd6e4ff, 18, 80, 2);
  fill.position.set(20, 30, 40);
  scene.add(fill);

  buildRoom(scene);
  const door = buildCabinet(scene);
  const rotor = buildStack(scene, renderer);
  const arm = buildArm(scene);
  const address = buildAddressPanel(scene);
  const notches = buildNotches(rotor);
  const ring = buildRing(scene);

  const blur = { value: 0.12 };
  arm.blur = blur;

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1280, 720), 0.12, 0.4, 0.94);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let orbitEnabled = false;
  let orbitTheta = 0.55;
  let orbitPhi = 1.08;
  let orbitRadius = 72;
  const orbitTarget = new THREE.Vector3(-2, 38, 0);
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let lastSpin = 0;
  let haveSpin = false;

  canvas.addEventListener("pointerdown", (event) => {
    if (!orbitEnabled) return;
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointerup", () => {
    dragging = false;
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!dragging || !orbitEnabled) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    orbitTheta -= dx * 0.005;
    orbitPhi = Math.min(1.45, Math.max(0.35, orbitPhi + dy * 0.004));
  });
  canvas.addEventListener(
    "wheel",
    (event) => {
      if (!orbitEnabled) return;
      event.preventDefault();
      orbitRadius = Math.min(140, Math.max(28, orbitRadius + event.deltaY * 0.04));
    },
    { passive: false },
  );

  function applyCamera(state: ViewState, square: boolean): void {
    if (!state.camera) {
      const sinPhi = Math.sin(orbitPhi);
      camera.position.set(
        orbitTarget.x + orbitRadius * sinPhi * Math.sin(orbitTheta),
        orbitTarget.y + orbitRadius * Math.cos(orbitPhi),
        orbitTarget.z + orbitRadius * sinPhi * Math.cos(orbitTheta),
      );
      camera.lookAt(orbitTarget);
      camera.fov = square ? 32 : 28;
      camera.updateProjectionMatrix();
      return;
    }
    const a = POSES[state.camera.from];
    const b = POSES[state.camera.to];
    const u = state.camera.u;
    const pos = a.position.clone().lerp(b.position, u);
    const target = a.target.clone().lerp(b.target, u);
    if (square) {
      const offset = pos.clone().sub(target).multiplyScalar(1.42);
      offset.y += 8;
      pos.copy(target).add(offset);
      target.x += 5;
      target.y += 6;
    }
    camera.position.copy(pos);
    camera.lookAt(target);
    camera.fov = a.fov + (b.fov - a.fov) * u;
    camera.updateProjectionMatrix();
  }

  return {
    resize(width, height, pixelRatio) {
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
      if (fast) bloom.setSize(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2)));
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
    },
    apply(state, square) {
      const dSpin = haveSpin ? Math.abs(state.spin - lastSpin) : 0;
      lastSpin = state.spin;
      haveSpin = true;
      blur.value = Math.min(0.42, dSpin * 0.55);
      rotor.rotation.y = state.spin;
      door.rotation.y = -state.door * 1.85;
      placeArm(arm, state.arm);
      const y = diskCenterY(state.arm.disk);
      ring.position.y = y;
      const hot = state.arm.phase === "transfer" || state.arm.phase === "rotate";
      ring.material.opacity = state.arm.phase === "hold" ? 0.25 : 0.9;
      const showNotches = dSpin < 0.55;
      const slot = recordSlot(state.address.record);
      for (let i = 0; i < notches.length; i += 1) {
        const notch = notches[i];
        notch.visible = showNotches;
        notch.position.y = y;
        const mat = notch.material as THREE.MeshStandardMaterial;
        const active = hot && i === slot;
        mat.emissive.set(active ? 0xffb15a : 0x8a8178);
        mat.emissiveIntensity = active ? 2.4 : 0.35;
      }
      address.paint(formatAddress(state.address), state.arm.phase === "transfer");
      applyCamera(state, square);
    },
    render() {
      if (fast) renderer.render(scene, camera);
      else composer.render();
    },
    setOrbitEnabled(enabled) {
      orbitEnabled = enabled;
      canvas.style.cursor = enabled ? "grab" : "default";
    },
    dispose() {
      composer.dispose();
      renderer.dispose();
      pmrem.dispose();
    },
  };
}

function buildRoom(scene: THREE.Scene): void {
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(120, 64),
    new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.92, metalness: 0.04 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const grd = ctx.createRadialGradient(128, 128, 16, 128, 128, 122);
  grd.addColorStop(0, "rgba(0,0,0,0.55)");
  grd.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 256, 256);
  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(78, 58),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(canvas),
      transparent: true,
      depthWrite: false,
    }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.set(-2, 0.03, 2);
  scene.add(blob);
}

function buildCabinet(scene: THREE.Scene): THREE.Group {
  const paint = paintMaterial(0xb4bcc4, 0.48);
  const dark = paintMaterial(0x3e474f, 0.62);
  const interior = new THREE.MeshStandardMaterial({
    color: 0x1a1f24,
    roughness: 0.9,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const root = new THREE.Group();
  scene.add(root);

  box(root, 64, 3.2, 33, 0, 1.6, 0, dark);
  box(root, 60, 63.2, 0.7, 0, 36, -14.5, paint);
  box(root, 0.7, 63.2, 29, -30, 36, 0, paint);
  box(root, 0.7, 63.2, 29, 30, 36, 0, paint);
  box(root, 60, 0.8, 29, 0, 67.6, 0, paint);
  box(root, 58.6, 0.5, 28, 0, 4.4, 0, interior, false);
  box(root, 58.6, 62, 0.4, 0, 36, -13.9, interior, false);

  // Reveal line and a row of vents, the sort of seam a 1950s cabinet actually has.
  box(root, 60.2, 0.35, 29.2, 0, 8.2, 0, dark, false);
  for (let i = 0; i < 7; i += 1) {
    box(root, 0.35, 0.55, 8, 30.2, 12 + i * 1.15, -2, dark, false);
  }

  const hinge = new THREE.Group();
  hinge.position.set(-30, 36, 14.5);
  root.add(hinge);
  const doorMat = paintMaterial(0xb7bfc6, 0.42);
  box(hinge, 59.2, 58.6, 0.72, 29.8, 0, 0.36, doorMat);
  box(hinge, 52, 46, 0.28, 31, 1.5, 0.8, paintMaterial(0xa6aeb6, 0.5), false);
  const handle = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.28, 6.5, 4, 8),
    metal(0xd5dbe0, 0.28, 0.7),
  );
  handle.position.set(55.2, 0, 1.15);
  handle.castShadow = true;
  hinge.add(handle);
  for (const y of [-22, 0, 22]) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 3.2, 10), metal(0x8d959c, 0.35));
    barrel.position.set(0.2, y, 0.2);
    hinge.add(barrel);
  }

  const plate = nameplate();
  const plateMesh = new THREE.Mesh(new THREE.PlaneGeometry(14, 6.2), new THREE.MeshBasicMaterial({ map: plate }));
  plateMesh.position.set(30, 8, 1.15);
  hinge.add(plateMesh);

  // Bearing and motor, static, so the stack reads as a machine and not a floating prop.
  const housing = metal(0x8a9298, 0.38);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, 5.2, 28), housing);
  cap.position.set(SPINDLE_X, 52.2, 0);
  cap.castShadow = true;
  root.add(cap);
  const motor = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.6, 9.5, 32), paintMaterial(0x4a5258, 0.6));
  motor.position.set(SPINDLE_X, 22.2, 0);
  motor.castShadow = true;
  motor.receiveShadow = true;
  root.add(motor);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9, 1.2, 32), dark);
  base.position.set(SPINDLE_X, 16.6, 0);
  base.receiveShadow = true;
  root.add(base);

  return hinge;
}

function nameplate(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 220;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas 2d unavailable");
  ctx.fillStyle = "#1c2228";
  ctx.fillRect(0, 0, 512, 220);
  ctx.strokeStyle = "#8d979f";
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 204);
  ctx.fillStyle = "#f3efe6";
  ctx.textAlign = "center";
  ctx.font = "600 42px Georgia, 'Times New Roman', serif";
  ctx.fillText("IBM", 256, 68);
  ctx.font = "600 78px Georgia, 'Times New Roman', serif";
  ctx.fillText("350", 256, 142);
  ctx.font = "500 28px Georgia, 'Times New Roman', serif";
  ctx.fillStyle = "#d7d2c6";
  ctx.fillText("DISK STORAGE", 256, 184);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface ArmRig {
  carriage: THREE.Group;
  upper: THREE.Mesh;
  lower: THREE.Mesh;
  upperShoulder: THREE.Mesh;
  lowerShoulder: THREE.Mesh;
  upperHead: THREE.Mesh;
  lowerHead: THREE.Mesh;
  upperMat: THREE.MeshStandardMaterial;
  lowerMat: THREE.MeshStandardMaterial;
  blur: { value: number };
}

function buildStack(scene: THREE.Scene, renderer: THREE.WebGLRenderer): THREE.Group {
  const rotor = new THREE.Group();
  rotor.position.set(SPINDLE_X, 0, 0);
  scene.add(rotor);

  const map = platterTexture(renderer);
  const blurUniform = { value: 0.12 };
  const oxide = new THREE.MeshPhysicalMaterial({
    map,
    color: 0xffffff,
    metalness: 0.22,
    roughness: 0.58,
    clearcoat: 0.18,
    clearcoatRoughness: 0.5,
  });
  oxide.customProgramCacheKey = () => "platter-blur";
  oxide.onBeforeCompile = (shader) => {
    shader.uniforms.uSpinBlur = blurUniform;
    shader.fragmentShader = shader.fragmentShader.replace(
      "void main() {",
      "uniform float uSpinBlur;\nvoid main() {",
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
        #ifdef USE_MAP
          vec2 dUv = vMapUv - vec2(0.5);
          vec4 sampledDiffuseColor = texture2D(map, vMapUv);
          float ca = cos(uSpinBlur);
          float sa = sin(uSpinBlur);
          sampledDiffuseColor += texture2D(map, mat2(ca, -sa, sa, ca) * dUv + vec2(0.5));
          float cb = cos(-uSpinBlur);
          float sb = sin(-uSpinBlur);
          sampledDiffuseColor += texture2D(map, mat2(cb, -sb, sb, cb) * dUv + vec2(0.5));
          sampledDiffuseColor /= 3.0;
          diffuseColor *= sampledDiffuseColor;
        #endif
      `,
    );
  };

  const topGeo = new THREE.CircleGeometry(DISK_RADIUS_IN - 0.02, 80);
  topGeo.rotateX(-Math.PI / 2);
  const bottomGeo = new THREE.CircleGeometry(DISK_RADIUS_IN - 0.02, 80);
  bottomGeo.rotateX(Math.PI / 2);
  const tops = new THREE.InstancedMesh(topGeo, oxide, DATA_DISKS);
  const bottoms = new THREE.InstancedMesh(bottomGeo, oxide, DATA_DISKS);
  tops.frustumCulled = false;
  bottoms.frustumCulled = false;
  tops.receiveShadow = true;
  bottoms.receiveShadow = true;

  const rimGeo = new THREE.CylinderGeometry(DISK_RADIUS_IN, DISK_RADIUS_IN, DISK_THICKNESS_IN, 64, 1, true);
  const rimMat = metal(0x6e675f, 0.46, 0.62);
  const rims = new THREE.InstancedMesh(rimGeo, rimMat, DATA_DISKS);
  rims.frustumCulled = false;
  rims.castShadow = false;

  const dummyMat = metal(0x8b939a, 0.38, 0.72);
  const dummyGeo = new THREE.CylinderGeometry(DISK_RADIUS_IN - 0.85, DISK_RADIUS_IN - 0.85, DISK_THICKNESS_IN, 64);

  const spacerGeo = new THREE.CylinderGeometry(2.45, 2.45, DISK_PITCH_IN - DISK_THICKNESS_IN, 28);
  const spacers = new THREE.InstancedMesh(spacerGeo, metal(0xb7c0c6, 0.34, 0.82), DATA_DISKS + 1);
  spacers.frustumCulled = false;

  const m = new THREE.Object3D();
  for (let i = 0; i < DATA_DISKS; i += 1) {
    const y = diskCenterY(i);
    m.position.set(0, y + DISK_THICKNESS_IN / 2, 0);
    m.rotation.set(0, 0, 0);
    m.scale.set(1, 1, 1);
    m.updateMatrix();
    tops.setMatrixAt(i, m.matrix);
    m.position.set(0, y - DISK_THICKNESS_IN / 2, 0);
    m.updateMatrix();
    bottoms.setMatrixAt(i, m.matrix);
    m.position.set(0, y, 0);
    m.updateMatrix();
    rims.setMatrixAt(i, m.matrix);
  }
  for (let i = -1; i < DATA_DISKS; i += 1) {
    const y = (diskCenterY(i) + diskCenterY(i + 1)) / 2;
    m.position.set(0, y, 0);
    m.updateMatrix();
    spacers.setMatrixAt(i + 1, m.matrix);
  }
  rotor.add(tops, bottoms, rims, spacers);

  for (const index of [-1, DATA_DISKS]) {
    const dummy = new THREE.Mesh(dummyGeo, dummyMat);
    dummy.position.y = diskCenterY(index);
    rotor.add(dummy);
  }

  const spindle = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.15, 26, 24),
    metal(0xdfe4e8, 0.26, 0.9),
  );
  spindle.position.y = STACK_Y;
  rotor.add(spindle);

  // Stash the uniform where apply() can reach it via the arm rig's shared object.
  rotor.userData.blur = blurUniform;
  return rotor;
}

function buildNotches(rotor: THREE.Group): THREE.Mesh[] {
  const notches: THREE.Mesh[] = [];
  const radius = DISK_RADIUS_IN + 0.02;
  for (let i = 0; i < 5; i += 1) {
    const mark = (i / 5) * Math.PI * 2;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.16, 0.22),
      new THREE.MeshStandardMaterial({
        color: 0x2a241e,
        emissive: 0x8a8178,
        emissiveIntensity: 0.35,
        roughness: 0.4,
        metalness: 0.4,
      }),
    );
    mesh.position.set(Math.cos(mark) * radius, diskCenterY(25), Math.sin(mark) * radius);
    mesh.lookAt(SPINDLE_X, mesh.position.y, 0);
    rotor.add(mesh);
    notches.push(mesh);
  }
  return notches;
}

function buildRing(scene: THREE.Scene): THREE.Mesh<THREE.TorusGeometry, THREE.MeshStandardMaterial> {
  const material = new THREE.MeshStandardMaterial({
    color: 0x1a120c,
    emissive: 0xffb15a,
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.45,
    roughness: 0.4,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(DISK_RADIUS_IN + 0.12, 0.028, 8, 90), material);
  ring.rotation.x = Math.PI / 2;
  ring.position.set(SPINDLE_X, STACK_Y, 0);
  scene.add(ring);
  return ring;
}

function buildAddressPanel(scene: THREE.Scene): { paint: (text: string, hot: boolean) => void } {
  const made = makeAddressTexture();
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(8.2, 2.3),
    new THREE.MeshBasicMaterial({ map: made.texture }),
  );
  panel.position.set(18.5, 20.5, 8);
  scene.add(panel);
  const bezel = new THREE.Mesh(
    new THREE.BoxGeometry(8.8, 2.9, 0.25),
    paintMaterial(0x2a3036, 0.5),
  );
  bezel.position.set(18.5, 20.5, 7.8);
  scene.add(bezel);
  return made;
}

function buildArm(scene: THREE.Scene): ArmRig {
  const steel = metal(0x9aa3ab, 0.34, 0.88);
  const way = new THREE.Mesh(new THREE.BoxGeometry(1.35, 30, 1.35), metal(0x6e777e, 0.4, 0.8));
  way.position.set(WAY_X, STACK_Y, 0);
  way.castShadow = true;
  scene.add(way);

  const drive = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.2, 3.2), paintMaterial(0x3a4248, 0.55));
  drive.position.set(WAY_X, 22.4, 0);
  drive.castShadow = true;
  scene.add(drive);

  const carriage = new THREE.Group();
  scene.add(carriage);
  const body = new THREE.Mesh(new THREE.BoxGeometry(3.1, 2.6, 2.6), steel);
  body.castShadow = true;
  carriage.add(body);

  const unit = new THREE.BoxGeometry(1, 1, 1);
  const fingerMat = new THREE.MeshStandardMaterial({
    color: 0xd4b36a,
    metalness: 0.74,
    roughness: 0.32,
    emissive: 0x6a4a16,
    emissiveIntensity: 0.55,
  });
  const upper = new THREE.Mesh(unit, fingerMat);
  const lower = new THREE.Mesh(unit, fingerMat);
  const upperShoulder = new THREE.Mesh(unit, steel);
  const lowerShoulder = new THREE.Mesh(unit, steel);
  upper.castShadow = true;
  lower.castShadow = true;
  upperShoulder.castShadow = true;
  lowerShoulder.castShadow = true;
  scene.add(upper, lower, upperShoulder, lowerShoulder);

  const headMat = () =>
    new THREE.MeshStandardMaterial({
      color: 0xa8844a,
      emissive: 0x000000,
      emissiveIntensity: 1,
      metalness: 0.72,
      roughness: 0.38,
    });
  const upperMat = headMat();
  const lowerMat = headMat();
  const upperHead = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.1, 0.62), upperMat);
  const lowerHead = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.1, 0.62), lowerMat);
  scene.add(upperHead, lowerHead);

  return {
    carriage,
    upper,
    lower,
    upperShoulder,
    lowerShoulder,
    upperHead,
    lowerHead,
    upperMat,
    lowerMat,
    blur: { value: 0 },
  };
}

function placeArm(arm: ArmRig, pose: ArmPose): void {
  const y = diskCenterY(pose.disk);
  const headX = SPINDLE_X + pose.radiusIn;
  const rimX = SPINDLE_X + DISK_RADIUS_IN + 0.15;
  const gap = DISK_THICKNESS_IN / 2 + 0.15;
  const lift = pose.headsLoaded ? 0 : 0.07;
  arm.carriage.position.set(WAY_X, y, 0);

  const upperY = y + gap + lift;
  const lowerY = y - gap - lift;
  arm.lowerShoulder.visible = false;
  if (headX >= rimX - 0.05) {
    placeBar(arm.upperShoulder, WAY_X - 0.6, headX, y, 1.05, 1.45);
    arm.upper.visible = false;
    arm.lower.visible = false;
  } else {
    placeBar(arm.upperShoulder, WAY_X - 0.6, rimX, y, 1.05, 1.45);
    arm.upper.visible = true;
    arm.lower.visible = true;
    placeBar(arm.upper, rimX - 0.08, headX + 0.15, upperY, 0.12, 1.05);
    placeBar(arm.lower, rimX - 0.08, headX + 0.15, lowerY, 0.12, 1.05);
  }
  arm.upperHead.position.set(headX, upperY, 0);
  arm.lowerHead.position.set(headX, lowerY, 0);

  const glow = pose.activeHead === "none" ? 0 : 2.2;
  arm.upperMat.emissive.set(pose.activeHead === "top" ? 0xffb15a : 0x000000);
  arm.lowerMat.emissive.set(pose.activeHead === "bottom" ? 0xffb15a : 0x000000);
  arm.upperMat.emissiveIntensity = glow;
  arm.lowerMat.emissiveIntensity = glow;

  const rotor = arm.carriage.parent?.children.find((child) => child.userData && "blur" in (child.userData as object));
  if (rotor) {
    const uniform = (rotor.userData as { blur: { value: number } }).blur;
    uniform.value = arm.blur.value;
  }
}

function placeBar(mesh: THREE.Mesh, x0: number, x1: number, y: number, thick: number, depth = 0.42): void {
  const len = Math.max(0.2, Math.abs(x1 - x0));
  mesh.scale.set(len, thick, depth);
  mesh.position.set((x0 + x1) / 2, y, 0);
}
