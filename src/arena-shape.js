import { CITY_BOUNDS } from './city-rules.js';
import { TOMB_BOUNDS } from './tomb-rules.js';
import { STATION_BOUNDS } from './station-rules.js';
import { CUBE_HALF, cubeClearance } from './cube-rules.js';

const roomBounds = { city:CITY_BOUNDS, tomb:TOMB_BOUNDS, station:STATION_BOUNDS,
  cube:{halfX:CUBE_HALF,halfZ:CUBE_HALF,floor:-CUBE_HALF,roof:CUBE_HALF} };

// The renderer, chase camera and room simulation share these arena boundaries.
export const RADIUS = 40;
export const HEIGHT = 13;
export const IGLOO_EAVES = -2;

export function floorY(x, z, map) {
  if (roomBounds[map]) return roomBounds[map].floor;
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

const clamp01 = value => Math.max(0,Math.min(1,value));
export function roofY(map, x, z) {
  if (roomBounds[map]) return roomBounds[map].roof;
  const dome = Math.max(0, 1 - (x * x + z * z) / (RADIUS * RADIUS));
  if (map === "garden") return HEIGHT + 7.2 * dome;
  if (map === "ice") return iglooRoofY(x,z);
  if (map === "reef") {
    const shelf = clamp01((Math.hypot(x, z) - 20) / 12) *
      clamp01((RADIUS - Math.hypot(x, z)) / 1.4);
    // Swell that keeps biting into the walls. The dome term above fades to
    // nothing at the rim (that keeps the shell watertight), which used to
    // leave the waterline a dead-straight circle. The shelf swell takes
    // over where the dome lets go and dips only - the eye and the kill
    // plane never climb past the wall-top line. It must vanish within the
    // last metre like the dome does: the disc ends on the rim circle, and
    // a displaced end would open slits in the shell.
    const a = Math.atan2(z, x);
    const flat = Math.hypot(x, z);
    return (
      HEIGHT +
      dome *
        (0.32 * Math.sin(x * 0.38 + z * 0.21) +
          0.24 * Math.sin(z * 0.58 - x * 0.18)) +
      shelf *
        (-0.62 +
          0.5 * Math.sin(a * 5.3 + flat * 0.22) +
          0.16 * Math.sin(a * 11.7 - flat * 0.31))
    );
  }
  const vault =
    1.2 +
    2.1 * Math.sin(z * 0.26 + 1.1 * Math.sin(x * 0.14)) +
    0.95 * Math.cos(x * 0.56 + z * 0.19);
  return HEIGHT + dome * vault;
}
export function wallR(map, a, y) {
  if (map === "station") return STATION_BOUNDS.outer;
  const bounds = roomBounds[map];
  if (bounds) return Math.min(bounds.halfX/Math.abs(Math.cos(a)),bounds.halfZ/Math.abs(Math.sin(a)));
  if (map === "garden" || map === "ice") return RADIUS;
  const seam = Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(y) / HEIGHT), 4));
  const column =
    Math.sin(5 * a + 0.15 * y) +
    0.55 * Math.sin(11 * a - 0.08 * y) +
    0.3 * Math.cos(19 * a + 0.12 * y);
  const ledge = Math.tanh(
    2.7 * Math.sin(y * 0.75 + 2 * Math.sin(3 * a) + 0.55 * Math.cos(9 * a)),
  );
  return (
    RADIUS +
    seam *
      (map === "reef"
        ? 0.9 * column + 0.82 * ledge
        : 1.5 * column + 0.63 * ledge)
  );
}

export function outsideArena(map,point,clearance,cubeHalf) {
  if (map === "cube") return cubeClearance(point,cubeHalf)<clearance;
  const {x,y,z}=point;
  return wallClearance(map,x,y,z)<clearance || y<floorY(x,z,map)+clearance || y>roofY(map,x,z)-clearance;
}
export function wallClearance(map,x,y,z) {
  if (map === "station") {
    const radius=Math.hypot(x,z);
    return Math.min(radius-STATION_BOUNDS.inner,STATION_BOUNDS.outer-radius);
  }
  const bounds = roomBounds[map];
  if (bounds) return Math.min(bounds.halfX-Math.abs(x),bounds.halfZ-Math.abs(z));
  return wallR(map,Math.atan2(z,x),y)-Math.hypot(x,z);
}
