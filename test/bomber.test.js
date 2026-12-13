import test from "node:test";
import assert from "node:assert/strict";
import { createRace } from "../src/race-engine.js";
import { BOMB, CLASSES, RACE_COUNTDOWN_SECONDS } from "../src/race-rules.js";
import { FROST_ROOM_PROTOCOL } from "../src/frost-arena.js";
import { blastHitsSnake, seedTrail, tailHasPassed } from "../src/snake-contact.js";

const bomber = CLASSES.findIndex(c=>c.ability.id==="bomb");
const step = 1000/30;

function raceFixture(t, mode) {
  let time = 1000;
  t.mock.method(performance,"now",()=>time);
  const messages = [[],[]];
  const race = createRace("B04B33","ice",(seat,message)=>messages[seat].push(structuredClone(message)),mode);
  race.add(0,undefined,FROST_ROOM_PROTOCOL,undefined,{ cls:bomber });
  race.add(1,undefined,FROST_ROOM_PROTOCOL,undefined,{ cls:0 });
  race.input(0,{ type:"start" });
  time += RACE_COUNTDOWN_SECONDS * 1000;
  race.tick();
  for (const item of race.state.items) Object.assign(item,{ x:9999,z:9999 });
  const [caster,victim] = race.state.players.values();
  function place(player,x,z,yaw) {
    Object.assign(player,{ x,y:-2,z,yaw,pitch:0,sx:0,sy:0 });
    seedTrail(player);
  }
  function advance(ticks,position) {
    for (let i=0;i<ticks;i++) {
      position?.();
      time+=step;
      race.tick();
    }
  }
  const last = (seat,kind)=>messages[seat].findLast(message=>message.type===kind);
  place(caster,0,0,0);
  place(victim,14,3,Math.PI/2);
  return { race,caster,victim,place,advance,last };
}

test("a bomb reaches the visible tail between trail samples, and excludes hidden trail",()=>{
  const head={ x:14,y:0,z:0 }, trail=[{ x:14,y:0,z:0 },{ x:0,y:0,z:0 },{ x:-4,y:0,z:0 }];
  const blast={ x:0,y:0,z:0 };
  assert.ok(blastHitsSnake(blast,BOMB.radius,head,trail,14));
  assert.ok(!blastHitsSnake(blast,BOMB.radius,head,trail,6));
  assert.ok(!blastHitsSnake({x:0,y:8,z:0},BOMB.radius,head,trail,30));
});

test("the queued bomb follows trail distance through a turn and uses the current body length",()=>{
  const anchor={ x:0,y:0,z:0 };
  const corner={ x:2.6,y:0,z:0 };
  const trail=[corner,anchor,{x:-1,y:0,z:0}];
  assert.equal(tailHasPassed({x:2.6,y:0,z:.4},trail,5,anchor),false);
  assert.equal(tailHasPassed({x:2.6,y:0,z:.6},trail,5,anchor),true);
  assert.equal(tailHasPassed({x:2.6,y:0,z:.6},trail,6,anchor),false);
});

test("Bomber marks the head, arms after the tail passes, and damages a tail exactly once",t=>{
  const {race,caster,victim,place,advance,last}=raceFixture(t,"harvest");
  victim.extra=20;
  victim.score=48;
  race.input(0,{ type:"act" });
  race.input(0,{ type:"act" });
  race.input(1,{ type:"act" }); // Boost uses hold input.
  assert.equal(last(0,"frame").bombs,undefined);
  assert.equal(last(0,"frame").players[0].bombQueued,true);
  assert.equal(last(0,"frame").players[0].cd,0);
  advance(14);
  assert.equal(last(1,"frame").bombs,undefined);
  advance(1);
  const initial=last(0,"frame").bombs;
  const [bomb]=initial;
  assert.equal(initial.length,1);
  assert.equal(bomb.remaining,5);
  assert.equal(bomb.owner,0);
  assert.deepEqual({ x:bomb.x,y:bomb.y,z:bomb.z },{x:0,y:-2,z:0});
  assert.equal(last(0,"frame").players[0].bombQueued,undefined);
  assert.equal(last(0,"frame").players[0].cd,BOMB.cooldown);
  assert.deepEqual(last(1,"frame").bombs,initial);
  const park=()=>{
    place(caster,-18,-12,0);
    place(victim,14,bomb.z,Math.PI/2);
  };
  advance(120,park);
  assert.equal(last(1,"frame").bombs[0].remaining,1);
  advance(29,park);
  assert.equal(last(0,"bomb-blast"),undefined);
  assert.equal(victim.score,48);
  assert.equal(victim.length,25);
  advance(1,park);
  const event=last(0,"bomb-blast");
  assert.deepEqual(last(1,"bomb-blast"),event);
  assert.deepEqual(event.victims,[{ slot:1,segments:8,points:20,fatal:false }]);
  assert.equal(victim.length,17);
  assert.equal(victim.score,28);
  assert.equal(caster.length,5);
  advance(3,park);
  assert.equal(last(0,"frame").bombs,undefined);
  race.input(0,{ type:"act" });
  assert.equal(last(0,"frame").bombs,undefined);
  advance(147,park);
  assert.equal(victim.length,17,"damage stays applied as the round continues");
  race.input(0,{ type:"act" });
  assert.equal(last(0,"frame").players[0].bombQueued,true);
  advance(15);
  assert.notEqual(last(1,"frame").bombs[0].id,bomb.id);
});

test("a fatal blast ends Deathsnake and can catch the Bomber",t=>{
  const {race,caster,victim,place,advance,last}=raceFixture(t,"deathsnake");
  caster.score=52;
  race.input(0,{ type:"act" });
  advance(15);
  const bomb=last(0,"frame").bombs[0];
  advance(150,()=>{
    place(caster,bomb.x,bomb.z,0);
    place(victim,22,8,0);
  });
  assert.deepEqual(last(0,"lobby").result,{ out:[{ slot:0,cause:"bombed" }], survivors:[1] });
  assert.ok(last(0,"frame").players.every(p=>p.knockouts===undefined));
  assert.equal(caster.score,32);
  assert.equal(last(0,"frame").bombs,undefined);
  race.input(0,{ type:"start" });
  assert.equal(last(1,"lobby").phase,"playing");
  assert.equal(last(1,"frame").players[0].cd,0);
  assert.equal(last(1,"frame").bombs,undefined);
});

test("a fatal blast in Harvest respawns the victim with just the blast score penalty",t=>{
  const {race,caster,victim,place,advance,last}=raceFixture(t,"harvest");
  victim.score=50;
  victim.extra=5;
  race.input(0,{ type:"act" });
  advance(15);
  const bomb=last(0,"frame").bombs[0];
  advance(151,()=>{
    place(caster,-17,-12,0);
    place(victim,bomb.x,bomb.z,0);
  });
  assert.equal(victim.score,30);
  assert.equal(victim.length,5);
  assert.equal(victim.life,2);
  assert.equal(last(0,"frame").players[0].knockouts[1],1);
  assert.equal(last(1,"frame").players[1].knockouts,undefined);
  assert.equal(last(0,"lobby").phase,"playing");
});

test("respawning abandons a charge whose tail never reached the marked spot",t=>{
  const {race,caster,place,advance,last}=raceFixture(t,"harvest");
  race.input(0,{ type:"act" });
  assert.equal(last(0,"frame").players[0].bombQueued,true);
  place(caster,39.5,0,Math.PI/2);
  advance(2);
  assert.equal(caster.life,2);
  assert.equal(last(0,"frame").players[0].bombQueued,undefined);
  assert.equal(last(0,"frame").bombs,undefined);
});
