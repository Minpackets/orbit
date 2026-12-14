import * as THREE from 'three';
import { floorY, roofY, outsideArena, RADIUS as WORLD_RADIUS, HEIGHT as WORLD_HALF_HEIGHT } from './arena-shape.js';
import { touchesGardenTree } from './garden-tree.js';
import { SHOALS, spawnYaw } from './race-rules.js';
import { createFrostLayout } from './frost-arena.js';
import { createCityLayout } from './city-rules.js';
import { createTombLayout } from './tomb-rules.js';
import { createStationLayout, stationOpening } from './station-rules.js';
import { cubeOpening } from './cube-rules.js';

export function soloOpening(key, blockers) {
  if (key==='cube') {
    const {x,y,z}=cubeOpening(0);
    return {position:new THREE.Vector3(x,y,z),direction:new THREE.Vector3(0,0,-1)};
  }
  if (key==='city') return {position:new THREE.Vector3(-3.4,-8.6,18),direction:new THREE.Vector3(.11,.025,-1).normalize()};

  if (key==='station') {
    const {x,y,z,yaw}=stationOpening(0);
    return {position:new THREE.Vector3(x,y,z),direction:new THREE.Vector3(Math.sin(yaw),0,-Math.cos(yaw))};
  }
  if (key==='tomb') return {position:new THREE.Vector3(-8,-6.5,23),direction:new THREE.Vector3(0,.035,-1).normalize()};
  const [x,z,lateral]=key==='garden' ? [-8,12,.15] : key==='ice' ? [2,2,.56] : [0,0,.35];
  const position = new THREE.Vector3(x,-6,z);
  const direction = new THREE.Vector3(lateral,.08,-1).normalize();
  if (!blockers) return { position, direction };

  // Keep the usual start where possible. A low cave ridge can block the
  // first fruit, so face a nearby clear stretch without moving the terrain.
  const up = new THREE.Vector3(0,1,0);
  const heading = new THREE.Vector3(), sample = new THREE.Vector3();
  for (const rise of [0,2,4]) {
    position.y = -6 + rise;
    for (const turn of [0,.38,-.38,.76,-.76,1.5,-1.5,Math.PI]) {
      heading.copy(direction).applyAxisAngle(up,turn);
      let clear = true;
      for (let d = 0; d <= 3; d += .5) {
        sample.copy(position).addScaledVector(heading,d);
        if (terrainHit(key,blockers,sample,2) || outsideArena(key,sample,1.6)) {
          clear = false;
          break;
        }
      }
      if (clear) return { position, direction:heading };
    }
  }
  return { position, direction };
}
export function blockerAt(blockers,point,margin) {
  return blockers.find(({center,radius,verticalRadius,halfX,halfZ,taper})=>{
    const height=point.y-center.y;
    if (Math.abs(height)>=verticalRadius+margin) return false;
    const x=point.x-center.x, z=point.z-center.z;
    if (halfX!==undefined) return Math.abs(x)<halfX+margin && Math.abs(z)<halfZ+margin;
    const canopy=taper ? 1-.88*Math.max(0,Math.min(1,(height/verticalRadius+.52)/1.52)) : 1;
    return x*x+z*z<(radius*canopy+margin)**2;
  });
}

export function terrainHit(map,blockers,point,margin) {
  if (map==='garden' && touchesGardenTree(point,margin)) return 'tree';
  return blockerAt(blockers,point,margin) ? 'terrain' : null;
}

export function createArenaLayout(key,seed) {
  let state = seed >>> 0;
  const random = () => ((state = (Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  const rand = (lo,hi) => lo+(hi-lo)*random();
  const blockers=[], beds=[], ridges=[], stalEntries=[], vents=[], props=[], stems=[], crowns=[], rocks=[];
  if (key==='cube') return {blockers,beds,ridges,stalEntries,vents,props,stems,crowns,rocks,rim:[],placements:[]};
  if (key==='city' || key==='tomb' || key==='station') {
    const layout = key==='city' ? createCityLayout() : key==='tomb' ? createTombLayout() : createStationLayout();
    return {...layout,beds,ridges,stalEntries,vents,props,stems,crowns,rocks,rim:[],placements:[]};
  }
  const opening=soloOpening(key);
  const gardenOpening = key==='garden' ? new THREE.Line3(opening.position,
    opening.position.clone().addScaledVector(opening.direction,12)) : null;
  const closest = new THREE.Vector3();
  const randPosition = (minR = 10, maxR = WORLD_RADIUS - 8) => {
    const angle = random() * Math.PI * 2;
    const radius = rand(minR, maxR);
    return new THREE.Vector3(Math.cos(angle) * radius, -WORLD_HALF_HEIGHT, Math.sin(angle) * radius);
  };
  const obstacleCount = key === 'ice' ? 0 : key === 'crystal' ? 26 : key === 'reef' ? 16 : 14;
  const placements = [];
  for (let i = 0; i < obstacleCount; i++) {
    let p;
    if (i % 2 || !placements.length) {
      p = randPosition(10, WORLD_RADIUS - 8);
      if (Math.hypot(p.x - opening.position.x, p.z - opening.position.z) < 14) {
        const away = new THREE.Vector3(p.x, 0, p.z).normalize();
        p.x = away.x * 18; p.z = away.z * 18;
      }
    } else {
      // Cluster: every other drop grows next to an existing one, so growths
      // come in thickets instead of a lonely even sprinkle.
      const neighbor = placements[Math.floor(random() * placements.length)].position;
      p = neighbor.clone();
      p.x += rand(-4, 4); p.z += rand(-4, 4); p.y = -WORLD_HALF_HEIGHT;
      const r = Math.hypot(p.x, p.z);
      if (r < 10 || r > WORLD_RADIUS - 7) { p.x = neighbor.x; p.z = neighbor.z; }
    }
    const placement = { position: p, yaw: rand(0, Math.PI * 2), scale: rand(0.82, 1.22) };
    placements.push(placement);
  }

  const rim = Array.from({ length: key === 'ice' ? 0 : 54 }, (_, i) => {
    const angle = (i + .24 * Math.sin(i*7)) * Math.PI * 2 / 54;
    const radius = WORLD_RADIUS - 1.5 - 1.5 * Math.sin(i*2.4);
    const width = 2.9 + 1.35 * Math.sin(i*1.3);
    const height = 6.5 + 3.65 * Math.sin(i*1.81) + 1.8 * Math.cos(i*.48);
    const position = new THREE.Vector3(radius*Math.cos(angle), -WORLD_HALF_HEIGHT, radius*Math.sin(angle));
    blockers.push({ center: position.clone().add(new THREE.Vector3(0,height*.4,0)), radius:width*.85, verticalRadius:height*.45 });
    return { position, rotation:angle, scale:new THREE.Vector3(width,height,width), color:new THREE.Color().setScalar(.68+.19*Math.sin(i*3.2)) };
  });

  beds.push(...rim.filter((_,i)=>i%2===0));
  if (key !== 'ice') {
    const addRidge = (a, radius, length, thick, high, radial) => {
      const dir = radial
        ? new THREE.Vector3(Math.cos(a), 0, Math.sin(a))
        : new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
      const base = new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius);
      const lobes = Math.max(3, Math.round(length / 2.4));
      for (let s = 0; s < lobes; s++) {
        const t = s / (lobes - 1);
        const bulge = Math.sin(t * Math.PI);                     // tallest mid-ridge
        const r = thick * rand(.55, .8) * (.75 + .45 * bulge);
        const h = high * (.55 + .6 * bulge) * rand(.85, 1.1);
        const center = base.clone().addScaledVector(dir, (t - .5) * length);
        center.y = -WORLD_HALF_HEIGHT + h * .34;                 // sink the lobe into the floor
        if (gardenOpening) {
          gardenOpening.closestPointToPoint(center,true,closest);
          if (Math.hypot(center.x-closest.x,center.z-closest.z) < r+2.2 &&
            Math.abs(center.y-closest.y) < h*.5+2.2) continue;
        }
        ridges.push({
          position: center, rotation: random() * Math.PI * 2,
          scale: new THREE.Vector3(r * rand(1, 1.25), h * .55, r * rand(1, 1.25)),
          color: new THREE.Color().setScalar(.62 + .3 * Math.abs(Math.sin(center.x * 1.7 + center.z))),
        });
        blockers.push({ center: center.clone(), radius: r * .92, verticalRadius: h * .5 });
      }
    };
    // Each map gets its own architecture: reef stays open coral flats, the
    // cavern packs tight ridge rings - with stalactites above them, that
    // reads as tubes of connected caves.
    const ringPlan = key === 'crystal'
      ? [[13.5, 7, .55, .68, 15, 19], [21.5, 8, .55, .7, 16, 20]]
      : key === 'reef'
        ? [[15, 4, .38, .5, 7.5, 10], [22.5, 5, .38, .52, 9, 12]]
        : [[14, 5, .42, .56, 3.8, 6], [21, 6, .42, .56, 4.5, 7.5]];
    const finCount = key === 'crystal' ? 5 : key === 'reef' ? 2 : 3;
    for (const [ringR, segs, gLo, gHi, hLo, hHi] of ringPlan) {
      const phase = random() * Math.PI * 2;
      for (let i = 0; i < segs; i++) addRidge(
        phase + (i + rand(-.05, .05)) * Math.PI * 2 / segs,
        ringR + rand(-1.2, 1.2),
        2 * ringR * Math.sin(rand(gLo, gHi) * Math.PI / segs),
        rand(key === 'crystal' ? 4.4 : 3.4, key === 'crystal' ? 6 : 4.6), rand(hLo, hHi), false);
    }
    for (let i = 0; i < finCount; i++) addRidge(
      random() * Math.PI * 2, rand(15.5, 19),
      rand(5, 8), rand(3.8, 5), rand(key === 'crystal' ? 14 : 5, key === 'crystal' ? 18 : 8.5), true);
    beds.push(...ridges.filter((_,i)=>i%3===0));
    if (key==='crystal') {
      ridges.forEach((e, i) => {
        if (i % 2) return;
        const len = rand(4, 7), rad = rand(.55, 1.15);
        const center = new THREE.Vector3(e.position.x, roofY('crystal',e.position.x,e.position.z) - len / 2 + .3, e.position.z);
        stalEntries.push({ position: center, rotation: rand(0, 6.28), scale: new THREE.Vector3(rad, len, rad) });
        blockers.push({ center: center.clone(), radius: rad * .75, verticalRadius: len * .45 });
      });
    }
    if (key==='reef') {
      for (let i = 0; i < 6; i++) {
        let p, guard = 0;
        do {
          const a = random() * Math.PI * 2, r = rand(11, 33);
          p = new THREE.Vector3(Math.cos(a) * r, -WORLD_HALF_HEIGHT, Math.sin(a) * r);
        } while (++guard < 24 && blockerAt(blockers,p,2));
        vents.push({ x: p.x, z: p.z, r: rand(.5, 1.1) });
      }
    }
    // Nothing decorative should be buried in the ridges: nudge scatter
    // placements out of any rock or rim bulge they landed inside.
    for (const pl of placements) {
      for (let pass = 0; pass < 3; pass++)
        for (const o of blockers) {
          const dx = pl.position.x - o.center.x, dz = pl.position.z - o.center.z;
          const d = Math.hypot(dx, dz), need = o.radius + 2.6;
          if (d < need) { const k = need / (d || .01); pl.position.x = o.center.x + dx * k; pl.position.z = o.center.z + dz * k; }
        }
      const r = Math.hypot(pl.position.x, pl.position.z);
      if (r > WORLD_RADIUS - 5) { const k = (WORLD_RADIUS - 5) / r; pl.position.x *= k; pl.position.z *= k; }
    }
  }
  const frost = key==='ice' ? createFrostLayout() : null;
  if (frost) {
    SHOALS.filter(shoal=>Math.abs(shoal.z)>6).forEach((shoal,i)=>{
      const position = new THREE.Vector3(shoal.x,-WORLD_HALF_HEIGHT+shoal.height*.5,shoal.z);
      blockers.push({center:position,radius:shoal.radius,verticalRadius:shoal.height*.5});
      props.push({position,rotation:i*2.4,scale:new THREE.Vector3(shoal.radius,shoal.height*.5,shoal.radius)});
    });
    blockers.push(...frost.blockers);
  } else if (key==='reef') {
    placements.forEach((p,i)=>{
      const center=p.position.clone().add(new THREE.Vector3(0,1.85*p.scale,0));
      blockers.push({center,radius:1.1*p.scale,verticalRadius:1.85*p.scale});
      props.push({position:p.position,rotation:p.yaw,scale:p.scale,color:new THREE.Color(i%2?0xd77768:0xe3ae73)});
    });
  } else if (key==='crystal') {
    placements.forEach((p,i)=>{
      const size=rand(1.1,1.9), height=rand(1.35,2.2)*size*p.scale, radius=size*p.scale;
      const center=p.position.clone().add(new THREE.Vector3(0,height,0));
      blockers.push({center,radius:radius*.98,verticalRadius:height*.92});
      props.push({position:center,rotation:p.yaw,scale:new THREE.Vector3(radius,height,radius),
        color:new THREE.Color(i%2?0x9c8cdc:0x5daab3)});
    });
  } else {
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i], height = rand(6.8, 9.3), crownSize = rand(2.1, 3.1);
      const base = new THREE.Vector3(p.position.x, floorY(p.position.x, p.position.z), p.position.z);
      const trunkPos = base.clone().add(new THREE.Vector3(0, height / 2, 0));
      const crownPos = base.clone().add(new THREE.Vector3(0, height - 0.45, 0));
      if (gardenOpening) {
        gardenOpening.closestPointToPoint(crownPos,true,closest);
        if (crownPos.distanceTo(closest) < crownSize*p.scale+2.2) continue;
      }
      stems.push({ position: trunkPos, yaw: p.yaw, scale: new THREE.Vector3(p.scale, height, p.scale), color: new THREE.Color(i % 2 ? 0x958372 : 0x97816c) });
      crowns.push({ position: crownPos, yaw: p.yaw, scale: crownSize * p.scale, color: new THREE.Color(i % 2 ? 0xe1eddb : 0xffefc8) });
      blockers.push({ center: trunkPos.clone(), radius: .38 * p.scale, verticalRadius: height * .5 });
      blockers.push({ center: crownPos.clone(), radius: crownSize * p.scale * .95, verticalRadius: crownSize * p.scale * .9 });
    }
    for (let i = 0; i < 10; i++) {
      const p = randPosition(9, WORLD_RADIUS - 9), s = rand(.9, 1.7);
      const center = new THREE.Vector3(p.x, -WORLD_HALF_HEIGHT + s * .5, p.z);
      rocks.push({ position: center, rotation: rand(0, 6.28), scale: new THREE.Vector3(s * 1.4, s, s * 1.2), color: new THREE.Color(i % 2 ? 0x6d7c60 : 0x8a9578) });
      blockers.push({ center: center.clone(), radius: s * 1.15, verticalRadius: s * .6 });
    }
  }
  return {blockers,beds,placements,rim,ridges,stalEntries,vents,props,stems,crowns,rocks,frost};
}

// Start with a clear route through the same terrain used in solo. Each
// player's candidates stay in their quadrant, and are independent of join order.
export function racingOpening(map,blockers,slot,mode) {
  if (map==='cube') return cubeOpening(slot);
  if (map==='station') return stationOpening(slot);
  if (map==='city') {
    const [x,y,z,yaw]=[[-4.8,-8.6,17,0],[4.5,-8.6,-17,Math.PI],
      [5.9,-6.9,19,0],[-6.3,-6.9,-19,Math.PI]][slot];
    return {x,y,z,yaw,runway:12};
  }
  if (map==='tomb') {
    const [x,y,z,yaw] = [[-8,-6.5,23,0],[8.75,-6.5,-23,Math.PI],
      [-23,-3,23,0],[23,-3,-23,Math.PI]][slot];
    return {x,y,z,yaw,runway:12};
  }
  const angle=slot*Math.PI/2, yaw=spawnYaw(slot,mode,map);
  for (const runway of [12,8,5]) {
    for (const offset of [0,.29,-.29,.53,-.53]) {
      for (const height of [-2,2,5,8,0,10,-4]) {
        for (const radius of [17,20,15,23]) {
          const x=radius*Math.sin(angle+offset), z=radius*Math.cos(angle+offset);
          for (const turn of [0,.24,-.24,.48,-.48]) {
            const course=yaw-offset+turn;
            const dx=Math.sin(course), dz=-Math.cos(course);
            let safe=true;
            for (let d=-3;d<=runway;d+=.5) {
              const point={x:x+d*dx,y:height,z:z+d*dz};
              if (outsideArena(map,point,1) || terrainHit(map,blockers,point,1.2)) {safe=false;break;}
            }
            if (safe) return {x,y:height,z,yaw:course,runway};
          }
        }
      }
    }
  }
  return {x:17*Math.sin(angle),y:0,z:17*Math.cos(angle),yaw,runway:5};
}
