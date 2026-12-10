import { outsideArena } from "./arena-shape.js";
import { terrainHit } from "./arena-layout.js";
import { BOMB } from "./race-rules.js";

export function queueBombAtHead(map, blockers, anchor, trail) {
  if (outsideArena(map,anchor,.55) || terrainHit(map,blockers,anchor,.55)) return null;
  // Keep this exact spot on the trail so it survives bends and even loops.
  trail.pop();
  trail.unshift(anchor);
  return { anchor, x:anchor.x, y:anchor.y, z:anchor.z };
}

export function bombDamage(length, score, hits = 1) {
  const segments = Math.max(0,Math.min(length-BOMB.minimumLength,BOMB.segments*hits));
  return {
    segments,
    points: Math.min(score,BOMB.points*hits),
    fatal: length-segments <= BOMB.minimumLength,
  };
}
