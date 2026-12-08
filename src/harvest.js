import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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

export function createProduce() {
  const loader = new THREE.TextureLoader();
  const trim = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .64 });
  return varieties.map(({ name, profile, color }, index) => {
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
    const texture = loader.load(import.meta.env.BASE_URL + 'textures/' + name.toLowerCase() + '.webp');
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshStandardMaterial({ color, map: texture, vertexColors: true, roughness: [.32,.51,.58][index] });
    const top = profile.at(-1)[1];
    const foliage = new THREE.Mesh(crown(top, index), trim);
    if (index === 1) foliage.position.x = .07*(top+.65)**2;
    const model = new THREE.Group();
    model.add(new THREE.Mesh(skin,material), foliage);
    model.userData.name = name;
    return model;
  });
}
