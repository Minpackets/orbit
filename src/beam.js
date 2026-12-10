import * as THREE from "three";

// The Beam class's line of fire: three concentric tubes (a hot filament inside a
// burn inside a halo) running from the mouth to a needle at the range limit, with
// a splash at each end. Everything is additive with depthWrite off so it reads as
// light, and each beam lives in the fogged world group like the other effects.
// The colours below are only the starting point: a beam wears its snake's skin,
// recoloured toward white from the halo inward so the core still reads as heat.
const AXIS = new THREE.Vector3(0, 0, 1);
const WHITE = new THREE.Color(0xffffff);
const TUBES = [
  { radius: 0.42, color: 0xff4a1a, opacity: 0.17, heat: 0 }, // the halo that shows the width
  { radius: 0.19, color: 0xff9a52, opacity: 0.55, heat: .38 }, // the burn
  { radius: 0.062, color: 0xfff6ea, opacity: 1, heat: .85 }, // the filament
];
const ENDS = [
  { color: 0xfff0dc, heat: .7 }, // at the mouth, where the line is widest
  { color: 0xffd9a8, heat: .3 }, // the needle at full reach
];

export function createBeam(range, tint) {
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
  const ends = ENDS.map(({ color }, z) => {
    const mesh = new THREE.Mesh(blob, new THREE.MeshBasicMaterial({
      color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    mesh.frustumCulled = false;
    mesh.position.z = z;
    group.add(mesh);
    return mesh;
  });
  group.visible = false;
  // A beam in its snake's colours: the skin itself on the halo, then pushed
  // toward white layer by layer, so a long line still has a hot core and a rival
  // can tell whose fire is crossing the arena before they are inside it.
  const recolour = hex => {
    const skin = new THREE.Color(hex);
    streaks.forEach((streak, i) => streak.material.color.copy(skin).lerp(WHITE, TUBES[i].heat));
    ends.forEach((end, i) => end.material.color.copy(skin).lerp(WHITE, ENDS[i].heat));
  };
  if (tint !== undefined) recolour(tint);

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
    tint: recolour,
    dispose() {
      for (const part of group.children) part.material.dispose();
      tube.dispose();
      blob.dispose();
      group.removeFromParent();
    },
  };
}
