import test from "node:test";
import assert from "node:assert/strict";
import { createRace } from "../src/race-engine.js";

test("a join retry restores the same seat and current round only to the requesting player", () => {
  const log = [];
  const room = createRace("A1B2C3", "reef", (to, msg) => log.push({ to, msg }));
  room.add("host");
  room.add("guest");
  log.length = 0;
  room.add("guest");
  assert.deepEqual(log.map(({ to, msg }) => [to, msg.type]), [["guest", "joined"], ["guest", "lobby"]]);
  assert.equal(log[0].msg.slot, 1);
  assert.deepEqual(log[1].msg.members, [0, 1]);
  room.input("host", { type: "start" });
  log.length = 0;
  room.add("guest");
  assert.ok(log.every(entry => entry.to === "guest"));
  assert.deepEqual(log.map(entry => entry.msg.type), ["joined", "lobby", "items", "frame"]);
  assert.equal(room.size, 2);
});

test("duplicate tabs cannot take another seat or evict the original player", () => {
  const log = [];
  const room = createRace("A1B2C3", "reef", (to, msg) => log.push({ to, msg }));
  const hostId = "a".repeat(32), guestId = "b".repeat(32);
  room.add("host", undefined, 3, hostId);
  room.add("guest", undefined, 3, guestId);
  for (const id of [hostId, guestId]) {
    assert.equal(room.add("duplicate", undefined, 3, id), false);
    assert.match(log.at(-1).msg.message, /already in this room/);
    room.remove("duplicate");
    assert.equal(room.size, 2);
  }
  room.remove("guest");
  assert.equal(room.add("new tab", undefined, 3, guestId), true);
  assert.deepEqual(log.at(-1).msg.members, [0, 1]);
});
