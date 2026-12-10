import * as THREE from "three";

const AXIS = new THREE.Vector3(0, 0, 1);
const WHITE = new THREE.Color();
const MUZZLE = .98;
const HALO = 1.18;
const additive = {
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  toneMapped: false,
};

function plasmaRibbon(color, clock, strength, reach) {
  const geometry = new THREE.PlaneGeometry(2, 1, 1, 8);
  const material = new THREE.ShaderMaterial({
    ...additive,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    uniforms: { plasma: color, clock, strength, reach },
    vertexShader: `
      uniform float reach;
      varying vec2 ribbon;
      void main() {
        vec4 root = modelViewMatrix * vec4(0.,0.,0.,1.);
        vec3 axis = normalize(modelViewMatrix[2].xyz);
        vec3 across = cross(axis,-root.xyz);
        across /= max(.001,length(across));
        ribbon = vec2(position.x,uv.y);
        vec3 eye = root.xyz + axis*(reach*uv.y) + across*(${HALO}*position.x);
        gl_Position = projectionMatrix * vec4(eye,1.);
      }`,
    fragmentShader: `
      uniform vec3 plasma;
      uniform float clock, strength, reach;
      varying vec2 ribbon;
      float band(float distanceToArc, float width) {
        return 1. - smoothstep(width,width+max(.018,fwidth(distanceToArc)),abs(distanceToArc));
      }
      void main() {
        float u = ribbon.y;
        float z = u*reach;
        float x = ribbon.x;
        float taper = 1. - .74*smoothstep(.64,1.,u);
        float envelope = (1. - smoothstep(.88,1.,u))*strength;
        float mouth = smoothstep(0.,.95,z);
        float hot = .79 + .21*sin(z*4.7-clock*25.);
        float filament = x - .018*sin(z*5.8-clock*18.)*taper;
        float core = band(filament,.042*taper);
        float sheath = exp(-26.*filament*filament/max(.15,taper));
        float halo = pow(max(0.,1.-abs(x)),3.1)*mouth;

        // The bright front edge of each helix becomes dimmer as it turns away.
        float phase = z*2.7-clock*16.;
        float arc = .26*taper*sin(phase);
        float split = .37*taper*sin(z*1.7+clock*9. + 1.4);
        float arcs = band(x-arc,.016)*(.42+.44*abs(cos(phase)));
        arcs += .65*band(x-split,.009)*smoothstep(-.52,.45,sin(z*5.3+clock*9.));
        float shell = max(0.,sin(z*6.8 - clock*23. + abs(x)*8.));
        vec3 glow = plasma * (.29*halo + sheath*(.44 + .16*shell)*mix(.30,1.,mouth))
                  + mix(plasma,vec3(.87,.95,1.),.66)*arcs*.71*mouth
                  + vec3(.9,.98,1.)*core*(1.15 + .58*hot);
        if (envelope < .002 || length(glow) < .005) discard;
        gl_FragColor = vec4(glow,envelope);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "Plasma ribbon";
  mesh.frustumCulled = false;
  return mesh;
}

// One point cloud holds the muzzle flash, tip flare, and short-lived sparks.
// Trail particles are born in world space so they peel away when the snake turns.
function plasmaParticles(color, clock, mobile) {
  const capacity = mobile ? 52 : 90;
  const geometry = new THREE.BufferGeometry();
  for (const [name, size] of [["position",3],["velocity",3],["life",4]]) {
    geometry.setAttribute(name,new THREE.BufferAttribute(new Float32Array(capacity*size),size)
      .setUsage(THREE.DynamicDrawUsage));
  }
  const { position, velocity, life } = geometry.attributes;
  const pixels = { value: 500 };
  const material = new THREE.ShaderMaterial({
    ...additive,
    uniforms: { plasma: color, clock, pixels },
    vertexShader: `
      attribute vec3 velocity;
      attribute vec4 life;
      uniform float clock,pixels;
      varying float fade,flare,heat;
      void main() {
        float age = max(0.,clock-life.x);
        float u = age/max(.001,life.y);
        fade = life.w < 0. ? -life.w : 1.-smoothstep(.05,1.,u);
        flare = step(life.w,0.);
        heat = mix(.35,.92,life.w);
        vec3 p = position + velocity*age;
        p.y -= (1. - flare)*1.6*age*age;
        vec4 eye = modelViewMatrix * vec4(p,1.);
        gl_Position = projectionMatrix*eye;
        gl_PointSize = clamp(life.z*pixels/max(.1,-eye.z)*(1.-.63*min(1.,u)),1.,84.);
        if (life.y <= 0. || u >= 1.) gl_Position = vec4(2.,2.,2.,1.);
      }`,
    fragmentShader: `
      uniform vec3 plasma;
      varying float fade,flare,heat;
      void main() {
        vec2 p = gl_PointCoord*2.-1.;
        float r = length(p);
        if (r >= 1.) discard;
        float core = exp(-mix(38.,80.,flare)*r*r);
        float halo = pow(1.-r,3.5);
        float rays = pow(max(0.,1.-min(abs(p.x),abs(p.y))*27.),3.) * pow(1.-r,3.);
        vec3 fire = mix(plasma,vec3(.9,.97,1.),clamp(heat,.12,.94));
        vec3 glow = fire*(core*(1.3+flare) + .62*halo) + plasma*flare*(.36*halo+.32*rays);
        gl_FragColor = vec4(glow,fade);
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geometry,material);
  points.name = "Plasma sparks";
  points.frustumCulled = false;
  const viewport = new THREE.Vector4();
  points.onBeforeRender = (renderer, _scene, camera) => {
    pixels.value = renderer.getCurrentViewport(viewport).w*camera.projectionMatrix.elements[5]*.5;
  };
  let cursor = 2, end = 0;
  return {
    object: points,
    flare(index, point, size, opacity) {
      position.setXYZ(index,point.x,point.y,point.z);
      life.setXYZW(index,clock.value,1,size,-opacity);
    },
    spark(point, motion, duration, size, heat) {
      position.setXYZ(cursor,point.x,point.y,point.z);
      velocity.setXYZ(cursor,motion.x,motion.y,motion.z);
      life.setXYZW(cursor,clock.value,duration,size,heat);
      cursor = 2+(cursor-1)%(capacity-2);
      end = Math.max(end,clock.value+duration);
    },
    update(firing) {
      if (!firing) {
        life.setY(0,0);
        life.setY(1,0);
      }
      points.visible = firing || clock.value < end;
      for (const attribute of Object.values(geometry.attributes)) attribute.needsUpdate = true;
    },
    reset() {
      life.array.fill(0);
      end = 0;
      cursor = 2;
      points.visible = false;
    },
  };
}

export function createBeam(range, { mobile = false, reducedMotion = false } = {}) {
  const group = new THREE.Group();
  group.name = "Class beam";
  group.visible = false;
  const color = { value: new THREE.Color(0x6ad4a2) };
  const clock = { value: 0 }, strength = { value: 0 }, reach = { value: 0 };
  const ribbon = plasmaRibbon(color,clock,strength,reach);
  const particles = plasmaParticles(color,clock,mobile);
  group.add(ribbon,particles.object);

  const direction = new THREE.Vector3(), tip = new THREE.Vector3();
  const offset = new THREE.Vector3(), velocity = new THREE.Vector3(), spawn = new THREE.Vector3();
  const spill = { origin: ribbon.position, direction, color: color.value, reach: 0, strength: 0 };
  let level = 0, carry = 0;

  function emit(count, flash) {
    for (let i = 0; i < count; i++) {
      const edge = Math.random();
      const z = flash ? 0 : edge < .25 ? 0 : edge > .78 ? reach.value : reach.value*Math.random();
      const angle = Math.random()*Math.PI*2;
      const scatter = flash ? 1 + 2.1*Math.random() : .65 + 2.4*Math.random();
      offset.set(Math.cos(angle),Math.sin(angle),0).applyQuaternion(ribbon.quaternion);
      spawn.copy(ribbon.position).addScaledVector(direction,z).addScaledVector(offset,.07+Math.random()*.16);
      const thrust = flash ? 3.1 : 2.4*(1.-z/Math.max(.1,reach.value));
      velocity.copy(offset).multiplyScalar(scatter).addScaledVector(direction,thrust);
      particles.spark(spawn,velocity,.18+Math.random()*.37,.10+Math.random()*.18,Math.random());
    }
  }

  return {
    object: group,
    spill,
    tint(hex) { color.value.setHex(hex); },
    aim(time, origin, heading, firing, dt = 1 / 60) {
      if (!firing && !group.visible) return;
      clock.value += dt;
      const igniting = firing && !level;
      level = THREE.MathUtils.clamp(level + (firing ? 14 : -18)*dt,0,1);
      const lit = level > .01;
      ribbon.visible = lit;
      if (lit) {
        direction.copy(heading);
        // The tip still matches the simulation's reach, measured from the head.
        ribbon.position.copy(origin).addScaledVector(direction,MUZZLE);
        ribbon.quaternion.setFromUnitVectors(AXIS,direction);
        reach.value = (range-MUZZLE)*level;
        strength.value = level*(reducedMotion ? 1 : .95+.05*Math.sin(time*32.));
        spill.reach = reach.value;
        spill.strength = strength.value;
        tip.copy(ribbon.position).addScaledVector(direction,reach.value);
        particles.flare(0,ribbon.position,1.35*strength.value,strength.value);
        particles.flare(1,tip,.71*strength.value,.72*strength.value);
        if (igniting) emit(reducedMotion ? 2 : 8,true);
        if (firing) {
          carry += dt*(reducedMotion ? 13 : mobile ? 64 : 94);
          const count = Math.floor(carry);
          carry -= count;
          emit(count,false);
        }
      } else spill.strength = 0;
      particles.update(lit);
      group.visible = lit || particles.object.visible;
    },
    reset() {
      level = carry = spill.strength = 0;
      group.visible = ribbon.visible = false;
      particles.reset();
    },
    dispose() {
      this.reset();
      for (const part of group.children) {
        part.material.dispose();
        part.geometry.dispose();
      }
      group.removeFromParent();
    },
  };
}

// Shadowless lights reflect the beam's colour on real meshes. Share a fixed
// budget across shooters, with enough samples to light one beam end to end.
export function createBeamLighting(world, mobile) {
  const lights = Array.from({ length: mobile ? 4 : 6 }, () => {
    const lamp = new THREE.PointLight(0xffffff,0,7,2);
    lamp.name = "Plasma spill";
    lamp.visible = false;
    world.add(lamp);
    return lamp;
  });
  const beams = new Set();
  return {
    add(beam) { beams.add(beam.spill); },
    remove(beam) { beams.delete(beam.spill); },
    warm(compile) {
      const visible = lights[0].visible;
      try {
        for (const enabled of [false,true]) {
          for (const light of lights) light.visible = enabled;
          compile();
        }
      }
      finally { for (const light of lights) light.visible = visible; }
    },
    update(dark, flash) {
      let shooters = 0;
      for (const beam of beams) if (beam.strength) shooters++;
      const bursting = flash?.strength > 0 && shooters < lights.length;
      for (const light of lights) light.visible = shooters > 0 || bursting;
      if (!shooters && !bursting) return;
      let cursor = 0, remaining = shooters;
      if (bursting) {
        const light = lights[cursor++];
        light.position.copy(flash.origin);
        light.color.copy(flash.color);
        light.intensity = flash.strength*(dark ? 142 : 94);
        light.distance = 12;
      }
      for (const beam of beams) {
        if (!beam.strength) continue;
        const count = Math.floor((lights.length-cursor)/remaining--);
        for (let i = 0; i < count; i++) {
          const light = lights[cursor++];
          light.position.copy(beam.origin).addScaledVector(beam.direction,beam.reach*(i+.5)/count);
          light.color.copy(beam.color).lerp(WHITE,.22);
          light.intensity = (dark ? 36 : 21)*beam.strength*Math.min(1.55,3/count);
          light.distance = count === 1 ? 9.5 : 7;
        }
      }
      for (; cursor < lights.length; cursor++) lights[cursor].intensity = 0;
    },
  };
}
