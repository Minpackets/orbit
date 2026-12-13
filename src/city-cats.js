import * as THREE from 'three';
import { CITY_BOUNDS, CITY_CAT_HOMES, CITY_ROAD } from './city-rules.js';
import { terrainHit } from './arena-layout.js';
import { createPatrolModel } from './patrol-models.js';

const ground=CITY_BOUNDS.floor+.11;
const closest=new THREE.Vector3(), previous=new THREE.Vector3(), sample=new THREE.Vector3();
const {clamp}=THREE.MathUtils;

function poseCat(rig,walk,crouch,jump,time,motion) {
  const pace=time*10.5;
  for (const {side,front,limb} of rig.legs) {
    const phase=pace+(side===1 ? 0 : Math.PI)+(front ? 0 : Math.PI*.83);
    const stride=motion ? Math.sin(phase)*walk : 0;
    limb.position.y=.418+(motion ? Math.max(0,Math.cos(phase))*.084*walk : 0);
    limb.rotation.x=stride*(front ? .58 : .51)+crouch*(front ? -.61 : .69)+jump*(front ? -.82 : .70);
  }
  const swish=motion ? Math.sin(time*4.2) : 0;
  rig.tail.rotation.y=swish*(.25+.35*crouch);
  rig.tail.rotation.x=-.13-crouch*.28+jump*.32;
  const flick=motion ? Math.sin(time*4.2-.73)*(.58+.39*crouch) : 0;
  rig.tailCurve.morphTargetInfluences[0]=Math.max(0,-flick);
  rig.tailCurve.morphTargetInfluences[1]=Math.max(0,flick);
  rig.head.position.y=.725-.055*crouch+.027*jump;
  rig.head.rotation.x=.14*crouch-jump*.23;
  rig.head.rotation.z=swish*.042*walk;
  rig.body.scale.y=1-.088*crouch+.055*jump+(motion ? Math.cos(pace*2)*.022*walk : 0);
  rig.jawBottom.rotation.x=-.17*crouch-.29*jump;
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

export function createSidewalkCats(world,mobile,maxPatrols) {
  const root=new THREE.Group();root.name='Sidewalk cats';
  const cats=CITY_CAT_HOMES.slice(0,mobile?3:4).map(({x,z},i)=>{
    const cat=createPatrolModel('cat',i);
    cat.root.scale.setScalar(.89+i*.085);
    root.add(cat.root);
    return {x,z,i,cat,yaw:0};
  });
  const pawShadows=new THREE.InstancedMesh(new THREE.PlaneGeometry(2,2).rotateX(-Math.PI/2),new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`varying vec2 vFootprint;
      varying float vOpacity;
      void main(){
        vFootprint=uv*2.-1.;
        vOpacity=instanceColor.r;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec2 vFootprint;
      varying float vOpacity;
      void main(){
        float a=1.-smoothstep(.10,1.,length(vFootprint));
        gl_FragColor=vec4(.065,.048,.073,a*vOpacity);
      }`,
  }),cats.length+maxPatrols);
  const stamp=new THREE.Object3D(), opacity=new THREE.Color();
  pawShadows.name='Cat contact shadows';
  pawShadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  pawShadows.frustumCulled=false;
  pawShadows.renderOrder=-1;
  root.add(pawShadows);
  function groundShadow(index,cat) {
    const {x,y,z}=cat.position;
    const aloft=Math.max(0,y-ground);
    const size=cat.scale.x*(1+aloft*.12);
    stamp.position.set(x,CITY_BOUNDS.floor+(Math.abs(x)>CITY_ROAD.halfWidth+.2 ? .149 : .042),z);
    stamp.rotation.y=cat.rotation.y;
    stamp.scale.set(.65*size,1,.99*size);
    stamp.updateMatrix();
    pawShadows.setMatrixAt(index,stamp.matrix);
    pawShadows.setColorAt(index,opacity.setRGB(.43*Math.exp(-aloft*.85)*Math.min(cat.scale.x,1),0,0));
  }
  world.add(root);
  return {
    update(time,reducedMotion,patrols=[]) {
      for (const entry of cats) {
        const {x,z,i,cat}=entry;
        const phase=time*.65+i*1.87;
        cat.root.position.set(x+.18*Math.sin(phase*.62),ground,z+2.2*Math.sin(phase));
        const yaw=Math.atan2(-.11*Math.cos(phase*.62),-2.2*Math.cos(phase));
        const delta=Math.atan2(Math.sin(yaw-entry.yaw),Math.cos(yaw-entry.yaw));
        entry.yaw+=delta*.14;
        cat.root.rotation.y=entry.yaw;
        poseCat(cat,Math.abs(Math.cos(phase)),0,0,time+i*.53,!reducedMotion.matches);
        groundShadow(i,cat.root);
      }
      pawShadows.count=cats.length+patrols.length;
      patrols.forEach((cat,i)=>groundShadow(cats.length+i,cat));
      pawShadows.instanceMatrix.needsUpdate=true;
      pawShadows.instanceColor.needsUpdate=true;
    },
    dispose(retiredMaterials) {
      world.remove(root);
      pawShadows.geometry.dispose();
      if (retiredMaterials) retiredMaterials.add(pawShadows.material);
      else pawShadows.material.dispose();
      pawShadows.dispose();
      for (const {cat} of cats) cat.releaseMaterials(retiredMaterials);
    },
  };
}
