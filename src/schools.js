// Ambient schools of tiny fish. Pure background life: they are never
// collidable (they don't join obstacleMeshes), and they freeze on menus
// with the rest of the habitat ambience.
import * as THREE from 'three';
import { floorY, roofY, HEIGHT } from './habitat.js';

const TAU = Math.PI * 2;

// A herring silhouette: a flat diamond body and a fan tail, about 0.35 m
// long. Double-sided, so it catches the eye as it banks while turning.
function minnowGeometry() {
  const pos = [];
  const at = (x, y, z) => { pos.push(x, y, z); return pos.length / 3 - 1; };
  const nose = at(0, 0, -0.17), left = at(-0.045, 0, 0), right = at(0.045, 0, 0),
    stem = at(0, 0, 0.08), tailA = at(-0.06, 0, 0.16), tailB = at(0.06, 0, 0.16);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setIndex([nose, left, stem, nose, stem, right, stem, tailA, tailB]);
  geometry.computeVertexNormals();
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.2);
  return geometry;
}

const PALETTES = {
  reef: { a: 0xf2c14e, b: 0xbfe8d8, speed: 1, seed: 51423 }, // gold and silver runs
  crystal: { a: 0x9d93c9, b: 0xe4def8, speed: 0.7, seed: 90217 }, // pale blind fish
};

export function createSchools(mobile) {
  const GROUPS = mobile ? 4 : 6;
  const PER = mobile ? 22 : 34;
  const TOTAL = GROUPS * PER;
  const mesh = new THREE.InstancedMesh(
    minnowGeometry(),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    TOTAL,
  );
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.visible = false;

  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';
  const tint = new THREE.Color();
  const groups = Array.from({ length: GROUPS }, () => ({
    home: new THREE.Vector3(),
    center: new THREE.Vector3(),
    flee: new THREE.Vector3(),
    away: new THREE.Vector3(),
    wander: [Math.random(), Math.random(), Math.random()], // phases, seeded below
    spin: 0, dir: 1,
    fish: Array.from({ length: PER }, () => ({
      ph: 0, radius: 1, speed: 1, yAmp: 0.3, yPh: 0, size: 1,
      pos: new THREE.Vector3(), prev: new THREE.Vector3(), ready: false,
    })),
  }));

  let clock = 0;
  let mapKey = 'reef';

  function layout(key) {
    let s = PALETTES[key].seed >>> 0;
    const rand = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    const { a, b, speed } = PALETTES[key];
    groups.forEach((g, gi) => {
      const angle = rand() * TAU;
      const radius = 9 + rand() * 18;
      g.home.set(Math.cos(angle) * radius, -9 + rand() * 17, Math.sin(angle) * radius);
      g.spin = (rand() < 0.5 ? -1 : 1) * (0.05 + rand() * 0.07);
      g.dir = rand() < 0.5 ? -1 : 1;
      g.wander = [rand() * TAU, rand() * TAU, rand() * TAU];
      for (let i = 0; i < PER; i++) {
        const fish = g.fish[i];
        fish.ph = rand() * TAU;
        // Tight core, loose edges: squares bias the bell toward the leader.
        fish.radius = 0.35 + rand() * rand() * 2.3;
        // One heading per school: fish travel with the run, only lagging or surging.
        fish.speed = speed * g.dir * (0.8 + rand() * 0.5);
        fish.yAmp = 0.16 + rand() * 0.5;
        fish.yPh = rand() * TAU;
        fish.size = 0.75 + rand() * 0.6;
        fish.ready = false;
        tint.setHex(rand() < 0.5 ? a : b).multiplyScalar(0.7 + rand() * 0.55);
        mesh.setColorAt(gi * PER + i, tint);
      }
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  return {
    object: mesh,
    setMap(key) {
      const palette = PALETTES[key];
      mapKey = key;
      mesh.visible = !!palette; // the garden is sky: fish stay below it
      if (palette) layout(key);
    },
    update(dt, snakePosition) {
      if (!mesh.visible) return;
      clock += Math.min(dt, 0.1);
      const t = clock;
      let index = 0;
      for (const g of groups) {
        g.center.set(
          g.home.x + Math.sin(t * 0.11 + g.wander[0]) * 4.4,
          g.home.y + Math.sin(t * 0.16 + g.wander[1]) * 2.7,
          g.home.z + Math.cos(t * 0.09 + g.wander[2]) * 4.4,
        );
        // Schools scatter from the snake and re-group as the panic fades.
        g.flee.multiplyScalar(Math.exp(-dt * 0.7));
        const distance = g.center.distanceTo(snakePosition);
        if (distance < 11) {
          g.away.subVectors(g.center, snakePosition).normalize();
          g.flee.addScaledVector(g.away, (11 - distance) * dt * 2.2);
          g.flee.clampLength(0, 9);
        }
        g.center.add(g.flee);
        const flat = Math.hypot(g.center.x, g.center.z);
        if (flat > 30) g.center.multiplyScalar(30 / flat);
        g.center.y = Math.min(
          Math.min(roofY(mapKey, g.center.x, g.center.z), HEIGHT) - 2.6,
          Math.max(g.center.y, floorY(g.center.x, g.center.z) + 2.6),
        );
        const scatter = 1 + g.flee.length() * 0.2;
        const spin = t * g.spin;
        const cos = Math.cos(spin), sin = Math.sin(spin);
        for (const fish of g.fish) {
          const a = t * fish.speed + fish.ph;
          const ox = Math.cos(a) * fish.radius * scatter;
          const oz = Math.sin(a) * fish.radius * 0.72 * scatter;
          fish.pos.set(
            g.center.x + ox * cos - oz * sin,
            g.center.y + Math.sin(a * 2 + fish.yPh) * fish.yAmp,
            g.center.z + ox * sin + oz * cos,
          );
          dummy.position.copy(fish.pos);
          if (fish.ready) {
            const vx = fish.pos.x - fish.prev.x, vy = fish.pos.y - fish.prev.y,
              vz = fish.pos.z - fish.prev.z;
            const flat2 = Math.hypot(vx, vz);
            if (flat2 > 1e-4) {
              // The nose faces -Z: yaw maps -Z onto the heading, pitch rides it.
              dummy.rotation.set(
                -Math.atan2(vy, flat2),
                Math.atan2(-vx, -vz) + Math.sin(t * 7 + fish.ph) * 0.18, // tail waggle
                0,
              );
            }
          }
          dummy.scale.setScalar(fish.size);
          dummy.updateMatrix();
          mesh.setMatrixAt(index++, dummy.matrix);
          fish.prev.copy(fish.pos);
          fish.ready = true;
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
