import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4, Vector3 } from 'three';
import { createMeadowGrass } from '../src/garden-meadow.js';

for (const mobile of [false, true]) {
  test(`Meadow blades remain across Cloud Garden on ${mobile ? 'mobile' : 'desktop'}`, () => {
    const { mesh, update } = createMeadowGrass(40, () => -13, { value: 0 }, mobile);
    const lawn = mesh.getObjectByName('Meadow grass');
    const detail = mesh.getObjectByName('Meadow grass detail');
    const count = lawn.count;
    const bufferVersion = lawn.instanceMatrix.version;
    const position = new Vector3(), matrix = new Matrix4();
    const extent = new Set();
    for (let i = 0; i < count; i++) {
      lawn.getMatrixAt(i,matrix);
      position.setFromMatrixPosition(matrix);
      if (position.x > 37) extent.add('east');
      if (position.x < -37) extent.add('west');
      if (position.z > 37) extent.add('north');
      if (position.z < -37) extent.add('south');
    }
    assert.equal(extent.size,4);

    update(new Vector3(0,60,0));
    assert.equal(detail.count,0);
    assert.equal(lawn.count,count);
    update(new Vector3(-30,-9,0));
    assert.ok(detail.count > 0);
    update(new Vector3(30,-9,0));
    assert.ok(detail.count > 0);
    assert.equal(lawn.count,count);
    assert.equal(lawn.instanceMatrix.version,bufferVersion);
  });
}
