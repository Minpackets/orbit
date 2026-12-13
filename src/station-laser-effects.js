import * as THREE from 'three';
import { segmentsTouch } from './snake-contact.js';
import { LASER_RADIUS } from './station-lasers.js';

export function createStationLaserEffects(schedule,reducedMotion) {
  const root=new THREE.Group();
  root.name='Kepler security lasers';
  const geometry=new THREE.CylinderGeometry(1,1,1,12);
  const material=new THREE.ShaderMaterial({
    uniforms:{phase:{value:0},progress:{value:0},clock:{value:0},halo:{value:0}},
    vertexShader:/* glsl */`
      varying vec2 vUv;
      varying float face;
      void main() {
        vec4 eye=modelViewMatrix*vec4(position,1.0);
        vUv=uv;
        face=abs(dot(normalize(normalMatrix*normal),normalize(-eye.xyz)));
        gl_Position=projectionMatrix*eye;
      }
    `,
    fragmentShader:/* glsl */`
      uniform float phase, progress, clock, halo;
      varying vec2 vUv;
      varying float face;
      void main() {
        float edge=smoothstep(0.0,.05,vUv.y)*(1.0-smoothstep(.95,1.0,vUv.y));
        float warning=step(phase,.5);
        float fade=phase>1.5 ? (1.0-progress)*.48 : 1.0;
        float dash=smoothstep(-.2,.35,sin(vUv.y*102.0-clock*5.7));
        float alpha=mix(.92,.21+progress*.22,warning)*edge*fade;
        vec3 color=mix(vec3(1.0,.047,.03),vec3(1.0,.7,.46),smoothstep(.03,.64,face)*(1.0-warning)*(1.0-halo));
        if (halo>.5) {
          alpha*=face*face*(.29+.13*sin(clock*21.0+vUv.y*47.0));
        } else {
          alpha*=mix(.59+.41*face,.38+.62*dash,warning);
        }
        gl_FragColor=vec4(color,alpha);
        #include <colorspace_fragment>
      }
    `,
    transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false,
  });
  const direction=new THREE.Vector3(), axis=new THREE.Vector3(0,1,0);
  const slots=schedule.sample(0).map(()=>{
    const core=new THREE.Mesh(geometry,material.clone());
    const glow=new THREE.Mesh(geometry,material.clone());
    glow.material.uniforms.halo.value=1;
    const group=new THREE.Group();
    group.add(glow,core);
    root.add(group);
    group.visible=false;
    return {core,glow,group,cycle:-1,phase:'idle'};
  });
  material.dispose();

  function update(time,listener) {
    let nearbyZap=false;
    for (const [i,beam] of schedule.sample(time).entries()) {
      const slot=slots[i];
      const {core,glow,group}=slot;
      const newCycle=slot.cycle!==beam.cycle;
      group.visible=beam.phase!=='idle';
      if (group.visible) {
        if (newCycle) {
          slot.cycle=beam.cycle;
          group.position.copy(beam.from).lerp(beam.to,.5);
          direction.subVectors(beam.to,beam.from);
          group.scale.y=direction.length();
          group.quaternion.setFromUnitVectors(axis,direction.normalize());
        }
        const warning=beam.phase==='warning';
        const radius=warning ? .14+beam.progress*.11 : LASER_RADIUS;
        core.scale.set(radius,1,radius);
        glow.scale.set(radius*2.5,1,radius*2.5);
        for (const mesh of [core,glow]) {
          const {phase,progress,clock}=mesh.material.uniforms;
          phase.value=warning ? 0 : beam.phase==='zap' ? 1 : 2;
          progress.value=beam.progress;
          clock.value=reducedMotion.matches ? 0 : time;
        }
        if (listener && beam.phase==='zap' && (newCycle || slot.phase!=='zap')
          && segmentsTouch(listener,listener,beam.from,beam.to,0,1,19)) nearbyZap=true;
      }
      slot.phase=beam.phase;
    }
    return nearbyZap;
  }
  return {root,update};
}
