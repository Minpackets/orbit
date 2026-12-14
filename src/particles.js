import * as THREE from 'three';
import { caveLightShape } from './cave-flashlight.js';
import { PORTAL_DETAIL_LAYER } from './portal-camera.js';

// Soft round mote sprite for dust/pollen, generated once so the build stays
// asset-free.
export const softSprite = (() => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.32)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
})();

// A bubble is a rim, not a dot: hollow centre, bright edge (total internal
// reflection) and a small highlight glint.
export const bubbleSprite = (() => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const ring = ctx.createRadialGradient(64, 64, 30, 64, 64, 62);
  ring.addColorStop(0, 'rgba(255,255,255,0)');
  ring.addColorStop(0.72, 'rgba(210,245,255,0.06)');
  ring.addColorStop(0.9, 'rgba(240,254,255,0.9)');
  ring.addColorStop(0.98, 'rgba(255,255,255,0.3)');
  ring.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = ring;
  ctx.beginPath(); ctx.arc(64, 64, 62, 0, 7); ctx.fill();
  const glint = ctx.createRadialGradient(44, 36, 0, 44, 36, 13);
  glint.addColorStop(0, 'rgba(255,255,255,0.95)');
  glint.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glint;
  ctx.beginPath(); ctx.arc(44, 36, 13, 0, 7); ctx.fill();
  return new THREE.CanvasTexture(canvas);
})();

// Drifting weather per map. The reef renders in three size layers - crisp
// far bubbles, mid, and big translucent near ghosts - so it has depth.
const AMBIENCE = {
  reef: { rise: 1.15, drift: 0.55, layers: [
    { sprite: bubbleSprite, color: 0xbfeeff, size: 0.36, opacity: 0.55, share: 0.45 },
    { sprite: bubbleSprite, color: 0xd8f6ff, size: 0.7, opacity: 0.42, share: 0.35 },
    { sprite: bubbleSprite, color: 0xeafcff, size: 1.15, opacity: 0.16, share: 0.2 },
  ] },
  crystal: { rise: -0.16, drift: 0.18, layers: [
    { sprite: softSprite, color: 0xffdeb5, size: 0.19, opacity: 0.49, share: 1 },
  ] },
  ice: { rise: -0.72, drift: 0.74, layers: [
    { sprite: softSprite, color: 0xe4f6ff, size: 0.21, opacity: 0.78, share: 0.84 },
    { sprite: softSprite, color: 0xc3deff, size: 0.45, opacity: 0.38, share: 0.16 },
  ] },
  city: { rise: .12, drift: .45, layers: [
    { sprite: softSprite, color: 0xffdfb9, size: .10, opacity: .32, share: 1 },
  ] },
  station: {layers:[]},
  cube: {layers:[]},
  tomb: {layers:[]}, // The tomb scatters its own warm dust.
  garden: { rise: 0.24, drift: 0.4, layers: [
    { sprite: softSprite, color: 0xffe9a8, size: 0.3, opacity: 0.55, share: 0.7 },
    { sprite: softSprite, color: 0xfff3cf, size: 0.16, opacity: 0.5, share: 0.3 },
  ] },
};

export function createAmbience(world, mobile) {
  const TOTAL = mobile ? 260 : 520;
  const eye={value:new THREE.Vector3()}, heading={value:new THREE.Vector3()}, cavern={value:0};
  const glow={value:new THREE.Vector3()};
  const emptyLamp = new THREE.Vector3();
  const rivalCount = {value:0};
  const rivalOrigins = {value:Array(3).fill(emptyLamp)};
  const rivalDirections = {value:Array(3).fill(emptyLamp)};
  // Sunlit petals tumble separately from the pollen and are batched together.
  const petalMesh=new THREE.InstancedMesh(new THREE.SphereGeometry(1,6,3),
    new THREE.MeshBasicMaterial({color:0xffc5b2}),mobile?24:48);
  petalMesh.frustumCulled=false;
  petalMesh.layers.set(PORTAL_DETAIL_LAYER);
  const dummy=new THREE.Object3D();
  world.add(petalMesh);
  let cfg = AMBIENCE.reef;
  let time = 0;
  const clouds = [0, 1, 2].map(() => {
    const positions = new Float32Array(TOTAL * 3);
    const seeds = new Float32Array(TOTAL);
    for (let i = 0; i < TOTAL; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.sqrt(Math.random()) * 37;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = Math.random() * 26 - 13;
      positions[i * 3 + 2] = Math.sin(angle) * radius;
      seeds[i] = Math.random() * Math.PI * 2;
    }
    const geometry = new THREE.BufferGeometry();
    const attribute = new THREE.BufferAttribute(positions, 3);
    attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', attribute);
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 60);
    const material = new THREE.PointsMaterial({
      transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, sizeAttenuation: true,
    });
    material.onBeforeCompile=shader=>{
      shader.uniforms.torchEye=eye;shader.uniforms.torchDirection=heading;shader.uniforms.caveMode=cavern;
      shader.uniforms.glowOrigin=glow;
      shader.uniforms.rivalCount=rivalCount;
      shader.uniforms.rivalOrigins=rivalOrigins;
      shader.uniforms.rivalDirections=rivalDirections;
      shader.vertexShader=`
        varying float moteLight;
        uniform vec3 torchEye,torchDirection,glowOrigin,rivalOrigins[3],rivalDirections[3];
        uniform float caveMode;
        uniform int rivalCount;
        float litDust(vec3 ray, vec3 heading, float startFade, float endFade) {
          float d=max(.01,length(ray));
          return smoothstep(${caveLightShape.outer.toFixed(6)},${caveLightShape.inner.toFixed(6)},dot(ray/d,heading))
            *(1.-smoothstep(startFade,endFade,d));
        }
      `+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        moteLight=1.;
        if(caveMode>.5) {
          float nearby=.32*(1.-smoothstep(1.,${caveLightShape.glowRange.toFixed(1)},distance(position,glowOrigin)));
          moteLight=max(nearby,litDust(position-torchEye,torchDirection,9.,24.));
          for(int i=0;i<3;i++) {
            if(i>=rivalCount) break;
            float rival=.62*litDust(position-rivalOrigins[i],rivalDirections[i],6.,${caveLightShape.rivalRange.toFixed(1)});
            moteLight=max(moteLight,rival);
          }
        }
      `);
      shader.fragmentShader='varying float moteLight;\n'+shader.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a*=moteLight;\n#include <opaque_fragment>');
    };
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.layers.set(PORTAL_DETAIL_LAYER);
    world.add(points);
    return { points, material, attribute, seeds, count: TOTAL };
  });
  return {
    setMap(key) {
      cfg = AMBIENCE[key] || AMBIENCE.reef;
      petalMesh.visible=key==='garden';cavern.value=key==='crystal'?1:0;
      clouds.forEach((cloud, i) => {
        const layer = cfg.layers[i];
        cloud.points.visible = !!layer;
        if (!layer) return;
        cloud.material.map = layer.sprite;
        cloud.material.needsUpdate = true; // null->texture map swap recompiles
        cloud.material.color.setHex(layer.color);
        cloud.material.size = layer.size;
        cloud.material.opacity = layer.opacity;
        cloud.count = Math.max(1, Math.round(layer.share * TOTAL));
        cloud.points.geometry.setDrawRange(0,cloud.count);
      });
    },
    setRivalLamps(lamps) {
      rivalCount.value = Math.min(lamps.length,3);
      for(let i=0;i<3;i++) {
        rivalOrigins.value[i] = lamps[i]?.origin ?? emptyLamp;
        rivalDirections.value[i] = lamps[i]?.direction ?? emptyLamp;
      }
    },
    update(dt,origin,direction,glowOrigin) {
      eye.value.copy(origin);heading.value.copy(direction);glow.value.copy(glowOrigin);
      if(petalMesh.visible){
        for(let i=0;i<petalMesh.count;i++){
          const phase=i*2.39996, radius=6+(i*7.31)%28;
          dummy.position.set(radius*Math.cos(phase)+1.7*Math.sin(time*.44+phase),
            13-((i*3.17+time*.59)%25),radius*Math.sin(phase)+.8*Math.cos(time*.55+phase));
          dummy.rotation.set(phase+time*.9,.3*time+phase,time*.63+phase);
          dummy.scale.set(.10,.028,.17);dummy.updateMatrix();petalMesh.setMatrixAt(i,dummy.matrix);
        }
        petalMesh.instanceMatrix.needsUpdate=true;
      }
      time += Math.min(dt, 0.1);
      for (const cloud of clouds) {
        if (!cloud.points.visible) continue;
        const p = cloud.attribute.array;
        for (let i = 0; i < cloud.count; i++) {
          const s = cloud.seeds[i], j = i * 3;
          p[j] += Math.sin(time * 0.7 + s) * cfg.drift * dt;
          p[j + 1] += cfg.rise * dt * (0.75 + 0.5 * Math.sin(s * 3 + time));
          p[j + 2] += Math.cos(time * 0.55 + s * 1.7) * cfg.drift * dt;
          if (p[j + 1] > 13.4) p[j + 1] = -13.4;
          else if (p[j + 1] < -13.4) p[j + 1] = 13.4;
          const d2 = p[j] * p[j] + p[j + 2] * p[j + 2];
          if (d2 > 37 * 37) { const k = 37 / Math.sqrt(d2); p[j] *= k; p[j + 2] *= k; }
        }
        cloud.attribute.needsUpdate = true;
      }
    },
  };
}

// The snake breathes bubbles in the reef: a short rising, wobbling trail
// released from the mouth while swimming.
export function createBreath(world) {
  const N = 110;
  const positions = new Float32Array(N * 3).fill(1e4);
  const vel = new Float32Array(N * 3);
  const life = new Float32Array(N);
  const geometry = new THREE.BufferGeometry();
  const attribute = new THREE.BufferAttribute(positions, 3);
  attribute.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', attribute);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 130);
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({
    map: bubbleSprite, color: 0xd8f6ff, size: .3, transparent: true, opacity: .8,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  }));
  points.frustumCulled = false;
  points.visible = false;
  world.add(points);
  let cursor = 0, emit = 0, t = 0;
  return {
    setActive(on) { points.visible = on; },
    update(dt, origin, swimming) {
      if (!points.visible) return;
      t += Math.min(dt, .1);
      if (swimming) {
        emit += dt * 16;
        while (emit >= 1) {
          emit -= 1;
          const i = cursor++ % N, j = i * 3;
          positions[j] = origin.x + (Math.random() - .5) * .5;
          positions[j + 1] = origin.y + (Math.random() - .5) * .35;
          positions[j + 2] = origin.z + (Math.random() - .5) * .5;
          vel[j] = (Math.random() - .5) * .5;
          vel[j + 1] = 1.4 + Math.random();
          vel[j + 2] = (Math.random() - .5) * .5;
          life[i] = 1;
        }
      }
      const p = attribute.array;
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) { p[i * 3 + 1] = 1e4; continue; }
        life[i] -= dt / 2.8;
        const j = i * 3;
        p[j] += (vel[j] + Math.sin(t * 4 + i) * .4) * dt;
        p[j + 1] += vel[j + 1] * dt;
        p[j + 2] += (vel[j + 2] + Math.cos(t * 3.4 + i * 1.3) * .4) * dt;
        if (life[i] <= 0) p[j + 1] = 1e4;
      }
      attribute.needsUpdate = true;
    },
  };
}

// Seafloor bubble vents: columns of rising, spiralling bubbles anchored to
// chosen floor spots. One point cloud, parked off-stage when a vent is unused.
export function createBubbleVents(world, floorY) {
  const MAX = 7, PER = 26, RISE = 10;
  const positions = new Float32Array(MAX * PER * 3);
  const seeds = new Float32Array(MAX * PER);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random() * 997;
  const geometry = new THREE.BufferGeometry();
  const attribute = new THREE.BufferAttribute(positions, 3);
  attribute.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', attribute);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 90);
  const material = new THREE.PointsMaterial({
    map: bubbleSprite, color: 0xcdf7ff, size: 0.34, transparent: true, opacity: 0.65,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.visible = false;
  world.add(points);
  let vents = [];
  let time = 0;
  return {
    setVents(list) {
      vents = list;
      points.visible = vents.length > 0;
    },
    update(dt) {
      if (!points.visible) return;
      time += Math.min(dt, 0.1);
      const p = attribute.array;
      for (let v = 0; v < MAX; v++) {
        const vent = vents[v];
        for (let k = 0; k < PER; k++) {
          const i = v * PER + k, j = i * 3;
          if (!vent) { p[j + 1] = 1e4; continue; }
          const cyc = (time * (0.32 + (seeds[i] % 1) * 0.38) + seeds[i]) % 1;
          const ang = seeds[i] * 9 + cyc * 5 + k * 2.4;
          const rad = (0.15 + cyc * 1.05) * vent.r;
          p[j] = vent.x + Math.cos(ang) * rad;
          p[j + 1] = floorY + cyc * RISE;
          p[j + 2] = vent.z + Math.sin(ang) * rad;
        }
      }
      attribute.needsUpdate = true;
    },
  };
}
