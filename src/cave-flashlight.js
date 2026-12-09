import * as THREE from 'three';

const angle = .59;
const range = 28;
const penumbra = .44;
const outer = Math.cos(angle);
const inner = Math.cos(angle * (1 - penumbra));
const glowRange = 5.8;

const rivalRange = 19;
export const caveLightShape = { outer, inner, glowRange, rivalRange };

function aimLamp(light,position,direction) {
  light.position.copy(position).addScaledVector(direction,.86);
  light.position.y += .42;
  light.target.position.copy(light.position).addScaledVector(direction,light.distance);
}

// The same soft, depth-tested shaft follows the local and rival lamps.
const forward = new THREE.Vector3(0,0,-1);
const beamLength = 13;
const beamGeometry = new THREE.ConeGeometry(beamLength*Math.tan(angle)*.79,beamLength,32,1,true)
  .rotateX(Math.PI/2).translate(0,0,-beamLength/2);

function visibleBeam(scene,color) {
  const beam=new THREE.Mesh(beamGeometry,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.BackSide,blending:THREE.AdditiveBlending,
    uniforms:{ beamColor:{value:new THREE.Color(color)} },
    vertexShader:`
      varying vec3 surfaceNormal, viewRay;
      varying float along;
      void main() {
        vec4 view=modelViewMatrix*vec4(position,1.);
        viewRay=normalize(-view.xyz);
        surfaceNormal=normalize(normalMatrix*normal);
        along=-position.z/${beamLength.toFixed(1)};
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`
      uniform vec3 beamColor;
      varying vec3 surfaceNormal, viewRay;
      varying float along;
      void main() {
        float chord=abs(dot(normalize(surfaceNormal),normalize(viewRay)));
        float ends=smoothstep(0.,.14,along)*(1.-smoothstep(.32,1.,along));
        gl_FragColor=vec4(beamColor,.090*pow(chord,1.4)*ends);
        #include <colorspace_fragment>
      }`,
  }));
  beam.name='Flashlight beam';
  beam.visible=false;
  scene.add(beam);
  return beam;
}

// A grayscale projector mask shapes the hotspot and the spill around it.
function lensTexture() {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const { smoothstep } = THREE.MathUtils;
  for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
    const u = (x+.5)/size*2-1, v = (y+.5)/size*2-1;
    const radius = Math.hypot(u,v);
    const spill = .56 + .44 * (1 - smoothstep(radius,.13,.63));
    const value = Math.round(255 * spill * (1 - smoothstep(radius,.77,1)));
    const i = (y*size+x)*4;
    data[i] = data[i+1] = data[i+2] = value;
    data[i+3] = 255;
  }
  const map = new THREE.DataTexture(data,size,size);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function createCaveFlashlight(scene, renderer, mobile) {
  const light = new THREE.SpotLight(0xffead1, 1450, range, angle, penumbra, 2);
  light.name = 'Cave flashlight';
  light.map = lensTexture();
  light.castShadow = true;
  light.shadow.mapSize.setScalar(mobile ? 384 : 768);
  light.shadow.camera.near = .16;
  light.shadow.normalBias = .047;
  light.shadow.bias = -.00013;
  light.shadow.autoUpdate = false;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // A short-radius fill lights the snake and nearby rock as the player turns.
  const glow = new THREE.PointLight(0xb8dcff, 13, glowRange, 2);
  glow.name = 'Cave snake glow';
  scene.add(light,light.target,glow);

  const beam=visibleBeam(scene,light.color);
  const heading = new THREE.Vector3(0,0,-1);
  const delta = new THREE.Vector3();
  return {
    origin: light.position,
    glowOrigin: glow.position,
    setActive(active) {
      light.visible = glow.visible = beam.visible = active;
      renderer.shadowMap.enabled = active;
      light.shadow.needsUpdate = active;
    },
    aim(position,direction) {
      heading.copy(direction);
      glow.position.copy(position).addScaledVector(heading,-.92);
      glow.position.y += .85;
      aimLamp(light,position,heading);
      beam.position.copy(light.position);
      beam.quaternion.setFromUnitVectors(forward,heading);
      light.shadow.needsUpdate = light.visible;
    },
    strength(point) {
      delta.subVectors(point,light.position);
      const distance = delta.length();
      if (!light.visible || distance > range || distance < .001) return 0;
      const { smoothstep } = THREE.MathUtils;
      return smoothstep(delta.dot(heading)/distance,outer,inner)
        * (1 - smoothstep(distance,range*.6,range));
    },
  };
}

const lensGeometry = new THREE.SphereGeometry(.112,10,6);
export function createRivalCaveLamp(scene, head, tint) {
  const color = new THREE.Color(tint).lerp(new THREE.Color(0xffead1),.52);
  const light = new THREE.SpotLight(color,580,rivalRange,angle,.56,2);
  light.name = 'Rival flashlight';
  light.visible = false;
  const lens = new THREE.Mesh(lensGeometry,new THREE.MeshBasicMaterial({color}));
  lens.position.set(0,.42,-.86);
  lens.visible = false;
  head.add(lens);
  scene.add(light,light.target);
  const beam=visibleBeam(scene,color);

  const direction = new THREE.Vector3(0,0,-1);
  return {
    origin: light.position,
    direction,
    aim(position,heading) {
      direction.copy(heading);
      aimLamp(light,position,heading);
      beam.position.copy(light.position);
      beam.quaternion.setFromUnitVectors(forward,heading);
      light.visible = lens.visible = beam.visible = true;
    },
    dispose() {
      scene.remove(light,light.target,beam);
      beam.material.dispose();
      lens.removeFromParent();
      lens.material.dispose();
    },
  };
}
