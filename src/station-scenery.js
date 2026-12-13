import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createStationLasers } from './station-lasers.js';
import { createStationLaserEffects } from './station-laser-effects.js';
import {
  STATION_BOUNDS, SLIPSTREAM, SLIPSTREAM_LANES, CARGO, CARGO_RAILS, stationPoint, stationCargoPose,
} from './station-rules.js';

const {inner,outer,floor,roof} = STATION_BOUNDS;
const turn = Math.PI*2;
const bays = 18;

function sweep(segments,point) {
  const positions=[], uv=[], indices=[];
  for (let i=0;i<=segments;i++) {
    const t=i/segments;
    for (const v of [0,1]) {
      const {x,y,z}=point(t,v);
      positions.push(x,y,z);
      uv.push(t,v);
    }
    if (i<segments) {
      const a=i*2;
      indices.push(a,a+1,a+2,a+1,a+3,a+2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

let panelFinish;
function metalFinish() {
  if (panelFinish) return panelFinish;
  const canvas=document.createElement('canvas');
  canvas.width=256;
  canvas.height=128;
  const ctx=canvas.getContext('2d');
  const pixels=ctx.createImageData(canvas.width,canvas.height);
  let seed=48125;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for (let y=0;y<canvas.height;y++) {
    const brushing=random()*13-7;
    for (let x=0;x<canvas.width;x++) {
      const edge=Math.min(x,y,canvas.width-1-x,canvas.height-1-y);
      const grey=232+brushing+(random()-.5)*24+(edge===2?15:edge<2?-62:0);
      const i=(y*canvas.width+x)*4;
      pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=grey;
      pixels.data[i+3]=255;
    }
  }
  ctx.putImageData(pixels,0,0);
  ctx.fillStyle='#a3b0b5';
  for (const x of [9,247]) for (const y of [9,119]) {
    ctx.beginPath();ctx.arc(x,y,2.1,0,Math.PI*2);ctx.fill();
  }
  panelFinish=new THREE.CanvasTexture(canvas);
  panelFinish.colorSpace=THREE.SRGBColorSpace;
  panelFinish.anisotropy=2;
  return panelFinish;
}

function addExterior(root,mobile) {
  const field = [], colors = [], sizes = [];
  const count = mobile ? 1250 : 2000, goldenAngle=Math.PI*(3-Math.sqrt(5));
  const blue=new THREE.Color(0x96c3ff), warm=new THREE.Color(0xffd49a), white=new THREE.Color(0xf6faff);
  for (let i=0;i<count;i++) {
    const y=1-2*(i+.5)/count, radius=Math.sqrt(1-y*y), a=i*goldenAngle;
    field.push(119*radius*Math.cos(a),119*y,119*radius*Math.sin(a));
    const color=(i%11===0 ? blue : i%13===0 ? warm : white).clone();
    color.multiplyScalar(.55+.45*((i*53)%101)/100).toArray(colors,i*3);
    sizes.push(i%23===0 ? 3.6 : i%7===0 ? 2.55 : 1.55+((i*19)%11)*.07);
  }
  const stars=new THREE.BufferGeometry();
  stars.setAttribute('position',new THREE.Float32BufferAttribute(field,3));
  stars.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  stars.setAttribute('diameter',new THREE.Float32BufferAttribute(sizes,1));
  root.add(new THREE.Points(stars,new THREE.ShaderMaterial({
    vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:/* glsl */`
      attribute float diameter;
      varying vec3 tint;
      void main() {
        tint=color;
        gl_PointSize=diameter;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
      }
    `,
    fragmentShader:/* glsl */`
      varying vec3 tint;
      void main() {
        float r=length(gl_PointCoord-.5);
        float alpha=1.0-smoothstep(.11,.51,r);
        gl_FragColor=vec4(tint,alpha);
        #include <colorspace_fragment>
      }
    `,
  })));
  const globe=new THREE.Mesh(new THREE.SphereGeometry(25,mobile?24:40,mobile?16:24),
    new THREE.ShaderMaterial({
      vertexShader:/* glsl */`
        varying vec3 land;
        void main() {
          land = normalize(position);
          gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);
        }
      `,
      fragmentShader:/* glsl */`
        varying vec3 land;
        float hash(vec3 p) {
          p=fract(p*.3183099+vec3(.19,.27,.43))*17.0;
          return fract(p.x*p.y*p.z*(p.x+p.y+p.z));
        }
        float noise(vec3 p) {
          vec3 t=fract(p), i=floor(p);
          t=t*t*(3.0-2.0*t);
          return mix(
            mix(mix(hash(i),hash(i+vec3(1,0,0)),t.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),t.x),t.y),
            mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),t.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),t.x),t.y),t.z
          );
        }
        void main() {
          vec3 p=normalize(land);
          float relief=noise(p*4.1)*.57+noise(p*12.7)*.29+noise(p*38.0)*.14;
          float flow=noise(p*8.0+relief*1.65)*.63+noise(p*29.0+relief*3.5)*.37;
          vec3 ocean=mix(vec3(.013,.056,.18),vec3(.05,.23,.46),relief);
          vec3 landColor=mix(vec3(.065,.28,.23),vec3(.16,.34,.30),flow);
          vec3 color=mix(ocean,landColor,smoothstep(.51,.63,relief));
          color=mix(color,vec3(.74,.86,.96),smoothstep(.54,.72,flow)*.76);
          float day=.07+.93*smoothstep(-.22,.76,dot(p,normalize(vec3(.56,.36,.68))));
          gl_FragColor=vec4(color*day,1.0);
          #include <colorspace_fragment>
        }
      `,
    }));
  // The blue planet is visible from the opening tangent through the outer windows.
  globe.position.set(-99,11,55);
  globe.rotation.z=.38;
  root.add(globe);
  const atmo=new THREE.Mesh(new THREE.SphereGeometry(25.9,24,16),new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:/* glsl */`
      varying float rim;
      void main() {
        vec4 eye=modelViewMatrix*vec4(position,1.0);
        rim=1.0-max(dot(normalize(normalMatrix*normal),normalize(-eye.xyz)),0.0);
        gl_Position=projectionMatrix*eye;
      }
    `,
    fragmentShader:/* glsl */`
      varying float rim;
      void main() {
        gl_FragColor=vec4(.15,.48,1.0,pow(clamp(rim,0.0,1.0),4.0)*.48);
        #include <colorspace_fragment>
      }
    `,
  }));
  atmo.position.copy(globe.position);
  root.add(atmo);
}

function cargoFleets(root) {
  const parts=[], colors=[];
  function panel(geometry,color) {
    const paint = new THREE.Color(color);
    const buffer=[];
    for (let i=0;i<geometry.attributes.position.count;i++) buffer.push(paint.r,paint.g,paint.b);
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(buffer,3));
    parts.push(geometry);
  }
  panel(new THREE.CylinderGeometry(2.12,2.12,2.45,12),0x3f5667);
  panel(new THREE.CylinderGeometry(1.82,2.12,.38,12).translate(0,1.395,0),0xe9b458);
  panel(new THREE.CylinderGeometry(2.12,1.75,.34,12).translate(0,-1.38,0),0x9f6132);
  panel(new THREE.CylinderGeometry(2.18,2.18,.26,12).translate(0,-.58,0),0x232f3a);
  panel(new THREE.CylinderGeometry(2.18,2.18,.21,12).translate(0,.7,0),0x29383e);
  for (const side of [-1,1]) {
    panel(new THREE.BoxGeometry(2.15,1.05,.22).translate(0,.17,side*1.92),0xc49450);
    panel(new THREE.BoxGeometry(1.72,.13,.25).translate(0,.31,side*2.01),0x1e2b36);
    panel(new THREE.BoxGeometry(1.72,.13,.25).translate(0,.03,side*2.01),0x1e2b36);
    for (const x of [-.73,.73]) {
      colors.push(new THREE.BoxGeometry(.23,.21,.075).translate(x,-.31,side*2.16));
    }
  }
  const hull = new THREE.InstancedMesh(mergeGeometries(parts),new THREE.MeshStandardMaterial({
    vertexColors:true,roughness:.55,metalness:.26,
  }),CARGO_RAILS.length);
  const lamps = new THREE.InstancedMesh(mergeGeometries(colors),new THREE.MeshBasicMaterial({color:0xffac52,toneMapped:false}),CARGO_RAILS.length);
  [...parts,...colors].forEach(part=>part.dispose());
  root.add(hull,lamps);
  hull.frustumCulled=lamps.frustumCulled=false;
  const object=new THREE.Object3D();
  return time=>{
    for (const [index,rail] of CARGO_RAILS.entries()) {
      stationCargoPose(rail,time,object.position);
      object.rotation.y=-rail.angle;
      object.updateMatrix();
      hull.setMatrixAt(index,object.matrix);
      lamps.setMatrixAt(index,object.matrix);
    }
    hull.instanceMatrix.needsUpdate=lamps.instanceMatrix.needsUpdate=true;
  };
}

export function createStationScenery(blockers,mobile,reducedMotion,seed) {
  const root = new THREE.Group();
  root.name='Kepler Ring';
  const lasers=createStationLasers(seed);
  const laserEffects=createStationLaserEffects(lasers,reducedMotion);
  root.add(laserEffects.root);
  addExterior(root,mobile);
  const finish = metalFinish();
  const hull = new THREE.MeshStandardMaterial({color:0xbfcdd1,map:finish,metalness:.24,roughness:.56,side:THREE.DoubleSide});
  const deck = new THREE.MeshStandardMaterial({color:0x536875,map:finish,metalness:.28,roughness:.64,side:THREE.DoubleSide});
  const braces = new THREE.MeshStandardMaterial({color:0x223543,metalness:.30,roughness:.63,side:THREE.DoubleSide});
  const amber = new THREE.MeshBasicMaterial({color:0xffbd57,side:THREE.DoubleSide,toneMapped:false});
  const cool = new THREE.MeshBasicMaterial({color:0x8affec,side:THREE.DoubleSide,toneMapped:false});
  const light = new THREE.MeshBasicMaterial({color:0xd7ecff,side:THREE.DoubleSide,toneMapped:false});
  const laneMaterial = new THREE.MeshBasicMaterial({color:0x1d7f82,side:THREE.DoubleSide});
  const glass = new THREE.MeshBasicMaterial({color:0x68b9ed,side:THREE.DoubleSide,transparent:true,
    depthWrite:false,opacity:.10,forceSinglePass:true,fog:false});
  const hullBatches = new Map();
  const steps = mobile ? 6 : 8;
  function add(material,geometry) {
    if (!hullBatches.has(material)) hullBatches.set(material,[]);
    hullBatches.get(material).push(geometry);
  }
  function wall(material,r,a0,a1,y0,y1,segments=steps) {
    add(material,sweep(segments,(u,v)=>stationPoint(THREE.MathUtils.lerp(a0,a1,u),r,THREE.MathUtils.lerp(y0,y1,v))));
  }
  function deckPanel(material,r0,r1,a0,a1,y,segments=steps) {
    add(material,sweep(segments,(u,v)=>stationPoint(THREE.MathUtils.lerp(a0,a1,u),THREE.MathUtils.lerp(r0,r1,v),y)));
  }
  function fitting(material,a,r,y,x,height,z) {
    const position=stationPoint(a,r,y);
    add(material,new THREE.BoxGeometry(x,height,z).rotateY(-a).translate(position.x,y,position.z));
  }

  for (let index=0;index<bays;index++) {
    const a0=index*turn/bays, a1=(index+1)*turn/bays;
    const mid=(a0+a1)/2;
    deckPanel(deck,inner,outer,a0,a1,floor);
    deckPanel(braces,inner,outer,a0,a1,roof);
    deckPanel(hull,inner+.85,outer-.85,a0+.018,a1-.018,roof-.064);
    deckPanel(braces,inner+1.3,outer-1.3,a0+.013,a1-.013,floor+.042);
    deckPanel(deck,inner+1.6,outer-1.6,a0+.026,a1-.026,floor+.078);
    for (const radius of [inner,outer]) {
      const inward=radius===inner ? 1 : -1;
      const liner=radius+.12*inward;
      const side=radius+.19*inward;
      wall(braces,radius,a0,a1,floor,floor+2.4);
      wall(hull,radius,a0,a1,roof-2.3,roof);
      wall(glass,radius,a0,a1,floor+2.4,roof-2.3);
      wall(hull,liner,a0+.014,a1-.014,floor+.43,floor+1.88);
      wall(braces,side,a0,a1,floor+2.02,floor+2.42);
      wall(light,side,a0+.025,a1-.025,floor+2.16,floor+2.28);
      wall(cool,side,a0+.028,a1-.028,roof-2.70,roof-2.57);
      wall(braces,side,a0,a0+.018,floor+.02,roof,1);
      wall(braces,side,a1-.018,a1,floor+.02,roof,1);
      wall(braces,side,mid-.004,mid+.004,floor+2.42,roof-2.3,1);
      fitting(hull,a0,radius+inward*.11,(floor+roof)/2,.46,roof-floor,radius===outer?1.86:1.18);
      deckPanel(cool,radius+inward*.60,radius+inward*.75,a0+.031,a1-.031,floor+.10);
      deckPanel(light,radius+inward*2.9,radius+inward*3.11,a0+.032,a1-.032,roof-.085);
    }
    for (const r of [inner+8,outer-8]) {
      deckPanel(light,r,r+.14,mid-.041,mid+.042,floor+.105,2);
    }
    fitting(braces,a0,(inner+outer)/2,roof-.19,outer-inner,.38,.65);
    fitting(light,a0,(inner+outer)/2,roof-.389,outer-inner-2,.025,.18);
  }

  for (const {angle} of SLIPSTREAM_LANES) {
    const {inner:r0,outer:r1,halfAngle:h}=SLIPSTREAM;
    deckPanel(laneMaterial,r0,r1,angle-h,angle+h,floor+.11);
    deckPanel(cool,r0,r0+.14,angle-h,angle+h,floor+.135);
    deckPanel(cool,r1-.14,r1,angle-h,angle+h,floor+.135);
    for (let offset=-2;offset<=2;offset++) {
      const a=angle+offset*.062;
      const half=.025;
      // Paired luminous chevrons are readable when circling in either direction.
      for (const sign of [-1,1]) {
        add(cool,sweep(4,(u,v)=>{
          const r=THREE.MathUtils.lerp(r0+.8,r1-.8,u);
          const bend=sign*half*(1-Math.abs(2*u-1));
          return stationPoint(a+sign*.012+bend+v*.009,r,floor+.153);
        }));
      }
    }
  }

  for (const {angle} of CARGO_RAILS) {
    deckPanel(braces,CARGO.inner-.7,CARGO.outer+.7,angle-.058,angle+.058,floor+.11);
    deckPanel(amber,CARGO.inner-.72,CARGO.outer+.72,angle-.058,angle-.051,floor+.135);
    deckPanel(amber,CARGO.inner-.72,CARGO.outer+.72,angle+.051,angle+.058,floor+.135);
    for (let r=CARGO.inner-.5;r<CARGO.outer;r+=1.4) {
      fitting(amber,angle,r,floor+.146,.36,.018,1.15);
    }
    for (const r of [CARGO.inner,CARGO.outer]){
      fitting(braces,angle,r,roof-.16,2.2,.32,2.2);
      fitting(amber,angle,r,roof-.334,1.65,.024,1.65);
    }
  }

  const column = new THREE.CylinderGeometry(1,1,1,16);
  const proxy = new THREE.InstancedMesh(column,new THREE.MeshBasicMaterial({visible:false}),blockers.length);
  const object=new THREE.Object3D();
  blockers.forEach(({center:{x,y,z},radius,verticalRadius},i)=>{
    object.position.set(x,y,z);
    object.scale.set(radius,verticalRadius*2,radius);
    object.updateMatrix();
    proxy.setMatrixAt(i,object.matrix);
    add(deck,new THREE.CylinderGeometry(radius*.94,radius*.94,verticalRadius*2-.3,16).translate(x,y-.15,z));
    add(hull,new THREE.CylinderGeometry(radius*.82,radius, .46,16).translate(x,y+verticalRadius-.23,z));
    add(braces,new THREE.CylinderGeometry(radius,radius,.23,16).translate(x,y+.12,z));
    add(cool,new THREE.CylinderGeometry(radius*.39,radius*.39,.04,16).translate(x,y+verticalRadius+.006,z));
  });
  root.add(proxy);
  for (const [material,parts] of hullBatches) {
    root.add(new THREE.Mesh(mergeGeometries(parts),material));
    parts.forEach(piece=>piece.dispose());
  }
  const moveCargo=cargoFleets(root);
  function update(time,listener) {
    moveCargo(time);
    laneMaterial.color.setHex(0x1d7f82).multiplyScalar(reducedMotion.matches ? 1 : 1+.16*Math.sin(time*3));
    return laserEffects.update(time,listener);
  }
  update(0);
  return {root,solids:[proxy],update,hitLaser:lasers.hit};
}
