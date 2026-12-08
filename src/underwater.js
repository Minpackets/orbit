import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Screen-space underwater refraction: two drifting sine layers warp the image
// like a caustic light field, plus a teal grade, faint chromatic fringing and
// a depth vignette. Runs after bloom, before tone mapping.
const UnderwaterShader = {
  name: 'UnderwaterShader',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uAmount: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uAmount;
    varying vec2 vUv;
    // Layered sine interference, sharpened into filaments: sunlight through
    // a moving surface, painted on everything below.
    float caustics(vec2 p, float t) {
      float a = sin(p.x * 1.7 + t * 1.9) + sin(p.y * 2.1 - t * 1.4);
      float b = sin((p.x + p.y) * 1.3 + t * 2.7) + sin((p.x - p.y) * 1.1 - t * 1.1);
      float c = cos(a + b + t);
      return pow(max(0.0, c), 4.0);
    }
    void main() {
      vec2 uv = vUv;
      float edge = smoothstep(0.12, 0.72, distance(uv, vec2(0.5)));
      vec2 warp = vec2(
        sin(uv.y * 17.0 + uTime * 1.35) + 0.5 * sin(uv.y * 41.0 - uTime * 2.3 + uv.x * 9.0),
        cos(uv.x * 14.0 + uTime * 1.1) + 0.5 * cos(uv.x * 37.0 + uTime * 1.8 + uv.y * 8.0)
      );
      uv += warp * 0.0062 * uAmount * (0.35 + edge);
      vec4 c = texture2D(tDiffuse, uv);
      vec2 ca = (uv - 0.5) * 0.0022 * uAmount;
      c.r = texture2D(tDiffuse, uv + ca).r;
      c.b = texture2D(tDiffuse, uv - ca).b;
      c.rgb = mix(c.rgb, c.rgb * vec3(0.74, 1.04, 0.98), uAmount);
      // Slow cross-screen drift keeps the pattern from sitting still.
      vec2 cp = (uv - 0.5) * 9.0 + vec2(uTime * 0.22, uTime * 0.13);
      float k = caustics(cp + warp * 3.0, uTime) + 0.6 * caustics(cp * 1.7 - vec2(uTime * 0.11, uTime * 0.19), uTime * 0.8);
      c.rgb += vec3(0.30, 0.92, 0.72) * k * 0.05 * uAmount * (1.0 - edge * 0.55);
      c.rgb *= 1.0 - edge * 0.32 * uAmount;
      gl_FragColor = c;
    }`,
};

export function createUnderwaterPass() {
  const pass = new ShaderPass(UnderwaterShader);
  return {
    pass,
    setActive(on) {
      pass.uniforms.uAmount.value = on ? 1 : 0;
    },
    update(t) {
      pass.uniforms.uTime.value = t;
    },
  };
}
