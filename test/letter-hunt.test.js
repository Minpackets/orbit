import test from 'node:test';
import assert from 'node:assert/strict';
import { createArenaLayout, soloOpening, terrainHit } from '../src/arena-layout.js';
import { outsideArena } from '../src/arena-shape.js';
import { CITY_BOUNDS, CITY_CARS, CITY_ROAD, CAR_HEIGHT, CAR_HALF_WIDTH,
  cityTrafficHit, trafficApproaches } from '../src/city-rules.js';
import { createLetterHunt, createLetterRoute, LETTER_HUNTS, SNAKE_LETTERS } from '../src/letter-hunt.js';
import { cubeState } from '../src/cube-rules.js';

test('each habitat fits the five-letter route to its seeded terrain',()=>{
  for (const map of Object.keys(LETTER_HUNTS)) {
    for (const seed of [0,1,42,69478961,2424692365,3879507784,0xffffffff]) {
      const {blockers}=createArenaLayout(map,seed);
      const opening=soloOpening(map,blockers);
      const route=createLetterRoute(map,blockers,opening);
      assert.equal(route?.length,SNAKE_LETTERS.length,map+' seed '+seed);
      let previous=opening.position;
      for (const point of route) {
        assert.equal(outsideArena(map,point,point.lane===undefined ? 2.25 : .55),false);
        assert.equal(terrainHit(map,blockers,point,1.8),null);
        for (let i=1;i<36;i++) {
          const t=i/36;
          const between={x:previous.x+(point.x-previous.x)*t,
            y:previous.y+(point.y-previous.y)*t,z:previous.z+(point.z-previous.z)*t};
          assert.equal(outsideArena(map,between,.55),false);
          assert.equal(terrainHit(map,blockers,between,.48),null);
        }
        previous=point;
      }
    }
  }
});

test('the two street letters require entering the lanes and leave gaps to cross',()=>{
  const {blockers}=createArenaLayout('city',0);
  const route=createLetterRoute('city',blockers,soloOpening('city',blockers));
  assert.deepEqual(route.filter(point=>point.lane!==undefined),[route[1],route[3]]);
  for (const point of [route[1],route[3]]) {
    assert.equal(point.x,CITY_ROAD.lanes[point.lane]);
    const shortest=Math.min(...CITY_CARS.filter(car=>car.lane===point.lane).map(car=>car.height));
    assert.ok(point.y+point.radius<CITY_BOUNDS.floor+CAR_HEIGHT*shortest+.42);
    assert.ok(point.radius<CAR_HALF_WIDTH+.42);
    let blocked=false, gap=0, longestGap=0;
    for (let frame=0;frame<240;frame++) {
      const time=frame/60;
      blocked ||= cityTrafficHit(point,time);
      gap=trafficApproaches(point.z,time,point.lane) ? 0 : gap+1;
      longestGap=Math.max(longestGap,gap);
    }
    assert.ok(blocked);
    assert.ok(longestGap>=60);
  }
  const hunt=createLetterHunt('city',route);
  hunt.step(1,route[0]);
  assert.equal(hunt.step(3,{...route[1],y:route[1].y+1.25}),null);
  assert.equal(hunt.step(4,route[1]).letter,'N');
});

test('every Reliquary letter remains reachable after the last contraction',()=>{
  const {blockers}=createArenaLayout('cube',0);
  const route=createLetterRoute('cube',blockers,soloOpening('cube',blockers));
  const {half}=cubeState(100);
  for (const mark of route) assert.equal(outsideArena('cube',mark,2.25,half),false);
  const hunt=createLetterHunt('cube',route);
  assert.deepEqual(route.map((mark,i)=>hunt.step(100+i*3,mark).letter),[...SNAKE_LETTERS]);
  assert.equal(hunt.finishedIn,12000);
});

test('a timeout clears collected letters and each retry has to spell the full word',()=>{
  const route=Array.from(SNAKE_LETTERS,(_letter,index)=>({x:index*9,y:0,z:0}));
  const hunt=createLetterHunt('ice',route);
  const limit=LETTER_HUNTS.ice.time;
  assert.equal(hunt.step(10,route[1]),null);
  assert.equal(hunt.remaining(100),limit);
  assert.equal(hunt.step(102,route[0]).letter,'S');
  assert.equal(hunt.step(104,route[2]),null);
  assert.equal(hunt.remaining(104),limit-2);
  assert.equal(hunt.step(105,route[1]).letter,'N');
  assert.equal(hunt.collected,'SN');
  assert.equal(hunt.step(102+limit,route[2]).type,'timeout');
  assert.equal(hunt.index,0);
  assert.equal(hunt.collected,'');
  assert.equal(hunt.finishedIn,0);
  assert.deepEqual(hunt.route,route);
  assert.equal(hunt.step(151,route[1]),null);
  assert.equal(hunt.step(152,route[0]).letter,'S');
  assert.equal(hunt.collected,'S');
  assert.equal(hunt.remaining(152),limit);
  assert.equal(hunt.step(154,route[2]),null);
  assert.equal(hunt.step(156,route[4]),null);
  assert.equal(hunt.step(152+limit,route[1]).type,'timeout');
  assert.equal(hunt.collected,'');
  assert.equal(hunt.finishedIn,0);
  const result=route.map((position,index)=>hunt.step(200+index*4.125,position));
  assert.equal(result.map(event=>event.letter).join(''),SNAKE_LETTERS);
  assert.equal(result.at(-1).type,'finish');
  assert.equal(hunt.finishedIn,16500);
  assert.equal(hunt.step(300,route[0]),null);
});
