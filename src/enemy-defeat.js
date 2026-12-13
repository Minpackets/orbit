import * as THREE from "three";

const COLORS = { fish:0xffb25e, bat:0xc58dff, bird:0xffd47d, hawk:0x81dfff, cat:0xffa978, scarab:0xffd174, drone:0x8af6ff };
const DURATION = .69;

function dissolvingSkin(tint, progress) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexColors: true,
    uniforms: { tint, progress },
    vertexShader: `
      #include <morphtarget_pars_vertex>
      varying vec3 site, pigment, facing;
      void main() {
        #include <beginnormal_vertex>
        #include <morphnormal_vertex>
        #include <begin_vertex>
        #include <morphtarget_vertex>
        site = transformed;
        pigment = color;
        facing = normalize(normalMatrix*objectNormal);
        gl_Position = projectionMatrix*modelViewMatrix*vec4(transformed,1.);
      }`,
    fragmentShader: `
      uniform float progress;
      uniform vec3 tint;
      varying vec3 site,pigment,facing;
      void main() {
        vec3 cell=floor(site*17.);
        float fleck=fract(sin(dot(cell,vec3(12.9898,37.719,78.233)))*43758.5453);
        float pattern=clamp(.50*fleck+.24*site.y+.13*sin(site.z*8.+site.x*5.)+.26,0.,1.);
        float dissolve=smoothstep(.12,.94,progress);
        if(pattern<dissolve) discard;
        float edge=1.-smoothstep(.01,.21,pattern-dissolve);
        float flare=.62*exp(-progress*17.);
        float shade=.48+.45*max(0.,dot(normalize(facing),vec3(.23,.67,.70)));
        vec3 ash=pigment*shade*(1.-.74*progress);
        vec3 glow=mix(tint,vec3(1.,.94,.82),edge*.64);
        gl_FragColor=vec4(ash+glow*(flare+edge*smoothstep(.04,.19,progress)),1.);
        #include <colorspace_fragment>
      }`,
  });
}

function shockwave(geometry, tint, progress) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { tint, progress },
    vertexShader: `
      uniform float progress;
      varying vec2 wave;
      void main() {
        wave=position.xy;
        vec4 eye=modelViewMatrix*vec4(0.,0.,0.,1.);
        eye.xy+=wave*(.6+3.7*sqrt(progress));
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      uniform vec3 tint;
      uniform float progress;
      varying vec2 wave;
      void main() {
        float r=length(wave);
        float jitter=.024*sin(atan(wave.y,wave.x)*7.+progress*11.);
        float rim=1.-smoothstep(.025,.21,abs(r-.74+jitter));
        float hot=exp(-9.*r*r);
        float pulse=1.-smoothstep(.14,.64,progress);
        float flash=hot*(1.-smoothstep(0.,.32,progress));
        gl_FragColor=vec4(mix(tint,vec3(1.,.96,.87),.49),.75*flash+.38*rim*pulse);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry,material);
  mesh.name="Enemy defeat flash";
  mesh.frustumCulled=false;
  mesh.visible=false;
  return mesh;
}

export function createEnemyDefeats(world) {
  const waveGeometry=new THREE.PlaneGeometry(2,2);
  // A slot owns its materials and transform state. Patrol meshes keep using
  // the template's shared geometry, so retiring one cannot affect the next.
  const slots=Array.from({length:4},()=>{
    const tint={value:new THREE.Color()}, progress={value:0};
    const flash=shockwave(waveGeometry,tint,progress);
    world.add(flash);
    return {
      tint,progress,flash,skin:dissolvingSkin(tint,progress),model:null,age:0,
      origin:new THREE.Vector3(),rotation:new THREE.Euler(),push:new THREE.Vector3(),scale:1,
    };
  });
  // The material joins the Beam warmup before the first patrol is defeated.
  const sample = new THREE.Mesh(waveGeometry,slots[0].skin);
  sample.visible = false;
  world.add(sample);
  function retire(slot) {
    slot.model?.removeFromParent();
    slot.model=null;
    slot.flash.visible=false;
  }
  return {
    play(model, direction, reducedMotion) {
      const slot=slots.find(entry=>!entry.model) ??
        slots.reduce((oldest,entry)=>oldest.age>entry.age?oldest:entry);
      retire(slot);
      slot.model=model;
      slot.age=slot.progress.value=0;
      slot.quiet=reducedMotion;
      slot.tint.value.setHex(COLORS[model.userData.model]);
      slot.origin.copy(model.position);
      slot.rotation.copy(model.rotation);
      slot.scale=model.scale.x;
      slot.push.copy(direction);
      model.traverse(part=>{
        if(part.isMesh) {
          if(part.name==="Patrol warning") part.visible=false;
          part.material=slot.skin;
        }
      });
      model.name="Defeated patrol";
      slot.flash.position.copy(slot.origin);
      slot.flash.visible=true;
    },
    update(dt) {
      let active=false;
      for(const slot of slots) {
        const model=slot.model;
        if(!model) continue;
        slot.age+=dt;
        if(slot.age>=DURATION) { retire(slot); continue; }
        active=true;
        const progress=slot.age/DURATION;
        slot.progress.value=progress;
        const {rig}=model.userData;
        const recoil=1-Math.exp(-progress*8);
        const tumble=slot.quiet ? .2 : 1;
        model.position.copy(slot.origin).addScaledVector(slot.push,recoil*.76*tumble);
        model.position.y+=tumble*(.42*recoil-1.9*progress**2);
        model.rotation.set(
          slot.rotation.x+tumble*(.7*recoil+.8*progress),
          slot.rotation.y+.5*tumble*progress,
          slot.rotation.z+tumble*(.28*recoil+2.3*progress**2),
        );
        model.scale.setScalar(slot.scale*(1+.15*Math.sin(recoil*Math.PI)-.28*progress));
        for(const {wing,tip,side} of rig.wings) {
          wing.rotation.z += (side*.96-wing.rotation.z)*Math.min(1,dt*10);
          tip.rotation.z += (-side*.64-tip.rotation.z)*Math.min(1,dt*13);
        }
        if(rig.tail) rig.tail.rotation.y=1.05*Math.sin(progress*Math.PI);
        rig.jawBottom.rotation.x=-.34-.39*recoil;
      }
      return active;
    },
    clear() { slots.forEach(retire); },
  };
}
