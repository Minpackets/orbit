import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { validCosmetic } from "./progression.js";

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

function topHat(add) {
  const silk=standard(0x211d2a,{roughness:.61,metalness:.06});
  const edging=standard(0x403447,{roughness:.5});
  const ribbon=standard(0x722d46,{roughness:.48,metalness:.08});
  const gold=standard(0xcc9652,{roughness:.36,metalness:.4});
  const highlight=standard(0xffe0a2,{roughness:.31,metalness:.23});
  const glass=standard(0xa9d6f0,{transparent:true,opacity:.22,roughness:.16,depthWrite:false});
  const glare=standard(0xeaf6ff,{transparent:true,opacity:.62,roughness:.26,depthWrite:false});
  const zCenter=.092;
  const lathe=profile=>new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),36)
    .scale(1,1,.87).translate(0,0,zCenter);
  add(lathe([[.0,.368],[.357,.369],[.378,.391],[.374,.488],[.366,.611],[.373,.76],
    [.394,.905],[.416,1.005],[.415,1.033],[.395,1.051],[.349,1.058],[0,1.059]]),silk);

  // The curled brim lifts at the sides so its profile reads from behind.
  const brim=lathe([[0,.344],[.375,.344],[.513,.333],[.625,.338],[.667,.354],[.683,.374],
    [.677,.395],[.654,.410],[.614,.408],[.511,.384],[.381,.383],[0,.385]]);
  const vertices=brim.attributes.position;
  for (let i=0;i<vertices.count;i++) {
    const x=vertices.getX(i), z=vertices.getZ(i)-zCenter;
    vertices.setY(i,vertices.getY(i)+.055*(x/.68)**4-.024*(z/.59)**2);
  }
  brim.computeVertexNormals();
  add(brim,silk);
  const rim=loop(.663,.578,0).map(([x,z])=>[x,.385+.055*(x/.68)**4-.024*(z/.59)**2,z+zCenter]);
  add(tube(rim,.019,true),edging);
  add(lathe([[.375,.429],[.391,.432],[.39,.448],[.385,.536],[.377,.551],[.367,.549]]),ribbon);
  add(new THREE.TorusGeometry(.379,.009,6,32).rotateX(Math.PI/2).scale(1,1,.87).translate(0,.436,zCenter),gold);
  add(oval(.336,.49,-.101,.037,.056,.04),gold);
  add(oval(.361,.502,-.113,.016,.029,.017),highlight);

  const normal=new THREE.Vector3(.86,.42,-.28).normalize();
  const eye=new THREE.Vector3(.488,.192,-.218).addScaledVector(normal,.124);
  const rotation=new THREE.Quaternion().setFromUnitVectors(axis,normal);
  const mount=geometry=>geometry.applyQuaternion(rotation).translate(eye.x,eye.y,eye.z);
  add(mount(new THREE.TorusGeometry(.163,.025,8,32).scale(1.095,.93,1)),gold);
  add(mount(new THREE.TorusGeometry(.161,.008,6,32).scale(1.095,.93,1).translate(0,0,.024)),highlight);
  add(mount(oval(0,0,.017,.156,.132,.033)),glass);
  add(mount(tube([[-.082,.082,.048],[-.048,.101,.051],[-.014,.108,.048]],.008)),glare);
  add(mount(oval(.072,-.163,-.002,.023,.025,.019)),gold);

  const chain=new THREE.CatmullRomCurve3([
    [.648,.101,-.202],[.647,-.039,-.135],[.603,-.149,.059],[.543,-.137,.251],[.452,-.028,.475],
  ].map(point=>new THREE.Vector3(...point)));
  const along=new THREE.Vector3(0,1,0);
  for (let i=0;i<15;i++) {
    const t=i/14;
    const align=new THREE.Quaternion().setFromUnitVectors(along,chain.getTangentAt(t));
    add(new THREE.TorusGeometry(.023,.006,5,10).scale(.71,1.15,1).rotateY(i%2*Math.PI/2)
      .applyQuaternion(align).translate(...chain.getPointAt(t).toArray()),gold);
  }
}

function executive(add) {
  const felt=standard(0x343747,{roughness:.82});
  const ribbon=standard(0x1d1d2c,{roughness:.46});
  const shirt=standard(0xf3e8d4,{roughness:.87,side:THREE.DoubleSide});
  const tie=standard(0x9d2d57,{roughness:.47,side:THREE.DoubleSide});
  const gold=standard(0xe1ae68,{roughness:.43,metalness:.36});
  const profile=[[0,.343],[.49,.342],[.626,.318],[.658,.332],[.661,.365],[.624,.386],[.484,.409],
    [.467,.461],[.462,.562],[.441,.68],[.408,.748],[.342,.785],[.229,.817],[0,.817]];
  const hat=new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),36).scale(1,1,.89);
  const p=hat.attributes.position;
  for (let i=0;i<p.count;i++) {
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const dent=THREE.MathUtils.smoothstep(y,.62,.81)*Math.exp(-(x*x)*41)*.089;
    const tilt=(1-THREE.MathUtils.smoothstep(y,.39,.47))*(Math.abs(x)*.042+z*.061);
    p.setXYZ(i,x,y-dent+tilt,z+.095);
  }
  hat.computeVertexNormals();
  add(hat,felt);
  add(new THREE.LatheGeometry([[.467,.425],[.476,.431],[.468,.51],[.461,.521]]
    .map(([r,y])=>new THREE.Vector2(r,y)),36).scale(1,1,.89).translate(0,0,.095),ribbon);
  add(oval(.354,.476,-.190,.042,.026,.023),gold);

  const collar=loop(.535,.359,.354,.014);
  add(tube(collar,.032,true),shirt);
  for (const side of [-1,1]) {
    const points=new THREE.Shape();
    points.moveTo(-.165,.04);points.lineTo(.148,.112);points.lineTo(.062,-.174);points.lineTo(-.165,.04);
    add(new THREE.ShapeGeometry(points,4).rotateY(side*2.37).rotateX(-.25)
      .translate(side*.372,-.213,.259),shirt);
  }
  const drop=new THREE.Shape();
  drop.moveTo(-.046,.022);drop.quadraticCurveTo(-.072,-.125,-.088,-.313);
  drop.lineTo(-.003,-.399);drop.lineTo(.102,-.302);drop.quadraticCurveTo(.063,-.088,.048,.027);drop.closePath();
  add(new THREE.ShapeGeometry(drop,9).rotateZ(-.12).rotateY(2.24).rotateX(-.25).translate(.389,-.291,.111),tie);
  add(oval(.393,-.269,.119,.067,.056,.049),tie);
  add(new THREE.BoxGeometry(.123,.023,.027).rotateY(-.66).rotateZ(-.13).translate(.437,-.467,.12),gold);
}

function pharaoh(add) {
  const clothGold=standard(0xcf9944,{roughness:.68,side:THREE.DoubleSide});
  const gold=standard(0xeaba62,{metalness:.39,roughness:.44,side:THREE.DoubleSide});
  const lapis=standard(0x215d88,{roughness:.62,side:THREE.DoubleSide});
  const inlay=standard(0x2c9c9b,{metalness:.14,roughness:.32});
  const blueCloth=lapis.clone();
  const crossSection = [
    [-.48,.39,.31],[-.27,.58,.46],[.04,.66,.53],[.34,.61,.50],[.63,.42,.38],[.83,.20,.22],
  ];
  const steps = 18;
  for (let band=0;band<crossSection.length-1;band++) {
    const positions=[],indices=[];
    for (let j=0;j<=5;j++) {
      const t=j/5;
      const [z,radius,rise] = crossSection[band].map((value,i)=>THREE.MathUtils.lerp(value,crossSection[band+1][i],t));
      for (let i=0;i<=steps;i++) {
        const theta = (i/steps-.5)*Math.PI*1.2;
        positions.push(Math.sin(theta)*radius,.12+Math.cos(theta)*rise,z+.18*Math.abs(Math.sin(theta))**2);
        if (i<steps && j<5) {
          const a=j*(steps+1)+i, b=a+steps+1;
          indices.push(a,a+1,b,a+1,b+1,b);
        }
      }
    }
    const panel=new THREE.BufferGeometry();
    panel.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    panel.setIndex(indices);
    panel.computeVertexNormals();
    add(panel,band%2===0 ? blueCloth : clothGold);
  }
  for (const side of [-1,1]) {
    for (let band=0;band<6;band++) {
      const drape = new THREE.PlaneGeometry(1,1,8,3);
      const positions = drape.attributes.position, uv=drape.attributes.uv;
      for (let i=0;i<positions.count;i++) {
        const u=uv.getX(i), t=(band+1-uv.getY(i))/6;
        const bell=Math.sin(Math.PI*u);
        positions.setXYZ(i,side*(.49+.26*t+.14*bell),.31-.8*t-.095*bell,
          -.26+.17*t+u*(.53-.26*t));
      }
      drape.computeVertexNormals();
      add(drape,band%2===0 ? lapis : gold);
    }
    add(tube([[side*.35,.245,-.32],[side*.52,.19,-.13],[side*.624,-.04,.01],
      [side*.728,-.445,.06]],.037),gold);
  }
  add(tube([[-.48,.28,-.38],[-.34,.365,-.47],[0,.425,-.50],[.34,.365,-.47],[.48,.28,-.38]],.047),inlay);
  add(oval(0,.58,-.40,.128,.162,.045),gold);
  add(tube([[0,.446,-.511],[0,.518,-.487],[0,.61,-.463],[0,.70,-.493]],.044),gold);
  add(oval(0,.711,-.499,.054,.041,.062),inlay);
  add(oval(0,.465,-.507,.084,.043,.026),gold);
}

function spaceHelmet(add) {
  const ivory=standard(0xe5edf1,{roughness:.35,metalness:.22});
  const graphite=standard(0x33464f,{roughness:.56});
  const chrome=standard(0x8db7ca,{roughness:.31,metalness:.52});
  const lamp=new THREE.MeshBasicMaterial({color:0x91ffee,toneMapped:false});
  const visor=standard(0x86bad9,{roughness:.18,transparent:true,opacity:.15,depthWrite:false});
  const shine=new THREE.MeshBasicMaterial({color:0xa7e5ff,transparent:true,opacity:.59,depthWrite:false});
  const band = [
    [0,.56],[.11,.63],[.24,.68],[.46,.69],[.6,.59],[.64,.48],
  ];
  const shell = new THREE.LatheGeometry(band.map(([y,radius])=>new THREE.Vector2(radius,y)),32).rotateX(Math.PI/2);
  shell.scale(1,.90,1).translate(0,.082,-.01);
  add(shell,ivory);
  add(oval(0,.083,-.27,.686,.599,.697),visor);
  for (const z of [.035,.136,.52]) {
    const r=z>.5 ? .585 : .691;
    add(new THREE.TorusGeometry(r,z>.5?.031:.026,8,42).scale(1,.90,1).translate(0,.082,z),z>.1 ? graphite : chrome);
  }
  for (const side of [-1,1]) {
    add(new THREE.CylinderGeometry(.161,.181,.12,20).rotateZ(Math.PI/2).translate(side*.665,.13,.14),graphite);
    add(new THREE.CylinderGeometry(.12,.12,.077,20).rotateZ(Math.PI/2).translate(side*.744,.13,.14),ivory);
    add(new THREE.TorusGeometry(.086,.015,7,24).rotateY(Math.PI/2).translate(side*.786,.13,.14),lamp);
    add(oval(side*.355,-.399,-.13,.114,.031,.047),lamp);
  }
  add(tube([[-.48,.339,-.60],[-.31,.518,-.58],[-.095,.601,-.56],[.10,.587,-.56]],.013),shine);
  add(tube([[.366,.46,-.58],[.488,.332,-.62],[.529,.201,-.64]],.011),shine);
}

function reliquaryCrown(add) {
  const iron=standard(0x353139,{metalness:.33,roughness:.43});
  const brass=standard(0xf0b477,{metalness:.37,roughness:.35,emissive:0xba682f,emissiveIntensity:.17});
  const ember=standard(0xee5232,{roughness:.27,emissive:0xff320e,emissiveIntensity:.78});
  const band=[[.492,.344],[.531,.348],[.562,.386],[.558,.472],[.527,.502],[.497,.489],[.492,.344]];
  add(new THREE.LatheGeometry(band.map(point=>new THREE.Vector2(...point)),32).scale(1,1,.89).translate(0,0,.11),iron);
  for (const [radius,y] of [[.541,.376],[.550,.470]]) {
    add(new THREE.TorusGeometry(radius,.014,6,32).rotateX(Math.PI/2).scale(1,1,.89).translate(0,y,.11),brass);
  }

  const badge=new THREE.Shape();
  badge.moveTo(0,.216);
  badge.lineTo(.135,.119);
  badge.lineTo(.146,-.045);
  badge.lineTo(.077,-.133);
  badge.lineTo(-.077,-.133);
  badge.lineTo(-.146,-.045);
  badge.lineTo(-.135,.119);
  badge.closePath();
  const shape=new THREE.ExtrudeGeometry(badge,{depth:.038,bevelEnabled:true,bevelThickness:.012,bevelSize:.012,bevelSegments:1});
  const plate=mergeVertices(shape);
  shape.dispose();
  for (const [angle,size] of [[Math.PI,1],[0,.84],[-Math.PI/2,.73],[Math.PI/2,.73]]) {
    const mount=geometry=>geometry.scale(size,size,size).translate(0,.494,.478).rotateY(angle).translate(0,0,.11);
    add(mount(plate.clone()),brass);
    add(mount(plate.clone().scale(.81,.80,.40).translate(0,.007,.041)),iron);
    add(mount(plate.clone().scale(.78,.77,.35).translate(0,.007,-.025)),iron);
    add(mount(new THREE.BoxGeometry(.105,.105,.04).rotateZ(Math.PI/4).translate(0,.058,.068)),ember);
    add(mount(new THREE.BoxGeometry(.063,.063,.03).rotateZ(Math.PI/4).translate(0,.059,-.027)),ember);
    for (const side of [-1,1]) add(mount(oval(side*.073,-.047,.057,.018,.018,.015)),brass);
  }
  plate.dispose();
  for (let i=0;i<8;i++) {
    const angle=(i+.5)*Math.PI/4;
    add(oval(Math.sin(angle)*.548,.419,.11+Math.cos(angle)*.486,.023,.023,.023),brass);
  }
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
  if (id==="top-hat") topHat(add);
  if (id==="business-suit") executive(add);
  if (id==="pharaoh") pharaoh(add);
  if (id==="space-helmet") spaceHelmet(add);
  if (id==="reliquary-crown") reliquaryCrown(add);
  for (const [material,geometry] of parts) {
    const mesh=new THREE.Mesh(mergeGeometries(geometry),material);
    mesh.receiveShadow=true;
    if (id==="space-helmet" && material.transparent) mesh.renderOrder=material.isMeshBasicMaterial ? 2 : 1;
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
