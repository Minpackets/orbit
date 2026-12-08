export const GOAL = 100;
export const EFFECTS = {
  magnet: { name: "Fruit magnet", duration: 10, color: 0x64e0ff },
  double: { name: "Double harvest", duration: 8, color: 0xffbf52 },
  sprint: { name: "Speed burst", duration: 5, color: 0xff7a4a },
};
export const RACERS = [
  { name: "Jade", color: 0x9af1af },
  { name: "Amber", color: 0xffbd6c },
  { name: "Iris", color: 0xc4a0ff },
  { name: "Lagoon", color: 0x85dfff },
];
export function catchRadius(effect) {
  // Fruit is picked up slightly generously (head ~0.5 + fruit ~0.5 with room to
  // spare); obstacle hits keep their own, untuned margins.
  return effect === "magnet" ? 4.2 : 1.5;
}
export function reward(base, effect) {
  return effect === "double" ? base * 2 : base;
}

// Shoals sit below the racing lanes. The same dimensions drive scenery and collision.
export const SHOALS = Array.from({ length: 12 }, (_, i) => {
  const angle = (i * Math.PI) / 6,
    radius = i % 2 ? 27 : 21;
  return {
    x: radius * Math.cos(angle),
    z: radius * Math.sin(angle),
    height: 4 + (i % 3),
    radius: 1.65,
  };
});
export function touchesShoal(p, margin) {
  return SHOALS.some(
    (s) =>
      p.y < -13 + s.height + margin &&
      Math.hypot(p.x - s.x, p.z - s.z) < s.radius + margin,
  );
}

export const SEGMENT_SPACING = 0.62;
// Single growth knob: every buffer (body rings, trail history, collision
// samples) derives from this, so raising it stays consistent everywhere.
// 240 segments ~ 148 m of body - enough to loop the arena's heart once or
// twice while a dive-in spiral always stays escapable (body diameter 0.86 m
// sets the tightest legal coil), and the Deathsnake length tiebreaker stays
// meaningful for quarter-hour sieges.
export const MAX_LENGTH = 240;
export const MODE_NAMES = { harvest: "Harvest Race", deathsnake: "Deathsnake" };
export function spawnYaw(slot, mode, map) {
  const offset = map === "garden" ? 1.25 : mode === "deathsnake" ? Math.PI / 6 : 0;
  return -slot * Math.PI / 2 + offset;
}
export function roundLength(mode, catches, ticks) {
  return Math.min(MAX_LENGTH, mode === "deathsnake"
    ? 5 + catches * 4 + Math.floor(ticks / 120)
    : 5 + catches * 2);
}
