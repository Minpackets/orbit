import * as THREE from 'three';
import { CITY_BOUNDS } from './city-rules.js';

const {halfX,halfZ,floor,roof}=CITY_BOUNDS;
export const CITY_BOUNDARY_FADE_DISTANCE = 9;

export function cityBoundaryStrength(distance) {
  const amount=Math.max(0,Math.min(1,(CITY_BOUNDARY_FADE_DISTANCE-distance)/(CITY_BOUNDARY_FADE_DISTANCE-1.2)));
  return amount*amount*(3-2*amount);
}

const faces=[
  {name:'East',axis:'x',edge:halfX,sign:1,width:2*halfZ,height:roof-floor,rotation:[0,-Math.PI/2,0]},
  {name:'West',axis:'x',edge:halfX,sign:-1,width:2*halfZ,height:roof-floor,rotation:[0,Math.PI/2,0]},
  {name:'South',axis:'z',edge:halfZ,sign:1,width:2*halfX,height:roof-floor,rotation:[0,Math.PI,0]},
  {name:'North',axis:'z',edge:halfZ,sign:-1,width:2*halfX,height:roof-floor,rotation:[0,0,0]},
  {name:'Sky',axis:'y',edge:roof,sign:1,width:2*halfX,height:2*halfZ,rotation:[Math.PI/2,0,0]},
];

export function createCityBoundary(reducedMotion) {
  const root=new THREE.Group();
  root.name='City boundary field';
  const viewer={value:new THREE.Vector3()};
  const clock={value:0};
  const fields=faces.map(face=>{
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(face.width,face.height),new THREE.ShaderMaterial({
      uniforms:{
        viewer,clock,strength:{value:0},perpendicular:{value:0},
        span:{value:new THREE.Vector2(face.width,face.height)},
      },
      vertexShader:/* glsl */`
        varying vec2 vUv;
        varying vec3 worldPoint;
        void main() {
          vUv=uv;
          worldPoint=(modelMatrix*vec4(position,1.0)).xyz;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
        }
      `,
      fragmentShader:/* glsl */`
        uniform vec3 viewer;
        uniform vec2 span;
        uniform float clock, strength, perpendicular;
        varying vec2 vUv;
        varying vec3 worldPoint;
        void main() {
          vec2 p=vUv*span/2.35;
          vec2 period=vec2(1.0,1.73205);
          vec2 a=mod(p+.5*period,period)-.5*period;
          vec2 b=mod(p,period)-.5*period;
          vec2 cell=abs(dot(a,a)<dot(b,b) ? a : b);
          float edge=max(cell.x,dot(cell,vec2(.5,.866025)));
          float aa=max(fwidth(edge),.008);
          float wire=smoothstep(.458-aa,.49,edge);
          vec3 delta=worldPoint-viewer;
          float lateral=sqrt(max(0.0,dot(delta,delta)-perpendicular*perpendicular));
          float nearby=1.0-smoothstep(8.0,25.0,lateral);
          float scan=pow(.5+.5*cos(p.y*1.4-clock*2.8),9.0);
          float alpha=nearby*strength*(.11+wire*.33+scan*.055);
          vec3 tint=mix(vec3(.035,.43,.66),vec3(.39,.93,1.0),wire*.71+scan*.18);
          gl_FragColor=vec4(tint,alpha);
          #include <colorspace_fragment>
        }
      `,
      side:THREE.DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false,toneMapped:false,
    }));
    mesh.name=face.name+' boundary';
    mesh.rotation.set(...face.rotation);
    mesh.position.y=(roof+floor)/2;
    mesh.position[face.axis]=face.sign*face.edge;
    mesh.renderOrder=1;
    mesh.visible=false;
    root.add(mesh);
    return {face,mesh};
  });

  function update(head,time) {
    viewer.value.copy(head);
    clock.value=reducedMotion.matches ? 0 : time;
    for (const {face,mesh} of fields) {
      const distance=face.edge-face.sign*head[face.axis];
      const strength=cityBoundaryStrength(distance);
      mesh.visible=strength>0;
      mesh.material.uniforms.strength.value=strength;
      mesh.material.uniforms.perpendicular.value=distance;
    }
  }
  return {root,update};
}
