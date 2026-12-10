import { outsideArena } from "./arena-shape.js";
import { terrainHit } from "./arena-layout.js";
import { BOMB } from "./race-rules.js";
import { tailPosition } from "./snake-contact.js";

export function bombDropPosition(map, blockers, head, trail, length) {
  // A tip can graze rock when turning. Check the next two tail segments for a
  // visible place to drop it before asking the player to steer clear.
  for (let trim = 0; trim <= 2; trim++) {
    const spot = tailPosition(head,trail,length-trim);
    if (!outsideArena(map,spot,.55) && !terrainHit(map,blockers,spot,.55)) return spot;
  }
  return null;
}

export function bombDamage(length, score, hits = 1) {
  const segments = Math.max(0,Math.min(length-BOMB.minimumLength,BOMB.segments*hits));
  return {
    segments,
    points: Math.min(score,BOMB.points*hits),
    fatal: length-segments <= BOMB.minimumLength,
  };
}
