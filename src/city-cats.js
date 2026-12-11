import * as THREE from 'three';
import { CITY_BOUNDS, CITY_CAT_HOMES } from './city-rules.js';
import { terrainHit } from './arena-layout.js';
import { createPatrolModel } from './patrol-models.js';

const ground=CITY_BOUNDS.floor+.11;
const closest=new THREE.Vector3(), previous=new THREE.Vector3(), sample=new THREE.Vector3();
const {clamp,lerp}=THREE.MathUtils;

function poseCat(rig,walk,crouch,jump,time,motion) {
  const stride=motion ? Math.sin(time*11)*walk : 0;
  for (const {side,front,limb} of rig.legs) {
    const offset=side*(front ? 1 : -1);
    limb.rotation.x=offset*stride*.61+crouch*(front ? -.68 : .58)+jump*(front ? -.58 : .62);
  }
  rig.tail.rotation.y=motion ? Math.sin(time*4)*(.29+.38*crouch) : 0;
  rig.tail.rotation.x=-.10-crouch*.34+jump*.38;
  rig.head.rotation.x=.16*crouch-jump*.25;
  rig.body.scale.y=1-.15*crouch+.08*jump;
  rig.jawBottom.rotation.x=-.15*jump;
  rig.warning.visible=crouch>0;
}

export function cityPatrolAnchor(target,blockers) {
  const side=target.x<0 ? -1 : 1;
  const start=clamp(target.z,-26,26);
  for (const shift of [0,1.75,-1.75,3.5,-3.5,5.2,-5.2]) {
    const point=new THREE.Vector3(side*11.78,ground,clamp(start+shift,-29,29));
    if (!terrainHit('city',blockers,point,.64)) return point;
  }
  return new THREE.Vector3(side*11.62,ground,0);
}

export function stepCityPatrol(cat,dt,time,player,blockers,reducedMotion,warn) {
  const u=cat.userData, rig=u.rig;
  const p=cat.position, age=time-u.start;
  let walk=0,crouch=0,jump=0;
  if (u.pounce) {
    if (u.stun) u.pounce.begin+=dt;
    const {from,to,begin,yaw}=u.pounce;
    const flight=time-begin-.62;
    const progress=clamp(flight/.9,0,1);
    jump=Math.sin(progress*Math.PI);
    crouch=flight<0 ? .32+.68*clamp((time-begin)/.62,0,1) : 0;
    p.lerpVectors(from,to,progress);
    p.y=ground+jump*3.28-.18*crouch;
    cat.rotation.y=yaw;
    if (progress===1) {u.pounce=null;u.readyAt=time+2.75;}
  } else if (!u.stun) {
    const reach=Math.hypot(player.x-p.x,player.z-p.z);
    if (age>.95 && time>=(u.readyAt ?? 0) && reach>1.15 && reach<7.2 && player.y<ground+5.1) {
      closest.set(player.x-p.x,0,player.z-p.z).multiplyScalar(Math.min(1,6.7/reach));
      const from=p.clone().setY(ground);
      const to=from.clone().add(closest);
      let open=true;
      for (let k=1;k<=10;k++) {
        const along=k/10;
        sample.lerpVectors(from,to,along);
        sample.y+=Math.sin(along*Math.PI)*3.28+.47;
        if (terrainHit('city',blockers,sample,.49)) {open=false;break;}
      }
      if (open) {
        u.pounce={from,to,begin:time,yaw:Math.atan2(-closest.x,-closest.z)};
        warn();
      } else u.readyAt=time+.58;
    }
    if (!u.pounce) {
      const cadence=.71;
      const x=u.anchor.x+Math.sin(time*cadence*.6+u.seed)*.52;
      const z=clamp(u.anchor.z+Math.sin(time*cadence+u.seed)*3.0,-31,31);
      previous.copy(p);
      sample.set(x,ground,z);
      if (!terrainHit('city',blockers,sample,.62)) p.lerp(sample,1-Math.exp(-dt*3.8));
      const dx=p.x-previous.x,dz=p.z-previous.z;
      if (Math.abs(dx)+Math.abs(dz)>.004) {
        const yaw=Math.atan2(-dx,-dz);
        const turn=Math.atan2(Math.sin(yaw-cat.rotation.y),Math.cos(yaw-cat.rotation.y));
        cat.rotation.y+=turn*Math.min(1,dt*9);
        walk=1;
      }
    }
  }
  poseCat(rig,walk,crouch,jump,time,!reducedMotion.matches);
  cat.scale.setScalar(Math.min(1.22,age*1.7));
  closest.copy(p).y+=.72;
  return age>.95 && closest.distanceToSquared(player)<1.15**2;
}

export function createSidewalkCats(world,mobile) {
  const root=new THREE.Group();root.name='Sidewalk cats';
  const cats=CITY_CAT_HOMES.slice(0,mobile?3:4).map(({x,z},i)=>{
    const cat=createPatrolModel('cat');
    cat.root.scale.setScalar(.89+i*.085);
    const colors=[0xa596a0,0xcabcb0,0x9b9baf,0xd1aa94];
    cat.root.traverse(node=>{if(node.isMesh && node.material.isMeshStandardMaterial)node.material.color.setHex(colors[i]);});
    root.add(cat.root);
    return {x,z,i,cat,yaw:0};
  });
  world.add(root);
  return {
    update(time,reducedMotion) {
      for (const entry of cats) {
        const {x,z,i,cat}=entry;
        const phase=time*.65+i*1.87;
        cat.root.position.set(x+.18*Math.sin(phase*.62),ground,z+2.2*Math.sin(phase));
        const yaw=Math.atan2(-.11*Math.cos(phase*.62),-2.2*Math.cos(phase));
        const delta=Math.atan2(Math.sin(yaw-entry.yaw),Math.cos(yaw-entry.yaw));
        entry.yaw+=delta*.14;
        cat.root.rotation.y=entry.yaw;
        poseCat(cat,Math.abs(Math.cos(phase)),0,0,time+i*.53,!reducedMotion.matches);
      }
    },
    dispose() {
      world.remove(root);
      for (const {cat} of cats) cat.releaseMaterials();
    },
  };
}
