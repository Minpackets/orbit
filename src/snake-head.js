import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Cross sections run from neck to nose. The wide cheeks taper into a low,
// rounded muzzle, with the lower jaw following the same outline.
const sections = [
  // z, half-width, half-height, center height
  [.76, .05, .05, 0], [.66, .32, .29, 0], [.50, .40, .33, .008],
  [.29, .54, .38, .025], [.08, .59, .385, .035], [-.14, .55, .35, .03],
  [-.33, .47, .29, .005], [-.52, .37, .215, -.03], [-.76, .29, .16, -.055],
  [-.88, .23, .115, -.055], [-.95, .13, .075, -.06], [-.97, .002, .004, -.06],
];

function profilePoint(section, angle) {
  const [z, width, height, y] = section;
  const s = Math.sin(angle), c = Math.cos(angle);
  return new THREE.Vector3(width * Math.sign(s) * Math.abs(s) ** .86,
    y - height * Math.sign(c) * Math.abs(c) ** .81, z);
}

function shell(lowerJaw) {
  const positions = [], uvs = [], colors = [], indices = [];
  const sides = 32;
  // Luminance-only pattern: the racer's hue rides in material.color so the
  // head actually re-tints per lane. Green baked here used to swallow the
  // per-player tint and made every racer's head read the same.
  const top = new THREE.Color(0xfafaf6);
  const stripe = new THREE.Color(0x5e6a62);
  const jaw = new THREE.Color();
  for (const [i, section] of sections.entries()) {
    for (let j = 0; j <= sides; j++) {
      const angle = j / sides * Math.PI * 2;
      const p = profilePoint(section, angle);
      positions.push(p.x, p.y, p.z);
      uvs.push(j / sides, (p.z + .97) / 1.73);
      const height = -Math.cos(angle);
      if (lowerJaw) {
        jaw.setHex(height > -.51 ? 0x9a9c92 : 0xdcdad0);
        colors.push(jaw.r, jaw.g, jaw.b);
      } else {
        const mask = section[0] > -.52 && section[0] < .51 && Math.abs(height - .15) < .20;
        const tint = mask ? stripe : top;
        colors.push(tint.r, tint.g, tint.b);
      }
      if (i === sections.length - 1 || j === sides) continue;
      const lower = -Math.cos((j + .5) / sides * Math.PI * 2) < -.38;
      if (lower !== lowerJaw) continue;
      const a = i * (sides + 1) + j, b = a + sides + 1;
      indices.push(a,b,a+1, a+1,b,b+1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function buildSnakeHead(root, skin) {
  root.add(new THREE.Mesh(shell(false), skin));
  // The jaw shares the skin material so it re-tints with the skull; only the
  // eyes and nostrils keep baked colour, merged into their own detail mesh.
  root.add(new THREE.Mesh(shell(true), skin));
  const features = [];
  function oval(center, normal, width, height, depth, color) {
    const geometry = new THREE.SphereGeometry(1, 14, 8);
    const outward = normal.clone().normalize();
    const across = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), outward).normalize();
    const up = new THREE.Vector3().crossVectors(outward, across);
    geometry.scale(width, height, depth);
    geometry.applyMatrix4(new THREE.Matrix4().makeBasis(across, up, outward).setPosition(center));
    const rgb = new THREE.Color(color);
    const colors = new Float32Array(geometry.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    features.push(geometry);
  }
  for (const side of [-1, 1]) {
    const normal = new THREE.Vector3(side * .86, .42, -.28).normalize();
    const eye = new THREE.Vector3(side * .488, .192, -.218);
    oval(eye, normal, .174, .138, .073, 0x304e38);
    oval(eye.clone().addScaledVector(normal, .038), normal, .136, .111, .059, 0xf8b948);
    oval(eye.clone().addScaledVector(normal, .087), normal, .024, .087, .02, 0x172e27);
    const glint = eye.clone().addScaledVector(normal, .094);
    glint.y += .045;
    oval(glint, normal, .024, .020, .012, 0xfff6cf);
    oval(new THREE.Vector3(side * .222, .04, -.813), normal, .033, .019, .010, 0x384d35);
  }
  const detailMesh = new THREE.Mesh(mergeGeometries(features),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42 }));
  root.add(detailMesh);
  for (const part of features) part.dispose();
}
