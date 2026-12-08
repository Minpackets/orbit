import * as THREE from 'three';
import { EFFECTS } from './race-rules.js';
import { softSprite } from './particles.js';

const AXIS_Z = new THREE.Vector3(0, 0, 1);

// Active power-up showmanship: the magnet wraps the head in wavering,
// expanding field rings; double harvest orbits it with gold sparkles.
export function createPowerFx(world) {
  const magnet = new THREE.Group();
  const rings = [];
  for (let i = 0; i < 3; i++) {
    const geometry = new THREE.TorusGeometry(1, .016, 4, 64);
    // Bake a standing wave into each ring: 5-7 lobes around the circle.
    const pos = geometry.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v), y = pos.getY(v);
      const k = 1 + .055 * Math.sin(Math.atan2(y, x) * (5 + i) + i * 2.1);
      pos.setX(v, x * k); pos.setY(v, y * k);
    }
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      color: EFFECTS.magnet.color, transparent: true, opacity: .5, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
    }));
    mesh.userData.offset = i / 3;
    mesh.userData.spin = (i % 2 ? -1 : 1) * (0.7 + i * .25);
    magnet.add(mesh);
    rings.push(mesh);
  }
  magnet.visible = false;
  world.add(magnet);

  const COUNT = 46;
  const positions = new Float32Array(COUNT * 3);
  const seeds = Float32Array.from({ length: COUNT }, () => Math.random() * 997);
  const geometry = new THREE.BufferGeometry();
  const attribute = new THREE.BufferAttribute(positions, 3);
  attribute.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', attribute);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 8);
  const doubleFx = new THREE.Points(geometry, new THREE.PointsMaterial({
    map: softSprite, color: EFFECTS.double.color, size: .34, transparent: true,
    opacity: .8, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  }));
  const double = new THREE.Group();
  double.add(doubleFx);
  double.visible = false;
  world.add(double);

  return {
    update(t, position, direction, kind) {
      magnet.visible = kind === 'magnet';
      double.visible = kind === 'double';
      if (magnet.visible) {
        magnet.position.copy(position).addScaledVector(direction, .25);
        magnet.quaternion.setFromUnitVectors(AXIS_Z, direction);
        for (const ring of rings) {
          const p = (t * .75 + ring.userData.offset) % 1;
          const s = .8 + p * 6.2; // reaches the ~7 m suction radius
          ring.scale.set(s, s, 1);
          ring.rotation.z = t * ring.userData.spin;
          // Waver: opacity ripples along the expansion so the field "hums".
          ring.material.opacity = (1 - p) * (.42 + .18 * Math.sin(t * 12 + p * 22));
        }
      }
      if (double.visible) {
        double.position.copy(position);
        const p = attribute.array;
        for (let i = 0; i < COUNT; i++) {
          const s = seeds[i], j = i * 3;
          const orbit = 1.5 + (s % 1) * 1.1;
          const ang = t * (.8 + (s * .07) % 1.4) + s;
          p[j] = Math.cos(ang) * orbit * (1 + .12 * Math.sin(t * 6 + s));
          p[j + 2] = Math.sin(ang) * orbit * (1 + .12 * Math.cos(t * 5 + s));
          p[j + 1] = Math.sin(t * (1.3 + (s * .11) % 1) + s) * 1.15;
        }
        attribute.needsUpdate = true;
      }
    },
  };
}
