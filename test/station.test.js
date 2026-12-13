import test from 'node:test';
import assert from 'node:assert/strict';
import { outsideArena } from '../src/arena-shape.js';
import { createArenaLayout, terrainHit } from '../src/arena-layout.js';
import { tracePortalShot } from '../src/portal-rules.js';
import { createRace } from '../src/race-engine.js';
import { STAR, classAt } from '../src/race-rules.js';
import { TOMB_ROOM_PROTOCOL } from '../src/tomb-rules.js';
import { createProgression } from '../src/progression.js';
import {
  CARGO_RAILS, SLIPSTREAM, SLIPSTREAM_LANES, STATION_BOUNDS, STATION_ROOM_PROTOCOL,
  stationCargoHit, stationCargoPose, stationPoint, stationSlipstream, stationWaypoint,
} from '../src/station-rules.js';

test('the ring has a sealed floor, ceiling and two hull faces with opposite portal normals',()=>{
  const {blockers}=createArenaLayout('station',123);
  const origin={x:28,y:3,z:0};
  const {inner,outer,floor,roof}=STATION_BOUNDS;
  assert.equal(outsideArena('station',origin,.45),false);
  for (const point of [{x:0,y:0,z:0},{x:outer+.1,y:0,z:0},{x:28,y:floor-.1,z:0},{x:28,y:roof+.1,z:0}])
    assert.equal(outsideArena('station',point,.45),true);
  for (const [direction,expected,normal] of [[-1,inner,1],[1,outer,-1]]) {
    const hit=tracePortalShot('station',blockers,origin,{x:direction,y:0,z:0});
    assert.ok(Math.abs(hit.hit.x-expected)<.01);
    assert.deepEqual(hit.normal,{x:normal,y:0,z:0});
  }
});

test('shuttles cross their rails while the flight lanes above stay clear',()=>{
  const rail=CARGO_RAILS[0], start=stationCargoPose(rail,0,{}), end=stationCargoPose(rail,Math.PI/.58,{});
  assert.ok(Math.hypot(start.x-end.x,start.z-end.z)>16);
  assert.equal(stationCargoHit(start,0),true);
  assert.equal(stationCargoHit(start,Math.PI/.58),false);
  assert.equal(stationCargoHit({...start,y:1},0),false);
  const a=SLIPSTREAM_LANES[0].angle;
  assert.equal(stationSlipstream(stationPoint(a,29,-4.5)),SLIPSTREAM.multiplier);
  assert.equal(stationSlipstream(stationPoint(a,29,1)),1);
  assert.equal(stationSlipstream(stationPoint(a,21,-4.5)),1);
  const startPoint=stationPoint(.15,27,-5), across=stationPoint(3.05,31,6);
  const waypoint=stationWaypoint(startPoint,across);
  assert.ok(Math.hypot(waypoint.x-startPoint.x,waypoint.z-startPoint.z)<10);
  assert.equal(outsideArena('station',waypoint,2),false);
});

test('the host uses the same station boost, cargo and runway layout as the client',t=>{
  let now=1000;
  t.mock.method(performance,'now',()=>now);
  const messages=[];
  const room=createRace('D154CA','reef',(to,msg)=>messages.push({to,msg}),'deathsnake',42);
  const last=(to,type)=>messages.findLast(entry=>entry.to===to && entry.msg.type===type)?.msg;
  room.add('host',undefined,STATION_ROOM_PROTOCOL,undefined,{cosmetic:'space-helmet',pet:'alien'});
  room.add('guest',undefined,TOMB_ROOM_PROTOCOL);
  room.input('host',{type:'map',map:'station'});
  assert.equal(room.state.map,'reef');
  assert.ok(last('host','map-blocked'));

  room.add('guest',undefined,STATION_ROOM_PROTOCOL);
  room.input('host',{type:'map',map:'station'});
  const lobby=last('guest','lobby');
  assert.equal(lobby.map,'station');
  assert.equal(lobby.profiles[0].cosmetic,'space-helmet');
  assert.equal(lobby.profiles[0].pet,'alien');
  assert.equal(room.add('old',undefined,TOMB_ROOM_PROTOCOL),false);
  assert.match(last('old','error').message,/Kepler Ring/);

  room.input('host',{type:'start'});
  assert.equal(last('guest','frame').stationTime,0);
  const {blockers}=createArenaLayout(lobby.map,lobby.seed);
  const items=last('guest','items').items;
  assert.ok(items.some(item=>item.kind===STAR && item.y>=6));
  for (const item of items) {
    assert.equal(outsideArena('station',item,1.5),false);
    assert.equal(terrainHit('station',blockers,item,.6),null);
  }

  now+=5000;
  room.tick();
  const p=room.state.players.get('host');
  const lane=stationPoint(SLIPSTREAM_LANES[0].angle,29,-4.5);
  Object.assign(p,lane,{pitch:0,yaw:0,grace:0});
  now+=1000/30;
  room.tick();
  const expected=6.6*classAt(p.cls).speed*SLIPSTREAM.multiplier/30;
  assert.ok(Math.abs(lane.z-p.z-expected)<1e-7);
  assert.ok(last('guest','frame').stationTime>0);

  Object.assign(p,stationCargoPose(CARGO_RAILS[0],2/30,{}),{pitch:0,yaw:0,grace:0});
  now+=1000/30;
  room.tick();
  assert.equal(room.state.phase,'finished');
  assert.deepEqual(last('guest','lobby').result.out,[{slot:0,cause:'cargo'}]);
});

test('Kepler Ring unlocks its helmet and alien through separate solo goals',()=>{
  const progress=createProgression();
  assert.equal(progress.equipLook('space-helmet','alien'),false);
  assert.deepEqual(progress.recordScore('station',2000),{stars:3,reward:'space-helmet'});
  assert.equal(progress.isPetUnlocked('alien'),false);
  assert.deepEqual(progress.recordLetterHunt('station',20500),{pet:'alien'});
  assert.equal(progress.equipLook('space-helmet','alien'),true);
});
