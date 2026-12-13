import * as THREE from 'three';

// Sample the panorama directly at the far plane, including through portals.
export function createArenaBackdrop(name,map,{heading=.5,horizon=.5,exposure=1}={}) {
  const material=new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,toneMapped:false,
    uniforms:{panorama:{value:map},heading:{value:heading},horizon:{value:horizon},exposure:{value:exposure}},
    vertexShader:/* glsl */`
      varying vec3 direction;
      void main() {
        direction=position;
        vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0);
        gl_Position=clip.xyww;
      }
    `,
    fragmentShader:/* glsl */`
      uniform sampler2D panorama;
      uniform float heading,horizon,exposure;
      varying vec3 direction;
      void main() {
        vec3 ray=normalize(direction);
        float u=fract(atan(ray.z,ray.x)/6.2831853+heading);
        float v=clamp(horizon+asin(clamp(ray.y,-1.0,1.0))/3.14159265,.001,.999);
        float texU=mix(.007,.993,u);
        vec3 color=texture2D(panorama,vec2(texU,v)).rgb;
        float seam=min(u,1.0-u);
        if (seam<.035) {
          vec3 opposite=texture2D(panorama,vec2(1.0-texU,v)).rgb;
          color=mix((color+opposite)*.5,color,smoothstep(0.0,.035,seam));
        }
        gl_FragColor=vec4(color*exposure,1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh=new THREE.Mesh(new THREE.SphereGeometry(1,32,20),material);
  mesh.name=name;
  mesh.frustumCulled=false;
  mesh.renderOrder=-10;
  return mesh;
}

// Baked spill on the deck or pavement avoids a real light per fixture.
export function createLightPools(name,entries,{wet=false}={}) {
  const material=new THREE.ShaderMaterial({
    uniforms:{wet:{value:Number(wet)}},
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
    vertexShader:/* glsl */`
      varying vec2 pool;
      varying vec3 tint;
      void main() {
        pool=uv*2.0-1.0;
        tint=instanceColor;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);
      }
    `,
    fragmentShader:/* glsl */`
      uniform float wet;
      varying vec2 pool;
      varying vec3 tint;
      void main() {
        float edge=length(pool);
        float spread=1.0-smoothstep(.06,1.0,edge);
        float streak=.65+.35*sin(pool.y*96.0+2.1*cos(pool.x*21.0));
        float glint=(1.0-smoothstep(0.0,.62,abs(pool.x)))*streak;
        float alpha=spread*spread*(.64+wet*glint*.36);
        gl_FragColor=vec4(tint,alpha);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),material,entries.length);
  mesh.name=name;
  const pose=new THREE.Object3D(), tint=new THREE.Color();
  for (const [index,{x,y,z,width,depth,color,intensity,angle=0}] of entries.entries()) {
    pose.position.set(x,y,z);
    pose.scale.set(width,1,depth);
    pose.rotation.y=angle;
    pose.updateMatrix();
    mesh.setMatrixAt(index,pose.matrix);
    mesh.setColorAt(index,tint.set(color).multiplyScalar(intensity));
  }
  return mesh;
}
