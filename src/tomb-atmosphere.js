import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TOMB_BOUNDS, TOMB_UPDRAFTS } from './tomb-rules.js';

const {floor,roof}=TOMB_BOUNDS;
export const TOMB_POOL = {x:-25.1,z:23.6,width:8.5,depth:13.2};

const uvVertex = /* glsl */`
  varying vec2 tile;
  void main() {
    tile=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
  }
`;

export function createReflectingPool(clock) {
  const {x,z,width,depth}=TOMB_POOL;
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(width,depth).rotateX(-Math.PI/2),new THREE.ShaderMaterial({
    uniforms:{clock},
    vertexShader:uvVertex,
    fragmentShader:/* glsl */`
      uniform float clock;
      varying vec2 tile;
      void main() {
        vec2 uv=tile;
        float ripples=sin(uv.y*39.0+sin(uv.x*19.0)*1.7-clock*2.2)
                    +sin(uv.y*29.0-uv.x*12.0+clock*1.7);
        float bands=smoothstep(.9,1.72,ripples);
        float reflected=exp(-16.0*abs(uv.x-.56+.044*ripples));
        float shore=1.0-smoothstep(.34,.5,max(abs(uv.x-.5),abs(uv.y-.5)));
        vec3 water=mix(vec3(.021,.14,.22),vec3(.035,.29,.38),shore);
        water+=vec3(.14,.32,.33)*bands*(.22+.56*reflected)*shore;
        water+=vec3(.62,.38,.16)*reflected*bands*.36*shore;
        gl_FragColor=vec4(water,1.0);
        #include <colorspace_fragment>
      }
    `,
  }));
  mesh.name='Blue reflecting pool';
  mesh.position.set(x,floor+.086,z);
  return mesh;
}

export function createSunShafts(clock,mobile) {
  const root=new THREE.Group();
  root.name='Sun shafts';
  const heights=roof-floor-.38;
  const volumes=TOMB_UPDRAFTS.map(({x,z,radius})=>
    new THREE.CylinderGeometry(radius*.58,radius,heights,mobile ? 12 : 18,1,true)
      .translate(x,floor+.13+heights*.5,z));
  const material=new THREE.ShaderMaterial({
    uniforms:{clock},
    side:THREE.DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:/* glsl */`
      varying vec2 tile;
      varying float facing;
      void main() {
        tile=uv;
        vec4 eye=modelViewMatrix*vec4(position,1.0);
        facing=abs(dot(normalize(normalMatrix*normal),normalize(-eye.xyz)));
        gl_Position=projectionMatrix*eye;
      }
    `,
    fragmentShader:/* glsl */`
      uniform float clock;
      varying vec2 tile;
      varying float facing;
      void main() {
        float fibers=.57+.43*cos(tile.x*122.0+sin(tile.y*13.0-clock*.47));
        float volume=smoothstep(.04,.36,facing);
        // With multisampling, edge fragments can extrapolate a UV past the cylinder.
        float top=.08+.22*pow(clamp(tile.y,0.0,1.0),2.1);
        float alpha=smoothstep(.02,.24,tile.y)*volume*top*(.74+.26*fibers);
        gl_FragColor=vec4(1.0,.64,.28,alpha);
        #include <colorspace_fragment>
      }
    `,
  });
  root.add(new THREE.Mesh(mergeGeometries(volumes),material));
  volumes.forEach(part=>part.dispose());

  const positions=[], seeds=[];
  const count=mobile ? 29 : 47;
  for (const [index,{x,z,bottom,top,radius}] of TOMB_UPDRAFTS.entries()) {
    for (let i=0;i<count;i++) {
      positions.push(x,bottom,z);
      seeds.push((i*.382+index*.163)%1,top-bottom,radius*(.27+.58*((i*.721)%1)));
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('seed',new THREE.Float32BufferAttribute(seeds,3));
  const motes=new THREE.Points(geometry,new THREE.ShaderMaterial({
    uniforms:{clock},
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:/* glsl */`
      uniform float clock;
      attribute vec3 seed;
      varying float gleam;
      void main() {
        float rise=fract(seed.x+clock*.17);
        float angle=seed.x*331.4+clock*.74;
        float radial=seed.z*(.91+.09*cos(rise*8.0));
        vec3 p=position+vec3(cos(angle)*radial,seed.y*rise,sin(angle)*radial);
        vec4 eye=modelViewMatrix*vec4(p,1.0);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp(53.0/max(1.0,-eye.z),1.1,4.8);
        gleam=smoothstep(0.0,.19,rise)*(1.0-smoothstep(.75,1.0,rise));
      }
    `,
    fragmentShader:/* glsl */`
      varying float gleam;
      void main() {
        float alpha=(1.0-smoothstep(.10,.5,length(gl_PointCoord-.5)))*gleam;
        gl_FragColor=vec4(1.0,.8,.48,alpha*.89);
        #include <colorspace_fragment>
      }
    `,
  }));
  motes.frustumCulled=false;
  root.add(motes);
  return root;
}
