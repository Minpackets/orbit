import * as THREE from "three";
import { floorY, roofY, wallClearance } from "./arena-shape.js";
import { touchesGardenTree } from "./garden-tree.js";
import { cubeClearance } from "./cube-rules.js";

// Cache solid instances once per layout. Raycasting their individual bounds skips
// whole thickets without traversing every triangle in every instance each frame.
export function createCameraGuard() {
  const solids = [],
    candidates = [];
  const proxyMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const local = new THREE.Matrix4();
  const direction = new THREE.Vector3(),
    sample = new THREE.Vector3(),
    offset = new THREE.Vector3();
  const right = new THREE.Vector3(),
    up = new THREE.Vector3(),
    normalUp = new THREE.Vector3(0, 1, 0);
  const ray = new THREE.Raycaster(),
    hits = [];
  const probes = [
    [0, 0],
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ];
  function rebuild(meshes) {
    solids.length = 0;
    for (const mesh of meshes) {
      if (!mesh.isInstancedMesh) continue;
      const geometry = mesh.geometry;
      geometry.computeBoundingSphere();
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, local);
        const proxy = new THREE.Mesh(geometry, proxyMaterial);
        proxy.matrixWorld.multiplyMatrices(mesh.matrixWorld, local);
        const bounds = geometry.boundingSphere
          .clone()
          .applyMatrix4(proxy.matrixWorld);
        solids.push({ proxy, bounds });
      }
    }
  }
  function collectSolids(anchor, direction, length, clearance) {
    candidates.length = 0;
    ray.set(anchor, direction);
    for (const solid of solids) {
      const { center, radius } = solid.bounds;
      if (anchor.distanceToSquared(center) > (length + radius + clearance) ** 2)
        continue;
      if (ray.ray.distanceSqToPoint(center) <= (radius + clearance) ** 2)
        candidates.push(solid.proxy);
    }
  }
  function solve(camera, anchor, wanted, map, movingObstacle, cubeHalf) {
    direction.subVectors(wanted, anchor);
    let length = direction.length();
    if (length < 0.001) {
      camera.position.copy(anchor);
      return;
    }
    direction.multiplyScalar(1 / length);
    const halfY =
      camera.near * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const halfX = halfY * camera.aspect;
    const clearance = 0.18 + Math.hypot(halfX, halfY);
    const shellClearance = clearance + (map === "garden" ? 0.32 : 0); // Allow for the inward face of each glazing bar.
    function margin(d) {
      sample.copy(anchor).addScaledVector(direction, d);
      if (map === "cube") return cubeClearance(sample,cubeHalf)-shellClearance;
      const { x, y, z } = sample;
      return (
        Math.min(
          y - floorY(x, z,map),
          roofY(map, x, z) - y,
          wallClearance(map,x,y,z),
        ) - shellClearance
      );
    }
    // March conservatively over the analytic relief, including the near-plane
    // footprint and the small interpolation error of the tessellated shell.
    for (let d = 0; d <= length;) {
      const free = margin(d);
      if (free <= 0.035) {
        length = Math.max(0, d - 0.05);
        break;
      }
      if (d === length) break;
      d = Math.min(length, d + Math.max(0.025, free * 0.45));
    }
    // The near plane uses the same swept radii as the oak. Avoid raycasting
    // every bark triangle when the camera swings across the centre.
    if (map === "garden" && Math.hypot(anchor.x,anchor.z) < 21+length) {
      for (let d = 0; length > 0; d = Math.min(length,d+.24)) {
        sample.copy(anchor).addScaledVector(direction,d);
        if (touchesGardenTree(sample,clearance+.18)) {
          length = Math.max(0,d-.25);
          break;
        }
        if (d === length) break;
      }
    }
    if (movingObstacle) {
      for (let d=0;length>0;d=Math.min(length,d+.28)) {
        sample.copy(anchor).addScaledVector(direction,d);
        if (movingObstacle(sample,clearance+.11)) {length=Math.max(0,d-.28);break;}
        if (d===length) break;
      }
    }
    collectSolids(anchor,direction,length,clearance);
    if (candidates.length) {
      right.crossVectors(direction, normalUp);
      if (right.lengthSq() < 0.00001) right.set(1, 0, 0);
      right.normalize();
      up.crossVectors(right, direction).normalize();
      for (const [sx, sy] of probes) {
        offset
          .copy(anchor)
          .addScaledVector(right, sx * (halfX + 0.06))
          .addScaledVector(up, sy * (halfY + 0.06));
        ray.set(offset, direction);
        ray.far = length + clearance;
        hits.length = 0;
        ray.intersectObjects(candidates, false, hits);
        if (hits.length)
          length = Math.min(length, Math.max(0, hits[0].distance - clearance));
      }
    }
    camera.position.copy(anchor).addScaledVector(direction, length);
  }
  function blocksSight(origin, target) {
    direction.subVectors(target,origin);
    const length = direction.length();
    if (length < .35) return false;
    direction.multiplyScalar(1/length);
    collectSolids(origin,direction,length,0);
    if (!candidates.length) return false;
    ray.far = length - .28;
    hits.length = 0;
    return ray.intersectObjects(candidates,false,hits).length > 0;
  }
  return { rebuild, solve, blocksSight };
}
