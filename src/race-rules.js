export const GOAL = 100;
export const EFFECTS = {
  magnet: { name: "Fruit magnet", duration: 10, color: 0x64e0ff },
  double: { name: "Double harvest", duration: 8, color: 0xffbf52 },
};
export const RACERS = [
  { name: "Jade", color: 0x9af1af },
  { name: "Amber", color: 0xffbd6c },
  { name: "Iris", color: 0xc4a0ff },
  { name: "Lagoon", color: 0x85dfff },
];
// Selectable skins, shared by solo and multiplayer: index 0 keeps the classic
// vertex-colored scales, index n>0 wears RACERS[n-1]'s tint. skinHex gives a
// representative color for collars, lamps, and swatches (classic is its own
// dorsal green, close to Jade but textured rather than flat).
export const SKINS = [null, ...RACERS];
export const CLASSIC_COLOR = 0x6ad4a2;
export const skinHex = skin => skin ? RACERS[skin - 1]?.color ?? CLASSIC_COLOR : CLASSIC_COLOR;
// Snake classes: a passive stat profile plus one active ability. Stats
// multiply the game's baseline numbers; ability ids are read by the online
// simulators, so keep them stable. "hold" abilities run while Shift (or the
// HUD pill) is held down instead of firing on a cooldown.
export const CLASSES = [
  { name: "Boost", blurb: "Hold Shift to surge — it burns length and points, and chains pay it back.", speed: 1, turn: 1, catch: 1, penalty: 1,
    ability: { id: "boost", name: "Boost", hold: true, key: "shift", mult: 1.5, drain: 2.2, points: 5, min: 6, text: "hold Shift · costs length + points" },
    passive: { id: "chain", name: "Chain Pay", score: 1, length: 1 / 3, text: "every fruit in your chain · +1 point and a third of a segment each" } },
  // Beam is the offensive kit: a burning line ahead of the head, aimed by
  // steering - and steering is exactly what it takes away while it fires.
  { name: "Beam", blurb: "Hold Space to burn a line — it costs points, and you barely turn.", speed: 1, turn: 1, catch: 1, penalty: 1,
    ability: { id: "beam", name: "Beam", hold: true, key: " ", range: 14, width: .62, turn: .25, drain: 4, tick: .35, text: "hold Space · 4 points/s · burns rivals" } },
];
export const classAt = i => CLASSES[Number.isInteger(i) && i >= 0 && i < CLASSES.length ? i : 0];
// Give pickups a little clearance around the visible head and fruit.
export const FRUIT_CATCH_RADIUS = 1.5;
export const MAGNET_PULL = 7.5;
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
