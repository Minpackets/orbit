import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { STAR, STAR_BONUS, CAKE, CAKE_BONUS, MAGMA, MAGMA_BONUS } from './race-rules.js';

export const stages = [
  { catches: 0, speed: 0.82, hazards: 0, sweep: 0, points: 10 },
  { catches: 3, speed: 1.0, hazards: 1, sweep: 0.32, points: 15 },
  { catches: 7, speed: 1.13, hazards: 2, sweep: 0.40, points: 20 },
  { catches: 12, speed: 1.28, hazards: 3, sweep: 0.47, points: 25 },
  { catches: 18, speed: 1.45, hazards: 4, sweep: 0.55, points: 30 },
];

export function stageIndex(catches) {
  return stages.findLastIndex(stage => catches >= stage.catches);
}

const varieties = [
  { name: 'Apple', profile: [[0,-.48],[.19,-.57],[.39,-.48],[.56,-.16],[.62,.22],[.55,.44],[.37,.52],[.17,.43],[0,.34]], color: 0xffdbcc },
  { name: 'Pear', profile: [[0,-.65],[.25,-.62],[.48,-.48],[.55,-.18],[.49,.08],[.31,.32],[.18,.58],[.13,.74],[0,.76]], color: 0xecffbc },
  { name: 'Mandarin', profile: [[0,-.42],[.28,-.43],[.52,-.3],[.62,-.08],[.62,.14],[.49,.34],[.27,.42],[0,.37]], color: 0xffe4b5 },
];

// A folded blade catches the light on either side of its midrib. The leaf,
// stem and citrus calyx share one material and one draw call per fruit.
function leafBlade(length, width, lift) {
  const positions = [], colors = [], indices = [];
  const shades = [0x446f2b, 0x77a33a, 0xb6cc67, 0x709b38, 0x508632].map(c => new THREE.Color(c));
  for (let row = 0; row <= 7; row++) {
    const t = row / 7;
    const blade = Math.sin(Math.PI * t) ** .85;
    for (let column = 0; column < 5; column++) {
      const u = (column - 2) / 2;
      positions.push(t * length, lift * t + blade * (.11 - .09 * Math.abs(u)), width * u * blade + .06*t*t);
      const c = shades[column];
      colors.push(c.r, c.g, c.b);
      if (row === 7 || column === 4) continue;
      const a = row*5 + column;
      indices.push(a,a+1,a+5, a+1,a+6,a+5);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function crown(top, index) {
  const citrus = index === 2;
  const stemHeight = [.26, .37, .085][index];
  const tip = new THREE.Vector3(citrus ? .015 : .1, top + stemHeight, -.018);
  const path = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, top-.025, 0),
    new THREE.Vector3(-.028, top + stemHeight*.6, 0), tip);
  const stem = new THREE.TubeGeometry(path, 5, citrus ? .045 : .034, 7, false);
  stem.deleteAttribute('uv');
  const bark = new THREE.Color(citrus ? 0x73913d : 0x67402b);
  const colors = new Float32Array(stem.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) bark.toArray(colors, i);
  stem.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const parts = [stem, leafBlade(citrus ? .48 : .57, index === 1 ? .12 : .15, citrus ? .12 : .18)
    .rotateX(-.48).rotateY(index*.8-.5).translate(tip.x, tip.y-.03, tip.z)];
  if (citrus) {
    for (let i = 0; i < 5; i++)
      parts.push(leafBlade(.24,.052,-.035).rotateY(i*Math.PI*2/5).translate(0,top+.047,0));
  }
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

export function createHarvestModels(loader) {
  const trim = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .64 });
  const textures = new Map();
  for (const { name } of varieties) {
    const texture = loader.load(import.meta.env.BASE_URL + 'textures/' + name.toLowerCase() + '.webp');
    texture.colorSpace = THREE.SRGBColorSpace;
    textures.set(name, texture);
  }
  const produce = varieties.map(({ name, profile, color }, index) => {
    const curve = new THREE.SplineCurve(profile.map(p => new THREE.Vector2(...p)));
    const skin = new THREE.LatheGeometry(curve.getPoints(22), 28);
    const points = skin.attributes.position;
    const tint = new THREE.Color(), neutral = new THREE.Color(0xffffff);
    const blush = new THREE.Color([0xff9b91,0xffac64,0xffc07c][index]);
    const colors = new Float32Array(points.count * 3);
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i), y = points.getY(i), z = points.getZ(i);
      const angle = Math.atan2(z, x);
      const lobe = 1 + Math.cos(5 * angle) * (index === 0 ? .055 : .013);
      const bend = index === 1 ? .07 * (y+.65)**2 : 0;
      points.setXYZ(i, x * lobe + bend, y, z * lobe);
      const sunward = Math.max(0, Math.cos(angle-.8)) * Math.min(1, Math.hypot(x,z)*3);
      tint.copy(neutral).lerp(blush, sunward * (index === 1 ? .48 : .21)).toArray(colors, i*3);
    }
    skin.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    skin.computeVertexNormals();
    const texture = textures.get(name);
    const material = new THREE.MeshStandardMaterial({ color, map: texture, vertexColors: true, roughness: [.32,.51,.58][index] });
    const top = profile.at(-1)[1];
    const foliage = new THREE.Mesh(crown(top, index), trim);
    if (index === 1) foliage.position.x = .07*(top+.65)**2;
    const model = new THREE.Group();
    model.add(new THREE.Mesh(skin,material), foliage);
    model.userData.name = name;
    return model;
  });
  const superfruit = produce[0].clone();
  const skin = superfruit.children[0];
  skin.material = skin.material.clone();
  skin.material.color.setHex(0xd997ee);
  skin.material.emissive.setHex(0x5925a8);
  skin.material.emissiveIntensity = .8;
  const halo = new THREE.Mesh(new THREE.TorusGeometry(.90,.035,6,36),
    new THREE.MeshStandardMaterial({color:0xd6b4ff,emissive:0x9360ec,emissiveIntensity:.8,roughness:.48}));
  halo.rotation.set(.76,.15,.38);
  superfruit.add(halo);
  superfruit.scale.setScalar(1.16);
  superfruit.userData.name = 'Superfruit';
  return {
    produce,
    starfruit: createStarfruit(textures.get('Pear')),
    superfruit,
    cake: createFruitCake(),
    magma: createMagmaFruit(),
  };
}

// The prize inside every cracked wall: a whole fruit cake, iced, with a cherry
// on it, because the point of a secret is that it should look like somebody went
// to trouble. It is drawn to be read from a distance, so the icing carries the
// glow rather than the sponge.
function createFruitCake() {
  const model = new THREE.Group();
  const cake = new THREE.Group();
  const layer = (y, height, color, radius = .53) => {
    const slice = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 22),
      new THREE.MeshStandardMaterial({ color, roughness: y < .3 ? .9 : .55 }));
    slice.position.y = y;
    cake.add(slice);
    return slice;
  };
  layer(-.19, .18, 0xd8a25c);
  layer(-.06, .08, 0xb04a3c);
  layer(.06, .2, 0xd8a25c);
  const icing = layer(.21, .1, 0xfff3e2, .56);
  icing.material.emissive = new THREE.Color(0xffd9ea);
  icing.material.emissiveIntensity = .25;
  // Drips, so the top edge is not a clean cylinder.
  for (let i = 0; i < 9; i++) {
    const drip = new THREE.Mesh(new THREE.SphereGeometry(.075, 8, 6), icing.material);
    const a = i * Math.PI * 2 / 9;
    drip.position.set(Math.cos(a) * .5, .17 - (i % 3) * .05, Math.sin(a) * .5);
    drip.scale.y = 1.6;
    cake.add(drip);
  }
  for (let i = 0; i < 5; i++) {
    const candied = new THREE.Mesh(new THREE.SphereGeometry(.062, 7, 5),
      new THREE.MeshStandardMaterial({
        color: [0x4fd07a, 0xff5f5f, 0xffd23f, 0x8f6bff, 0xff8a3d][i], roughness: .35,
        emissive: [0x1d5c33, 0x6b1f1f, 0x6a5313, 0x362063, 0x63341a][i], emissiveIntensity: .5,
      }));
    const a = i * Math.PI * 2 / 5 + .4;
    candied.position.set(Math.cos(a) * .3, .28, Math.sin(a) * .3);
    cake.add(candied);
  }
  const cherry = new THREE.Mesh(new THREE.SphereGeometry(.11, 12, 9),
    new THREE.MeshStandardMaterial({ color: 0xd61f36, roughness: .28, emissive: 0x5c0a14, emissiveIntensity: .6 }));
  cherry.position.y = .38;
  const stalk = new THREE.Mesh(new THREE.CylinderGeometry(.014,.014,.14,5),
    new THREE.MeshStandardMaterial({ color: 0x4b6b2c }));
  stalk.position.set(.03, .48, 0);
  stalk.rotation.z = -.5;
  cake.add(cherry, stalk);
  cake.scale.setScalar(1.06);
  model.add(cake);
  model.userData.name = 'Fruit cake';
  model.userData.kind = CAKE;
  model.userData.value = CAKE_BONUS;
  return model;
}

// The Beam's line does not so much cook a critter as set it alight: a husk of
// char with something molten still moving inside it. Same silhouette family as
// the fruit it replaced, so the eye reads "pickup", but the whole thing glows.
function createMagmaFruit() {
  const model = new THREE.Group();
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(.46, 1),
    new THREE.MeshStandardMaterial({ color: 0xff7a1e, emissive: 0xff5a10, emissiveIntensity: 2.1, roughness: .5 }));
  const crust = new THREE.MeshStandardMaterial({ color: 0x241a17, roughness: .96 });
  const shard = new THREE.IcosahedronGeometry(.3, 0);
  // Six plates of char, pushed out along the axes so the core shows between them.
  for (const [x, y, z] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]) {
    const plate = new THREE.Mesh(shard, crust);
    plate.position.set(x * .34, y * .34, z * .34);
    plate.scale.set(1, .55, 1.25);
    plate.lookAt(x * 2, y * 2, z * 2);
    model.add(plate);
  }
  const veins = new THREE.Mesh(new THREE.TorusGeometry(.62,.035,5,26),
    new THREE.MeshStandardMaterial({ color: 0xffb066, emissive: 0xff6a14, emissiveIntensity: 1.6, roughness: .4 }));
  veins.rotation.set(.7, .3, .2);
  model.add(core, veins);
  model.userData.name = 'Magma fruit';
  model.userData.kind = MAGMA;
  model.userData.value = MAGMA_BONUS;
  return model;
}

// Five longitudinal ribs taper into the blossom end of a ripe carambola.
function createStarfruit(peelTexture) {
  const positions = [], colors = [], indices = [];
  const uvs = [];
  const flesh = new THREE.Color(0xf39623), ridge = new THREE.Color(0xffeb80);
  const seam = new THREE.Color(0xb39234), tint = new THREE.Color();
  const slices = 40, rows = 18;
  for (let row = 0; row <= rows; row++) {
    const t = row / rows;
    const girth = Math.max(.013, Math.sin(Math.PI * t) ** .65);
    for (let s = 0; s < slices; s++) {
      const angle = Math.PI * 2 * s / slices;
      const rib = (1 - Math.abs((s % 8) - 4) / 4) ** 1.65;
      const r = (.32 + .43 * rib) * girth;
      positions.push(Math.cos(angle + t * .12) * r, (t - .5) * 1.62, Math.sin(angle + t * .12) * r);
      uvs.push(.5 + Math.sin(angle + .2) * girth * .49, t);
      tint.copy(flesh).lerp(ridge, .12 + .88 * rib).lerp(seam, rib * (.22 + .42 * t));
      colors.push(tint.r, tint.g, tint.b);
      if (row === rows) continue;
      const a = row * slices + s, b = row * slices + (s + 1) % slices;
      indices.push(a, a + slices, b, b, a + slices, b + slices);
    }
  }
  for (let s = 1; s < slices - 1; s++) {
    const cap = rows * slices;
    indices.push(0, s, s + 1, cap, cap + s + 1, cap + s);
  }
  const skin = new THREE.BufferGeometry();
  skin.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  skin.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  skin.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  skin.setIndex(indices);
  skin.computeVertexNormals();
  const model = new THREE.Group();
  const fruit = new THREE.Mesh(skin, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .48, bumpMap: peelTexture, bumpScale: .018, emissive: 0x462707,
  }));
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(.022, .042, .12, 6),
    new THREE.MeshStandardMaterial({ color: 0x6e6130 }));
  stem.position.set(.016, .85, 0);
  stem.rotation.z = -.25;
  fruit.add(stem);
  fruit.rotation.set(.88, .22, -.42);
  model.add(fruit);
  model.userData.name = 'Starfruit';
  model.userData.kind = STAR;
  model.userData.bonus = 25;
  return model;
}
