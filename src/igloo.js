import * as THREE from 'three';

export function iglooMaterial(frost, clock, wall) {
  return new THREE.ShaderMaterial({
    name: wall ? 'Igloo wall courses' : 'Igloo dome courses',
    uniforms: { frost: {value:frost}, time: clock },
    defines: wall ? { IGLOO_WALL:1 } : {},
    vertexShader: `
      varying vec2 courseUV;
      varying vec3 site, shellNormal;
      void main() {
        courseUV = uv;
        site = (modelMatrix * vec4(position,1.)).xyz;
        shellNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D frost;
      uniform float time;
      varying vec2 courseUV;
      varying vec3 site, shellNormal;

      void main() {
        float u = courseUV.x;
        #ifdef IGLOO_WALL
          float course = courseUV.y*4.;
          float bricks = 44.;
        #else
          float course = courseUV.y*13.;
          float rowCenter = (floor(course)+.5)/13.;
          float bricks = max(5., floor(44.*sin(rowCenter*1.5708)+.5));
        #endif
        float layer = floor(course);
        vec2 masonry = vec2(u*bricks + .5*mod(layer,2.),course);
        vec2 cell = fract(masonry)-.5;
        vec2 rounded = abs(cell)-vec2(.412,.386);
        float edge = length(max(rounded,0.)) + min(max(rounded.x,rounded.y),0.);
        float aa = clamp(fwidth(edge),.006,.082);
        float block = 1.-smoothstep(.051-aa,.061+aa,edge);
        float bevel = smoothstep(.030,.102,edge)*block;
        float joint = smoothstep(.043,.092,edge);
        vec2 id = vec2(mod(floor(masonry.x),bricks),layer);
        float variance = fract(sin(dot(id,vec2(27.17,69.83)))*43758.5453);
        vec3 grain = texture2D(frost,vec2(masonry.x*.53,course*.57)).rgb;
        float aurora = sin(site.x*.134 + site.z*.21 + .9*sin(site.y*.29-time*.12));
        float green = smoothstep(-.22,.93,aurora);
        float violet = .5+.5*sin(site.x*.20-site.z*.12+site.y*.18+time*.09);
        vec3 transmitted = mix(vec3(.052,.26,.46),vec3(.13,.55,.62),green*.73);
        transmitted = mix(transmitted,vec3(.20,.23,.47),violet*.34);
        float slabShade = .74+.39*variance+.18*cos(cell.y*3.14);
        vec3 ice = transmitted*slabShade*(grain*.69+.31);
        float sheen=1.-abs(dot(normalize(shellNormal),normalize(cameraPosition-site)));
        ice += vec3(.14,.26,.32)*pow(sheen,3.)*.46;
        ice += vec3(.32,.47,.56)*bevel*(.76+.23*cell.y);
        ice = mix(ice, vec3(.039,.125,.225) + vec3(.02,.12,.16)*green, joint*.84);
        #ifndef IGLOO_WALL
          float crown = length(site.xz);
          float rosette = abs(crown - 4.75 - .25*cos(u*50.26548));
          float ring = 1. - smoothstep(.095,.28,rosette);
          float innerRing = 1. - smoothstep(.078,.19, abs(crown-2.82));
          float center = 1. - smoothstep(.15,6.6,crown);
          ice += vec3(.25,.47,.64)*(center*.79 + .92*ring + .71*innerRing);
          ice += vec3(.09,.32,.39)*center*sin(u*25.13274+time*.22)*center;
        #endif
        gl_FragColor = vec4(ice,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function icePillarGeometry() {
  const rim = [
    [.61,-1],[.88,-.89],[1,-.63],[.97,-.14],[.85,.39],
    [.72,.65],[.48,.9],[.19,1],[0,1],
  ].map(([r,y])=>new THREE.Vector2(r,y));
  const geometry = new THREE.LatheGeometry(rim,8);
  const p = geometry.attributes.position;
  const colors = [];
  const dull = new THREE.Color(0x7eaccd), clear = new THREE.Color(0xd4f5ff), tint = new THREE.Color();
  for (let i=0; i<p.count; i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    const edge = Math.sin(Math.atan2(z,x)*3.05+.08)*.085;
    p.setXYZ(i,x*(1+edge)+.20*(y+.2)**2,y,z*(1+edge)-.12*(y+.34)**2);
    tint.copy(dull).lerp(clear,.26+(.5+.5*y)*.55+.18*Math.cos(8*y+x));
    colors.push(tint.r,tint.g,tint.b);
  }
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  return geometry;
}
