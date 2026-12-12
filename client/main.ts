/** Tactical Frontline 3D — Three.js first-person exploration client. */
import * as THREE from 'three';
import { controls, mergeSelf, playInWorker } from '@moddio/client/browser';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const focus = document.getElementById('focus') as HTMLDivElement;
const startButton = document.getElementById('start') as HTMLButtonElement;
const toast = document.getElementById('toast') as HTMLDivElement;
const playersLabel = document.getElementById('players') as HTMLSpanElement;
const scansLabel = document.getElementById('scans') as HTMLSpanElement;
const fpsLabel = document.getElementById('fps') as HTMLSpanElement;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa9bac0);
scene.fog = new THREE.FogExp2(0xa9bac0, 0.0062);
const camera = new THREE.PerspectiveCamera(76, window.innerWidth / window.innerHeight, 0.08, 180);
camera.rotation.order = 'YXZ';

const hemi = new THREE.HemisphereLight(0xe6f1f1, 0x424c4e, 2.0);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe5c2, 3.0);
sun.position.set(-24, 38, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -62;
sun.shadow.camera.right = 62;
sun.shadow.camera.top = 62;
sun.shadow.camera.bottom = -62;
sun.shadow.bias = -0.00025;
scene.add(sun);

function makeNoiseTexture(base: [number, number, number], spread: number, size = 256): THREE.CanvasTexture {
  const canvasTexture = document.createElement('canvas');
  canvasTexture.width = size;
  canvasTexture.height = size;
  const ctx = canvasTexture.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvasTexture);
  const image = ctx.createImageData(size, size);
  // Texture noise is visual-only; deterministic simulation code never uses random values.
  for (let i = 0; i < image.data.length; i += 4) {
    const n = (Math.random() - 0.5) * spread;
    image.data[i] = Math.max(0, Math.min(255, base[0] + n));
    image.data[i + 1] = Math.max(0, Math.min(255, base[1] + n));
    image.data[i + 2] = Math.max(0, Math.min(255, base[2] + n));
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  ctx.strokeStyle = 'rgba(34,43,45,.18)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 16; i += 1) {
    const x = (i * 47) % size;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo((x + 23) % size, size);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvasTexture);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
  return texture;
}

const groundTexture = makeNoiseTexture([105, 110, 105], 28);
groundTexture.repeat.set(18, 18);
const concreteTexture = makeNoiseTexture([126, 132, 132], 32);
concreteTexture.repeat.set(3, 2);
const asphaltTexture = makeNoiseTexture([62, 69, 70], 30);
asphaltTexture.repeat.set(2, 22);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(120, 120),
  new THREE.MeshStandardMaterial({ map: groundTexture, roughness: 0.98, metalness: 0.02 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const road = new THREE.Mesh(
  new THREE.PlaneGeometry(8, 112),
  new THREE.MeshStandardMaterial({ map: asphaltTexture, roughness: 0.93, metalness: 0.04 }),
);
road.rotation.x = -Math.PI / 2;
road.position.set(0, 0.012, 0);
road.receiveShadow = true;
scene.add(road);

const lineMaterial = new THREE.MeshStandardMaterial({ color: 0xd0c59b, roughness: 0.8 });
for (const x of [-3.55, 3.55]) {
  const line = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.018, 112), lineMaterial);
  line.position.set(x, 0.025, 0);
  scene.add(line);
}
for (let z = -48; z <= 48; z += 8) {
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 3.4), lineMaterial);
  dash.position.set(0, 0.026, z);
  scene.add(dash);
}

const concrete = new THREE.MeshStandardMaterial({ map: concreteTexture, roughness: 0.92, metalness: 0.04 });
const concreteTrim = new THREE.MeshStandardMaterial({ color: 0x5b6667, roughness: 0.82, metalness: 0.16 });
const darkMetal = new THREE.MeshStandardMaterial({ color: 0x323b3e, roughness: 0.5, metalness: 0.72 });
const glass = new THREE.MeshStandardMaterial({ color: 0x4e7881, roughness: 0.22, metalness: 0.28, emissive: 0x10252b, emissiveIntensity: 0.22 });
const doorMaterial = new THREE.MeshStandardMaterial({ color: 0x3d494b, roughness: 0.74, metalness: 0.42 });
const crateMaterial = new THREE.MeshStandardMaterial({ color: 0x777d70, roughness: 0.9, metalness: 0.08 });
const stripeMaterial = new THREE.MeshStandardMaterial({ color: 0xc3a75c, roughness: 0.72, metalness: 0.08 });
const scannableProps: Array<{
  root: THREE.Object3D;
  x: number;
  z: number;
  markedUntil: number;
  materials: Array<{ material: THREE.MeshStandardMaterial; emissive: THREE.Color; intensity: number }>;
}> = [];

function makeBox(x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material, castShadow = true): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function addBuilding(data: { x: number; z: number; w: number; d: number; h: number; name: string; roof: number }): void {
  const wall = makeBox(data.x, data.h / 2, data.z, data.w, data.h, data.d, concrete);
  wall.userData.name = data.name;
  makeBox(data.x, data.h + 0.12, data.z, data.w + 0.35, 0.24, data.d + 0.35, concreteTrim);
  makeBox(data.x, 0.13, data.z + data.d / 2 + 0.015, Math.min(2.3, data.w * 0.22), 2.1, 0.08, doorMaterial);
  const windows = Math.max(2, Math.floor(data.w / 3.8));
  for (let i = 0; i < windows; i += 1) {
    const wx = data.x - data.w / 2 + (i + 1) * data.w / (windows + 1);
    makeBox(wx, Math.min(data.h - 1.4, 2.7), data.z + data.d / 2 + 0.025, 1.0, 0.78, 0.06, glass, false);
    makeBox(wx, Math.min(data.h - 1.4, 2.7), data.z + data.d / 2 + 0.065, 1.08, 0.06, 0.08, concreteTrim, false);
  }
  // Roof ventilation and an access ladder-like facade detail.
  for (let i = -1; i <= 1; i += 1) {
    makeBox(data.x + i * 0.7, data.h + 0.36, data.z - data.d * 0.18, 0.25, 0.28, 0.8, darkMetal, false);
  }
  for (let i = 0; i < 4; i += 1) {
    makeBox(data.x + data.w / 2 + 0.05, 0.55 + i * 0.48, data.z - data.d * 0.28, 0.08, 0.07, 0.9, darkMetal, false);
  }
}

addBuilding({ x: -20, z: -24, w: 15, d: 12, h: 6, name: 'North Workshop', roof: 6 });
addBuilding({ x: 19, z: -23, w: 18, d: 14, h: 8, name: 'Main Hangar', roof: 8 });
addBuilding({ x: -26, z: 18, w: 12, d: 10, h: 5, name: 'Utility Building', roof: 5 });
addBuilding({ x: 26, z: 19, w: 14, d: 12, h: 5, name: 'Field Office', roof: 5 });

// Perimeter barrier and corner supports.
const perimeterMaterial = new THREE.MeshStandardMaterial({ color: 0x667174, roughness: 0.9, metalness: 0.18 });
makeBox(-55, 1.5, 0, 2, 3, 110, perimeterMaterial);
makeBox(55, 1.5, 0, 2, 3, 110, perimeterMaterial);
makeBox(0, 1.5, -55, 110, 3, 2, perimeterMaterial);
makeBox(0, 1.5, 55, 110, 3, 2, perimeterMaterial);
for (const x of [-52, -38, -24, -10, 10, 24, 38, 52]) {
  for (const z of [-52, 52]) makeBox(x, 2.2, z, 0.28, 4.4, 0.28, darkMetal);
}

function registerScannable(root: THREE.Object3D, x: number, z: number): void {
  const materials: Array<{ material: THREE.MeshStandardMaterial; emissive: THREE.Color; intensity: number }> = [];
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const list = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const item of list) {
      if (item instanceof THREE.MeshStandardMaterial) {
        materials.push({ material: item, emissive: item.emissive.clone(), intensity: item.emissiveIntensity });
      }
    }
  });
  scannableProps.push({ root, x, z, markedUntil: 0, materials });
}

function addCrate(x: number, z: number, size = 1.4): void {
  const root = new THREE.Group();
  root.position.set(x, 0, z);
  const body = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), crateMaterial);
  body.position.y = size / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);
  const edge = size * 0.075;
  for (const sign of [-1, 1]) {
    const vertical = new THREE.Mesh(new THREE.BoxGeometry(edge, size + edge, edge), darkMetal);
    vertical.position.set(sign * (size / 2 - edge / 2), size / 2, size / 2 - edge / 2);
    root.add(vertical);
    const cross = new THREE.Mesh(new THREE.BoxGeometry(size + edge, edge, edge), stripeMaterial);
    cross.position.set(0, size * 0.22, sign * (size / 2 - edge / 2));
    root.add(cross);
  }
  scene.add(root);
  registerScannable(root, x, z);
}

function addBarrel(x: number, z: number): void {
  const root = new THREE.Group();
  root.position.set(x, 0, z);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 1.25, 20), new THREE.MeshStandardMaterial({ color: 0x58675e, roughness: 0.58, metalness: 0.38 }));
  body.position.y = 0.625;
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);
  const ringMaterial = new THREE.MeshStandardMaterial({ color: 0x343c3d, roughness: 0.45, metalness: 0.72 });
  for (const y of [0.28, 0.94]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.485, 0.035, 8, 22), ringMaterial);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    root.add(ring);
  }
  scene.add(root);
  registerScannable(root, x, z);
}

for (const item of [
  [-8, 0, 1.4], [-5, 1, 1.4], [8, 10, 1.4], [10, -7, 1.4], [1, 18, 1.5], [15, 18, 1.4],
] as Array<[number, number, number]>) addCrate(item[0], item[1], item[2]);
for (const item of [[-12, -5], [-10, -5], [12, -4]] as Array<[number, number]>) addBarrel(item[0], item[1]);

// Concrete barriers match the server-side collision boxes.
const barrierMaterial = new THREE.MeshStandardMaterial({ color: 0x777f7f, roughness: 0.9, metalness: 0.06 });
for (const x of [-3, 2, 7]) {
  makeBox(x, 0.65, 12, 4, 1.3, 1, barrierMaterial);
  makeBox(x, 1.32, 12, 4.02, 0.08, 1.02, stripeMaterial, false);
}

// Small, non-combat survey beacon in the middle of the yard.
const beacon = new THREE.Group();
beacon.position.set(0, 0, -8);
const beaconBase = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.05, 0.28, 20), darkMetal);
beaconBase.position.y = 0.14;
beacon.add(beaconBase);
const beaconCore = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 2.1, 16), new THREE.MeshStandardMaterial({ color: 0x567b7a, metalness: 0.6, roughness: 0.3, emissive: 0x174a46, emissiveIntensity: 1.2 }));
beaconCore.position.y = 1.22;
beacon.add(beaconCore);
const beaconRing = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.045, 8, 36), new THREE.MeshStandardMaterial({ color: 0x73f2df, metalness: 0.35, roughness: 0.22, emissive: 0x2de4cd, emissiveIntensity: 1.3 }));
beaconRing.rotation.x = Math.PI / 2;
beaconRing.position.y = 1.55;
beacon.add(beaconRing);
scene.add(beacon);
registerScannable(beacon, 0, -8);

// Subtle distant pylons add depth without using external files.
for (const [x, z] of [[-43, -39], [-40, 36], [43, -36], [42, 39]] as Array<[number, number]>) {
  makeBox(x, 3, z, 0.36, 6, 0.36, darkMetal);
  const light = new THREE.PointLight(0x82eadb, 2.5, 8, 2);
  light.position.set(x, 5.5, z);
  scene.add(light);
}

// First-person handheld survey scanner: a compact display tool, not a weapon model.
const scannerRig = new THREE.Group();
const scannerBody = new THREE.Mesh(
  new THREE.BoxGeometry(0.27, 0.22, 0.12),
  new THREE.MeshStandardMaterial({ color: 0x303b40, roughness: 0.42, metalness: 0.62 }),
);
scannerBody.position.set(0, 0, 0);
scannerRig.add(scannerBody);
const scannerScreen = new THREE.Mesh(
  new THREE.BoxGeometry(0.18, 0.105, 0.012),
  new THREE.MeshStandardMaterial({ color: 0x16433f, roughness: 0.25, metalness: 0.28, emissive: 0x27e3c7, emissiveIntensity: 0.8 }),
);
scannerScreen.position.set(0, 0.015, 0.068);
scannerRig.add(scannerScreen);
const scannerGrip = new THREE.Mesh(
  new THREE.BoxGeometry(0.11, 0.16, 0.105),
  new THREE.MeshStandardMaterial({ color: 0x242c30, roughness: 0.76, metalness: 0.35 }),
);
scannerGrip.position.set(0, -0.16, -0.015);
scannerGrip.rotation.z = -0.12;
scannerRig.add(scannerGrip);
const scannerSensor = new THREE.Mesh(
  new THREE.CylinderGeometry(0.045, 0.052, 0.055, 16),
  new THREE.MeshStandardMaterial({ color: 0x76858a, roughness: 0.25, metalness: 0.72, emissive: 0x174c49, emissiveIntensity: 0.55 }),
);
scannerSensor.rotation.x = Math.PI / 2;
scannerSensor.position.set(0.085, 0.11, 0.025);
scannerRig.add(scannerSensor);
const scannerStatus = new THREE.Mesh(
  new THREE.BoxGeometry(0.045, 0.018, 0.012),
  new THREE.MeshBasicMaterial({ color: 0x86fff0 }),
);
scannerStatus.position.set(-0.095, -0.085, 0.069);
scannerRig.add(scannerStatus);
scannerRig.position.set(0.37, -0.34, -0.82);
scannerRig.rotation.set(-0.04, -0.16, -0.05);
scannerRig.traverse((obj) => { if (obj instanceof THREE.Mesh) { obj.castShadow = false; obj.receiveShadow = false; } });
camera.add(scannerRig);
scene.add(camera);

const remotes = new Map<string, THREE.Group>();
const lastScanPulse = new Map<string, number>();
const scanWaves: Array<{ mesh: THREE.Mesh; started: number }> = [];
const pulseMaterial = new THREE.MeshBasicMaterial({ color: 0x70ffe5, wireframe: true, transparent: true, opacity: 0.4, depthWrite: false });
const pulseGeometry = new THREE.SphereGeometry(1, 22, 14);
let yaw = 0;
let pitch = 0;
let latestPlayers: Record<string, NetPlayer> = {};
let totalScans = 0;
let lastFrame = 0;
let fpsCounter = 0;
let fpsTick = 0;
let toastUntil = 0;
let wasLocked = false;

type NetPlayer = { x: number; y: number; z: number; yaw: number; scanPulse: number };
type MergedView = { players: Record<string, NetPlayer> };

function showToast(message: string): void {
  toast.textContent = message;
  toast.classList.add('show');
  toastUntil = performance.now() + 1800;
}

function makeRemote(id: string): THREE.Group {
  const group = new THREE.Group();
  const colorCode = id.split('').reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  const bodyColor = new THREE.Color().setHSL((colorCode % 100) / 100, 0.24, 0.47);
  const uniform = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.78, metalness: 0.08 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x273034, roughness: 0.8, metalness: 0.16 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.29, 0.62, 4, 8), uniform);
  torso.position.y = 1.02;
  torso.castShadow = true;
  group.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 10), new THREE.MeshStandardMaterial({ color: 0xb5a08b, roughness: 0.9 }));
  head.position.y = 1.72;
  head.castShadow = true;
  group.add(head);
  for (const x of [-0.13, 0.13]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.11, 0.62, 8), dark);
    leg.position.set(x, 0.36, 0);
    leg.castShadow = true;
    group.add(leg);
  }
  scene.add(group);
  remotes.set(id, group);
  return group;
}

function createScanWave(x: number, y: number, z: number): void {
  const mesh = new THREE.Mesh(pulseGeometry, pulseMaterial.clone());
  mesh.position.set(x, y, z);
  mesh.scale.setScalar(0.15);
  scene.add(mesh);
  scanWaves.push({ mesh, started: performance.now() });
  const now = performance.now();
  let count = 0;
  for (const prop of scannableProps) {
    const dx = prop.x - x;
    const dz = prop.z - z;
    if (dx * dx + dz * dz <= 24 * 24) {
      prop.markedUntil = now + 2400;
      count += 1;
    }
  }
  totalScans += 1;
  scansLabel.textContent = String(totalScans);
  showToast(count ? `SCAN COMPLETE · ${count} OBJECTS MARKED` : 'SCAN COMPLETE · NO OBJECTS IN RANGE');
}

function updateEffects(now: number): void {
  for (let i = scanWaves.length - 1; i >= 0; i -= 1) {
    const wave = scanWaves[i];
    const age = (now - wave.started) / 1000;
    if (age >= 0.78) {
      scene.remove(wave.mesh);
      (wave.mesh.material as THREE.Material).dispose();
      scanWaves.splice(i, 1);
      continue;
    }
    const scale = 0.15 + (age / 0.78) * 24;
    wave.mesh.scale.setScalar(scale);
    (wave.mesh.material as THREE.MeshBasicMaterial).opacity = 0.4 * (1 - age / 0.78);
  }
  for (const prop of scannableProps) {
    const marked = now < prop.markedUntil;
    for (const item of prop.materials) {
      if (marked) {
        item.material.emissive.setHex(0x39d9c3);
        item.material.emissiveIntensity = 0.9;
      } else {
        item.material.emissive.copy(item.emissive);
        item.material.emissiveIntensity = item.intensity;
      }
    }
  }
  if (toast.classList.contains('show') && now >= toastUntil) toast.classList.remove('show');
}

const input = controls(canvas, { buttons: [{ key: 'e', label: 'Scan' }, { key: ' ', label: 'Jump' }] });
canvas.addEventListener('click', () => {
  if (document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
});
startButton.addEventListener('click', () => {
  canvas.requestPointerLock?.();
  focus.style.display = 'none';
});
document.addEventListener('pointerlockchange', () => {
  wasLocked = document.pointerLockElement === canvas;
  if (wasLocked) focus.style.display = 'none';
  else if (performance.now() > 1500) focus.style.display = 'grid';
});
document.addEventListener('mousemove', (event: MouseEvent) => {
  if (document.pointerLockElement !== canvas) return;
  yaw -= event.movementX * 0.0021;
  pitch -= event.movementY * 0.0021;
  pitch = Math.max(-1.42, Math.min(1.42, pitch));
  if (yaw > Math.PI * 2) yaw -= Math.PI * 2;
  if (yaw < -Math.PI * 2) yaw += Math.PI * 2;
});

const game = await playInWorker({
  input: () => {
    const [mx, my] = input.move();
    const normalizedYaw = ((yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const yawCode = Math.max(0, Math.min(65535, Math.round((normalizedYaw / (Math.PI * 2)) * 65535)));
    const scanPressed = input.pressed('e') || Boolean(input.mouse.buttons[2]);
    const jumpPressed = input.pressed(' ');
    return {
      move: [Math.round(mx * 127), Math.round(my * 127)],
      yaw: yawCode,
      scan: scanPressed,
      jump: jumpPressed,
    };
  },
});

const gamePlayer = game.player;
showToast('FIELD READY · EXPLORE AND SCAN');

game.onFrame(({ state, self }) => {
  const view = mergeSelf(state, self, 'players', gamePlayer) as unknown as MergedView;
  latestPlayers = view.players ?? {};
});

function updateRemotes(now: number): void {
  const validIds = new Set(Object.keys(latestPlayers));
  for (const [id, group] of remotes) {
    if (!validIds.has(id)) {
      scene.remove(group);
      remotes.delete(id);
      lastScanPulse.delete(id);
    }
  }
  for (const [id, p] of Object.entries(latestPlayers)) {
    const group = id === gamePlayer ? null : remotes.get(id) ?? makeRemote(id);
    if (group) {
      group.position.set(p.x, p.y - 0.9, p.z);
      group.rotation.y = p.yaw;
    }
    const last = lastScanPulse.get(id) ?? 0;
    if (p.scanPulse > last) {
      createScanWave(p.x, p.y + 0.15, p.z);
      lastScanPulse.set(id, p.scanPulse);
    }
  }
  const selfPlayer = latestPlayers[gamePlayer];
  if (selfPlayer) {
    camera.position.set(selfPlayer.x, selfPlayer.y + 0.55, selfPlayer.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = yaw;
    camera.rotation.x = pitch;
    camera.rotation.z = 0;
  }
  playersLabel.textContent = String(Object.keys(latestPlayers).length || 1);
  if (!wasLocked && focus.style.display === 'none') focus.style.display = 'grid';
  updateEffects(now);
}

renderer.setAnimationLoop((time) => {
  const now = time || performance.now();
  const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.05) : 0;
  lastFrame = now;
  beacon.rotation.y += dt * 0.18;
  scannerRig.position.y = -0.34 + Math.sin(now * 0.003) * 0.005;
  beaconRing.rotation.z += dt * 0.55;
  updateRemotes(now);
  renderer.render(scene, camera);
  fpsCounter += 1;
  if (!fpsTick) fpsTick = now;
  if (now - fpsTick >= 1000) {
    fpsLabel.textContent = String(Math.round((fpsCounter * 1000) / (now - fpsTick)));
    fpsTick = now;
    fpsCounter = 0;
  }
});

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
});

// Reposition the scene after the first simulation frames arrive so a slow join still gets a clear message.
setTimeout(() => {
  if (!Object.keys(latestPlayers).length) showToast('CONNECTING TO MULTIPLAYER ROOM…');
}, 2500);
