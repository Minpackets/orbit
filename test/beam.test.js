import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createBeam } from "../src/beam.js";

const RANGE = 14;
const STEP = 1 / 30; // the sim's frame, and the client's worst case

// The line is the Beam class's only tell, and it is the one effect a player
// cannot see for themselves in a peer: both ends of it are worth pinning down
// without a browser.
test("the beam strikes, holds at full range, and dies when the key lifts", () => {
  const beam = createBeam(RANGE);
  const origin = new THREE.Vector3(1, -2, 3);
  const dir = new THREE.Vector3(0.6, 0, -0.8).normalize();
  const tip = new THREE.Vector3();
  const reach = () => {
    beam.object.updateMatrixWorld(true);
    beam.object.children.at(-1).getWorldPosition(tip); // the far splash
    return tip.clone().sub(origin);
  };

  assert.equal(beam.object.visible, false, "a cold beam is not in the scene at all");

  beam.aim(0, origin, dir, true, STEP);
  assert.equal(beam.object.visible, true, "one frame of held fire lights the line");
  assert.ok(reach().length() < RANGE * 0.6, "and it grows into range rather than snapping to it");

  for (let frame = 0; frame < 40; frame++) beam.aim(frame * STEP, origin, dir, true, STEP);
  const held = reach();
  assert.ok(Math.abs(held.length() - RANGE) < 0.001, "at full burn it reaches the whole range, got " + held.length().toFixed(3));
  assert.ok(held.angleTo(dir) < 1e-6, "and it points where the mouth is pointing");

  for (let frame = 0; frame < 40; frame++) beam.aim(frame * STEP, origin, dir, false, STEP);
  assert.equal(beam.object.visible, false, "lifting the key puts the light back out");

  beam.aim(0, origin, dir, true, STEP);
  beam.reset();
  assert.equal(beam.object.visible, false, "a run that ends mid-fire must not leave it lit");
  beam.dispose();
  assert.equal(beam.object.parent, null, "and a rival who leaves the room takes their beam out of the world");
});

test("every beam owns its geometry, so one leaving cannot blank the rest", () => {
  const mine = createBeam(RANGE);
  const theirs = createBeam(RANGE);
  const shapes = beam => new Set(beam.object.children.map(part => part.geometry));
  for (const shared of shapes(mine))
    assert.equal(shapes(theirs).has(shared), false, "a rival must not be drawing the same buffer");
  theirs.dispose();
  assert.ok([...shapes(mine)].every(g => g.attributes.position), "and the survivor is still draw-able");
  mine.dispose();
});
