import { outsideArena } from './arena-shape.js';
import { terrainHit } from './arena-layout.js';
import { CITY_BOUNDS, CITY_ROAD } from './city-rules.js';
import { stationPoint } from './station-rules.js';

export const SNAKE_LETTERS = 'SNAKE';
export const LETTER_HUNTS = {
  reef: { name:'Reef Letter Hunt', time:23, pet:'octopus' },
  crystal: { name:'Cavern Letter Hunt', time:33, pet:'bat-pup' },
  garden: { name:'Garden Letter Hunt', time:27, pet:'owl' },
  ice: { name:'Igloo Letter Hunt', time:25, pet:'seal-pup' },
  city: { name:'City Letter Hunt', time:28, pet:'kitten' },
  tomb: { name:'Tomb Letter Hunt', time:26, pet:'ibis' },
  station: { name:'Kepler Ring Letter Hunt', time:24, pet:'alien' },
  cube: { name:'Reliquary Letter Hunt', time:18, pet:'cthulhu' },
};

// These lines lead players through different parts of each habitat. Each leg
// is fitted to the seed's actual solid terrain before the run starts.
const waypoints = {
  reef: [[14,-2,-15],[23,1,-1],[18,-1,17],[-2,-2,24]],
  crystal: [[13,-1,-15],[23,1,-1],[13,0,21],[-8,1,21]],
  garden: [[-22,0,-5],[-16,2,-21],[4,6,-25],[20,4,-14]],
  ice: [[11,-7,-18],[17,1,-8],[13,-1,9],[8,-5,22]],
  tomb: [[-8,-5,0],[-8,1,-16],[4,2,-22],[8,-4,-8]],
};
const cavernChamber = [[8,1,-8],[11,5,-1],[6,3,9],[-5,2,10]];

function roadLetter(lane,z) {
  return {x:CITY_ROAD.lanes[lane],y:CITY_BOUNDS.floor+.94,z,lane,radius:1};
}

export function createLetterRoute(map,blockers,opening) {
  if (!Object.hasOwn(LETTER_HUNTS,map)) return null;
  // An ascending loop through the core fits even after the last squeeze.
  if (map==='cube') return [
    {x:-5,y:-2.7,z:5.5}, {x:-4.4,y:-.4,z:-3.8}, {x:3.4,y:2.7,z:-4.7},
    {x:5.4,y:3.8,z:3.7}, {x:-1.6,y:.6,z:5.9},
  ];
  if (map==='station') return [
    stationPoint(1.78,28.9,-4.65),
    stationPoint(2.29,29,-4.3),
    stationPoint(2.77,28,1.7),
    stationPoint(3.42,31,5.5),
    stationPoint(3.98,29,-4.8),
  ];
  // After Hours has a fixed layout. Keep N and K low enough that picking them
  // up means entering traffic, including when approaching from above.
  if (map==='city') return [
    {x:-.27,y:-8,z:11.5},
    roadLetter(0,CITY_ROAD.crossings[0]),
    {x:-10.25,y:-8.8,z:-21.8},
    roadLetter(1,-20),
    {x:9.75,y:2,z:-20},
  ];
  const route=fitRoute(map,blockers,opening,waypoints[map],true) ?? fitRoute(map,blockers,opening,waypoints[map],false);
  return route ?? (map==='crystal' ? fitRoute(map,blockers,opening,cavernChamber,false) : null);
}

function fitRoute(map,blockers,opening,goals,smooth) {
  const {position,direction}=opening;
  const start=map==='garden' ? [-12,-2,7] : [
    position.x+direction.x*6.8-direction.z*2.4,
    position.y+direction.y*6.8+.44,
    position.z+direction.z*6.8+direction.x*2.4,
  ];
  const sample={x:0,y:0,z:0};
  const route=[];
  let from=position;
  const fits=to=>{
    const dx=to.x-from.x, dy=to.y-from.y, dz=to.z-from.z;
    const distance=Math.hypot(dx,dy,dz);
    if (distance<(route.length ? 8 : 4) || distance>31 || Math.hypot(to.x,to.z)>32) return false;
    if (smooth && route.length) {
      const prior=route.at(-2) ?? position;
      const ax=from.x-prior.x, az=from.z-prior.z;
      if (ax*dx+az*dz<-.40*Math.hypot(ax,az)*Math.hypot(dx,dz)) return false;
    }
    if (route.some(p=>Math.hypot(to.x-p.x,to.y-p.y,to.z-p.z)<5.4)) return false;
    if (outsideArena(map,to,2.25) || terrainHit(map,blockers,to,1.8)) return false;
    const steps=Math.ceil(distance/.8);
    for (let i=1;i<steps;i++) {
      sample.x=from.x+dx*i/steps; sample.y=from.y+dy*i/steps; sample.z=from.z+dz*i/steps;
      if (outsideArena(map,sample,1.2) || terrainHit(map,blockers,sample,.85)) return false;
    }
    return true;
  };
  for (const [x,y,z] of [start,...goals]) {
    let found;
    search: for (const radius of [0,2,4,6,9,12,16,21,26]) {
      for (const dy of [0,2,-2,4,-4,6,8,10]) {
        for (let i=0;i<(radius ? 12 : 1);i++) {
          const angle=i*Math.PI/6;
          const point={x:x+radius*Math.cos(angle),y:y+dy,z:z+radius*Math.sin(angle)};
          if (fits(point)) {found=point;break search;}
        }
      }
    }
    if (!found) return null;
    route.push(found);
    from=found;
  }
  return route;
}

export function createLetterHunt(map,route) {
  const limit=LETTER_HUNTS[map].time;
  let collected='', startedAt=null, finishedIn=0;
  return {
    route,
    get index() { return collected.length; },
    get collected() { return collected; },
    get finishedIn() { return finishedIn; },
    remaining(time) { return startedAt===null ? limit : Math.max(0,limit-(time-startedAt)); },
    step(time,head) {
      if (finishedIn) return null;
      if (startedAt!==null && time-startedAt>=limit) {
        collected='';
        startedAt=null;
        return {type:'timeout'};
      }
      const position=route[collected.length];
      if (Math.hypot(head.x-position.x,head.y-position.y,head.z-position.z)>(position.radius ?? 1.5)) return null;
      startedAt??=time;
      const letter=SNAKE_LETTERS[collected.length];
      collected+=letter;
      if (collected===SNAKE_LETTERS) {
        finishedIn=Math.max(1,Math.round((time-startedAt)*1000));
        return {type:'finish',letter,position};
      }
      return {type:'letter',letter,position};
    },
  };
}
