import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createEnemyDefeats } from "../src/enemy-defeat.js";
import { createPatrolModel } from "../src/patrol-models.js";

test("scarab meshes have usable normals for lighting and the defeat effect", () => {
  const scarab=createPatrolModel("scarab");
  const normal=new THREE.Vector3();
  scarab.root.traverse(part=>{
    if (!part.isMesh) return;
    const normals=part.geometry.attributes.normal;
    for (let i=0;i<normals.count;i++) {
      assert.ok(Math.abs(normal.fromBufferAttribute(normals,i).lengthSq()-1)<.001,
        `Invalid scarab normal in ${part.parent.name}, vertex ${i}`);
    }
  });
  scarab.releaseMaterials();
});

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

test("cats keep their own tail pose when a patrol dissolves",()=>{
  const world=new THREE.Group(), defeats=createEnemyDefeats(world);
  const cat=createPatrolModel("cat"), other=createPatrolModel("cat");
  cat.tailCurve.morphTargetInfluences[1]=.71;
  assert.equal(other.tailCurve.morphTargetInfluences[1],0);
  cat.root.userData={model:"cat",rig:cat};
  world.add(cat.root);
  defeats.play(cat.root,new THREE.Vector3(0,0,-1),false);
  assert.equal(defeats.update(.20),true);
  assert.equal(cat.tailCurve.morphTargetInfluences[1],.71);
  assert.equal(cat.tailCurve.material.uniforms.tint.value.getHex(),0xffa978);
  assert.notEqual(other.tailCurve.material,cat.tailCurve.material);
  assert.equal(defeats.update(.5),false);
  cat.releaseMaterials();
  other.releaseMaterials();
});
