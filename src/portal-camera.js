import * as THREE from 'three';
import { PORTAL, portalBasis } from './portal-rules.js';

export const PORTAL_VIEW_EXTENT=PORTAL.radius*1.3;
export const PORTAL_DETAIL_LAYER=1;
export const PORTAL_PREVIEW_LAYER=2;

export function createPortalCamera() {
  const camera=new THREE.PerspectiveCamera();
  const relative=new THREE.Vector3();
  const right=new THREE.Vector3(), up=new THREE.Vector3(), back=new THREE.Vector3(), matrix=new THREE.Matrix4();
  function frame(eye,entrance,exit,viewDistance=150) {
    const entry=portalBasis(entrance.normal);
    relative.subVectors(eye,entrance);
    const depth=relative.dot(entry.normal);
    if (depth<=.04) return false;
    const x=relative.dot(entry.right), y=relative.dot(entry.up);
    const face=portalBasis(exit.normal);
    right.copy(face.right).negate();
    up.copy(face.up);
    back.copy(face.normal).negate();
    camera.position.copy(exit).addScaledVector(right,x).addScaledVector(up,y).addScaledVector(back,depth);
    camera.quaternion.setFromRotationMatrix(matrix.makeBasis(right,up,back));
    // The exit is the screen plane of an off-axis camera. Its near plane
    // sits just past the gate, so masonry behind the exit cannot occlude it.
    const near=depth+.035, scale=near/depth;
    const size=PORTAL_VIEW_EXTENT;
    camera.near=near;
    camera.far=near+viewDistance;
    camera.projectionMatrix.makePerspective((-size-x)*scale,(size-x)*scale,
      (size-y)*scale,(-size-y)*scale,camera.near,camera.far);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld(true);
    return true;
  }
  return {camera,frame};
}
