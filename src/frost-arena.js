import { floorY } from "./arena-shape.js";

export const FROST_ROOM_PROTOCOL = 4;
const point = (x,y,z) => ({x,y,z});
const fortX = 21.2;
const fortDeck = -4.25;
const archX = 11, archZ = -13.4;
export const FROST_TOWER_Z = 5.2;

export const FROST_FORTS = [-1,1].map((side,index)=>({
  side, x:side*fortX,
  flag:index ? 0xef792f : 0x249dbb,
  ice:index ? 0x86bdd8 : 0x6faecf,
  launch:point(side*(fortX-4.7),-2.05,side*1.6),
}));

// Two groves leave gaps at the center and a broad circuit around the dome.
export const FROST_TREES = [
  [-12,-17,9.9,2.55],[-6,-22,12.1,3.02],[2,-26,11.0,2.8],[10,-22,13.3,3.22],[14,-16,9.7,2.4],
  [5,-15,10.7,2.65],[-14,16,10.6,2.65],[-9,22,12.0,2.85],[-2,26,10.8,2.52],
  [7,25,12.5,3.05],[14,19,11.5,2.8],[11,13,8.9,2.22],
].map(([x,z,height,radius],i)=>({ x,y:floorY(x,z)-.12,z,height,radius,yaw:i*2.4 }));

export const PINE_TIERS = [
  { base:.23, height:.39, radius:1 }, { base:.40, height:.39, radius:.80 },
  { base:.57, height:.33, radius:.62 }, { base:.71, height:.29, radius:.42 },
];

function block(x,y,z,width,height,depth,color,snow=false) {
  return { center:point(x,y,z), halfX:width/2, halfZ:depth/2, verticalRadius:height/2,
    radius:Math.hypot(width,depth)/2, color, snow };
}

function frostBlocks() {
  const blocks=[];
  for (const {x,side,ice} of FROST_FORTS) {
    const base=-13.55, lintel=-6.25, depth=9.0;
    // The center gate runs all the way through, with two battlements to weave around.
    blocks.push(block(x,(lintel+fortDeck)/2,0,depth,fortDeck-lintel,FROST_TOWER_Z*2+.8,ice));
    for (const direction of [-1,1]) {
      const z=direction*FROST_TOWER_Z;
      blocks.push(block(x,(base+fortDeck)/2,z,depth,fortDeck-base,1.78,ice));
      for (const edge of [-1,1]) {
        const towerX=x+edge*3.66, crown=-2.65;
        blocks.push(block(towerX,(base+crown)/2,z,2.7,crown-base,2.96,ice));
        blocks.push(block(towerX,crown-.07,z,3.0,.75,3.25,ice,true));
        for (const t of [-1,1]) for (const v of [-1,1])
          blocks.push(block(towerX+t*.98,crown+.54,z+v*1.08,.68,.76,.72,ice,true));
      }
      for (const offset of [-1.65,0,1.65])
        blocks.push(block(x+offset,fortDeck+.26,z,.83,.83,.82,ice,true));
    }
    // A snowy ledge projects into the yard beneath the snowball scoop.
    blocks.push(block(x-side*4.15,fortDeck-.16,side*1.6,2.85,1.28,2.16,ice,true));
  }

  // A stepped ice arch lets the lower route pass under the high starfruit line.
  for (const side of [-1,1]) {
    blocks.push(block(archX+side*5.15,-7.15,archZ,2.55,12.8,2.8,0x86beda));
    for (const [x,y,width,height] of [[4.87,.04,2.58,2.35],[3.94,1.80,2.54,1.92],[2.58,3.17,2.6,1.58]])
      blocks.push(block(archX+side*x,y,archZ,width,height,2.65,0x9acfe6,true));
  }
  blocks.push(block(archX,4.06,archZ,3.18,1.58,2.75,0xa9d8ed,true));
  return blocks;
}

export function createFrostLayout() {
  const blocks=frostBlocks();
  const trees=FROST_TREES.flatMap(({x,y,z,height,radius})=>[
    { center:point(x,y+height*.20,z), verticalRadius:height*.20, radius:radius*.16 },
    ...PINE_TIERS.map(tier=>({
      center:point(x,y+height*(tier.base+tier.height*.5),z),
      verticalRadius:height*tier.height*.5, radius:radius*tier.radius*.90, taper:true,
    })),
  ]);
  return { blocks, blockers:[...blocks,...trees] };
}

const lowFruit = [
  [-fortX,-8.65,0],[fortX,-8.65,0],[archX,-7.1,archZ],[0,-5.2,-9.2],
  [-6,-7.1,-14.8],[-1,-7.1,-19.7],[6,-7.4,-19.5],[-9,-7.9,-27.4],
  [-6,-7.6,15.8],[1,-7.2,20.2],[-5,-7.7,23.5],[6,-6.7,18.9],
  [-20,-6.7,-10],[21,-6.7,9.3],[-5,3.6,8.7],[5,3.6,-8.0],
].map(coords=>point(...coords));
const highFruit = [point(archX,8.3,archZ),point(-fortX,2.3,-.4),point(fortX,2.3,.4),point(1.7,10.1,-10)];

export function frostFruit(bonus, clear) {
  const options=bonus ? highFruit : lowFruit;
  const start=Math.floor(Math.random()*options.length);
  for (let i=0;i<options.length;i++) {
    const position=options[(start+i)%options.length];
    if (clear(position)) return position;
  }
  return null;
}

export const FROST_SLOW = { duration:1.2, speed:.70 };
export const FROST_BALL_RADIUS = .78;
export const FROST_VOLLEY = { first:6, interval:7, warning:1.45, flight:2.9 };

export function frostVolleyAt(time,out) {
  const {first,interval,warning,flight}=FROST_VOLLEY;
  const id=Math.floor((time-first)/interval);
  if (id<0) return null;
  const age=time-first-id*interval;
  const fort=id%2;
  const {x,y,z}=FROST_FORTS[fort].launch;
  const progress=Math.max(0,Math.min(1,(age-warning)/flight));
  const endX=-x*.93, endY=floorY(endX,z)+FROST_BALL_RADIUS;
  out.id=id;
  out.fort=fort;
  out.warning=age<warning;
  out.progress=progress;
  out.x=x+(endX-x)*progress;
  out.y=y+(endY-y)*progress+21*progress*(1-progress);
  out.z=z;
  return out;
}

function snowballTouches(start,end,target) {
  // Test the simultaneous sweep so a crossing can hit between two simulation steps.
  const x=start.x-target.previous.x, y=start.y-target.previous.y, z=start.z-target.previous.z;
  const dx=end.x-target.x-x, dy=end.y-target.y-y, dz=end.z-target.z-z;
  const lengthSq=dx*dx+dy*dy+dz*dz;
  const t=lengthSq ? Math.max(0,Math.min(1,-(x*dx+y*dy+z*dz)/lengthSq)) : 0;
  return (x+t*dx)**2+(y+t*dy)**2+(z+t*dz)**2 <= (FROST_BALL_RADIUS+.48)**2;
}

export function createFrostVolley(onImpact) {
  const current={}, previous={};
  let time=0, spent=-1;
  return {
    get spent() { return spent; },
    reset() { time=0;spent=-1; },
    step(next,players) {
      const start=frostVolleyAt(time,previous);
      const end=frostVolleyAt(next,current);
      time=next;
      if (!end || end.id===spent || end.warning) return;
      const victims=players.filter(p=>!p.grace && snowballTouches(start?.id===end.id ? start : end,end,p));
      if (!victims.length && end.progress<1) return;
      spent=end.id;
      for (const player of victims) player.frostUntil=next+FROST_SLOW.duration;
      onImpact(end,victims);
    },
  };
}
