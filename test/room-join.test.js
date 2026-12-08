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

test("a replacement connection keeps its seat after the stale connection closes", () => {
  const log = [];
  const room = createRace("A1B2C3", "reef", (to, msg) => log.push({ to, msg }));
  const hostId = "a".repeat(32), guestId = "b".repeat(32);
  room.add("host", undefined, 3, hostId);
  room.add("guest", undefined, 3, guestId);
  assert.equal(room.add("replacement", undefined, 3, guestId), true);
  assert.equal(log.findLast(({ msg }) => msg.type === "joined").msg.slot, 1);
  room.remove("guest");
  assert.equal(room.size, 2);
  room.input("host", { type: "start" });
  assert.deepEqual(log.filter(({ msg }) => msg.type === "frame").map(({ to }) => to), ["host", "replacement"]);
});
