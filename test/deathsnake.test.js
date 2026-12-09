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
  assert.ok(messages.some(m => m.type === "pickup" && m.points === 10));
  assert.ok(last("frame").players.every(p => p.life === 2 && p.score === 0));
  assert.equal(last("lobby").phase, "playing");
  assert.equal(roundLength("deathsnake", 10, 120), 46);
  assert.equal(roundLength("deathsnake", 100, 12000), MAX_LENGTH);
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
  assert.deepEqual(items.filter(item=>["magnet","sprint","double"].includes(item.kind)).map(item=>item.kind),["magnet","sprint"]);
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
