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
function bodyShape(sections,paint) {
  const radial = 28, rows = 27;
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

function eyes(group, x, y, z, size, irisColor, slit, browColor, material=eyeMaterial) {
  const parts=[], iris=rgb(irisColor), dark=rgb(0x151320), edge=rgb(browColor), glint=rgb(0xfff7dc);
  const up=new THREE.Vector3(0,1,0);
  for (const side of [-1,1]) {
    const normal=new THREE.Vector3(.74*side,.16,-.66).normalize();
    const right=new THREE.Vector3().crossVectors(up,normal).normalize();
    const vertical=new THREE.Vector3().crossVectors(normal,right);
    const center=new THREE.Vector3(side*x,y,z);
    for(const [w,h,d,ox,oy,oz,tint] of [
      [1.27,1.18,.61,0,0,0,edge], [1,.9,.55,0,0,.32,iris], [slit,.68,.23,-side*.10,0,.72,dark],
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

function feralCat(root) {
  const dark=rgb(0x44383b), ochre=rgb(0xa37350), cream=rgb(0xd9ad83), tint=new THREE.Color();
  const tabby=(x,y,z)=>tint.copy(ochre).lerp(dark,.38+.40*(.5+.5*Math.sin(z*18+y*10+x*x*9))**4)
    .lerp(cream,.55*(1-smoothstep(y,.2,.55)));
  batch(root,fur,[oval([0,.49,.18],[.285,.25,.62],tabby),
    oval([0,.53,-.30],[.249,.286,.29],tabby),oval([0,.49,.54],[.29,.247,.27],tabby)],'body');
  const head=hinge(root,'head',0,.73,-.53);
  const face=[oval([0,.042,-.025],[.296,.265,.258],tabby),
    oval([0,-.092,-.231],[.17,.115,.147],gradient(0xa06f53,0xd3a482,[-.20,.1])),
    oval([0,-.046,-.358],[.079,.043,.033],gradient(0x54313b,0xab6570,[-.09,0])),
  ];
  for (const side of [-1,1]) {
    face.push(makeFin([[side*.11,.193,.025],[side*.27,.472,.028],[side*.325,.18,-.003],[side*.251,.111,-.118]],
      [0x483335,0x8b5450,0xd49984],.12));
    for (let i=0;i<2;i++) {
      const y=-.092-i*.025;
      const path=new THREE.QuadraticBezierCurve3(new THREE.Vector3(side*.129,y,-.306),
        new THREE.Vector3(side*.25,y+.018,-.331),new THREE.Vector3(side*.391,y+.024-i*.049,-.282));
      face.push(colored(new THREE.TubeGeometry(path,6,.008,4),gradient(0xc4a78f,0xf4dbc0,[-.17,.15])));
    }
    for (const front of [true,false]) {
      const leg=hinge(root,`leg-${side}-${front}`,side*(front?.159:.192),.408,front?-.39:.55);
      batch(leg,fur,[oval([0,-.147,0],[.085,.236,.114],tabby,side*.08,12),
        oval([0,-.356,-.052],[.097,.058,.143],tabby,0,12)]);
    }
  }
  batch(head,fur,face);
  const jaw=hinge(head,'lower',0,-.143,-.116);
  batch(jaw,fur,[oval([0,-.02,-.065],[.116,.058,.115],gradient(0x80484b,0xcd996d,[-.1,0])),
    ...fangs(2,.07,-.129,.063,false)]);
  eyes(head,.156,.099,-.211,.077,0xe2b564,.28,0x574148);
  const tail=hinge(root,'tail',0,.552,.695);
  const curve=new THREE.CatmullRomCurve3([[0,0,0],[0,.13,.26],[.08,.30,.49],[.21,.51,.64],[.26,.63,.59]]
    .map(point=>new THREE.Vector3(...point)));
  const tube=new THREE.TubeGeometry(curve,15,.082,8);
  const p=tube.attributes.position, uv=tube.attributes.uv;
  const center=new THREE.Vector3(), point=new THREE.Vector3();
  for (let i=0;i<p.count;i++) {
    const t=uv.getX(i);
    curve.getPointAt(t,center);
    point.fromBufferAttribute(p,i).lerp(center,t**2*.93);
    p.setXYZ(i,point.x,point.y,point.z);
  }
  tube.computeVertexNormals();
  batch(tail,fur,[colored(tube,(_x,y,z)=>tint.copy(ochre).lerp(dark,.45+.46*Math.sin(z*18+y*21)**6))]);
}

export function createPatrolModel(species) {
  let template = templates.get(species);
  if (!template) {
    template = new THREE.Group();
    template.name = species;
    if (species === 'hawk') raptor(template,true);
    else ({ fish:snapfish, bat:duskBat, bird:raptor, cat:feralCat })[species](template);
    const warning = new THREE.Mesh(warningGeometry,species==='bat'?darkWarning:warningMaterial);
    warning.name = 'Patrol warning';
    warning.position.y = species==='cat' ? .04 : -.66;
    warning.visible=species!=='cat';
    template.add(warning);
    templates.set(species,template);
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
  const wings=species==='fish' || species==='cat' ? [] : [-1,1].map(side=>({
    side, wing:root.getObjectByName('shoulder'+side), tip:root.getObjectByName('wrist'+side),
  }));
  let heat = 0;
  return {
    root,wings,tail:root.getObjectByName('tail'),
    body:root.getObjectByName('body'),
    ...(species==='cat' ? {
      warning:root.getObjectByName('Patrol warning'),head:root.getObjectByName('head'),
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
    releaseMaterials() { for (const material of materials.values()) material.dispose(); },
  };
}
