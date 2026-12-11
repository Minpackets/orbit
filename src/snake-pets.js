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

function oval(x,y,z,rx,ry,rz,tint) {
  return paint(new THREE.SphereGeometry(1,18,12).scale(rx,ry,rz).translate(x,y,z),tint);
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

function makePet(id) {
  if (!templates.has(id)) templates.set(id,id==='seal-pup'
    ? {body:pupGeometry(),flipper:flipperGeometry()} : kittenGeometry());
  const geometry=templates.get(id);
  const root=new THREE.Group();
  root.name='Riding pet';
  root.userData.pet=id;
  const mesh=part=>{
    const model=new THREE.Mesh(geometry[part],furMaterial);
    model.receiveShadow=true;
    root.add(model);
    return model;
  };
  mesh('body');
  if (id==='seal-pup') {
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
    return {root,animate(time,cheer,motion) {
      for (const {side,front,back} of flippers) {
        front.rotation.z=motion ? side*(.18*Math.sin(time*5.4+side*.36)+.72*cheer) : .06*side;
        front.rotation.x=motion ? .17*Math.sin(time*4.8)+.53*cheer : 0;
        back.rotation.x=motion ? .23*Math.sin(time*6.1-side*.4) : 0;
      }
      root.position.y=.04+(motion ? .018*Math.sin(time*4)+.17*cheer : 0);
      root.rotation.set(motion ? .064*Math.sin(time*4.8)-.16*cheer : 0,
        motion ? .13*Math.sin(time*1.95) : 0,motion ? .07*Math.sin(time*3.8) : 0);
    }};
  }
  root.scale.setScalar(.54);
  const head=mesh('head'), tail=mesh('tail');
  head.position.set(0,.60,-.33);
  tail.position.set(0,.31,.51);
  return {root,animate(time,cheer,motion) {
    head.rotation.set(motion ? .083*Math.sin(time*4.1)-.18*cheer : 0,
      motion ? .32*Math.sin(time*1.7) : 0,motion ? .09*Math.sin(time*2.4) : 0);
    tail.rotation.set(motion ? -.103*Math.sin(time*3.3)-.42*cheer : 0,
      motion ? .76*Math.sin(time*4.0) : .25, motion ? .13*Math.sin(time*3.6) : 0);
    root.position.y=.009+(motion ? .015*Math.sin(time*4.1)+.21*cheer : 0);
    root.rotation.set(motion ? -.13*cheer : 0,0,motion ? .07*Math.sin(time*3.2) : 0);
  }};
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
      const cheer=growthAge>=0 && growthAge<.66 ? Math.sin(Math.PI*growthAge/.66) : 0;
      companion.animate(time,cheer,!reducedMotion);
    },
  };
}
