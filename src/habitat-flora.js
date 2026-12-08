import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// A gradient along each rock's height bakes contact shade into the lower ledges.
// The surface profile differs by habitat, even where collision volumes are shared.
export function landform(key) {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const p = geo.attributes.position,
    colors = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const wave = Math.sin(3 * x + 2 * z) + 0.5 * Math.cos(6 * z - 3 * y + x);
    const band = Math.tanh(2 * Math.sin(y * 10 + 0.7 * wave));
    let radius = 1 + 0.09 * wave + (key === "reef" ? 0.09 : 0.045) * band;
    if (key === "garden") radius *= 1.03 - 0.1 * y;
    const elevation = key === "crystal" ? y + 0.085 * wave : y + 0.045 * wave;
    p.setXYZ(i, x * radius, elevation, z * radius);
    const shade = 0.53 + (0.4 * (y + 1)) / 2 + 0.06 * band;
    colors.push(
      shade,
      shade * (key === "garden" ? 1.08 : 1),
      shade * (key === "reef" ? 1.05 : 0.95),
    );
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function sprig() {
  const pieces = [];
  // Curled blades bend away from the central stalk and catch the skylight.
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4,
      base = i * 0.09,
      w = 0.1 + 0.04 * Math.sin(i);
    const leaf = new THREE.PlaneGeometry(1, 1, 2, 5),
      p = leaf.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const u = p.getY(j) + 0.5,
        side = p.getX(j) * 2;
      const width = w * (0.04 + Math.sin(u * Math.PI) ** 0.64);
      const reach = (0.42 + 0.12 * Math.cos(i)) * u;
      p.setXYZ(
        j,
        Math.cos(a) * reach - Math.sin(a) * side * width,
        base + 0.53 * u - 0.24 * u * u + 0.028 * (1 - Math.abs(side)),
        Math.sin(a) * reach + Math.cos(a) * side * width,
      );
    }
    leaf.computeVertexNormals();
    pieces.push(leaf);
  }
  const result = mergeGeometries(pieces);
  pieces.forEach((g) => g.dispose());
  return result;
}

function flowers() {
  const petals = [];
  for (let i = 0; i < 6; i++) {
    const piece = new THREE.SphereGeometry(1, 6, 4);
    piece.scale(0.1, 0.065, 0.21);
    piece.rotateX(-0.28);
    piece.translate(0, 0, 0.13);
    piece.rotateY((i * Math.PI) / 3);
    petals.push(piece);
  }
  const merged = mergeGeometries(petals);
  petals.forEach((p) => p.dispose());
  return merged;
}

function fan() {
  // One cutout for the fine branches of an entire sea fan.
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.lineCap = "round";
  function branch(x, y, length, angle, width, depth, seed) {
    const ex = x + Math.sin(angle) * length,
      ey = y - Math.cos(angle) * length;
    ctx.lineWidth = width;
    ctx.strokeStyle = depth > 3 ? "#ffd8b5" : "#fff9e8";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + length * Math.sin(angle) * 0.35,
      y - length * 0.6,
      ex,
      ey,
    );
    ctx.stroke();
    if (!depth) return;
    for (const side of [-1, 1]) {
      const tilt = 0.29 + 0.14 * Math.sin(seed * 9 + side);
      branch(
        ex,
        ey,
        length * (0.71 + 0.07 * Math.cos(seed + side)),
        angle * 0.85 + side * tilt,
        width * 0.73,
        depth - 1,
        seed * 1.7 + side,
      );
    }
  }
  for (let i = -3; i <= 3; i++) branch(128, 253, 45, i * 0.36, 7, 6, 12 + i);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function scatterHabitat(key, beds, add, clock) {
  if (key === "crystal" || !beds.length) return;
  let seed = 123419;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const leaf = [],
    bloom = [],
    fans = [],
    sponges = [];
  for (const bed of beds) {
    for (let i = 0; i < 7; i++) {
      const dx = (rand() - 0.5) * 1.3,
        dz = (rand() - 0.5) * 1.3;
      const p = bed.position.clone();
      p.x += dx * bed.scale.x;
      p.z += dz * bed.scale.z;
      p.y += bed.scale.y * Math.sqrt(Math.max(0, 1 - dx * dx - dz * dz)) - 0.18;
      const h = 0.8 + rand() * 1.1;
      const entry = {
        position: p,
        rotation: rand() * 6.28,
        scale: new THREE.Vector3(h, h, h),
      };
      if (key === "garden") {
        leaf.push({
          ...entry,
          color: new THREE.Color().setHSL(
            0.22 + rand() * 0.065,
            0.47,
            0.32 + rand() * 0.17,
          ),
        });
        if (i % 2 === 0)
          bloom.push({
            ...entry,
            position: p.clone().add(new THREE.Vector3(0, 0.68 * h, 0)),
            color: new THREE.Color(i % 4 === 0 ? 0xffce53 : 0xff93ad),
          });
      } else if (i % 3 === 0) {
        const height = 2.5 + rand() * 2.2;
        fans.push({
          ...entry,
          scale: new THREE.Vector3(height * 1.2, height, 1),
          color: new THREE.Color(rand() > 0.48 ? 0xfc8066 : 0xbb74c7),
        });
      } else {
        const r = 0.2 + rand() * 0.33;
        sponges.push({
          ...entry,
          scale: new THREE.Vector3(r, r * (1.7 + rand()), r),
          color: new THREE.Color(rand() > 0.5 ? 0xf8b569 : 0xce8076),
        });
      }
    }
  }
  if (key === "garden") {
    const material = new THREE.MeshStandardMaterial({
      side: THREE.DoubleSide,
      roughness: 0.85,
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.windTime = clock;
      shader.vertexShader =
        "uniform float windTime;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\ntransformed.x+=.085*position.y*position.y*sin(windTime*1.6+instanceMatrix[3].x);",
        );
    };
    add(sprig(), material, leaf, (e) => e);
    add(
      flowers(),
      new THREE.MeshStandardMaterial({ roughness: 0.65 }),
      bloom,
      (e) => e,
    );
  } else {
    const card = new THREE.PlaneGeometry(1, 1);
    card.translate(0, 0.5, 0);
    const mat = new THREE.MeshStandardMaterial({
      map: fan(),
      alphaTest: 0.32,
      side: THREE.DoubleSide,
      roughness: 0.9,
    });
    mat.userData.ownsMap = true;
    add(card, mat, fans, (e) => e);
    const tube = new THREE.LatheGeometry(
      [
        [0.46, 0],
        [0.66, 0.34],
        [0.8, 0.88],
        [0.75, 1],
        [0.53, 1.04],
        [0.46, 0.82],
        [0.21, 0.45],
      ].map((v) => new THREE.Vector2(...v)),
      10,
    );
    add(
      tube,
      new THREE.MeshStandardMaterial({
        roughness: 0.9,
        side: THREE.DoubleSide,
      }),
      sponges,
      (e) => e,
    );
  }
}
