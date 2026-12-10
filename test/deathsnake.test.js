import test from "node:test";
import assert from "node:assert/strict";
import { createRace } from "../src/race-engine.js";
import { snakeContacts, seedTrail } from "../src/snake-contact.js";
import { roundLength, MAX_LENGTH } from "../src/race-rules.js";

function snake(slot, x, y, z) {
  const p = { slot, length: 5, x, y, z, pitch: 0, yaw: 0 };
  seedTrail(p);
  return p;
}

test("crossing heads collide simultaneously, independent of slot order", () => {
  const a = snake(0, -2, 0, 0), b = snake(1, 2, 0, 0);
  a.x = 2;
  b.x = -2;
  for (const order of [[a,b], [b,a]]) {
    const hits = snakeContacts(order, true);
    assert.equal(hits.get(0), "head-on");
    assert.equal(hits.get(1), "head-on");
  }
});

test("a swept hit on a long rival only eliminates the attacking head", () => {
  const attacker = snake(0, -2, 0, 17), rival = snake(1, 0, 0, 0);
  attacker.x = 2;
  assert.equal(snakeContacts([attacker, rival], false).size, 0, "past the short tail");
  rival.length = 45;
  assert.deepEqual([...snakeContacts([attacker, rival], false)], [[0, "body"]]);
  attacker.y = attacker.previous.y = 2;
  assert.equal(snakeContacts([attacker, rival], false).size, 0, "safe vertical overpass");
});

test("self hits use the visible body and skip the neck", () => {
  const p = snake(0, 0, 0, 0);
  assert.equal(snakeContacts([p], true).size, 0);
  p.trail = [[0,0,2],[2,0,2],[2,0,0],[0,0,0]].map(([x,y,z]) => ({ x,y,z }));
  assert.equal(snakeContacts([p], true).size, 0);
  p.length = 20;
  assert.equal(snakeContacts([p], true).get(0), "self");
  assert.equal(snakeContacts([p], false).size, 0);
});

function startRoom(t, mode, count, map = "reef") {
  let elapsed = 1000;
  t.mock.method(performance, "now", () => elapsed);
  let seed = 281;
  t.mock.method(Math, "random", () => ((seed = (Math.imul(1664525,seed)+1013904223) >>> 0) / 4294967296));
  const messages = [];
  const room = createRace("ABCDEF", map, (client, msg) => {
    if (client === 0) messages.push(msg);
  }, mode);
  for (let i = 0; i < count; i++) room.add(i);
  room.input(0, { type: "start" });
  function advance(ticks) {
    for (let i = 0; i < ticks; i++) {
      elapsed += 1000 / 30;
      room.tick();
    }
  }
  return { room, advance, messages, last: type => messages.findLast(m => m.type === type) };
}

test("first death ends a four-player round, shared result and clean rematch", t => {
  const { room, advance, last } = startRoom(t, "deathsnake", 4, "ice");
  advance(120);
  assert.equal(last("lobby").phase, "playing");
  assert.ok(last("frame").players.every(p => p.length >= 10));
  room.input(0, { type: "steer", x: 0, y: -1 });
  advance(180);
  assert.deepEqual(last("lobby").result, { out: [{ slot: 0, cause: "wall" }], survivors: [1,2,3] });
  room.input(0, { type: "start" });
  assert.equal(last("lobby").phase, "playing");
  assert.equal(last("lobby").result, null);
  assert.ok(last("frame").players.every(p => p.length === 5 && p.score === 0));
  room.remove(2);
  assert.deepEqual(last("lobby").result, { out: [{ slot: 2, cause: "left" }], survivors: [0,1,3] });
});

test("Harvest keeps its respawn and score rules after player contact", t => {
  const { advance, last, messages } = startRoom(t, undefined, 2);
  advance(85);
  assert.equal(last("joined").mode, "harvest");
  // Chain Pay adds the chain's size to the base, so a first link pays 10 + 1.
  assert.ok(messages.some(m => m.type === "pickup" && m.points === 11 && m.chain === 1));
  // The contact penalty still wipes a single fruit: 11 earned, 10 lost.
  assert.ok(last("frame").players.every(p => p.life === 2 && p.score <= 1));
  assert.equal(last("lobby").phase, "playing");
  assert.equal(roundLength("deathsnake", 10, 120), 46);
  assert.equal(roundLength("deathsnake", 100, 12000), MAX_LENGTH);
});

test("Beam bills the purse, grounds its own steering, and adds no speed", t => {
  const { room, advance, last } = startRoom(t, "harvest", 2);
  room.add(0, undefined, 2, undefined, { cls: 1 }); // slot 0 wears the Beam class
  const me = () => last("frame").players.find(p => p.slot === 0);
  const items = last("items").items;
  for (const item of items) if (item.kind !== "apple") Object.assign(item, { x: 9999, z: 9999 });
  const apple = items.find(item => item.kind === "apple");
  for (let tick = 0; tick < 90 && me().score < 20; tick++) {
    const p = me();
    Object.assign(apple, { x: p.x, y: p.y, z: p.z });
    advance(1);
  }
  assert.ok(me().score >= 20, "the purse has to cover the beam");

  const measure = b => {
    const before = me();
    const yaw = before.yaw, at = { x: before.x, z: before.z };
    room.input(0, { type: "steer", x: 1, y: 0, b });
    advance(30);
    const after = me();
    return {
      turn: Math.abs(after.yaw - yaw), purse: before.score - after.score,
      travel: Math.hypot(after.x - at.x, after.z - at.z), beam: after.beam,
    };
  };
  room.input(0, { type: "steer", x: 0, y: 0, b: 0 });
  advance(2);
  const free = measure(0), lit = measure(1);
  assert.equal(free.beam, 0, "the line is dark until the key is held");
  assert.equal(lit.beam, 1, "frames carry the beam so every client can draw it");
  // The whole downside: it fires at full cruise and can barely come about.
  assert.ok(lit.turn / free.turn < .35 && lit.turn / free.turn > .1, `turn ratio ${lit.turn / free.turn}`);
  assert.ok(Math.abs(lit.travel / free.travel - 1) < .15, "speed is untouched");
  assert.ok(lit.purse >= 3 && free.purse === 0, "no cooldown, so it bills by the second");
  room.input(0, { type: "steer", x: 0, y: 0, b: 0 });
  const purse = me().score;
  advance(30);
  assert.equal(me().score, purse, "and stops billing the moment the key lifts");
});

test("Chain Pay pays the chain's size and banks thirds of a segment", t => {
  const { advance, messages, last } = startRoom(t, "harvest", 2);
  const items = last("items").items;
  for (const item of items) if (item.kind !== "apple") Object.assign(item, { x: 9999, z: 9999 });
  const apples = items.filter(item => item.kind === "apple");
  const picks = [];
  for (let tick = 0; tick < 400 && picks.length < 3; tick++) {
    const me = last("frame")?.players.find(p => p.slot === 0);
    if (me) Object.assign(apples[picks.length], { x: me.x, y: me.y, z: me.z });
    advance(1);
    for (const m of messages)
      if (m.type === "pickup" && m.slot === 0 && m.points && !picks.includes(m)) picks.push(m);
  }
  assert.deepEqual(picks.map(p => p.chain), [1, 2, 3]);
  // Base 10, the link bonus (+5, +10), then one point per fruit in the chain.
  assert.deepEqual(picks.map(p => p.points), [11, 17, 23]);
  const me = last("frame").players.find(p => p.slot === 0);
  assert.equal(me.score, 11 + 17 + 23);
  // Three links bank six thirds of a segment: two whole segments of extra body.
  assert.equal(me.length, roundLength("harvest", 3, 0) + 2);
});

test("Beam strips segments off a rival held on the line", t => {
  for (const mode of [undefined, "deathsnake"]) {
    const { room, advance, last } = startRoom(t, mode, 2);
    const at = slot => [...room.state.players.values()].find(p => p.slot === slot);
    at(0).cls = 1; // slot 0 wears the Beam class; the rival stays a plain Boost snake
    // One apple per player, nothing else to eat, so a rival's honest body
    // length is 5 + 2 (harvest) or 5 + 4 (deathsnake) for the whole probe.
    const apples = last("items").items.filter(i => i.kind === "apple");
    for (const item of last("items").items) if (!apples.includes(item)) Object.assign(item, { x: 9999, z: 9999 });
    const [mine, theirs] = apples;
    room.input(1, { type: "steer", x: 0, y: 0 });
    for (let tick = 0; tick < 400 && !(at(0).score > 30 && at(1).catches >= 1); tick++) {
      const p = at(0), v = at(1);
      Object.assign(mine, { x: p.x, y: p.y, z: p.z });
      // One fruit for the victim, then it gets nothing more: a greedier loop
      // and the rival wins the round mid-probe, which stops the sim stepping.
      Object.assign(theirs, v.catches ? { x: 9999, y: 0, z: 9999 } : { x: v.x, y: v.y, z: v.z });
      advance(1);
    }
    assert.equal(room.state.phase, "playing", "and nobody finished on the way");
    const body = at(1).length; // whatever its own pickups have grown it to
    assert.ok(body > 6, "the victim needs body to lose before the beam starts: " + body);

    // Phase two is posed, not played: the caster parks at the origin with the
    // line lit, and the victim is held 7 units out along that ray, exactly where
    // a snake caught in the beam would be. Everything else is the real sim: the
    // bill runs by the second, and each burn is one segment off the rival.
    room.input(1, { type: "steer", x: 0, y: 0 });
    let floorAt = -1;
    for (let tick = 0; tick < 300; tick++) {
      const p = at(0), v = at(1);
      const dx = Math.sin(p.yaw) * Math.cos(p.pitch), dz = -Math.cos(p.yaw) * Math.cos(p.pitch);
      Object.assign(p, { x: 0, y: -2, z: 0, pitch: 0 });
      Object.assign(v, { x: dx * 7, y: -2, z: dz * 7, yaw: p.yaw, pitch: 0 });
      // The caster is handed just enough fruit to keep paying; every other
      // pickup, including respawns, goes out of play so a lost segment can only
      // have been burned off, never grown back.
      for (const item of room.state.items)
        Object.assign(item, p.score <= 40 && item === mine ? { x: p.x, y: p.y, z: p.z } : { x: 9999, y: 0, z: 9999 });
      room.input(0, { type: "steer", x: 0, y: 0, b: 1 });
      advance(1);
      if (floorAt < 0 && at(1).length <= 5) floorAt = tick;
    }
    assert.ok(at(0).beam, `the line stays lit while there is purse to pay (score ${at(0).score})`);
    assert.ok(at(1).length <= 5, `the beam only took ${body - at(1).length} of ${body - 5} segments`);
    assert.ok(floorAt > 0, "and it took the whole body down to the tail floor");
    assert.equal(last("frame").players.find(p => p.slot === 1).length, at(1).length);
    assert.equal(last("frame").players.find(p => p.slot === 0).beam, 1, "frames carry the beam for the clients");
  }
});

test("only the Beam class burns, and a rival's key never buys it", t => {
  for (const mode of [undefined, "deathsnake"]) {
    const { room, advance, last } = startRoom(t, mode, 2);
    const at = slot => [...room.state.players.values()].find(p => p.slot === slot);
    for (let tick = 0; tick < 300 && at(0).score < 30; tick++) {
      const p = at(0);
      for (const item of last("items").items) if (item.kind === "apple") Object.assign(item, { x: p.x, y: p.y, z: p.z });
      advance(1);
    }
    assert.ok(at(0).score > 20, "slot 0 is the Boost class: it farms a purse, but it cannot fire");
    room.input(1, { type: "steer", x: 0, y: 0 });
    const purse = at(0).score, casterBody = at(0).length;
    for (let tick = 0; tick < 150; tick++) {
      const p = at(0), v = at(1);
      const dx = Math.sin(p.yaw) * Math.cos(p.pitch), dz = -Math.cos(p.yaw) * Math.cos(p.pitch);
      Object.assign(p, { x: 0, y: -2, z: 0, pitch: 0 });
      Object.assign(v, { x: dx * 7, y: -2, z: dz * 7, yaw: p.yaw, pitch: 0 }); // the same free shot
      room.input(0, { type: "steer", x: 0, y: 0, b: 1 }); // held, but Shift is a Boost key
      for (const item of room.state.items) Object.assign(item, { x: 9999, y: 0, z: 9999 });
      advance(1);
    }
    assert.equal(at(0).beam, false, "the same held key means a surge for Boost, never a beam");
    assert.equal(at(1).burned, 0, "and nothing burned: one key, one class's power");
    if (mode === "deathsnake")
      assert.ok(at(0).length < casterBody, "there it pays in body, since the purse is a tiebreaker");
    else
      assert.ok(at(0).score < purse, "and in harvest it pays in points, the way it always has");
  }
});

test("simultaneous fatal boundary contact is a draw", t => {
  const { room, advance, last } = startRoom(t, "deathsnake", 2, "ice");
  advance(1); // Establish the frame time so both steer packets land before the next tick.
  for (const slot of [0,1]) room.input(slot, { type: "steer", x: 0, y: -1 });
  advance(180);
  assert.deepEqual(last("lobby").result, {
    out: [{ slot: 0, cause: "wall" }, { slot: 1, cause: "wall" }],
    survivors: [],
  });
});

for (const [name, turn, out, survivors] of [
  ["striking the rival's body", -7/8, [{ slot: 0, cause: "body" }], [1]],
  ["two heads crossing", -1, [{ slot: 0, cause: "head-on" }, { slot: 1, cause: "head-on" }], []],
]) {
  test("Deathsnake ends on " + name, t => {
    const { room, advance, last } = startRoom(t, "deathsnake", 2);
    advance(30);
    room.input(0, { type: "steer", x: turn, y: 0 });
    room.input(1, { type: "steer", x: -5/8, y: 0 });
    advance(330);
    assert.deepEqual(last("lobby").result, { out, survivors });
  });
}

test("Deathsnake shares two power-ups and publishes the magnet's fruit motion to both racers", t => {
  let elapsed = 1000;
  t.mock.method(performance, "now", () => elapsed);
  const opening = (along,side) => ({
    x: .5*along + Math.sqrt(.75)*side,
    y: -2,
    z: 17 - Math.sqrt(.75)*along + .5*side,
  });
  const offLane = opening(9.5,4.8);
  const positions = [
    offLane, {x:-14,y:1,z:-13}, {x:-16,y:-2,z:1}, {x:5,y:4,z:-14},
    opening(5.5,0), {x:-7,y:4,z:-10},
  ];
  const draws = positions.flatMap(({x,y,z})=>[
    (x*x+z*z)/26**2, (Math.atan2(z,x)+2*Math.PI)%(2*Math.PI)/(2*Math.PI), (y+7)/13,
  ]);
  let seed = 9827;
  t.mock.method(Math,"random",()=>draws.shift() ??
    ((seed = (Math.imul(1664525,seed)+1013904223) >>> 0) / 4294967296));
  const clients = [[],[]];
  const room = createRace("AB22CD","reef",(client,message)=>{
    clients[client].push(structuredClone(message));
  },"deathsnake");
  room.add(0);
  room.add(1);
  room.input(0,{type:"start"});
  const items = clients[0].find(message=>message.type==="items").items;
  assert.deepEqual(items.filter(item=>["magnet","sprint","double"].includes(item.kind)).map(item=>item.kind),["magnet"]);
  const pear = items.find(item=>item.kind==="pear");
  assert.ok(Math.hypot(pear.x-offLane.x,pear.z-offLane.z)<.01);

  for(let tick=0;tick<70;tick++){
    elapsed += 1000/30;
    room.tick();
  }
  const log = clients[0];
  const magnet = log.find(message=>message.type==="pickup"&&message.slot===0&&message.kind==="magnet");
  const moving = log.find(message=>message.fruitMoves?.some(item=>item.id===pear.id&&item.pulling));
  const picked = log.find(message=>message.type==="pickup"&&message.slot===0&&message.item.id===pear.id);
  assert.ok(magnet && moving && picked);
  assert.ok(log.indexOf(magnet)<log.indexOf(moving) && log.indexOf(moving)<log.indexOf(picked));
  const fruit = moving.fruitMoves.find(item=>item.id===pear.id);
  assert.ok(Math.hypot(fruit.x-pear.x,fruit.z-pear.z)>.1);
  assert.deepEqual(clients[1].find(message=>message.fruitMoves?.some(item=>item.id===pear.id)),moving);
  assert.ok(log.findLast(message=>message.type==="frame").players[0].length>=13);
  assert.ok(!log.findLast(message=>message.type==="frame").fruitMoves?.some(item=>item.id===pear.id));
});
