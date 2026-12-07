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

export function createProduce() {
  const loader = new THREE.TextureLoader();
  const stemColor = new THREE.Color(0x6c4124);
  const leafColor = new THREE.Color(0x5b9538);
  const trim = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .66 });
  return varieties.map(({ name, profile, color }, index) => {
    const curve = new THREE.SplineCurve(profile.map(p => new THREE.Vector2(...p)));
    const skin = new THREE.LatheGeometry(curve.getPoints(28), 32);
    const points = skin.attributes.position;
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i), z = points.getZ(i);
      const lobe = 1 + Math.cos(5 * Math.atan2(z, x)) * (index === 0 ? .045 : .013);
      points.setXYZ(i, x * lobe, points.getY(i), z * lobe);
    }
    skin.computeVertexNormals();
    const texture = loader.load(import.meta.env.BASE_URL + 'textures/' + name.toLowerCase() + '.webp');
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshStandardMaterial({ color, map: texture, roughness: [.32,.51,.58][index] });
    const top = profile.at(-1)[1];
    const stem = new THREE.CylinderGeometry(.026,.048,.34,7).rotateZ(-.27).translate(.045,top+.12,0).toNonIndexed();
    const leaf = new THREE.BufferGeometry();
    leaf.setAttribute('position', new THREE.Float32BufferAttribute([
      .08,top+.21,0, .32,top+.33,-.13, .38,top+.38,0,
      .08,top+.21,0, .38,top+.38,0, .29,top+.29,.15,
      .32,top+.33,-.13, .66,top+.36,.015, .38,top+.38,0,
      .38,top+.38,0, .66,top+.36,.015, .29,top+.29,.15
    ],3));
    leaf.computeVertexNormals();
    stem.deleteAttribute('uv');
    for (const [part, tint] of [[stem,stemColor],[leaf,leafColor]]) {
      const colors = new Float32Array(part.attributes.position.count * 3);
      for (let i=0; i<colors.length; i+=3) tint.toArray(colors,i);
      part.setAttribute('color',new THREE.BufferAttribute(colors,3));
    }
    const model = new THREE.Group();
    model.add(new THREE.Mesh(skin,material),new THREE.Mesh(mergeGeometries([stem,leaf]),trim));
    stem.dispose(); leaf.dispose();
    model.userData.name = name;
    return model;
  });
}
