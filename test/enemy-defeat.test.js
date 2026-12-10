import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createEnemyDefeats } from "../src/enemy-defeat.js";
import { createPatrolModel } from "../src/patrol-models.js";

test("all patrols heat and cool independently, then recoil and retire", () => {
  const world = new THREE.Group();
  const defeats = createEnemyDefeats(world);
  const records = ["fish","bat","bird","hawk"].map(species => {
    const { root, ...rig } = createPatrolModel(species);
    const other = createPatrolModel(species);
    const pigment = rig.body.material.color.clone();
    const glow = rig.body.material.emissive.clone();
    const geometry = rig.body.geometry;

    rig.setHeat(.3);
    const warmGreen = rig.body.material.color.g;
    rig.setHeat(.85);
    assert.ok(rig.body.material.color.g < warmGreen);
    assert.ok(rig.body.material.emissive.r > glow.r);
    assert.ok(other.body.material.color.equals(pigment));
    rig.setHeat(0);
    assert.ok(rig.body.material.color.equals(pigment));
    assert.ok(rig.body.material.emissive.equals(glow));

    root.userData = { model:species, rig };
    world.add(root);
    defeats.play(root,new THREE.Vector3(0,0,-1),false);
    rig.releaseMaterials();
    assert.equal(root.getObjectByName("Patrol warning").visible,false);
    assert.equal(root.parent,world,"the model remains visible for its defeat animation");
    assert.ok(rig.body.material.isShaderMaterial);
    assert.equal(other.body.geometry,geometry);
    other.releaseMaterials();
    return { root, rig };
  });

  assert.equal(defeats.update(.20),true);
  for (const { root, rig } of records) {
    assert.ok(root.position.z < -.4 && root.rotation.x > .55);
    assert.ok(rig.body.material.uniforms.progress.value > .25);
    assert.ok(rig.jawBottom.rotation.x < -.4);
  }
  assert.equal(defeats.update(.5),false);
  for (const { root } of records) assert.equal(root.parent,null);
  assert.ok(world.children.filter(child=>child.name==="Enemy defeat flash").every(child=>!child.visible));
});
