import { segmentsTouch } from './snake-contact.js';
import { STATION_BOUNDS, stationPoint } from './station-rules.js';

export const LASER_WARNING_SECONDS = 1.65;
export const LASER_ZAP_SECONDS = .42;
export const LASER_RADIUS = .34;
const afterglowSeconds = .32;
const headClearance = .45;
const clampHeight = y=>Math.max(STATION_BOUNDS.floor+1.8,Math.min(STATION_BOUNDS.roof-1.8,y));

function randomUnit(hash) {
  hash = Math.imul(hash ^ (hash>>>16),0x7feb352d);
  hash = Math.imul(hash ^ (hash>>>15),0x846ca68b);
  return ((hash ^ (hash>>>16))>>>0)/4294967296;
}

export function createStationLasers(seed) {
  // Separate sectors keep the ring navigable, even when two pulses overlap.
  // Geometry is seeded by cycle, so a late join can reconstruct the exact beam.
  const beams=Array.from({length:4},(_,sector)=>({
    sector,first:3.2+sector*1.11,period:5.9+randomUnit(seed ^ (sector+1)*0x315fa)*1.5,
    cycle:-1,phase:'idle',from:{x:0,y:0,z:0},to:{x:0,y:0,z:0},
  }));
  function selectCycle(beam,cycle) {
    if (cycle===beam.cycle) return;
    beam.cycle=cycle;
    const pattern=seed ^ Math.imul(beam.sector+1,0x9e3779b1) ^ Math.imul(cycle+1,0x85ebca6b);
    const angle=beam.sector*Math.PI/2+Math.PI/2+.61+(randomUnit(pattern)-.5)*.64;
    const skew=(randomUnit(pattern^0x1bd5913f)-.5)*.62;
    const center=-5.9+randomUnit(pattern^0x70f7a287)*12.8;
    const tilt=(randomUnit(pattern^0x3967bde7)-.5)*10;
    Object.assign(beam.from,stationPoint(angle-skew/2,STATION_BOUNDS.inner+.08,clampHeight(center-tilt)));
    Object.assign(beam.to,stationPoint(angle+skew/2,STATION_BOUNDS.outer-.08,clampHeight(center+tilt)));
    beam.starts=beam.first+cycle*beam.period;
    beam.fires=beam.starts+LASER_WARNING_SECONDS;
    beam.ends=beam.fires+LASER_ZAP_SECONDS;
  }

  function sample(time) {
    for (const beam of beams) {
      const cycle=Math.floor((time-beam.first)/beam.period);
      if (cycle<0) {
        beam.phase='idle';
        continue;
      }
      selectCycle(beam,cycle);
      if (time<beam.fires) {
        beam.phase='warning';
        beam.progress=(time-beam.starts)/LASER_WARNING_SECONDS;
      } else if (time<beam.ends) {
        beam.phase='zap';
        beam.progress=(time-beam.fires)/LASER_ZAP_SECONDS;
      } else if (time<beam.ends+afterglowSeconds) {
        beam.phase='afterglow';
        beam.progress=(time-beam.ends)/afterglowSeconds;
      } else beam.phase='idle';
    }
    return beams;
  }

  const firstPoint={}, lastPoint={};
  const interpolate=(out,a,b,t)=>{
    out.x=a.x+(b.x-a.x)*t;
    out.y=a.y+(b.y-a.y)*t;
    out.z=a.z+(b.z-a.z)*t;
  };
  function hitStep(from,to,start,end) {
    for (const beam of beams) {
      const first=Math.max(0,Math.floor((start-beam.first)/beam.period));
      const last=Math.floor((end-beam.first)/beam.period);
      for (let cycle=first;cycle<=last;cycle++) {
        selectCycle(beam,cycle);
        if (end<beam.fires || start>=beam.ends) continue;
        if (start===end) {
          if (segmentsTouch(to,to,beam.from,beam.to,0,1,LASER_RADIUS+headClearance)) return true;
          continue;
        }
        // A head that crosses the line just before the warning ends is safe.
        interpolate(firstPoint,from,to,(Math.max(start,beam.fires)-start)/(end-start));
        interpolate(lastPoint,from,to,(Math.min(end,beam.ends)-start)/(end-start));
        if (segmentsTouch(firstPoint,lastPoint,beam.from,beam.to,0,1,LASER_RADIUS+headClearance)) return true;
      }
    }
    return false;
  }
  function hit(from,to,start,end,approach) {
    if (!approach) return hitStep(from,to,start,end);
    const split=start+(end-start)*approach.fraction;
    // Check the approach and exit separately. A portal has no path between its gates.
    return hitStep(approach.from,approach.to,start,split) || hitStep(from,to,split,end);
  }
  return {sample,hit};
}
