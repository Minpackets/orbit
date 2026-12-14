import test from "node:test";
import assert from "node:assert/strict";
import { createRace } from "../src/race-engine.js";
import { startRound } from './support/round.js';
import { CLASSES, READY_ROOM_PROTOCOL } from "../src/race-rules.js";
import { createArenaLayout, racingOpening } from "../src/arena-layout.js";

test("only the host can switch habitats between rounds and the new seed drives the next start", t => {
  let now = 1000;
  t.mock.method(performance,"now",()=>now);
  const messages = [];
  const room = createRace("A1B2C3","reef",(to,msg)=>messages.push({to,msg}),"deathsnake",42);
  const last = (to,type) => messages.findLast(entry=>entry.to===to && entry.msg.type===type).msg;
  room.add("host");
  room.add("guest");
  room.input("guest",{ type:"map",map:"city" });
  room.input("host",{ type:"map",map:"invalid" });
  assert.equal(room.state.map,"reef");
  assert.equal(room.state.seed,42);

  room.input("host",{ type:"map",map:"ice" });
  const ice = last("guest","lobby");
  assert.equal(ice.map,"ice");
  assert.equal(last("host","lobby").seed,ice.seed);
  room.input("guest",{ type:"profile",cls:2 });
  startRound(room,"host");
  const opening = racingOpening("ice",createArenaLayout("ice",ice.seed).blockers,1,"deathsnake");
  const spawn = last("guest","frame").players[1];
  assert.deepEqual([spawn.x,spawn.y,spawn.z,spawn.yaw],[opening.x,opening.y,opening.z,opening.yaw]);
  assert.deepEqual(last("guest","frame").frost,[0,-1]);
  assert.equal(last("host","lobby").profiles[1].cls,2);

  room.input("host",{ type:"map",map:"garden" });
  room.input("guest",{ type:"profile",cls:1 });
  room.add("guest",undefined,undefined,undefined,{ cls:1 });
  assert.equal(last("guest","joined").map,"ice");
  assert.equal(last("guest","joined").seed,ice.seed);
  assert.equal(last("guest","lobby").profiles[1].cls,2);
  now += 5000;
  room.tick();
  room.state.players.get("host").y = 999;
  now += 1000 / 30;
  room.tick();
  assert.equal(room.state.phase,"finished");
  assert.deepEqual(last("host","lobby").ready,[]);
  room.input("host",{ type:"start" });
  assert.equal(room.state.phase,"finished");

  room.input("host",{ type:"map",map:"city" });
  room.input("guest",{ type:"profile",cls:1 });
  assert.equal(last("guest","lobby").map,"city");
  assert.equal(last("host","lobby").profiles[1].cls,1);
  startRound(room,"host");
  assert.equal(last("guest","frame").cityTime,0);
  assert.equal(last("guest","frame").frost,undefined);
});

test("older clients receive upgrade guidance before occupying a Ready Up seat", () => {
  const messages = [];
  const room = createRace("A1B2C3","reef",(to,msg)=>messages.push({to,msg}));
  room.add("host");
  assert.equal(room.add("guest",undefined,READY_ROOM_PROTOCOL-1),false);
  assert.equal(room.size,1);
  assert.equal(messages.at(-1).to,"guest");
  assert.match(messages.at(-1).msg.message,/Reload Orbit Snake.*Ready Up/);
});

test("only the host can start, after every connected racer explicitly readies up", () => {
  for (const mode of ["harvest", "deathsnake"]) {
    const messages = [];
    const room = createRace("A1B2C3","reef",(to,msg)=>messages.push({to,msg}),mode);
    const lobby = to => messages.findLast(entry=>entry.to===to && entry.msg.type==="lobby").msg;
    const ready = (to,value) => room.input(to,{ type:"ready",ready:value });
    room.add("host");
    room.add("guest");
    room.add("third");
    room.input("guest",{ type:"ready",ready:true,slot:0 });
    ready("third",true);
    assert.deepEqual(lobby("host").ready,[1,2]);
    assert.equal(lobby("guest").canStart,false);
    room.input("host",{ type:"start" });
    assert.equal(room.state.phase,"waiting");

    ready("host",true);
    assert.equal(lobby("host").canStart,true);
    room.input("guest",{ type:"start" });
    assert.equal(room.state.phase,"waiting");
    ready("guest",false);
    ready("guest",1);
    room.input("host",{ type:"start" });
    assert.equal(room.state.phase,"waiting");
    assert.equal(lobby("host").canStart,false);

    room.add("fourth");
    room.remove("guest");
    assert.equal(lobby("host").canStart,false);
    ready("fourth",true);
    assert.equal(lobby("host").canStart,true);
    room.input("host",{ type:"start" });
    assert.equal(lobby("fourth").countdown,5);
    assert.deepEqual(lobby("fourth").ready,[]);
    ready("host",true);
    assert.equal(room.state.players.get("host").ready,false);
  }
});

test("switching class clears that player's readiness and switching maps clears everyone's", () => {
  const messages = [];
  const room = createRace("A1B2C3","reef",(to,msg)=>messages.push({to,msg}));
  const lobby = () => messages.findLast(({to,msg})=>to==="host" && msg.type==="lobby").msg;
  room.add("host");
  room.add("guest");
  room.input("host",{ type:"ready",ready:true });
  room.input("guest",{ type:"ready",ready:true });
  room.input("guest",{ type:"profile",name:"New name",cls:0 });
  assert.deepEqual(lobby().ready,[0,1]);
  room.input("guest",{ type:"profile",cls:1 });
  assert.deepEqual(lobby().ready,[0]);
  room.input("guest",{ type:"ready",ready:true });
  room.input("host",{ type:"map",map:"tomb" });
  assert.equal(lobby().map,"tomb");
  assert.deepEqual(lobby().ready,[]);
  assert.equal(lobby().canStart,false);
});

test("both race modes count down from five before movement, abilities, or the game clock", t => {
  let now = 1000;
  t.mock.method(performance, "now", () => now);
  for (const mode of ["harvest", "deathsnake"]) {
    const messages = new Map([["host", []], ["guest", []], ["returning", []]]);
    const room = createRace("A1B2C3", "reef", (to, msg) => messages.get(to).push(msg), mode);
    const guestId = "b".repeat(32);
    room.add("host", undefined, undefined, undefined, { cls: CLASSES.findIndex(c => c.ability.id === "portal") });
    room.add("guest", undefined, undefined, guestId, { cls: CLASSES.findIndex(c => c.ability.id === "bomb") });
    startRound(room,"host");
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
  startRound(room,"host");
  now += 2000;
  room.tick();
  assert.equal(room.state.countdown, 3);
  room.remove("guest");
  assert.equal(room.state.phase, "waiting");
  assert.equal(room.state.countdown, 0);
  assert.equal(room.state.result, null);
  room.add("next");
  startRound(room,"host");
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
  startRound(room,"host");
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
  room.add("host", undefined, undefined, hostId);
  room.add("guest", undefined, undefined, guestId);
  assert.equal(room.add("replacement", undefined, undefined, guestId), true);
  assert.equal(log.findLast(({ msg }) => msg.type === "joined").msg.slot, 1);
  room.remove("guest");
  assert.equal(room.size, 2);
  startRound(room,"host");
  assert.deepEqual(log.filter(({ msg }) => msg.type === "frame").map(({ to }) => to), ["host", "replacement"]);
});
