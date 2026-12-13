import test from 'node:test';
import assert from 'node:assert/strict';
import { outsideArena } from '../src/arena-shape.js';
import { createCityBoundary, CITY_BOUNDARY_FADE_DISTANCE } from '../src/city-boundary.js';
import { CITY_BOUNDS } from '../src/city-rules.js';
import { createRace } from '../src/race-engine.js';
import { createStationLasers, LASER_WARNING_SECONDS } from '../src/station-lasers.js';
import { STATION_ROOM_PROTOCOL } from '../src/station-rules.js';

const midpoint = (a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2});

test('seeded laser warnings are reproducible, vary in angle, and are harmless until the pulse',()=>{
  const seed=81932, schedule=createStationLasers(seed);
  const shot=schedule.sample(3.6)[0];
  const {from,to,fires,ends}=shot;
  const location=midpoint(from,to);
  assert.equal(shot.phase,'warning');
  assert.ok(ends>fires);
  assert.equal(outsideArena('station',from,0),false);
  assert.equal(outsideArena('station',to,0),false);
  assert.deepEqual(createStationLasers(seed).sample(3.6)[0],shot);
  assert.notDeepEqual(createStationLasers(seed+1).sample(3.6)[0].to,to);
  assert.equal(schedule.hit(location,location,fires-.01,fires-.01),false);
  assert.equal(schedule.hit(location,location,fires+.01,fires+.01),true);
  assert.equal(schedule.hit(location,location,ends+.01,ends+.01),false);
  const direction={x:to.x-from.x,z:to.z-from.z};
  const {period,first}=shot;
  const next=schedule.sample(first+period+.1)[0];
  assert.equal(next.phase,'warning');
  assert.notDeepEqual({x:next.to.x-next.from.x,z:next.to.z-next.from.z},direction);
});

test('laser contact sweeps only the energized part of the step and skips the gap between portals',()=>{
  const schedule=createStationLasers(3892);
  const beam=schedule.sample(3.5)[0];
  const {fires}=beam;
  const center=midpoint(beam.from,beam.to);
  const lower={...center,y:center.y-2.4}, higher={...center,y:center.y+2.4};
  assert.equal(schedule.hit(lower,higher,fires+.02,fires+.11),true);
  assert.equal(schedule.hit(lower,higher,fires-.11,fires+.005),false);
  assert.equal(schedule.hit(higher,higher,fires+.02,fires+.11,{from:lower,to:lower,fraction:.5}),false);
  assert.equal(schedule.hit(higher,higher,fires+.02,fires+.11,{from:lower,to:center,fraction:.5}),true);
});

test('the multiplayer host rejects a client missing lasers and applies the same active pulse', t=>{
  let now=1000;
  t.mock.method(performance,'now',()=>now);
  const seed=14259, messages=[];
  const room=createRace('314EF7','station',(to,msg)=>messages.push({to,msg}),'deathsnake',seed);
  assert.equal(room.add('outdated',undefined,STATION_ROOM_PROTOCOL-1),false);
  room.add('host');
  room.add('guest');
  room.input('host',{type:'start'});
  now+=5000;
  room.tick();

  const time=3.2+LASER_WARNING_SECONDS;
  const beam=createStationLasers(seed).sample(time+.05)[0];
  const host=room.state.players.get('host');
  Object.assign(host,midpoint(beam.from,beam.to),{pitch:0,yaw:0,grace:0});
  room.state.elapsed=Math.ceil(time*30)-1;
  now+=1000/30;
  room.tick();
  assert.equal(room.state.phase,'finished');
  assert.deepEqual(room.state.result.out,[{slot:0,cause:'station-laser'}]);
  const frame=messages.findLast(({to,msg})=>to==='guest' && msg.type==='frame').msg;
  assert.ok(frame.stationTime>=time && frame.stationTime<beam.ends);
});

test('the city field fades in only on nearby invisible limit faces',()=>{
  const {root,update}=createCityBoundary({matches:true});
  const {halfX,halfZ,roof}=CITY_BOUNDS;
  const {children}=root;
  const east=root.getObjectByName('East boundary');
  const sky=root.getObjectByName('Sky boundary');
  update({x:0,y:0,z:0},4);
  assert.ok(children.every(mesh=>!mesh.visible));
  update({x:halfX-CITY_BOUNDARY_FADE_DISTANCE/2,y:0,z:0},4);
  assert.deepEqual(children.filter(mesh=>mesh.visible),[east]);
  assert.equal(east.position.x,halfX);
  const first=east.material.uniforms.strength.value;
  assert.ok(first>0 && first<1);
  update({x:halfX-.45,y:roof-1,z:-halfZ+2},5);
  assert.equal(east.material.uniforms.strength.value,1);
  assert.equal(sky.position.y,roof);
  assert.ok(sky.visible);
  assert.equal(sky.material.uniforms.clock.value,0);
  assert.ok(root.getObjectByName('North boundary').visible);
  update({x:0,y:CITY_BOUNDS.floor+.5,z:0},6);
  assert.ok(children.every(mesh=>!mesh.visible));
});
