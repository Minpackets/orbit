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
  const bodyGeometry = new THREE.BufferGeometry();
  bodyGeometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  const parts = Float32Array.from({length:positions.length/3},(_,i)=>i<abdomenEnd?0:i<bodyEnd?1:2);
  bodyGeometry.setAttribute('part',new THREE.BufferAttribute(parts,1));
  const bodyMaterial = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { time: clock, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) },
    fog: true,
    vertexShader: `
      #include <fog_pars_vertex>
      attribute float part;
      uniform float time;
      varying vec3 ink;
      void main() {
        vec3 p = position;
        if (part > 1.5) p.y += abs(p.x) * sin(time * 47. + instanceMatrix[3].x);
        ink = part < .5 ? instanceColor * 2.6 : part < 1.5 ? vec3(.07,.087,.08)
          : .25 * instanceColor + vec3(.055,.065,.09);
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(p,1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <fog_pars_fragment>
      varying vec3 ink;
      void main() {
        gl_FragColor = vec4(ink,1.);
        #include <fog_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const body = new THREE.InstancedMesh(bodyGeometry,bodyMaterial,count);
  body.name = 'Cave fireflies';
  const halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 disc;
      varying vec3 light;
      varying float strength;
      void main() {
        disc = uv * 2. - 1.;
        light = instanceColor;
        vec4 eye = modelViewMatrix * instanceMatrix[3];
        float size = length(instanceMatrix[0].xyz);
        strength = size * exp(eye.z * .043);
        eye.xy += position.xy * (size * .43 + .18);
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      varying vec2 disc;
      varying vec3 light;
      varying float strength;
      void main() {
        float r = length(disc);
        float glow = exp(-6. * r) * (1. - smoothstep(.58,1.,r));
        gl_FragColor = vec4(light, glow * strength * 1.35);
        #include <colorspace_fragment>
      }`,
  }),count);
  halo.name='Firefly halos';
  return {body, halo};
}
