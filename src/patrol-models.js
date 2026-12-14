import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeBatWings, makeRaptorWings, makeFin } from './patrol-wings.js';

const { smoothstep } = THREE.MathUtils;
const rgb = hex => new THREE.Color(hex);
const skin = new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.53 });
const scales = new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.42, metalness:.08 });
scales.onBeforeCompile = shader => {
  shader.vertexShader = 'varying vec3 scaleSite;\n' + shader.vertexShader.replace(
    '#include <begin_vertex>', '#include <begin_vertex>\nscaleSite = position;');
  shader.fragmentShader = 'varying vec3 scaleSite;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
    #include <color_fragment>
    vec2 skin = vec2(scaleSite.z * 15., atan(scaleSite.y, length(scaleSite.xz) * .9 + .15) * 6.2);
    float stepRow = floor(skin.y);
    vec2 cell = fract(skin + vec2(.5 * mod(stepRow,2.),0.)) - vec2(.5,.58);
    float arc = length(cell * vec2(1.,.87));
    float pattern = 1. - smoothstep(.025,.09 + fwidth(arc),abs(arc - .43));
    float body = smoothstep(-.63,-.23,scaleSite.z) * (1. - smoothstep(.8,1.35,scaleSite.z));
    float stripes = smoothstep(.32,.99,sin(scaleSite.z*20. - scaleSite.y*8.5));
    diffuseColor.rgb *= 1. - body * (.19 * pattern + .24 * stripes);
  `);
};
const membrane = new THREE.MeshStandardMaterial({
  vertexColors:true, side:THREE.DoubleSide, roughness:.81, emissive:0x261725, emissiveIntensity:.37,
});
const batWing = new THREE.MeshStandardMaterial({ vertexColors:true, side:THREE.DoubleSide, roughness:.81 });
const feathers = new THREE.MeshStandardMaterial({ vertexColors:true, side:THREE.DoubleSide, roughness:.75 });
const fur = new THREE.MeshStandardMaterial({
  vertexColors:true, roughness:.94,
});
const eyeMaterial = new THREE.MeshStandardMaterial({
  vertexColors:true, roughness:.22, emissive:0x311917, emissiveIntensity:.30,
});
const batEye = new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.22 });
const darkWarning = new THREE.MeshStandardMaterial({color:0xed6744, roughness:.72});
const throatMaterial = new THREE.MeshBasicMaterial({ color:0x200b18 });
const warningMaterial = new THREE.MeshBasicMaterial({ color:0xed6744, transparent:true, opacity:.68 });
const warningGeometry = new THREE.TorusGeometry(.98,.022,6,48).rotateX(Math.PI/2);
const templates = new Map();
const burnTint = rgb(0xff5540), burnGlow = rgb(0xff2819);

function colored(geometry, paint) {
  const positions = geometry.attributes.position;
  const colors = new Float32Array(positions.count*3);
  for (let i=0;i<positions.count;i++) {
    paint(positions.getX(i), positions.getY(i), positions.getZ(i)).toArray(colors,i*3);
  }
  geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
  geometry.deleteAttribute('uv');
  return geometry;
}

function batch(group, material, pieces, name) {
  const mesh = new THREE.Mesh(mergeGeometries(pieces),material);
  mesh.name = name || '';
  group.add(mesh);
  pieces.forEach(piece=>piece.dispose());
  return mesh;
}

function oval([x,y,z],[width,height,length],paint,tilt=0,detail=18) {
  const shape = new THREE.SphereGeometry(1,detail,Math.round(detail*.66))
    .scale(width,height,length).rotateZ(tilt).translate(x,y,z);
  return colored(shape,paint);
}

function gradient(low,high,range) {
  const from=rgb(low), to=rgb(high), pigment=new THREE.Color();
  return (_x,y)=>pigment.copy(from).lerp(to,smoothstep(y,range[0],range[1]));
}

// Swept cross-sections carry smooth normals through the neck and tail stock.
function bodyShape(sections,paint,radial=28,rows=27) {
  const profile = new THREE.SplineCurve(sections.map(([z,w])=>new THREE.Vector2(z,w)));
  const sides = new THREE.SplineCurve(sections.map(([, ,h,y])=>new THREE.Vector2(h,y)));
  const vertices=[], indices=[];
  for(let row=0;row<=rows;row++) {
    const {x:z,y:width}=profile.getPoint(row/rows);
    const {x:height,y}=sides.getPoint(row/rows);
    for(let j=0;j<radial;j++) {
      const angle=j/radial*Math.PI*2;
      vertices.push(Math.max(.001,width)*Math.cos(angle),y+Math.sin(angle)*Math.max(.001,height),z);
      if(row===rows) continue;
      const a=row*radial+j, b=row*radial+(j+1)%radial;
      indices.push(a,b,a+radial,b,b+radial,a+radial);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return colored(geometry,paint);
}

function hinge(parent,name,x,y,z) {
  const group=new THREE.Group();
  group.name=name;
  group.position.set(x,y,z);
  parent.add(group);
  return group;
}

function eyes(group, x, y, z, size, irisColor, pupilWidth, browColor, material=eyeMaterial) {
  const parts=[], iris=rgb(irisColor), dark=rgb(0x151320), edge=rgb(browColor), glint=rgb(0xfff7dc);
  const up=new THREE.Vector3(0,1,0);
  for (const side of [-1,1]) {
    const normal=new THREE.Vector3(.74*side,.16,-.66).normalize();
    const right=new THREE.Vector3().crossVectors(up,normal).normalize();
    const vertical=new THREE.Vector3().crossVectors(normal,right);
    const center=new THREE.Vector3(side*x,y,z);
    for(const [w,h,d,ox,oy,oz,tint] of [
      [1.27,1.18,.61,0,0,0,edge], [1,.9,.55,0,0,.32,iris], [pupilWidth,.68,.23,-side*.10,0,.72,dark],
      [.20,.16,.10,.24,.28,.78,glint],
    ]) {
      const position=center.clone().addScaledVector(right,ox*size)
        .addScaledVector(vertical,oy*size).addScaledVector(normal,oz*size);
      parts.push(oval([0,0,0],[w*size,h*size,d*size],()=>tint,0,12)
        .applyMatrix4(new THREE.Matrix4().makeBasis(right,vertical,normal).setPosition(position)));
    }
    const brow = oval([0,0,0],[size*1.28,size*.26,size*.37],()=>edge,-side*.27,12);
    parts.push(brow.applyMatrix4(new THREE.Matrix4().makeBasis(right,vertical,normal)
      .setPosition(center.clone().addScaledVector(vertical,size*.82).addScaledVector(normal,size*.44))));
  }
  batch(group,material,parts);
}

function fangs(count,spread,front,length,down) {
  const ivory=rgb(0xffe8ac), bone=rgb(0xb4a39a), tint=new THREE.Color();
  return Array.from({ length:count },(_,i)=>{
    const x=(i/(count-1)*2-1)*spread;
    const tall=length*(.82+.18*Math.cos(i*2.1));
    const tooth=new THREE.ConeGeometry(tall*.23,tall,8,3);
    const p=tooth.attributes.position;
    for(let j=0;j<p.count;j++) {
      const t=p.getY(j)/tall+.5;
      p.setZ(j,p.getZ(j)+.47*t*t*t*tall);
    }
    tooth.computeVertexNormals();
    colored(tooth,(_x,y)=>tint.copy(bone).lerp(ivory,smoothstep(y,-tall*.4,tall*.5)));
    return tooth.rotateZ(down ? Math.PI : 0).translate(x,(down?-1:1)*tall*.40,
      front+.14*(x/spread)**2);
  });
}

function mouth(root, [y,z], radius) {
  const cavity = new THREE.Mesh(new THREE.SphereGeometry(1,18,12),throatMaterial);
  cavity.position.set(0,y-.055,z-.26);
  cavity.scale.set(radius,.24,.34);
  root.add(cavity);
}

function snapfish(root) {
  const coral=rgb(0xfa7750), dark=rgb(0x532e54), cream=rgb(0xffc286), accent=rgb(0x80e1d1);
  const color=new THREE.Color();
  const paint=(x,y,z)=>{
    const cheek=smoothstep(Math.abs(x),.14,.49);
    color.copy(coral).lerp(dark,.77*smoothstep(y,.08,.65));
    color.lerp(cream,.76*smoothstep(-y,.055,.40));
    return color.lerp(accent,.61*Math.exp(-((y-.10-.045*Math.sin(z*4))**2)*311)
      *cheek*smoothstep(z,-.97,-.65));
  };
  batch(root,scales,[bodyShape([
    [-1.02,.01,.015,.03],[-.89,.36,.29,.13],[-.54,.54,.48,.12],
    [-.13,.53,.54,.045],[.34,.43,.45,.015],[.81,.27,.30,.02],
    [1.13,.12,.17,.02],[1.40,.046,.086,.02],[1.48,.003,.012,.02],
  ],paint)],'body');
  const upper=hinge(root,'upper',0,-.035,-.60);
  const lower=hinge(root,'lower',0,-.18,-.58);
  mouth(root,[-.20,-.58],.375);
  batch(upper,skin,[oval([0,.083,-.26],[.445,.161,.433],gradient(0xb55445,0xf39956,[-.02,.23])),
    ...fangs(7,.27,-.47,.176,true)]);
  batch(lower,skin,[oval([0,-.085,-.23],[.401,.166,.421],gradient(0xd09b70,0xe38251,[-.15,.10])),
    ...fangs(6,.27,-.40,.141,false)]);
  eyes(root,.401,.257,-.755,.126,0xffcb51,.37,0x6f2a30);
  const gillColor=gradient(0x9f5143,0xd57954,[-.32,.30]);
  const gills=[];
  for(const side of [-1,1]) for(let i=0;i<2;i++) {
    const z=-.27+i*.114;
    const path=new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(side*.475,.342,z-.07),
      new THREE.Vector3(side*.612,.022,z+.13),
      new THREE.Vector3(side*.405,-.302,z-.04)
    );
    gills.push(colored(new THREE.TubeGeometry(path,12,.019-i*.005,7,false),gillColor));
  }
  batch(root,skin,gills);
  const finColor=[0x683c53,0xeb885e,0xffce83];
  const tail=hinge(root,'tail',0,.02,1.08);
  batch(tail,membrane,[makeFin([[0,0,0],[0,.11,.2],[0,.59,.78],[0,.34,.75],[0,.04,.49],
    [0,-.31,.73],[0,-.48,.77],[0,-.12,.23]],finColor)]);
  const outlines = [
    [[0,.22,-.38],[0,.46,-.4],[0,.88,.06],[0,.81,.41],[0,.62,.48],[0,.51,.65],[0,.32,.97]],
    [[0,-.12,.23],[0,-.48,.57],[0,-.43,.84],[0,-.16,1.09]],
  ];
  for(const side of [-1,1]) outlines.push([
    [side*.35,-.044,-.47],[side*.45,.01,-.43],[side*.90,-.21,.32],
    [side*.73,-.30,.50],[side*.43,-.28,.19],
  ]);
  batch(root,membrane,outlines.map(points=>makeFin(points,finColor)));
}

function duskBat(root) {
  const black=rgb(0x292533), furTip=rgb(0x9a637d), neck=rgb(0xb38b8b), pigment=new THREE.Color();
  const pelt=(x,y,z)=>pigment.copy(black).lerp(furTip,
    .28+.36*Math.sin(9*x-5*z+2*y)**2).lerp(neck,
    smoothstep(-z,.21,.74)*smoothstep(-y,-.18,.23)*.56);
  const nose=oval([0,.132,-.873],[.107,.070,.068],gradient(0x312030,0x96566b,[.02,.16]));
  batch(root,fur,[
    nose,
    oval([0,-.016,.19],[.404,.40,.59],pelt),
    oval([0,.22,-.38],[.416,.363,.41],pelt),
    oval([-.174,-.024,-.51],[.201,.193,.241],pelt,.23),
    oval([.174,-.024,-.51],[.201,.193,.241],pelt,-.23),
  ],'body');
  const cheeks=gradient(0x59364b,0xa16380,[-.13,.27]);
  const upper=hinge(root,'upper',0,.075,-.53), lower=hinge(root,'lower',0,-.12,-.5);
  mouth(root,[-.15,-.48],.245);
  batch(upper,fur,[oval([0,.07,-.18],[.296,.157,.278],cheeks),
    ...fangs(4,.159,-.30,.178,true)]);
  batch(lower,fur,[oval([0,-.085,-.16],[.241,.126,.25],cheeks),...fangs(4,.12,-.26,.10,false)]);
  eyes(root,.263,.319,-.687,.105,0xff9f55,.51,0x442738,batEye);
  const ears=[];
  for(const side of [-1,1]) {
    ears.push(makeFin([
      [side*.22,.41,-.42],[side*.076,.57,-.52],[side*.116,.90,-.42],
      [side*.265,1.05,-.42],[side*.396,.82,-.32],[side*.422,.49,-.36],
    ],[0x462d46,0xb36776,0xd4939a],.13));
  }
  batch(root,batWing,ears);
  makeBatWings(root,batWing);
}

function raptor(root, ice = false) {
  const back=rgb(ice?0x7097bc:0x225e68), top=rgb(ice?0x375994:0x125064);
  const cream=rgb(ice?0xf4f7ff:0xebc17d), dusk=rgb(ice?0x4a68a0:0x8d6a53);
  const pigment=new THREE.Color();
  const plumage=(x,y,z)=>{
    const bars=(.5+.5*Math.sin(z*27+4*Math.abs(x)-y*8))**4;
    pigment.copy(back).lerp(top,smoothstep(y,.02,.60)*.64);
    pigment.lerp(cream,smoothstep(-y,-.03,.41)*.91).lerp(dusk,bars*smoothstep(-y,.08,.5)*.31);
    return pigment;
  };
  batch(root,feathers,[bodyShape([
    [-.88,.001,.013,.16],[-.73,.23,.21,.14],[-.45,.385,.369,.12],
    [-.04,.414,.45,.035],[.39,.352,.347,.021],[.78,.234,.225,.024],
    [1.04,.105,.106,.017],[1.15,.005,.025,.02],
  ],plumage)],'body');
  const head=ice ? gradient(0xadc8e9,0xf7fcff,[-.075,.46]) : gradient(0xe6ad65,0x27707a,[-.075,.37]);
  batch(root,feathers,[oval([0,.212,-.555],[.318,.307,.333],head),...[-1,0,1].map(i=>
    oval([i*.145,.321,.029],[.101,.128,.46],plumage,-i*.12))]);
  const upper=hinge(root,'upper',0,.107,-.717);
  const lower=hinge(root,'lower',0,-.035,-.68);
  const beak=ice ? gradient(0x263d6a,0x849dbd,[-.25,.15]) : gradient(0x8d421a,0xf1b23f,[-.25,.15]);
  batch(upper,skin,[bodyShape([
    [-.58,.004,.011,-.13],[-.53,.041,.070,-.048],[-.37,.105,.107,.045],
    [-.15,.169,.115,.061],[.014,.154,.096,.036],[.12,.004,.005,0],
  ],beak)]);
  batch(lower,skin,[bodyShape([
    [-.45,.002,.005,-.01],[-.37,.06,.044,-.046],[-.11,.131,.081,-.066],[.10,.11,.057,-.035],[.16,.004,.006,0],
  ],beak)]);
  eyes(root,.24,.258,-.745,.096,ice?0xffd875:0xffc552,.68,ice?0x374a78:0x2e4d55);
  makeRaptorWings(root,feathers,ice);
}

const catCoats=[
  // Back, markings, belly, eyes, ear, nose.
  [0x9b704d,0x433439,0xe0bc98,0xd6ab55,0xa26968,0x8d5051], // brown tabby
  [0x41434d,0x262630,0xdddad8,0x9dbe79,0xa7757b,0x725267], // tuxedo
  [0xcf8952,0x6f4129,0xf3d0a1,0xc9bb72,0xbb7975,0xb16d67], // ginger
  [0xc3b7ac,0x5b596b,0xe9daca,0x96b9a0,0xa6747b,0xa36068], // blue-point
];
const catFur=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.89});
catFur.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
    varying vec3 vFurPoint;`).replace('#include <begin_vertex>',`#include <begin_vertex>
    vFurPoint=position;`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
    varying vec3 vFurPoint;`).replace('#include <color_fragment>',`#include <color_fragment>
    vec3 fur=vFurPoint*vec3(153.,99.,136.);
    float grain=sin(fur.x+1.8*sin(fur.y+fur.z*.49))*cos(fur.z+1.5*sin(fur.x*.7));
    float strands=grain/(1.+2.8*fwidth(fur.x+fur.y*.6+fur.z));
    diffuseColor.rgb*=.99+.14*strands;
  `);
};
const catDetail=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.53});
const catEye=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.29});

function catEar(side,nicked,coat,mark,inside) {
  const shell=new THREE.Color().copy(coat).lerp(mark,.30);
  const tip=new THREE.Color().copy(mark).lerp(coat,.20);
  const edge=[[-.103,.155,-.037],[-.100,.242,-.040],[-.072,.342,.009],[-.030,.452,.079],
    [-.010,.473,.095],[.023,.449,.104],[.050,.409,.092],[.093,.301,.061],[.126,.184,.006],[.049,.141,-.055]];
  if (nicked) edge.splice(6,0,[.025,.400,.089],[.062,.384,.084]);
  const vertices=[],colors=[],faces=[];
  const base=.176;
  const push=(x,y,z,color)=>{
    vertices.push(side*(base+x),y,z);
    colors.push(color.r,color.g,color.b);
  };
  for (const [x,y,z] of edge) push(x,y,z,y>.41?tip:shell);
  for (const [x,y,z] of edge) push(x*.64+.002,y*.72+.072,z*.72-.021,inside);
  const pivot=edge.length*2;
  push(.017,.247,-.060,new THREE.Color().copy(inside).lerp(mark,.47));
  push(.010,.256,.092,shell);
  for (let i=0;i<edge.length;i++) {
    const next=(i+1)%edge.length, inner=i+edge.length, step=next+edge.length;
    faces.push(i,next,inner,next,step,inner,inner,step,pivot,i,pivot+1,next);
  }
  if (side<0) for (let i=0;i<faces.length;i+=3) [faces[i+1],faces[i+2]]=[faces[i+2],faces[i+1]];
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

function catEyes(head,coat,eyeColor,edge) {
  const pieces=[];
  const lower=new THREE.Color().copy(eyeColor).lerp(rgb(0xffc373),.23);
  const upper=new THREE.Color().copy(eyeColor).lerp(edge,.45), glint=rgb(0xffeed5);
  const iris=new THREE.Color(), dark=rgb(0x1c171b);
  for (const side of [-1,1]) {
    const normal=new THREE.Vector3(side*.46,.105,-.88).normalize();
    const across=new THREE.Vector3(0,1,0).cross(normal).normalize();
    const up=normal.clone().cross(across);
    const basis=new THREE.Matrix4().makeBasis(across,up,normal).setPosition(side*.145,.081,-.233);
    const almond=(width,height,depth,z,paint)=>{
      const geometry=new THREE.SphereGeometry(1,12,8,0,Math.PI);
      const position=geometry.attributes.position;
      for (let i=0;i<position.count;i++) {
        const x=position.getX(i), y=position.getY(i);
        position.setXYZ(i,x*width,y*height*(1-.47*Math.abs(x))-.21*side*x*width,position.getZ(i)*depth+z);
      }
      geometry.computeVertexNormals();
      return colored(geometry,paint).applyMatrix4(basis);
    };
    pieces.push(almond(.119,.061,.020,-.004,()=>coat),
      almond(.105,.049,.020,.012,()=>edge),
      almond(.091,.041,.021,.021,(_x,y)=>iris.copy(lower).lerp(upper,smoothstep(y,-.039,.041))),
      oval([-.012*side,-.003,.041],[.018,.037,.006],()=>dark,side*.12,12).applyMatrix4(basis),
      oval([.014,.019,.045],[.011,.008,.004],()=>glint,0,12).applyMatrix4(basis));
  }
  batch(head,catEye,pieces,'Cat eyes');
}

function catLimb(front,paint) {
  // The foreleg tapers into its wrist. The rear calf angles back into the hock.
  const sections=front
    ? [[.121,.035,.063,.014],[.019,.093,.107,0],[-.1,.077,.088,-.016],
      [-.25,.052,.067,-.013],[-.325,.054,.065,-.017],[-.372,.083,.122,-.047],[-.407,.074,.087,-.05],[-.416,.001,.001,-.048]]
    : [[.117,.039,.068,-.032],[.019,.110,.137,-.034],[-.119,.083,.098,-.058],
      [-.236,.055,.072,.046],[-.315,.061,.066,.06],[-.374,.085,.114,.006],[-.409,.072,.084,-.004],[-.416,.001,.001,-.003]];
  const vertices=[],indices=[],steps=16,sides=12;
  const shape=new THREE.CatmullRomCurve3(sections.map(([y,x,z])=>new THREE.Vector3(y,x,z)),false,'catmullrom',.42);
  const shift=new THREE.SplineCurve(sections.map(([y,,,z])=>new THREE.Vector2(y,z)));
  for (let i=0;i<=steps;i++) {
    const t=i/steps, p=shape.getPoint(t), offset=shift.getPoint(t).y;
    for (let j=0;j<sides;j++) {
      const a=j/sides*Math.PI*2;
      vertices.push(Math.cos(a)*Math.max(.001,p.y),p.x,offset+Math.sin(a)*Math.max(.001,p.z));
      if (i===steps) continue;
      const from=i*sides+j,to=i*sides+(j+1)%sides;
      indices.push(from,to,from+sides,to,to+sides,from+sides);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return colored(geometry,paint);
}

function catTail(tail,back,markings) {
  const path=[[0,0,0],[.008,.064,.15],[.022,.158,.32],[.038,.257,.431],
    [.075,.410,.546],[.136,.55,.556],[.174,.625,.447]];
  function shape(sway) {
    const curve=new THREE.CatmullRomCurve3(path.map(([x,y,z],i)=>
      new THREE.Vector3(x+sway*(i/(path.length-1))**1.62,y,z)));
    const geometry=new THREE.TubeGeometry(curve,21,1,9);
    const p=geometry.attributes.position, uv=geometry.attributes.uv;
    const center=new THREE.Vector3(), point=new THREE.Vector3();
    for (let i=0;i<p.count;i++) {
      const u=uv.getX(i), radius=THREE.MathUtils.lerp(.089,.003,u**1.22);
      curve.getPointAt(u,center);
      point.fromBufferAttribute(p,i).sub(center).multiplyScalar(radius).add(center);
      p.setXYZ(i,point.x,point.y,point.z);
    }
    geometry.computeVertexNormals();
    return geometry;
  }
  const tube=shape(0), tint=new THREE.Color();
  const targets=[shape(-.22),shape(.22)];
  tube.morphAttributes.position=targets.map(pose=>pose.attributes.position);
  tube.morphAttributes.normal=targets.map(pose=>pose.attributes.normal);
  targets.forEach(pose=>pose.dispose());
  colored(tube,(_x,y,z)=>tint.copy(back).lerp(markings,
    .19+.69*Math.max(smoothstep(y,.47,.62),smoothstep(Math.cos(y*36+z*17),.02,.89))));
  const mesh=new THREE.Mesh(tube,catFur);
  mesh.name='Tail curve';
  tail.add(mesh);
}

function feralCat(root,coat) {
  const [back,markings,belly,iris,innerEar,nose]=catCoats[coat].map(rgb);
  const tint=new THREE.Color(), fade=(y,min,max)=>1-smoothstep(y,min,max);
  const striping=coat===0 || coat===2;
  const facePaint=(x,y,z)=>{
    const bars=smoothstep(Math.cos(47*x+3*Math.sin(z*18)+1.9),.28,.85);
    const cheeks=smoothstep(Math.cos(z*42+13*y),.4,.92);
    const mask=striping ? bars*smoothstep(y,.10,.26)+.46*cheeks*smoothstep(Math.abs(x),.15,.3)
      : fade(z,-.29,-.14)*.40;
    return tint.copy(back).lerp(markings,Math.min(.82,mask*.71))
      .lerp(belly,fade(y,-.13,.016)*(.82+.15*Math.cos(13*x)));
  };
  const coatPaint=(x,y,z)=>{
    const stripe=Math.cos(19*z+2.8*Math.cos(y*7.5)+2.8*Math.abs(x));
    const backline=smoothstep(y,.54,.79)*.36;
    const mask=striping ? smoothstep(stripe,-.08,.75)*.70+backline*.79 : backline;
    const bib=coat===1 ? smoothstep(-z,.33,.68)*smoothstep(.29-Math.abs(x),0,.16) : 0;
    return tint.copy(back).lerp(markings,mask)
      .lerp(belly,Math.max(bib,fade(y,.25,.47)*(coat===1?.88:.59)));
  };
  batch(root,catFur,[bodyShape([
    [-.77,.018,.025,.645],[-.66,.155,.190,.569],[-.48,.221,.276,.496],
    [-.28,.250,.288,.481],[-.02,.211,.231,.485],[.24,.215,.221,.488],
    [.49,.285,.262,.488],[.67,.247,.204,.510],[.81,.073,.079,.552],[.851,.007,.014,.554],
  ],coatPaint,22,22)],'body');
  const head=hinge(root,'head',0,.725,-.51);
  const face=[bodyShape([
    [-.309,.011,.018,-.055],[-.283,.106,.099,-.032],[-.249,.197,.153,-.006],
    [-.141,.267,.221,.010],[-.035,.290,.235,.025],[.095,.259,.203,.031],
    [.191,.155,.151,.014],[.222,.002,.012,.010],
  ],facePaint,22,20)];
  const faceMuzzle=[];
  for (const side of [-1,1]) {
    face.push(catEar(side,coat===0 && side===1,back,markings,innerEar));
    face.push(oval([side*.072,-.091,-.276],[.096,.070,.066],(_x,y)=>tint.copy(belly)
      .lerp(back,smoothstep(y,-.125,-.051)*.35),.14*side,16));
    for (let j=0;j<3;j++) {
      const height=-.077-.026*j, z=-.309+.003*j;
      faceMuzzle.push(oval([side*(.078+j*.016),height,z-.021],[.011,.010,.009],()=>markings,0,8));
      const path=new THREE.QuadraticBezierCurve3(new THREE.Vector3(side*.116,height,z),
        new THREE.Vector3(side*.218,height+.021,z-.015),new THREE.Vector3(side*(.357-.014*j),height+.068-.037*j,z+.038));
      faceMuzzle.push(colored(new THREE.TubeGeometry(path,6,.0046,4),()=>belly));
    }
    for (const front of [true,false]) {
      const leg=hinge(root,`leg-${side}-${front}`,side*(front?.155:.198),.418,front?-.385:.495);
      const legPaint=(_x,y,z)=>{
        const stripe=striping?smoothstep(Math.cos(34*y+10*z),.18,.86)*fade(y,-.21,.06)*.47:.12;
        const sock=fade(y,coat===1?-.28:-.385,-.19)*(coat===1?.96:.64);
        return tint.copy(back).lerp(markings,stripe).lerp(belly,sock);
      };
      batch(leg,catFur,[catLimb(front,legPaint)]);
    }
  }
  batch(head,catFur,face);
  const noseShape=oval([0,0,0],[.063,.037,.027],()=>nose,0,16);
  const pad=noseShape.attributes.position;
  for (let i=0;i<pad.count;i++) {
    pad.setX(i,pad.getX(i)*THREE.MathUtils.lerp(.57,1,smoothstep(pad.getY(i),-.037,.021)));
  }
  noseShape.computeVertexNormals();
  faceMuzzle.push(noseShape.translate(0,-.059,-.332));
  batch(head,catDetail,faceMuzzle);
  const jaw=hinge(head,'lower',0,-.133,-.145);
  batch(jaw,catFur,[oval([0,-.018,-.071],[.11,.051,.105],()=>belly,0,14),
    oval([0,.012,-.103],[.087,.013,.072],()=>markings,0,12),...fangs(2,.062,-.114,.053,false)]);
  catEyes(head,back.clone().lerp(markings,.56),iris,markings);

  const tail=hinge(root,'tail',0,.575,.692);
  catTail(tail,back,markings);
}

function scarab(root) {
  const enamel = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.34,metalness:.37,
    emissive:0x124639,emissiveIntensity:.31});
  const carapace = gradient(0x0c3539,0x44b898,[-.09,.45]);
  const trim = gradient(0x704523,0xe2b75f,[-.22,.25]);
  const body = hinge(root,'body',0,0,0);
  const cases = [], shell = [];
  for (const side of [-1,1]) {
    cases.push(oval([side*.28,.11,.27],[.46,.37,.93],carapace,side*.08,22));
    shell.push(oval([side*.62,.10,-.08],[.13,.15,.65],trim,side*.14),
      oval([side*.26,.06,-.58],[.29,.26,.44],carapace));
    for (let i=0;i<3;i++) {
      const z=-.46+i*.37, spread=-.34+i*.38;
      const joint = [side*(.87+Math.sin(i)*.065),-.26,z+spread*.4];
      const claw = [side*(1.13+Math.sin(i)*.14),-.34,z+spread];
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side*.44,-.10,z),
        new THREE.Vector3(side*.76,-.06,z+spread*.17),
        new THREE.Vector3(...joint),new THREE.Vector3(...claw),
      ]);
      shell.push(colored(new THREE.TubeGeometry(curve,7,.051,6),trim));
    }
  }
  batch(body,enamel,cases);
  batch(body,skin,[...shell,oval([0,.08,-.51],[.53,.28,.39],trim)]);
  const upper = hinge(root,'upper',0,.06,-.71);
  batch(upper,enamel,[oval([0,0,-.14],[.34,.24,.36],carapace)]);
  const lower = hinge(upper,'lower',0,-.11,-.22);
  batch(lower,skin,[-1,1].map(side=>oval([side*.14,-.02,-.15],[.076,.06,.20],trim,side*.24,12)));
  eyes(upper,.224,.053,-.29,.09,0xffc135,.68,0x79552c);
}

function stationDrone(root) {
  const alloy=gradient(0x40566e,0xb7d3df,[-.29,.38]);
  const gasket=gradient(0x161e39,0x526b91,[-.42,.28]);
  const lens=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.35,
    emissive:0x16cfff,emissiveIntensity:.75});
  const body=hinge(root,'body',0,0,0);
  batch(body,skin,[
    oval([0,0,.064],[.68,.37,.72],alloy,0,22),
    oval([0,-.16,.045],[.63,.26,.67],gasket,0,20),
    ...[-1,1].flatMap(side=>[
      oval([side*.765,-.004,.09],[.38,.23,.49],alloy,side*.11),
      oval([side*.775,-.168,.09],[.307,.12,.394],gasket),
    ]),
  ]);
  const upper=hinge(body,'upper',0,.09,-.515);
  const lower=hinge(body,'lower',0,-.12,-.495);
  const aqua=gradient(0x2862a4,0xbfffe7,[-.22,.12]);
  const highlight = rgb(0xcafbea);
  batch(upper,lens,[oval([0,0,-.052],[.44,.143,.16],aqua,0,22),
    oval([0,.035,-.186],[.113,.091,.055],()=>highlight,0,14)]);
  batch(lower,skin,[oval([0,0,-.06],[.458,.09,.168],gasket,0,18)]);
  batch(body,lens,[-1,1].map(side=>oval([side*.801,-.25,.118],[.185,.039,.255],aqua,0,16)));
}

export function createPatrolModel(species,variant=0) {
  const coat=species==='cat' ? Math.abs(variant)%catCoats.length : 0;
  const key=species==='cat' ? 'cat-'+coat : species;
  let template = templates.get(key);
  if (!template) {
    template = new THREE.Group();
    template.name = species;
    if (species === 'hawk') raptor(template,true);
    else if (species === 'cat') feralCat(template,coat);
    else ({ fish:snapfish, bat:duskBat, bird:raptor, scarab, drone:stationDrone })[species](template);
    const warning = new THREE.Mesh(warningGeometry,species==='bat'?darkWarning:warningMaterial);
    warning.name = 'Patrol warning';
    warning.position.y = species==='cat' ? .04 : -.66;
    warning.visible=species!=='cat';
    template.add(warning);
    templates.set(key,template);
  }
  const root=template.clone();
  // Patrols share geometry but each needs its own heat and cooldown colour.
  const materials = new Map();
  root.traverse(part=>{
    const original = part.material;
    if (!original?.isMeshStandardMaterial || part.name==='Patrol warning') return;
    if (!materials.has(original)) {
      const copy = original.clone();
      copy.onBeforeCompile = original.onBeforeCompile;
      materials.set(original,copy);
    }
    part.material = materials.get(original);
  });
  const wings=['fish','cat','scarab','drone'].includes(species) ? [] : [-1,1].map(side=>({
    side, wing:root.getObjectByName('shoulder'+side), tip:root.getObjectByName('wrist'+side),
  }));
  let heat = 0;
  return {
    root,wings,tail:root.getObjectByName('tail'),
    body:root.getObjectByName('body'),
    ...(species==='cat' ? {
      warning:root.getObjectByName('Patrol warning'),head:root.getObjectByName('head'),tailCurve:root.getObjectByName('Tail curve'),
      legs:[-1,1].flatMap(side=>[true,false].map(front=>({side,front,limb:root.getObjectByName(`leg-${side}-${front}`)}))),
    } : {}),
    jawTop:root.getObjectByName('upper'),jawBottom:root.getObjectByName('lower'),
    setHeat(level) {
      if (level===heat) return;
      heat=level;
      for (const [original,material] of materials) {
        material.color.copy(original.color).lerp(burnTint,.66*level);
        material.emissive.copy(original.emissive).lerp(burnGlow,level);
        material.emissiveIntensity=original.emissiveIntensity*(1-level)+1.25*level;
      }
    },
    releaseMaterials(retiredMaterials) {
      for (const material of materials.values()) {
        if (retiredMaterials) retiredMaterials.add(material);
        else material.dispose();
      }
    },
  };
}
