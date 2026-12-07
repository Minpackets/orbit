import * as THREE from "three";
import { EFFECTS } from "./race-rules.js";

export function boostModels() {
  return Object.fromEntries(
    Object.entries(EFFECTS).map(([kind, effect]) => {
      const model = new THREE.Group();
      const enamel = new THREE.MeshStandardMaterial({
        color: effect.color,
        emissive: effect.color,
        emissiveIntensity: 0.45,
        roughness: 0.28,
      });
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.87, 0.026, 5, 36),
        new THREE.MeshBasicMaterial({ color: effect.color }),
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
