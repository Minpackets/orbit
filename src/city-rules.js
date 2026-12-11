export const CITY_ROOM_PROTOCOL = 5;
export const CITY_BOUNDS = { halfX:34, halfZ:36, floor:-13, roof:23 };
export const CITY_ROAD = { halfWidth:8.4, lanes:[-3.75,3.75], crossings:[-13,13] };

export const CITY_BUILDINGS = [
  { x:-22.5,z:-23,width:17,depth:17,height:19,wall:0x8c544b,trim:0xbd8e6e,sign:'NOODLES',neon:0xf5ac57 },
  { x:-21.5,z:1,width:15,depth:14,height:13.8,wall:0x596a77,trim:0x929ba4,sign:'ARCADE',neon:0x5ae9ea },
  { x:-22.5,z:23,width:17,depth:16,height:21,wall:0x8e685a,trim:0xc09479,sign:'MARKET',neon:0xff8169 },
  { x:22.8,z:-23,width:17,depth:17,height:22,wall:0x48586b,trim:0x7c899b,sign:'HOTEL',neon:0xef9fdb },
  { x:21.6,z:-1,width:15.6,depth:14,height:16,wall:0x865447,trim:0xc49478,sign:'CAFÉ',neon:0xfacf80 },
  { x:22.5,z:22,width:17,depth:16,height:18,wall:0x536a68,trim:0x8ca694,sign:'VINYL',neon:0x71e8c9 },
];

export const CITY_BRIDGE = { x:0,y:.65,z:-4.6,width:28.8,height:2.3,depth:3.65 };
export const CITY_DUMPSTERS = [
  [-16,-11.65,2.8,1.45,1.6],[-24,-9.1,2.5,1.42,1.7],[-15.4,10.4,2.75,1.55,1.75],
  [16,-10.9,2.85,1.5,1.8],[24,10.2,2.4,1.43,1.7],[15.5,8.4,2.7,1.52,1.73],
].map(([x,z,width,height,depth])=>({x,z,width,height,depth}));
export const CITY_BINS = [
  [-10.8,-19.8],[-11.8,-12.2],[-11.05,3.6],[-12.65,10.8],[-11.2,23.5],
  [11.5,-24],[12.6,-10.6],[10.9,2.5],[12,10.1],[11.1,24.5],
].map(([x,z])=>({x,z,radius:.55,height:1.38}));

export const CITY_CAT_HOMES = [[-11.65,-18.7],[11.65,-12.4],[-11.7,11.6],[11.7,19.5]]
  .map(([x,z])=>({x,z}));

function box(x,y,z,width,height,depth) {
  return {center:{x,y,z},halfX:width/2,halfZ:depth/2,verticalRadius:height/2,radius:Math.hypot(width,depth)/2};
}

export function createCityLayout() {
  const {floor}=CITY_BOUNDS;
  const blockers=[...CITY_BUILDINGS,...CITY_DUMPSTERS].map(({x,z,width,height,depth})=>
    box(x,floor+height/2,z,width,height,depth));
  for (const {x,z,radius,height} of CITY_BINS)
    blockers.push({center:{x,y:floor+height/2,z},radius,verticalRadius:height/2});
  const bridge=CITY_BRIDGE;
  blockers.push(box(bridge.x,bridge.y,bridge.z,bridge.width,bridge.height,bridge.depth));
  return {blockers};
}

const streetFruit = [
  [-10.0,-9.5,-24],[-8.8,-10.8,-13],[0,-10.55,-13],[8.8,-10.7,-13],
  [10.4,-8.5,-24],[10.4,-8.5,.5],[8.9,-9.6,11.8],[0,-10.6,13],
  [-8.8,-10.7,13],[-11,-8.8,22],[-20,-9.2,-10],[24,-8.8,8.8],
  [-20,-9.1,11],[21,-8.8,-12],[-4,3.85,-4.6],[8.4,-4,7],[-7.7,4.6,4],
  [-3.8,-10.69,17],[3.8,-10.66,-16],
].map(([x,y,z])=>({x,y,z}));
const rooftopFruit = [
  [-21.0,9.65,-22.8],[21.2,12.6,-23],[-20.3,11.25,23.5],[23,8.65,20],[.35,5.25,-4.6],
].map(([x,y,z])=>({x,y,z}));

export function cityFruit(bonus,clear) {
  const options=bonus ? rooftopFruit : streetFruit;
  const start=Math.floor(Math.random()*options.length);
  for (let i=0;i<options.length;i++) {
    const point=options[(start+i)%options.length];
    if (clear(point)) return point;
  }
  return null;
}

// Both room simulation and rendering sample this timetable. Cars wrap beyond
// the playable intersections and keep a predictable gap in each direction.
const trafficExtent=47;
const trafficSpan=trafficExtent*2;
export const CITY_CARS = [
  { lane:0,offset:8,length:1.02,height:1.02,color:0xc96b42 },
  { lane:0,offset:38,length:.88,height:.88,color:0x669aab },
  { lane:0,offset:69,length:1.09,height:1.12,color:0xf1b85d },
  { lane:1,offset:19,length:1.0,height:.95,color:0x376a86 },
  { lane:1,offset:50,length:1.12,height:1.03,color:0xcfc0a0 },
  { lane:1,offset:82,length:.95,height:.91,color:0xa34355 },
];
export const CAR_HALF_WIDTH=1.34, CAR_HALF_LENGTH=2.78, CAR_HEIGHT=2.10;

export function cityCarZ(index,time) {
  const {lane,offset}=CITY_CARS[index];
  const progress=(offset+time*(lane ? 9.65 : 8.45))%trafficSpan-trafficExtent;
  return lane ? progress : -progress;
}

export function cityTrafficHit(point,time,margin=.42) {
  if (point.y>CITY_BOUNDS.floor+CAR_HEIGHT*1.12+margin || Math.abs(point.x)>5.2+margin) return false;
  return CITY_CARS.some(({lane,length,height},index)=>
    point.y<CITY_BOUNDS.floor+CAR_HEIGHT*height+margin
    && Math.abs(point.x-CITY_ROAD.lanes[lane])<CAR_HALF_WIDTH+margin
    && Math.abs(point.z-cityCarZ(index,time))<CAR_HALF_LENGTH*length+margin);
}

export function trafficApproaches(crossing,time,crossingLane) {
  return CITY_CARS.some(({lane},i)=>{
    if (crossingLane!==undefined && lane!==crossingLane) return false;
    const gap=(cityCarZ(i,time)-crossing)*(lane ? -1 : 1);
    return gap>-5 && gap<11;
  });
}
