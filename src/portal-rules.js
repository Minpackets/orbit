import { outsideArena } from './arena-shape.js';
import { terrainHit } from './arena-layout.js';

export const PORTAL_ROOM_PROTOCOL=6;
export const PORTAL={radius:1.56,reach:14,lifetime:20,recharge:.75,exitOffset:.22};
export const PORTAL_TRAIL_SAMPLES=24;
const entryRadius=PORTAL.radius-.32;
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const offset=(a,b,t=1)=>({x:a.x+b.x*t,y:a.y+b.y*t,z:a.z+b.z*t});
const delta=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const unit=p=>offset({x:0,y:0,z:0},p,1/Math.hypot(p.x,p.y,p.z));
const negate=p=>({x:-p.x,y:-p.y,z:-p.z});
const cross=(a,b)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});

export function portalBasis(normal) {
  const right=unit(cross(Math.abs(normal.y)>.975 ? {x:0,y:0,z:1} : {x:0,y:1,z:0},normal));
  return {right,up:cross(normal,right),normal};
}

function rotateThrough(vector,entry,exit) {
  const x=-dot(vector,entry.right), y=dot(vector,entry.up), z=-dot(vector,entry.normal);
  return offset(offset(offset({x:0,y:0,z:0},exit.right,x),exit.up,y),exit.normal,z);
}

export function createPortalPair(owner=0) {
  return {owner,gates:[null,null],next:0,serial:0,readyAt:0,endAt:0};
}

function clearSpace(map,blockers,point,margin) {
  return !outsideArena(map,point,margin) && !terrainHit(map,blockers,point,margin);
}

export function placePortal(pair,map,blockers,head,direction,time) {
  if (time<pair.readyAt) return 'cooldown';
  if (time>=pair.endAt) {
    pair.gates=[null,null];
    pair.next=0;
  }
  const other=pair.gates[1-pair.next];
  let destination=null;
  for (let distance=.55;distance<=PORTAL.reach;distance+=.30) {
    const point=offset(head,direction,distance);
    // A shot stops at solid terrain. The opening also needs room all around it.
    if (!clearSpace(map,blockers,point,.42)) break;
    if (distance<2.8 || !clearSpace(map,blockers,point,PORTAL.radius+.26)) continue;
    if (other && Math.hypot(point.x-other.x,point.y-other.y,point.z-other.z)<PORTAL.radius*2+.85) continue;
    destination=point;
  }
  if (!destination) return 'blocked';
  pair.gates[pair.next]={...destination,normal:negate(direction),owner:pair.owner,side:pair.next,id:++pair.serial};
  pair.next=1-pair.next;
  pair.readyAt=time+PORTAL.recharge;
  pair.endAt=time+PORTAL.lifetime;
  return 'placed';
}

export function portalView(pair,time) {
  if (!pair || time>=pair.endAt) return null;
  return {owner:pair.owner,gates:pair.gates,remaining:Math.ceil(pair.endAt-time),next:pair.next};
}

export function portalCrossing(pairs,from,to,direction,time,map,blockers,occupied) {
  let earliest=1, transit=null;
  for (const pair of pairs) {
    if (time>=pair.endAt || !pair.gates[0] || !pair.gates[1]) continue;
    for (let index=0;index<2;index++) {
      const entrance=pair.gates[index], exit=pair.gates[1-index];
      const near=dot(delta(from,entrance),entrance.normal), far=dot(delta(to,entrance),entrance.normal);
      if (near<=0 || far>0) continue;
      const t=near/(near-far);
      if (t>earliest) continue;
      const hit=offset(from,delta(to,from),t);
      const local=delta(hit,entrance);
      if (dot(local,local)>entryRadius**2) continue;
      const before=portalBasis(entrance.normal), after=portalBasis(exit.normal);
      const emerge=offset(offset(exit,rotateThrough(local,before,after)),exit.normal,PORTAL.exitOffset);
      const destination=offset(emerge,rotateThrough(delta(to,hit),before,after));
      if (!clearSpace(map,blockers,destination,.53) || occupied?.(emerge) || occupied?.(destination)) continue;
      earliest=t;
      transit={entry:hit,exit:emerge,destination,fraction:t,direction:rotateThrough(direction,before,after),
        entryGate:entrance,exitGate:exit};
    }
  }
  return transit;
}

// Mark the older sample. The gap itself is zero arc length and draws no mesh.
export function addPortalSeam(trail,transit,makePoint=({x,y,z})=>({x,y,z})) {
  const entry=makePoint(transit.entry), exit=makePoint(transit.exit);
  entry.portalBreak=true;
  entry.portalGates=[transit.entryGate,transit.exitGate];
  trail.splice(0,0,exit,entry);
  trail.length-=2;
}
