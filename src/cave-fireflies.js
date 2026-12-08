import * as THREE from 'three';

export function createCaveFireflies(count, clock) {
  const abdomen = new THREE.IcosahedronGeometry(1,0).scale(.083,.064,.115).translate(0,0,.08);
  const head = new THREE.IcosahedronGeometry(1,0).scale(.069,.054,.082).translate(0,0,-.083);
  const positions = [...abdomen.attributes.position.array, ...head.attributes.position.array];
  const abdomenEnd = abdomen.attributes.position.count, bodyEnd = positions.length/3;
  for (const side of [-1,1]) {
    positions.push(side*.025,0,-.07, side*.265,0,-.047, side*.181,0,.14,
      side*.025,0,-.07, side*.181,0,.14, side*.07,0,.087);
  }
  abdomen.dispose();
  head.dispose();

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  const parts = Float32Array.from({length:positions.length/3},(_,i)=>i<abdomenEnd?0:i<bodyEnd?1:2);
  geometry.setAttribute('part',new THREE.BufferAttribute(parts,1));
  const colors = new Float32Array(parts.length * 3);
  const palette = [new THREE.Color(0xe7ffbc), new THREE.Color(0x475539), new THREE.Color(0x92acaa)];
  parts.forEach((part,index)=>palette[part].toArray(colors,index*3));
  geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide, vertexColors: true, roughness: .45,
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.flyTime = clock;
    shader.vertexShader = 'attribute float part; uniform float flyTime;\n'
      + shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        if (part > 1.5) transformed.y += abs(position.x) * sin(flyTime * 47. + instanceMatrix[3].x);
      `);
  };
  const body = new THREE.InstancedMesh(geometry,material,count);
  body.name = 'Cave fireflies';
  body.receiveShadow = true;
  return body;
}
