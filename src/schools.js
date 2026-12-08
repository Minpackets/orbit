// Ambient swarm life. Purely decorative: never in obstacleMeshes, so nothing
// here bites. Reefs hold schooling minnows; the cavern holds glow-bugs that
// hover, pulse and scatter. Butterflies circle the garden trees.
import * as THREE from 'three';
import { createReefFish } from './reef-fish.js';
import { createCaveFireflies } from './cave-fireflies.js';
import { createButterflies } from './butterflies.js';
import { floorY, roofY, HEIGHT } from './habitat.js';

const TAU = Math.PI * 2;

const BIOMES = {
  reef: { kind: 'fish', seed: 51423, a: 0xffd4a1, b: 0xb7e6e7,
    groups: [6, 4], per: [25, 14] },
  crystal: { kind: 'bug', seed: 90217, a: 0xa4ef71, b: 0x75ebbc,
    groups: [8, 5], per: [9, 6] },
};

export function createSchools(mobile) {
  const clock = { value: 0 };
  const fishMesh = createReefFish(6 * 25, clock);
  const { body: bugMesh, halo } = createCaveFireflies(8 * 9, clock);
  for (const mesh of [fishMesh, bugMesh, halo]) {
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.visible = false;
  }
  const object = new THREE.Group();
  const butterflies = createButterflies(mobile);
  object.add(fishMesh, bugMesh, halo, butterflies.mesh);

  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';
  const tint = new THREE.Color();
  const scratch = new THREE.Vector3();

  let kind = null;
  let groups = [];
  let mapKey = 'reef';

  function seeded(n) {
    let s = n >>> 0;
    return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  }

  function layout(key) {
    const biome = BIOMES[key];
    const rand = seeded(biome.seed);
    kind = biome.kind;
    const mesh = biome.kind === 'fish' ? fishMesh : bugMesh;
    mesh.visible = true;
    const count = biome.groups[mobile ? 1 : 0];
    const per = biome.per[mobile ? 1 : 0];
    mesh.count = count * per;
    if (kind === 'bug') {
      halo.visible = true;
      halo.count = mesh.count;
    }
    groups = [];
    for (let g = 0; g < count; g++) {
      const angle = rand() * TAU, radius = g === 0 ? 6 : 12 + rand() * 13;
      const group = {
        home: new THREE.Vector3(g === 0 ? 3 : Math.cos(angle) * radius, g === 0 ? -3.8 : -8 + rand() * 15,
          g === 0 ? -7 : Math.sin(angle) * radius),
        center: new THREE.Vector3(),
        flee: new THREE.Vector3(),
        wander: [rand() * TAU, rand() * TAU, rand() * TAU],
        heading: 0,
        previous: new THREE.Vector3(),
        members: [],
      };
      for (let i = 0; i < per; i++) {
        tint.setHex(rand() < 0.5 ? biome.a : biome.b);
        if (biome.kind === 'fish') {
          tint.multiplyScalar(0.7 + rand() * 0.55);
          mesh.setColorAt(g * per + i, tint);
          // One heading per school: fish travel with the run, lagging or surging.
          group.members.push({
            ph: rand() * TAU, flank: (rand() - .5) * 3.8, stagger: (rand() - .5) * 6.5,
            level: (rand() - .5) * 2.2, size: .72 + rand() * .73,
            pos: new THREE.Vector3(), prev: new THREE.Vector3(), ready: false,
          });
        } else {
          tint.multiplyScalar(0.6 + rand() * 0.55); // some embers burn dim
          mesh.setColorAt(g * per + i, tint);
          halo.setColorAt(g * per + i, tint);
          const bug = {
            target: new THREE.Vector3(),
            until: rand() * 4,
            flutter: rand() * TAU, rate: 0.5 + rand() * 0.9,
            tw: rand() * TAU, twF: 1.6 + rand() * 2.4,
            pos: new THREE.Vector3(group.home.x, group.home.y, group.home.z).add(
              new THREE.Vector3((rand() - .5) * 4, (rand() - .5) * 2, (rand() - .5) * 4)),
            vel: new THREE.Vector3(),
          };
          bug.target.copy(bug.pos);
          group.members.push(bug);
        }
      }
      groups.push(group);
    }
    mesh.instanceColor.needsUpdate = true;
    if (kind === 'bug') halo.instanceColor.needsUpdate = true;
  }

  // Group anchor: wander, panic away from the snake, then stay in open water.
  function anchor(group, dt, snakePosition) {
    const t = clock.value;
    group.previous.copy(group.center);
    group.center.set(
      group.home.x + Math.sin(t * .37 + group.wander[0]) * 4.4,
      group.home.y + Math.sin(t * 0.16 + group.wander[1]) * 2.7,
      group.home.z + Math.cos(t * .32 + group.wander[2]) * 4.4,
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
      fishMesh.visible = bugMesh.visible = halo.visible = false;
      clock.value = 0;
      if (kind) layout(key);
    },
    update(dt, snakePosition) {
      if (butterflies.mesh.visible) { butterflies.update(Math.min(dt, .1), snakePosition); return; }
      if (!kind) return;
      clock.value += Math.min(dt, 0.1);
      const t = clock.value;
      const step = Math.min(dt, 0.1);
      let index = 0;
      const mesh = kind === 'fish' ? fishMesh : bugMesh;
      for (const group of groups) {
        const near = anchor(group, step, snakePosition);
        // Panic widens the formation while the adrenaline is up.
        const scatter = 1 + group.flee.length() * 0.2;
        if (kind === 'fish') {
          const dx = group.center.x - group.previous.x, dz = group.center.z - group.previous.z;
          const goal = Math.atan2(-dx,-dz);
          const turn = goal - group.heading;
          group.heading += Math.atan2(Math.sin(turn),Math.cos(turn)) * Math.min(1,step * 4.4);
        }
        const cos = Math.cos(group.heading), sin = Math.sin(group.heading);
        for (const m of group.members) {
          if (kind === 'fish') {
            const a = t * 1.6 + m.ph;
            const ox = (m.flank + .26 * Math.cos(a)) * scatter;
            const oz = m.stagger + .33 * Math.sin(a);
            m.pos.set(
              group.center.x + ox * cos + oz * sin,
              group.center.y + m.level + .22*Math.sin(a),
              group.center.z - ox * sin + oz * cos,
            );
            dummy.position.copy(m.pos);
            dummy.rotation.set(0,group.heading,0);
            if (m.ready) {
              const vx = m.pos.x - m.prev.x, vy = m.pos.y - m.prev.y, vz = m.pos.z - m.prev.z;
              const flat2 = Math.hypot(vx, vz);
              if (flat2 > 1e-4) {
                // The nose faces -Z: yaw maps -Z onto the heading, pitch rides it.
                dummy.rotation.set(-Math.atan2(vy, flat2),
                  Math.atan2(-vx, -vz), .12 * Math.sin(a));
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
            dummy.rotation.set(.15 * Math.sin(t*7+m.tw), Math.atan2(-m.vel.x,-m.vel.z), .23 * Math.sin(t*9+m.flutter));
            // Fireflies pulse: a bright beat, then a long dim watch.
            const beat = Math.max(0, Math.sin(t * m.twF + m.tw));
            dummy.scale.setScalar(.72 + .37 * m.rate);
            const lantern = .29 + .92 * beat * beat;
            tint.setHex(index % 3 ? BIOMES.crystal.a : BIOMES.crystal.b).multiplyScalar(lantern);
            bugMesh.setColorAt(index, tint);
            halo.setColorAt(index, tint);
          }
          dummy.updateMatrix();
          mesh.setMatrixAt(index, dummy.matrix);
          if (kind === 'bug') halo.setMatrixAt(index, dummy.matrix);
          index++;
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (kind === 'bug') {
        halo.instanceMatrix.needsUpdate = true;
        halo.instanceColor.needsUpdate = true;
        bugMesh.instanceColor.needsUpdate = true;
      }
    },
  };
}
