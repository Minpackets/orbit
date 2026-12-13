import * as THREE from 'three';
import { portalBasis, portalColor } from './portal-rules.js';
import { createPortalCamera, PORTAL_DETAIL_LAYER, PORTAL_PREVIEW_LAYER, PORTAL_VIEW_EXTENT } from './portal-camera.js';
import { CLASSIC_COLOR } from './race-rules.js';

const desktopView={size:320,distance:150,interval:.018,refresh:.031};
const mobileViews=[
  {size:96,distance:32,range:25,interval:.15},
  {size:80,distance:26,range:22,interval:.23},
  {size:72,distance:22,range:19,interval:.32},
];
const vertexShader=`
  varying vec2 q;
  void main() {
    q=uv*2.-1.;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;

function gateMaterial() {
  return new THREE.ShaderMaterial({
    transparent:true,side:THREE.DoubleSide,depthWrite:false,forceSinglePass:true,
    uniforms:{tint:{value:new THREE.Color()},clock:{value:0},charge:{value:0},linked:{value:0},opacity:{value:1},
      viewMap:{value:null},showView:{value:0},viewDepth:{value:null},
      viewNear:{value:0},viewFar:{value:0},viewHaze:{value:new THREE.Color()}},
    vertexShader,
    fragmentShader:`
      uniform vec3 tint;
      uniform float clock,charge,linked,opacity,showView;
      uniform sampler2D viewMap,viewDepth;
      uniform float viewNear,viewFar;
      uniform vec3 viewHaze;
      varying vec2 q;
      void main() {
        float r=length(q)*1.30;
        float a=atan(q.y,q.x);
        float ripple=.017*sin(a*5.+clock*2.)+.012*sin(a*13.-clock*4.);
        float edge=abs(r-1.+ripple);
        float rim=exp(-edge*edge*3100.);
        float haze=exp(-edge*edge*62.);
        float threads=.5+.5*sin(a*17.+r*22.-clock*6.);
        float shards=pow(.5+.5*sin(a*8.-clock*1.2),15.);
        float inside=1.-smoothstep(.935,1.,r);
        float spiral=pow(.5+.5*sin(r*31.-clock*4.+sin(a*3.+r*4.)),6.);
        float stars=pow(.5+.5*sin(a*29.+clock*.7),29.)*pow(.5+.5*sin(r*87.+a*17.),18.);
        float face=gl_FrontFacing ? 1. : .48;
        vec3 ink=tint*(.085+linked*.19+spiral*.12+stars*.88);
        vec3 edgeLight=tint*(.34*haze+.55*haze*threads+rim*(1.15+charge))
          +mix(tint,vec3(.94,.96,1.),.67)*(rim*.60+shards*haze*.45);
        vec3 rgb=mix(edgeLight+ink*inside,edgeLight,1.-face);
        float alpha=clamp(haze*.43+rim*.92+inside*(.39+linked*.36)*face,0.,1.);
        if (linked<-.5) {
          rgb=edgeLight;
          alpha=clamp(haze*.25+rim*.7,0.,1.);
        } else if (linked<.5) {
          float seal=1.-smoothstep(.966,.997,r);
          float band=1.-smoothstep(.025,.049,abs(r-.86));
          float hatch=step(.68,fract((q.x+q.y)*18.));
          float closedMark=1.-smoothstep(.029,.05,abs(abs(q.x)-abs(q.y)));
          closedMark*=1.-smoothstep(.42,.49,r);
          vec3 cap=vec3(.008,.012,.021)+tint*(.055+hatch*.06+band*.17);
          cap+=mix(tint,vec3(.86,.91,1.),.42)*closedMark*.84;
          rgb=mix(edgeLight*.56,cap,seal);
          alpha=max(seal,haze*.22+rim*.56);
        } else if (gl_FrontFacing && showView>.5 && r<1.) {
          vec2 uv=q*.5+.5;
          vec3 scenery=texture2D(viewMap,uv).rgb;
          if(viewFar>0.) {
            float depth=texture2D(viewDepth,uv).r;
            float span=viewFar-viewNear;
            float beyondExit=(viewNear*viewFar)/(viewFar-depth*span)-viewNear;
            // Background pixels already show the habitat sky. Soften only
            // geometry near the shorter mobile clipping plane.
            if(depth<.99999) scenery=mix(scenery,viewHaze,smoothstep(span*.63,span,beyondExit));
          }
          float glass=1.-smoothstep(.973,.998,r);
          rgb=mix(rgb,scenery+edgeLight*.57,glass);
          alpha=max(alpha,glass);
        }
        gl_FragColor=vec4(rgb,alpha*opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function createPortalEffects(world,reducedMotion,mobile,ownerColor=()=>CLASSIC_COLOR) {
  const group=new THREE.Group();
  group.name='Linked portals';
  world.add(group);
  const disk=new THREE.PlaneGeometry(PORTAL_VIEW_EXTENT*2,PORTAL_VIEW_EXTENT*2);
  const slots=Array.from({length:16},()=>{
    const mesh=new THREE.Mesh(disk,gateMaterial());
    mesh.visible=false;
    mesh.renderOrder=3;
    group.add(mesh);
    return {mesh,key:null,viewKey:null,entrance:null,exit:null,lastView:-Infinity,flashAt:-Infinity,target:null};
  });
  const boltGeometry=new THREE.SphereGeometry(1,12,8);
  const bolts=Array.from({length:4},()=>{
    const mesh=new THREE.Mesh(boltGeometry,new THREE.MeshBasicMaterial({color:0xffffff}));
    mesh.visible=false;
    mesh.scale.set(.14,.14,.80);
    mesh.name='Portal projectile';
    group.add(mesh);
    return mesh;
  });
  const right=new THREE.Vector3(), up=new THREE.Vector3(), normal=new THREE.Vector3(), matrix=new THREE.Matrix4();
  const forward=new THREE.Vector3(0,0,1), boltDirection=new THREE.Vector3();
  const portalCamera=createPortalCamera();
  portalCamera.camera.layers.enable(mobile ? PORTAL_PREVIEW_LAYER : PORTAL_DETAIL_LAYER);
  const frustum=new THREE.Frustum(), bounds=new THREE.Sphere(new THREE.Vector3(),PORTAL_VIEW_EXTENT);
  const screenEye=new THREE.Vector3();
  let lastRender=-Infinity;
  let warmed=false;
  let active=[];
  const flares=[];
  function pulse(gate,time) {
    flares.push({gate,time});
    if (flares.length>16) flares.shift();
  }
  function sync(pairs,time) {
    active=pairs;
    while (flares.length && time-flares[0].time>.62) flares.shift();
  }
  function forgetView(slot) {
    const uniforms=slot.mesh.material.uniforms;
    uniforms.showView.value=0;
    uniforms.viewMap.value=null;
    uniforms.viewDepth.value=null;
    slot.viewKey=null;
    slot.lastView=-Infinity;
  }
  function draw(time,seams) {
    const surfaces=new Map();
    for (const {owner,gates} of active) for (const gate of gates) {
      if (!gate) continue;
      const exit=gates[1-gate.side];
      surfaces.set(gateKey(gate,owner),{gate,exit,linked:exit ? 1 : 0,opacity:1});
    }
    for (const gate of seams) {
      if (!gate) continue;
      const key=gateKey(gate);
      if (!surfaces.has(key)) surfaces.set(key,{gate,linked:-1,opacity:.42});
    }
    let index=0;
    for (const [key,{gate,exit,linked,opacity}] of surfaces) {
      if (index>=slots.length) break;
      const slot=slots[index++], mesh=slot.mesh;
      if (slot.key!==key) {slot.key=key;slot.flashAt=time;}
      const {right:x,up:y,normal:z}=portalBasis(gate.normal);
      mesh.quaternion.setFromRotationMatrix(matrix.makeBasis(right.copy(x),up.copy(y),normal.copy(z)));
      mesh.position.copy(gate);
      mesh.visible=true;
      const light=mesh.material.uniforms;
      const viewKey=exit ? key+'>'+gateKey(exit) : null;
      if (slot.viewKey!==viewKey) {
        forgetView(slot);
        slot.viewKey=viewKey;
      }
      slot.entrance=gate;
      slot.exit=exit;
      light.tint.value.setHex(gate.color ?? portalColor(ownerColor(gate.owner),gate.side));
      light.clock.value=reducedMotion.matches ? 0 : time;
      const burst=flares.findLast(effect=>gateKey(effect.gate)===key);
      const age=time-Math.max(slot.flashAt,burst?.time ?? -Infinity);
      light.charge.value=reducedMotion.matches ? 0 : .83*Math.max(0,1-age/.62)**2;
      light.linked.value=linked;
      light.opacity.value=opacity;
    }
    for (;index<slots.length;index++) {
      const slot=slots[index];
      slot.mesh.visible=false;
      slot.key=slot.entrance=slot.exit=null;
      if (slot.viewKey!==null) forgetView(slot);
    }
    for (const bolt of bolts) bolt.visible=false;
    for (const {owner,shot} of active) {
      if (!shot) continue;
      const bolt=bolts[owner];
      bolt.position.copy(shot.from).lerp(shot.to,shot.progress);
      boltDirection.subVectors(shot.to,shot.from).normalize();
      bolt.quaternion.setFromUnitVectors(forward,boltDirection);
      bolt.material.color.setHex(shot.color ?? portalColor(ownerColor(owner),shot.side)).multiplyScalar(2.7);
      bolt.visible=true;
    }
  }

  const viewQuality=quality=>mobile ? mobileViews[quality] ?? mobileViews[0] : desktopView;
  function viewTarget(slot,{size}) {
    if (!slot.target) {
      const depthTexture=mobile ? new THREE.DepthTexture(size,size,THREE.UnsignedShortType) : null;
      slot.target=new THREE.WebGLRenderTarget(size,size,{depthTexture});
    } else if (slot.target.width!==size) {
      slot.target.setSize(size,size);
    }
    return slot.target;
  }

  function renderView(renderer,scene,camera,viewTarget) {
    const target=renderer.getRenderTarget();
    const background=scene.background, haze=mobile ? scene.fog?.color : null;
    const shadows=renderer.shadowMap;
    const {autoUpdate,needsUpdate}=shadows;
    const visible=group.visible;
    group.visible=false; // Keep the render targets free of feedback and nested portal passes.
    try {
      if (mobile) shadows.autoUpdate=shadows.needsUpdate=false;
      if (haze && background?.isColor) scene.background=haze;
      renderer.setRenderTarget(viewTarget);
      renderer.render(scene,camera);
    } finally {
      if (mobile) {
        shadows.autoUpdate=autoUpdate;
        shadows.needsUpdate=needsUpdate;
      }
      scene.background=background;
      renderer.setRenderTarget(target);
      group.visible=visible;
    }
  }

  function updateViews(renderer,scene,camera,now,quality=0) {
    const view=viewQuality(quality);
    if (now-lastRender<view.interval || !slots.some(slot=>slot.exit)) return;
    camera.updateMatrixWorld();
    screenEye.setFromMatrixPosition(camera.matrixWorld);
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    let chosen=null, closest=Infinity;
    for (const slot of slots) {
      if (!slot.exit || (!mobile && now-slot.lastView<view.refresh)) continue;
      bounds.center.copy(slot.entrance);
      if (!frustum.intersectsSphere(bounds)) continue;
      normal.subVectors(screenEye,slot.entrance);
      if (normal.dot(slot.entrance.normal)<=.08) continue;
      if (mobile) {
        const distance=normal.lengthSq();
        if (distance>view.range**2 || distance>=closest) continue;
        closest=distance;
        chosen=slot;
      } else if (!chosen || slot.lastView<chosen.lastView) chosen=slot;
    }
    if (!chosen || !portalCamera.frame(screenEye,chosen.entrance,chosen.exit,view.distance)) return;
    const target=viewTarget(chosen,view);
    renderView(renderer,scene,portalCamera.camera,target);
    const haze=mobile ? scene.fog?.color : null;
    const uniforms=chosen.mesh.material.uniforms;
    uniforms.viewMap.value=target.texture;
    uniforms.viewDepth.value=target.depthTexture;
    uniforms.viewNear.value=portalCamera.camera.near;
    uniforms.viewFar.value=haze ? portalCamera.camera.far : 0;
    if (haze) uniforms.viewHaze.value.copy(haze);
    uniforms.showView.value=1;
    lastRender=chosen.lastView=now;
  }
  function gateKey(gate,owner=gate.owner ?? 0) {
    return owner+':'+gate.id+':'+gate.x+':'+gate.y+':'+gate.z;
  }
  return {
    sync,draw,pulse,updateViews,
    prepareTargets(renderer,quality) {
      const view = viewQuality(quality);
      for (const slot of slots.slice(0,2)) renderer.initRenderTarget(viewTarget(slot,view));
    },
    clear(newArena=true) {
      active=[];
      flares.length=0;
      lastRender=-Infinity;
      draw(0,[]);
      if (newArena) {
        warmed=false;
        for (const slot of slots) {
          slot.target?.dispose();
          slot.target=null;
        }
      }
    },
    warm(renderer,scene,camera,quality,sparkCloud) {
      if (warmed) return;
      const effects=[slots[0].mesh,bolts[0],sparkCloud];
      const previous=effects.map(({visible,frustumCulled})=>({visible,frustumCulled}));
      const scissor=renderer.getScissor(new THREE.Vector4());
      const scissorTest=renderer.getScissorTest();
      const shadows=renderer.shadowMap;
      const {autoUpdate,needsUpdate}=shadows;
      try {
        for (const effect of effects) {
          effect.visible=true;
          effect.frustumCulled=false;
        }
        // Submit the real draw calls with the arena's lighting and output
        // format. The empty scissor keeps the current frame intact.
        shadows.autoUpdate=shadows.needsUpdate=false;
        renderer.setScissor(0,0,0,0);
        renderer.setScissorTest(true);
        renderer.render(scene,camera);
        renderer.setScissor(scissor);
        renderer.setScissorTest(scissorTest);

        // The linked view uses a different render target and, on phones,
        // simpler scenery. Warm both slots before they contain a live image.
        const view=viewQuality(quality);
        renderer.initRenderTarget(viewTarget(slots[1],view));
        const previewCamera=camera.clone();
        previewCamera.layers.mask=portalCamera.camera.layers.mask;
        const culled=[];
        scene.traverseVisible(object=>{
          if (object.geometry && object.frustumCulled && object.layers.test(previewCamera.layers)) {
            object.frustumCulled=false;
            culled.push(object);
          }
        });
        try {
          renderView(renderer,scene,previewCamera,viewTarget(slots[0],view));
        } finally {
          for (const object of culled) object.frustumCulled=true;
        }
        warmed=true;
      } finally {
        for (const [index,effect] of effects.entries()) Object.assign(effect,previous[index]);
        renderer.setScissor(scissor);
        renderer.setScissorTest(scissorTest);
        shadows.autoUpdate=autoUpdate;
        shadows.needsUpdate=needsUpdate;
      }
    },
  };
}
