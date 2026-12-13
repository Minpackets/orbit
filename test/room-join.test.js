import test from "node:test";
import assert from "node:assert/strict";
import { createRace } from "../src/race-engine.js";
import { CLASSES } from "../src/race-rules.js";

test("both race modes count down from five before movement, abilities, or the game clock", t => {
  let now = 1000;
  t.mock.method(performance, "now", () => now);
  for (const mode of ["harvest", "deathsnake"]) {
    const messages = new Map([["host", []], ["guest", []], ["returning", []]]);
    const room = createRace("A1B2C3", "reef", (to, msg) => messages.get(to).push(msg), mode);
    const guestId = "b".repeat(32);
    room.add("host", undefined, undefined, undefined, { cls: CLASSES.findIndex(c => c.ability.id === "portal") });
    room.add("guest", undefined, undefined, guestId, { cls: CLASSES.findIndex(c => c.ability.id === "bomb") });
    room.input("host", { type: "start" });
    const started = now;
    const poses = () => [...room.state.players.values()].map(p => [p.x, p.y, p.z, p.yaw]);
    const opening = poses();
    const lastLobby = player => messages.get(player).findLast(m => m.type === "lobby");
    assert.equal(lastLobby("host").countdown, 5);
    assert.equal(lastLobby("guest").countdown, 5);
    for (let second = 1; second <= 4; second++) {
      now = started + second * 1000;
      room.input("host", { type: "steer", x: 1, y: -1, b: 1 });
      room.input("host", { type: "act" });
      room.input("guest", { type: "act" });
      assert.equal(room.state.elapsed, 0);
      assert.deepEqual(poses(), opening);
      assert.equal(room.state.players.get("host").boost, false);
      assert.equal(room.state.players.get("host").portals, null);
      assert.equal(room.state.players.get("guest").queuedBomb, null);
    }
    assert.equal(room.add("returning", undefined, undefined, guestId), true);
    assert.equal(lastLobby("returning").countdown, 1);
    assert.deepEqual(poses(), opening);

    now = started + 4999;
    room.tick();
    assert.equal(room.state.countdown, 1);
    now++;
    room.tick();
    assert.equal(room.state.elapsed, 0);
    assert.deepEqual(poses(), opening);
    const ticks = player => messages.get(player).filter(m => m.type === "countdown").map(m => m.seconds);
    assert.deepEqual(ticks("host"), [4, 3, 2, 1, 0]);
    assert.deepEqual(ticks("guest"), [4, 3, 2, 1]);
    assert.deepEqual(ticks("returning"), [0]);

    now += 1000 / 30;
    room.tick();
    assert.equal(room.state.elapsed, 1);
    assert.notDeepEqual(poses(), opening);
    assert.equal(room.state.players.get("host").yaw, opening[0][3]);
  }
});

test("a countdown with too few players returns to the lobby and the next start gets all five seconds", t => {
  let now = 1000;
  t.mock.method(performance, "now", () => now);
  const room = createRace("A1B2C3", "reef", () => {}, "deathsnake");
  room.add("host");
  room.add("guest");
  room.input("host", { type: "start" });
  now += 2000;
  room.tick();
  assert.equal(room.state.countdown, 3);
  room.remove("guest");
  assert.equal(room.state.phase, "waiting");
  assert.equal(room.state.countdown, 0);
  assert.equal(room.state.result, null);
  room.add("next");
  room.input("host", { type: "start" });
  now += 4000;
  room.tick();
  assert.equal(room.state.countdown, 1);
  assert.equal(room.state.elapsed, 0);
});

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
