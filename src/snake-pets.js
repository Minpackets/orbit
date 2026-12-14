import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { flipperGeometry, pupGeometry } from './seal-pups.js';
import { validPet } from './progression.js';

const templates=new Map();
const furMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.71});
const monocleGlass=new THREE.MeshBasicMaterial({color:0xc8eaff,transparent:true,opacity:.14,depthWrite:false});

function paint(geometry,tint) {
  const p=geometry.attributes.position;
  const colors=new Float32Array(p.count*3);
  for (let i=0;i<p.count;i++) tint(p.getX(i),p.getY(i),p.getZ(i)).toArray(colors,i*3);
  geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
  return geometry;
}

function solid(hex) {
  const tint=new THREE.Color(hex);
  return ()=>tint;
}

function oval(x,y,z,rx,ry,rz,tint,segments=18) {
  return paint(new THREE.SphereGeometry(1,segments,Math.round(segments*2/3)).scale(rx,ry,rz).translate(x,y,z),tint);
}

function curve(points,radius,segments=8) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(point=>new THREE.Vector3(...point))),segments,radius,6);
}

function merge(parts) {
  const geometry=mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return geometry;
}

function ear(side,inner) {
  const outline=new THREE.Shape();
  outline.moveTo(-.155,-.045);
  outline.quadraticCurveTo(-.123,.089,-.037,.194);
  outline.quadraticCurveTo(.022,.26,.074,.205);
  outline.quadraticCurveTo(.153,.103,.168,-.035);
  outline.quadraticCurveTo(.024,-.083,-.155,-.045);
  const shape=new THREE.ExtrudeGeometry(outline,{depth:inner ? .023 : .072,curveSegments:5,
    bevelEnabled:true,bevelSegments:2,bevelSize:inner ? .015 : .042,bevelThickness:.023});
  const geometry=mergeVertices(shape);
  shape.dispose();
  if (inner) geometry.scale(.65,.65,.65);
  geometry.rotateZ(-side*.36).rotateY(side*.22).translate(side*.253,.237,inner?-.121:-.077);
  return paint(geometry,solid(inner?0xe29890:0xb55e2d));
}

function kittenGeometry() {
  const ginger=new THREE.Color(0xea984d), stripes=new THREE.Color(0x9e4822);
  const cream=new THREE.Color(0xffe1b3), color=new THREE.Color();
  const tabby=(x,y,z)=>color.copy(ginger)
    .lerp(stripes,.69*(.5+.5*Math.cos(z*21+x*x*19+y*6))**5)
    .lerp(cream,Math.max(0,.54-y)*.88);
  const forehead=(x,y,z)=>color.copy(ginger).lerp(stripes,
    .58*(.5+.5*Math.cos(x*29+(y-.17)*10*(x>0?1:-1)))**6*THREE.MathUtils.smoothstep(y,.08,.3));
  const body=[
    oval(0,.35,.11,.328,.295,.52,tabby),
    oval(0,.384,-.26,.266,.29,.257,tabby),
    oval(0,.345,-.397,.177,.252,.156,solid(0xf4c894)),
  ];
  const face=[
    oval(0,.014,0,.356,.32,.304,forehead),
    oval(0,-.14,-.229,.178,.117,.148,solid(0xffdaaa)),
    oval(0,-.077,-.362,.067,.044,.037,solid(0xb66c63)),
    paint(curve([[0,-.107,-.379],[0,-.145,-.375],[.045,-.155,-.363]],.008),solid(0x673d31)),
    paint(curve([[0,-.143,-.375],[-.034,-.157,-.364],[-.052,-.145,-.359]],.008),solid(0x673d31)),
  ];
  for (const side of [-1,1]) {
    body.push(
      oval(side*.179,.139,-.333,.09,.135,.158,tabby),
      oval(side*.174,.054,-.438,.102,.064,.137,solid(0xffddb4)),
      oval(side*.22,.211,.354,.154,.188,.253,tabby),
      oval(side*.21,.053,.244,.121,.064,.161,solid(0xf6c58d)),
    );
    face.push(ear(side,false),ear(side,true),
      oval(side*.127,-.097,-.263,.128,.095,.108,solid(0xffe3bb)),
      oval(side*.159,.071,-.254,.106,.107,.062,solid(0x814920)),
      oval(side*.159,.077,-.296,.088,.088,.04,solid(0x9fbf72)),
      oval(side*.159,.073,-.328,.028,.068,.021,solid(0x192b22)),
      oval(side*.133,.112,-.34,.023,.021,.014,solid(0xfff7e8)),
    );
    for (let i=0;i<2;i++) {
      const y=-.095-i*.035;
      face.push(paint(curve([[side*.189,y,-.321],[side*.284,y+.009,-.335],
        [side*(.438-i*.023),y+.026-i*.06,-.307]],.008),solid(0xffd1a0)));
    }
  }
  const tailCurve=new THREE.CatmullRomCurve3([
    [0,0,0],[.017,.025,.22],[.12,.058,.44],[.24,.21,.56],[.21,.38,.51],[.093,.43,.413],
  ].map(point=>new THREE.Vector3(...point)));
  const tail=new THREE.TubeGeometry(tailCurve,22,.094,9);
  const p=tail.attributes.position, uv=tail.attributes.uv;
  const center=new THREE.Vector3(), vertex=new THREE.Vector3();
  const colors=new Float32Array(p.count*3);
  for (let i=0;i<p.count;i++) {
    const t=uv.getX(i);
    tailCurve.getPointAt(t,center);
    vertex.fromBufferAttribute(p,i).lerp(center,t**4*.86);
    p.setXYZ(i,vertex.x,vertex.y,vertex.z);
    color.copy(ginger).lerp(stripes,.55*(.5+.5*Math.cos(t*45))**4)
      .lerp(cream,THREE.MathUtils.smoothstep(t,.77,.96)).toArray(colors,i*3);
  }
  tail.setAttribute('color',new THREE.BufferAttribute(colors,3));
  tail.computeVertexNormals();
  return {body:merge(body),head:merge(face),tail};
}

function sealRig(root,mesh) {
  root.scale.setScalar(.40);
  const flippers=[-1,1].map(side=>{
    const front=mesh('flipper'), back=mesh('flipper');
    front.position.set(side*.42,.205,-.28);
    front.rotation.y=side*1.14;
    back.position.set(side*.105,.19,.92);
    back.rotation.y=side*.48;
    back.scale.set(.8,.7,.81);
    return {side,front,back};
  });
  return (time,cheer,motion)=>{
    for (const {side,front,back} of flippers) {
      front.rotation.z=motion ? side*(.18*Math.sin(time*5.4+side*.36)+.72*cheer) : .06*side;
      front.rotation.x=motion ? .17*Math.sin(time*4.8)+.53*cheer : 0;
      back.rotation.x=motion ? .23*Math.sin(time*6.1-side*.4) : 0;
    }
    root.position.y=.04+(motion ? .018*Math.sin(time*4)+.17*cheer : 0);
    root.rotation.set(motion ? .064*Math.sin(time*4.8)-.16*cheer : 0,
      motion ? .13*Math.sin(time*1.95) : 0,motion ? .07*Math.sin(time*3.8) : 0);
  };
}

function kittenRig(root,mesh) {
  root.scale.setScalar(.54);
  const head=mesh('head'), tail=mesh('tail');
  head.position.set(0,.60,-.33);
  tail.position.set(0,.31,.51);
  return (time,cheer,motion)=>{
    head.rotation.set(motion ? .083*Math.sin(time*4.1)-.18*cheer : 0,
      motion ? .32*Math.sin(time*1.7) : 0,motion ? .09*Math.sin(time*2.4) : 0);
    tail.rotation.set(motion ? -.103*Math.sin(time*3.3)-.42*cheer : 0,
      motion ? .76*Math.sin(time*4.0) : .25, motion ? .13*Math.sin(time*3.6) : 0);
    root.position.y=.009+(motion ? .015*Math.sin(time*4.1)+.21*cheer : 0);
    root.rotation.set(motion ? -.13*cheer : 0,0,motion ? .07*Math.sin(time*3.2) : 0);
  };
}

function octopusArm(length) {
  const path=new THREE.CatmullRomCurve3([
    [0,.116,.13],[.012,.062,.30*length],[.057,.059,.51*length],
    [.10,.102,.68*length],[.135,.207,.72*length],[.113,.25,.65*length],
  ].map(point=>new THREE.Vector3(...point)));
  const top=new THREE.Color(0x6f78ce), bottom=new THREE.Color(0xc498d3), color=new THREE.Color();
  const arm=new THREE.TubeGeometry(path,20,.115,10);
  const p=arm.attributes.position, uv=arm.attributes.uv;
  const center=new THREE.Vector3(), point=new THREE.Vector3();
  const colors=new Float32Array(p.count*3);
  for (let i=0;i<p.count;i++) {
    const t=uv.getX(i);
    path.getPointAt(t,center);
    point.fromBufferAttribute(p,i).lerp(center,t**1.3*.97);
    p.setXYZ(i,point.x,point.y,point.z);
    const underside=1-THREE.MathUtils.smoothstep(point.y-center.y,-.092,.026);
    color.copy(top).lerp(bottom,underside*.7).toArray(colors,i*3);
  }
  arm.setAttribute('color',new THREE.BufferAttribute(colors,3));
  arm.computeVertexNormals();
  const parts=[arm];
  for (const t of [.35,.49,.64,.79]) {
    path.getPointAt(t,center);
    const r=.045*(1-t*.71);
    const y=center.y-.112*(1-t**1.3*.97);
    const cup=new THREE.TorusGeometry(r,r*.24,5,9).rotateX(Math.PI/2).translate(center.x,y,center.z);
    parts.push(paint(cup,solid(0xf0b8df)));
  }
  return merge(parts);
}

function octopusGeometry() {
  const base=new THREE.Color(0x6866c7), top=new THREE.Color(0x9ca9ee), cheeks=new THREE.Color(0xe4b7df);
  const color=new THREE.Color();
  const mantle=(x,y,z)=>color.copy(base).lerp(top,THREE.MathUtils.smoothstep(y,.19,.74))
    .lerp(cheeks,(1-THREE.MathUtils.smoothstep(y,.18,.42))*THREE.MathUtils.smoothstep(-z,.12,.44)*.66)
    .multiplyScalar(.94+.10*Math.sin(x*27+z*12)**2*Math.sin(y*19-z*32)**2);
  const parts=[oval(0,.404,.01,.36,.342,.364,mantle),oval(0,.253,-.122,.303,.198,.267,mantle),
    paint(curve([[-.065,.261,-.371],[0,.235,-.397],[.065,.261,-.371]],.012),solid(0x513869)),
  ];
  for (const side of [-1,1]) {
    parts.push(oval(side*.158,.411,-.286,.103,.121,.071,solid(0xf4e9f9)),
      oval(side*.159,.413,-.344,.066,.086,.036,solid(0x553f82),14),
      oval(side*.151,.412,-.371,.040,.062,.025,solid(0x222142),12),
      oval(side*.137,.447,-.392,.019,.021,.009,solid(0xfdf5fe),9),
      oval(side*.216,.291,-.302,.055,.027,.018,solid(0xe789bf),10));
    for (let i=0;i<3;i++) {
      const x=side*(.18+i*.048), y=.62-i*.055, z=.01+i*.057;
      parts.push(oval(x,y,z,.041-i*.007,.025-i*.003,.052-i*.007,solid(0xb2bcf4),10));
    }
  }
  const resting=Array.from({length:8},(_,i)=>i).filter(i=>i!==3 && i!==5)
    .map(i=>octopusArm(.77+.12*Math.sin(i*1.57)**2).rotateY(i*Math.PI/4));
  return {body:merge(parts),arms:merge(resting),reachingArm:octopusArm(1.12)};
}

function octopusRig(root,mesh,body) {
  root.scale.setScalar(.59);
  mesh('arms');
  const arms=[3,5].map(i=>({arm:mesh('reachingArm'),angle:i*Math.PI/4}));
  return (time,cheer,motion)=>{
    for (const {arm,angle} of arms) {
      const sway=motion ? Math.sin(time*4.5+angle) : 0;
      arm.rotation.set(-.075+sway*.09-cheer*.68,angle+sway*.16,0,'YXZ');
    }
    const breath=motion ? .045*Math.sin(time*3.3) : 0;
    body.scale.set(1-breath*.4,1+breath+cheer*.085,1-breath*.4);
    root.rotation.y=motion ? .235*Math.sin(time*2.15) : -.09;
  };
}

function batEar(side,inner) {
  const shape=new THREE.Shape();
  shape.moveTo(-.12,-.08);
  shape.quadraticCurveTo(-.19,.105,-.123,.285);
  shape.quadraticCurveTo(-.077,.429,-.022,.352);
  shape.quadraticCurveTo(.116,.205,.134,.011);
  shape.quadraticCurveTo(.088,-.100,-.12,-.08);
  const shell=new THREE.ExtrudeGeometry(shape,{depth:.045,curveSegments:6,bevelEnabled:true,
    bevelSize:inner ? .017 : .042,bevelThickness:.035,bevelSegments:3});
  const geometry=mergeVertices(shell);
  shell.dispose();
  if (inner) geometry.scale(.67,.70,.45);
  geometry.rotateZ(-side*.49).rotateY(side*.19).translate(side*.235,.233,inner ? -.162 : -.12);
  return paint(geometry,solid(inner ? 0xde98b5 : 0x565077));
}

function batWing(darkHex=0x65476e,lightHex=0xc18eae,ribHex=0x8f6c94) {
  const shape=new THREE.Shape();
  shape.moveTo(0,.079);
  shape.quadraticCurveTo(.23,.12,.35,.227);
  shape.quadraticCurveTo(.54,.375,.818,.278);
  shape.quadraticCurveTo(.79,.051,.675,-.143);
  shape.quadraticCurveTo(.576,-.037,.445,-.272);
  shape.quadraticCurveTo(.31,-.167,.205,-.336);
  shape.quadraticCurveTo(.103,-.255,0,-.122);
  shape.closePath();
  const membrane=new THREE.ExtrudeGeometry(shape,{depth:.026,curveSegments:7,bevelEnabled:true,
    bevelSize:.018,bevelThickness:.015,bevelSegments:2});
  const geometry=mergeVertices(membrane);
  membrane.dispose();
  const pigment=new THREE.Color(darkHex), accent=new THREE.Color(lightHex), color=new THREE.Color();
  const wing=[paint(geometry,(x,y)=>color.copy(pigment).lerp(accent,
    THREE.MathUtils.clamp(.27+x*.44+Math.sin(x*16+y*13)*.085,0,.85)))];
  for (const [x,y] of [[.811,.268],[.67,-.126],[.447,-.247],[.208,-.303]]) {
    wing.push(paint(curve([[.019,.053,-.014],[.24,.13,-.017],[x,y,-.011]],.017),solid(ribHex)));
  }
  return merge(wing);
}

function batGeometry() {
  const dusk=new THREE.Color(0x514c72), down=new THREE.Color(0xaca6ca), color=new THREE.Color();
  const fur=(x,y,z)=>color.copy(dusk).lerp(down,
    THREE.MathUtils.smoothstep(-z,.11,.41)*.69+.09*Math.sin(y*27-x*19)**2);
  const body=[oval(0,.309,.079,.287,.292,.356,fur),oval(0,.35,-.17,.226,.238,.176,solid(0xa8a0c9))];
  const face=[oval(0,.024,-.017,.308,.273,.247,fur),
    oval(0,-.074,-.235,.158,.105,.103,solid(0xd0b7d3)),
    oval(0,-.052,-.330,.061,.037,.028,solid(0x633953)),
    paint(curve([[-.058,-.116,-.309],[0,-.139,-.333],[.058,-.116,-.309]],.010),solid(0x603952)),
  ];
  for (const side of [-1,1]) {
    body.push(oval(side*.137,.048,-.178,.111,.067,.158,solid(0x705777)));
    face.push(batEar(side,false),batEar(side,true),
      oval(side*.139,.064,-.218,.097,.105,.071,solid(0x3b3450)),
      oval(side*.139,.066,-.272,.071,.082,.037,solid(0xe8ab6e)),
      oval(side*.137,.067,-.300,.044,.063,.022,solid(0x2a2135)),
      oval(side*.118,.105,-.320,.019,.019,.010,solid(0xffefe6)),
      oval(side*.043,-.135,-.335,.015,.034,.014,solid(0xffeee2)));
  }
  return {body:merge(body),head:merge(face),wing:batWing()};
}

function batRig(root,mesh) {
  root.scale.setScalar(.54);
  const head=mesh('head');
  head.position.set(0,.57,-.151);
  const wings=[-1,1].map(side=>{
    const wing=mesh('wing');
    wing.position.set(side*.193,.439,.026);
    wing.scale.x=side;
    return {side,wing};
  });
  return (time,cheer,motion)=>{
    const flap=motion ? .065*Math.sin(time*4.3)+Math.max(0,Math.sin(time*2.35))**7*Math.sin(time*16)*.37 : 0;
    for (const {side,wing} of wings) {
      wing.rotation.set(.125,side*(.59-flap*.32),side*(-.39+flap+cheer*.87),'YXZ');
    }
    head.rotation.set(motion ? .11*Math.sin(time*3.5)-.19*cheer : 0,
      motion ? .24*Math.sin(time*1.65) : -.14,motion ? .071*Math.sin(time*2.6) : 0);
    root.position.y=.008+(motion ? Math.max(0,flap)*.05+cheer*.14 : 0);
  };
}

function owlGeometry() {
  const brown=new THREE.Color(0x79543b), down=new THREE.Color(0xdfbc91), fleck=new THREE.Color(0xb17849);
  const color=new THREE.Color();
  const feathers=(x,y,z)=>color.copy(brown).lerp(down,
    .8*THREE.MathUtils.smoothstep(-z,-.04,.41)).lerp(fleck,
      .43*(.5+.5*Math.cos(z*19+x*19+y*15))**6);
  const body=[oval(0,.351,.098,.313,.326,.36,feathers),oval(0,.325,-.128,.233,.255,.196,feathers)];
  const face=[oval(0,.025,0,.365,.313,.288,feathers)];
  for (const side of [-1,1]) {
    body.push(oval(side*.152,.052,-.18,.106,.056,.122,solid(0x9a6a49),12));
    for (let toe=0;toe<3;toe++) body.push(oval(side*.154+(toe-1)*.056,.041,-.261,.027,.027,.092,solid(0xd0a15e),9));
    face.push(oval(side*.128,.005,-.192,.195,.196,.117,solid(0xe9cda8)),
      oval(side*.154,.034,-.277,.128,.126,.043,solid(0xab784f)),
      oval(side*.154,.035,-.306,.107,.108,.045,solid(0xf6b94a)),
      oval(side*.155,.034,-.343,.069,.075,.024,solid(0x28212d)),
      oval(side*.134,.068,-.366,.022,.023,.01,solid(0xfff5db),10),
      oval(side*.227,.216,-.046,.098,.079,.079,feathers));
  }
  face.push(paint(new THREE.ConeGeometry(.062,.131,10).rotateX(-2.3).translate(0,-.111,-.326),solid(0xc48c49)));
  const wing=[oval(.091,-.059,.127,.117,.213,.273,feathers),
    ...[0,1,2].map(i=>oval(.143,-.077-i*.052,.236+i*.038,.072,.073,.205-i*.016,feathers,12))];
  return {body:merge(body),head:merge(face),wing:merge(wing)};
}

function owlRig(root,mesh) {
  root.scale.setScalar(.56);
  const head=mesh('head');
  head.position.set(0,.562,-.20);
  const wings=[-1,1].map(side=>{
    const wing=mesh('wing');
    wing.position.set(side*.224,.414,.073);
    wing.scale.x=side;
    return {wing,side};
  });
  return (time,cheer,motion)=>{
    head.rotation.set(motion ? .078*Math.sin(time*3.4)-.2*cheer : 0,
      motion ? .43*Math.sin(time*1.31) : -.15,motion ? .12*Math.sin(time*2.15) : 0);
    for (const {wing,side} of wings) {
      wing.rotation.z=side*(.07+(motion ? .06*Math.sin(time*5.7)+cheer*.98 : 0));
    }
    root.position.y=.006+(motion ? cheer*.16+.008*Math.sin(time*3.2) : 0);
  };
}

function ibisGeometry() {
  const ivory=solid(0xf1e5cf), soft=solid(0xd8d5ce), tip=solid(0x34424a),
    beak=solid(0x3e424a), face=solid(0x776e71), pink=solid(0xb47770);
  const body=[oval(0,.37,.14,.252,.244,.41,ivory),oval(0,.30,-.05,.234,.20,.244,soft)];
  for (const side of [-1,1]) {
    body.push(paint(curve([[side*.115,.265,.08],[side*.139,.141,.116],[side*.132,.055,.032]],.029),pink));
    for (let i=0;i<3;i++) {
      body.push(oval(side*.132+(i-1)*.038,.034,-.034,.019,.018,.098,pink,10));
    }
    body.push(oval(side*.095,.356,.486,.109,.085,.27,tip,14));
  }
  const head=[
    paint(curve([[0,-.37,.235],[0,-.28,.114],[0,-.15,.084],[0,-.077,.031],[0,0,0]],.102,12),ivory),
    oval(0,0,0,.144,.142,.177,ivory),
    oval(0,-.011,-.116,.123,.106,.069,face),
    oval(0,-.017,-.18,.084,.056,.119,beak),
  ];
  const bill = new THREE.SplineCurve([[0,0],[.09,-.014],[.216,-.065],[.30,-.137],[.343,-.207]]
    .map(([z,y])=>new THREE.Vector2(z,y)));
  const curvePath = new THREE.CatmullRomCurve3(bill.getPoints(12).map(({x,y})=>new THREE.Vector3(0,y-.018,-x-.214)));
  const billGeometry = new THREE.TubeGeometry(curvePath,16,.061,8);
  const positions = billGeometry.attributes.position;
  const sample = new THREE.Vector3();
  for (let ring=0;ring<=16;ring++) {
    const t=ring/16;
    curvePath.getPointAt(t,sample);
    const taper = 1-.96*t**.84;
    for (let i=0;i<=8;i++) {
      const at=ring*9+i;
      positions.setXYZ(at,positions.getX(at)*taper,sample.y+(positions.getY(at)-sample.y)*taper,
        sample.z+(positions.getZ(at)-sample.z)*taper);
    }
  }
  billGeometry.computeVertexNormals();
  head.push(paint(billGeometry,beak));
  for (const side of [-1,1]) {
    head.push(oval(side*.106,.027,-.089,.043,.051,.048,face),
      oval(side*.137,.031,-.095,.025,.034,.027,solid(0xca885a)),
      oval(side*.151,.031,-.10,.016,.023,.018,solid(0x1c2029)),
      oval(side*.16,.045,-.113,.008,.009,.009,solid(0xffead8),9));
  }
  const wing=[oval(.071,-.037,.127,.115,.161,.295,ivory)];
  for (let i=0;i<4;i++) {
    wing.push(oval(.092,-.087-i*.031,.289+i*.012,.054,.053,.183-i*.025,tip,12));
  }
  return {body:merge(body),head:merge(head),wing:merge(wing)};
}

function ibisRig(root,mesh) {
  root.scale.setScalar(.62);
  const head=mesh('head');
  head.position.set(0,.883,-.212);
  const wings=[-1,1].map(side=>{
    const wing=mesh('wing');
    wing.position.set(side*.141,.403,.034);
    wing.scale.x=side;
    return {wing,side};
  });
  return (time,cheer,motion)=>{
    head.rotation.set(motion ? .08*Math.sin(time*4)-.26*cheer : 0,
      motion ? .23*Math.sin(time*2.1) : -.12,motion ? .08*Math.cos(time*2.45) : 0);
    for (const {wing,side} of wings) {
      wing.rotation.z=side*(.05+(motion ? .09*Math.sin(time*6.3)+cheer*.86 : 0));
    }
    root.position.y=.004+(motion ? cheer*.13+.014*Math.sin(time*4) : 0);
  };
}

function alienGeometry() {
  const fuchsia=new THREE.Color(0xae72e7), mauve=new THREE.Color(0x7246b1), lavender=new THREE.Color(0xdeaeff);
  const tint=new THREE.Color();
  const skin=(x,y,z)=>tint.copy(mauve).lerp(fuchsia,THREE.MathUtils.smoothstep(y,.05,.72))
    .lerp(lavender,.36*THREE.MathUtils.smoothstep(-z,.06,.34)+.18*THREE.MathUtils.smoothstep(y,.62,.83));
  const body=[oval(0,.27,.066,.235,.252,.236,skin),oval(0,.251,-.082,.162,.173,.137,solid(0xdba3e4))];
  const head=[oval(0,.012,0,.341,.276,.291,skin)];
  const eye=solid(0x201b38), shadow=solid(0x8751be), cheek=solid(0xe88dc6);
  for (const side of [-1,1]) {
    body.push(oval(side*.164,.075,-.113,.103,.07,.139,solid(0x9b68d0),14),
      oval(side*.219,.274,-.023,.088,.137,.086,skin,14));
    head.push(oval(side*.154,.025,-.223,.152,.157,.080,shadow),
      oval(side*.150,.035,-.256,.122,.133,.071,eye),
      oval(side*.125,.075,-.313,.048,.052,.020,solid(0xf2f3ff),12),
      oval(side*.195,-.014,-.313,.020,.022,.014,solid(0xadcef7),10),
      oval(side*.232,-.116,-.181,.054,.036,.028,cheek,12));
  }
  head.push(paint(curve([[-.071,-.103,-.268],[0,-.142,-.273],[.068,-.103,-.268]],.013),solid(0x5a346d)));
  const antenna=merge([
    paint(curve([[0,0,0],[.018,.123,.024],[.055,.237,.064],[.076,.315,.039]],.025),solid(0xbf8ee5)),
    oval(.076,.317,.039,.074,.070,.071,solid(0x92efd6),16),
    oval(.074,.343,.001,.03,.025,.012,solid(0xe3fff2),11),
  ]);
  return {body:merge(body),head:merge(head),antenna};
}

function alienRig(root,mesh) {
  root.scale.setScalar(.64);
  const head=mesh('head');
  head.position.set(0,.579,-.17);
  const antennae=[-1,1].map(side=>{
    const antenna=mesh('antenna');
    antenna.removeFromParent();
    head.add(antenna);
    antenna.position.set(side*.17,.206,.061);
    antenna.scale.x=side;
    return {antenna,side};
  });
  return (time,cheer,motion)=>{
    head.rotation.set(motion ? .087*Math.sin(time*2.7)-.19*cheer : 0,
      motion ? .24*Math.cos(time*1.55) : -.13,motion ? .12*Math.sin(time*2.1) : 0);
    for (const {antenna,side} of antennae)
      antenna.rotation.z=side*(motion ? .17*Math.sin(time*5.7+side*.9)-.44*cheer : -.09);
    root.position.y=.008+(motion ? cheer*.16+.019*(1+Math.sin(time*3.8)) : 0);
  };
}

function cthulhuTentacles(lift) {
  const dusk=new THREE.Color(0x286b64), seafoam=new THREE.Color(0x88c9af), tint=new THREE.Color();
  const arms=[];
  for (let i=-2;i<=2;i++) {
    const x=i*.093, reach=.34+.071*(2-Math.abs(i)), curl=Math.sin(i*1.8)*.09;
    const kick=lift*(.075+.026*Math.cos(i*1.55));
    const path=new THREE.CatmullRomCurve3([
      [x,-.115,-.206],[x*1.08,-.177,-.314],
      [x*1.20,-reach*.7,-.371-kick*.34],
      [x*1.36+curl*.47,-reach,-.385-kick*.8],
      [x*1.52+curl,-reach+.045+kick*.66,-.452-kick],
    ].map(point=>new THREE.Vector3(...point)));
    const tube=new THREE.TubeGeometry(path,13,.065,7);
    const {position,uv}=tube.attributes, point=new THREE.Vector3(), center=new THREE.Vector3();
    for (let vertex=0;vertex<position.count;vertex++) {
      const t=uv.getX(vertex);
      path.getPointAt(t,center);
      point.fromBufferAttribute(position,vertex).lerp(center,.90*t**1.32);
      position.setXYZ(vertex,point.x,point.y,point.z);
    }
    tube.computeVertexNormals();
    arms.push(paint(tube,(x,y,z)=>tint.copy(dusk).lerp(seafoam,
      THREE.MathUtils.clamp(.22+.46*THREE.MathUtils.smoothstep(-z,.28,.47)+.10*Math.sin(73*y+24*x),0,1))));
  }
  return merge(arms);
}

function cthulhuGeometry() {
  const deep=new THREE.Color(0x154e52), jade=new THREE.Color(0x5caa91), mint=new THREE.Color(0x9cd9a9);
  const tint=new THREE.Color(), {smoothstep}=THREE.MathUtils;
  const skin=(x,y,z)=>tint.copy(deep).lerp(jade,smoothstep(y,-.28,.29)*.83+.12*smoothstep(-z,.05,.30))
    .lerp(mint,.18*smoothstep(-z,.14,.33)).multiplyScalar(.95+.07*Math.sin(42*x+18*z)**2);
  const flanks=solid(0x468977), soft=solid(0x8bb892);
  const body=[oval(0,.275,.052,.238,.244,.229,skin),
    oval(0,.252,-.091,.167,.183,.126,soft)];
  const head=[oval(0,.021,.028,.344,.298,.309,skin,22),
    oval(0,-.101,-.094,.274,.197,.235,skin,20)];
  for (const side of [-1,1]) {
    body.push(oval(side*.166,.065,-.109,.105,.058,.145,flanks,14),
      oval(side*.188,.183,-.101,.077,.105,.097,skin,14));
    head.push(oval(side*.148,.038,-.248,.132,.132,.082,solid(0x244249),16),
      oval(side*.143,.039,-.299,.086,.091,.040,solid(0xedaa64),16),
      oval(side*.144,.038,-.325,.053,.067,.026,solid(0x211a2c),14),
      oval(side*.119,.072,-.348,.021,.023,.010,solid(0xfff4d5),10),
      oval(side*.244,-.062,-.171,.068,.037,.032,solid(0xc18b84),12),
      oval(side*.270,.171,.080,.064,.105,.124,flanks,14));
    for (let i=0;i<3;i++) head.push(oval(side*(.19+i*.038),.222-i*.049,-.143+i*.018,
      .027,.017,.022,soft,10));
  }
  const tentacles=cthulhuTentacles(0), lifted=cthulhuTentacles(1);
  tentacles.morphAttributes.position=[lifted.attributes.position];
  tentacles.morphAttributes.normal=[lifted.attributes.normal];
  lifted.dispose();
  return {body:merge(body),head:merge(head),tentacles,
    wing:batWing(0x214e57,0xad7485,0x6eaa9b).scale(.79,.74,.85)};
}

function cthulhuRig(root,mesh) {
  root.scale.setScalar(.60);
  const head=mesh('head');
  head.position.set(0,.584,-.131);
  const tentacles=mesh('tentacles');
  head.add(tentacles);
  const wings=[-1,1].map(side=>{
    const wing=mesh('wing');
    wing.position.set(side*.179,.402,.139);
    wing.scale.x=side;
    return {side,wing};
  });
  return (time,cheer,motion)=>{
    const flutter=motion ? .082*Math.sin(time*5.2)+.12*Math.sin(time*3.1)**8*Math.sin(time*18) : 0;
    for (const {side,wing} of wings) {
      wing.rotation.set(.19,side*(.42-flutter*.31),side*(-.16+flutter+cheer*.81),'YXZ');
    }
    head.rotation.set(motion ? .056*Math.sin(time*3.3)-cheer*.21 : 0,
      motion ? -.11+.25*Math.sin(time*1.8) : -.18, motion ? .054*Math.sin(time*2.5) : 0);
    tentacles.morphTargetInfluences[0]=motion ? .38+.33*Math.sin(time*4.1)+.28*cheer : .16;
    root.position.y=.008+(motion ? cheer*.116+.015*(1+Math.sin(time*3.2)) : 0);
  };
}

function penguinGeometry() {
  const {smoothstep}=THREE.MathUtils;
  const navy=new THREE.Color(0x182639), blue=new THREE.Color(0x3d5878);
  const pearl=new THREE.Color(0xfff1da), shade=new THREE.Color(0xc8d7e3);
  const tint=new THREE.Color(), down=new THREE.Color();
  const plumage=(x,y,z,white)=>{
    const edge=smoothstep(y+z*.6,.14,.81)*.76;
    return tint.copy(navy).lerp(blue,edge).lerp(down.copy(shade).lerp(pearl,smoothstep(y,.10,.60)),white);
  };
  const bib=(x,y,z)=>plumage(x,y,z,smoothstep(-z,.065,.236)*(1-.27*smoothstep(Math.abs(x),.18,.29)));
  const mask=(x,y,z)=>{
    const cheeks=Math.hypot((Math.abs(x)-.104)/.156,(y+.059)/.185);
    return plumage(x,y+.42,z,smoothstep(-z,.05,.18)*(1-smoothstep(cheeks,.77,1.06)));
  };
  const amber=new THREE.Color(0xcc642d), sunshine=new THREE.Color(0xffbd61);
  const beakPaint=(_x,y)=>tint.copy(amber).lerp(sunshine,smoothstep(y,-.14,-.015));
  const lathe=profile=>new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),24);
  const body=[oval(0,.337,.028,.311,.319,.275,bib,24),
    oval(0,.137,.276,.121,.066,.169,solid(0x24364d),12)];
  const head=[oval(0,.003,-.01,.285,.247,.251,mask,24),
    paint(lathe([[0,.0],[.064,.0],[.088,.028],[.085,.049],[.064,.095],[.029,.137],[0,.149]])
      .rotateX(-Math.PI/2).scale(1,.64,1).translate(0,-.074,-.229),beakPaint),
  ];
  for (const side of [-1,1]) {
    const foot=new THREE.SphereGeometry(1,16,10).scale(.109,.051,.149).translate(side*.121,.051,-.164);
    const p=foot.attributes.position;
    for (let i=0;i<p.count;i++) {
      const toe=.5+.5*Math.cos((p.getX(i)-side*.121)*Math.PI*32);
      p.setZ(i,p.getZ(i)-toe*.022*smoothstep(-p.getZ(i),.19,.29));
    }
    foot.computeVertexNormals();
    body.push(paint(foot,(_x,y)=>tint.copy(amber).lerp(sunshine,smoothstep(y,.023,.089))));
    head.push(oval(side*.115,.019,-.236,.057,.069,.032,solid(0x524651),12),
      oval(side*.115,.025,-.259,.040,.057,.024,solid(0x151829),14),
      oval(side*.102,.050,-.279,.013,.015,.008,solid(0xfff3de),10));
  }
  head.push(paint(curve([[-.050,-.093,-.320],[0,-.102,-.368],[.050,-.093,-.320]],.005),solid(0xa3472c)));

  // The curled brim, crown and band share the head mesh.
  const silk=new THREE.Color(0x25243d), highlight=new THREE.Color(0x535272);
  const satin=(_x,y,z)=>tint.copy(silk).lerp(highlight,smoothstep(-z+.28*y,-.18,.31)*.73);
  const gold=solid(0xdca759), brightGold=solid(0xffd995);
  const hat=[paint(lathe([[0,.193],[.185,.193],[.253,.169],[.331,.171],[.359,.186],[.37,.206],
    [.361,.226],[.332,.234],[.277,.224],[.208,.225],[.205,.295],[.217,.386],[.233,.449],
    [.226,.466],[.195,.472],[.10,.473],[0,.470]]),satin),
    paint(lathe([[.209,.229],[.217,.233],[.213,.274],[.209,.285]]),solid(0x91455e)),
    paint(new THREE.TorusGeometry(.213,.006,5,24).rotateX(Math.PI/2).translate(0,.241,0),gold),
    oval(.112,.257,-.184,.033,.029,.012,brightGold,12),
  ];
  head.push(...hat.map(part=>part.rotateZ(-.12).translate(-.026,.036,.024)));

  const normal=new THREE.Vector3(.31,.048,-.95).normalize();
  const angle=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),normal);
  const eye=new THREE.Vector3(.119,.025,-.285);
  const mount=part=>part.applyQuaternion(angle).translate(eye.x,eye.y,eye.z);
  head.push(paint(mount(new THREE.TorusGeometry(.092,.011,7,26)),gold),
    paint(mount(curve([[-.061,.060,.010],[-.026,.087,.011],[.011,.089,.010]],.005)),brightGold),
    paint(mount(curve([[-.043,.046,.008],[-.027,.061,.009],[-.007,.074,.008]],.004)),solid(0xe9f3ed)),
    paint(curve([[.183,-.048,-.268],[.216,-.13,-.237],[.269,-.119,-.113],[.262,-.060,-.061]],.007),gold),
    oval(.183,-.050,-.267,.016,.018,.013,brightGold,10));

  const flipper=new THREE.SphereGeometry(1,14,12);
  const p=flipper.attributes.position;
  for (let i=0;i<p.count;i++) {
    const t=(1-p.getY(i))/2;
    p.setXYZ(i,.03+.122*t+p.getX(i)*(.094-.051*t),
      -.364*t,.218*t+p.getZ(i)*(.149-.052*t));
  }
  flipper.computeVertexNormals();
  paint(flipper,(x,y,z)=>plumage(x,y+.61,z,smoothstep(-z,.062,.12)*.22));
  return {body:merge(body),head:merge(head),flipper,
    lens:mount(new THREE.CircleGeometry(.084,22).translate(0,0,.007))};
}

function penguinRig(root,mesh,body) {
  root.scale.setScalar(.49);
  const head=mesh('head');
  head.position.set(0,.644,-.082);
  const lens=mesh('lens',monocleGlass);
  lens.receiveShadow=false;
  head.add(lens);
  const flippers=[-1,1].map(side=>{
    const flipper=mesh('flipper');
    flipper.position.set(side*.213,.491,.027);
    flipper.scale.x=side;
    return {flipper,side};
  });
  return (time,cheer,motion)=>{
    const rock=motion ? Math.sin(time*4.6) : 0;
    for (const {flipper,side} of flippers) {
      const wave=motion ? .14*Math.sin(time*5.2+side*.74)+cheer*.76 : 0;
      flipper.rotation.set(.10-wave*.26,side*.11,side*(.14+wave));
    }
    head.rotation.set(motion ? .048*Math.sin(time*3.2)-cheer*.15 : 0,
      motion ? -.12+.23*Math.sin(time*1.62) : -.20,.059*rock);
    body.scale.y=1+(motion ? .018*Math.sin(time*4.6+.8) : 0);
    root.rotation.set(-.11*cheer,0,.072*rock);
    root.position.y=.009+(motion ? .014*Math.abs(rock)+cheer*.16 : 0);
  };
}

const models={
  'seal-pup': {geometry:()=>({body:pupGeometry(),flipper:flipperGeometry()}), rig:sealRig},
  kitten: {geometry:kittenGeometry,rig:kittenRig},
  octopus: {geometry:octopusGeometry,rig:octopusRig},
  'bat-pup': {geometry:batGeometry,rig:batRig},
  owl: {geometry:owlGeometry,rig:owlRig},
  ibis: {geometry:ibisGeometry,rig:ibisRig},
  alien: {geometry:alienGeometry,rig:alienRig},
  cthulhu: {geometry:cthulhuGeometry,rig:cthulhuRig},
  penguin: {geometry:penguinGeometry,rig:penguinRig},
};

function makePet(id) {
  const model=models[id];
  if (!templates.has(id)) templates.set(id,model.geometry());
  const geometry=templates.get(id);
  const root=new THREE.Group();
  root.name='Riding pet';
  root.userData.pet=id;
  const mesh=(part,material=furMaterial)=>{
    const piece=new THREE.Mesh(geometry[part],material);
    piece.name=part;
    piece.receiveShadow=true;
    root.add(piece);
    return piece;
  };
  return {root,animate:model.rig(root,mesh,mesh('body'))};
}

export function createPetRider(parent) {
  let companion=null;
  const seat=new THREE.Group();
  seat.name='Pet seat';
  parent.add(seat);
  const basis=new THREE.Matrix4(), back=new THREE.Vector3();
  return {
    get equipped() { return companion?.root.userData.pet ?? null; },
    equip(requested) {
      const id=validPet(requested);
      if ((companion?.root.userData.pet ?? null)===id) return;
      companion?.root.removeFromParent();
      companion=id ? makePet(id) : null;
      if (companion) {
        seat.add(companion.root);
        companion.animate(0,0,false);
      }
    },
    pose(x,y,z,right,up,direction,time,growthAge,reducedMotion) {
      if (!companion) return;
      seat.position.set(x,y,z);
      seat.quaternion.setFromRotationMatrix(basis.makeBasis(right,up,back.copy(direction).negate()));
      const cheer=!reducedMotion && growthAge>=0 && growthAge<.66 ? Math.sin(Math.PI*growthAge/.66) : 0;
      companion.animate(time,cheer,!reducedMotion);
    },
  };
}
