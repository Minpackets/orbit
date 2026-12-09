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
// Selectable skins, shared by solo and multiplayer: index 0 keeps the classic
// vertex-colored scales, index n>0 wears RACERS[n-1]'s tint. skinHex gives a
// representative color for collars, lamps, and swatches (classic is its own
// dorsal green, close to Jade but textured rather than flat).
export const SKINS = [null, ...RACERS];
export const CLASSIC_COLOR = 0x6ad4a2;
export const skinHex = skin => skin ? RACERS[skin - 1]?.color ?? CLASSIC_COLOR : CLASSIC_COLOR;
// Snake classes: a passive stat profile plus one active ability (Shift key,
// or tap the HUD pill). Stats multiply the game's baseline numbers; the
// ability id is what the simulators switch on, so keep ids stable online.
export const CLASSES = [
  { name: "Comet", blurb: "Raw speed, wider turns.", speed: 1.08, turn: 0.9, catch: 1, penalty: 1,
    ability: { id: "burn", name: "Burn", cd: 14, dur: 3, text: "3s of surging speed" } },
  { name: "Anchor", blurb: "Heavy, slow, hard to hurt.", speed: 0.92, turn: 0.85, catch: 1, penalty: 0.5,
    ability: { id: "steel", name: "Steel", cd: 18, dur: 3.5, text: "3.5s of immunity" } },
  { name: "Forager", blurb: "Fruit leans toward you.", speed: 0.95, turn: 1, catch: 1.35, penalty: 1,
    ability: { id: "gather", name: "Gather", cd: 12, dur: 2.5, text: "2.5s pulling far fruit" } },
  { name: "Phantom", blurb: "Quick turns, slender catch.", speed: 1, turn: 1.25, catch: 0.85, penalty: 1,
    ability: { id: "phase", name: "Phase", cd: 16, dur: 2.5, text: "2.5s slipping through all" } },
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
