import * as THREE from 'three';

const mouthWaves = [[.085, 5, .7], [.052, 9, 1.8]];
export const mouthWidth = 2.98;
export const mouthHeight = 2.83;
export function mouthRadius(angle) {
  return mouthWaves.reduce((radius, [size, frequency, phase]) =>
    radius + size * Math.sin(frequency * angle + phase), 1);
}

let texture;
export function wallFractureTexture() {
  if (texture) return texture;
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.lineJoin = ctx.lineCap = 'round';

  // One uneven break through the rock with fine fractures at its elbows.
  const cracks = [
    [[127,20,0],[137,37,2.2],[137,58,5],[156,79,8],[146,104,10],
      [173,127,11],[162,152,9],[180,167,7],[166,186,6],[183,210,3],[187,239,0]],
    [[156,79,4],[183,67,4.5],[204,69,4],[224,48,2.5],[246,43,0]],
    [[146,104,5],[123,113,5],[112,132,4],[87,128,3],[63,144,0]],
    [[173,127,5],[199,123,4.6],[217,139,3.4],[244,146,2],[269,143,0]],
    [[180,167,4],[211,178,4],[221,199,2.4],[239,204,0]],
    [[166,186,3],[143,193,3],[136,212,2],[115,226,0]],
    [[112,132,2.4],[105,151,2],[84,159,0]],
    [[217,139,2.3],[233,128,2],[252,127,0]],
    [[137,58,2.8],[116,52,2],[105,39,0]],
  ];
  function draw(path, color, scale, shiftX=0, shiftY=0) {
    ctx.fillStyle = color;
    const edge = (i, side) => {
      const [x,y,width] = path[i];
      const first = path[Math.max(0,i-1)], last = path[Math.min(path.length-1,i+1)];
      const dx = last[0]-first[0], dy = last[1]-first[1], length = Math.hypot(dx,dy);
      return [x + shiftX - side*dy/length*width*scale*.5,
        y + shiftY + side*dx/length*width*scale*.5];
    };
    ctx.beginPath();
    ctx.moveTo(...edge(0,1));
    for (let i=1;i<path.length;i++) ctx.lineTo(...edge(i,1));
    for (let i=path.length-1;i>=0;i--) ctx.lineTo(...edge(i,-1));
    ctx.closePath();
    ctx.fill();
  }
  for (const path of cracks) draw(path,'rgba(172,174,176,.44)',1.46,-1.6,-1.9);
  for (const path of cracks) draw(path,'rgba(54,51,54,.72)',1.24,1.2,1.3);
  for (const path of cracks) draw(path,'#131116',.81);
  texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function createCaveFault() {
  const entrance = { value:new THREE.Vector4(1,0,1,0) };
  const exit = { value:new THREE.Vector4(1,0,1,0) };
  const size = { value:new THREE.Vector2(1,1) };
  const open = { value:0 };
  const enabled = { value:0 };
  const waves = mouthWaves.map(([amplitude,frequency,phase]) =>
    `${amplitude} * sin(${frequency.toFixed(1)} * a + ${phase})`).join(' + ');
  const projection = `
    varying vec3 faultPosition;
    uniform vec4 faultEntrance, faultExit;
    uniform vec2 faultSize;
    uniform float faultOpen, faultEnabled;
    vec2 faultCoordinates(vec4 seat) {
      vec2 xz = faultPosition.xz;
      float angle = atan(dot(xz, vec2(-seat.y, seat.x)), dot(xz, seat.xy));
      return vec2(angle * seat.z, faultPosition.y - seat.w);
    }
    float faultMouth(vec2 offset) {
      vec2 point = offset / vec2(${mouthWidth}, ${mouthHeight});
      float a = atan(point.y, point.x);
      return length(point) - (1.0 + ${waves});
    }
  `;
  function attach(material, depth=false) {
    const compile=material.onBeforeCompile;
    const cacheKey=material.customProgramCacheKey();
    material.customProgramCacheKey=()=>cacheKey+'-cave-fault';
    material.onBeforeCompile=shader=>{
      compile(shader);
      Object.assign(shader.uniforms,{
        faultEntrance:entrance, faultExit:exit, faultSize:size, faultOpen:open, faultEnabled:enabled,
      });
      shader.vertexShader='varying vec3 faultPosition;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nfaultPosition = (modelMatrix * vec4(position,1.0)).xyz;');
      shader.fragmentShader=projection+shader.fragmentShader.replace('#include <alphatest_fragment>',`
        #include <alphatest_fragment>
        if (faultOpen > .5 && (faultMouth(faultCoordinates(faultEntrance)) < 0.0
          || faultMouth(faultCoordinates(faultExit)) < 0.0)) discard;
      `);
      if (depth) return;
      shader.uniforms.faultCrack={value:wallFractureTexture()};
      shader.fragmentShader='uniform sampler2D faultCrack;\n'+shader.fragmentShader.replace(
        '#include <opaque_fragment>',`
          vec2 faultUV = faultCoordinates(faultEntrance) / faultSize + .5;
          if (faultEnabled > .5 && faultOpen < .5 && all(greaterThan(faultUV, vec2(0.0)))
            && all(lessThan(faultUV, vec2(1.0)))) {
            vec4 crack = texture2D(faultCrack,faultUV);
            outgoingLight *= mix(1.0, .125 + 3.9 * crack.r, crack.a);
          }
          #include <opaque_fragment>
        `);
    };
  }
  function set(plan, opened=false) {
    enabled.value=Number(Boolean(plan));
    open.value=Number(Boolean(plan) && opened);
    if (!plan) return;
    for (const [uniform,place] of [[entrance,plan.entry],[exit,plan.exit]]) {
      uniform.value.set(Math.cos(place.bearing),Math.sin(place.bearing),place.radius,place.position.y);
    }
    size.value.set(plan.entry.wide,plan.entry.tall);
  }
  return { attach, set };
}
