import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const nose=-2.71, bumper=2.71;
const curbHeight=.43;
const silver=0xa6aab7, rubber=0x232630, trim=0x2d3038, chrome=0xcbd4dd;

// z, half-width, shoulder height. All profiles fit the shared traffic envelope.
const profiles={
  sedan:{
    shell:[[nose,1.03,.92],[-2.53,1.21,1.06],[-1.75,1.27,1.17],[-.64,1.23,1.23],
      [.57,1.22,1.22],[1.55,1.28,1.15],[2.47,1.21,1.08],[bumper,1.06,.93]],
    cabin:[[1.14,1.11,-1.23,2.01],[1.28,1.10,-1.14,1.92],[1.89,.91,-.51,1.18],[2.03,.83,-.34,.97]],
    axles:[-1.62,1.64],grille:[1.02,.30,.82],lamp:[.84,.49,.14,.96],mirrors:-.84,
  },
  hatchback:{
    shell:[[nose,.97,.82],[-2.51,1.21,1.01],[-1.81,1.27,1.10],[-.74,1.24,1.21],
      [.48,1.22,1.22],[1.62,1.27,1.20],[2.46,1.19,1.17],[bumper,1.04,1.03]],
    cabin:[[1.12,1.10,-1.34,2.19],[1.26,1.09,-1.22,2.08],[1.88,.94,-.50,1.76],[2.04,.85,-.30,1.61]],
    axles:[-1.56,1.66],grille:[.94,.32,.78],lamp:[.82,.52,.17,.92],mirrors:-.99,
  },
  van:{
    shell:[[nose,.99,.89],[-2.55,1.17,1.04],[-1.86,1.25,1.17],[-.78,1.26,1.22],
      [.49,1.25,1.23],[1.71,1.27,1.23],[2.51,1.20,1.22],[bumper,1.09,1.09]],
    cabin:[[1.16,1.13,-1.84,2.61],[1.32,1.13,-1.75,2.53],[1.94,1.08,-1.04,2.46],[2.06,1.01,-.86,2.39]],
    axles:[-1.56,1.64],grille:[1.06,.31,.85],lamp:[.84,.47,.21,1.0],mirrors:-1.36,
  },
};

function capsule(w,h,d,x,y,z,radius,roll=0,yaw=0) {
  const geometry=Math.min(w,h,d)<.084 ? new THREE.BoxGeometry(w,h,d).toNonIndexed()
    : new RoundedBoxGeometry(w,h,d,1,radius);
  return geometry.rotateZ(roll).rotateY(yaw).translate(x,y,z);
}

function meshes(parts) {
  for (const part of parts) part.deleteAttribute('uv');
  const geometry=mergeGeometries(parts);
  parts.forEach(part=>part.dispose());
  return geometry;
}

function colored(geometry,color,gloss=0,glow=0) {
  const count=geometry.attributes.position.count;
  const shade=new THREE.Color(color);
  const colors=new Float32Array(count*3), finish=new Float32Array(count*2);
  for (let i=0;i<count;i++) {
    shade.toArray(colors,i*3);
    finish[i*2]=gloss;
    finish[i*2+1]=glow;
  }
  geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
  geometry.setAttribute('finish',new THREE.BufferAttribute(finish,2));
  geometry.deleteAttribute('uv');
  return geometry;
}

// Each ring shares vertices around the surface so the shoulder, hood and fenders
// read as one stamping. Cut the rocker up around both axles for open wheel wells.
function sheetMetal({shell,axles},mobile) {
  const curve=new THREE.CatmullRomCurve3(shell.map(([z,width,top])=>new THREE.Vector3(z,width,top)));
  const flank=[[0,0],[.51,-.014],[.81,-.048],[.94,-.107],[1,-.252],[.982,-.52],[.90,-1],[.46,-1]];
  const contour=[...flank, [0,-1],...flank.slice(1).reverse().map(([x,y])=>[-x,y])];
  const points=[],triangles=[];
  const steps=mobile ? 34 : 42, sides=contour.length;
  for (let row=0;row<=steps;row++) {
    const {x:z,y:w,z:top}=curve.getPoint(row/steps);
    const distance=Math.min(Math.abs(z-axles[0]),Math.abs(z-axles[1]));
    const arch=Math.sqrt(Math.max(0,.535**2-distance**2));
    for (const [u,v] of contour) {
      const well=THREE.MathUtils.smoothstep(Math.abs(u),.4,.9)*Math.max(0,curbHeight+arch-.29);
      const bottom=.29+well;
      points.push(u*w,top+v*(top-bottom),z);
    }
    if (row===steps) continue;
    for (let side=0;side<sides;side++) {
      const a=row*sides+side,b=row*sides+(side+1)%sides;
      triangles.push(a,a+sides,b,b,a+sides,b+sides);
    }
  }
  for (let side=1;side<sides-1;side++) {
    triangles.push(0,side,side+1);
    const end=steps*sides;
    triangles.push(end,end+side+1,end+side);
  }
  return surface(points,triangles);
}

function surface(points,triangles) {
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  const flat=geometry.toNonIndexed();
  geometry.dispose();
  return flat;
}

const cabinCorners=24;
const cabinAngle=index=>(index/cabinCorners-.5)*Math.PI*2;

function cabinPoint([y,width,front,back],angle,clearance=0) {
  const x=Math.sin(angle), z=Math.cos(angle);
  return [
    Math.sign(x)*Math.abs(x)**.38*width+clearance*x,
    y-.05*x*x,
    (front+back)/2+Math.sign(z)*Math.abs(z)**.56*(back-front)/2+clearance*z,
  ];
}

function cabinSurface(levels,roof,include=()=>true) {
  const points=[],triangles=[];
  for (const level of levels) {
    for (let j=0;j<cabinCorners;j++) points.push(...cabinPoint(level,cabinAngle(j)));
  }
  for(let row=0;row<levels.length-1;row++) for(let j=0;j<cabinCorners;j++) {
    if (!include(cabinAngle(j+.5))) continue;
    const a=row*cabinCorners+j,b=row*cabinCorners+(j+1)%cabinCorners;
    triangles.push(a,b,a+cabinCorners,b,b+cabinCorners,a+cabinCorners);
  }
  if (roof) {
    const start=points.length/3-cabinCorners;
    points.push(0,levels.at(-1)[0]+.015,(levels.at(-1)[2]+levels.at(-1)[3])/2);
    for(let j=0;j<cabinCorners;j++) triangles.push(start+j,start+(j+1)%cabinCorners,start+cabinCorners);
  }
  return surface(points,triangles);
}

function windowPillar(levels,angle) {
  const points=[],triangles=[];
  for (const level of levels) {
    for (const offset of [-.047,0,.047]) points.push(...cabinPoint(level,angle+offset,.014));
  }
  for(let row=0;row<levels.length-1;row++) for(let j=0;j<2;j++) {
    const a=row*3+j,b=a+1;
    triangles.push(a,b,a+3,b,b+3,a+3);
  }
  return surface(points,triangles);
}

function strip(from,to,width,depth=width) {
  const start=new THREE.Vector3(...from), end=new THREE.Vector3(...to);
  const delta=end.clone().sub(start);
  return new THREE.BoxGeometry(width,delta.length(),depth)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize()))
    .translate(...start.lerp(end,.5).toArray()).toNonIndexed();
}

export function buildVehicle(kind,mobile) {
  const profile=profiles[kind];
  const {cabin,axles,grille:[grilleWidth,grilleHeight,grilleY],lamp:[lampX,lampW,lampH,lampY],mirrors}=profile;
  const van=kind==='van', hatch=kind==='hatchback';
  const glass=cabin.slice(0,-1);
  const paint=[sheetMetal(profile,mobile),cabinSurface([cabin[2],cabin[3]],true)];
  const isCargo=angle=>Math.abs(angle)<Math.PI*7/12;
  const fitted=[];
  const put=(part,color,reflect=0,glow=0)=>fitted.push(colored(part,color,reflect,glow));
  put(cabinSurface(glass,false,angle=>!van || !isCargo(angle)),0x314858,1);
  put(capsule(grilleWidth+.10,grilleHeight+.081,.048,0,grilleY,nose-.006,.04),silver,.36);
  put(capsule(grilleWidth,grilleHeight,.049,0,grilleY,nose-.031,.04),0x141c27);
  for(let i=-2;i<=2;i++) {
    put(capsule(grilleWidth-.1,.012,.018,0,grilleY+i*(grilleHeight-.07)/5,nose-.061,.004),0x768593,.28);
  }
  put(capsule(2.03,.12,.15,0,.52,nose+.062,.045),rubber);
  put(capsule(2.08,.14,.15,0,.54,bumper-.057,.045),rubber);
  put(capsule(.35,.146,.034,0,.60,nose-.028,.019),0xd5c4ac);
  put(capsule(.41,.166,.034,0,.79,bumper+.027,.019),0xe4dbc7);
  put(capsule(.23,.027,.015,0,.79,bumper+.049,.003),0x56636c);
  put(capsule(1.24,.053,.034,0,1.05,bumper+.01,.019),silver,.45);
  if (van) {
    paint.push(cabinSurface(glass,false,isCargo));
    put(strip([0,1.37,2.586],[0,1.910,2.478],.017,.021),trim);
  }
  for(const side of [-1,1]) {
    const [lowerY,lowerW,front,back]=cabin[0];
    paint.push(windowPillar(glass,side*Math.PI*.75));
    paint.push(windowPillar(glass,side*Math.PI*(van?7/12:.50)));
    if (!van) paint.push(windowPillar(glass,side*Math.PI*.25));
    put(strip([side*(lowerW+.012),lowerY+.092,front+.11],
      [side*(lowerW+.014),lowerY+.099,van?-.44:back-.16],.026,.024),chrome,.22);
    put(strip([side*1.245,.58,-1.02],[side*1.243,.60,1.06],.021,.029),trim);
    put(strip([side*1.25,.95,.34],[side*1.202,.62,.34],.018,.024),trim);
    put(capsule(.07,.042,.213,side*1.235,1.04,.12,.016),silver,.31);
    put(capsule(.22,.113,.278,side*1.21,1.30,mirrors,.05),trim);
    put(capsule(.17,.061,.079,side*1.235,1.318,mirrors+.11,.024),silver,.63);
    const roll=hatch?-side*.15:side*.07;
    put(capsule(lampW+.09,lampH+.07,.125,side*(lampX-.037),lampY-.051,nose+.059,.048,roll,-side*.21),trim);
    put(capsule(lampW,lampH,.069,side*(lampX-.037),lampY-.051,nose+.029,.034,roll,-side*.21),0xf8deab,.08,.66);
    put(capsule(lampW*.61,.029,.031,side*(lampX-.037),lampY-.024,nose-.003,.010,roll,-side*.21),0xfff3d2,0,1);
    put(capsule(.107,.106,.107,side*(lampX+.194),lampY-.086,nose+.123,.022,0,-side*.32),0xea933a,.1,.41);

    const tailColor=0xdc3a34;
    put(capsule(van?.24:.52,van?.33:.185,.094,side*(van?.864:.81),van?1.146:1.0,bumper-.063,.044,0,-side*.23),0x7b282f);
    put(capsule(van?.179:.445,van?.26:.115,.028,side*(van?.864:.81),van?1.155:1.0,bumper-.019,.033,0,-side*.23),tailColor,.18,.64);
    put(capsule(van?.151:.36,.036,.023,side*(van?.864:.81),van?1.093:.947,bumper-.006,.012,0,-side*.23),0xffa074,.04,.61);
    put(capsule(.10,.052,.92,side*(van?.84:.51),2.029,van?.76:.55,.021),van?trim:silver);
  }
  const taxi=kind==='sedan';
  if (taxi) {
    put(capsule(.54,.061,.285,0,2.032,.34,.029),trim);
    put(capsule(.47,.090,.23,0,2.079,.34,.039),0xffc468,.14,.82);
  }
  return {paint:meshes(paint),fitted:meshes(fitted),axles};
}

export function buildWheel(mobile) {
  const parts=[];
  const put=(part,color,reflect=0)=>parts.push(colored(part,color,reflect));
  put(new THREE.TorusGeometry(.319,.103,mobile?6:7,mobile?16:20).translate(0,0,-.049).toNonIndexed(),rubber);
  put(new THREE.CylinderGeometry(.274,.248,.169,mobile?12:18).rotateX(Math.PI/2).translate(0,0,-.006).toNonIndexed(),0x343c48);
  put(new THREE.TorusGeometry(.246,.022,mobile?4:5,mobile?14:18).translate(0,0,.081).toNonIndexed(),silver,.34);
  for(let j=0;j<5;j++) {
    const angle=j/5*Math.PI*2;
    put(capsule(.063,.185,.026,0,.124,.097,.012).rotateZ(angle),chrome,.52);
  }
  put(new THREE.CylinderGeometry(.076,.076,.043,mobile?10:16).rotateX(Math.PI/2).translate(0,0,.095).toNonIndexed(),silver,.50);
  return meshes(parts);
}

export function vehicleTrim() {
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.59,metalness:.11});
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      attribute vec2 finish;
      varying vec2 vFinish;
      varying vec3 vCarPoint;`).replace('#include <begin_vertex>',`#include <begin_vertex>
      vFinish=finish;vCarPoint=position;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec2 vFinish;
      varying vec3 vCarPoint;`).replace('#include <color_fragment>',`#include <color_fragment>
      float sweep=vCarPoint.y+.127*vCarPoint.z;
      float sky=smoothstep(1.31,2.18,sweep);
      float ribbon=smoothstep(1.56,1.66,sweep)*(1.-smoothstep(1.67,1.78,sweep));
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*(.58+sky*1.2)
        +vec3(.16,.19,.26)*(.22*sky+.22*ribbon),vFinish.x*vFinish.x);`)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      totalEmissiveRadiance+=diffuseColor.rgb*vFinish.y;`);
  };
  return material;
}
