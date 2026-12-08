import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function createReefFish(count, clock) {
  const pigment = new THREE.Color();
  const flank = new THREE.Color(0xc0d5cc), back = new THREE.Color(0x1c596d), belly = new THREE.Color(0xd6dec0);
  const parts = [];
  function colorize(g, paint) {
    const p = g.attributes.position, colors = new Float32Array(p.count * 3);
    for (let i=0; i<p.count; i++) {
      paint(p.getX(i),p.getY(i),p.getZ(i)).toArray(colors,3*i);
    }
    g.setAttribute('color',new THREE.BufferAttribute(colors,3));
    g.deleteAttribute('uv'); parts.push(g);
  }
  const body = new THREE.SphereGeometry(1, 12, 8);
  const p = body.attributes.position;
  for (let i=0; i<p.count; i++) {
    const z = p.getZ(i), fullness = 1 - .31*z;
    p.setXYZ(i,p.getX(i)*.104*fullness,p.getY(i)*.162*fullness,z*.362);
  }
  body.computeVertexNormals();
  colorize(body,(x,y,z) => {
    pigment.copy(flank).lerp(back,THREE.MathUtils.smoothstep(y,.012,.11));
    pigment.lerp(belly,THREE.MathUtils.smoothstep(-y,.034,.15));
    const bar = Math.max(0,Math.cos(z*47+.2+y*4));
    return pigment.lerp(back,.45*bar**6*THREE.MathUtils.smoothstep(z,-.23,.02));
  });
  const tail = new THREE.Color(0xf4ce83), fin = new THREE.Color(0x64acb1);
  function fins(triangles, color) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(triangles.flat(),3));
    geometry.setIndex(triangles.map((_,i)=>i));
    geometry.computeVertexNormals();
    colorize(geometry,(_x,y,z)=>pigment.copy(color).lerp(flank,.48*Math.exp(-(y*y)*70)*(.7+z*.25)));
  }
  const fork = [0,0,.49], top = [0,.15,.662], bottom = [0,-.147,.65], root = [0,0,.295];
  fins([root,[0,.044,.39],top,root,top,fork,root,fork,bottom,root,bottom,[0,-.043,.39]],tail);
  fins([[0,.097,-.17],[0,.232,.07],[0,.105,.26],[0,-.082,.08],[0,-.148,.25],[0,-.062,.31]],fin);
  for (const side of [-1,1]) {
    fins([[side*.09,-.016,-.074],[side*.086,-.06,-.03],[side*.24,-.1,.15]],fin);
    const eye = new THREE.SphereGeometry(.034,6,4).translate(side*.078,.044,-.248);
    const iris = new THREE.Color(0xdfbe7e), pupil = new THREE.Color(0x10282e);
    colorize(eye,(x,y,z) => pigment.copy(iris).lerp(pupil,
      THREE.MathUtils.smoothstep(x*side,.087,.101) * (z < -.241 && y < .066 ? 1 : 0)));
  }
  const geometry = mergeGeometries(parts);
  parts.forEach(g=>g.dispose());
  const material = new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
  material.onBeforeCompile = shader => {
    shader.uniforms.swimTime=clock;
    shader.vertexShader='uniform float swimTime; varying float shimmer; varying vec3 localSkin;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
      localSkin = position;
      float phase = instanceMatrix[3].z * 0.45 + instanceMatrix[3].x * .22;
      transformed.x += sin(swimTime * 15. + phase - position.z * 7.)
        * pow(clamp((position.z + .1) * 1.3, 0., 1.), 2.) * .24;
      vec3 sight = normalize((modelViewMatrix * instanceMatrix * vec4(position,1.)).xyz);
      vec3 facing = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
      shimmer = pow(1. - abs(dot(facing,sight)),3.) + .18 * sin(swimTime*3. + phase);
      `);
    shader.fragmentShader='varying float shimmer; varying vec3 localSkin;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>', `float bars = smoothstep(.80,.97,cos(localSkin.z * 57. + localSkin.y * 4.));
      float mask = smoothstep(-.22,-.1,localSkin.z) * (1. - smoothstep(.17,.27,localSkin.z));
      outgoingLight *= 1. - .38 * bars * mask;
      outgoingLight += vec3(.069,.15,.15) * max(shimmer,0.);
      #include <opaque_fragment>`);
  };
  const mesh = new THREE.InstancedMesh(geometry,material,count);
  mesh.name = 'Reef shoals';
  return mesh;
}
