import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createBeam, createBeamLighting } from "../src/beam.js";

const RANGE = 14;
const STEP = 1 / 30; // the sim's frame, and the client's worst case

// The line is the Beam class's only tell, and it is the one effect a player
// cannot see for themselves in a peer: both ends of it are worth pinning down
// without a browser.
test("the beam strikes, holds at full range, and dies when the key lifts", () => {
  const beam = createBeam(RANGE);
  const origin = new THREE.Vector3(1, -2, 3);
  const dir = new THREE.Vector3(0.6, 0, -0.8).normalize();
  const ribbon = beam.object.getObjectByName("Plasma ribbon");
  const reach = () => {
    const tip = new THREE.Vector3(0,0,ribbon.material.uniforms.reach.value);
    return ribbon.localToWorld(tip).sub(origin);
  };

  assert.equal(beam.object.visible, false, "a cold beam is not in the scene at all");

  beam.aim(0, origin, dir, true, STEP);
  assert.equal(beam.object.visible, true, "one frame of held fire lights the line");
  assert.ok(reach().length() < RANGE * 0.6, "and it grows into range rather than snapping to it");

  for (let frame = 0; frame < 40; frame++) beam.aim(frame * STEP, origin, dir, true, STEP);
  const held = reach();
  assert.ok(Math.abs(held.length() - RANGE) < 0.001, "at full burn it reaches the whole range, got " + held.length().toFixed(3));
  assert.ok(held.angleTo(dir) < 1e-6, "and it points where the mouth is pointing");

  for (let frame = 0; frame < 3; frame++) beam.aim(frame * STEP, origin, dir, false, STEP);
  assert.equal(ribbon.visible, false, "the plasma shuts off before the sparks disperse");
  assert.equal(beam.object.visible, true, "embers linger briefly on release");
  for (let frame = 0; frame < 37; frame++) beam.aim(frame * STEP, origin, dir, false, STEP);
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

test("cave spill tracks each beam and shares the mobile light budget", () => {
  const world = new THREE.Group();
  const lighting = createBeamLighting(world, true);
  const beams = Array.from({ length: 4 }, () => createBeam(RANGE));
  const direction = new THREE.Vector3(0, 0, -1);
  const tints = [0x2080ff,0xfe7533,0xca4ae8,0x33ee88];
  beams.forEach((beam, index) => {
    lighting.add(beam);
    beam.tint(tints[index]);
    beam.aim(0, new THREE.Vector3(index*4,0,0), direction, true, .12);
  });
  lighting.update(true);
  assert.equal(world.children.length, 4);
  assert.ok(world.children.every(light => light.visible && light.intensity > 0 && !light.castShadow));
  assert.deepEqual(world.children.map(lamp => lamp.position.x), [0,4,8,12]);
  assert.equal(new Set(world.children.map(lamp => lamp.color.getHex())).size, 4);

  beams[0].reset();
  beams[1].reset();
  lighting.remove(beams[2]);
  lighting.update(true);
  assert.ok(world.children.every(lamp => lamp.position.x === 12));
  assert.ok(world.children[0].position.z - world.children.at(-1).position.z > 9);
  beams[3].reset();
  lighting.update(true);
  assert.ok(world.children.every(light => !light.visible));
  const variants = [];
  lighting.warm(()=>variants.push(world.children.every(light => light.visible)));
  assert.deepEqual(variants,[false,true]);
  assert.ok(world.children.every(light => !light.visible));
  beams.forEach(beam => beam.dispose());
});

test("bomb flashes reuse the mobile spill lights and return them to idle",()=>{
  const world = new THREE.Group();
  const lighting = createBeamLighting(world,true);
  const flash = { origin:new THREE.Vector3(2,4,6), color:new THREE.Color(0xffa852), strength:.8 };
  lighting.update(true,flash);
  assert.equal(world.children.length,4);
  const lamps = world.children.filter(light=>light.visible && light.intensity>0);
  assert.equal(lamps.length,1);
  assert.ok(lamps[0].position.equals(flash.origin));
  flash.strength=0;
  lighting.update(true,flash);
  assert.ok(world.children.every(light=>!light.visible));
});
