import * as THREE from "three";
import { BOMB } from "./race-rules.js";

const AMBER = new THREE.Color(0xffc66d);
const SCARLET = new THREE.Color(0xff492d);
const BURST_TIME = .92;

function countdownTextures() {
  return Array.from({length:BOMB.fuse},(_,i)=>{
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#16120f";
    ctx.strokeStyle = i === 0 ? "#ff7650" : "#ffcf7d";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(48,48,39,0,Math.PI*2);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 62px monospace";
    ctx.fillStyle = "#fff4dc";
    ctx.fillText(String(i+1),48,50);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  });
}

function warningRing(geometry, color) {
  const mesh = new THREE.Mesh(geometry,new THREE.ShaderMaterial({
    uniforms:{ ink:{value:color}, alpha:{value:.3} },
    transparent:true, depthWrite:false, side:THREE.DoubleSide, forceSinglePass:true,
    blending:THREE.AdditiveBlending,
    vertexShader:`
      varying vec2 mark;
      void main() {
        mark=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform vec3 ink;
      uniform float alpha;
      varying vec2 mark;
      void main() {
        float gap=fract(atan(mark.y,mark.x)*3.81972);
        float dash=smoothstep(.07,.2,gap)*(1.-smoothstep(.71,.88,gap));
        gl_FragColor=vec4(ink,dash*alpha);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.rotation.x = -Math.PI/2;
  return mesh;
}

function blastMesh(geometry,progress,shock) {
  const material = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    side:THREE.FrontSide,
    defines: shock ? { SHOCK:1 } : {},
    uniforms:{ progress },
    vertexShader:`
      uniform float progress;
      varying vec3 field, viewNormal, viewRay;
      void main() {
        field=position;
        viewNormal=normalize(normalMatrix*normal);
        vec3 p=position;
        #ifndef SHOCK
          float lobes=sin(6.*p.x+2.*p.y)*sin(7.*p.z-3.*p.x)+.3*sin(17.*p.y+6.*p.z);
          p*=1.+.09*lobes;
        #endif
        vec4 eye=modelViewMatrix*vec4(p,1.);
        viewRay=-eye.xyz;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      uniform float progress;
      varying vec3 field,viewNormal,viewRay;
      void main() {
        float face=abs(dot(normalize(viewNormal),normalize(viewRay)));
        #ifdef SHOCK
          float wave=pow(1.-face,3.5);
          float ripples=.66+.34*sin(field.y*21.+field.x*7.+progress*30.);
          vec3 light=mix(vec3(1.,.16,.021),vec3(.56,.86,1.),progress*.85);
          gl_FragColor=vec4(light,wave*ripples*.67*(1.-smoothstep(.25,.86,progress)));
        #else
          float clouds=.52+.22*sin(field.x*8.+sin(field.y*11.)+progress*12.)*
                                sin(field.z*12.-field.y*6.-progress*19.);
          clouds+=.14*sin(21.*field.x+17.*field.z)*sin(19.*field.y);
          float heat=clamp(.25*face+clouds-progress*.45,0.,1.);
          vec3 flame=mix(vec3(.94,.049,.006),vec3(1.62,.77,.16),smoothstep(.24,.82,heat));
          flame=mix(flame,vec3(2.,1.79,1.14),pow(face,3.)*(1.-smoothstep(.08,.46,progress)));
          float alpha=smoothstep(0.,.64,face)*(.37+.58*clouds)*(1.-smoothstep(.19,1.,progress));
          gl_FragColor=vec4(flame,alpha);
        #endif
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry,material);
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.name = shock ? "Bomb shockwave" : "Bomb fireball";
  return mesh;
}

export function createBombEffects(world, onTick, reducedMotion) {
  const digits = countdownTextures();
  const sphere = new THREE.SphereGeometry(1,32,20);
  const ring = new THREE.RingGeometry(BOMB.radius-.08,BOMB.radius+.035,64);
  const casing = new THREE.IcosahedronGeometry(.54,2);
  const bands = new THREE.TorusGeometry(.49,.054,7,24);
  const armor = new THREE.MeshStandardMaterial({ color:0x304650,roughness:.38,metalness:.54,flatShading:true });
  const brass = new THREE.MeshStandardMaterial({ color:0xd99d4f,roughness:.41,metalness:.59,emissive:0x8d4110,emissiveIntensity:.27 });
  const charges = Array.from({length:4},()=>{
    const group = new THREE.Group();
    group.name = "Armed bomb";
    const body = new THREE.Group();
    const rim = new THREE.Mesh(bands,brass);
    rim.rotation.x = Math.PI/2;
    const second = new THREE.Mesh(bands,brass);
    second.rotation.y = Math.PI/2;
    const color = AMBER.clone();
    const lamp = new THREE.Mesh(new THREE.IcosahedronGeometry(.16,1),new THREE.MeshBasicMaterial({color}));
    lamp.position.y = .55;
    body.add(new THREE.Mesh(casing,armor),rim,second,lamp);
    const number = new THREE.Sprite(new THREE.SpriteMaterial({map:digits.at(-1),depthWrite:false,toneMapped:false}));
    number.name = "Bomb countdown";
    number.position.y = 1.05;
    number.scale.setScalar(.94);
    const range = warningRing(ring,color);
    group.add(body,number,range);
    group.visible=false;
    world.add(group);
    return { group, body, number, range, color, lamp, id:null, digit:0, remaining:0 };
  });
  const blasts = Array.from({length:6},()=>{
    const progress={value:0};
    const fireball=blastMesh(sphere,progress,false), shock=blastMesh(sphere,progress,true);
    world.add(fireball,shock);
    return { fireball,shock,progress,age:BURST_TIME };
  });
  const flash = { origin:new THREE.Vector3(),color:new THREE.Color(0xffa852),strength:0 };

  return {
    warm(renderer) { for (const digit of digits) renderer.initTexture(digit); },
    charges(bombs,listener) {
      for (const slot of charges) {
        if (slot.id===null || bombs.some(bomb=>bomb.id===slot.id)) continue;
        slot.id=null;
        slot.group.visible=false;
      }
      for (const bomb of bombs) {
        const slot = charges.find(entry=>entry.id===bomb.id) ?? charges.find(entry=>entry.id===null);
        if (!slot) continue;
        const fresh = slot.id!==bomb.id;
        slot.id=bomb.id;
        slot.group.visible=true;
        slot.group.position.set(bomb.x,bomb.y,bomb.z);
        slot.remaining=bomb.remaining;
        const digit = THREE.MathUtils.clamp(Math.ceil(bomb.remaining),1,BOMB.fuse);
        if (fresh || digit!==slot.digit) {
          slot.digit=digit;
          slot.number.material.map=digits[digit-1];
          if (listener.distanceToSquared(slot.group.position)<30**2) onTick(digit,fresh);
        }
        slot.number.userData.seconds=digit;
      }
    },
    explode(bomb) {
      const charge = charges.find(entry=>entry.id===bomb.id);
      if (charge) { charge.id=null; charge.group.visible=false; }
      const slot = blasts.find(entry=>entry.age>=BURST_TIME) ??
        blasts.reduce((oldest,entry)=>oldest.age>entry.age?oldest:entry);
      slot.fireball.position.set(bomb.x,bomb.y,bomb.z);
      slot.shock.position.copy(slot.fireball.position);
      slot.age=0;
    },
    tick(dt,time) {
      for (const slot of charges) {
        if (slot.id===null) continue;
        const urgency=1-slot.remaining/BOMB.fuse;
        const pulse = reducedMotion ? 0 : .5+.5*Math.sin(time*(slot.digit===1?23:9));
        slot.color.copy(AMBER).lerp(SCARLET,urgency);
        slot.lamp.material.color.copy(slot.color).multiplyScalar(.8+pulse);
        slot.range.material.uniforms.alpha.value=.27+urgency*.21+pulse*.11;
        slot.body.rotation.y=reducedMotion?0:time*1.1;
      }
      let active=false;
      flash.strength=0;
      for (const slot of blasts) {
        if (slot.age>=BURST_TIME && !slot.fireball.visible) continue;
        active=true;
        slot.age+=dt;
        const p=Math.min(1,slot.age/BURST_TIME);
        slot.progress.value=p;
        slot.fireball.visible=slot.shock.visible=p<1;
        slot.fireball.scale.setScalar(.58+3.1*(1-Math.exp(-p*5.)));
        slot.shock.scale.setScalar(BOMB.radius*Math.min(1,.18+p*2.25));
        const glow=Math.max(0,1-slot.age/.34)**2*(reducedMotion ? .48 : 1);
        if (glow>flash.strength) {
          flash.strength=glow;
          flash.origin.copy(slot.fireball.position);
        }
      }
      return active;
    },
    flash,
    clear() {
      for (const slot of charges) { slot.id=null; slot.group.visible=false; }
      for (const slot of blasts) { slot.age=BURST_TIME; slot.fireball.visible=slot.shock.visible=false; }
      flash.strength=0;
    },
  };
}
