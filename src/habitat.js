// Shell profiles are sampled both by the visible mesh and the camera/arena bounds.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const RADIUS = 40,
  HEIGHT = 13;
const TAU = Math.PI * 2;
export function floorY(x, z) {
  const fade = THREE.MathUtils.clamp((37 - Math.hypot(x, z)) / 3, 0, 1);
  return (
    -HEIGHT +
    fade *
      (0.42 * Math.sin(x * 0.17 + z * 0.11 + 1.9) +
        0.36 * Math.sin(x * 0.09 - z * 0.16 + 0.7) +
        0.26 * Math.sin((x + z) * 0.13 + 4.1) +
        0.3)
  );
}
export function roofY(map, x, z, race = false) {
  const dome = Math.max(0, 1 - (x * x + z * z) / (RADIUS * RADIUS));
  if (map === "garden") return HEIGHT + 7.2 * dome;
  if (map === "reef") {
    const shelf = race
      ? 0
      : THREE.MathUtils.clamp((Math.hypot(x, z) - 20) / 12, 0, 1) *
        THREE.MathUtils.clamp((RADIUS - Math.hypot(x, z)) / 1.4, 0, 1);
    // Swell that keeps biting into the walls. The dome term above fades to
    // nothing at the rim (that keeps the shell watertight), which used to
    // leave the waterline a dead-straight circle. The shelf swell takes
    // over where the dome lets go and dips only - the eye and the kill
    // plane never climb past the wall-top line. It must vanish within the
    // last metre like the dome does: the disc ends on the rim circle, and
    // a displaced end would open slits in the shell.
    const a = Math.atan2(z, x);
    const flat = Math.hypot(x, z);
    return (
      HEIGHT +
      dome *
        (0.32 * Math.sin(x * 0.38 + z * 0.21) +
          0.24 * Math.sin(z * 0.58 - x * 0.18)) +
      shelf *
        (-0.62 +
          0.5 * Math.sin(a * 5.3 + flat * 0.22) +
          0.16 * Math.sin(a * 11.7 - flat * 0.31))
    );
  }
  const vault =
    1.2 +
    2.1 * Math.sin(z * 0.26 + 1.1 * Math.sin(x * 0.14)) +
    0.95 * Math.cos(x * 0.56 + z * 0.19);
  return HEIGHT + dome * (race ? Math.max(-0.65, vault) : vault);
}
export function wallR(map, a, y) {
  if (map === "garden") return RADIUS;
  const seam = Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(y) / HEIGHT), 4));
  const column =
    Math.sin(5 * a + 0.15 * y) +
    0.55 * Math.sin(11 * a - 0.08 * y) +
    0.3 * Math.cos(19 * a + 0.12 * y);
  const ledge = Math.tanh(
    2.7 * Math.sin(y * 0.75 + 2 * Math.sin(3 * a) + 0.55 * Math.cos(9 * a)),
  );
  return (
    RADIUS +
    seam *
      (map === "reef"
        ? 0.9 * column + 0.82 * ledge
        : 1.5 * column + 0.63 * ledge)
  );
}

function panelGeometry(map, face, race, mobile) {
  const n = mobile ? 80 : 112;
  const m = map === "garden" && face === "wall" ? 1 :
    face === "wall" ? (mobile ? 32 : 40) : (mobile ? 22 : 32);
  const p = [],
    uv = [],
    indices = [];
  for (let j = 0; j <= m; j++)
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU,
        t = j / m;
      const y = (2 * t - 1) * HEIGHT;
      const r = face === "wall" ? wallR(map, a, y) : RADIUS * t;
      const x = r * Math.cos(a),
        z = r * Math.sin(a);
      p.push(
        x,
        face === "wall"
          ? y
          : face === "floor"
            ? floorY(x, z)
            : roofY(map, x, z, race),
        z,
      );
      uv.push(
        ...(face === "wall"
          ? [i / n, t]
          : [0.5 + x / (2 * RADIUS), 0.5 + z / (2 * RADIUS)]),
      );
      if (i === n || j === m) continue;
      const k = j * (n + 1) + i,
        l = k + n + 1;
      if (face === "ceiling") indices.push(k, l, k + 1, k + 1, l, l + 1);
      else indices.push(k, k + 1, l, k + 1, l + 1, l);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

// World-space patterns stay on the surface as the player turns.
export function detail(material, map, face, clock) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.habitatTime = clock;
    shader.vertexShader =
      "varying vec3 site;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
      vec4 siteVertex=vec4(position,1.);
      #ifdef USE_INSTANCING
        siteVertex=instanceMatrix*siteVertex;
      #endif
      site=(modelMatrix*siteVertex).xyz;`,
      );
    shader.fragmentShader =
      "varying vec3 site; uniform float habitatTime;\n" + shader.fragmentShader;
    const reef = `
      vec2 p=(site.xz+site.y*vec2(.36,.18))*.89;
      p+=vec2(sin(p.y*.92+habitatTime*.42),cos(p.x*.84-habitatTime*.35))*.64;
      vec2 ripple=sin(p*vec2(1.2,.92)+habitatTime*vec2(.2,-.23));
      float thread=abs(ripple.x+.88*ripple.y+.17*sin(p.x*2.1+p.y*1.4));
      float caustic=1.-smoothstep(.013,.10+fwidth(thread)*.55,thread);
      float pool=smoothstep(-.85,.7,sin(site.x*.21+site.z*.14)+.42*cos(site.z*.38));
      outgoingLight*=mix(vec3(.71,.86,.91),vec3(1.08,1.07,.98),pool);
      outgoingLight+=vec3(.094,.24,.17)*caustic*mix(.24,.95,pool);
    `;
    const cave = `
      float fault=site.y*.92+site.x*.24-site.z*.17+
        1.25*sin(site.z*.34+site.x*.18)+.38*sin(site.x*.83-site.z*.56);
      float layer=sin(fault*2.2);
      float stratum=smoothstep(-.48,.58,layer);
      outgoingLight*=mix(vec3(.69,.72,.83),vec3(1.03,.98,.94),stratum);
      float seam=abs(layer+.27*sin(site.x*1.5+site.z*.54));
      float vein=(1.-smoothstep(.015,.065+fwidth(seam)*.38,seam))*
        smoothstep(.38,.94,sin(site.z*.48+site.x*.21)+.24*cos(site.y*.72));
      outgoingLight+=vein*vec3(.055,.093,.115);
    `;
    const garden = `
      float leaf=sin(site.x*1.2+site.z*.7)+.67*sin(site.x*2.15-site.z*1.48+habitatTime*.21);
      float shade=smoothstep(-.36,.7,leaf)*smoothstep(-.15,.74,sin(site.z*.25+site.x*.16));
      // Project the glazing frame along the direction of the afternoon sun.
      vec2 overhead=site.xz+vec2(-.77,-.57)*(16.-site.y);
      float r=length(overhead);
      float radial=abs(sin(12.*atan(overhead.y,overhead.x)))*r/12.;
      float bars=min(radial,min(abs(r-17.),abs(r-30.)));
      float frame=(1.-smoothstep(.10,.41,bars))*smoothstep(2.,5.,r)*(1.-smoothstep(38.,40.,r));
      outgoingLight*=mix(vec3(1.12,1.07,.93),vec3(.55,.73,.69),max(.74*shade,.64*frame));
    `;
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      (map === "reef" ? reef : map === "crystal" ? cave : garden) +
        "\n#include <opaque_fragment>",
    );
  };
  material.customProgramCacheKey = () => map + "-" + face;
}
function waterSurface(clock) {
  return new THREE.ShaderMaterial({
    side: THREE.FrontSide,
    uniforms: { t: clock },
    vertexShader:
      "varying vec3 site;void main(){site=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec3 site;uniform float t;
    void main(){
      vec3 v=normalize(site-cameraPosition);
      vec2 p=site.xz;
      float rad=length(p);
      // Chop tightens as the swell shallows toward the walls, and the water
      // darkens against the glass - a straight textureless line was reading
      // as a painted-on horizon.
      float near=smoothstep(26.,38.,rad);
      vec2 slope=vec2(sin(p.x*.78+t*.92+sin(p.y*.4)),cos(p.y*.89-t*.76+sin(p.x*.33)))*.12;
      slope+=vec2(cos(p.y*2.1+t),sin(p.x*1.7-t))*.035;
      slope+=smoothstep(33.,38.,rad)*vec2(sin(rad*3.4+t*2.1-p.y),cos(rad*3.1-t*1.7+p.x))*.05;
      vec3 n=normalize(vec3(slope.x,1.,slope.y));
      float facing=dot(v,n);
      float window=smoothstep(.59,.72,facing);
      vec3 reflected=reflect(v,n);
      float swell=.5+.5*sin(dot(p,vec2(.31,.22))+sin(p.y*.43-t*.4))*
                            cos(dot(p,vec2(-.18,.39))+t*.34);
      float fleck=smoothstep(.78,.98,swell)*smoothstep(-.1,.6,reflected.x);
      vec3 c=mix(vec3(.027,.205,.295),vec3(.055,.30,.355),swell);
      c+=vec3(.08,.15,.12)*fleck;
      c=mix(c,vec3(.48,1.06,1.01),window);
      c*=mix(vec3(1.),vec3(.62,.8,.82),near*.5);
      // Foam tracing the waterline: patchy, broken into bright dashes where
      // the surface actually meets the rock, with a thin dark contact band.
      float a=atan(p.y,p.x);
      float line=smoothstep(37.4,39.3,rad);
      float lace=smoothstep(.35,.75,fract(sin(a*23.+rad*.9)*43748.9+t*.6));
      c=mix(c,vec3(.55,.92,.85),line*lace*.5);
      c*=1.-.4*line*line*(1.-lace);
      float sun=pow(max(0.,dot(reflect(-v,n),normalize(vec3(.36,.84,-.4)))),36.);
      c+=vec3(1.8,1.57,.87)*sun;
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
}

// Curved glazing bars give the glasshouse roof and its perimeter a physical scale.
function glasshouse() {
  const bars = [];
  const pipe = (points, r) =>
    bars.push(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(points),
        Math.max(2, points.length * 2),
        r,
        5,
        false,
      ),
    );
  const at = (a, r, y) =>
    new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    pipe([at(a, 39.82, -13), at(a, 39.82, 0), at(a, 39.82, 12.9)], 0.115);
    const panel = TAU / 24;
    const crown = [];
    for (let j = 0; j <= 12; j++) {
      const t = j / 12;
      crown.push(at(a + panel * t, 39.7, 4.05 + 6.95 * Math.pow(Math.sin(Math.PI*t), .72)));
    }
    pipe(crown, .135);
    pipe([at(a + panel/2, 39.7, 11), at(a + panel/2, 39.77, 12.86)], .105);
    const arch = [];
    for (let j = 0; j <= 9; j++) {
      const r = 39.82 - (37.5 * j) / 9;
      arch.push(at(a, r, roofY("garden", r, 0) - 0.18));
    }
    pipe(arch, i % 3 === 0 ? 0.17 : 0.084);
  }
  for (const [radius, y] of [
    [39.82, -5],
    [39.82, 4],
    [39.82, 12.85],
    [30, roofY("garden", 30, 0) - 0.2],
    [17, roofY("garden", 17, 0) - 0.2],
    [2.4, roofY("garden", 2.4, 0) - 0.2],
  ]) {
    const ring = new THREE.TorusGeometry(radius, 0.105, 5, 112);
    ring.rotateX(Math.PI / 2);
    ring.translate(0, y, 0);
    bars.push(ring);
  }
  const geometry = mergeGeometries(bars);
  bars.forEach((g) => g.dispose());
  return new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      color: 0x698c7c,
      roughness: 0.52,
      metalness: 0.24,
    }),
  );
}

export function createHabitat(scene, world, surface, mobile) {
  const clock = { value: 0 };
  let current, panorama, activeLayout;
  function rebuild(key, data, race) {
    const layout = key + (race ? "-race" : "-solo");
    if (activeLayout === layout) return;
    activeLayout = layout;
    if (current) {
      world.remove(current);
      current.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
    }
    current = new THREE.Group();
    world.add(current);
    scene.background = new THREE.Color(data.color);
    if (key === "garden") {
      panorama ??= new THREE.TextureLoader().load(
        import.meta.env.BASE_URL + "textures/garden-sky.webp",
      );
      panorama.colorSpace = THREE.SRGBColorSpace;
      panorama.mapping = THREE.EquirectangularReflectionMapping;
      scene.background = panorama;
      current.add(glasshouse());
    }
    for (const face of ["floor", "wall", "ceiling"]) {
      const roof = face === "ceiling",
        wall = face === "wall";
      const repeat = wall ? [8, 1.6] : roof ? [4, 4] : [6, 6];
      const tex = surface(key, ...repeat);
      let mat;
      if (roof && key === "reef") mat = waterSurface(clock);
      else if (key === "garden" && (roof || wall)) {
        mat = new THREE.MeshBasicMaterial({
          color: 0xc6f2e2,
          transparent: true,
          opacity: roof ? 0.045 : 0.065,
          depthWrite: false,
          side: THREE.FrontSide,
        });
      } else {
        mat = new THREE.MeshStandardMaterial({
          map: tex,
          color: roof ? data.ceilTint : wall ? data.wallTint : data.floorTint,
          roughness: key === "crystal" ? 0.66 : 0.86,
          side: THREE.DoubleSide, // relief lobes can face either way at close range
          bumpMap: mobile ? null : tex,
          bumpScale: wall ? 0.31 : 0.19,
        });
        detail(mat, key, face, clock);
      }
      current.add(new THREE.Mesh(panelGeometry(key, face, race, mobile), mat));
    }
    if (key === "garden") {
      const plinth = new THREE.Mesh(
        new THREE.CylinderGeometry(39.93, 39.93, 6.7, 112, 1, true),
        new THREE.MeshStandardMaterial({
          map: surface("garden", 13, 1),
          color: 0x91aa73,
          roughness: 0.94,
          side: THREE.BackSide,
        }),
      );
      plinth.position.y = -9.65;
      current.add(plinth);
    }
  }
  return {
    clock,
    rebuild,
    update(t) {
      clock.value = t;
    },
  };
}
