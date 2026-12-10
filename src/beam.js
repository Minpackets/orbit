import * as THREE from "three";

// The Beam class's line of fire: three concentric tubes (a hot filament inside a
// burn inside a halo) running from the mouth to a needle at the range limit, with
// a splash at each end. Everything is additive with depthWrite off so it reads as
// light, and each beam lives in the fogged world group like the other effects.
const AXIS = new THREE.Vector3(0, 0, 1);
const TUBES = [
  { radius: 0.42, color: 0xff4a1a, opacity: 0.17 }, // the halo that shows the width
  { radius: 0.19, color: 0xff9a52, opacity: 0.55 }, // the burn
  { radius: 0.062, color: 0xfff6ea, opacity: 1 }, // the filament
];

export function createBeam(range) {
  // A unit tube along +z, starting at the mouth: the group's z scale is the
  // range, and each layer's x/y scale is its radius in world units.
  const tube = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
  tube.rotateX(Math.PI / 2);
  tube.translate(0, 0, 0.5);
  const blob = new THREE.SphereGeometry(1, 12, 8);

  const group = new THREE.Group();
  group.name = "Class beam";
  const streaks = TUBES.map(({ radius, color, opacity }) => {
    // Front faces only, on purpose: an open tube seen from the inside would
    // otherwise wrap the whole screen in additive light, and the moment two
    // snakes overlap is exactly when the player needs to see. From outside it
    // still reads as a solid column.
    const mesh = new THREE.Mesh(tube, new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    mesh.frustumCulled = false;
    mesh.userData.radius = radius;
    group.add(mesh);
    return mesh;
  });
  // The two splashes are spheres, so the group's long z scale has to be undone
  // on them or they stretch into needles of their own.
  const ends = [0, 1].map(z => {
    const mesh = new THREE.Mesh(blob, new THREE.MeshBasicMaterial({
      color: z ? 0xffd9a8 : 0xfff0dc, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    mesh.frustumCulled = false;
    mesh.position.z = z;
    group.add(mesh);
    return mesh;
  });
  group.visible = false;

  let level = 0; // 0..1, eased, so the line strikes instead of snapping on
  return {
    object: group,
    aim(time, origin, direction, on, dt = 1 / 60) {
      level = Math.min(1, Math.max(0, level + (on ? 14 : -18) * dt));
      group.visible = level > 0.01;
      if (!group.visible) return;
      const length = range * level;
      group.position.copy(origin);
      group.quaternion.setFromUnitVectors(AXIS, direction);
      group.scale.set(1, 1, length);
      const ripple = 1 + Math.sin(time * 41) * 0.1 + Math.sin(time * 17.3) * 0.05;
      for (const streak of streaks) streak.scale.set(streak.userData.radius * ripple, streak.userData.radius * ripple, 1);
      const [mouth, tip] = ends;
      // World size ÷ current length = the local z scale that keeps a sphere round.
      const flat = size => size / length;
      mouth.scale.set(0.3 * ripple, 0.3 * ripple, flat(0.3));
      mouth.material.opacity = 0.85 * level;
      tip.scale.set(0.11 * ripple, 0.11 * ripple, flat(0.11));
      tip.material.opacity = 0.7 * level;
    },
    reset() { level = 0; group.visible = false; },
    dispose() {
      for (const part of group.children) part.material.dispose();
      tube.dispose();
      blob.dispose();
      group.removeFromParent();
    },
  };
}
