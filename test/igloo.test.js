import test from "node:test";
import assert from "node:assert/strict";
import { createRace } from "../src/race-engine.js";
import { floorY, iglooRoofY, IGLOO_EAVES, RADIUS, outsideIgloo } from "../src/arena-shape.js";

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
