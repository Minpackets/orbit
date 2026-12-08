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
    void main() {
      vec2 uv = vUv;
      float edge = smoothstep(0.12, 0.72, distance(uv, vec2(0.5)));
      vec2 warp = vec2(
        sin(uv.y * 17.0 + uTime * 1.35) + 0.5 * sin(uv.y * 41.0 - uTime * 2.3 + uv.x * 9.0),
        cos(uv.x * 14.0 + uTime * 1.1) + 0.5 * cos(uv.x * 37.0 + uTime * 1.8 + uv.y * 8.0)
      );
      uv += warp * 0.0048 * uAmount * (0.35 + edge);
      vec4 c = texture2D(tDiffuse, uv);
      vec2 ca = (uv - 0.5) * 0.0022 * uAmount;
      c.r = texture2D(tDiffuse, uv + ca).r;
      c.b = texture2D(tDiffuse, uv - ca).b;
      c.rgb = mix(c.rgb, c.rgb * vec3(0.74, 1.04, 0.98), uAmount);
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
