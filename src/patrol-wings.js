import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const v = ([x,y,z]) => new THREE.Vector3(x,y,z);
const smooth = THREE.MathUtils.smoothstep;

function geometry(positions, colors, indices) {
  const mesh=new THREE.BufferGeometry();
  mesh.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  mesh.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}

// A thin cambered surface fans out from its root. Tension lines and a pale
// lip are baked into the same mesh as the membrane.
export function makeFin(outline, palette, camber=.066) {
  const [root,...edge] = outline.map(v);
  const [shade,mid,tip] = palette.map(hex=>new THREE.Color(hex));
  const color=new THREE.Color();
  const profile=new THREE.CatmullRomCurve3(edge,false,'centripetal');
  const normal=new THREE.Vector3().crossVectors(edge[1].clone().sub(root),edge.at(-2).clone().sub(root)).normalize();
  const segments = Math.max(20,edge.length*4), rows=5;
  const positions=[], colors=[], indices=[];
  const rim=new THREE.Vector3(), point=new THREE.Vector3();
  for(let i=0;i<=segments;i++) {
    const s=i/segments;
    profile.getPoint(s,rim);
    const ray = (.5+.5*Math.cos(s*Math.PI*20))**6;
    for(let j=0;j<=rows;j++) {
      const t=j/rows;
      point.copy(root).lerp(rim,t).addScaledVector(normal,camber*Math.sin(t*Math.PI)*Math.sin(s*Math.PI));
      positions.push(point.x,point.y,point.z);
      color.copy(shade).lerp(mid,.20+.73*t).lerp(tip,.48*ray*t+.25*smooth(t,.66,1));
      colors.push(color.r,color.g,color.b);
      if(i<segments && j<rows) {
        const a=i*(rows+1)+j, b=a+rows+1;
        indices.push(a,b,a+1,a+1,b,b+1);
      }
    }
  }
  return geometry(positions,colors,indices);
}

function group(parent,name,x,y,z) {
  const node=new THREE.Group();
  node.name=name;
  node.position.set(x,y,z);
  parent.add(node);
  return node;
}

function wingMesh(parent, pieces, material, side) {
  const combined=mergeGeometries(pieces);
  pieces.forEach(piece=>piece.dispose());
  // Both halves share continuous surface normals up to the mirrored seam.
  if(side<0) {
    combined.scale(-1,1,1);
    const index=combined.index.array;
    for(let i=0;i<index.length;i+=3) {
      const last=index[i+2];
      index[i+2]=index[i+1]; index[i+1]=last;
    }
    combined.computeVertexNormals();
  }
  parent.add(new THREE.Mesh(combined,material));
}

function digit(points, radius) {
  const curve=new THREE.CatmullRomCurve3(points.map(v));
  const finger=new THREE.TubeGeometry(curve,7,radius,5,false);
  finger.deleteAttribute('uv');
  const pigment=new THREE.Color(0x5d3a58);
  const colors=new Float32Array(finger.attributes.position.count*3);
  for(let i=0;i<colors.length;i+=3) pigment.toArray(colors,i);
  finger.setAttribute('color',new THREE.BufferAttribute(colors,3));
  return finger;
}

export function makeBatWings(root,material) {
  const membranes=[0x34253d,0x8e536d,0xb2778b];
  for(const side of [-1,1]) {
    const shoulder=group(root,'shoulder'+side,side*.28,.105,-.09);
    const wrist=group(shoulder,'wrist'+side,side*.77,.055,-.20);
    const joint=[.77,.055,-.20];
    wingMesh(shoulder,[
      makeFin([joint,[0,0,-.22],[-.06,-.03,.51],[.28,-.11,.55],[.49,-.088,.68],[.80,-.095,.60],[.84,-.044,.23]],membranes,.10),
      digit([[0,0,-.12],[.34,.074,-.27],joint],.042),
    ],material,side);
    const fingers=[
      [1.10,-.014,.12],
      [.74,-.115,.54],
      [.39,-.13,.76],
      [.08,-.14,.84],
    ];
    const outline=[[0,0,0],[.26,.035,-.14],[.70,.042,-.16], fingers[0],
      [.85,-.032,.25], fingers[1], [.51,-.054,.49], fingers[2],
      [.24,-.066,.65], fingers[3],[-.09,-.08,.61],[-.1,-.025,.25]];
    const outer=[makeFin(outline,membranes,.082)];
    for(const end of fingers) {
      outer.push(digit([[0,0,0],[end[0]*.46,.038,end[2]*.39],end],.015));
    }
    wingMesh(wrist,outer,material,side);
  }
}

// Folded feathers have a raised shaft and a curved edge. Dark bars sit along
// the length of each feather and stay visible when the wing is backlit.
function feather(start,end,width,palette) {
  const color=new THREE.Color(), [root,web,bar] = palette;
  const positions=[], colors=[], indices=[];
  const [x,y,z]=start, dx=end[0]-x, dy=end[1]-y, dz=end[2]-z;
  const length=Math.hypot(dx,dz), sideX=-dz/length, sideZ=dx/length;
  const steps=11, across=4;
  for(let j=0;j<=steps;j++) {
    const t=j/steps;
    const taper=(.16+.84*Math.sin(Math.PI*t)**.52)*(1-.99*smooth(t,.76,1));
    for(let i=0;i<=across;i++) {
      const u=i/across*2-1;
      const breadth=u*width*taper*(u>0?.70:1);
      positions.push(x+dx*t+sideX*breadth,
        y+dy*t+.062*Math.sin(Math.PI*t)*(1-u*u),
        z+dz*t+sideZ*breadth);
      color.copy(root).lerp(web,smooth(t,.10,.54));
      const stripe = smooth(Math.sin(t*33+u*.85), .2,.80);
      color.lerp(bar, .52*stripe*smooth(t,.29,.61)+.26*smooth(t,.83,.97));
      color.multiplyScalar(.91+.12*Math.abs(u)+.17*Math.exp(-u*u*9));
      colors.push(color.r,color.g,color.b);
      if (j<steps && i<across) {
        const a=j*(across+1)+i,b=a+across+1;
        indices.push(a,a+1,b,a+1,b+1,b);
      }
    }
  }
  return geometry(positions,colors,indices);
}

export function makeRaptorWings(root,material,ice) {
  const primaries=(ice?[0x557dad,0xd2e1f6,0x48668e]:[0x263746,0x416577,0x172936]).map(hex=>new THREE.Color(hex));
  const secondaries=(ice?[0x8da9ce,0xe9f8ff,0x6383b2]:[0x2c666e,0xc39354,0x5b4336]).map(hex=>new THREE.Color(hex));
  const coverts=(ice?[0x7f9fc6,0xe2f3ff,0x819dc7]:[0x1e5164,0x548e91,0x253d61]).map(hex=>new THREE.Color(hex));
  for(const side of [-1,1]) {
    const shoulder=group(root,'shoulder'+side,side*.29,.11,-.10);
    const wrist=group(shoulder,'wrist'+side,side*.79,.032,-.13);
    const inner=[makeFin([[.22,.04,.16],[0,.011,-.34],[.36,.11,-.37],[.65,.095,-.29],
      [.88,.064,-.14],[.89,0,.24],[.77,-.07,.58],[.37,-.09,.65],[0,-.01,.47]],
      (ice?[0x6590b2,0xabd4e8,0xe6f5ff]:[0x1e4c62,0x427d86,0x638f92]),.13)];
    for(let i=0;i<7;i++) {
      const t=i/6;
      inner.push(feather([.77*t,.015,.02-.13*t],[.14+.89*t,-.14+.12*t,.78+.23*t],.105,secondaries));
      inner.push(feather([.73*t,.09,-.26-.04*t],[.19+.68*t,.033,.48-.03*t],.09,coverts));
    }
    wingMesh(shoulder,inner,material,side);
    const outer=[makeFin([[.11,.05,.24],[-.07,.04,-.12],[.20,.058,-.14],[.62,.05,.06],
      [.88,.02,.39],[.72,-.035,.66],[.23,-.09,.69],[-.09,-.04,.42]],
      (ice?[0x4b729b,0xa7c3e2,0xd8efff]:[0x1d465c,0x427983,0x5d9091]),.095)];
    for(let i=0;i<8;i++) {
      const t=i/7;
      const x=.09+.58*t;
      outer.push(feather([x,.016-.042*t,.12+.055*t],[.32+.94*t,-.12-.08*t,1.04-.67*t*t],.11,primaries));
      if(i<6) outer.push(feather([x,.082-.03*t,-.057+.10*t],[.30+.87*t,-.029,.68-.23*t],.083,coverts));
    }
    wingMesh(wrist,outer,material,side);
  }
  wingMesh(root,Array.from({length:7},(_,i)=>{
    const t=i/3-1;
    return feather([.065*t,.035,.65],[.46*t,-.05,1.75-.22*t*t],.13,secondaries);
  }),material,1);
}
