import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { flipperGeometry, pupGeometry } from './seal-pups.js';
import { validPet } from './progression.js';

const templates=new Map();
const furMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.71});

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

function batWing() {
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
  const pigment=new THREE.Color(0x65476e), pink=new THREE.Color(0xc18eae), color=new THREE.Color();
  const wing=[paint(geometry,(x,y)=>color.copy(pigment).lerp(pink,
    THREE.MathUtils.clamp(.27+x*.44+Math.sin(x*16+y*13)*.085,0,.85)))];
  for (const [x,y] of [[.811,.268],[.67,-.126],[.447,-.247],[.208,-.303]]) {
    wing.push(paint(curve([[.019,.053,-.014],[.24,.13,-.017],[x,y,-.011]],.017),solid(0x8f6c94)));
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

const models={
  'seal-pup': {geometry:()=>({body:pupGeometry(),flipper:flipperGeometry()}), rig:sealRig},
  kitten: {geometry:kittenGeometry,rig:kittenRig},
  octopus: {geometry:octopusGeometry,rig:octopusRig},
  'bat-pup': {geometry:batGeometry,rig:batRig},
  owl: {geometry:owlGeometry,rig:owlRig},
};

function makePet(id) {
  const model=models[id];
  if (!templates.has(id)) templates.set(id,model.geometry());
  const geometry=templates.get(id);
  const root=new THREE.Group();
  root.name='Riding pet';
  root.userData.pet=id;
  const mesh=part=>{
    const piece=new THREE.Mesh(geometry[part],furMaterial);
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
