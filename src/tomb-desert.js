import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TOMB_BOUNDS } from './tomb-rules.js';

const {halfX,floor}=TOMB_BOUNDS;
const sun=new THREE.Vector3(.72,.57,-.39).normalize();
const horizon=new THREE.Color(0xe4e3d8);

function desertSky() {
  const sky=new THREE.Mesh(new THREE.SphereGeometry(1,24,16),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,toneMapped:false,
    uniforms:{horizon:{value:horizon},blue:{value:new THREE.Color(0x1294c9)},sun:{value:sun}},
    vertexShader:/* glsl */`
      varying vec3 direction;
      void main() {
        direction=position;
        vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0);
        gl_Position=clip.xyww;
      }
    `,
    fragmentShader:/* glsl */`
      uniform vec3 horizon, blue, sun;
      varying vec3 direction;
      void main() {
        vec3 ray=normalize(direction);
        float altitude=smoothstep(-.038,.39,ray.y);
        vec3 sky=mix(horizon,blue,sqrt(altitude));
        float daylight=pow(max(dot(ray,sun),0.0),8.0);
        gl_FragColor=vec4(sky+daylight*vec3(.26,.22,.14),1.0);
        #include <colorspace_fragment>
      }
    `,
  }));
  sky.name='Desert sky';
  sky.frustumCulled=false;
  sky.renderOrder=10;
  return sky;
}

function landscapeMaterial(map) {
  return new THREE.ShaderMaterial({
    uniforms:{surface:{value:map},horizon:{value:horizon}},
    vertexShader:/* glsl */`
      attribute vec3 color;
      varying vec2 tile;
      varying vec3 light, world;
      void main() {
        tile=uv;
        light=color;
        world=(modelMatrix*vec4(position,1.0)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.0);
      }
    `,
    fragmentShader:/* glsl */`
      uniform sampler2D surface;
      uniform vec3 horizon;
      varying vec2 tile;
      varying vec3 light, world;
      void main() {
        vec3 color=texture2D(surface,tile).rgb*light;
        float haze=smoothstep(39.0,169.0,distance(cameraPosition,world))*.93;
        gl_FragColor=vec4(mix(color,horizon,haze),1.0);
        #include <colorspace_fragment>
      }
    `,
    toneMapped:false,
  });
}

function duneHeight(x,z) {
  const distance=-x-halfX;
  const swirl=1.24*Math.sin(z*.087+distance*.042);
  const slope=.5+.5*Math.sin(distance*.205+z*.055+swirl);
  const relief=1.1+2.1*(1-Math.exp(-distance*.054));
  const distantRidge=(distance-110+8*Math.sin(z*.034))/16;
  const crest=Math.exp(-distantRidge*distantRidge)*(4.5+2.6*Math.cos(z*.058));
  return floor-2.65+relief*slope**2.2+.77*Math.sin(distance*.091-z*.043)+crest;
}

function dunes(mobile,map) {
  const depth=162;
  const geometry=new THREE.PlaneGeometry(depth,322,mobile ? 50 : 64,mobile ? 78 : 96)
    .rotateX(-Math.PI/2).translate(-halfX-.4-depth/2,0,0);
  const positions=geometry.attributes.position, uv=geometry.attributes.uv;
  for (let i=0;i<positions.count;i++) {
    const x=positions.getX(i),z=positions.getZ(i);
    positions.setY(i,duneHeight(x,z));
    uv.setXY(i,(x+.51*z)/8,(z-.21*x)/8);
  }
  geometry.computeVertexNormals();
  const normals=geometry.attributes.normal,colors=[],direction=new THREE.Vector3();
  for (let i=0;i<positions.count;i++) {
    const x=positions.getX(i),z=positions.getZ(i);
    const towardWall=(-halfX-x)/sun.x;
    const belowRoof=1-THREE.MathUtils.smoothstep(positions.getY(i)+sun.y*towardWall,TOMB_BOUNDS.roof-3,TOMB_BOUNDS.roof+2);
    const insideWall=1-THREE.MathUtils.smoothstep(Math.abs(z+sun.z*towardWall),halfX-2,halfX+3);
    const light=.51+.76*Math.max(0,direction.fromBufferAttribute(normals,i).dot(sun))
      +.10*Math.sin(x*.27+Math.sin(z*.29))-.26*belowRoof*insideWall;
    colors.push(light*1.055,light,light*.89);
  }
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const mesh=new THREE.Mesh(geometry,landscapeMaterial(map));
  mesh.name='Desert dunes';
  return mesh;
}

function pyramids(map) {
  const pieces=[];
  const tint=new THREE.Color(), normal=new THREE.Vector3();
  const foot=floor-2.7;
  for (const [distance,z,base,height,angle,steps] of [
    [42,12,33,21,.63,23], [57,-15,27,16,.52,19], [78,-43,22,12,.66,15],
  ]) {
    const x=-halfX-distance,rise=height/steps;
    function course(bottom,top,start,end,cap) {
      const indexed=new THREE.CylinderGeometry(top/Math.SQRT2,bottom/Math.SQRT2,end-start,4,1,true);
      const geometry=indexed.toNonIndexed().rotateY(angle+Math.PI/4).translate(x,(end+start)/2,z);
      indexed.dispose();
      geometry.computeVertexNormals();
      const {uv,position,normal:normals}=geometry.attributes;
      const colors=[];
      for (let i=0;i<uv.count;i++) {
        const side=Math.floor(i/6), across=uv.getX(i)*4-side-.5;
        const size=THREE.MathUtils.lerp(bottom,top,uv.getY(i));
        uv.setXY(i,across*size/10+side*.19,(position.getY(i)-foot)/6.7);
        const facing=normal.fromBufferAttribute(normals,i).dot(sun);
        const light=.61+1.08*Math.max(0,facing);
        tint.setHex(cap ? 0xffefdc : 0xf9ddb8).multiplyScalar(light);
        colors.push(tint.r,tint.g,tint.b);
      }
      geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
      pieces.push(geometry);
    }
    course(base+2.1,base+1.7,foot,foot+.85,false);
    for (let row=0;row<steps;row++) {
      const bottom=base*(1-row/steps);
      const top=Math.max(.1,base*(1-(row+1)/steps));
      const start=foot+.85+row*rise,ledge=start+rise*.91;
      const cap=distance===57 && row/steps>.78;
      const lip=THREE.MathUtils.lerp(top,bottom,cap ? .06 : .32);
      course(bottom,lip,start,ledge,cap);
      course(lip,top,ledge,start+rise,cap);
    }
  }
  const mesh=new THREE.Mesh(mergeGeometries(pieces),landscapeMaterial(map));
  mesh.name='Desert pyramids';
  pieces.forEach(piece=>piece.dispose());
  return mesh;
}

export function createTombDesert(mobile,sand,stone) {
  const root=new THREE.Group();
  root.name='Desert beyond the tomb';
  root.add(dunes(mobile,sand),pyramids(stone),desertSky());
  return root;
}
