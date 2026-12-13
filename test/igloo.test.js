import test from "node:test";
import assert from "node:assert/strict";
import { createRace } from "../src/race-engine.js";
import { RACE_COUNTDOWN_SECONDS } from "../src/race-rules.js";
import { floorY, iglooRoofY, IGLOO_EAVES, RADIUS, outsideIgloo } from "../src/arena-shape.js";
import { createArenaLayout, terrainHit } from "../src/arena-layout.js";
import { FROST_BALL_RADIUS, FROST_FORTS, FROST_ROOM_PROTOCOL, FROST_SLOW, FROST_TOWER_Z, FROST_VOLLEY, frostFruit, frostVolleyAt } from "../src/frost-arena.js";

test("the igloo ceiling meets the walls and bounds follow the dome", () => {
  assert.equal(iglooRoofY(0,RADIUS),IGLOO_EAVES);
  assert.equal(iglooRoofY(0,0),24);
  assert.ok(iglooRoofY(30,0)<iglooRoofY(20,0));
  assert.equal(outsideIgloo({x:0,y:20,z:0},.45),false);
  assert.equal(outsideIgloo({x:39,y:20,z:0},.45),true);
  assert.equal(outsideIgloo({x:0,y:floorY(0,0),z:0},.45),true);
});

test("Frost Igloo rooms use the curved ceiling for racer collisions", t => {
  let time = 1000, seed = 8384;
  t.mock.method(performance,"now",()=>time);
  t.mock.method(Math,"random",()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296));
  const messages = [];
  const race = createRace("ICE001","ice",(slot,message)=>{if(slot===0) messages.push(message);},"deathsnake");
  race.add(0);
  race.add(1);
  assert.equal(messages.find(m=>m.type==="joined").map,"ice");
  race.input(0,{type:"start"});
  time += RACE_COUNTDOWN_SECONDS * 1000;
  race.tick();
  race.input(0,{type:"steer",x:0,y:-1});
  let highest = 0;
  let finish;
  for(let i=0;i<190;i++) {
    time+=1000/30;
    race.tick();
    const [leader] = messages.findLast(m=>m.type==="frame").players;
    highest=Math.max(highest,leader.y);
    finish=messages.findLast(m=>m.type==="lobby");
    if(finish.phase==="finished") break;
  }
  assert.ok(highest>18);
  assert.deepEqual(finish.result,{out:[{slot:0,cause:"wall"}],survivors:[1]});
  const [leader] = messages.findLast(m=>m.type==="frame").players;
  assert.ok(leader.y>iglooRoofY(leader.x,leader.z)-.45);
});

test("the igloo has open fort gates, reachable fruit and a clear snowball lane",()=>{
  const {blockers}=createArenaLayout("ice",0);
  for (const fort of FROST_FORTS) {
    for(let x=fort.x-7;x<=fort.x+7;x+=.5) {
      assert.equal(terrainHit("ice",blockers,{x,y:-8.65,z:0},.6),null);
    }
    assert.equal(terrainHit("ice",blockers,{x:fort.x,y:-8.65,z:FROST_TOWER_Z},.6),"terrain");
  }
  for (const bonus of [false,true]) {
    const routes=[];
    frostFruit(bonus,position=>{routes.push(position);return false;});
    assert.ok(routes.length>=4);
    for (const position of routes) {
      assert.equal(terrainHit("ice",blockers,position,2),null,JSON.stringify(position));
      assert.equal(outsideIgloo(position,1.6),false);
    }
  }
  const phase={};
  for (const fort of [0,1]) {
    const time=FROST_VOLLEY.first+FROST_VOLLEY.interval*fort;
    assert.equal(frostVolleyAt(time+.1,phase).warning,true);
    assert.equal(phase.fort,fort);
    for(let flight=.01;flight<FROST_VOLLEY.flight;flight+=.03) {
      frostVolleyAt(time+FROST_VOLLEY.warning+flight,phase);
      assert.equal(phase.warning,false);
      assert.equal(terrainHit("ice",blockers,phase,FROST_BALL_RADIUS),null);
    }
  }
});

test("the room broadcasts one snowball hit, slows the victim, and resets the volley on rematch",t=>{
  let time=1000;
  t.mock.method(performance,"now",()=>time);
  const messages=[[],[]];
  const race=createRace("FROST0","ice",(seat,message)=>messages[seat].push(message),"deathsnake");
  race.add(0,undefined,FROST_ROOM_PROTOCOL);
  assert.equal(race.add(1,undefined,FROST_ROOM_PROTOCOL-1),false);
  assert.match(messages[1].at(-1).message,/Reload Orbit Snake/);
  assert.equal(race.add(1,undefined,FROST_ROOM_PROTOCOL),true);
  race.input(0,{type:"start"});
  time += RACE_COUNTDOWN_SECONDS * 1000;
  race.tick();
  const [victim,rival]=race.state.players.values();
  const last=(seat,type)=>messages[seat].findLast(message=>message.type===type);
  const step=()=>{time+=1000/30;race.tick();};
  assert.deepEqual(last(0,"frame").frost,[0,-1]);
  assert.ok(race.state.items.some(item=>item.kind==="star" && item.y>2));
  for (const item of race.state.items) Object.assign(item,{x:999,z:999});
  const contact=FROST_VOLLEY.first+FROST_VOLLEY.warning+FROST_VOLLEY.flight*.5;
  const {x,y,z}=frostVolleyAt(contact,{});
  while (race.state.elapsed/30<contact+.4 && !last(0,"frost-impact")) {
    Object.assign(victim,race.state.elapsed/30>=contact-.04 ? {x,y,z} : {x:0,y:-5,z:6});
    Object.assign(rival,{x:-12,y:3,z:9});
    step();
  }
  const impact=last(0,"frost-impact");
  assert.deepEqual(impact?.slots,[0]);
  assert.deepEqual(last(1,"frost-impact"),impact);
  assert.equal(race.state.phase,"playing");
  assert.equal(victim.score,0);
  assert.ok(victim.frostUntil>race.state.elapsed/30);
  assert.equal(rival.frostUntil,0);
  const position={x:victim.x,y:victim.y,z:victim.z};
  step();
  const distance=Math.hypot(victim.x-position.x,victim.y-position.y,victim.z-position.z);
  assert.ok(Math.abs(distance-6.6/30*FROST_SLOW.speed)<1e-8);
  assert.equal(last(0,"frame").frost[1],0);
  assert.equal(messages[0].filter(message=>message.type==="frost-impact").length,1);
  victim.y=26;
  step();
  assert.equal(race.state.phase,"finished");
  race.input(0,{type:"start"});
  assert.deepEqual(last(1,"frame").frost,[0,-1]);
  assert.equal(victim.frostUntil,0);
});
