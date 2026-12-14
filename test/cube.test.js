import test from 'node:test';
import assert from 'node:assert/strict';
import { CUBE_BODY_CLEARANCE, CUBE_FRUIT_CLEARANCE, CUBE_HALF, cubeOpening, cubeState, slideCubeTrail } from '../src/cube-rules.js';
import { outsideArena } from '../src/arena-shape.js';
import { createRace } from '../src/race-engine.js';
import { CUBE_ROOM_PROTOCOL, RACE_COUNTDOWN_SECONDS } from '../src/race-rules.js';
import { advancePortalShot, createPortalPair, firePortal, portalCrossing, shrinkCubePortals } from '../src/portal-rules.js';
import { startRound } from './support/round.js';

test('the cube warns before each contraction and remains a traversable 18-metre cube',()=>{
  assert.deepEqual(cubeState(0),{half:26,phase:'waiting',left:10});
  assert.deepEqual(cubeState(10),{half:26,phase:'warning',left:3});
  assert.equal(cubeState(13).phase,'closing');
  assert.equal(cubeState(15.5).half,24.5);
  assert.equal(cubeState(18).half,23);
  let before=CUBE_HALF;
  for (let time=0;time<100;time+=.1) {
    const {half}=cubeState(time);
    assert.ok(half<=before && half>=9);
    before=half;
  }
  assert.equal(cubeState(88).phase,'final');
  for (let slot=0;slot<4;slot++) {
    const spawn=cubeOpening(slot,9);
    for (let step=-3;step<=spawn.runway;step++) {
      assert.equal(outsideArena('cube',{x:spawn.x,y:spawn.y,z:spawn.z-step*Math.cos(spawn.yaw)},.75,9),false);
    }
  }
});

test('the cube slides tail samples inward while retaining their tangential position and identity',()=>{
  const seam={x:17,y:23,z:-24,portalBreak:true,portalGates:[]};
  const inside={x:2,y:3,z:-4}, trail=[inside,seam];
  slideCubeTrail(trail,20);
  assert.equal(trail[1],seam);
  assert.deepEqual(inside,{x:2,y:3,z:-4});
  assert.deepEqual(seam,{x:17,y:20-CUBE_BODY_CLEARANCE,z:-20+CUBE_BODY_CLEARANCE,portalBreak:true,portalGates:[]});
  const saved={...seam};
  slideCubeTrail(trail,20);
  assert.deepEqual(seam,saved);
});

test('the host broadcasts the cube clock and constrains bodies and fruit before a head crash',t=>{
  let now=1000;
  t.mock.method(performance,'now',()=>now);
  const messages=[];
  const game=createRace('C4B001','cube',(to,msg)=>messages.push({to,msg}),'deathsnake',123);
  game.add('host');
  game.add('guest');
  startRound(game,'host');
  const last=(to,kind)=>messages.findLast(entry=>entry.to===to && entry.msg.type===kind).msg;
  assert.equal(last('guest','frame').cubeTime,0);
  now+=RACE_COUNTDOWN_SECONDS*1000;
  game.tick();
  game.state.elapsed=15*30;
  const host=game.state.players.get('host'), guest=game.state.players.get('guest');
  const half=cubeState(15+1/30).half;
  Object.assign(host,{x:half-1.5,y:2,z:0,yaw:0,pitch:0,catches:2,score:42});
  Object.assign(guest,{x:0,y:-6,z:0,yaw:0,pitch:0});
  const tail={x:25.8,y:2,z:4};
  host.trail=[{x:host.x,y:2,z:.5},tail];
  game.state.items=[{id:101,kind:'apple',x:-25.9,y:25.9,z:8}];
  now+=1000/30;
  game.tick();
  assert.equal(game.state.phase,'playing');
  assert.equal(host.score,42);
  assert.equal(tail.x,half-CUBE_BODY_CLEARANCE);
  assert.equal(tail.y,2);
  assert.equal(tail.z,4);
  const frame=last('host','frame');
  assert.deepEqual(last('guest','frame'),frame);
  assert.equal(frame.cubeTime,451/30);
  assert.deepEqual(frame.fruitMoves,[{id:101,x:-half+CUBE_FRUIT_CLEARANCE,y:half-CUBE_FRUIT_CLEARANCE,z:8,pulling:false}]);
  game.add('guest');
  assert.ok(last('guest','frame').players[0].portalTrail.length>0);
  Object.assign(host,{x:half-.51,y:0,z:0,yaw:Math.PI/2,pitch:0});
  now+=1000/30;
  game.tick();
  assert.equal(game.state.phase,'finished');
  assert.deepEqual(last('guest','lobby').result,{out:[{slot:0,cause:'wall'}],survivors:[1]});
  startRound(game,'host');
  assert.equal(last('guest','frame').cubeTime,0);
});

test('the cube updates a portal shot and its gates when the mounting walls move',()=>{
  const pair=createPortalPair();
  const from={x:0,y:0,z:0}, right={x:1,y:0,z:0}, left={x:-1,y:0,z:0};
  assert.ok(firePortal(pair,'cube',[],from,right,0,undefined,26));
  shrinkCubePortals(pair,26,23);
  assert.equal(pair.shot.to.x,23);
  assert.equal(advancePortalShot(pair,.5).placed,true);
  assert.ok(pair.gates[0].x>22 && pair.gates[0].x<23);
  assert.ok(firePortal(pair,'cube',[],from,left,1,undefined,23));
  assert.equal(advancePortalShot(pair,1.5).linked,true);
  const original=pair.gates[0].x;
  shrinkCubePortals(pair,23,20);
  assert.equal(pair.gates[0].x,original-3);
  const transit=portalCrossing([pair],{x:19,y:0,z:0},{x:20,y:0,z:0},right,2,'cube',[],undefined,20);
  assert.ok(transit && !outsideArena('cube',transit.destination,.53,20));
});

test('a Harvest Race crash respawns inside the final cube with a clear trail',t=>{
  let now=1000;
  t.mock.method(performance,'now',()=>now);
  const game=createRace('C4B001','cube',()=>{},'harvest');
  game.add('host');
  game.add('guest');
  startRound(game,'host');
  now+=RACE_COUNTDOWN_SECONDS*1000;
  game.tick();
  game.state.elapsed=89*30;
  const host=game.state.players.get('host'),guest=game.state.players.get('guest');
  Object.assign(host,{x:8.5,y:0,z:0,yaw:Math.PI/2,pitch:0,score:20});
  Object.assign(guest,{x:0,y:2,z:0,yaw:0,pitch:0});
  now+=1000/30;
  game.tick();
  assert.equal(game.state.phase,'playing');
  assert.equal(host.score,10);
  assert.equal(host.life,2);
  assert.deepEqual([host.x,host.y,host.z],[-9*.29,-9*.29*.6,5]);
  assert.ok(host.trail.every(point=>!outsideArena('cube',point,.72,9)));
});

test('clients that predate the cube can still join other habitats',()=>{
  const messages=[];
  const game=createRace('C4B001','reef',(to,msg)=>messages.push({to,msg}));
  game.add('host');
  assert.ok(game.add('guest',undefined,CUBE_ROOM_PROTOCOL-1));
  game.input('host',{type:'map',map:'cube'});
  assert.equal(game.state.map,'reef');
  assert.equal(messages.at(-1).msg.type,'map-blocked');
  game.add('guest',undefined,CUBE_ROOM_PROTOCOL);
  game.input('host',{type:'map',map:'cube'});
  assert.equal(game.state.map,'cube');
  assert.equal(game.add('old',undefined,CUBE_ROOM_PROTOCOL-1),false);
});
