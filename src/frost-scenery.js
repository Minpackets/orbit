import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FROST_FORTS, FROST_TOWER_Z, FROST_TREES, PINE_TIERS } from './frost-arena.js';
import { floorY } from './arena-shape.js';
import { softSprite } from './particles.js';
import { PORTAL_DETAIL_LAYER, PORTAL_PREVIEW_LAYER } from './portal-camera.js';

function iceMasonry(frost) {
  const material=new THREE.MeshStandardMaterial({
    map:frost,roughness:.47,metalness:.09,emissive:0x4382ad,emissiveIntensity:.13,
  });
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      varying vec3 masonryPoint, masonryNormal;`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        masonryPoint=(instanceMatrix*vec4(position,1.)).xyz;
        masonryNormal=normal;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 masonryPoint, masonryNormal;`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec3 face=normalize(masonryNormal);
        float horizontal=step(.65,abs(face.y));
        vec2 plane=vec2(abs(face.x)>abs(face.z)?masonryPoint.z:masonryPoint.x,
          mix(masonryPoint.y,masonryPoint.z,horizontal));
        vec2 tile=plane/vec2(1.47,.92)+vec2(.5*mod(floor(plane.y/.92),2.),.0);
        vec2 cell=abs(fract(tile)-.5);
        vec2 corner=max(cell-vec2(.426,.405),0.);
        float seam=length(corner);
        float joint=smoothstep(.045,.077,seam);
        float rim=smoothstep(.018,.057,seam)*(1.-joint);
        float variation=fract(sin(dot(floor(tile),vec2(23.7,59.81)))*43758.5453);
        diffuseColor.rgb*=.78+variation*.27;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.09,.25,.36),joint*.71);
        diffuseColor.rgb+=vec3(.13,.29,.38)*rim;
      `);
  };
  return material;
}

function pineGeometry(snow,mobile,preview=false) {
  const tiers=[];
  const greenLow=new THREE.Color(0x0b3f32), greenHigh=new THREE.Color(0x428475);
  const iceShade=new THREE.Color(0x9bbfcf), iceWhite=new THREE.Color(0xf0fbff);
  const shade=snow ? iceShade : greenLow, light=snow ? iceWhite : greenHigh;
  const tint=new THREE.Color();
  for (const [index,tier] of PINE_TIERS.entries()) {
    const profile = snow
      ? [[.06,.26],[.64,.28],[.925,.35],[.87,.47],[.66,.61],[.29,.85],[0,1.02]]
      : [[.06,.0],[.72,.09],[1,.23],[.91,.38],[.69,.56],[.32,.77],[0,1.0]];
    const curve=new THREE.SplineCurve(profile.map(([radius,y])=>new THREE.Vector2(radius,y)));
    const contour=curve.getPoints(preview?5:mobile?9:13);
    for (const point of contour) point.x=Math.max(0,point.x);
    const geometry=new THREE.LatheGeometry(contour,preview?8:mobile?23:39);
    const p=geometry.attributes.position;
    const colors=new Float32Array(p.count*3);
    for (let i=0;i<p.count;i++) {
      const x=p.getX(i), y=p.getY(i), z=p.getZ(i), angle=Math.atan2(z,x);
      const edge=.087*Math.cos(angle*6+index*.97)+.042*Math.sin(angle*11-index);
      const curl=Math.hypot(x,z)*(.09*Math.cos(angle*6+index*.97)+.042*Math.sin(angle*3));
      const radius=tier.radius*(1+edge)*(snow?1.03:1);
      p.setXYZ(i,x*radius,tier.base+(y+curl)*tier.height,z*radius);
      const grain=.07*Math.sin(angle*22+y*18+index*7)+.065*Math.cos(angle*13-y*29);
      tint.copy(shade).lerp(light,THREE.MathUtils.clamp(.18+y*.66+edge*2+grain,0,1)).toArray(colors,i*3);
    }
    geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    tiers.push(geometry);
  }
  const result=mergeGeometries(tiers);
  tiers.forEach(geometry=>geometry.dispose());
  return result;
}

function contactShadows() {
  const grounds=FROST_TREES.map(({x,z,radius})=>[x,z,radius*3,radius*3]);
  for (const fort of FROST_FORTS) {
    for (const side of [-1,1]) grounds.push([fort.x,side*FROST_TOWER_Z,14,6.5]);
  }
  const shadows=grounds.map(([x,z,width,depth])=>{
    const geometry=new THREE.PlaneGeometry(width,depth,7,5).rotateX(-Math.PI/2).translate(x,0,z);
    const p=geometry.attributes.position;
    for (let i=0;i<p.count;i++) p.setY(i,floorY(p.getX(i),p.getZ(i))+.065);
    return geometry;
  });
  const geometry=mergeGeometries(shadows);
  shadows.forEach(shadow=>shadow.dispose());
  return new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({
    map:softSprite,color:0x426580,opacity:.46,transparent:true,depthWrite:false,
  }));
}

export function createFrostScenery(layout,texture,mobile) {
  const root=new THREE.Group();
  root.name='Frost forts and pine groves';
  root.add(contactShadows());
  const dummy=new THREE.Object3D(), tint=new THREE.Color();
  function batch(name,geometry,material,entries) {
    const mesh=new THREE.InstancedMesh(geometry,material,entries.length);
    mesh.name=name;
    for (const [index,{x,y,z,width,height,depth,yaw=0,roll=0,color}] of entries.entries()) {
      dummy.position.set(x,y,z);
      dummy.rotation.set(0,yaw,roll);
      dummy.scale.set(width,height,depth);
      dummy.updateMatrix();
      mesh.setMatrixAt(index,dummy.matrix);
      if (color!==undefined) mesh.setColorAt(index,tint.set(color));
    }
    mesh.computeBoundingSphere();
    root.add(mesh);
    return mesh;
  }
  const stones=layout.blocks.map(({ center,halfX,halfZ,verticalRadius,color })=>({
    ...center,width:halfX*2,height:verticalRadius*2,depth:halfZ*2,color,
  }));
  const masonry=batch('Ice forts and arch',new RoundedBoxGeometry(1,1,1,1,.044),iceMasonry(texture),stones);
  const snow=layout.blocks.filter(b=>b.snow).map(({center,halfX,halfZ,verticalRadius})=>({
    ...center,y:center.y+verticalRadius-.01,width:halfX*1.94,height:.14,depth:halfZ*1.92,
  }));
  for (const tree of FROST_TREES) {
    snow.push({x:tree.x,y:floorY(tree.x,tree.z)+.015,z:tree.z,width:tree.radius*1.38,height:.37,
      depth:tree.radius*1.23,yaw:tree.yaw});
  }
  batch('Drifts and frosted battlements',new THREE.SphereGeometry(.5,mobile?10:16,8),
    new THREE.MeshStandardMaterial({color:0xe3f4ff,roughness:.89}),snow);

  const treeInstances=FROST_TREES.map(tree=>({...tree,width:tree.radius,depth:tree.radius}));
  const bark=batch('Pine trunks',new THREE.CylinderGeometry(.13,.245,1,8),
    new THREE.MeshStandardMaterial({color:0x695141,roughness:.93}),
    treeInstances.map(tree=>({...tree,y:tree.y+tree.height*.233,height:tree.height*.47})));
  const pines=batch('Evergreen needles',pineGeometry(false,mobile),
    new THREE.MeshStandardMaterial({vertexColors:true,roughness:.91}),treeInstances);
  const snowCaps=batch('Snow on the pines',pineGeometry(true,mobile),
    new THREE.MeshStandardMaterial({vertexColors:true,roughness:.85,emissive:0x7295ae,emissiveIntensity:.13}),treeInstances);
  if (mobile) {
    pines.layers.set(PORTAL_DETAIL_LAYER);
    snowCaps.layers.set(PORTAL_DETAIL_LAYER);
    for (const snowy of [false,true]) {
      const preview=batch(snowy ? 'Portal snow caps' : 'Portal pine needles',pineGeometry(snowy,true,true),
        new THREE.MeshLambertMaterial({vertexColors:true}),treeInstances);
      preview.layers.set(PORTAL_PREVIEW_LAYER);
    }
  }

  const poles=[], lanterns=[], rings=[], fabric=[], base=[], icicles=[];
  for (const fort of FROST_FORTS) {
    const {side,x,flag,launch}=fort;
    const inner=x-side*3.66;
    for (const z of [-FROST_TOWER_Z,FROST_TOWER_Z]) {
      poles.push({x:inner,y:-1.35,z,width:1,height:2,depth:1});
      fabric.push({x:inner,y:-.66,z:z+.91,width:1.78,height:1,depth:1,yaw:Math.PI/2,color:flag});
      for (const [lampX,lampY] of [[inner-side*1.46,-6.03],[inner,-2.24]])
        lanterns.push({x:lampX,y:lampY,z,width:.45,height:.72,depth:.45,color:flag});
      for (let i=0;i<7;i++) {
        const height=.38+.72*Math.sin(i*6.29+z)**2;
        icicles.push({x:inner-side*1.03,y:-6.13-height*.48,z:z*.67+(i-3)*.24,
          width:.16+.07*(i%3),height,depth:.19});
      }
    }
    const scoopX=launch.x+side*.59;
    base.push({x:scoopX+side*.39,y:launch.y-1.34,z:launch.z,width:1.85,height:.70,depth:1.65,color:flag});
    rings.push({x:scoopX,y:launch.y,z:launch.z,width:1,height:1,depth:1,yaw:Math.PI/2,roll:side*.18});
    poles.push({x:scoopX+side*1.14,y:launch.y+.25,z:launch.z-.89,width:1.6,height:1.75,depth:1.6});
    lanterns.push({x:scoopX+side*1.14,y:launch.y+.99,z:launch.z-.89,width:.65,height:.68,depth:.65,color:flag});
  }
  batch('Flagpoles and brackets',new THREE.CylinderGeometry(.055,.083,1,7),
    new THREE.MeshStandardMaterial({color:0x4f6278,roughness:.48,metalness:.35}),poles);
  const banner=new THREE.PlaneGeometry(1,1,10,5);
  const cloth=banner.attributes.position;
  for (let i=0;i<cloth.count;i++) {
    const x=cloth.getX(i), y=cloth.getY(i), fraction=x+.5;
    cloth.setXYZ(i,x,y*(1-.38*fraction)+.09*fraction,.21*Math.sin(fraction*6)*(fraction+.17));
  }
  banner.computeVertexNormals();
  batch('Blue and amber fort flags',banner,
    new THREE.MeshStandardMaterial({roughness:.84,side:THREE.DoubleSide,emissive:0xb0bfce,emissiveIntensity:.12}),fabric);
  batch('Fort lanterns',new THREE.OctahedronGeometry(.67,0),
    new THREE.MeshBasicMaterial({color:0xffefd5}),lanterns);
  batch('Snowball scoop bases',new RoundedBoxGeometry(1,1,1,1,.10),
    new THREE.MeshStandardMaterial({roughness:.69,metalness:.04,color:0xbac0b5}),base);
  batch('Snowball scoops',new THREE.TorusGeometry(.78,.15,8,23),
    new THREE.MeshStandardMaterial({color:0xc5a179,roughness:.42,metalness:.38}),rings);
  batch('Gate icicles',new THREE.ConeGeometry(1,1,6).rotateZ(Math.PI),
    new THREE.MeshStandardMaterial({color:0xbbdef0,roughness:.23,metalness:.16}),icicles);

  return {root, solids:[masonry,bark,pines]};
}
