import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createProduce, stages, stageIndex } from './harvest.js';
import { setupRooms } from './rooms.js';
import { boostModels } from './boosts.js';
import { EFFECTS, RACERS, SHOALS, catchRadius, reward } from './race-rules.js';
import { createSound } from './sound.js';
import { createPickupEffects } from './pickup-effects.js';
import { createAmbience, createWater, createTorches, createBubbleVents, createBreath } from './particles.js';
import { createUnderwaterPass } from './underwater.js';
import { createPowerFx } from './power-fx.js';
import './style.css';

// World state and map definitions are independent of the renderer so a remote
// player can later use the same SnakeState shape and spawn rules.
const MAPS = {
  reef: { title: 'Neon Reef', tag: 'NEON REEF', color: 0x0b242a, fog: 0x09191f, accent: 0x58d9ae, fruit: 0xf5b965, obstacles: 'coral', floorTint: 0xbfd8cd, wallTint: 0x8fa9a4, ceilTint: 0x4a5a5e, light: 0x9fe8cf },
  crystal: { title: 'Crystal Cavern', tag: 'CRYSTAL CAVERN', color: 0x0b0c14, fog: 0x090a10, accent: 0xa99cec, fruit: 0x71dddb, obstacles: 'crystal', floorTint: 0x7d819c, wallTint: 0x6a6580, ceilTint: 0x2c2838, light: 0x9d93c9, dark: true },
  garden: { title: 'Cloud Garden', tag: 'CLOUD GARDEN', color: 0x172827, fog: 0x12211e, accent: 0xb0d893, fruit: 0xf3c979, obstacles: 'garden', floorTint: 0xd2dcc3, wallTint: 0xa2b595, ceilTint: 0x556147, light: 0xd8ecc0 },
};
const WORLD_RADIUS = 40;
const WORLD_HALF_HEIGHT = 13;
const SEGMENT_SPACING = 0.62;
const START_LENGTH = 5;
const MAX_LENGTH = 72;
const GROWTH_PER_FRUIT = 4;
const MOBILE = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rand = (a, b) => a + Math.random() * (b - a);

const canvas = document.querySelector('#game');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(63, innerWidth / innerHeight, 0.1, 180);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !MOBILE, alpha: false, powerPreference: 'high-performance' });
const mobileScales = [1.15, 0.95, 0.78];
let mobileScaleIndex = 0;
const setRenderScale = () => renderer.setPixelRatio(Math.min(devicePixelRatio || 1, MOBILE ? mobileScales[mobileScaleIndex] : 1.7));
setRenderScale();
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
scene.background = new THREE.Color(MAPS.reef.color);
scene.fog = new THREE.FogExp2(MAPS.reef.fog, 0.009);

// Desktop-grade finish: MSAA HDR target plus restrained bloom so emissive
// fixtures and pickup sparks read like real lights. Mobile keeps the direct path.
let composer = null;
let waterPass = null;
if (!MOBILE) {
  const hdrTarget = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, hdrTarget);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.3, 0.6, 0.8));
  waterPass = createUnderwaterPass();
  composer.addPass(waterPass.pass);
  composer.addPass(new OutputPass());
}

const world = new THREE.Group();
scene.add(world);
const sound=createSound();
const sparks=createPickupEffects(world,MOBILE);
const powerFx = createPowerFx(world);
let fxTime = 0;
const ambient = new THREE.HemisphereLight(0xb9dbd4, 0x172322, 1.35);
scene.add(ambient);
const keyLight = new THREE.DirectionalLight(0xc3f5dc, 1.9);
keyLight.position.set(-12, 20, 10);
scene.add(keyLight);

// Organic rock shell: one analytic undulation drives both the arena geometry
// and the boundary collision, so touching rock is exactly dying.
const relief = (x, z) => {
  const r = Math.hypot(x, z);
  const fade = Math.min(1, Math.max(0, (37 - r) / 3));
  return fade * (0.42 * Math.sin(x * .17 + z * .11 + 1.9) + 0.36 * Math.sin(x * .09 - z * .16 + .7)
    + 0.26 * Math.sin((x + z) * .13 + 4.1) + 0.3);
};
const wallBump = (theta, y) => {
  const t = Math.abs(y) / WORLD_HALF_HEIGHT;
  return (1 - t * t * t) * (0.5 * Math.sin(3 * theta + .8) + 0.34 * Math.sin(5 * theta + 2.3)
    + 0.26 * Math.sin(8 * theta + .4) + 0.16 * Math.sin(13 * theta + 5) + 0.18 * Math.sin(2 * theta - y * .7));
};
// A plane clamped to the arena disc, so the rim stays a clean seam with the
// wall even after displacement (relief fades to zero before r = WORLD_RADIUS).
const disc = (segments) => {
  const geometry = new THREE.PlaneGeometry(WORLD_RADIUS * 2, WORLD_RADIUS * 2, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z);
    if (r > WORLD_RADIUS) { pos.setX(i, x * WORLD_RADIUS / r); pos.setZ(i, z * WORLD_RADIUS / r); }
  }
  return geometry;
};
const floorGeometry = disc(72);
{
  const pos = floorGeometry.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, relief(pos.getX(i), pos.getZ(i)));
  floorGeometry.computeVertexNormals();
}
const arenaFloor = new THREE.Mesh(floorGeometry, new THREE.MeshStandardMaterial({ color: 0x123039, roughness: 0.82, metalness: 0.08 }));
arenaFloor.position.y = -WORLD_HALF_HEIGHT;
world.add(arenaFloor);
const arenaWall = new THREE.Mesh(
  new THREE.CylinderGeometry(WORLD_RADIUS, WORLD_RADIUS, WORLD_HALF_HEIGHT * 2, 64, 24, true),
  new THREE.MeshStandardMaterial({ color: 0x829b9b, roughness: 0.7, metalness: 0.06, side: THREE.BackSide, vertexColors: true }),
);
// A vertical light gradient plus slow angular undulation breaks up the texture
// tiling so the wall reads as architecture instead of a repeated strip.
{
  const pos = arenaWall.geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / WORLD_HALF_HEIGHT;                 // -1 bottom, 1 top
    const band = 0.78 + 0.32 * Math.exp(-t * t * 2.4);         // brightest at mid-height
    const angle = Math.atan2(pos.getZ(i), pos.getX(i));
    const column = 0.93 + 0.1 * Math.sin(angle * 7.5 + 1.3);   // gentle unevenness
    const shade = Math.min(1.05, band * column);
    colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = shade;
  }
  arenaWall.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}
{
  // Radial rock undulation; zero at both seams so floor/ceiling rims still join.
  const pos = arenaWall.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i);
    const k = (WORLD_RADIUS + wallBump(Math.atan2(z, x), y)) / WORLD_RADIUS;
    pos.setX(i, x * k); pos.setZ(i, z * k);
  }
  arenaWall.geometry.computeVertexNormals();
}
world.add(arenaWall);
const ceilGeometry = disc(52);
{
  const pos = ceilGeometry.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, -relief(pos.getX(i), pos.getZ(i)) * 1.15);
  ceilGeometry.computeVertexNormals();
}
const arenaCeiling = new THREE.Mesh(ceilGeometry, new THREE.MeshStandardMaterial({ color: 0x4a5a5e, roughness: 1, metalness: 0, side: THREE.DoubleSide }));
arenaCeiling.position.y = WORLD_HALF_HEIGHT;
world.add(arenaCeiling);
const arenaLinePositions = [];
for (let ring = 8; ring <= WORLD_RADIUS; ring += 8) {
  for (let i = 0; i < 64; i++) {
    const a = i * Math.PI * 2 / 64, b = (i + 1) * Math.PI * 2 / 64;
    for (const y of [-WORLD_HALF_HEIGHT + 0.03, WORLD_HALF_HEIGHT - 0.03]) arenaLinePositions.push(Math.cos(a) * ring, y, Math.sin(a) * ring, Math.cos(b) * ring, y, Math.sin(b) * ring);
  }
}
for (let i = 0; i < 32; i++) {
  const a = i * Math.PI * 2 / 32;
  arenaLinePositions.push(Math.cos(a) * WORLD_RADIUS, -WORLD_HALF_HEIGHT, Math.sin(a) * WORLD_RADIUS, Math.cos(a) * WORLD_RADIUS, WORLD_HALF_HEIGHT, Math.sin(a) * WORLD_RADIUS);
  for (const y of [-WORLD_HALF_HEIGHT + 0.03, WORLD_HALF_HEIGHT - 0.03]) arenaLinePositions.push(0, y, 0, Math.cos(a) * WORLD_RADIUS, y, Math.sin(a) * WORLD_RADIUS);
}
const arenaLinesGeometry = new THREE.BufferGeometry();
arenaLinesGeometry.setAttribute('position', new THREE.Float32BufferAttribute(arenaLinePositions, 3));
const arenaLines = new THREE.LineSegments(arenaLinesGeometry, new THREE.LineBasicMaterial({ color: 0x398278, transparent: true, opacity: 0.09 }));
world.add(arenaLines);

const textureLoader = new THREE.TextureLoader();
const surfaces = new Map();
function surface(name, repeatX, repeatY) {
  const key = [name, repeatX, repeatY].join('/');
  if (!surfaces.has(key)) {
    const texture = textureLoader.load(import.meta.env.BASE_URL + 'textures/' + name + '.webp');
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    surfaces.set(key, texture);
  }
  return surfaces.get(key);
}

const snakeRoot = new THREE.Group();
world.add(snakeRoot);
const BODY_RADIALS = 14;
const BODY_STRIDE = BODY_RADIALS + 1;
const BODY_RINGS = (MAX_LENGTH - 1) * 2 + 1;
const bodyGeometry = new THREE.BufferGeometry();
const bodyPositions = new Float32Array(BODY_RINGS * BODY_STRIDE * 3);
const bodyNormals = new Float32Array(bodyPositions.length);
const bodyColors = new Float32Array(bodyPositions.length);
const bodyUvs = new Float32Array(BODY_RINGS * BODY_STRIDE * 2);
const bodyIndices = [];
const dorsal = new THREE.Color(0x8ef0bd), flank = new THREE.Color(0x2a9b77), belly = new THREE.Color(0xc5dea0);
for (let ring = 0; ring < BODY_RINGS; ring++) {
  for (let side = 0; side <= BODY_RADIALS; side++) {
    const angle = side * Math.PI * 2 / BODY_RADIALS;
    const up = Math.cos(angle);
    const color = up < -0.46 ? belly : flank.clone().lerp(dorsal, Math.pow(Math.max(0, up), 5));
    const i = (ring * BODY_STRIDE + side) * 3;
    bodyColors[i] = color.r; bodyColors[i + 1] = color.g; bodyColors[i + 2] = color.b;
    const uv = (ring * BODY_STRIDE + side) * 2;
    bodyUvs[uv] = ring / (BODY_RINGS - 1); bodyUvs[uv + 1] = side / BODY_RADIALS;
    if (side === BODY_RADIALS) continue;
    const next = side + 1;
    const a = ring * BODY_STRIDE + side, b = ring * BODY_STRIDE + next;
    const c = (ring + 1) * BODY_STRIDE + side, d = (ring + 1) * BODY_STRIDE + next;
    if (ring < BODY_RINGS - 1) bodyIndices.push(a, c, b, b, c, d);
  }
}
bodyGeometry.setAttribute('position', new THREE.BufferAttribute(bodyPositions, 3).setUsage(THREE.DynamicDrawUsage));
bodyGeometry.setAttribute('normal', new THREE.BufferAttribute(bodyNormals, 3).setUsage(THREE.DynamicDrawUsage));
bodyGeometry.setAttribute('color', new THREE.BufferAttribute(bodyColors, 3));
bodyGeometry.setAttribute('uv', new THREE.BufferAttribute(bodyUvs, 2));
bodyGeometry.setIndex(bodyIndices);
bodyGeometry.setDrawRange(0, 0);
bodyGeometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), WORLD_RADIUS);
const scaleTexture = surface('scales', 15, 1);
const bodyMaterial = new THREE.MeshStandardMaterial({ map: scaleTexture, vertexColors: true, roughness: 0.3, metalness: 0.08, emissive: 0x092c20, emissiveIntensity: 0.22, flatShading: false });
const bodyMesh = new THREE.Mesh(bodyGeometry, bodyMaterial);
bodyMesh.frustumCulled = false;
snakeRoot.add(bodyMesh);

const headRoot = new THREE.Group();
snakeRoot.add(headRoot);
const headMaterial = new THREE.MeshStandardMaterial({ map: surface('scales', 1, 1), color: 0xc1eaba, roughness: 0.25, metalness: 0.08, emissive: 0x174c36, emissiveIntensity: 0.22 });
const headShape = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), headMaterial);
headShape.scale.set(0.57, 0.42, 0.75);
headRoot.add(headShape);
const muzzle = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshStandardMaterial({ color: 0x8be9b5, roughness: 0.3 }));
muzzle.scale.set(0.35, 0.24, 0.38); muzzle.position.set(0, -0.1, -0.58); headRoot.add(muzzle);
const eyeWhiteMaterial = new THREE.MeshStandardMaterial({ color: 0xe8efc4, roughness: 0.3 });
const pupilMaterial = new THREE.MeshStandardMaterial({ color: 0x10251e, roughness: 0.2 });
for (const side of [-1, 1]) {
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), eyeWhiteMaterial);
  eye.scale.set(1, 1, 0.72); eye.position.set(side * 0.4, 0.2, -0.22); headRoot.add(eye);
  const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), pupilMaterial);
  pupil.scale.set(0.4, 1.35, 0.62); pupil.position.set(side * 0.445, 0.21, -0.32); headRoot.add(pupil);
  const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), pupilMaterial);
  nostril.position.set(side * 0.13, -0.015, -0.91); headRoot.add(nostril);
}

let race;
let currentMap = 'reef';
let obstacleMeshes = [];
let mapVisuals = [];
let fruitMeshes = [];
let score = 0;
let best = Number(localStorage.getItem('orbitSnakeBest') || 0);
let paused = false;
let gameOver = false;

let fruitEaten = 0;
let speed = 1;
let toastTimer;

const state = {
  position: new THREE.Vector3(0, -6, 0),
  direction: new THREE.Vector3(0.35, 0.08, -1).normalize(),
  trail: [],
  length: START_LENGTH,
};
let steering = { x: 0, y: 0 };
let keyboard = new Set();
let mouse = { x: 0, y: 0, active: false };

function resetTrail() {
  state.growthAt=-Infinity;
  state.trail = [];
  for (let i = 0; i < 160; i++) state.trail.push(state.position.clone().addScaledVector(state.direction, -i * SEGMENT_SPACING * 0.52));
  state.length = START_LENGTH;
  state.direction.normalize();
  document.querySelector('#length').textContent = String(state.length).padStart(2, '0');
}
resetTrail();

// Atmosphere: emissive accent rings and wall beacons give the enclosure shape,
// colored rim lights sculpt each map, and a soft glow trails the snake head.
const glowMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
const addGlowRing = (radius, y, tube) => {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 6, Math.max(36, Math.round(radius * 5))), glowMaterial);
  ring.rotation.x = Math.PI / 2; ring.position.y = y; world.add(ring);
};
addGlowRing(10, WORLD_HALF_HEIGHT - 0.25, 0.1);
addGlowRing(20, WORLD_HALF_HEIGHT - 0.25, 0.1);
addGlowRing(30, WORLD_HALF_HEIGHT - 0.25, 0.1);
addGlowRing(WORLD_RADIUS - 0.7, -WORLD_HALF_HEIGHT + 0.35, 0.16);
addGlowRing(WORLD_RADIUS - 0.7, 4.5, 0.07);
addGlowRing(WORLD_RADIUS - 0.7, -6, 0.07);
const beacons = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, WORLD_HALF_HEIGHT * 1.7, 0.18), glowMaterial, 16);
{
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    dummy.position.set(Math.cos(a) * (WORLD_RADIUS - 0.5), -1, Math.sin(a) * (WORLD_RADIUS - 0.5));
    dummy.rotation.y = -a;
    dummy.updateMatrix();
    beacons.setMatrixAt(i, dummy.matrix);
  }
  beacons.instanceMatrix.needsUpdate = true;
}
beacons.frustumCulled = false;
world.add(beacons);
const rimLights = [0, 1, 2, 3].map(i => {
  const light = new THREE.PointLight(0xffffff, 150, 65, 1.9);
  const a = i * Math.PI / 2 + Math.PI / 4;
  light.position.set(Math.cos(a) * 26, i % 2 ? 9 : -5, Math.sin(a) * 26);
  scene.add(light);
  return light;
});
const headLight = new THREE.PointLight(0xffffff, 10, 22, 2);
headLight.position.copy(state.position);
scene.add(headLight);
// Fill glow centered on the snake's own body so the immediate bubble reads as
// lit, not just the far wall the torch happens to hit.
const auraLight = new THREE.PointLight(0xffb066, 0, 26, 1.6);
scene.add(auraLight);

// In the cavern the snake's own mouth throws the light: a warm spotlight aimed
// along its heading, plus two additive cones that make the beam itself visible.
const mouthTorch = new THREE.SpotLight(0xffb066, 0, 46, 0.55, 0.55, 1.8);
const mouthAim = new THREE.Object3D();
mouthTorch.target = mouthAim;
scene.add(mouthTorch, mouthAim);
const beamGroup = new THREE.Group();
const beamMaterials = [];
for (const [length, spread, opacity] of [[16, 4.4, 0.05], [11, 2.2, 0.07]]) {
  const beamGeometry = new THREE.ConeGeometry(spread, length, 20, 1, true);
  beamGeometry.rotateX(Math.PI / 2);
  beamGeometry.translate(0, 0, -length / 2);
  const beamMaterial = new THREE.MeshBasicMaterial({
    color: 0xffbb77, transparent: true, opacity, depthWrite: false,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  beamGroup.add(new THREE.Mesh(beamGeometry, beamMaterial));
  beamMaterials.push(beamMaterial);
}
beamGroup.visible = false;
world.add(beamGroup);
const ambience = createAmbience(world, MOBILE);
const water = createWater(world, -WORLD_HALF_HEIGHT + 2.5);
const torches = createTorches(world, scene, WORLD_RADIUS, -3, 6);
const bubbleVents = createBubbleVents(world, -WORLD_HALF_HEIGHT);
const breath = createBreath(world);
const breathOrigin = new THREE.Vector3();

function setScore(value) {
  score = value;
  document.querySelector('#score').textContent = String(score).padStart(3, '0');
  if (score > best) {
    best = score;
    localStorage.setItem('orbitSnakeBest', String(best));
    document.querySelector('#best').textContent = String(best).padStart(3, '0');
  }
}
document.querySelector('#best').textContent = String(best).padStart(3, '0');

function clearMap() {
  sparks.clear();
  if(soloBoost)world.remove(soloBoost);
  soloBoost=null; soloEffect=null; effectTime=0;nextBoost='magnet';effectHud(null,0);
  for (const fruit of fruitMeshes) world.remove(fruit);
  for (const hazard of hazards) world.remove(hazard);
  hazards.length = 0;
  for (const obj of mapVisuals) {
    disposeObject(obj);
  }
  mapVisuals = [];
  obstacleMeshes = [];
  fruitMeshes = [];
}

function disposeObject(obj) {
  world.remove(obj);
  obj.traverse(child => {
    if (child.isInstancedMesh) child.dispose();
    child.geometry?.dispose();
    if (Array.isArray(child.material)) child.material.forEach(m => m.dispose()); else child.material?.dispose();
  });
}

function makeCoralGeometry() {
  const pieces = [];
  const up = new THREE.Vector3(0, 1, 0);
  function limb(start, end, root, tip) {
    const from = new THREE.Vector3(...start);
    const to = new THREE.Vector3(...end);
    const axis = to.clone().sub(from);
    const piece = new THREE.CylinderGeometry(tip, root, axis.length(), 7);
    piece.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, axis.normalize()));
    piece.translate(...from.lerp(to, .5).toArray());
    pieces.push(piece);
  }
  limb([0,0,0], [.1,2.6,0], .54,.29);
  for (let i=0; i<7; i++) {
    const angle = i * 2.4;
    const y = 1 + .21*i;
    const x = Math.cos(angle) * (1.05 - .08*i);
    const z = Math.sin(angle) * (1.05 - .08*i);
    limb([.07,y,0],[x,y+.55,z],.24,.17);
    limb([x,y+.55,z],[1.18*x,y+1.45,1.18*z],.17,.055);
    limb([x,y+.55,z],[1.52*x,y+1.03,1.52*z],.13,.045);
  }
  const merged = mergeGeometries(pieces);
  pieces.forEach(piece => piece.dispose());
  return merged;
}

function buildMap(key) {
  currentMap = key;
  const data = MAPS[key];
  scene.background.setHex(data.color);
  scene.fog.color.setHex(data.fog);
  scene.fog.density = race?.joined ? .021 : .028;
  arenaFloor.material.map = surface(key, 9, 9);
  arenaWall.material.map = surface(key, 11, 2);
  arenaCeiling.material.map = surface(key, 7, 7);
  if (!MOBILE) {
    arenaFloor.material.bumpMap = arenaFloor.material.map;
    arenaFloor.material.bumpScale = .16;
    arenaWall.material.bumpMap = arenaWall.material.map;
    arenaWall.material.bumpScale = .2;
    arenaCeiling.material.bumpMap = arenaWall.material.bumpMap;
    arenaCeiling.material.bumpScale = .3;
  }
  arenaFloor.material.color.setHex(data.floorTint);
  arenaWall.material.color.setHex(data.wallTint);
  arenaCeiling.material.color.setHex(data.ceilTint);
  arenaWall.material.needsUpdate = arenaFloor.material.needsUpdate = arenaCeiling.material.needsUpdate = true;
  glowMaterial.color.setHex(data.accent).multiplyScalar(2.2);
  for (const light of rimLights) { light.color.setHex(data.light); light.intensity = data.dark ? 14 : 150; }
  headLight.color.setHex(data.dark ? 0xffa156 : data.light);
  headLight.intensity = data.dark ? 340 : 10;
  headLight.distance = data.dark ? 42 : 22;
  ambient.intensity = data.dark ? 0.3 : key === 'reef' ? 1.8 : 1.35;
  bodyMaterial.emissiveIntensity = data.dark ? 0.45 : 0.22;
  headMaterial.emissiveIntensity = data.dark ? 0.55 : 0.22;
  keyLight.intensity = data.dark ? 0.4 : 1.9;
  scene.fog.density = race?.joined ? .021 : data.dark ? .036 : key === 'reef' ? .019 : .028;
  torches.setActive(!!data.dark);
  ambience.setMap(key);
  water.mesh.visible = !data.dark && key === 'reef';
  breath.setActive(key === 'reef');
  if (waterPass) waterPass.setActive(key === 'reef');
  // In the dark map the fruit has to find itself: give the produce an
  // emissive lift so silhouettes read against the black cavern.
  for (const model of produce) for (const part of model.children) {
    const material = part.material;
    if (material.vertexColors) material.emissive.setHex(data.dark ? 0x24301e : 0x000000);
    else { material.emissive.copy(material.color).multiplyScalar(data.dark ? 0.34 : 0); }
  }
  arenaLines.material.color.setHex(data.accent);
  document.querySelector('#map-tag').textContent = data.tag;
  document.querySelectorAll('.map-option').forEach(button => button.classList.toggle('active', button.dataset.map === key));
  clearMap();
  const randPosition = (minR = 10, maxR = WORLD_RADIUS - 8) => {
    const angle = Math.random() * Math.PI * 2;
    const radius = rand(minR, maxR);
    return new THREE.Vector3(Math.cos(angle) * radius, -WORLD_HALF_HEIGHT, Math.sin(angle) * radius);
  };
  const obstacleCount = race?.joined ? 0 : key === 'crystal' ? 26 : key === 'reef' ? 16 : 14;
  const placements = [];
  for (let i = 0; i < obstacleCount; i++) {
    let p;
    if (i % 2 || !placements.length) {
      p = randPosition(10, WORLD_RADIUS - 8);
      if (Math.hypot(p.x - state.position.x, p.z - state.position.z) < 14) {
        const away = new THREE.Vector3(p.x, 0, p.z).normalize();
        p.x = away.x * 18; p.z = away.z * 18;
      }
    } else {
      // Cluster: every other drop grows next to an existing one, so growths
      // come in thickets instead of a lonely even sprinkle.
      const seed = placements[Math.floor(Math.random() * placements.length)].position;
      p = seed.clone();
      p.x += rand(-4, 4); p.z += rand(-4, 4); p.y = -WORLD_HALF_HEIGHT;
      const r = Math.hypot(p.x, p.z);
      if (r < 10 || r > WORLD_RADIUS - 7) { p.x = seed.x; p.z = seed.z; }
    }
    const placement = { position: p, yaw: rand(0, Math.PI * 2), scale: rand(0.82, 1.22) };
    placements.push(placement);
  }

  const dummy = new THREE.Object3D();
  const addInstances = (geometry, material, entries, getTransform) => {
    if (!entries.length) { geometry.dispose(); material.dispose(); return; }
    const mesh = new THREE.InstancedMesh(geometry, material, entries.length);
    mesh.frustumCulled = false;
    entries.forEach((entry, index) => {
      const { position, rotation, scale, color } = getTransform(entry, index);
      dummy.position.copy(position); dummy.rotation.set(0, rotation, 0);
      if (typeof scale === 'number') dummy.scale.setScalar(scale); else dummy.scale.copy(scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      if (color) mesh.setColorAt(index, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    world.add(mesh); mapVisuals.push(mesh);
  };

  // A rim of outcrops gives the enclosure a silhouette and depth at flight height.
  const rim = Array.from({ length: 54 }, (_, i) => {
    const angle = (i + .24 * Math.sin(i*7)) * Math.PI * 2 / 54;
    const radius = WORLD_RADIUS - 1.5 - 1.5 * Math.sin(i*2.4);
    const width = 2.9 + 1.35 * Math.sin(i*1.3);
    const height = 6.5 + 3.65 * Math.sin(i*1.81) + 1.8 * Math.cos(i*.48);
    const position = new THREE.Vector3(radius*Math.cos(angle), -WORLD_HALF_HEIGHT, radius*Math.sin(angle));
    obstacleMeshes.push({ center: position.clone().add(new THREE.Vector3(0,height*.4,0)), radius:width*.85, verticalRadius:height*.45 });
    return { position, rotation:angle, scale:new THREE.Vector3(width,height,width), color:new THREE.Color().setScalar(.68+.19*Math.sin(i*3.2)) };
  });
  addInstances(new THREE.IcosahedronGeometry(1,1), new THREE.MeshStandardMaterial({
    map: surface(key, 1, 1), roughness:.9, flatShading:true
  }), rim, entry => entry);

  // Cave architecture: organic ridge lines of rock lobes that carve the arena
  // into chambers and tunnels - the same boulder language as the rim outcrops,
  // no flat walls. Rerolled every run. Skipped in races (server sim has none).
  if (!race?.joined) {
    const ridges = [];
    const addRidge = (a, radius, length, thick, high, radial) => {
      const dir = radial
        ? new THREE.Vector3(Math.cos(a), 0, Math.sin(a))
        : new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
      const base = new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius);
      const lobes = Math.max(3, Math.round(length / 2.4));
      for (let s = 0; s < lobes; s++) {
        const t = s / (lobes - 1);
        const bulge = Math.sin(t * Math.PI);                     // tallest mid-ridge
        const r = thick * rand(.55, .8) * (.75 + .45 * bulge);
        const h = high * (.55 + .6 * bulge) * rand(.85, 1.1);
        const center = base.clone().addScaledVector(dir, (t - .5) * length);
        center.y = -WORLD_HALF_HEIGHT + h * .34;                 // sink the lobe into the floor
        ridges.push({
          position: center, rotation: Math.random() * Math.PI * 2,
          scale: new THREE.Vector3(r * rand(1, 1.25), h * .55, r * rand(1, 1.25)),
          color: new THREE.Color().setScalar(.62 + .3 * Math.abs(Math.sin(center.x * 1.7 + center.z))),
        });
        obstacleMeshes.push({ center: center.clone(), radius: r * .92, verticalRadius: h * .5 });
      }
    };
    // Each map gets its own architecture: reef stays open coral flats, the
    // cavern packs tight ridge rings - with stalactites above them, that
    // reads as tubes of connected caves.
    const ringPlan = data.dark
      ? [[13.5, 7, .55, .68, 15, 19], [21.5, 8, .55, .7, 16, 20]]
      : key === 'reef'
        ? [[15, 4, .38, .5, 7.5, 10], [22.5, 5, .38, .52, 9, 12]]
        : [[14, 5, .42, .56, 8.5, 11], [21, 6, .42, .56, 9.5, 12.5]];
    const finCount = data.dark ? 5 : key === 'reef' ? 2 : 3;
    for (const [ringR, segs, gLo, gHi, hLo, hHi] of ringPlan) {
      const phase = Math.random() * Math.PI * 2;
      for (let i = 0; i < segs; i++) addRidge(
        phase + (i + rand(-.05, .05)) * Math.PI * 2 / segs,
        ringR + rand(-1.2, 1.2),
        2 * ringR * Math.sin(rand(gLo, gHi) * Math.PI / segs),
        rand(data.dark ? 4.4 : 3.4, data.dark ? 6 : 4.6), rand(hLo, hHi), false);
    }
    for (let i = 0; i < finCount; i++) addRidge(
      Math.random() * Math.PI * 2, rand(15.5, 19),
      rand(5, 8), rand(3.8, 5), rand(data.dark ? 14 : 9, data.dark ? 18 : 12.5), true);
    addInstances(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({
      map: surface(key, 1, 1), roughness: .92, flatShading: true,
      emissive: new THREE.Color(data.floorTint).multiplyScalar(data.dark ? .3 : .1),
    }), ridges, entry => entry);
    // Glowing crystal veins on selected lobes: lane markers that also make the
    // ridges legible inside the dark cavern's light pool. Cloned material
    // because per-map instances dispose theirs.
    addInstances(new THREE.OctahedronGeometry(1, 0), glowMaterial.clone(),
      ridges.filter((_, i) => i % 3 === 1),
      e => ({ position: e.position.clone().add(new THREE.Vector3(0, e.scale.y * .92, 0)), rotation: e.rotation, scale: new THREE.Vector3(.3, .7, .3) }));
    // Cavern: a stalactite row hangs directly above each ridge line, closing
    // the corridor overhead so the rings read as tubes of connected caves.
    if (data.dark) {
      const stalGeometry = new THREE.ConeGeometry(1, 1, 7);
      stalGeometry.rotateX(Math.PI);
      const stalEntries = [];
      ridges.forEach((e, i) => {
        if (i % 2) return;
        const len = rand(4, 7), rad = rand(.55, 1.15);
        const center = new THREE.Vector3(e.position.x, WORLD_HALF_HEIGHT - relief(e.position.x, e.position.z) * 1.15 - len / 2 + .3, e.position.z);
        stalEntries.push({ position: center, rotation: rand(0, 6.28), scale: new THREE.Vector3(rad, len, rad) });
        obstacleMeshes.push({ center: center.clone(), radius: rad * .75, verticalRadius: len * .45 });
      });
      addInstances(stalGeometry, new THREE.MeshStandardMaterial({
        map: surface(key, 1, 1), roughness: .95, flatShading: true,
        emissive: new THREE.Color(data.floorTint).multiplyScalar(.3),
      }), stalEntries, entry => entry);
    }
    // Reef: seafloor vents breathe spiralling bubble columns.
    if (key === 'reef') {
      const ventList = [];
      for (let i = 0; i < 6; i++) {
        let p, guard = 0;
        do {
          const a = Math.random() * Math.PI * 2, r = rand(11, 33);
          p = new THREE.Vector3(Math.cos(a) * r, -WORLD_HALF_HEIGHT, Math.sin(a) * r);
        } while (++guard < 24 && !clearForFruit(p));
        ventList.push({ x: p.x, z: p.z, r: rand(.5, 1.1) });
      }
      bubbleVents.setVents(ventList);
      addInstances(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({
        map: surface(key, 1, 1), roughness: .95, flatShading: true,
        emissive: new THREE.Color(data.floorTint).multiplyScalar(.12),
      }), ventList, v => ({ position: new THREE.Vector3(v.x, -WORLD_HALF_HEIGHT + .35, v.z), rotation: v.x, scale: new THREE.Vector3(v.r * 1.7, .8, v.r * 1.7) }));
    } else bubbleVents.setVents([]);
    // Nothing decorative should be buried in the ridges: nudge scatter
    // placements out of any rock or rim bulge they landed inside.
    for (const pl of placements) {
      for (let pass = 0; pass < 3; pass++)
        for (const o of obstacleMeshes) {
          const dx = pl.position.x - o.center.x, dz = pl.position.z - o.center.z;
          const d = Math.hypot(dx, dz), need = o.radius + 2.6;
          if (d < need) { const k = need / (d || .01); pl.position.x = o.center.x + dx * k; pl.position.z = o.center.z + dz * k; }
        }
      const r = Math.hypot(pl.position.x, pl.position.z);
      if (r > WORLD_RADIUS - 5) { const k = (WORLD_RADIUS - 5) / r; pl.position.x *= k; pl.position.z *= k; }
    }
  }

  if (race?.joined) {
    const coral = key === 'reef';
    const shape = coral ? makeCoralGeometry() : new THREE.IcosahedronGeometry(1,1);
    addInstances(shape, new THREE.MeshStandardMaterial({roughness:.66,flatShading:!coral}),SHOALS,(shoal,i)=>({
      position:new THREE.Vector3(shoal.x,-13,shoal.z),rotation:i*.85,
      scale:new THREE.Vector3(shoal.radius * (coral ? .65 : 1), shoal.height / (coral ? 4 : 1), shoal.radius * (coral ? .65 : 1)),
      color:new THREE.Color(coral ? (i%2?0xf58c75:0xffdb85) : data.accent)
    }));
    // Luminous hoops mark the four start lanes. Racers can fly through them.
    const gateSize = 3.2;
    const gates=RACERS.map((r,i)=>{
      const a=i*Math.PI/2;
      return { position:new THREE.Vector3(11*Math.sin(a),-2,11*Math.cos(a)),rotation:a,
        scale:gateSize,color:new THREE.Color(r.color) };
    });
    addInstances(new THREE.TorusGeometry(1,.018,5,64),new THREE.MeshBasicMaterial(),gates,entry=>entry);
  }
  if (data.obstacles === 'coral') {
    const geometry = makeCoralGeometry();
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.56, metalness: 0.08, emissive: 0x092a28, emissiveIntensity: 0.32 });
    addInstances(geometry, material, placements, (p, i) => {
      const center = p.position.clone().add(new THREE.Vector3(0, 1.8, 0));
      obstacleMeshes.push({ center, radius: 1.15 * p.scale, verticalRadius: 2.3 * p.scale });
      return { position: p.position, rotation: p.yaw, scale: p.scale, color: new THREE.Color(i % 2 ? 0xd77768 : 0xe3ae73) };
    });
  } else if (data.obstacles === 'crystal') {
    const geometry = new THREE.OctahedronGeometry(1, 0);
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.27, metalness: 0.26, emissive: 0x241c48, emissiveIntensity: data.dark ? 0.6 : 0.28 });
    addInstances(geometry, material, placements, (p, i) => {
      const size = rand(1.1, 1.9), heightScale = rand(1.35, 2.2), scale = p.scale * size;
      const center = p.position.clone().add(new THREE.Vector3(0, size * heightScale * p.scale, 0));
      obstacleMeshes.push({ center, radius: scale * .98, verticalRadius: size * heightScale * p.scale * .92 });
      return { position: center, rotation: p.yaw, scale: new THREE.Vector3(size * p.scale, size * heightScale * p.scale, size * p.scale), color: new THREE.Color(i % 2 ? 0x9c8cdc : 0x5daab3) };
    });
  } else {
    const stems = [], crowns = [];
    const stemGeometry = new THREE.CylinderGeometry(0.2, 0.38, 1, 7);
    const crownGeometry = new THREE.IcosahedronGeometry(1, 0);
    const stemMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
    const crownMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.74, emissive: 0x182d1d, emissiveIntensity: 0.24 });
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i], height = rand(5.5, 7.8), crownSize = rand(1.55, 2.25);
      const trunkPos = p.position.clone().add(new THREE.Vector3(0, height / 2, 0));
      const crownPos = p.position.clone().add(new THREE.Vector3(0, height - 0.45, 0));
      stems.push({ position: trunkPos, yaw: p.yaw, scale: new THREE.Vector3(p.scale, height, p.scale), color: new THREE.Color(i % 2 ? 0x66866d : 0x806d55) });
      crowns.push({ position: crownPos, yaw: p.yaw, scale: crownSize * p.scale, color: new THREE.Color(i % 2 ? 0x83af80 : 0xb7bf81) });
      obstacleMeshes.push({ center: p.position.clone().add(new THREE.Vector3(0, height * .5, 0)), radius: .38 * p.scale, verticalRadius: height * .5 });
      obstacleMeshes.push({ center: crownPos.clone(), radius: crownSize * p.scale * .95, verticalRadius: crownSize * p.scale * .9 });
    }
    addInstances(stemGeometry, stemMaterial, stems, entry => ({ ...entry, rotation: entry.yaw }));
    addInstances(crownGeometry, crownMaterial, crowns, entry => ({ ...entry, rotation: entry.yaw }));
    // Mossy floor rocks give the garden ground clutter the other maps lack.
    const rocks = [];
    for (let i = 0; i < 10; i++) {
      const p = randPosition(9, WORLD_RADIUS - 9), s = rand(.9, 1.7);
      const center = new THREE.Vector3(p.x, -WORLD_HALF_HEIGHT + s * .5, p.z);
      rocks.push({ position: center, rotation: rand(0, 6.28), scale: new THREE.Vector3(s * 1.4, s, s * 1.2), color: new THREE.Color(i % 2 ? 0x6d7c60 : 0x8a9578) });
      obstacleMeshes.push({ center: center.clone(), radius: s * 1.15, verticalRadius: s * .6 });
    }
    addInstances(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({
      map: surface(key, 1, 1), roughness: .95, flatShading: true,
      emissive: new THREE.Color(data.floorTint).multiplyScalar(.1),
    }), rocks, entry => entry);
  }
  if (!race?.joined) {
    for (let i = 0; i < 3; i++) spawnFruit(i === 0);
    placeSoloBoost();
  }
  world.updateMatrixWorld(true);
  showToast(data.title.toUpperCase());
}

const produce = createProduce();
let produceIndex = 0;
const hazards = [];
const boosts = boostModels();
let soloBoost, nextBoost = 'magnet', soloEffect = null, effectTime = 0;
const powerLabel = document.querySelector('#active-power');
function effectHud(kind,seconds) {
  const label = kind ? EFFECTS[kind].name + ' · ' + Math.ceil(seconds) + 's' : '';
  if(powerLabel.textContent !== label) powerLabel.textContent=label;
  powerLabel.hidden=!kind;
}
function placeSoloBoost() {
  if (soloBoost) world.remove(soloBoost);
  soloBoost=boosts[nextBoost].clone();
  soloBoost.userData.kind=nextBoost;
  nextBoost=nextBoost==='magnet'?'double':'magnet';
  const p=state.position.clone().addScaledVector(state.direction,5);
  if (!clearForFruit(p) || Math.hypot(p.x,p.z)>34 || Math.abs(p.y)>10) {
    do {p.set(rand(-21,21),rand(-5,8),rand(-21,21));} while(!clearForFruit(p)||p.distanceToSquared(state.position)<25);
  }
  soloBoost.position.copy(p);world.add(soloBoost);
}
function updateSoloBoost(dt) {
  effectTime=Math.max(0,effectTime-dt);
  if(!effectTime) soloEffect=null;
  if(soloBoost){
    soloBoost.rotation.y+=dt*1.3;
    if(soloBoost.position.distanceToSquared(state.position)<1.8){
      soloEffect=soloBoost.userData.kind;effectTime=EFFECTS[soloEffect].duration;
      sparks.burst(soloBoost.position,soloEffect);
      world.remove(soloBoost);soloBoost=null;
      showToast(EFFECTS[soloEffect].name); sound.cue(soloEffect);
    }
  }else if(!effectTime)placeSoloBoost();
  effectHud(soloEffect,effectTime);
}
const chompBodyGeo = new THREE.SphereGeometry(.72, 9, 7);
const chompJawGeo = new THREE.SphereGeometry(.5, 8, 6);
const chompToothGeo = new THREE.ConeGeometry(.055, .17, 6);
const chompCollarGeo = new THREE.TorusGeometry(.98, .06, 6, 24);
const chompEyeGeo = new THREE.SphereGeometry(.14, 8, 6);
const chompPupilGeo = new THREE.SphereGeometry(.06, 6, 5);
const chompBrowGeo = new THREE.BoxGeometry(.3, .05, .07);
const mineMaterial = new THREE.MeshStandardMaterial({ color: 0x97403a, flatShading: true, roughness: .52 });
const warningMaterial = new THREE.MeshBasicMaterial({ color: 0xff603d });
const mawMaterial = new THREE.MeshBasicMaterial({ color: 0x280d10 });
const toothMaterial = new THREE.MeshStandardMaterial({ color: 0xf2edda, roughness: .4 });
function createChomper() {
  const root = new THREE.Group();
  const body = new THREE.Mesh(chompBodyGeo, mineMaterial);
  body.scale.set(1, .92, 1.04);
  root.add(body);
  const collar = new THREE.Mesh(chompCollarGeo, warningMaterial);
  collar.rotation.x = Math.PI / 2; collar.position.y = .16;
  root.add(collar);
  const maw = new THREE.Mesh(chompJawGeo, mawMaterial);
  maw.scale.set(.86, .6, .6); maw.position.set(0, -.02, -.3);
  root.add(maw);
  const jawTop = new THREE.Group(); jawTop.position.set(0, .2, -.34); root.add(jawTop);
  const jawBottom = new THREE.Group(); jawBottom.position.set(0, -.14, -.34); root.add(jawBottom);
  const top = new THREE.Mesh(chompJawGeo, mineMaterial);
  top.scale.set(.8, .22, .62); top.position.z = -.16;
  jawTop.add(top);
  const bottom = new THREE.Mesh(chompJawGeo, mineMaterial);
  bottom.scale.set(.74, .2, .58); bottom.position.set(0, -.04, -.16);
  jawBottom.add(bottom);
  for (const x of [-.2, 0, .2]) {
    const upper = new THREE.Mesh(chompToothGeo, toothMaterial);
    upper.rotation.x = Math.PI; upper.position.set(x, -.1, -.4);
    jawTop.add(upper);
    const lower = new THREE.Mesh(chompToothGeo, toothMaterial);
    lower.position.set(x, .08, -.4);
    jawBottom.add(lower);
  }
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(chompEyeGeo, eyeWhiteMaterial);
    eye.position.set(side * .26, .5, -.46);
    root.add(eye);
    const pupil = new THREE.Mesh(chompPupilGeo, pupilMaterial);
    pupil.position.set(side * .22, .5, -.58);
    root.add(pupil);
    const brow = new THREE.Mesh(chompBrowGeo, pupilMaterial);
    brow.position.set(side * .24, .66, -.5); brow.rotation.z = side * -.5;
    root.add(brow);
  }
  return { root, body, jawTop, jawBottom };
}
let runTime = 0;
const levelText = document.querySelector('#level');
const progressText = document.querySelector('#progress');

function refreshStage() {
  const index = stageIndex(fruitEaten);
  speed = stages[index].speed;
  levelText.textContent = 'Stage ' + (index + 1);
  const next = stages[index + 1];
  progressText.textContent = next ? (next.catches-fruitEaten) + ' to advance' : 'Final stage';
  document.querySelector('#speed').textContent = speed.toFixed(2) + '×';
}

function clearForFruit(p) {
  return obstacleMeshes.every(o => Math.hypot(p.x-o.center.x,p.z-o.center.z) > o.radius+2
    || Math.abs(p.y-o.center.y) > o.verticalRadius+2)
    && fruitMeshes.every(f => f.position.distanceToSquared(p) > 16)
    && hazards.every(h => h.userData.anchor.distanceToSquared(p) > 30);
}

function spawnFruit(starter = false) {
  const fruit = produce[produceIndex++ % produce.length].clone();
  const p = state.position.clone().addScaledVector(state.direction, 12);
  if (!starter || !clearForFruit(p)) {
    let chosen = false;
    for (let i = 0; i < 48; i++) {
      p.copy(state.position).addScaledVector(state.direction, rand(9,18));
      p.x += rand(-9,9); p.y += rand(-5,5); p.z += rand(-9,9);
      if (Math.hypot(p.x,p.z) < WORLD_RADIUS-4 && Math.abs(p.y)<WORLD_HALF_HEIGHT-3
          && p.distanceToSquared(state.position)>49 && clearForFruit(p)) { chosen=true; break; }
    }
    while (!chosen) {
      p.set(rand(-30,30),rand(-9,9),rand(-30,30));
      chosen = Math.hypot(p.x,p.z)<34 && p.distanceToSquared(state.position)>64 && clearForFruit(p);
    }
  }
  fruit.position.copy(p);
  fruit.userData.baseY = p.y;
  world.add(fruit);
  fruitMeshes.push(fruit);
}

function addPatrol(target) {
  const chomper = createChomper();
  const mine = chomper.root;
  const anchor = target.position.clone();
  // Patrol alongside the pickup, leaving a clear approach from the opposite side.
  anchor.x += anchor.x > 0 ? -4 : 4;
  // Never seat a chomper inside ridge rock - it would read as an invisible hazard.
  for (const o of obstacleMeshes) {
    const dx = anchor.x - o.center.x, dz = anchor.z - o.center.z;
    const d = Math.hypot(dx, dz), clear = o.radius + 2.2;
    if (d < clear && Math.abs(anchor.y - o.center.y) < o.verticalRadius + 2) {
      const k = clear / (d || .001);
      anchor.x = o.center.x + dx * k; anchor.z = o.center.z + dz * k;
    }
  }
  mine.userData.anchor = anchor;
  mine.userData.start = runTime;
  mine.userData.t = Math.random() * Math.PI * 2;
  mine.userData.seed = Math.random() * Math.PI * 2;
  mine.userData.chomp = Math.random() * Math.PI * 2;
  mine.userData.anger = 0;
  mine.userData.prev = anchor.clone();
  mine.userData.jawTop = chomper.jawTop;
  mine.userData.jawBottom = chomper.jawBottom;
  mine.userData.body = chomper.body;
  mine.position.copy(anchor);
  world.add(mine);
  hazards.push(mine);
}

const patrolPull = new THREE.Vector3();
const shortestTurn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function updatePatrols(dt) {
  runTime += dt;
  const sweep = stages[stageIndex(fruitEaten)].sweep;
  for (const mine of hazards) {
    const u = mine.userData;
    const age = runTime - u.start;
    const dist = mine.position.distanceTo(state.position);
    u.anger = clamp(1 - dist / 9, 0, 1);
    u.t += dt * (0.5 + sweep * 2.4) * (1 + u.anger);
    mine.position.set(
      u.anchor.x + 2.9 * Math.sin(u.t * 0.8 + u.seed),
      u.anchor.y + 0.42 * Math.sin(u.t * 2.1 + u.seed * 1.7),
      u.anchor.z + 3.4 * Math.sin(u.t + u.seed),
    );
    // Angry chompers lean in toward the head, but far too slow to catch it.
    if (u.anger > 0) mine.position.addScaledVector(patrolPull.subVectors(state.position, mine.position), u.anger * 0.9 * dt);
    const vx = mine.position.x - u.prev.x, vz = mine.position.z - u.prev.z;
    if (vx * vx + vz * vz > 1e-5) mine.rotation.y += shortestTurn(Math.atan2(-vx, -vz) - mine.rotation.y) * Math.min(1, dt * 6);
    u.prev.copy(mine.position);
    u.chomp += dt * (5 + u.anger * 9);
    const bite = reducedMotion.matches ? 0.5 : 0.5 + 0.5 * Math.sin(u.chomp);
    u.jawBottom.rotation.x = -(0.04 + (0.5 + u.anger * 0.15) * bite);
    u.jawTop.rotation.x = 0.06 * bite;
    u.body.scale.y = 0.92 - 0.08 * bite;
    mine.scale.setScalar(Math.min(1, age / 1.5));
    if (age > 1.5 && mine.position.distanceToSquared(state.position) < 1.65 ** 2) return true;
  }
  return false;
}

function showToast(message) {
  const toast = document.querySelector('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 1000);
}

const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
function harvestFeedback(position,kind,snake,local) {
  sparks.burst(position,kind);
  if(snake && !EFFECTS[kind])snake.growthAt=runTime;
  if(local) {
    sound.cue(kind);
    if(!EFFECTS[kind] && !reducedMotion.matches){
      document.querySelector('#length').animate([{transform:'scale(1.35)',color:'#ffe79c'},{transform:'scale(1)'}],{duration:330,easing:'ease-out'});
    }
  }
}

function setPaused(value) {
  if (gameOver) return;
  paused = value;
  if (paused) {
    document.querySelector('.message-eyebrow').textContent = MAPS[currentMap].title;
    document.querySelector('.message-card h1').textContent = 'Run paused';
    document.querySelector('.message-card p').textContent = 'Stage ' + (stageIndex(fruitEaten)+1) + ' · ' + fruitEaten + ' fruit collected';
    document.querySelector('#resume-button').textContent = 'Resume →';
  }
  document.querySelector('#message').classList.toggle('show', paused);
  document.querySelector('#status-text').textContent = paused ? 'PAUSED' : 'IN MOTION';
  document.querySelector('.status-pill').classList.toggle('paused', paused);
  document.querySelector('#pause-button').setAttribute('aria-label', paused ? 'Resume game' : 'Pause game');
}

function endRun(reason) {
  sound.cue('collision');sparks.burst(state.position,'collision');
  gameOver = true;
  paused = true;
  document.querySelector('.message-eyebrow').textContent = 'RUN COMPLETE';
  document.querySelector('.message-card h1').textContent = reason;
  document.querySelector('.message-card p').textContent = `You gathered ${score} points in stage ${stageIndex(fruitEaten) + 1} and grew to ${state.length} segments.`;
  document.querySelector('#resume-button').innerHTML = 'PLAY AGAIN <span>→</span>';
  document.querySelector('#message').classList.add('show');
  document.querySelector('#status-text').textContent = 'RUN COMPLETE';
  document.querySelector('.status-pill').classList.add('paused');
}

function resetGame() {
  gameOver = false; paused = false; fruitEaten = 0; runTime = 0; produceIndex = 0; refreshStage();
  state.position.set(0, -6, 0);
  state.direction.set(0.35, 0.08, -1).normalize();
  resetTrail();
  setScore(0);
  camera.position.copy(state.position).addScaledVector(state.direction,-7.5);
  camera.position.addScaledVector(bodyRight.crossVectors(state.direction,bodyWorldUp).normalize(),1.9);
  camera.position.y += 2.9;
  document.querySelector('.message-eyebrow').textContent = 'RUN PAUSED';
  document.querySelector('.message-card h1').textContent = 'Take a breath.';
  document.querySelector('.message-card p').textContent = 'Your orbit is waiting.';
  document.querySelector('#resume-button').innerHTML = 'RESUME RUN <span>→</span>';
  document.querySelector('#message').classList.remove('show');
  document.querySelector('#status-text').textContent = 'IN MOTION';
  document.querySelector('.status-pill').classList.remove('paused');
  buildMap(currentMap);
}

function axes() {
  let x = steering.x, y = steering.y;
  if (keyboard.has('a') || keyboard.has('arrowleft')) x -= 1;
  if (keyboard.has('d') || keyboard.has('arrowright')) x += 1;
  if (keyboard.has('w') || keyboard.has('arrowup')) y -= 1;
  if (keyboard.has('s') || keyboard.has('arrowdown')) y += 1;
  x = clamp(x, -1, 1); y = clamp(y, -1, 1);
  return [x,y];
}
function updateSteering(dt) {
  const [x,y]=axes();
  const up = bodyWorldUp;
  const right = bodyRight.crossVectors(state.direction, up).normalize();
  if (right.lengthSq() < 0.01) right.set(1, 0, 0);
  const yaw = -x * 2.35 * dt;
  const pitch = -y * 1.7 * dt;
  state.direction.applyAxisAngle(up, yaw).applyAxisAngle(right, pitch).normalize();
  if (!MOBILE && !mouse.active) steering.x *= Math.exp(-dt * 3.4), steering.y *= Math.exp(-dt * 3.4);
}

const bodyWorldUp = new THREE.Vector3(0, 1, 0);
const bodyTangent = new THREE.Vector3();
const bodyRight = new THREE.Vector3();
const bodyUp = new THREE.Vector3();
const bodyNormal = new THREE.Vector3();
const bodyCenterline = Array.from({ length: BODY_RINGS }, () => new THREE.Vector3());
const circle = Array.from({length:BODY_STRIDE},(_,i)=>[Math.cos(i*2*Math.PI/BODY_RADIALS),Math.sin(i*2*Math.PI/BODY_RADIALS)]);
function updateSnakeBody(snake=state, geometry=bodyGeometry) {
  const positions=geometry.attributes.position.array;
  const normals=geometry.attributes.normal.array;
  const activeRings = Math.min(BODY_RINGS, 1 + (snake.length - 1) * 2);
  let pathIndex = 0;
  let pathBeforeDistance = 0;
  let before = snake.position;
  let after = snake.trail[0];
  let pathAfterDistance = before.distanceTo(after);
  for (let ring = 0; ring < activeRings; ring++) {
    const targetDistance = 0.64 + ring * SEGMENT_SPACING * 0.5;
    while (pathAfterDistance < targetDistance && pathIndex < snake.trail.length - 1) {
      before = after;
      pathBeforeDistance = pathAfterDistance;
      after = snake.trail[++pathIndex];
      pathAfterDistance = pathBeforeDistance + before.distanceTo(after);
    }
    const pathLength = Math.max(0.0001, pathAfterDistance - pathBeforeDistance);
    bodyCenterline[ring].lerpVectors(before, after, clamp((targetDistance - pathBeforeDistance) / pathLength, 0, 1));
  }
  for (let ring = 0; ring < activeRings; ring++) {
    const center = bodyCenterline[ring];
    if (ring === 0) bodyTangent.subVectors(snake.position, bodyCenterline[1]);
    else bodyTangent.subVectors(bodyCenterline[ring - 1], bodyCenterline[Math.min(activeRings - 1, ring + 1)]);
    bodyTangent.normalize();
    if (bodyTangent.lengthSq() < 0.01) bodyTangent.copy(snake.direction);
    bodyRight.crossVectors(bodyTangent, bodyWorldUp).normalize();
    if (bodyRight.lengthSq() < 0.01) bodyRight.set(1, 0, 0);
    bodyUp.crossVectors(bodyRight, bodyTangent).normalize();
    const u = ring / Math.max(1, activeRings - 1);
    const taper = Math.pow(1 - u, .58);
    const phase=(runTime-(snake.growthAt ?? -Infinity)-u*.48)/.25;
    const swell=phase>0 && phase<1 && !reducedMotion.matches ? .27*Math.sin(Math.PI*phase) : 0;
    const radius=(0.045 + (0.43 - 0.04 * u) * taper)*(1+swell);
    const sway = .17 * Math.min(1, ring/4) * Math.sin(ring*.52-runTime*5);
    const centerX = center.x + bodyRight.x * sway, centerZ = center.z + bodyRight.z * sway;
    for (let side = 0; side <= BODY_RADIALS; side++) {
      const [cos,sin]=circle[side];
      bodyNormal.copy(bodyUp).multiplyScalar(cos).addScaledVector(bodyRight, sin);
      const vertex = ring * BODY_STRIDE + side;
      const pos = vertex * 3;
      positions[pos] = centerX - snake.position.x + bodyNormal.x * radius;
      positions[pos + 1] = center.y - snake.position.y + bodyNormal.y * radius;
      positions[pos + 2] = centerZ - snake.position.z + bodyNormal.z * radius;
      normals[pos] = bodyNormal.x; normals[pos + 1] = bodyNormal.y; normals[pos + 2] = bodyNormal.z;
    }
  }
  for (const attribute of [geometry.attributes.position, geometry.attributes.normal]) {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, activeRings * BODY_STRIDE * 3);
    attribute.needsUpdate = true;
  }
  geometry.setDrawRange(0, Math.max(0, (activeRings - 1) * BODY_RADIALS * 6));
}

const bearing = document.querySelector('#bearing');
const projected = new THREE.Vector3();
let bearingTime = 1;
function updateBearing(dt) {
  bearingTime += dt;
  if (bearingTime < .09) return;
  bearingTime = 0;
  if (!fruitMeshes.length) return;
  let nearest = fruitMeshes[0];
  for (const fruit of fruitMeshes) {
    if (fruit.position.distanceToSquared(state.position) < nearest.position.distanceToSquared(state.position)) nearest = fruit;
  }
  if (soloBoost && soloBoost.position.distanceToSquared(state.position) < nearest.position.distanceToSquared(state.position)) nearest=soloBoost;
  camera.updateMatrixWorld();
  projected.copy(nearest.position).applyMatrix4(camera.matrixWorldInverse);
  const facingAway = projected.z >= 0;
  projected.applyMatrix4(camera.projectionMatrix);
  let x = projected.x, y = projected.y;
  if (facingAway) { x = x <= 0 ? 1 : -1; y = 0; }
  const direction = Math.abs(x) > .6 ? (x < 0 ? '←' : '→') : Math.abs(y) > .6 ? (y < 0 ? '↓' : '↑') : '◇';
  const label = direction + '  ' + nearest.userData.name + ' · ' + Math.round(nearest.position.distanceTo(state.position)) + ' m';
  if (bearing.textContent !== label) bearing.textContent = label;
}

function updateSnake(dt, elapsed) {
  updateSteering(dt);
  const velocity = 7.4 * speed;
  state.position.addScaledVector(state.direction, velocity * dt);
  const last = state.trail[0];
  if (!last || last.distanceTo(state.position) >= SEGMENT_SPACING * 0.52) state.trail.unshift(state.trail.pop().copy(state.position));
  snakeRoot.position.copy(state.position);
  updateSnakeBody();
  headRoot.quaternion.setFromUnitVectors(forward, state.direction);
  updateSoloBoost(dt);
  for (const fruit of fruitMeshes) {
    fruit.position.y = fruit.userData.baseY + Math.sin(elapsed * 2.2 + fruit.position.x) * 0.17;
    fruit.rotation.y += dt * 0.48;
    fruit.scale.setScalar(1 + Math.sin(elapsed * 3 + fruit.position.z) * 0.06);
    if (fruit.position.distanceTo(state.position) < catchRadius(soloEffect)) {
      world.remove(fruit);
      fruitMeshes = fruitMeshes.filter(item => item !== fruit);
      state.length = Math.min(MAX_LENGTH, state.length + GROWTH_PER_FRUIT);
      const previousStage = stageIndex(fruitEaten);
      const points = reward(stages[previousStage].points,soloEffect);
      setScore(score + points);
      fruitEaten++;
      const index = stageIndex(fruitEaten);
      refreshStage();
      document.querySelector('#length').textContent = String(state.length).padStart(2, '0');
      spawnFruit();
      if (hazards.length < stages[index].hazards) addPatrol(fruitMeshes.at(-1));
      harvestFeedback(fruit.position,fruit.userData.name.toLowerCase(),state,true);
      if(index>previousStage)sound.cue('stage');
      showToast(index > previousStage ? 'Stage ' + (index+1) + ' · The chompers are awake' : fruit.userData.name + '  +' + points);
      break;
    }
  }

  chase(dt);
  // Collision rules are part of the local world simulation and can be mirrored server-side.
  const rNow = Math.hypot(state.position.x, state.position.z);
  const outsideArena = rNow > WORLD_RADIUS + wallBump(Math.atan2(state.position.z, state.position.x), state.position.y) - 0.45
    || state.position.y < -WORLD_HALF_HEIGHT + 0.45 + relief(state.position.x, state.position.z)
    || state.position.y > WORLD_HALF_HEIGHT - 0.45 - relief(state.position.x, state.position.z) * 1.15;
  updateBearing(dt);
  const hitObstacle = obstacleMeshes.some(o => {
    // Kill only when the head sphere (radius ~0.45) actually overlaps: the
    // obstacle radii now describe the visible surface, this is the head.
    return Math.hypot(o.center.x - state.position.x, o.center.z - state.position.z) < o.radius + 0.42
      && Math.abs(o.center.y - state.position.y) < o.verticalRadius + 0.42;
  });
  if (outsideArena) endRun('Arena boundary');
  else if (hitObstacle) endRun('Terrain collision');
  else if (updatePatrols(dt)) endRun('Chomped by a patrol');
  else if (hitsSelf()) endRun('Self collision');
}

// The head must not clip the body just behind it: tighter turns plus a longer
// snake mean real loops, and grazing arcs deserve a grace margin.
const SELF_HIT_RADIUS_SQ = 0.62 ** 2;
const SELF_MIN_ARC = 1.9;
function hitsSelf() {
  if (state.length < 12) return false;
  const maxArc = (state.length - 1) * SEGMENT_SPACING + 0.64;
  let arc = 0;
  let prev = state.position;
  for (const point of state.trail) {
    arc += prev.distanceTo(point);
    prev = point;
    if (arc > maxArc) return false;
    if (arc >= SELF_MIN_ARC && point.distanceToSquared(state.position) < SELF_HIT_RADIUS_SQ) return true;
  }
  return false;
}

const cameraOffset = new THREE.Vector3();
const desiredCamera = new THREE.Vector3();
const aim = new THREE.Vector3();
function chase(dt) {
  cameraOffset.copy(state.direction).multiplyScalar(-7.5);
  cameraOffset.y += 2.9;
  cameraOffset.addScaledVector(bodyRight.crossVectors(state.direction,bodyWorldUp).normalize(),1.9);
  desiredCamera.copy(state.position).add(cameraOffset);
  desiredCamera.y = clamp(desiredCamera.y,-WORLD_HALF_HEIGHT+.4,WORLD_HALF_HEIGHT-.4);
  const radial = Math.hypot(desiredCamera.x,desiredCamera.z);
  const wallHere = WORLD_RADIUS + wallBump(Math.atan2(desiredCamera.z, desiredCamera.x), desiredCamera.y) - 1.1;
  if (radial > wallHere) { desiredCamera.x *= wallHere/radial; desiredCamera.z *= wallHere/radial; }
  // The follow camera never tunnels through arena geometry.
  for (const o of obstacleMeshes) {
    const dx = desiredCamera.x - o.center.x, dz = desiredCamera.z - o.center.z;
    const dd = dx * dx + dz * dz;
    const clear = o.radius + 2.4;
    if (dd < clear * clear && Math.abs(desiredCamera.y - o.center.y) < o.verticalRadius + 4) {
      const d = Math.sqrt(dd) || 0.001;
      desiredCamera.x += dx / d * (clear - d);
      desiredCamera.z += dz / d * (clear - d);
    }
  }
  camera.position.lerp(desiredCamera, 1 - Math.exp(-dt * 3.2));
  aim.copy(state.position).addScaledVector(state.direction, 5.5);
  aim.y += .45;
  camera.lookAt(aim);
  headLight.position.copy(state.position).addScaledVector(state.direction, 1.6);
  headLight.position.y += 1.1;
  auraLight.position.copy(state.position).addScaledVector(state.direction, 0.4);
  auraLight.position.y += 1.3;
  mouthTorch.position.copy(state.position).addScaledVector(state.direction, 0.6);
  mouthTorch.position.y += 0.05;
  mouthAim.position.copy(state.position).addScaledVector(state.direction, 13);
  mouthAim.position.y += 1.4;
  beamGroup.position.copy(mouthTorch.position);
  beamGroup.quaternion.setFromUnitVectors(forward, state.direction);
}

function animate(time) {
  requestAnimationFrame(animate);
  const rawDt = Math.max(0, (time - (animate.last ?? time)) / 1000);
  animate.last = time;
  // Scale down the render target only when the phone repeatedly misses frames.
  if (MOBILE && rawDt > 0 && rawDt < 0.25) {
    animate.qualityTime ??= time;
    animate.qualityTotal = (animate.qualityTotal || 0) + rawDt;
    animate.qualityFrames = (animate.qualityFrames || 0) + 1;
    if (time - animate.qualityTime > 2200 && animate.qualityFrames > 12) {
      const averageFrame = animate.qualityTotal / animate.qualityFrames;
      const previousScale = mobileScaleIndex;
      if (averageFrame > 0.042 && mobileScaleIndex < mobileScales.length - 1) mobileScaleIndex++;
      else if (averageFrame < 0.029 && mobileScaleIndex > 0) mobileScaleIndex--;
      if (mobileScaleIndex !== previousScale) { setRenderScale(); renderer.setSize(innerWidth, innerHeight); }
      animate.qualityTime = time; animate.qualityTotal = 0; animate.qualityFrames = 0;
    }
  } else if (rawDt >= 0.25) {
    animate.qualityTime = time; animate.qualityTotal = 0; animate.qualityFrames = 0;
  }
  // Carry movement across slower mobile frames so the snake does not enter slow motion.
  const dt = Math.min(rawDt, 0.12);
  if (race?.joined) {
    if(race.playing) { const [x,y]=mixer.open?[0,0]:axes();race.tick(time,x,y);drawRace(dt); }
  } else if (!paused && !gameOver && !mixer.open) updateSnake(dt, time / 1000);
  else {
    camera.lookAt(aim.copy(state.position).addScaledVector(state.direction, 5));
  }
  // Menus still refresh when textures finish loading, without continuously drawing a static arena.
  const inPlay = race?.joined ? race.playing : !paused && !gameOver;
  const moving=inPlay && (race?.joined || !mixer.open);
  sound.scene(inPlay || mixer.open,currentMap,race?.playing ? 2 : Math.min(2,stageIndex(fruitEaten)));
  const animating=sparks.tick(moving || gameOver ? dt : 0,canvas.height);
  if (moving || (animating && gameOver) || time-(animate.lastDraw ?? -1000)>=250) {
    ambience.update(dt);
    bubbleVents.update(dt);
    breath.update(dt, breathOrigin.copy(state.position).addScaledVector(state.direction, .7), inPlay && !race?.joined);
    if (inPlay) fxTime += dt;
    powerFx.update(fxTime, state.position, state.direction, soloEffect);
    water.update(time / 1000);
    if (waterPass) waterPass.update(time / 1000);
    torches.animate(time / 1000);
    if (MAPS[currentMap].dark) {
      const flick = 0.86 + 0.09 * Math.sin(time * 0.011) + 0.06 * Math.sin(time * 0.037 + 2);
      headLight.intensity = 340 * flick;
      auraLight.intensity = 170 * flick;
      mouthTorch.intensity = 380 * flick;
      beamMaterials[0].opacity = 0.055 * flick;
      beamMaterials[1].opacity = 0.08 * flick;
    } else {
      headLight.intensity = 10;
      auraLight.intensity = 0;
      mouthTorch.intensity = 0;
    }
    beamGroup.visible = !!MAPS[currentMap].dark;
    if (composer) composer.render();
    else renderer.render(scene,camera);
    animate.lastDraw=time;
  }
}

function setMouseSteering(event) {
  const rect = canvas.getBoundingClientRect();
  mouse.x = (event.clientX - rect.left) / rect.width * 2 - 1;
  mouse.y = (event.clientY - rect.top) / rect.height * 2 - 1;
  if (mouse.active) { steering.x = clamp(mouse.x * 1.15, -1, 1); steering.y = clamp(mouse.y * 1.15, -1, 1); }
}
canvas.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') mouse.active = true; });
canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') mouse.active = false; });
window.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') setMouseSteering(e); });
canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') { e.preventDefault(); mouse.active = true; setMouseSteering(e); } });
window.addEventListener('keydown', e => {
  if(mixer.open || document.querySelector('#race-dialog').open || e.target.tagName==='INPUT')return;
  const key = e.key.toLowerCase();
  if (['arrowup','arrowdown','arrowleft','arrowright',' '].includes(key)) e.preventDefault();
  keyboard.add(key);
  if (key === 'f') toggleFullscreen();
  if (!race?.joined && (key === ' ' || key === 'escape')) setPaused(!paused);
  if (!race?.joined && key === 'p') setPaused(!paused);
  if (!race?.joined && key === 'r' && (gameOver || !paused)) resetGame();
});
window.addEventListener('keyup', e => keyboard.delete(e.key.toLowerCase()));

const joystick = document.querySelector('#joystick');
const knob = document.querySelector('#joy-knob');
let joyPointer = null;
function moveJoy(e) {
  const rect = joystick.getBoundingClientRect();
  const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
  const dx = e.clientX - cx, dy = e.clientY - cy, max = rect.width * 0.34;
  const len = Math.hypot(dx, dy), factor = len > max ? max / len : 1;
  const x = dx * factor, y = dy * factor;
  knob.style.transform = `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))`;
  steering.x = clamp(x / max, -1, 1); steering.y = clamp(y / max, -1, 1);
}
joystick.addEventListener('pointerdown', e => { e.preventDefault(); joyPointer = e.pointerId; joystick.setPointerCapture(e.pointerId); moveJoy(e); });
joystick.addEventListener('pointermove', e => { if (joyPointer === e.pointerId) moveJoy(e); });
function releaseJoy() { joyPointer = null; steering.x = 0; steering.y = 0; knob.style.transform = 'translate(-50%,-50%)'; }
joystick.addEventListener('pointerup', releaseJoy); joystick.addEventListener('pointercancel', releaseJoy); joystick.addEventListener('lostpointercapture', releaseJoy);

document.querySelector('#pause-button').addEventListener('click', () => setPaused(!paused));
document.querySelector('#resume-button').addEventListener('click', () => {sound.unlock(); sound.cue('start');gameOver ? resetGame() : setPaused(false);});
document.querySelector('#restart-button').addEventListener('click', resetGame);

// Fullscreen with the game surface locked down: while in (or entering)
// fullscreen the browser keeps the pointer inside the page and the
// selectstart guard below stops drag-selection of HUD text.
const fullscreenButton = document.querySelector('#fullscreen-button');
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {
    fullscreenButton.title = 'Fullscreen is not available in this frame';
  });
}
fullscreenButton.addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', () => {
  const on = !!document.fullscreenElement;
  fullscreenButton.classList.toggle('is-fullscreen', on);
  fullscreenButton.title = on ? 'Exit fullscreen (Esc)' : 'Fullscreen';
  fullscreenButton.setAttribute('aria-label', on ? 'Exit fullscreen' : 'Enter fullscreen');
});
// Keep drags on the game surface from starting a text selection or a ghost image.
const inDialog = node => node && typeof node.closest === 'function' && node.closest('dialog');
document.addEventListener('selectstart', e => {
  if (!inDialog(e.target)) e.preventDefault();
});
document.addEventListener('dragstart', e => {
  if (!inDialog(e.target)) e.preventDefault();
});
const mixer=document.querySelector('#audio-mixer');
function openMixer() {
  sound.unlock();keyboard.clear();releaseJoy();steering.x=steering.y=0;
  mixer.showModal();
}
document.querySelectorAll('[data-open-audio]').forEach(button=>button.addEventListener('click',openMixer));
for(const key of ['music','effects']){
  const slider=document.querySelector('#volume-'+key);
  const output=document.querySelector('#value-'+key);
  slider.value=sound.mix[key];output.value=slider.value+'%';
  slider.addEventListener('input',()=>{
    sound.volume(key,Number(slider.value));output.value=slider.value+'%';
  });
  if(key==='effects')slider.addEventListener('change',()=>sound.cue('apple'));
}
document.querySelector('#maps-toggle').addEventListener('click', event => {
  const open = document.querySelector('#app').classList.toggle('choosing-map');
  event.currentTarget.setAttribute('aria-expanded', String(open));
  if (open && !paused) setPaused(true);
});
document.querySelectorAll('.map-option').forEach(button => button.addEventListener('click', () => {
  document.querySelector('#app').classList.remove('choosing-map');
  document.querySelector('#maps-toggle').setAttribute('aria-expanded', 'false');
  if (button.dataset.map === currentMap) return;
  currentMap = button.dataset.map;
  resetGame();
}));
window.addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); setRenderScale(); renderer.setSize(innerWidth, innerHeight); composer?.setSize(innerWidth, innerHeight); });

const peers=new Map();
const raceItems=new Map();
let mySlot=0;
const forward=new THREE.Vector3(0,0,-1);
const green=headMaterial.color.clone();
const shellColor=bodyMaterial.color.clone();
const collarGeometry = new THREE.TorusGeometry(.38,.045,7,28);
function racerCollar(slot) {
  const mesh=new THREE.Mesh(collarGeometry,new THREE.MeshBasicMaterial({color:RACERS[slot].color}));
  mesh.position.z=.42;
  return mesh;
}
let localCollar;
function removePeer(peer) {
  if(peer.root!==snakeRoot) {
    world.remove(peer.root);peer.geometry.dispose();peer.tint.dispose();peer.head.children.at(-1).material.dispose();
  }
}
function clearRace() {
  sparks.clear();
  for(const peer of peers.values())removePeer(peer);
  peers.clear();
  for(const item of raceItems.values())world.remove(item);
  raceItems.clear();fruitMeshes=[];
}
function makePeer(slot) {
  let root=snakeRoot, head=headRoot, geometry=bodyGeometry, snake=state,tint;
  if(slot!==mySlot) {
    root=new THREE.Group();head=headRoot.clone();geometry=bodyGeometry.clone();
    tint=bodyMaterial.clone();tint.vertexColors=false;tint.color.setHex(RACERS[slot].color);
    tint.emissive.setHex(RACERS[slot].color);tint.emissiveIntensity=.28;
    head.children[0].material=tint;
    if(localCollar)head.remove(head.getObjectByName('local-collar'));
    head.add(racerCollar(slot));
    const body=new THREE.Mesh(geometry,tint);body.frustumCulled=false;
    root.add(head,body);world.add(root);
    snake={position:new THREE.Vector3(),direction:new THREE.Vector3(),length:5,trail:[]};
  }
  return {root,head,geometry,snake,tint,target:new THREE.Vector3(),facing:new THREE.Vector3(),life:-1};
}
function raceItem(item) {
  let mesh=raceItems.get(item.id);
  if(!mesh) {
    const template=boosts[item.kind] || produce[['apple','pear','mandarin'].indexOf(item.kind)];
    mesh=template.clone();world.add(mesh);raceItems.set(item.id,mesh);
    if(!boosts[item.kind])fruitMeshes.push(mesh);
  }
  mesh.position.set(item.x,item.y,item.z);
}
function drawRace(dt) {
  runTime+=dt;
  const alpha=1-Math.exp(-dt*22);
  for(const peer of peers.values()) {
    const {snake,head,root,geometry}=peer;
    snake.position.lerp(peer.target,alpha);snake.direction.lerp(peer.facing,alpha).normalize();
    if(snake.trail[0].distanceToSquared(snake.position)>.09){
      snake.trail.unshift(snake.trail.pop().copy(snake.position));
    }
    root.position.copy(snake.position);
    head.quaternion.setFromUnitVectors(forward,snake.direction);
    updateSnakeBody(snake,geometry);
  }
  for (const mesh of raceItems.values()) mesh.rotation.y+=dt*.7;
  chase(dt);updateBearing(dt);
}
race=setupRooms({
  pause(){keyboard.clear();releaseJoy();if(!race?.joined && !paused && !gameOver)setPaused(true);},
  map:()=>currentMap,
  join(map,slot){
    mySlot=slot; gameOver=false;paused=true;
    localCollar=racerCollar(slot);localCollar.name='local-collar';headRoot.add(localCollar);
    bodyMaterial.color.setHex(RACERS[slot].color);
    document.body.classList.add('racing');document.querySelector('#message').classList.remove('show');
    document.querySelector('#mode').textContent='HARVEST RACE';document.querySelector('#status-text').textContent=RACERS[slot].name;
    buildMap(map);
  },
  finish(won){sound.cue(won?'win':'finish');},
  start(){sound.cue('start');clearRace();setScore(0);runTime=0;effectHud(null,0);showToast('First to 100 · '+RACERS[mySlot].name);},
  members(slots){for(const [slot,peer] of peers)if(!slots.includes(slot)){removePeer(peer);peers.delete(slot);}},
  items(items){items.forEach(raceItem);},
  pickup(msg,slot){
    const item=raceItems.get(msg.item.id);
    if(item)harvestFeedback(item.position,msg.kind,peers.get(msg.slot)?.snake,msg.slot===slot);
    raceItem(msg.item);
    if(msg.slot===slot)showToast(EFFECTS[msg.kind]?.name || '+'+msg.points);
  },
  frame(players,slot){
    for(const p of players){
      if(!peers.has(p.slot))peers.set(p.slot,makePeer(p.slot));
      const peer=peers.get(p.slot),snake=peer.snake;
      peer.target.set(p.x,p.y,p.z);
      peer.facing.set(Math.sin(p.yaw)*Math.cos(p.pitch),Math.sin(p.pitch),-Math.cos(p.yaw)*Math.cos(p.pitch));
      if(peer.life!==p.life){
        if(peer.life>=0) {
          sparks.burst(snake.position,'collision');
          if(p.slot===slot){sound.cue('collision');showToast('Collision · Respawn');}
        }
        snake.growthAt=-Infinity;
        peer.life=p.life;snake.position.copy(peer.target);snake.direction.copy(peer.facing);
        snake.trail=Array.from({length:164},(_,i)=>peer.target.clone().addScaledVector(peer.facing,-i*.32));
        if(p.slot===slot)camera.position.copy(peer.target).addScaledVector(peer.facing,-7.5).y+=2.9;
      }
      snake.length=Math.min(MAX_LENGTH,5+p.catches*2);
      if(p.slot===slot){
        if(score!==p.score)setScore(p.score);
        const length=String(snake.length).padStart(2,'0');
        if(document.querySelector('#length').textContent!==length)document.querySelector('#length').textContent=length;
        soloEffect=p.effect||null;effectTime=p.remaining||0; // server-driven, also feeds the power FX
        effectHud(p.effect,p.remaining);
        headMaterial.color.setHex(RACERS[slot].color);
      }
    }
  },
  leave(){
    clearRace();headMaterial.color.copy(green);bodyMaterial.color.copy(shellColor);
    headRoot.remove(localCollar);localCollar.material.dispose();localCollar=null;
    document.body.classList.remove('racing');document.querySelector('#mode').textContent='SOLO RUN';
    resetGame();setPaused(true);
  }
});
document.querySelector('#length').textContent = String(state.length).padStart(2, '0');
refreshStage();
{ const wanted = new URLSearchParams(location.search).get('map'); buildMap(wanted in MAPS ? wanted : 'reef'); } // accepts ?map=crystal/garden deep links
{ const fx = new URLSearchParams(location.search).get('fx'); if (fx in EFFECTS) { soloEffect = fx; effectTime = 999; } } // ?fx=magnet|double previews the power FX;
camera.position.copy(state.position).addScaledVector(state.direction,-7.5);
camera.position.addScaledVector(bodyRight.crossVectors(state.direction,bodyWorldUp).normalize(),1.9);
camera.position.y += 2.6;
updateSnake(0,0);
if (!new URLSearchParams(location.search).get('run')) setPaused(true); // ?run=1 starts the swim immediately (preview link)
document.querySelector('.message-eyebrow').textContent = MAPS[currentMap].title;
document.querySelector('.message-card h1').textContent = 'Orbit Snake';
document.querySelector('.message-card p').textContent = 'Collect the fruit. After three catches, angry chompers start patrolling the harvest.';
document.querySelector('#resume-button').textContent = 'Start run →';
animate(0);
