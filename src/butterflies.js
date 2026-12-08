import * as THREE from 'three';
import { floorY } from './habitat.js';

// Each radial panel has a dark vein, an amber cell and a spotted outer margin.
// Both sides of the wing use the same pattern when seen from above or below.
function butterflyWings() {
  const positions = [], colors = [];
  const ink = new THREE.Color(0x392d28), ivory = new THREE.Color(0xffedbc);
  const amber = new THREE.Color(0xf59938), honey = new THREE.Color(0xffc367);
  function face(side, a, b, c, color) {
    for (const [x, z] of [a, b, c]) {
      positions.push(side * x, 0, z);
      colors.push(color.r, color.g, color.b);
    }
  }
  function wing(side, base, rim, tint) {
    const point = (a, b, t) => [a[0] + (b[0]-a[0])*t, a[1] + (b[1]-a[1])*t];
    for (let i = 0; i < rim.length - 1; i++) {
      const a = rim[i], b = rim[i+1];
      const innerA = point(base, a, .77), innerB = point(base, b, .77);
      const cell = point(innerA, innerB, .1);
      face(side, base, innerA, cell, ink);
      face(side, base, cell, innerB, tint);
      face(side, innerA, a, b, ink);
      if (i > 0 && i < rim.length - 2) {
        const tip = point(innerB, b, .55), spot = point(innerB, innerA, .48);
        face(side, innerA, b, spot, ink);
        face(side, spot, b, tip, ink);
        face(side, spot, tip, innerB, ivory);
      } else face(side, innerA, b, innerB, ink);
    }
  }
  for (const side of [-1, 1]) {
    wing(side, [.016, .016], [[.02,-.17],[.29,-.28],[.55,-.36],[.64,-.29],[.58,-.11],[.42,.02],[.02,.12]], amber);
    wing(side, [.016,.10], [[.42,.02],[.49,.13],[.41,.27],[.29,.34],[.20,.30],[.06,.22],[.016,.12]], honey);
    face(side, [0,-.21], [.034,-.08], [0,.26], ink);
    face(side, [0,-.16], [.012,-.16], [.081,-.28], ink);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

export function createButterflies(mobile) {
  const count = mobile ? 12 : 24;
  const geometry = butterflyWings(), clock = { value: 0 };
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const phases = Float32Array.from({ length: count }, (_, i) => i * 2.39996);
  geometry.setAttribute('wingPhase', new THREE.InstancedBufferAttribute(phases, 1));
  material.onBeforeCompile = shader => {
    shader.uniforms.wingTime = clock;
    shader.vertexShader = 'attribute float wingPhase; uniform float wingTime;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
      vec3 transformed = position;
      float beat = .53 + .63 * sin(wingTime * (9.5 + sin(wingPhase)) + wingPhase);
      transformed.x *= cos(beat);
      transformed.y += abs(position.x) * sin(beat);
    `);
  };
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.name = 'Garden butterflies';
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const homes = Array.from({ length: count }, () => new THREE.Vector3());
  const offsets = homes.map(() => new THREE.Vector3());
  const dummy = new THREE.Object3D(), away = new THREE.Vector3();
  function reset(trees, obstacles) {
    clock.value = 0;
    for (let i = 0; i < count; i++) {
      const pair = Math.floor(i / 2), angle = pair * 2.4;
      const tree = trees[(pair * 3) % (trees.length || 1)]?.position;
      const x = tree ? tree.x * .70 : Math.cos(angle) * (7 + pair % 4 * 5);
      const z = tree ? tree.z * .70 : Math.sin(angle) * (7 + pair % 4 * 5);
      let height = floorY(x,z) + 4.8 + (pair % 4) * 1.8;
      // Check clearance for the entire loop when the map is generated.
      for (const obstacle of obstacles) {
        if (Math.hypot(x - obstacle.center.x, z - obstacle.center.z) < obstacle.radius + 2.9)
          height = Math.max(height, obstacle.center.y + obstacle.verticalRadius + 1.4);
      }
      homes[i].set(x, height, z);
      offsets[i].set(0,0,0);
    }
  }
  function update(dt, snake) {
    clock.value += dt;
    const decay = Math.exp(-dt * .85);
    for (let i = 0; i < count; i++) {
      const a = phases[i] + clock.value * (.55 + .07 * (i % 4));
      const b = a * 1.7 + phases[i], offset = offsets[i].multiplyScalar(decay);
      dummy.position.copy(homes[i]);
      dummy.position.x += 2.3 * Math.cos(a);
      dummy.position.y += .7 * Math.sin(b);
      dummy.position.z += 1.6 * Math.sin(a);
      dummy.position.add(offset);
      away.subVectors(dummy.position, snake);
      const distance = away.length();
      if (distance < 5) {
        away.y += 1;
        offset.addScaledVector(away.normalize(), (5-distance) * dt * 2).clampLength(0,4);
      }
      dummy.rotation.set(0, Math.atan2(2.3 * Math.sin(a), -1.6 * Math.cos(a)), .15 * Math.sin(b), 'YXZ');
      dummy.scale.setScalar(.72 + (i % 4) * .12);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  return { mesh, reset, update };
}
