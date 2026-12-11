import * as THREE from 'three';
import { woodPaths, leafTips } from './garden-tree.js';
import { PORTAL_DETAIL_LAYER, PORTAL_PREVIEW_LAYER } from './portal-camera.js';

const TAU = Math.PI * 2;

function barkGeometry(sides=22, ringSpan=1.35) {
  const positions = [], colors = [], indices = [], uvs = [];
  const shade = new THREE.Color(), dark = new THREE.Color(0x382a23), pale = new THREE.Color(0xa57852);
  const moss = new THREE.Color(0x617944);
  const right = new THREE.Vector3(), across = new THREE.Vector3(), tangent = new THREE.Vector3();
  for (const [k,path] of woodPaths.entries()) {
    // Subdivide long spans to carry twisting furrows continuously around bends.
    const rings = [];
    for (let j = 0; j < path.length-1; j++) {
      const a=path[j], b=path[j+1];
      const sections = Math.ceil(Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)/ringSpan);
      for (let s=0; s<sections; s++) {
        const t=s/sections;
        rings.push({ v:new THREE.Vector3(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t), r:a.r+(b.r-a.r)*t });
      }
    }
    const end=path.at(-1);
    rings.push({v:new THREE.Vector3(end.x,end.y,end.z),r:end.r});
    const base = positions.length/3;
    for (let j=0; j<rings.length; j++) {
      const {v,r}=rings[j];
      tangent.subVectors(rings[Math.min(j+1,rings.length-1)].v,rings[Math.max(j-1,0)].v).normalize();
      if (j === 0) right.set(1,0,0);
      right.addScaledVector(tangent,-right.dot(tangent)).normalize();
      across.crossVectors(tangent,right);
      for (let s=0; s<=sides; s++) {
        const a=TAU*s/sides, ripple=.5+.5*Math.cos(9*a+.45*Math.sin(v.y*.44+k)+k);
        const radius=r*(.94+.066*ripple+.025*Math.cos(3*a+k));
        const dx=right.x*Math.cos(a)+across.x*Math.sin(a), dy=right.y*Math.cos(a)+across.y*Math.sin(a);
        const dz=right.z*Math.cos(a)+across.z*Math.sin(a);
        positions.push(v.x+dx*radius,v.y+dy*radius,v.z+dz*radius);
        uvs.push(s/sides,v.y*.22+Math.hypot(v.x,v.z)*.13);
        const mottling = .5+.5*Math.cos(5*a + v.y*.31 + v.x*.46);
        const mossCover = Math.max(0,dy)*.35 + .55*mottling*Math.max(0,1-(v.y+13)*.26);
        shade.copy(dark).lerp(pale,.11+.56*ripple+.19*mottling).lerp(moss,mossCover);
        colors.push(shade.r,shade.g,shade.b);
        if (j+1<rings.length && s<sides) {
          const stride=sides+1, n=base+j*stride+s;
          indices.push(n,n+1,n+stride, n+1,n+stride+1,n+stride);
        }
      }
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  g.setIndex(indices);g.computeVertexNormals();
  return g;
}

// Overlapping sprays of folded leaves leave glimpses of sky between the forks.
function leafSpray(count=100) {
  const positions=[], colors=[];
  const c=new THREE.Color(), olive=new THREE.Color(0x497345), lime=new THREE.Color(0xc3c76b);
  for(let i=0;i<count;i++) {
    const a=i*2.39996, r=Math.sqrt((i+.5)/count), x=Math.cos(a)*r, z=Math.sin(a)*r;
    const y=.41*(1-r*r)+.29*Math.sin(i*5.1);
    const len=.20+.15*(.5+.5*Math.sin(i*3.3)), w=.38*len;
    const dx=Math.cos(a+.6), dz=Math.sin(a+.6);
    const base=[x,y,z], tip=[x+dx*len,y+.055,z+dz*len];
    const mid=[x+dx*len*.47,y+.07,z+dz*len*.47];
    const left=[mid[0]-dz*w,mid[1]-.055,mid[2]+dx*w], right=[mid[0]+dz*w,mid[1]-.055,mid[2]-dx*w];
    c.copy(olive).lerp(lime,.18+.64*(.5+.5*Math.sin(i*1.91)));
    for(const [v,light] of [[base,.66],[mid,1],[left,.88],[left,.88],[mid,1],[tip,1.04],
      [base,.66],[right,.74],[mid,1],[mid,1],[right,.74],[tip,1.04]]) {
      positions.push(...v);colors.push(c.r*light,c.g*light,c.b*light);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();return g;
}

export function gardenOak(mobile, clock) {
  const oak=new THREE.Group();
  oak.name='Conservatory oak';
  const barkMaterial = new THREE.MeshStandardMaterial({vertexColors:true, roughness:.91});
  barkMaterial.onBeforeCompile = shader => {
    shader.fragmentShader = 'varying vec2 barkUV;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float grain = sin(barkUV.x*175. + .6*sin(barkUV.y*8.)) * sin(barkUV.x*256. + barkUV.y*2.8);
      float pits = .5+.5*sin(barkUV.y*192. + sin(barkUV.x*196.)*3.);
      diffuseColor.rgb *= .9 + .15 * grain - .055 * pits;
    `);
    shader.vertexShader = 'varying vec2 barkUV;\n' + shader.vertexShader.replace(
      '#include <uv_vertex>', '#include <uv_vertex>\nbarkUV = uv;');
  };
  const bark = new THREE.Mesh(barkGeometry(),barkMaterial);
  oak.add(bark);
  const layers=mobile?3:5;
  const leafMaterial = new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  leafMaterial.onBeforeCompile = shader => {
    shader.uniforms.canopyTime = clock;
    shader.vertexShader = 'uniform float canopyTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      transformed.y += .065 * sin(instanceMatrix[3].x * .52 + canopyTime * 1.45 + position.x * 2.);
    `);
  };
  const foliage=new THREE.InstancedMesh(leafSpray(),leafMaterial,leafTips.length*layers);
  const dummy=new THREE.Object3D();
  let idx=0;
  for(const [i,tip] of leafTips.entries()) for(let j=0;j<layers;j++) {
    const a=i*2.4+j*TAU/layers;
    const width=1.7+.55*Math.sin(i+j)**2;
    dummy.position.set(tip.x+.94*Math.cos(a),Math.min(19.1,tip.y)+.32*Math.sin(a),tip.z+.94*Math.sin(a));
    dummy.rotation.set(.16*Math.cos(a),a,.17*Math.sin(a));
    dummy.scale.set(width,1.5,width*.86);
    dummy.updateMatrix();foliage.setMatrixAt(idx++,dummy.matrix);
  }
  oak.add(foliage);
  if (mobile) {
    bark.layers.set(PORTAL_DETAIL_LAYER);
    foliage.layers.set(PORTAL_DETAIL_LAYER);
    const previewBark=new THREE.Mesh(barkGeometry(8,2.6),new THREE.MeshLambertMaterial({vertexColors:true}));
    const previewLeaves=new THREE.InstancedMesh(leafSpray(24),
      new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}),leafTips.length);
    for (let i=0;i<leafTips.length;i++) {
      foliage.getMatrixAt(i*layers,dummy.matrix);
      previewLeaves.setMatrixAt(i,dummy.matrix);
    }
    previewBark.layers.set(PORTAL_PREVIEW_LAYER);
    previewLeaves.layers.set(PORTAL_PREVIEW_LAYER);
    oak.add(previewBark,previewLeaves);
  }
  return oak;
}
