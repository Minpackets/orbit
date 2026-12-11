import assert from "node:assert/strict";
import test from "node:test";
import { CLASSES } from "../src/race-rules.js";
import { createRace } from "../src/race-engine.js";
import { addPortalSeam, createPortalPair, placePortal, portalCrossing, portalView,
  PORTAL, PORTAL_ROOM_PROTOCOL } from "../src/portal-rules.js";
import { blastHitsSnake, portalTrailForReconnect, seedTrail, snakeContacts, tailHasPassed } from "../src/snake-contact.js";

const point=(x,y,z)=>({x,y,z});
const north=point(0,0,-1), east=point(1,0,0);
const riftwalker=CLASSES.findIndex(({ability})=>ability.id==="portal");

test("portals alternate, stop at solids, and need separately placed ends",()=>{
  const pair=createPortalPair(2);
  const wall={center:point(0,-5,-7),halfX:4,halfZ:.5,verticalRadius:5};
  assert.equal(placePortal(pair,"city",[wall],point(0,-5,0),north,0),"placed");
  const first=pair.gates[0];
  assert.equal(first.owner,2);
  assert.ok(first.z>-7+PORTAL.radius+.5);
  assert.equal(placePortal(pair,"city",[wall],point(0,-5,0),north,.5),"cooldown");
  assert.equal(placePortal(pair,"city",[wall],point(0,-5,0),north,1),"blocked");
  assert.equal(placePortal(pair,"city",[wall],point(4,-5,3),east,1.1),"placed");
  assert.deepEqual(pair.gates.map(p=>p.side),[0,1]);
  assert.equal(pair.next,0);
  const old=pair.gates[1];
  assert.equal(placePortal(pair,"city",[],point(-10,0,0),north,2),"placed");
  assert.equal(pair.gates[1],old);
  assert.equal(portalView(pair,PORTAL.lifetime+2),null);
  assert.equal(placePortal(pair,"city",[],point(0,0,0),north,PORTAL.lifetime+2),"placed");
  assert.equal(pair.gates[1],null);
});

test("a front crossing preserves momentum, skips the gap, and checks the whole exit",()=>{
  const pair=createPortalPair();
  placePortal(pair,"city",[],point(0,0,8),north,0);
  placePortal(pair,"city",[],point(0,0,-4),east,1);
  const [a,b]=pair.gates;
  const from=point(a.x+.27,a.y+.23,a.z+.27);
  const to=point(a.x+.27,a.y+.23,a.z-.44);
  const warp=portalCrossing([pair],from,to,north,2,"city",[]);
  assert.ok(warp);
  assert.ok(Math.abs(warp.destination.x-(b.x-.44-PORTAL.exitOffset))<1e-10);
  assert.ok(Math.abs(warp.destination.y-(b.y+.23))<1e-10);
  assert.ok(Math.abs(warp.destination.z-(b.z-.27))<1e-10);
  assert.deepEqual(warp.direction,point(-1,0,0));
  assert.equal(portalCrossing([pair],from,to,north,2,"city",[],()=>true),null);
  assert.equal(portalCrossing([pair],to,from,point(0,0,1),2,"city",[]),null);
  assert.equal(portalCrossing([pair],point(a.x+2,a.y,a.z+.4),point(a.x+2,a.y,a.z-.4),north,2,"city",[]),null);
  const back=portalCrossing([pair],point(b.x-.5,b.y,b.z),point(b.x+.4,b.y,b.z),east,2,"city",[]);
  assert.ok(back);
  assert.deepEqual(back.direction,point(0,0,1));
});

test("a split trail keeps its real length and can be hit on both sides but not between portals",()=>{
  const anchor=point(-.6,0,0);
  const trail=[anchor,point(-1,0,0),point(-2,0,0),point(-3,0,0),point(-4,0,0)];
  const entry=point(0,0,0), exit=point(0,0,18), head=point(0,0,19);
  addPortalSeam(trail,{entry,exit,entryGate:{},exitGate:{}});
  assert.equal(tailHasPassed(head,trail,5,anchor),false);
  assert.equal(blastHitsSnake(point(-1,0,0),.3,head,trail,5),true);
  assert.equal(blastHitsSnake(point(0,0,18.75),.3,head,trail,5),true);
  assert.equal(blastHitsSnake(point(0,0,9),1,head,trail,5),false);
  const snake={...head,trail,previous:point(0,0,18.8),length:5,slot:0};
  const rival={x:0,y:0,z:9,yaw:0,pitch:0,length:5,slot:1};
  seedTrail(rival);
  snake.portalApproach={from:point(0,0,-.4),to:entry,fraction:.3};
  assert.equal(snakeContacts([snake,rival],true).size,0);
  Object.assign(rival,point(0,0,-.5));
  seedTrail(rival);
  assert.deepEqual([...snakeContacts([snake,rival],true)],[[0,"head-on"],[1,"head-on"]]);
  assert.ok(portalTrailForReconnect(snake).some(sample=>sample[3]));
});

test("multiplayer sends linked portals, lets another class traverse, and restores split trails on reconnect",t=>{
  let now=1000;
  t.mock.method(performance,"now",()=>now);
  const messages=[[],[],[]];
  const room=createRace("RIFT42","city",(slot,msg)=>messages[slot].push(msg),"harvest",42);
  const guestId="a".repeat(32);
  room.add(0,undefined,PORTAL_ROOM_PROTOCOL,undefined,{cls:riftwalker});
  room.add(1,undefined,PORTAL_ROOM_PROTOCOL,guestId,{cls:0});
  room.input(0,{type:"start"});
  const [host,guest]=room.state.players.values();
  for (const item of room.state.items) item.z=999;
  const pose=(p,x,y,z,yaw)=>{
    Object.assign(p,{x,y,z,yaw,pitch:0,sx:0,sy:0});
    seedTrail(p);
  };
  const latest=(slot,type)=>messages[slot].findLast(message=>message.type===type);
  pose(host,0,4,8,0);
  pose(guest,-23,14,18,0);
  room.input(1,{type:"act"});
  assert.equal(guest.portals,null);
  room.input(0,{type:"act"});
  assert.equal(latest(0,"frame").portals[0].gates[1],null);
  while (room.state.elapsed<25) {
    now+=1000/30;
    room.tick();
  }
  pose(host,-.3,4,8,Math.PI/2);
  room.input(0,{type:"act"});
  const [pair]=latest(1,"frame").portals;
  assert.ok(pair.gates.every(Boolean));
  assert.deepEqual(pair,latest(0,"frame").portals[0]);
  const [entrance,exit]=pair.gates;
  pose(guest,entrance.x,entrance.y,entrance.z+.1,0);
  now+=1000/30;room.tick();
  const transit=latest(1,"portal-transit");
  assert.equal(transit.slot,1);
  assert.deepEqual(transit,latest(0,"portal-transit"));
  assert.ok(guest.x<exit.x && guest.x>exit.x-1 && Math.abs(guest.yaw+Math.PI/2)<1e-8);
  assert.equal(guest.life,transit.life);
  assert.ok(guest.trail.some(sample=>sample.portalBreak));
  assert.ok(room.add(2,undefined,PORTAL_ROOM_PROTOCOL,guestId,{cls:0}));
  const restored=latest(2,"frame").players.find(player=>player.slot===1);
  assert.ok(restored.portalTrail.some(sample=>sample[3]));
  assert.ok(latest(2,"frame").portals[0].gates.every(Boolean));
});
