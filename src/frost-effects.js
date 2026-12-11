import * as THREE from 'three';
import { FROST_BALL_RADIUS, FROST_FORTS, FROST_VOLLEY, frostVolleyAt } from './frost-arena.js';
import { softSprite } from './particles.js';

export function createFrostEffects(texture,mobile,reducedMotion) {
  const root=new THREE.Group();
  root.name='Fort snowball effects';
  const dummy=new THREE.Object3D();
  const ball=new THREE.Mesh(new THREE.SphereGeometry(FROST_BALL_RADIUS,mobile?12:18,12),
    new THREE.MeshStandardMaterial({map:texture,color:0xf2faff,roughness:.89,emissive:0x5a8fa7,emissiveIntensity:.25}));
  ball.name='Packed snowball';
  const warning=new THREE.InstancedMesh(new THREE.OctahedronGeometry(.30),
    new THREE.MeshBasicMaterial({transparent:true,opacity:.70,depthWrite:false}),12);
  warning.name='Snowball flight warning';
  const trail=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.52,0),
    new THREE.MeshBasicMaterial({color:0xe2f8ff,transparent:true,opacity:.37,depthWrite:false}),mobile?4:7);
  trail.frustumCulled=false;
  const count=mobile?20:36;
  const powderPositions=new Float32Array(count*3);
  const powderGeometry=new THREE.BufferGeometry();
  powderGeometry.setAttribute('position',new THREE.BufferAttribute(powderPositions,3).setUsage(THREE.DynamicDrawUsage));
  const powder=new THREE.Points(powderGeometry,new THREE.PointsMaterial({
    color:0xe1f6ff, map:softSprite,size:.55,opacity:.9,transparent:true,depthWrite:false,
  }));
  powder.name='Snowball powder';
  powder.frustumCulled=false;
  root.add(ball,warning,trail,powder);
  let warned=-1, path=-1, age=1;
  const sample={}, trace={};
  const origin=new THREE.Vector3();
  const sprays=Array.from({length:count},(_,i)=>{
    const angle=i*2.399963;
    const strength=1.8+3.8*Math.sin(i*19.78)**2;
    return [Math.cos(angle)*strength,2.3+3.9*Math.cos(i*7.9)**2,Math.sin(angle)*strength];
  });

  function clear() {
    ball.visible=warning.visible=trail.visible=powder.visible=false;
    path=warned=-1;
    age=1;
  }
  clear();
  return {
    root,
    clear,
    burst(position) {
      origin.set(position.x,position.y,position.z);
      age=0;
    },
    update(time,spent,dt) {
      const active=frostVolleyAt(time,sample);
      const loaded=active && sample.id!==spent && sample.progress<1;
      ball.visible=Boolean(loaded);
      warning.visible=Boolean(loaded && sample.warning);
      trail.visible=Boolean(loaded && !sample.warning && !reducedMotion.matches);
      if (loaded) {
        ball.position.set(sample.x,sample.y,sample.z);
        ball.rotation.set(time*1.9,0,time*1.7);
        ball.scale.setScalar(sample.warning ? .47 : 1);
        const launch=FROST_VOLLEY.first+sample.id*FROST_VOLLEY.interval+FROST_VOLLEY.warning;
        if (warning.visible && path!==sample.id) {
          path=sample.id;
          warning.material.color.set(FROST_FORTS[sample.fort].flag).lerp(new THREE.Color(0xffffff),.39);
          for (let i=0;i<warning.count;i++) {
            frostVolleyAt(launch+FROST_VOLLEY.flight*(i+.65)/(warning.count+1),trace);
            dummy.position.set(trace.x,trace.y,trace.z);
            dummy.scale.setScalar(1-i*.018);
            dummy.updateMatrix();
            warning.setMatrixAt(i,dummy.matrix);
          }
          warning.computeBoundingSphere();
          warning.instanceMatrix.needsUpdate=true;
        }
        warning.material.opacity=reducedMotion.matches ? .76 : .68+.19*Math.sin(time*12);
        if (trail.visible) {
          for (let i=0;i<trail.count;i++) {
            frostVolleyAt(Math.max(launch,time-(i+1)*.069),trace);
            dummy.position.set(trace.x,trace.y,trace.z);
            dummy.scale.setScalar(.84-i*.09);
            dummy.updateMatrix();
            trail.setMatrixAt(i,dummy.matrix);
          }
          trail.instanceMatrix.needsUpdate=true;
        }
      }
      age+=dt;
      const duration=reducedMotion.matches ? .25 : .63;
      powder.visible=age<duration;
      if (powder.visible) {
        const spread=1-Math.exp(-age*4);
        for (const [i,[x,y,z]] of sprays.entries()) {
          powderPositions[i*3]=origin.x+spread*x;
          powderPositions[i*3+1]=origin.y+age*(y-6*age);
          powderPositions[i*3+2]=origin.z+spread*z;
        }
        powderGeometry.attributes.position.needsUpdate=true;
        powder.material.opacity=(1-age/duration)**.66;
      }
      if (!warning.visible || warned===sample.id) return false;
      warned=sample.id;
      return true;
    },
  };
}
