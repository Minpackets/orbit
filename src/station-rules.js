export const STATION_ROOM_PROTOCOL = 10;
export const STATION_BOUNDS = {inner:16,outer:42,floor:-10,roof:13};
export const SLIPSTREAM = {inner:24,outer:33,bottom:-7,top:-2,halfAngle:.19,multiplier:1.26};

export function stationPoint(angle,radius,y) {
  return {x:Math.cos(angle)*radius,y,z:Math.sin(angle)*radius};
}

export const SLIPSTREAM_LANES = [.32,2.06,4.6].map(angle=>({
  angle, x:Math.cos(angle), z:Math.sin(angle),
}));
const laneThreshold = Math.cos(SLIPSTREAM.halfAngle);
export function stationSlipstream({x,y,z}) {
  if (y<SLIPSTREAM.bottom || y>SLIPSTREAM.top) return 1;
  const r2=x*x+z*z;
  if (r2<SLIPSTREAM.inner**2 || r2>SLIPSTREAM.outer**2) return 1;
  const edge=Math.sqrt(r2)*laneThreshold;
  return SLIPSTREAM_LANES.some(lane=>x*lane.x+z*lane.z>=edge) ? SLIPSTREAM.multiplier : 1;
}

export const CARGO = {inner:20,outer:37,y:-4.75,radius:2.2,halfHeight:1.6};
export const CARGO_RAILS = [.74,2.25,3.76,5.24].map((angle,index)=>({
  angle,x:Math.cos(angle),z:Math.sin(angle),phase:index*Math.PI*.67,
}));
const cargoRadius = (rail,time)=>CARGO.inner+(CARGO.outer-CARGO.inner)*(.5-.5*Math.cos(time*.58+rail.phase));
export function stationCargoPose(rail,time,out) {
  const radius=cargoRadius(rail,time);
  out.x=rail.x*radius;
  out.y=CARGO.y;
  out.z=rail.z*radius;
  return out;
}
export function stationCargoHit({x,y,z},time,margin=.42) {
  if (Math.abs(y-CARGO.y)>=CARGO.halfHeight+margin) return false;
  return CARGO_RAILS.some(rail=>{
    const radius=cargoRadius(rail,time);
    return (x-rail.x*radius)**2+(z-rail.z*radius)**2<(CARGO.radius+margin)**2;
  });
}

export function createStationLayout() {
  const blockers=[];
  for (const angle of [.24,1.14,1.92,2.72,3.28,4.35,4.82,5.92]) {
    for (const radius of [19.35,38.65]) {
      blockers.push({center:stationPoint(angle,radius,-7.75),radius:1.65,verticalRadius:2.25});
    }
  }
  return {blockers};
}

export function stationOpening(slot) {
  const angle=Math.PI/2+slot*Math.PI/2;
  return {...stationPoint(angle,28,-5),yaw:angle-Math.PI,runway:14};
}

export function stationWaypoint(from,to) {
  const a=Math.atan2(from.z,from.x), b=Math.atan2(to.z,to.x);
  const delta=Math.atan2(Math.sin(b-a),Math.cos(b-a));
  if (Math.abs(delta)<.36) return to;
  const radius=Math.max(STATION_BOUNDS.inner+4,Math.min(STATION_BOUNDS.outer-4,Math.hypot(from.x,from.z)));
  return stationPoint(a+Math.sign(delta)*.36,radius,from.y+.3*(to.y-from.y));
}

export function stationFruit(star,clear,offset=Math.random()*Math.PI*2) {
  for (let i=0;i<24;i++) {
    const angle=offset+i*2.39996;
    const radius=star ? 22+i%3*6 : [26,31,35,22][i%4];
    const y=star ? 6+i%3*1.3 : [-4.4,-6,1.2,-2.8][i%4];
    const point=stationPoint(angle,radius,y);
    if (clear(point)) return point;
  }
  return null;
}
