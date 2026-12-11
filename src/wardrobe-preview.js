import * as THREE from 'three';
import { buildSnakeHead } from './snake-head.js';
import { equipHeadCosmetic } from './snake-cosmetics.js';
import { createPetRider } from './snake-pets.js';
import { COSMETICS, PETS } from './progression.js';

function bodyGeometry() {
  const profile=[[.36,.46],[.405,.71],[.402,1.43],[.36,1.98],[.283,2.47],[.12,2.87],[.01,3.05]];
  const geometry=new THREE.LatheGeometry(profile.map(pair=>new THREE.Vector2(...pair)),24).rotateX(Math.PI/2);
  const p=geometry.attributes.position;
  const colors=new Float32Array(p.count*3);
  const dark=new THREE.Color(0x3f7251), light=new THREE.Color(0xc3df8f), tint=new THREE.Color();
  for (let i=0;i<p.count;i++) {
    const z=p.getZ(i), y=p.getY(i);
    p.setX(i,p.getX(i)+Math.max(0,z-1.35)**2*.17);
    tint.copy(dark).lerp(light,.43+.38*Math.sin(y*3.8)).toArray(colors,i*3);
  }
  geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  return geometry;
}

// Both wardrobe views capture a still using the game's WebGL renderer.
export function createWardrobePreview(renderer,width,height,headMaterial) {
  const target=new THREE.WebGLRenderTarget(width,height);
  const pixels=new Uint8Array(width*height*4);
  const srgb=Uint8Array.from({length:256},(_,i)=>{
    const x=i/255;
    return Math.round(255*(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055));
  });
  const backdrop={reef:0x063337,crystal:0x231b3a,garden:0x283728,ice:0x193549,city:0x382b38};
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(31,width/height,.1,10);
  const head=new THREE.Group();
  buildSnakeHead(head,headMaterial);
  const body=new THREE.Mesh(bodyGeometry(),headMaterial);
  const rider=createPetRider(scene);
  const right=new THREE.Vector3(1,0,0), up=new THREE.Vector3(0,1,0), forward=new THREE.Vector3(0,0,-1);
  const lamp=new THREE.DirectionalLight(0xffebd2,2.1);
  lamp.position.set(3,5,-3);
  const rim=new THREE.DirectionalLight(0x9bddff,1.65);
  rim.position.set(-2,2,3);
  scene.add(head,body,new THREE.HemisphereLight(0xc6eff2,0x584457,1.8),lamp,rim);
  let image;
  return (canvas,kind,selected,equippedGear)=>{
    const pets=kind==='pet';
    equipHeadCosmetic(head,pets ? equippedGear : selected);
    body.visible=pets;
    rider.equip(pets ? selected : null);
    if (pets) {
      rider.pose(.008,.397,1.49,right,up,forward,1.17,Infinity,false);
      if (selected==='penguin') {
        camera.position.set(1.27,1.12,.10);
        camera.lookAt(0,.69,1.46);
      } else {
        camera.position.set(2.65,1.72,-1.64);
        camera.lookAt(0,.48,1.17);
      }
    } else if (selected==='top-hat') {
      camera.position.set(1.92,1.29,-2.68);
      camera.lookAt(0,.34,-.02);
    } else {
      camera.position.set(1.84,1.13,-2.52);
      camera.lookAt(0,.23,-.02);
    }
    const item=(pets ? PETS : COSMETICS)[selected];
    scene.background=new THREE.Color(backdrop[item?.theme] ?? 0x183238);
    const previous=renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      renderer.readRenderTargetPixels(target,0,0,width,height,pixels);
    } finally { renderer.setRenderTarget(previous); }
    const ctx=canvas.getContext('2d');
    image??=ctx.createImageData(width,height);
    for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
      const src=((height-y-1)*width+x)*4, dest=(y*width+x)*4;
      image.data[dest]=srgb[pixels[src]];
      image.data[dest+1]=srgb[pixels[src+1]];
      image.data[dest+2]=srgb[pixels[src+2]];
      image.data[dest+3]=255;
    }
    ctx.putImageData(image,0,0);
  };
}
