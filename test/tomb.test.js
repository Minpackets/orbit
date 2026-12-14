import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace } from '../src/race-engine.js';
import { RACE_MAP_PROTOCOL, STAR } from '../src/race-rules.js';
import { createProgression, PROGRESS_KEY } from '../src/progression.js';
import { createArenaLayout, terrainHit } from '../src/arena-layout.js';
import { outsideArena } from '../src/arena-shape.js';
import { SUN_WARDS, TOMB_ROOM_PROTOCOL, TOMB_UPDRAFTS, sunWardHit, sunWardState, tombLift } from '../src/tomb-rules.js';

test('Sun Wards telegraph one at a time and have a safe route above and around them',()=>{
  for (const [i,ward] of SUN_WARDS.entries()) {
    const arrival=3+i*4;
    const center={x:ward.x,y:ward.top-1,z:ward.z};
    assert.equal(sunWardState(ward,arrival-.01),'idle');
    assert.equal(sunWardState(ward,arrival+.01),'warning');
    assert.equal(sunWardHit(center,arrival+1.64),false);
    assert.equal(sunWardHit(center,arrival+1.65),true);
    assert.equal(sunWardHit({...center,y:ward.top+.5},arrival+2),false);
    assert.equal(sunWardHit({...center,z:ward.z+ward.depth+.5},arrival+2),false);
    assert.equal(sunWardHit(center,arrival+3.76),false);
    assert.equal(sunWardHit(center,arrival+14),true);
  }
  for (let time=0;time<30;time+=.1) {
    assert.ok(SUN_WARDS.filter(ward=>sunWardState(ward,time)!=='idle').length<=1);
  }
});

test('the Tomb updrafts taper at the edges and lead to clear routes above the gateways',()=>{
  const {blockers}=createArenaLayout('tomb',42);
  for (const {x,z,radius,bottom,top} of TOMB_UPDRAFTS) {
    const center={x,y:-5,z};
    assert.ok(tombLift(center)>0);
    assert.ok(tombLift({...center,x:x+radius*.75})<tombLift(center));
    assert.equal(tombLift({...center,x:x+radius+.01}),0);
    assert.equal(tombLift({...center,y:bottom}),0);
    assert.equal(tombLift({...center,y:top}),0);
    const crossing={x,y:0,z:Math.sign(z)*4};
    assert.equal(terrainHit('tomb',blockers,crossing,.42),'terrain');
    assert.equal(terrainHit('tomb',blockers,{...crossing,y:-6},.42),null);
    assert.equal(terrainHit('tomb',blockers,{...crossing,y:4.3},.42),null);
  }
});

test('the Tomb room requires the current layout and simulates updrafts and timed Sun Wards',t=>{
  let now=1000;
  t.mock.method(performance,'now',()=>now);
  const messages=[];
  const room=createRace('A41234','reef',(to,msg)=>messages.push({to,msg}),'deathsnake',42);
  const last=(to,type)=>messages.findLast(entry=>entry.to===to && entry.msg.type===type)?.msg;
  room.add('host',undefined,TOMB_ROOM_PROTOCOL,undefined,{cosmetic:'pharaoh',pet:'ibis'});
  room.add('guest',undefined,RACE_MAP_PROTOCOL);
  room.input('host',{type:'map',map:'tomb'});
  assert.equal(room.state.map,'reef');
  assert.ok(last('host','map-blocked'));
  room.add('guest',undefined,TOMB_ROOM_PROTOCOL);
  room.input('host',{type:'map',map:'tomb'});
  assert.equal(last('guest','lobby').map,'tomb');
  assert.equal(last('guest','lobby').profiles[0].cosmetic,'pharaoh');
  assert.equal(last('guest','lobby').profiles[0].pet,'ibis');
  assert.equal(room.add('old',undefined,TOMB_ROOM_PROTOCOL-1),false);
  assert.match(last('old','error').message,/Tomb of the Sun/);
  room.input('host',{type:'start'});
  assert.equal(last('guest','frame').tombTime,0);
  const {blockers}=createArenaLayout(room.state.map,room.state.seed);
  const items=last('guest','items').items;
  const star=items.find(item=>item.kind===STAR);
  assert.deepEqual([star.x,star.y,star.z],[0,-.8,1]);
  for (const item of items) {
    assert.equal(outsideArena('tomb',item,1.5),false);
    assert.equal(terrainHit('tomb',blockers,item,2),null);
  }

  now+=5000;
  room.tick();
  const host=room.state.players.get('host'), guest=room.state.players.get('guest');
  const shaft=TOMB_UPDRAFTS[0];
  Object.assign(host,{x:shaft.x,y:-5,z:shaft.z,yaw:0,pitch:0,grace:0});
  now+=1000/30;
  room.tick();
  assert.ok(Math.abs(host.y-(-5+tombLift({...shaft,y:-5})/30))<1e-6);
  assert.equal(room.state.phase,'playing');
  const ward=SUN_WARDS[0];
  function enterWard() {
    Object.assign(host,{x:ward.x,y:-6,z:ward.z+.2,yaw:0,pitch:0,grace:0});
    Object.assign(guest,{x:2,y:9,z:23,yaw:0,pitch:0});
    now+=1000/30;
    room.tick();
  }
  room.state.elapsed=120;
  enterWard();
  assert.equal(room.state.phase,'playing');
  assert.ok(last('guest','frame').tombTime>4);
  room.state.elapsed=149;
  enterWard();
  assert.equal(room.state.phase,'finished');
  assert.deepEqual(last('guest','lobby').result.out,[{slot:0,cause:'sunward'}]);
  assert.equal(last('guest','frame').tombTime,5);
});

test('the Tomb awards headgear at three stars and Reed from the separate letter hunt',()=>{
  const saved=new Map([[PROGRESS_KEY,JSON.stringify({grandTourEarned:true,equippedPet:'penguin'})]]);
  const storage={getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value)};
  const progress=createProgression(storage);
  assert.equal(progress.equippedPet,'penguin');
  assert.equal(progress.equipLook('pharaoh','ibis'),false);
  progress.recordScore('tomb',1999);
  assert.equal(progress.isUnlocked('pharaoh'),false);
  assert.deepEqual(progress.recordScore('tomb',2000),{stars:3,reward:'pharaoh'});
  assert.equal(progress.isPetUnlocked('ibis'),false);
  assert.deepEqual(progress.recordLetterHunt('tomb',23000),{pet:'ibis'});
  assert.equal(progress.equipLook('pharaoh','ibis'),true);
  assert.equal(createProgression(storage).equippedPet,'ibis');
  assert.equal(createProgression(storage).equipped,'pharaoh');
});
