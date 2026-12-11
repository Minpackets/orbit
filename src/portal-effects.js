import * as THREE from 'three';
import { PORTAL, portalBasis } from './portal-rules.js';

const teal=new THREE.Color(0x36e3ba), pink=new THREE.Color(0xf568c8);
const vertexShader=`
  varying vec2 q;
  void main() {
    q=uv*2.-1.;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;

function gateMaterial() {
  return new THREE.ShaderMaterial({
    transparent:true,side:THREE.DoubleSide,depthWrite:false,forceSinglePass:true,
    uniforms:{tint:{value:new THREE.Color()},clock:{value:0},charge:{value:0},linked:{value:0},opacity:{value:1}},
    vertexShader,
    fragmentShader:`
      uniform vec3 tint;
      uniform float clock,charge,linked,opacity;
      varying vec2 q;
      void main() {
        float r=length(q)*1.30;
        float a=atan(q.y,q.x);
        float ripple=.017*sin(a*5.+clock*2.)+.012*sin(a*13.-clock*4.);
        float edge=abs(r-1.+ripple);
        float rim=exp(-edge*edge*3100.);
        float haze=exp(-edge*edge*62.);
        float threads=.5+.5*sin(a*17.+r*22.-clock*6.);
        float shards=pow(.5+.5*sin(a*8.-clock*1.2),15.);
        float inside=1.-smoothstep(.935,1.,r);
        float spiral=pow(.5+.5*sin(r*31.-clock*4.+sin(a*3.+r*4.)),6.);
        float stars=pow(.5+.5*sin(a*29.+clock*.7),29.)*pow(.5+.5*sin(r*87.+a*17.),18.);
        float face=gl_FrontFacing ? 1. : .48;
        vec3 ink=tint*(.085+linked*.19+spiral*.12+stars*.88);
        vec3 edgeLight=tint*(.34*haze+.55*haze*threads+rim*(1.15+charge))
          +vec3(.70,.86,.91)*(rim*.76+shards*haze*.45);
        vec3 rgb=mix(edgeLight+ink*inside,edgeLight,1.-face);
        float alpha=clamp(haze*.43+rim*.92+inside*(.39+linked*.36)*face,0.,1.);
        gl_FragColor=vec4(rgb,alpha*opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function createPortalEffects(world,reducedMotion) {
  const group=new THREE.Group();
  group.name='Linked portals';
  world.add(group);
  const disk=new THREE.PlaneGeometry(PORTAL.radius*2.6,PORTAL.radius*2.6);
  const slots=Array.from({length:16},()=>{
    const mesh=new THREE.Mesh(disk,gateMaterial());
    mesh.visible=false;
    mesh.frustumCulled=false;
    mesh.renderOrder=3;
    group.add(mesh);
    return {mesh,gate:null,flashAt:-Infinity};
  });
  const right=new THREE.Vector3(), up=new THREE.Vector3(), normal=new THREE.Vector3(), matrix=new THREE.Matrix4();
  let active=[];
  const flares=[];
  function pulse(gate,time) {
    flares.push({gate,time});
    if (flares.length>16) flares.shift();
  }
  function sync(pairs,time) {
    active=pairs;
    while (flares.length && time-flares[0].time>.62) flares.shift();
  }
  function draw(time,seams) {
    const surfaces=new Map();
    for (const {owner,gates} of active) for (const gate of gates) {
      if (!gate) continue;
      surfaces.set(gateKey(gate,owner),{gate,linked:!!(gates[0]&&gates[1]),opacity:1});
    }
    for (const gate of seams) {
      if (!gate) continue;
      const key=gateKey(gate);
      if (!surfaces.has(key)) surfaces.set(key,{gate,linked:true,opacity:.42});
    }
    let index=0;
    for (const [key,{gate,linked,opacity}] of surfaces) {
      if (index>=slots.length) break;
      const slot=slots[index++], mesh=slot.mesh;
      if (slot.gate!==key) {slot.gate=key;slot.flashAt=time;}
      const {right:x,up:y,normal:z}=portalBasis(gate.normal);
      mesh.quaternion.setFromRotationMatrix(matrix.makeBasis(right.copy(x),up.copy(y),normal.copy(z)));
      mesh.position.copy(gate);
      mesh.visible=true;
      const light=mesh.material.uniforms;
      light.tint.value.copy(gate.side===0 ? teal : pink);
      light.clock.value=reducedMotion.matches ? 0 : time;
      const burst=flares.findLast(effect=>gateKey(effect.gate)===key);
      const age=time-Math.max(slot.flashAt,burst?.time ?? -Infinity);
      light.charge.value=reducedMotion.matches ? 0 : .83*Math.max(0,1-age/.62)**2;
      light.linked.value=linked ? 1 : 0;
      light.opacity.value=opacity;
    }
    for (;index<slots.length;index++) {slots[index].mesh.visible=false;slots[index].gate=null;}
  }
  function gateKey(gate,owner=gate.owner ?? 0) {
    return owner+':'+gate.id+':'+gate.x+':'+gate.y+':'+gate.z;
  }
  return {
    sync,draw,pulse,
    clear(){active=[];flares.length=0;draw(0,[]);},
    warm(renderer,camera) {
      const mesh=slots[0].mesh;
      const scene=new THREE.Scene(), clone=mesh.clone();
      clone.visible=true;
      scene.add(clone);
      renderer.compile(scene,camera);
    },
  };
}
