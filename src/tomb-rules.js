export const TOMB_ROOM_PROTOCOL = 9;
export const TOMB_BOUNDS = { halfX:34, halfZ:34, floor:-12, roof:16 };
export const SUN_WARD_WARNING = 1.65;
export const SUN_WARD_ACTIVE = 2.1;
const cycle = 12;
const wardBottom = TOMB_BOUNDS.floor;
const wardTop = -2;

export const SUN_WARDS = [
  {x:-21,z:-9,halfX:6,phase:0},
  {x:21,z:9,halfX:6,phase:4},
  {x:0,z:-19,halfX:6,phase:8},
].map(ward=>({...ward,bottom:wardBottom,top:wardTop,depth:.48}));

export function sunWardState(ward,time) {
  // Give players a clear opening when a run begins.
  const start = 3+ward.phase;
  if (time<start) return 'idle';
  const age = (time-start)%cycle;
  if (age<SUN_WARD_WARNING) return 'warning';
  if (age<SUN_WARD_WARNING+SUN_WARD_ACTIVE) return 'active';
  return 'idle';
}

export function sunWardHit(point,time,margin=.42) {
  return SUN_WARDS.some(ward=>sunWardState(ward,time)==='active'
    && Math.abs(point.x-ward.x)<ward.halfX+margin
    && Math.abs(point.z-ward.z)<ward.depth+margin
    && point.y>ward.bottom-margin && point.y<ward.top+margin);
}

export function createTombLayout() {
  const floor = TOMB_BOUNDS.floor;
  const blockers = [];
  function box(kind,x,z,halfX,halfZ,bottom,top) {
    blockers.push({kind,center:{x,y:(top+bottom)/2,z},halfX,halfZ,verticalRadius:(top-bottom)/2});
  }
  for (const x of [-13,13]) {
    for (const z of [-17,0,17]) {
      box('column',x,z,1.52,1.52,floor,TOMB_BOUNDS.roof);
    }
  }
  box('dais',0,1,5.4,8.7,floor,-7.5);
  box('sarcophagus',0,1,2.4,5.8,-7.5,-3.15);
  for (const {x,z,halfX} of SUN_WARDS) {
    for (const side of [-1,1]) box('ward-post',x+side*(halfX+.42),z,.42,.75,floor,wardTop);
  }
  return {blockers};
}

const routes = [
  [[-23,-7.5,19],[-23,-7,-7],[-25,-7,-16],[-16,-6,-25]],
  [[24,-8,-23],[19,-8,5],[23,-8,12],[24,-8,23]],
  [[0,0,6],[5,1,-10],[0,-7,-15],[0,-7,-24]],
  [[-7,-7,13],[-7,-6,-4],[7,-6,-3],[7,-7,15]],
].flat();

const relics = [[0,-.8,1],[-13,7,-8],[13,8,8],[0,3,-19],[24,4,-23],[-24,4,23]];

export function tombFruit(star,clear) {
  const spots = star ? relics : routes;
  // Keep the first golden fruit over the sarcophagus when that route is free.
  const offset = star ? 0 : Math.floor(Math.random()*spots.length);
  for (let i=0;i<spots.length;i++) {
    const [x,y,z] = spots[(offset+i)%spots.length];
    const point = {x,y,z};
    if (clear(point)) return point;
  }
  return null;
}
