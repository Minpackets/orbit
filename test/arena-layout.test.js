import test from "node:test";
import assert from "node:assert/strict";
import { createArenaLayout, racingOpening, soloOpening, terrainHit } from "../src/arena-layout.js";
import { outsideArena } from "../src/arena-shape.js";
import { createRace } from "../src/race-engine.js";
import { startRound } from './support/round.js';

test("both clients receive the host's arena seed and start on that terrain", () => {
  const map = "crystal", seed = 0xf319bc27;
  const messages = [[], []];
  const race = createRace("B300CE", map, (seat, message) => messages[seat].push(message), "harvest", seed);
  race.add(0);
  race.add(1);
  startRound(race,0);

  const layout = createArenaLayout(map, seed);
  for (const client of messages) {
    const joined = client.find(message => message.type === "joined");
    assert.equal(joined.map, map);
    assert.equal(joined.seed, seed);
    assert.deepEqual(createArenaLayout(joined.map, joined.seed), layout);
    for (const player of client.find(message => message.type === "frame").players) {
      const expected = racingOpening(map, layout.blockers, player.slot, "harvest");
      assert.deepEqual([player.x, player.y, player.z, player.yaw], [expected.x, expected.y, expected.z, expected.yaw]);
    }
  }
});

test("starting routes clear the shared terrain in every arena", () => {
  for (const map of ["reef", "crystal", "garden", "ice", "city", "tomb", "station"]) {
    for (const seed of [0, 1, 1022213623, 0xc66068bf, 0xffffffff]) {
      const { blockers } = createArenaLayout(map, seed);
      const { position, direction } = soloOpening(map, blockers);
      for (let d = 0; d <= 3; d += .5) {
        const point = position.clone().addScaledVector(direction, d);
        assert.ok(!outsideArena(map, point, 1.6) && !terrainHit(map, blockers, point, 2), `${map} solo seed ${seed}`);
      }
      for (const mode of ["harvest", "deathsnake"]) {
        for (let slot = 0; slot < 4; slot++) {
          const { x, y, z, yaw, runway } = racingOpening(map, blockers, slot, mode);
          for (let d = -3; d <= runway; d += .5) {
            const point = { x: x + d * Math.sin(yaw), y, z: z - d * Math.cos(yaw) };
            assert.ok(!outsideArena(map, point, 1) && !terrainHit(map, blockers, point, 1.2), `${map} ${mode} seed ${seed} slot ${slot}`);
          }
        }
      }
    }
  }
});
