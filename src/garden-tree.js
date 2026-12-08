// Points carry a centre and bark radius in arena metres. The host and renderer
// use these same paths, including the low forks the player can fly between.
const point = (x, y, z, r) => ({ x, y, z, r });
const trunk = [
  point(0,-13.7,0,3.25), point(-.4,-10,.35,2.55), point(-.6,-6,.5,2.02),
  point(.15,-2.1,.1,1.76), point(.8,2.4,-.55,1.49), point(.25,6.9,-.7,1.18),
  point(-.7,11.2,.25,.89), point(-.25,15,.72,.65), point(.7,17.9,.25,.39),
  point(1.3,19.9,-.2,.16),
];
const paths = [trunk];
export const leafTips = [];
for (let i = 0; i < 8; i++) {
  const a = i * 2.4 + .4;
  paths.push([trunk[1], point(2.9*Math.cos(a),-11.6,2.9*Math.sin(a),1.05),
    point(6.2*Math.cos(a+.13),-12.45,6.2*Math.sin(a+.13),.48),
    point(8.6*Math.cos(a+.22),-13.4,8.6*Math.sin(a+.22),.13)]);
}
for (let i = 0; i < 10; i++) {
  const joint = trunk[2 + Math.floor(i / 2)];
  const a = .76 + Math.floor(i/2)*1.2 + (i%2)*Math.PI;
  const reach = 16 - Math.floor(i/2)*.75 + Math.sin(i*1.8)*1.4;
  const site = (angle, distance, rise, r) => point(joint.x+Math.cos(angle)*distance,
    joint.y+rise, joint.z+Math.sin(angle)*distance, r);
  const bend = site(a-.11, reach*.32, 1.9, .83 - .032*i);
  const fork = site(a+.09, reach*.66, 2.45, .55 - .018*i);
  const tip = site(a+.22, reach, 5.45+.65*Math.sin(i), .12);
  paths.push([point(joint.x,joint.y,joint.z,1.12-.047*i), bend, fork, tip]);
  for (const side of [-1,1]) {
    const end = site(a + side*.38, reach*(side<0?.89:1.02), 6.65+Math.cos(i)*.6, .09);
    paths.push([point(fork.x,fork.y,fork.z,.43), site(a+side*.22, reach*.82,4.5,.26), end]);
    leafTips.push(end);
  }
  leafTips.push(tip);
}
leafTips.push(trunk[8], trunk[9]);

// Round each bend along the centreline. Keeping these vertices shared gives
// the collision test the same curved shape as the bark mesh.
export const woodPaths = paths.map(path => {
  const rounded = [path[0]];
  const mix = (a, b, t) => point(
    a.x+(b.x-a.x)*t, a.y+(b.y-a.y)*t, a.z+(b.z-a.z)*t, a.r+(b.r-a.r)*t,
  );
  for (let i=1;i<path.length-1;i++) {
    const bend=path[i], from=mix(bend,path[i-1],.23), to=mix(bend,path[i+1],.23);
    rounded.push(from);
    for (let j=1;j<4;j++) {
      const t=j/4;
      rounded.push(mix(mix(from,bend,t),mix(bend,to,t),t));
    }
    rounded.push(to);
  }
  rounded.push(path.at(-1));
  return rounded;
});

const limbs = woodPaths.flatMap(path => path.slice(1).map((b, i) => {
  const a = path[i], dx = b.x-a.x, dy = b.y-a.y, dz = b.z-a.z;
  return { a, dx, dy, dz, dr: b.r-a.r, invLengthSq: 1/(dx*dx+dy*dy+dz*dz),
    minY: Math.min(a.y,b.y)-Math.max(a.r,b.r), maxY: Math.max(a.y,b.y)+Math.max(a.r,b.r),
    minX: Math.min(a.x,b.x)-Math.max(a.r,b.r), maxX: Math.max(a.x,b.x)+Math.max(a.r,b.r),
    minZ: Math.min(a.z,b.z)-Math.max(a.r,b.r), maxZ: Math.max(a.z,b.z)+Math.max(a.r,b.r) };
}));

export function touchesGardenTree(p, margin) {
  if (Math.abs(p.x) > 20+margin || Math.abs(p.z) > 20+margin) return false;
  return limbs.some(({a, dx,dy,dz,dr,invLengthSq,minY,maxY,minX,maxX,minZ,maxZ}) => {
    if (p.y < minY-margin || p.y > maxY+margin ||
        p.x < minX-margin || p.x > maxX+margin ||
        p.z < minZ-margin || p.z > maxZ+margin) return false;
    const x = p.x-a.x, y = p.y-a.y, z = p.z-a.z;
    const t = Math.max(0, Math.min(1, (x*dx+y*dy+z*dz)*invLengthSq));
    return (x-t*dx)**2+(y-t*dy)**2+(z-t*dz)**2 < (a.r+t*dr+margin)**2;
  });
}
