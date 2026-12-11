import * as THREE from 'three';
import { SNAKE_LETTERS } from './letter-hunt.js';
import { trafficApproaches } from './city-rules.js';

let glyphs;
function letterTexture(letter) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=160;
  const ctx=canvas.getContext('2d');
  const halo=ctx.createRadialGradient(80,80,30,80,80,78);
  halo.addColorStop(0,'#ffd68769');
  halo.addColorStop(1,'#ffd68700');
  ctx.fillStyle=halo;
  ctx.fillRect(0,0,160,160);
  ctx.beginPath();
  for (let i=0;i<8;i++) {
    const a=i*Math.PI/4;
    ctx.lineTo(80+Math.sin(a)*62,80+Math.cos(a)*62);
  }
  ctx.closePath();
  const enamel=ctx.createLinearGradient(22,17,130,144);
  enamel.addColorStop(0,'#514b28');
  enamel.addColorStop(.47,'#193833');
  enamel.addColorStop(1,'#182a29');
  ctx.fillStyle=enamel;
  ctx.fill();
  ctx.strokeStyle='#ffe5a1';
  ctx.lineWidth=3.4;
  ctx.stroke();
  ctx.fillStyle='#fff2cb';
  ctx.font='800 79px system-ui, sans-serif';
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.fillText(letter,80,82);
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  return texture;
}

export function createLetterPickups(route) {
  glyphs??=Array.from(SNAKE_LETTERS,letterTexture);
  const root=new THREE.Group();
  root.name='SNAKE letters';
  const letters=route.map(({x,y,z},index)=>{
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:glyphs[index],transparent:true,depthWrite:false,toneMapped:false}));
    sprite.name=SNAKE_LETTERS[index];
    sprite.position.set(x,y,z);
    root.add(sprite);
    return sprite;
  });
  function update(next,time,reducedMotion,visible) {
    for (const [index,sprite] of letters.entries()) {
      sprite.visible=index>=next && (!visible || visible(sprite.position));
      if (!sprite.visible) continue;
      const active=index===next;
      const bob=reducedMotion ? 0 : Math.sin(time*2.6+index);
      const {y,z,lane}=route[index];
      const road=lane!==undefined;
      sprite.position.y=y+bob*(road ? .08 : .17);
      sprite.scale.setScalar(active ? (road ? 1.92 : 2.36)+bob*.13 : 1.78);
      sprite.material.opacity=active ? .98 : .42;
      if (road) sprite.material.color.setHex(active && trafficApproaches(z,time,lane) ? 0xff885f : 0xffffff);
    }
  }
  update(0,0,true);
  return {root,update};
}
