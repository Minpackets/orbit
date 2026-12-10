import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { buildSnakeHead } from "./snake-head.js";
import { COSMETICS, validCosmetic } from "./progression.js";

const templates = new Map();
const axis = new THREE.Vector3(0,0,1);
const standard = (color, props={})=>new THREE.MeshStandardMaterial({ color, roughness:.52, ...props });
const tube = (points,radius,closed=false)=>new THREE.TubeGeometry(
  new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)),closed),closed?32:20,radius,7,closed,
);
const oval = (x,y,z,rx,ry,rz)=>new THREE.SphereGeometry(1,16,10).scale(rx,ry,rz).translate(x,y,z);
function loop(radiusX,radiusY,z,y=0) {
  return Array.from({length:24},(_,i)=>{
    const angle=i*Math.PI/12;
    return [radiusX*Math.cos(angle), y+radiusY*Math.sin(angle), z];
  });
}

function goggles(add, style) {
  const colors = {
    diver:[0x117f94,0x053948,0x8beeff,0xffa64a],
    plasma:[0x302257,0x211730,0xd493ff,0xb8faff],
    blast:[0xce8140,0x352525,0xffbb61,0xffe1a2],
  };
  const [frameHex,strapHex,lensHex,accentHex]=colors[style];
  const frame=standard(frameHex,{metalness:.35}), strap=standard(strapHex,{roughness:.8});
  const lens=standard(lensHex,{transparent:true,opacity:.42,roughness:.14,depthWrite:false});
  const accent=standard(accentHex,{emissive:accentHex,emissiveIntensity:.2});
  const facets=style==="plasma"?6:24;
  add(tube(loop(.60,.366,.07,.036),.049,true),strap);
  for (const side of [-1,1]) {
    const rotation=new THREE.Quaternion().setFromUnitVectors(axis,new THREE.Vector3(side*.88,.24,-.38).normalize());
    const mount=geometry=>geometry.applyQuaternion(rotation).translate(side*.531,.188,-.245);
    add(mount(new THREE.TorusGeometry(.214,.041,8,facets).scale(1.19,.89,1)),frame);
    add(mount(new THREE.TorusGeometry(.208,.012,5,facets).scale(1.19,.89,1).translate(0,0,.036)),accent);
    add(mount(oval(0,0,.025,.245,.179,.061)),lens);
    add(mount(oval(0,.191,-.030,.052,.025,.028)),accent);
  }
  if (style==="diver") {
    add(tube([[-.52,-.16,-.57],[-.68,-.02,-.42],[-.69,.42,-.12],[-.65,.74,.17],[-.49,.86,.26]],.058),frame);
    add(tube([[-.63,.73,.17],[-.565,.825,.23],[-.49,.86,.26]],.064),accent);
    add(oval(-.485,.86,.259,.026,.049,.05),strap);
  }
  if (style==="plasma")
    add(tube([[-.43,.31,-.422],[-.22,.408,-.45],[0,.426,-.46],[.22,.408,-.45],[.43,.31,-.422]],.037),accent);
}

function helmet(add) {
  const shell=standard(0xd29a36,{roughness:.42,metalness:.2});
  const dark=standard(0x263138,{roughness:.74});
  const lamp=standard(0xffefd0,{emissive:0xffbf67,emissiveIntensity:.8});
  add(new THREE.SphereGeometry(1,24,16,0,Math.PI*2,0,1.52).scale(.638,.34,.61).translate(0,.28,.074),shell);
  const rim=loop(.653,.632,0).map(([x,z])=>[x,.305,z+.069]);
  add(tube(rim,.034,true),dark);
  add(tube([[-.335,.498,.341],[-.24,.598,.187],[0,.637,.096],[.24,.598,.187],[.335,.498,.341]],.025),dark);
  add(new THREE.CylinderGeometry(.176,.151,.16,20).rotateX(Math.PI/2).translate(0,.502,-.456),dark);
  add(new THREE.TorusGeometry(.148,.026,6,22).translate(0,.502,-.544),shell);
  add(oval(0,.502,-.548,.136,.136,.043),lamp);
}

function crown(add) {
  const vine=standard(0x3d6827,{roughness:.86});
  const leaf=standard(0x72a443,{roughness:.78});
  const gold=standard(0xffb545,{emissive:0xd47e1f,emissiveIntensity:.15});
  const petals=[standard(0xffedc2),standard(0xf5a2a4),standard(0xc8b4ff)];
  const points=Array.from({length:24},(_,i)=>{
    const a=i*Math.PI/12;
    return [.532*Math.cos(a),.318+.043*Math.sin(a*2),.476*Math.sin(a)+.088];
  });
  add(tube(points,.032,true),vine);
  for (let i=0;i<8;i++) {
    const [x,y,z]=points[i*3];
    add(oval(x,y+.054,z,.109,.031,.047),leaf);
    const volume=i%2?.086:.106;
    add(oval(x,y+.097,z,volume*.46,.045,volume*.46),gold);
    for (let petal=0;petal<5;petal++) {
      const angle=petal*Math.PI*2/5+i*.58;
      add(new THREE.SphereGeometry(1,10,7).scale(volume*.79,.027,volume*.44)
        .rotateY(-angle).translate(x+volume*Math.cos(angle),y+.088,z+volume*Math.sin(angle)),petals[i%3]);
    }
  }
}

function hood(add) {
  const coat=standard(0x2a7898,{roughness:.9,side:THREE.DoubleSide});
  const stitching=standard(0x8bbac7,{roughness:.88});
  const fur=standard(0xefd9ad,{roughness:.97});
  const inner=standard(0x9c744d,{roughness:.96});
  const rows=[
    [-.64,.475,.397,.028,.60],[-.36,.562,.493,.037,.41],
    [-.06,.653,.539,.043,.23],[.31,.606,.51,.018,0],[.63,.431,.373,.007,0],[.75,.314,.289,0,0],
  ];
  const sides=32, positions=[], edges=[], indices=[];
  for (const [i,[z,xr,yr,y,sweep]] of rows.entries()) {
    for (let j=0;j<sides;j++) {
      const a=j*Math.PI*2/sides;
      const x=xr*Math.cos(a), dy=yr*Math.sin(a);
      const p=[x,y+dy,z+sweep*Math.abs(Math.cos(a))**1.35];
      positions.push(...p);
      if (i===0) edges.push(p);
      else {
        const before=(i-1)*sides+j, next=(i-1)*sides+(j+1)%sides;
        indices.push(before,before+sides,next,next,before+sides,next+sides);
      }
    }
  }
  const fabric=new THREE.BufferGeometry();
  fabric.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  fabric.setIndex(indices);
  fabric.computeVertexNormals();
  add(fabric,coat);
  add(tube(edges,.067,true),inner);
  add(tube(edges.map(([x,y,z])=>[x*1.02,y*1.03,z-.033]),.056,true),fur);
  for (let i=0;i<edges.length;i+=2) {
    const [x,y,z]=edges[i];
    add(oval(x*1.024,y*1.041,z-.041,.072,.063,.061),fur);
  }
  add(tube(rows.map(([z,,yr,y])=>[0,yr+y+.017,z]),.014),stitching);
  add(tube([[-.38,-.23,.16],[-.49,-.29,-.086],[-.43,-.245,-.37]],.014),stitching);
}

function tricorn(add) {
  const felt=standard(0x262333,{ roughness:.88,side:THREE.DoubleSide });
  const trim=standard(0xc89a53,{ metalness:.29,roughness:.52 });
  const sash=standard(0x8f322e,{ roughness:.87 });
  const ivory=standard(0xffedc0);
  add(new THREE.SphereGeometry(1,24,14,0,Math.PI*2,0,1.55).scale(.485,.295,.452).translate(0,.374,.085),felt);
  const edge=[], vertices=[], indices=[], uv=[];
  const sides=36;
  for (let i=0;i<sides;i++) {
    const a=i*Math.PI*2/sides;
    const tip=.5+.5*Math.cos(3*(a+Math.PI/2));
    const radius=.64+.19*tip**2;
    const x=Math.cos(a), z=Math.sin(a);
    const point=[radius*x,.345+.225*(1-tip),.085+radius*z];
    edge.push(point);
    vertices.push(.434*x,.36,.085+.418*z,...point);
    uv.push(.5+.25*x,.5+.25*z,.5+.5*x,.5+.5*z);
    const j=i*2, next=(j+2)%(sides*2);
    indices.push(j,next,j+1,j+1,next,next+1);
  }
  const brim=new THREE.BufferGeometry();
  brim.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
  brim.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  brim.setIndex(indices);
  brim.computeVertexNormals();
  add(brim,felt);
  add(tube(edge,.021,true),trim);
  add(tube(loop(.476,.434,0).map(([x,z])=>[x,.414,z+.085]),.029,true),sash);
  for (const dir of [-1,1]) {
    add(tube([[-.07,.50-dir*.053,-.39],[.07,.50+dir*.053,-.39]],.014),ivory);
  }
  add(oval(0,.554,-.391,.061,.061,.022),ivory);
  add(oval(0,.518,-.391,.037,.031,.023),ivory);
  for (const side of [-1,1]) add(oval(side*.022,.555,-.41,.012,.014,.006),felt);
  add(tube(loop(.589,.371,-.19,.045),.027,true),sash);
  const patchNormal=new THREE.Vector3(.88,.22,-.38).normalize();
  add(new THREE.SphereGeometry(1,16,10).scale(.177,.156,.052)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(axis,patchNormal)).translate(.574,.193,-.252),felt);
}

function makeCosmetic(id) {
  const root=new THREE.Group();
  root.name="Snake cosmetic";
  root.userData.cosmetic=id;
  const parts=new Map();
  const add=(geometry,material)=>{
    if (!parts.has(material)) parts.set(material,[]);
    parts.get(material).push(geometry);
  };
  if (id==="dive-kit") goggles(add,"diver");
  if (id==="cave-helmet") helmet(add);
  if (id==="flower-crown") crown(add);
  if (id==="arctic-hood") hood(add);
  if (id==="plasma-visor") goggles(add,"plasma");
  if (id==="blast-goggles") goggles(add,"blast");
  if (id==="pirate-hat") tricorn(add);
  for (const [material,geometry] of parts) {
    const mesh=new THREE.Mesh(mergeGeometries(geometry),material);
    mesh.receiveShadow=true;
    root.add(mesh);
    for(const part of geometry) part.dispose();
  }
  return root;
}

export function equipHeadCosmetic(head, requested) {
  const id=validCosmetic(requested);
  const existing=head.getObjectByName("Snake cosmetic");
  if ((existing?.userData.cosmetic ?? null)===id) return;
  existing?.removeFromParent();
  if (!id) return;
  if (!templates.has(id)) templates.set(id,makeCosmetic(id));
  head.add(templates.get(id).clone());
}

// The wardrobe uses the game's renderer to capture a still, so a second
// WebGL context is never needed on phones.
export function createCosmeticPreview(renderer, canvas, headMaterial) {
  const width=canvas.width, height=canvas.height;
  const ctx=canvas.getContext("2d");
  const target=new THREE.WebGLRenderTarget(width,height);
  const pixels=new Uint8Array(width*height*4);
  const image=ctx.createImageData(width,height);
  const srgb=Uint8Array.from({length:256},(_,i)=>{
    const x=i/255;
    return Math.round(255*(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055));
  });
  const backdrop={ reef:0x063337, crystal:0x231b3a, garden:0x24371e, ice:0x193549 };
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(31,width/height,.1,10);
  camera.position.set(1.84,1.13,-2.52);
  camera.lookAt(0,.23,-.02);
  const head=new THREE.Group();
  buildSnakeHead(head,headMaterial);
  const lamp=new THREE.DirectionalLight(0xffebd2,2.1);
  lamp.position.set(3,5,-3);
  const rim=new THREE.DirectionalLight(0x9bddff,1.65);
  rim.position.set(-2,2,3);
  scene.add(head,new THREE.HemisphereLight(0xc6eff2,0x584457,1.8),lamp,rim);
  return id=>{
    equipHeadCosmetic(head,id);
    scene.background=new THREE.Color(backdrop[COSMETICS[id]?.theme] ?? 0x183238);
    const previous=renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      renderer.readRenderTargetPixels(target,0,0,width,height,pixels);
    } finally { renderer.setRenderTarget(previous); }
    for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
      const src=((height-y-1)*width+x)*4, dest=(y*width+x)*4;
      image.data[dest]=srgb[pixels[src]];
      image.data[dest+1]=srgb[pixels[src+1]];
      image.data[dest+2]=srgb[pixels[src+2]];
      image.data[dest+3]=255;
    }
    ctx.putImageData(image,0,0);
  };
}
