// The renderer and the room simulation use the same closed ice arena.
export const RADIUS = 40;
export const HEIGHT = 13;
export const IGLOO_EAVES = -2;

export function floorY(x, z) {
  const fade = Math.max(0, Math.min(1, (37 - Math.hypot(x, z)) / 3));
  return -HEIGHT + fade * (
    0.42 * Math.sin(x * 0.17 + z * 0.11 + 1.9) +
    0.36 * Math.sin(x * 0.09 - z * 0.16 + 0.7) +
    0.26 * Math.sin((x + z) * 0.13 + 4.1) + 0.3
  );
}

export function iglooRoofY(x, z) {
  return IGLOO_EAVES + 26 * Math.sqrt(Math.max(0, 1 - (x*x + z*z) / RADIUS**2));
}

export function outsideIgloo({x,y,z}, clearance) {
  return Math.hypot(x,z) > RADIUS-clearance
    || y < floorY(x,z)+clearance
    || y > iglooRoofY(x,z)-clearance;
}
