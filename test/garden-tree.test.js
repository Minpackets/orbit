import test from "node:test";
import assert from "node:assert/strict";
import { createRace } from "../src/race-engine.js";
import { startRound } from './support/round.js';
import { RACE_COUNTDOWN_SECONDS } from "../src/race-rules.js";
import { touchesGardenTree, woodPaths } from "../src/garden-tree.js";

test("Oak branches have solid bark and open flight space above them", () => {
  const branch = woodPaths[9].at(-1);
  assert.equal(touchesGardenTree(branch, .42), true);
  assert.equal(touchesGardenTree({ ...branch, y: branch.y+3 }, .42), false);
  assert.equal(touchesGardenTree({ x: 0, y: -5, z: 0 }, .42), true);
  assert.equal(touchesGardenTree({ x: 32, y: -5, z: 0 }, .42), false);
});

test("Cloud Garden racers get clear openings and the host enforces tree collisions", t => {
  let elapsed = 1000;
  t.mock.method(performance, "now", () => elapsed);
  const messages = [];
  const room = createRace("ABCDEF", "garden", (slot, msg) => {
    if (slot === 0) messages.push(msg);
  }, "deathsnake");
  for (let i=0; i<4; i++) room.add(i);
  startRound(room,0);
  elapsed += RACE_COUNTDOWN_SECONDS * 1000;
  room.tick();
  const latest = type => messages.findLast(msg => msg.type === type);
  for (const {x,y,z,yaw} of latest("frame").players) {
    for (let d=0; d<=12; d+=.25) {
      const spot = { x:x+Math.sin(yaw)*d, y, z:z-Math.cos(yaw)*d };
      assert.equal(touchesGardenTree(spot,d===10?1.5:.42),false);
    }
  }
  for (const item of latest("items").items) assert.equal(touchesGardenTree(item,1.5),false);

  for (let i=0; i<180; i++) {
    const player = latest("frame").players[0];
    const target = Math.atan2(-player.x,player.z);
    const angle = target-player.yaw;
    room.input(0,{ type:"steer", x:Math.sin(angle)*4, y:0 });
    elapsed += 1000/30;
    room.tick();
    if (latest("lobby").phase === "finished") break;
  }
  assert.deepEqual(latest("lobby").result?.out,[{ slot:0, cause:"tree" }]);
});
