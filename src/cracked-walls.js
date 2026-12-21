import * as THREE from 'three';
import { outsideArena, wallR } from './arena-shape.js';
import { blockerAt, terrainHit } from './arena-layout.js';
import { BOMB } from './race-rules.js';
import { CITY_BUILDINGS } from './city-rules.js';
import { CUBE_HALF } from './cube-rules.js';

// Every habitat has one wall that has been cut into, and the only key is a bomb
// going off beside it. The cut is flush with the standing wall and wears its skin,
// because it IS that wall: the seal is drawn straight onto the habitat's own
// surface with that surface's own lighting, and the only thing giving it away is
// the fracture across the face of it. Blow it open and there is a fruit cake in
// the hole, and once the cake is eaten the hole is the mouth of a slide that fires
// you through the rock and out of a second hole somewhere else in the level, which
// anyone in the room can then ride.
export const WALL = {
  // Big: this is a doorway-sized cut, not a patch, and it swallows a snake.
  width: 11, height: 8.4,
  // The panel spans this much more wall than the cut itself, which is what lets its
  // border be driven *into* the habitat rather than laid against it. Nothing here is
  // a decal: the wall's own surface is what you see everywhere outside the frame.
  span: 1.19,
  // How the cut stands in relation to the face. It has to be physically in front of
  // the wall it is set into, or the two cross wherever the habitat's own surface
  // differs from the analytic one by a few centimetres, which it does everywhere on
  // a curved shell: so the slab stands well out, its frame stands out further, and
  // its border is driven deep in behind. Grooves are then carved from that proud
  // face downward, which keeps them reading as cuts and not as bumps.
  proud: .58, frame: .34, bury: 1.7, carve: 1.9, lip: .26,
  // The rock's own relief and the courses of masonry it is laid in, both of which
  // the displaced mesh and the normal map are built from.
  grit: .18, joint: .12,
  // Once the slab is gone: how far back the throat of the hole recedes, how proud
  // its broken rim stands, and how far behind the face everything outside the mouth
  // goes, so only the hole itself is ever drawn over the habitat's wall.
  throat: 4.6, chip: .5, burial: 1.2,
  // How far out from the face the mouth is: the cake and the ride's trigger have
  // to be somewhere a head can actually reach, and a snake stops about half a
  // metre short of any wall, so the prize sits just outside that line.
  stand: 1.6,
  // Measured from the bomb to the mouth, so this is the blast radius the game
  // already deals plus what it means to be standing beside a cut this size.
  reach: BOMB.radius + 4.5,
};

// The ride. Nobody steers inside the tube and the far end throws you out moving,
// which is why a slide can be the fastest thing in a habitat without handing
// anybody a speed modifier they keep. `out` is how far behind the wall face the
// tube runs: past the shell's own thickness, so a ride leaves the map, follows the
// outside of the habitat, and comes back in through the far hole.
export const TUNNEL = { speed: 62, radius: 2.6, out: 9.5, lift: 3.6, catch: 3.2 };

// Where the cut is worth hiding, described in the terms that habitat's wall is
// actually built with: a bearing and a height on a shell, a hull or a room face,
// or a building in After Hours, where the buildings are the walls. `tall` shortens
// the cut on habitats whose wall is not full height. The far mouth is authored
// alongside it, and a slide between the two is a chord through the rock and across
// the arena, so a habitat needs two numbers and nothing goes on the wire.
const SEATS = {
  reef: { in: { bearing: 1.28, y: -4.6 }, out: { bearing: 3.38, y: 3.1 } },
  crystal: { in: { bearing: 2.62, y: 2.2 }, out: { bearing: .92, y: -5.4 } },
  // The glasshouse's stone plinth is the only masonry in Cloud Garden, so the cut
  // goes into that and the slide runs along its base.
  garden: { in: { bearing: 4.35, y: -9.5, tall: 5.8 }, out: { bearing: 2.25, y: -9.5, tall: 5.8 } },
  ice: { in: { bearing: 5.62, y: -7.4, tall: 7.2 }, out: { bearing: 3.5, y: -7.8, tall: 7.2 } },
  station: { in: { bearing: .48, y: -1.6 }, out: { bearing: 2.62, y: 2.2 } },
  tomb: { in: { bearing: Math.PI / 2, y: -3.4 }, out: { bearing: 4.1, y: -5.6 } },
  cube: { in: { bearing: .34, y: -3.6 }, out: { bearing: 2.5, y: 2.4 } },
  city: {
    in: { building: 4, face: 'x', sign: -1, y: -3.8 },
    out: { building: 2, face: 'x', sign: 1, y: -4.6 },
  },
};

const TAU = Math.PI * 2;

// The habitat's surface at a bearing and height, measured rather than assumed: the
// shell maps bulge, the rooms are boxes, and the Reliquary's box shrinks.
function boundary(map, bearing, y, half) {
  if (map === 'cube') {
    const reach = half ?? CUBE_HALF;
    return reach / Math.max(Math.abs(Math.cos(bearing)), Math.abs(Math.sin(bearing)));
  }
  return wallR(map, bearing, y);
}

// A place on a wall: the point the cut is at, and the two horizontal axes it is
// measured along. `normal` always points out of the rock and into the air, which is
// the direction a snake comes at it from and the direction a rider leaves by.
function spot(map, seat, shift, half) {
  if (seat.building !== undefined) {
    const b = CITY_BUILDINGS[seat.building];
    const normal = { x: seat.face === 'x' ? seat.sign : 0, y: 0, z: seat.face === 'z' ? seat.sign : 0 };
    const reach = (seat.face === 'x' ? b.width : b.depth) / 2;
    return {
      map, flat: true, wide: WALL.width, tall: seat.tall ?? WALL.height,
      position: { x: b.x + normal.x * reach, y: seat.y, z: b.z + normal.z * reach },
      normal, right: { x: normal.z, y: 0, z: -normal.x },
    };
  }
  const bearing = seat.bearing + (shift ?? 0);
  const radius = boundary(map, bearing, seat.y, half);
  const normal = { x: -Math.cos(bearing), y: 0, z: -Math.sin(bearing) };
  return {
    map, flat: false, bearing, radius, wide: WALL.width, tall: seat.tall ?? WALL.height,
    position: { x: Math.cos(bearing) * radius, y: seat.y, z: Math.sin(bearing) * radius },
    normal, right: { x: normal.z, y: 0, z: -normal.x },
  };
}

// A point on the wall's face, then out from it: `s` along the wall, `t` up it, and
// `out` away from the rock. Shells are sampled at the bearing the chord lands on,
// which is what keeps a wide cut flush with a bulging wall instead of bridging it.
function surfacePoint(place, s, t, out, half) {
  const base = place.flat
    ? { x: place.position.x + place.right.x * s, y: place.position.y, z: place.position.z + place.right.z * s }
    : (() => {
      const bearing = place.bearing + s / place.radius;
      const radius = boundary(place.map, bearing, place.position.y + t, half);
      return { x: Math.cos(bearing) * radius, y: place.position.y, z: Math.sin(bearing) * radius };
    })();
  return {
    x: base.x + place.normal.x * out, y: place.position.y + t, z: base.z + place.normal.z * out,
  };
}

// The wall's own frame: the patch is built once around the origin and turned onto
// whichever wall it was planned for, so a closing Reliquary only moves a group.
const toLocal = (place, point) => {
  const dx = point.x - place.position.x, dy = point.y - place.position.y, dz = point.z - place.position.z;
  return {
    x: dx * place.right.x + dz * place.right.z, y: dy, z: dx * place.normal.x + dz * place.normal.z,
  };
};

const mouthOf = place => surfacePoint(place, 0, 0, WALL.stand);

// The cut has to be somewhere a snake can fly to and nowhere a boulder has already
// buried. The mouth is probed, and so are four points spread across the face of it,
// which is what moves the secret off a seed that put a ridge against the wall. On
// the habitats whose wall is itself made of blockers - the city's buildings, the
// Reliquary's plates, the Reliquary's stones - the host is excluded, because the
// thing the cut is drawn onto is not an obstacle to being in it.
function fits(map, blockers, place, half) {
  const carved = map === 'city' || map === 'cube' || map === 'tomb';
  const host = carved ? blockerAt(blockers, surfacePoint(place, 0, 0, -.6, half), 0) : null;
  const rest = host ? blockers.filter(entry => entry !== host) : blockers;
  const probes = [[0, 0, WALL.stand, .9, 1.05],
    [-place.wide * .34, 0, 1.1, .5, .8], [place.wide * .34, 0, 1.1, .5, .8],
    [0, -place.tall * .32, 1.1, .5, .8], [0, place.tall * .32, 1.1, .5, .8]];
  return probes.every(([s, t, out, gap, margin]) => {
    const point = surfacePoint(place, s, t, out, half);
    return !outsideArena(map, point, gap, half) && !terrainHit(map, rest, point, margin);
  });
}

/**
 * The habitat's one secret, or nothing on a map with no wall to put it in. Every
 * habitat's perimeter is lined with something - the garden's boulders, the cavern's
 * teeth - so the authored seat is a starting bearing and the search walks the wall,
 * up and down and around, until it finds a face with air in front of it and a far
 * hole the tube can come out of. Pure function of the arena, which is how the
 * simulation and every client in it agree without a byte about it on the wire.
 */
export function planWall(map, blockers, half) {
  const seat = SEATS[map];
  if (!seat) return null;
  // Fourteen steps around a ring is about nine metres of wall each, and four steps
  // up or down is about one rock's height. The pairs are tried from the authored
  // seat outward, so a habitat's secret lands where it was written whenever it can.
  const walk = Array.from({ length: 14 }, (_, step) => (step * TAU) / 14);
  const lifts = [0, 1.9, -1.9, 3.8, -3.8, 5.7, -5.7];
  const houses = seat.in.building !== undefined ? CITY_BUILDINGS.length : 1;
  for (let round = 0; round < houses; round++) {
    for (const step of walk) for (const lift of lifts) {
      const entrySeat = seat.in.building === undefined
        ? { ...seat.in, y: seat.in.y + lift }
        : { ...seat.in, building: (seat.in.building + round) % houses, y: seat.in.y + lift };
      const entry = spot(map, entrySeat, seat.in.building === undefined ? step : 0, half);
      if (!fits(map, blockers, entry, half)) continue;
      // The far mouth is the authored swing between the two seats, applied to
      // wherever the entry ended up, plus a hop along the wall if that is buried.
      const swing = seat.out.bearing - seat.in.bearing;
      for (const hop of [0, .5, -.5, 1, -1, 1.5, -1.5, 2, -2, 2.6, -2.6]) {
        const exitSeat = seat.out.building === undefined
          ? {
            bearing: entry.bearing + swing + hop,
            y: seat.out.y + lift * .5,
          }
          : { ...seat.out, building: (seat.out.building + round) % houses };
        const exit = spot(map, exitSeat, 0, half);
        // A slide across the habitat, not a hop over the same stone: the two holes
        // have to be worth the tube between them.
        const journey = Math.hypot(exit.position.x - entry.position.x,
          exit.position.y - entry.position.y, exit.position.z - entry.position.z);
        if (journey < 34) continue;
        // The far end only has to be clear of the wall it is cut in, so the
        // Reliquary's own stones and the city's buildings do not veto it; every
        // other habitat is checked against its terrain, because a tube that ends
        // inside a boulder is not a tunnel.
        if (!fits(map, map === 'city' || map === 'cube' ? [] : blockers, exit, half)) continue;
        return {
          map, seat, seats: { entry: entrySeat, exit: exitSeat, step, hop }, half,
          entry, exit, mouth: mouthOf(entry), position: mouthOf(entry),
          open: false, cakeId: null, nextAt: 0, curve: null,
        };
      }
    }
  }
  return null;
}

// The Reliquary closes on everything inside it, and a wall is no exception: the
// cut slides inward with its stones and the slide with them. Geometry only, never
// the search, so a shrinking box cannot make the secret vanish mid-round.
export function slideWall(wall, half) {
  if (wall.map !== 'cube' || wall.half === half) return false;
  const { entry, exit, step } = wall.seats;
  wall.entry = spot('cube', entry, step, half);
  wall.exit = spot('cube', exit, 0, half);
  wall.half = half;
  wall.mouth = wall.position = mouthOf(wall.entry);
  wall.curve = null;
  return true;
}

export function blastOpensWall(wall, point) {
  return !wall.open && Math.hypot(
    wall.mouth.x - point.x, wall.mouth.y - point.y, wall.mouth.z - point.z,
  ) < WALL.reach;
}

// Where the cake sits: in the hole, an arm's reach out of the wall so a head that
// cannot touch stone can still take it.
export function cakeSpot(wall) {
  return wall.mouth;
}

/**
 * The tube, in world space. It does not cut through the habitat: it leaves the hole
 * in the wall, drops out through the rock to the air outside the map, runs the
 * perimeter where anybody watching can see it, and comes back in through the far
 * hole, so a rider is thrown out of the second mouth moving. Arc-length
 * parametrised, so the speed the ride advances by is the speed it is drawn at.
 */
export function tunnelCurve(wall) {
  if (wall.curve) return wall.curve;
  const { entry, exit } = wall;
  // A point `out` metres behind the face, which for every habitat here is outside
  // the wall's own thickness and so outside the map.
  const outside = (place, out) => surfacePoint(place, 0, 0, -(WALL.stand + out), wall.half);
  const ring = (bearing, y, out) => {
    const reach = boundary(wall.map, bearing, y, wall.half) + out;
    return { x: Math.cos(bearing) * reach, y, z: Math.sin(bearing) * reach };
  };
  const from = bearingOf(entry), to = bearingOf(exit);
  const sweep = ((to - from + Math.PI) % TAU + TAU) % TAU - Math.PI;
  const legs = 6;
  const arc = Array.from({ length: legs }, (_, leg) => {
    const at = (leg + 1) / (legs + 1);
    const bearing = from + (sweep === 0 ? Math.PI : sweep) * at;
    const height = entry.position.y * (1 - at) + exit.position.y * at
      + TUNNEL.lift * Math.sin(Math.PI * at);
    return ring(bearing, height, TUNNEL.out * .55);
  });
  wall.curve = new THREE.CatmullRomCurve3([
    v(mouthOf(entry)), v(outside(entry, TUNNEL.out * .8)), ...arc.map(v),
    v(outside(exit, TUNNEL.out * .8)), v(mouthOf(exit)),
  ], false, 'centripetal');
  return wall.curve;
}

const bearingOf = place => place.bearing ?? Math.atan2(place.position.z, place.position.x);

/**
 * Where a rider is after `distance` metres of the slide: on the tube, facing along
 * it, and finished once the far mouth is behind them.
 */
export function rideAt(wall, distance) {
  const curve = tunnelCurve(wall), length = curve.getLength();
  const u = Math.min(1, Math.max(0, distance / length));
  const here = curve.getPointAt(u);
  const there = curve.getPointAt(Math.min(1, u + .01));
  const from = curve.getPointAt(Math.max(0, u - .01));
  return {
    position: here, direction: there.sub(from).normalize(), length, done: distance >= length,
  };
}

const v = ({ x, y, z }) => new THREE.Vector3(x, y, z);
const AXIS_Y = new THREE.Vector3(0, 1, 0);

/**
 * The cut in the wall. Nothing here adds a wall: the panels are the habitat's own
 * surface, carved. Breaking it open only uncovers the hole that was always behind
 * the stone, the broken teeth around it, and the glass tube beyond.
 */
export function createCrackedWall(map, { tint = 0x8f8878 } = {}) {
  const root = new THREE.Group();
  root.name = 'Cracked wall';
  const panel = new THREE.Group();
  const tunnel = new THREE.Group();
  root.add(panel, tunnel);

  const stone = new THREE.MeshStandardMaterial({
    color: tint, roughness: .96, metalness: 0, flatShading: true, side: THREE.DoubleSide,
  });
  // The habitat's own masonry, carved. Colour is the wall's shade with the break
  // over it, the normals come off the same height grid the mesh is displaced by, and
  // the roughness keeps the floor of a fissure damp and the torn edges chalky.
  const cracked = new THREE.MeshStandardMaterial({
    color: tint, map: fracture(map), normalMap: fractureNormal(map),
    roughnessMap: fractureRough(map), normalScale: new THREE.Vector2(1.35, 1.35),
    roughness: 1, metalness: 0, side: THREE.DoubleSide,
    transparent: true, alphaTest: .06,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  // The hole is lit like stone, because it is stone: the throat is geometry, so the
  // shading inside it has to come from the habitat's lights and not from a picture.
  const gaping = new THREE.MeshStandardMaterial({
    color: tint, map: breach(map), normalMap: fractureNormal(map),
    normalScale: new THREE.Vector2(1.1, 1.1), roughness: .98, metalness: 0,
    side: THREE.DoubleSide, polygonOffset: true,
    polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  const seal = new THREE.Mesh(new THREE.BufferGeometry(), cracked);
  const hole = new THREE.Mesh(new THREE.BufferGeometry(), gaping);
  seal.castShadow = hole.castShadow = false;
  seal.receiveShadow = hole.receiveShadow = true;
  hole.visible = false;
  panel.add(seal, hole);

  // The slab did not vanish neatly: what is left is a ring of broken teeth where it
  // tore out of the wall. Chunks of the wall's own stone, thrown forward and tipped
  // over whichever way the blast shoved them, sitting on the ragged edge of the
  // mouth so the hole has a rim you can see the depth of.
  const random = rng(`${map}-teeth`);
  const teeth = [];
  for (let tooth = 0; tooth < 11; tooth++) {
    const size = .7 + 1.1 * random();
    const chunk = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 0), stone);
    chunk.scale.set(.55 + .5 * random(), .5 + .55 * random(), .5 + .6 * random());
    chunk.castShadow = chunk.receiveShadow = true;
    chunk.userData.at = ((tooth + random() * .7) / 11) * TAU;
    chunk.userData.tilt = (random() - .5) * 1.4;
    chunk.visible = false;
    panel.add(chunk);
    teeth.push(chunk);
  }

  // The slide itself: a glass pipe laid through the rock, running outside the map
  // and back in, so from anywhere in the habitat you can see where it goes, and
  // from inside it you can see the whole habitat go past. The shell is clear, and
  // the ribs are what make it read as glass rather than as a hole in the world.
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(TUNNEL.radius, TUNNEL.radius, 1, 16, 1, true).rotateX(Math.PI / 2),
    new THREE.MeshPhysicalMaterial({
      color: 0xcfefff, transparent: true, opacity: .22, roughness: .06, metalness: 0,
      side: THREE.DoubleSide, depthWrite: false, clearcoat: 1,
    }));
  const ribs = new THREE.Mesh(
    new THREE.CylinderGeometry(TUNNEL.radius * 1.01, TUNNEL.radius * 1.01, 1, 16, 1, true)
      .rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: ribbing(map), transparent: true, opacity: .7, side: THREE.DoubleSide,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
  const rail = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: .5 }));
  const carriage = new THREE.Group();
  carriage.add(glass, ribs, rail);
  carriage.visible = false;
  tunnel.add(carriage);

  let wall = null, open = false;
  const lay = plan => {
    const curve = tunnelCurve(plan);
    const length = curve.getLength();
    for (const mesh of [glass, ribs]) {
      mesh.geometry.dispose();
      mesh.geometry = new THREE.TubeGeometry(curve, Math.max(64, Math.round(length / 1.6)),
        mesh === ribs ? TUNNEL.radius * 1.01 : TUNNEL.radius, 16, false);
    }
    // A hoop every few metres down the pipe, which is what a tube that long needs to
    // read as something built rather than a smear of glass, and the two rails it is
    // wearing. The ribs' texture repeats along the length, so the hoops keep their
    // size however far the tube happens to run.
    ribs.material.map.repeat.set(Math.max(1, Math.round(length / 4.2)), 1);
    const points = [];
    const steps = Math.max(48, Math.round(length / 2.2));
    for (const side of [-1, 1]) {
      let previous = null;
      for (let rung = 0; rung <= steps; rung++) {
        const at = Math.min(1, rung / steps);
        const here = curve.getPointAt(at), along = curve.getTangentAt(at);
        const across = new THREE.Vector3().crossVectors(along, AXIS_Y).normalize()
          .applyAxisAngle(along, side * Math.PI * .4);
        const point = here.clone().addScaledVector(across, TUNNEL.radius * .92);
        if (previous) points.push(previous.x, previous.y, previous.z, point.x, point.y, point.z);
        previous = point;
      }
    }
    rail.geometry.dispose();
    rail.geometry = new THREE.BufferGeometry();
    rail.geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  };
  return {
    root,
    get open() { return open; },
    // The cut is built in its wall's own frame, so placing it is turning it and
    // rebuilding one grid. A Reliquary that closes moves the patch with its plates.
    place(plan) {
      wall = plan;
      panel.position.set(plan.entry.position.x, plan.entry.position.y, plan.entry.position.z);
      panel.rotation.set(0, Math.atan2(plan.entry.normal.x, plan.entry.normal.z), 0);
      const sealGeometry = patch(plan.entry, plan.half, 'seal');
      const holeGeometry = patch(plan.entry, plan.half, 'hole');
      seal.geometry.dispose();
      hole.geometry.dispose();
      seal.geometry = sealGeometry;
      hole.geometry = holeGeometry;
      if (carriage.visible) lay(plan);
    },
    crumble() {
      if (open || !wall) return;
      open = true;
      seal.visible = false;
      hole.visible = true;
      // The teeth sit on the ragged edge of the mouth itself, so they land on the
      // hole wherever the plan happened to put it and at the size the hole is.
      for (const chunk of teeth) {
        const [along, up] = mouthPoint(chunk.userData.at);
        const at = surfacePoint(wall.entry, along * wall.entry.wide, up * wall.entry.tall,
          WALL.proud + .35 + chunk.userData.tilt * .2, wall.half);
        const local = toLocal(wall.entry, at);
        chunk.position.set(local.x, local.y, local.z);
        chunk.rotation.set(chunk.userData.at * 2.2 + chunk.userData.tilt,
          chunk.userData.at * 1.7, chunk.userData.tilt * 2.6);
        chunk.visible = true;
      }
      lay(wall);
      carriage.visible = true;
    },
    sealUp() {
      open = false;
      seal.visible = true;
      hole.visible = false;
      teeth.forEach(tooth => { tooth.visible = false; });
      carriage.visible = false;
    },
  };
}

// A patch of one habitat's wall as a mesh, in that wall's own frame. It covers more
// wall than the cut is wide, for the reason a picture frame overlaps what it frames:
// the extra border is driven *behind* the habitat's surface, so the panel and the
// shell never argue about which is in front. The surface itself is the baked one,
// displaced by exactly the metres the colour and the normals are painted from.
function patch(place, half, kind = 'seal') {
  const baked = bake(place.map);
  // Fine enough that a groove a metre across is a channel and not a crease: this is
  // one mesh of a few thousand triangles, and it is the only thing in the habitat a
  // player is meant to look at.
  const columns = 95, rows = 71;
  const position = [], uv = [], index = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
    const u = i / columns - .5, v = .5 - j / rows;
    const local = toLocal(place, surfacePoint(place,
      u * place.wide * SPAN, v * place.tall * SPAN, lift(baked, u, v, kind === 'hole'), half));
    position.push(local.x, local.y, local.z);
    // The canvas is painted from its own top left and three.js flips it on load, so
    // the row that is up on the wall is the row that is down in the map's numbering.
    uv.push(i / columns, 1 - j / rows);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const k = j * (columns + 1) + i, l = k + columns + 1;
    index.push(k, l, k + 1, k + 1, l, l + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

// A point on the ragged edge of the mouth, in the cut's own fractions, by walking out
// from the middle until the mouth's own radius is 1. The teeth are hung on this and
// the hole's shading is drawn around it, so neither of them decides where the edge of
// the hole is on its own.
function mouthPoint(angle) {
  let radius = .36;
  for (let at = 0; at < 4; at++) {
    const cu = Math.cos(angle) * radius / 1.05, cv = Math.sin(angle) * radius / 1.2;
    radius /= Math.max(.25, mouthAt(cu, cv));
  }
  return [Math.cos(angle) * radius / 1.05, Math.sin(angle) * radius / 1.2];
}

// ---------------------------------------------------------------------------
// The break. One bake describes it and everything reads that: a grid of heights in
// metres, which the mesh is displaced by and the normals are differentiated from,
// and a grid of crack depth, which the colour and the roughness are painted from.
// So a fissure is a groove you can see edge-on with shading that moves as you walk
// past it, and there is nowhere the two can disagree.
//
// The panel is framed, the way a bombable wall in a real game is: a slab of the
// habitat's own masonry standing a little proud of the face, set in a kerf, with the
// border pushed *behind* the wall. That last part is what stops it clipping. A patch
// laid exactly on a curved shell crosses the surface it is wearing wherever the two
// are sampled differently; a border driven through the wall meets it at a steep
// chamfer instead, and everything behind the wall is invisible from inside it.
// ---------------------------------------------------------------------------

const FIELD = 160;      // the crack pattern, baked in cut space
const CANVAS = 320;     // the panel, baked in wall space
const SPAN = WALL.span; // the geometry spans this multiple of the cut...
const PANEL = 1 / SPAN; // ...so the visible slab is this much of the canvas

// Deterministic, so the cut in a reef is the same cut in every browser.
function rng(seed) {
  let state = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) || 1;
  return () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// The rock's own grain: cheap value noise, three octaves. A crack that runs in a
// straight line, over a surface that is perfectly flat, is the one thing that gives
// a painted wall away, so both are thrown about by this.
function hash(x, y, seed) {
  let state = (x * 374761393 + y * 668265263 + seed * 2246822519) >>> 0;
  state = (state ^ (state >>> 13)) * 1274126177 >>> 0;
  return ((state ^ (state >>> 16)) >>> 0) / 4294967296;
}

function grain(x, y, seed = 0) {
  const ax = Math.floor(x), ay = Math.floor(y);
  const bx = x - ax, by = y - ay;
  const fx = bx * bx * (3 - 2 * bx), fy = by * by * (3 - 2 * by);
  const at = (px, py) => hash(px, py, seed);
  return (at(ax, ay) * (1 - fx) + at(ax + 1, ay) * fx) * (1 - fy)
    + (at(ax, ay + 1) * (1 - fx) + at(ax + 1, ay + 1) * fx) * fy;
}

function marble(x, y, seed = 0) {
  return grain(x, y, seed) * .58 + grain(x * 2.3, y * 2.3, seed + 7) * .27
    + grain(x * 5.7, y * 5.7, seed + 19) * .15;
}

const clamp01 = value => Math.max(0, Math.min(1, value));
const smooth = (from, to, value) => {
  const at = clamp01((value - from) / (to - from));
  return at * at * (3 - 2 * at);
};

const lineTo = (point, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay;
  const length = dx * dx + dy * dy || 1e-6;
  const t = Math.max(0, Math.min(1, ((point[0] - ax) * dx + (point[1] - ay) * dy) / length));
  return Math.hypot(point[0] - ax - dx * t, point[1] - ay - dy * t);
};

/**
 * How a habitat's wall came to be broken, as lines in the cut's own space: -0.5 to
 * 0.5 across and up, `wide` the half-width of a fissure on the same scale. Several
 * fractures across the face, branches off them, twigs off those, three impact stars
 * and a few slabs prised out rather than cracked in place - the pattern a slab of
 * stone under a bomb actually leaves.
 */
function fracture_(map) {
  const random = rng(`${map}-fracture`);
  const seed = [...map].reduce((a, c) => a + c.charCodeAt(0), 11);
  const lines = [];
  const run = (from, to, legs, wobble) => Array.from({ length: legs + 1 }, (_, leg) => [
    from[0] + (to[0] - from[0]) * leg / legs
      + (leg && leg < legs ? (random() - .5) * wobble : 0),
    from[1] + (to[1] - from[1]) * leg / legs
      + (leg && leg < legs ? (random() - .5) * wobble : 0),
  ]);
  // `wide` is the half-width of the break in fractions of the cut, so .02 is a
  // groove about twenty centimetres across on an eleven metre wall: a crack you can
  // see from the other side of the habitat, and still a crack rather than a cave-in.
  // Everything narrows as it branches, the way a real fracture runs out of energy.
  const add = (from, to, wide, legs = 7, wobble = .13) => {
    lines.push({
      points: run(from, to, legs, wobble), wide, feather: wide * 1.75,
      jag: .5 + .8 * random(), seed: seed + lines.length * 31,
    });
    return lines.at(-1);
  };
  const spines = [];
  for (let break_ = 0, count = 2 + (random() < .5 ? 1 : 0); break_ < count; break_++) {
    const vertical = random() < .62;
    const at = -.36 + .72 * (break_ + .3 + .5 * random()) / (count + .3);
    const head = [at + (random() - .5) * .18, -.6], tail = [at + (random() - .5) * .3, .6];
    spines.push(add(vertical ? [head[1], head[0]] : head,
      vertical ? [tail[1], tail[0]] : tail, .026 + .014 * random(), 8, .16));
  }
  for (const spine of spines) {
    for (let fork = 0; fork < 7; fork++) {
      const at = spine.points[1 + fork % (spine.points.length - 2)];
      const away = add(at, [at[0] + (random() - .5) * .84, at[1] + (random() - .5) * .94],
        .011 + .012 * random(), 6, .1);
      for (let twig = 0; twig < 3; twig++) {
        const off = away.points[1 + (twig % Math.max(1, away.points.length - 2))];
        add(off, [off[0] + (random() - .5) * .46, off[1] + (random() - .5) * .52],
          .005 + .005 * random(), 4, .055);
      }
    }
  }
  const stars = [];
  for (let blow = 0; blow < 3; blow++) {
    const at = [(random() - .5) * .68, (random() - .5) * .62];
    stars.push({ at, radius: .045 + .035 * random() });
    for (let arm = 0; arm < 9; arm++) {
      const heading = (arm / 9) * TAU + random() * .45;
      const reach = .16 + .26 * random();
      add(at, [at[0] + Math.cos(heading) * reach, at[1] + Math.sin(heading) * reach * 1.25],
        .008 + .008 * random(), 4, .05);
    }
  }
  const plates = [];
  for (let slab = 0; slab < 2; slab++) {
    plates.push({
      at: [(random() - .5) * .7, (random() - .5) * .66],
      radius: .07 + .06 * random(),
      deep: .16 + .14 * random(),
    });
  }
  return { lines, stars, plates };
}

const PATTERNS = new Map();
const patternOf = map => {
  if (!PATTERNS.has(map)) PATTERNS.set(map, fracture_(map));
  return PATTERNS.get(map);
};

/**
 * How deep the break is at one point of the cut, 0 for solid stone and 1 for the
 * bottom of a fissure. Sharp in the middle and gone within its own width: the wide,
 * soft feather that "cracked" looks like in a painting is exactly what makes a crack
 * look painted, because stone does not thin out over half a metre.
 */
function depthAt({ lines, stars, plates }, u, v) {
  let deep = 0;
  for (const { points, wide, feather, jag, seed } of lines) {
    // Thrown about by the grain, because stone never breaks in a straight line. The
    // wobble is a fraction of the groove's own width, so it kinks and stutters.
    const wob = (marble(u * 22 + seed, v * 22 - seed, seed) - .5) * wide * 2.6 * jag;
    let near = Infinity;
    for (let at = 1; at < points.length; at++) {
      near = Math.min(near, lineTo([u, v + wob], points[at - 1], points[at]));
      if (near < wide * .3) break;
    }
    if (near > feather) continue;
    const at = (near + wob * .15) / feather;
    deep = Math.max(deep, Math.max(0, 1 - at * at)
      * (.86 + .14 * marble(u * 52 + seed, v * 52, seed + 5)));
  }
  for (const { at: [sx, sy], radius } of stars) {
    // The crush where the blow landed, which is small: the cracks are the damage.
    const at = Math.hypot(u - sx, (v - sy) * .86) / radius;
    if (at < 1.6) deep = Math.max(deep, (1 - at / 1.6) ** 1.5 * .55);
  }
  for (const plate of plates) {
    const at = Math.hypot(u - plate.at[0], (v - plate.at[1]) * .92) / plate.radius;
    if (at > 1.5) continue;
    deep = Math.max(deep, at < 1
      ? plate.deep * (.4 + .6 * at) * (1 + .3 * marble(u * 26, v * 26, 9))
      : Math.max(0, .28 - (at - 1) * .8) * plate.deep);
  }
  return clamp01(deep);
}

const FIELDS = new Map();

/** The pattern as a grid of depth, once per habitat. */
function fieldOf(map) {
  if (FIELDS.has(map)) return FIELDS.get(map);
  const pattern = patternOf(map);
  const grid = new Float32Array((FIELD + 1) * (FIELD + 1));
  for (let y = 0; y <= FIELD; y++) {
    for (let x = 0; x <= FIELD; x++) {
      grid[y * (FIELD + 1) + x] = depthAt(pattern, x / FIELD - .5, .5 - y / FIELD);
    }
  }
  FIELDS.set(map, grid);
  return grid;
}

// Bilinear over the baked field, so a coarse grid still paints a smooth crack.
function sample(grid, x, y) {
  const fx = Math.max(0, Math.min(FIELD, x * FIELD / CANVAS));
  const fy = Math.max(0, Math.min(FIELD, y * FIELD / CANVAS));
  const ax = Math.min(FIELD - 1, fx | 0), ay = Math.min(FIELD - 1, fy | 0);
  const ix = fx - ax, iy = fy - ay;
  const at = (px, py) => grid[py * (FIELD + 1) + px];
  return (at(ax, ay) * (1 - ix) + at(ax + 1, ay) * ix) * (1 - iy)
    + (at(ax, ay + 1) * (1 - ix) + at(ax + 1, ay + 1) * ix) * iy;
}

/** The break's mouth: a circle with the fracture's own bite out of the edge. */
const mouthAt = (u, v) => {
  const angle = Math.atan2(v * .9, u);
  return Math.hypot(u * 1.05, v * 1.2) / .36
    + .18 * Math.sin(angle * 5.5 + Math.sin(angle * 3.1) * 2.2);
};

// Every habitat lays its wall in its own courses: the cavern in great ashlar, After
// Hours in brick, the observatory in riveted plate. Sizes are fractions of the cut,
// and the joints continue past the panel into the wall around it, because that is
// what a wall is.
const MASONRY = {
  reef: { wide: .27, tall: .185 },
  crystal: { wide: .2, tall: .3 },
  garden: { wide: .245, tall: .2 },
  ice: { wide: .31, tall: .21 },
  station: { wide: .17, tall: .1 },
  tomb: { wide: .35, tall: .165 },
  cube: { wide: .22, tall: .21 },
  city: { wide: .115, tall: .066 },
};

/** Which block a point sits on, and how far from its joints, 0 on a joint. */
function bond(size, u, v) {
  const { wide: bw, tall: bh } = size;
  const row = Math.floor((v + .5) / bh);
  const across = (u + .5) / bw + (row % 2 ? .5 : 0);
  const col = Math.floor(across);
  const fx = across - col, fy = (v + .5) / bh - row;
  const joint = Math.min(fx, 1 - fx) * bw, jointV = Math.min(fy, 1 - fy) * bh;
  return {
    // Two blocks are never the same stone, so each gets its own shade and its own
    // amount of wear, both of which come out of the same couple of numbers.
    tone: .88 + .2 * hash(col & 511, row & 511, col * 31 + row * 131),
    wear: grain(col * 7 + 3, row * 11 + 5, 17),
    seam: 1 - clamp01(Math.min(joint, jointV) * CANVAS / (bw * CANVAS * .022 + .7)),
  };
}

const BAKED = new Map();

/**
 * The panel, baked once per habitat: heights in metres in front of (+) and behind
 * (-) the wall's own face, and with them the crack's depth, the masonry's shade and
 * a roughness. The mesh is displaced by these numbers and the maps are painted from
 * them, which is the difference between a crack that is carved and one that is
 * drawn.
 */
function bake(map) {
  if (BAKED.has(map)) return BAKED.get(map);
  const grid = fieldOf(map);
  const size = MASONRY[map] ?? { wide: .25, tall: .18 };
  const n = CANVAS;
  const shut = new Float32Array((n + 1) * (n + 1));
  const gape = new Float32Array((n + 1) * (n + 1));
  const deep = new Float32Array((n + 1) * (n + 1));
  const tone = new Float32Array((n + 1) * (n + 1));
  const rug = new Float32Array((n + 1) * (n + 1));
  const seed = [...map].reduce((a, c) => a + c.charCodeAt(0), 5);
  for (let y = 0; y <= n; y++) {
    for (let x = 0; x <= n; x++) {
      const u = x / n - .5, v = .5 - y / n;
      const at = y * (n + 1) + x;
      // Outside the slab is the kerf, and past that the border driven into the wall.
      // The fracture stops at the rim; the masonry carries on past it, because that
      // is what a wall is.
      const edge = Math.max(Math.abs(u), Math.abs(v)) * (2 / PANEL);
      const kerf = smooth(1, 1.16, edge);
      const cracked = edge <= 1.08
        ? sample(grid, (u * SPAN + .5) * CANVAS, (.5 - v * SPAN) * CANVAS) * (1 - smooth(1, 1.08, edge))
        : 0;
      const block = bond(size, u * SPAN, v * SPAN);
      // The relief of the face itself: no block is flat and the joints between them
      // are cut in, so the wall has hollows of its own even where nothing is broken.
      const dish = (marble(u * 42 + seed, v * 42 - seed, seed + 3) - .5) * WALL.grit
        - block.seam * WALL.joint;
      const shoulder = cracked > .03 && cracked < .42
        ? Math.max(0, 1 - Math.abs(cracked - .18) / .18) : 0;
      // A fitted block has a lip all the way round it standing proud of the wall,
      // and the border beyond that is what is driven in behind.
      const margin = smooth(.82, .95, edge) * (1 - smooth(.99, 1.15, edge));
      const face = WALL.proud * (1 - kerf) - WALL.bury * kerf + WALL.frame * margin
        + WALL.lip * shoulder - WALL.carve * cracked * cracked + dish;
      shut[at] = face;
      // And the way in once the slab is gone: the mouth's throat goes back into the
      // rock, its rim stands broken proud of the edge, and everything outside the
      // mouth is pushed behind the face so the habitat's own wall covers it.
      const mouth = mouthAt(u * SPAN, v * SPAN);
      const rim = smooth(1.02, 1.22, mouth);
      gape[at] = (face + WALL.chip * chip(mouth)
        - WALL.throat * smooth(1.16, .42, mouth)) * (1 - rim) - WALL.burial * rim;
      deep[at] = cracked;
      tone[at] = block.tone * (.9 + .2 * block.wear) * (1 - .4 * block.seam)
        * (.94 + .12 * marble(u * 118, v * 118, seed + 11));
      rug[at] = clamp01(.92 - .34 * cracked + .06 * block.seam
        + .1 * marble(u * 85 + 4, v * 85, seed + 23));
    }
  }
  const baked = { shut, gape, deep, tone, rug };
  BAKED.set(map, baked);
  return baked;
}

// The broken teeth standing proud of a hole's edge, in the mouth's own coordinates.
const chip = mouth => (mouth > .86 && mouth < 1.12 ? 1 - Math.abs(mouth - .99) / .13 : 0);

// Bilinear over the baked height, so a mesh forty times coarser than the texture
// still reads the same surface it paints.
function lift({ shut, gape }, u, v, open = false) {
  const grid = open ? gape : shut;
  const fx = Math.max(0, Math.min(CANVAS, (u + .5) * CANVAS));
  const fy = Math.max(0, Math.min(CANVAS, (.5 - v) * CANVAS));
  const ax = Math.min(CANVAS - 1, fx | 0), ay = Math.min(CANVAS - 1, fy | 0);
  const ix = fx - ax, iy = fy - ay;
  const at = (px, py) => grid[py * (CANVAS + 1) + px];
  return (at(ax, ay) * (1 - ix) + at(ax + 1, ay) * ix) * (1 - iy)
    + (at(ax, ay + 1) * (1 - ix) + at(ax + 1, ay + 1) * ix) * iy;
}

function sheet(paint) {
  const node = document.createElement('canvas');
  node.width = node.height = CANVAS;
  paint(node.getContext('2d'));
  return node;
}

// Colour maps, both of them: the mesh is lit by the habitat's own lights, so the
// canvas has to be tagged the way three.js expects a picture of reflected light.
function image(map, pixel) {
  const baked = bake(map);
  const texture = new THREE.CanvasTexture(sheet(ctx => {
    const data = ctx.createImageData(CANVAS, CANVAS);
    for (let y = 0; y < CANVAS; y++) {
      for (let x = 0; x < CANVAS; x++) {
        pixel(baked, x, y, data.data, (y * CANVAS + x) * 4);
      }
    }
    ctx.putImageData(data, 0, 0);
  }));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/**
 * The wall's own colour and the break in it. The material is tinted with the
 * habitat's wall colour, so this is the masonry's light and shade: blocks of stone
 * of slightly different shades, cut joints between them, and the fissures laid over
 * that as near-black grooves with a pale chipped shoulder on each side.
 */
function fracture(map) {
  return image(map, ({ deep, tone }, x, y, rgba, at) => {
    const u = x / CANVAS - .5, v = .5 - y / CANVAS;
    const cracked = deep[y * (CANVAS + 1) + x];
    // Floor of the crack: black. Shoulder: fresh, pale stone. Everything else: the
    // wall, mottled by its own grain and darkened in the joints.
    const inKerf = smooth(1, 1.16, Math.max(Math.abs(u), Math.abs(v)) * (2 / PANEL));
    const shade = tone[y * (CANVAS + 1) + x] * (1 - .78 * inKerf)
      * (1 - .94 * clamp01(cracked * 1.5))
      + .2 * Math.max(0, 1 - Math.abs(cracked - .15) / .19) * (1 - cracked);
    rgba[at] = 255 * clamp01(shade * 1.06);
    rgba[at + 1] = 255 * clamp01(shade * 1.02);
    rgba[at + 2] = 255 * clamp01(shade * .96);
    rgba[at + 3] = 255 * (1 - smooth(1.06, 1.5, Math.max(Math.abs(u), Math.abs(v)) * (2 / PANEL)));
  });
}

/** The same surface, differentiated, so light runs along the rock and not over it. */
function fractureNormal(map) {
  const baked = bake(map);
  const node = sheet(ctx => {
    const data = ctx.createImageData(CANVAS, CANVAS);
    for (let y = 0; y < CANVAS; y++) {
      for (let x = 0; x < CANVAS; x++) {
        const u = x / CANVAS - .5, v = .5 - y / CANVAS;
        const dx = 1 / CANVAS;
        // Slopes out of the height grid, and a whisper of the fine grain over them,
        // which is what keeps a big smooth hollow from reading as blown-up noise.
        const slopeX = (lift(baked, u + dx, v) - lift(baked, u - dx, v)) * 5.5;
        const slopeY = (lift(baked, u, v - dx) - lift(baked, u, v + dx)) * 5.5;
        const gritX = (marble(x * .55, y * .55, 41) - .5) * .1;
        const gritY = (marble(x * .55, y * .55, 57) - .5) * .1;
        const nx = -slopeX + gritX, ny = slopeY + gritY;
        const length = Math.hypot(nx, ny, 1);
        const at = (y * CANVAS + x) * 4;
        data.data[at] = 255 * (nx / length * .5 + .5);
        data.data[at + 1] = 255 * (ny / length * .5 + .5);
        data.data[at + 2] = 255 * (1 / length * .5 + .5);
        data.data[at + 3] = 255;
      }
    }
    ctx.putImageData(data, 0, 0);
  });
  const texture = new THREE.CanvasTexture(node);
  texture.anisotropy = 8;
  return texture;
}

/** Damp black at the bottom of a fissure, chalky where the stone is freshly torn. */
function fractureRough(map) {
  const node = sheet(ctx => {
    const data = ctx.createImageData(CANVAS, CANVAS);
    const { rug, deep } = bake(map);
    for (let y = 0; y < CANVAS; y++) {
      for (let x = 0; x < CANVAS; x++) {
        const value = rug[y * (CANVAS + 1) + x] * .82 + deep[y * (CANVAS + 1) + x] * .1;
        const at = (y * CANVAS + x) * 4;
        data.data[at] = data.data[at + 1] = data.data[at + 2] = 255 * clamp01(value);
        data.data[at + 3] = 255;
      }
    }
    ctx.putImageData(data, 0, 0);
  });
  const texture = new THREE.CanvasTexture(node);
  texture.anisotropy = 4;
  return texture;
}

/**
 * The hole the slab used to be: the same masonry, and then the mouth - a chewed rim
 * of broken stone and the dark of the rock behind it, which the displaced mesh has
 * already pushed into a throat, so the shade is describing real geometry.
 */
function breach(map) {
  return image(map, ({ tone }, x, y, rgba, at) => {
    const u = x / CANVAS - .5, v = .5 - y / CANVAS;
    const mouth = mouthAt(u * SPAN, v * SPAN);
    if (mouth > 1.18) {
      // Unbroken wall, which is behind the habitat's own face: nothing to draw.
      rgba[at + 3] = 0;
      return;
    }
    if (mouth > .98) {
      // The rim: stone torn forward, catching the light on one side of the hole and
      // dropping into shadow on the other, which is what sells the depth the mesh
      // has already been pushed into.
      const angle = Math.atan2(v, u);
      const lip = 1 - (mouth - .98) / .2;
      const face = .34 + .66 * lip * (.5 + .5 * Math.cos(angle - 2.2));
      const stone = tone[y * (CANVAS + 1) + x];
      rgba[at] = 255 * clamp01(face * (.7 + .45 * stone));
      rgba[at + 1] = 255 * clamp01(face * (.72 + .42 * stone));
      rgba[at + 2] = 255 * clamp01(face * (.74 + .4 * stone));
      rgba[at + 3] = 255;
      return;
    }
    // The throat: the back of the rock, and the pipe a long way down it catching
    // what light there is.
    const into = 1 - mouth / .98;
    const glow = Math.max(0, marble(x * .055 + 3, y * .055, 71) - .66) * 2.2;
    rgba[at] = 255 * (.01 + .12 * into * into + glow * .45);
    rgba[at + 1] = 255 * (.012 + .15 * into * into + glow * .66);
    rgba[at + 2] = 255 * (.016 + .22 * into * into + glow);
    rgba[at + 3] = 255;
  });
}

/**
 * The pipe's own skin: the sheen glass gets where it curves away from you, and the
 * hoop that holds it to the rock. The tube repeats it along its length, so the hoops
 * stay the size of a snake however far the route happens to run.
 */
function ribbing(map) {
  const random = rng(`${map}-rib`);
  const node = document.createElement('canvas');
  node.width = 16; node.height = 96;
  const ctx = node.getContext('2d');
  for (let around = 0; around < node.height; around++) {
    const at = (around / node.height) * TAU;
    // Bright on the shoulders of the tube, dark where you see straight through the
    // middle of it and where it turns away underneath.
    const sheen = Math.pow(Math.abs(Math.cos(at)), 3) * .5 + .05;
    ctx.fillStyle = `rgba(186,238,255,${sheen.toFixed(3)})`;
    ctx.fillRect(0, around, node.width, 1);
  }
  const edge = 3 + Math.round(random() * 2);
  const band = ctx.createLinearGradient(0, 0, edge, 0);
  band.addColorStop(0, 'rgba(140,214,246,0)');
  band.addColorStop(.4, 'rgba(224,251,255,.9)');
  band.addColorStop(.75, 'rgba(150,212,238,.35)');
  band.addColorStop(1, 'rgba(140,214,246,0)');
  ctx.fillStyle = band;
  ctx.fillRect(0, 0, edge, node.height);
  const texture = new THREE.CanvasTexture(node);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export const SECRET_MAPS = Object.keys(SEATS);
