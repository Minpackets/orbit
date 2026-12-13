import test from "node:test";
import assert from "node:assert/strict";
import { createArenaLayout, terrainHit } from "../src/arena-layout.js";
import { outsideArena } from "../src/arena-shape.js";
import { CITY_BOUNDS, CITY_BRIDGE, CITY_CARS, CITY_ROAD, CITY_ROOM_PROTOCOL,
  CAR_HALF_LENGTH, CAR_HALF_WIDTH, CAR_HEIGHT, cityCarZ, cityFruit,
  cityTrafficHit, trafficApproaches } from "../src/city-rules.js";
import { buildVehicle } from "../src/city-vehicles.js";
import { createRace } from "../src/race-engine.js";
import { RACE_COUNTDOWN_SECONDS } from "../src/race-rules.js";

test("After Hours has navigable alleys, bridge clearance and reachable fruit",()=>{
  const {blockers}=createArenaLayout("city",0);
  const {x,z}=CITY_BRIDGE;
  assert.equal(terrainHit("city",blockers,{x,y:CITY_BRIDGE.y,z},.45),"terrain");
  for (const y of [-8,4]) assert.equal(terrainHit("city",blockers,{x,y,z},.45),null);
  assert.equal(terrainHit("city",blockers,{x:20,y:-9,z:-23},.45),"terrain");
  assert.equal(terrainHit("city",blockers,{x:20,y:-9,z:-11.5},.45),null);
  assert.equal(outsideArena("city",{x:33,y:-7,z:35},.45),false);
  assert.equal(outsideArena("city",{x:34,y:-7,z:35},.45),true);
  for (const bonus of [false,true]) {
    const points=[];
    cityFruit(bonus,position=>{points.push(position);return false;});
    assert.ok(points.length>=4);
    for (const point of points) {
      assert.equal(terrainHit("city",blockers,point,2),null,JSON.stringify(point));
      assert.equal(outsideArena("city",point,1.6),false);
    }
    if (bonus) assert.ok(points.every(point=>point.y>3));
  }
});

test("traffic moves in opposite directions and crossing signals warn before contact",()=>{
  assert.ok(cityCarZ(1,1)<cityCarZ(1,0));
  assert.ok(cityCarZ(4,1)>cityCarZ(4,0));
  const index=1, time=.5;
  const x=CITY_ROAD.lanes[CITY_CARS[index].lane], z=cityCarZ(index,time);
  assert.equal(cityTrafficHit({x,y:CITY_BOUNDS.floor+1,z},time),true);
  assert.equal(cityTrafficHit({x,y:CITY_BOUNDS.floor+3.3,z},time),false);
  assert.equal(cityTrafficHit({x:0,y:CITY_BOUNDS.floor+1,z},time),false);
  assert.ok(trafficApproaches(CITY_ROAD.crossings[0],time));
});

test("vehicle silhouettes stay within the shared traffic collision envelope",()=>{
  for (const kind of ["sedan","hatchback","van"]) {
    for (const mobile of [false,true]) {
      const {paint,fitted}=buildVehicle(kind,mobile);
      for (const geometry of [paint,fitted]) {
        geometry.computeBoundingBox();
        const {min,max}=geometry.boundingBox;
        assert.ok(min.x>=-CAR_HALF_WIDTH && max.x<=CAR_HALF_WIDTH,kind);
        assert.ok(min.z>=-CAR_HALF_LENGTH && max.z<=CAR_HALF_LENGTH,kind);
        assert.ok(max.y<CAR_HEIGHT+.04,kind); // A low taxi sign sits just above the roof.
        geometry.dispose();
      }
    }
  }
});

test("After Hours rooms share traffic timing and apply each mode's crash rules",t=>{
  let time=1000;
  t.mock.method(performance,"now",()=>time);
  for (const mode of ["deathsnake","harvest"]) {
    const messages=[[],[]];
    const race=createRace("CITY01","city",(slot,message)=>messages[slot].push(message),mode,93725);
    const last=(slot,type)=>messages[slot].findLast(message=>message.type===type);
    race.add(0,undefined,CITY_ROOM_PROTOCOL);
    assert.equal(race.add(1,undefined,CITY_ROOM_PROTOCOL-1),false);
    assert.match(messages[1].at(-1).message,/Reload Orbit Snake/);
    assert.equal(race.add(1,undefined,CITY_ROOM_PROTOCOL),true);
    race.input(0,{type:"start"});
    time += RACE_COUNTDOWN_SECONDS * 1000;
    race.tick();
    assert.equal(last(0,"joined").map,"city");
    assert.equal(last(1,"frame").cityTime,0);
    const [victim]=race.state.players.values();
    const life=victim.life;
    for (const item of race.state.items) item.z=999;
    time+=1000/30;
    race.tick();
    assert.equal(last(0,"frame").cityTime,1/30);
    assert.deepEqual(last(0,"frame"),last(1,"frame"));
    Object.assign(victim,{x:CITY_ROAD.lanes[0],y:CITY_BOUNDS.floor+1,z:cityCarZ(1,2/30),score:20});
    time+=1000/30;
    race.tick();
    if (mode==="deathsnake") {
      assert.deepEqual(last(1,"lobby").result,{out:[{slot:0,cause:"traffic"}],survivors:[1]});
      race.input(0,{type:"start"});
      assert.equal(last(1,"frame").cityTime,0);
    } else {
      assert.equal(race.state.phase,"playing");
      assert.equal(victim.life,life+1);
      assert.equal(victim.score,10);
    }
  }
});
