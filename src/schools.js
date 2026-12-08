// Ambient swarm life. Purely decorative: never in obstacleMeshes, so nothing
// here bites. Reefs hold schooling minnows; the cavern holds glow-bugs that
// hover, pulse and scatter. Butterflies circle the garden trees.
import * as THREE from 'three';
import { createButterflies } from './butterflies.js';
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

// A lantern: a tiny faceted bead, additive, so it smoulders in the dark.
function moteGeometry() {
  const geometry = new THREE.OctahedronGeometry(0.09, 0);
  geometry.computeBoundingSphere();
  return geometry;
}

const BIOMES = {
  reef: { kind: 'fish', seed: 51423, a: 0xf2c14e, b: 0xbfe8d8,
    groups: [6, 4], per: [34, 22], speed: 1 },
  crystal: { kind: 'bug', seed: 90217, a: 0x9effc9, b: 0xc9b8ff,
    groups: [8, 5], per: [10, 7], speed: 0.5 },
};

export function createSchools(mobile) {
  const fishMesh = new THREE.InstancedMesh(
    minnowGeometry(),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    6 * 34,
  );
  const bugMesh = new THREE.InstancedMesh(
    moteGeometry(),
    new THREE.MeshBasicMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }),
    8 * 10,
  );
  for (const mesh of [fishMesh, bugMesh]) {
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.visible = false;
  }
  const object = new THREE.Group();
  const butterflies = createButterflies(mobile);
  object.add(fishMesh, bugMesh, butterflies.mesh);

  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';
  const tint = new THREE.Color();
  const scratch = new THREE.Vector3();

  let kind = null;
  let groups = [];
  let clock = 0;
  let mapKey = 'reef';

  function seeded(n) {
    let s = n >>> 0;
    return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  }

  function layout(key) {
    const biome = BIOMES[key];
    const rand = seeded(biome.seed);
    kind = biome.kind;
    fishMesh.visible = bugMesh.visible = false;
    const mesh = biome.kind === 'fish' ? fishMesh : bugMesh;
    mesh.visible = true;
    const count = biome.groups[mobile ? 1 : 0];
    const per = biome.per[mobile ? 1 : 0];
    mesh.count = count * per;
    groups = [];
    for (let g = 0; g < count; g++) {
      const angle = rand() * TAU, radius = 9 + rand() * 18;
      const group = {
        home: new THREE.Vector3(Math.cos(angle) * radius, -9 + rand() * 17, Math.sin(angle) * radius),
        center: new THREE.Vector3(),
        flee: new THREE.Vector3(),
        wander: [rand() * TAU, rand() * TAU, rand() * TAU],
        spin: (rand() < 0.5 ? -1 : 1) * (0.05 + rand() * 0.07),
        dir: rand() < 0.5 ? -1 : 1,
        members: [],
      };
      for (let i = 0; i < per; i++) {
        tint.setHex(rand() < 0.5 ? biome.a : biome.b);
        if (biome.kind === 'fish') {
          tint.multiplyScalar(0.7 + rand() * 0.55);
          mesh.setColorAt(g * per + i, tint);
          // One heading per school: fish travel with the run, lagging or surging.
          group.members.push({
            ph: rand() * TAU, radius: 0.35 + rand() * rand() * 2.3,
            speed: biome.speed * group.dir * (0.8 + rand() * 0.5),
            yAmp: 0.16 + rand() * 0.5, yPh: rand() * TAU, size: 0.75 + rand() * 0.6,
            pos: new THREE.Vector3(), prev: new THREE.Vector3(), ready: false,
          });
        } else {
          tint.multiplyScalar(0.6 + rand() * 0.55); // some embers burn dim
          mesh.setColorAt(g * per + i, tint);
          const bug = {
            off: new THREE.Vector3((rand() - .5) * 4.4, (rand() - .5) * 2.6, (rand() - .5) * 4.4),
            target: new THREE.Vector3(),
            until: rand() * 4,
            flutter: rand() * TAU, rate: 0.5 + rand() * 0.9,
            tw: rand() * TAU, twF: 1.6 + rand() * 2.4,
            pos: new THREE.Vector3(group.home.x, group.home.y, group.home.z).add(
              new THREE.Vector3((rand() - .5) * 4, (rand() - .5) * 2, (rand() - .5) * 4)),
            vel: new THREE.Vector3(),
          };
          bug.target.copy(bug.off);
          group.members.push(bug);
        }
      }
      groups.push(group);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  // Group anchor: wander, panic away from the snake, then stay in open water.
  function anchor(group, dt, snakePosition) {
    const t = clock;
    group.center.set(
      group.home.x + Math.sin(t * 0.11 + group.wander[0]) * 4.4,
      group.home.y + Math.sin(t * 0.16 + group.wander[1]) * 2.7,
      group.home.z + Math.cos(t * 0.09 + group.wander[2]) * 4.4,
    );
    group.flee.multiplyScalar(Math.exp(-dt * 0.7));
    const distance = group.center.distanceTo(snakePosition);
    if (distance < 11) {
      scratch.subVectors(group.center, snakePosition).normalize();
      group.flee.addScaledVector(scratch, (11 - distance) * dt * 2.2);
      group.flee.clampLength(0, 9);
    }
    group.center.add(group.flee);
    const flat = Math.hypot(group.center.x, group.center.z);
    if (flat > 30) group.center.multiplyScalar(30 / flat);
    group.center.y = Math.min(
      Math.min(roofY(mapKey, group.center.x, group.center.z), HEIGHT) - 2.6,
      Math.max(group.center.y, floorY(group.center.x, group.center.z) + 2.6),
    );
    return distance;
  }

  return {
    object,
    setMap(key, trees, obstacles) {
      butterflies.mesh.visible = key === 'garden';
      if (butterflies.mesh.visible) butterflies.reset(trees, obstacles);
      mapKey = key;
      kind = BIOMES[key] ? BIOMES[key].kind : null;
      fishMesh.visible = bugMesh.visible = false;
      if (kind) layout(key);
    },
    update(dt, snakePosition) {
      if (butterflies.mesh.visible) { butterflies.update(Math.min(dt, .1), snakePosition); return; }
      if (!kind) return;
      clock += Math.min(dt, 0.1);
      const t = clock;
      const step = Math.min(dt, 0.1);
      let index = 0;
      const mesh = kind === 'fish' ? fishMesh : bugMesh;
      for (const group of groups) {
        const near = anchor(group, step, snakePosition);
        // Panic widens the formation while the adrenaline is up.
        const scatter = 1 + group.flee.length() * 0.2;
        const spin = t * group.spin;
        const cos = Math.cos(spin), sin = Math.sin(spin);
        for (const m of group.members) {
          if (kind === 'fish') {
            const a = t * m.speed + m.ph;
            const ox = Math.cos(a) * m.radius * scatter;
            const oz = Math.sin(a) * m.radius * 0.72 * scatter;
            m.pos.set(
              group.center.x + ox * cos - oz * sin,
              group.center.y + Math.sin(a * 2 + m.yPh) * m.yAmp,
              group.center.z + ox * sin + oz * cos,
            );
            dummy.position.copy(m.pos);
            if (m.ready) {
              const vx = m.pos.x - m.prev.x, vy = m.pos.y - m.prev.y, vz = m.pos.z - m.prev.z;
              const flat2 = Math.hypot(vx, vz);
              if (flat2 > 1e-4) {
                // The nose faces -Z: yaw maps -Z onto the heading, pitch rides it.
                dummy.rotation.set(-Math.atan2(vy, flat2),
                  Math.atan2(-vx, -vz) + Math.sin(t * 7 + m.ph) * 0.18, 0); // tail waggle
              }
            }
            dummy.scale.setScalar(m.size);
            m.prev.copy(m.pos);
            m.ready = true;
          } else {
            // Each bug loiters around a drifting offset and re-decides where
            // to hover every few seconds; the snake's light sends them off.
            if (t > m.until) {
              m.until = t + 1.4 + Math.sin(t * 3.7 + m.tw) * 0.5 + Math.random() * 2.6;
              scratch.set(Math.sin(m.flutter * 91.7 + t * 0.13) * 2.3,
                Math.sin(m.tw * 57.3 + t * 0.17) * 1.4,
                Math.cos(m.flutter * 73.1 + t * 0.11) * 2.3);
              if (near < 10) {
                scratch.subVectors(m.pos, snakePosition).clampLength(2, 6);
              }
              m.target.copy(group.center).add(scratch);
            }
            m.vel.lerp(scratch.subVectors(m.target, m.pos).multiplyScalar(0.5), step * 1.4);
            m.pos.addScaledVector(m.vel, step);
            const fl = 0.14 * Math.sin(t * 6.5 * m.rate + m.flutter);
            dummy.position.set(
              m.pos.x + fl,
              m.pos.y + 0.1 * Math.sin(t * 5.1 * m.rate + m.tw),
              m.pos.z + 0.14 * Math.cos(t * 6.1 * m.rate + m.flutter),
            );
            dummy.rotation.set(0, t * 0.7 + m.tw, 0);
            // Fireflies pulse: a bright beat, then a long dim watch.
            const beat = Math.max(0, Math.sin(t * m.twF + m.tw));
            dummy.scale.setScalar(0.6 + 1.9 * beat * beat);
          }
          dummy.updateMatrix();
          mesh.setMatrixAt(index++, dummy.matrix);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
