import * as THREE from "three";
import { EFFECTS } from "./race-rules.js";

export function boostModels(litOnly = false) {
  return Object.fromEntries(
    Object.entries(EFFECTS).map(([kind, effect]) => {
      const model = new THREE.Group();
      const enamel = new THREE.MeshStandardMaterial({
        color: effect.color,
        emissive: effect.color,
        emissiveIntensity: litOnly ? 0 : 0.45,
        roughness: 0.28,
      });
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.87, 0.026, 5, 36),
        litOnly ? enamel : new THREE.MeshBasicMaterial({ color: effect.color }),
      );
      halo.rotation.x = 0.3;
      model.add(halo);
      if (kind === "magnet") {
        const arc = new THREE.Mesh(
          new THREE.TorusGeometry(0.34, 0.115, 8, 20, Math.PI),
          enamel,
        );
        arc.rotation.z = Math.PI;
        model.add(arc);
        const pole = new THREE.CylinderGeometry(0.115, 0.115, 0.4, 8);
        for (const side of [-1, 1]) {
          const end = new THREE.Mesh(pole, enamel);
          end.position.set(side * 0.34, 0.19, 0);
          model.add(end);
        }
      } else if (kind === "sprint") {
        // Two forward chevrons ">>".
        const chevron = new THREE.ConeGeometry(0.24, 0.34, 4);
        for (const side of [-1, 1]) {
          const arrow = new THREE.Mesh(chevron, enamel);
          arrow.rotation.x = -Math.PI / 2; arrow.position.set(0, side * 0.05, -side * 0.18);
          arrow.scale.set(1.25, 0.5, 1);
          model.add(arrow);
        }
      } else {
        const gem = new THREE.OctahedronGeometry(0.31);
        for (const side of [-1, 1]) {
          const prism = new THREE.Mesh(gem, enamel);
          prism.position.set(side * 0.19, side * 0.12, 0);
          prism.scale.y = 1.4;
          model.add(prism);
        }
      }
      model.userData.name = effect.name;
      return [kind, model];
    }),
  );
}
