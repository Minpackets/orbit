import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Screen-space underwater optics: broad drifting refraction waves, a radial
// depth blur that stands in for water haze, chromatic fringing, animated
// caustic filaments, light shafts from the surface, a teal grade and a mild
// vignette. Runs after bloom, before tone mapping, only when uAmount > 0.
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
    float caustics(vec2 p, float t) {
      float a = sin(p.x * 1.7 + t * 1.9) + sin(p.y * 2.1 - t * 1.4);
      float b = sin((p.x + p.y) * 1.3 + t * 2.7) + sin((p.x - p.y) * 1.1 - t * 1.1);
      float c = cos(a + b + t);
      return pow(max(0.0, c), 4.0);
    }
    void main() {
      vec2 uv = vUv;
      float edge = smoothstep(0.12, 0.72, distance(uv, vec2(0.5)));
      // Slow, broad water lenses with a faster fine current underneath.
      vec2 warp = vec2(
        sin(uv.y * 9.0 + uTime * 0.9) + 0.6 * sin(uv.y * 23.0 - uTime * 1.7 + uv.x * 5.0),
        cos(uv.x * 8.0 + uTime * 0.75) + 0.6 * cos(uv.x * 19.0 + uTime * 1.4 + uv.y * 4.5)
      );
      uv += warp * 0.0088 * uAmount * (0.4 + edge);
      // Radial depth blur: water thickens toward the edges and distance.
      vec2 dir = uv - 0.5;
      float blur = uAmount * (0.0016 + 0.009 * edge * edge);
      vec2 swirl = vec2(sin(uTime * 0.7), cos(uTime * 0.53)) * 0.35;
      vec3 c = texture2D(tDiffuse, uv).rgb;
      c += texture2D(tDiffuse, uv + dir * blur + swirl * blur).rgb;
      c += texture2D(tDiffuse, uv - dir * blur - swirl * blur).rgb;
      c += texture2D(tDiffuse, uv + dir * blur * 2.2 - swirl * blur * 1.5).rgb;
      c += texture2D(tDiffuse, uv - dir * blur * 2.2 + swirl * blur * 1.5).rgb;
      c *= 0.2;
      // Chromatic fringe pulled straight from the sharpest center sample.
      vec2 ca = dir * 0.0026 * uAmount;
      c.r = texture2D(tDiffuse, uv + ca).r;
      c.b = texture2D(tDiffuse, uv - ca).b;
      // Water itself: a teal push, a faint lift, and the depth vignette -
      // kept gentle on purpose because the reef lighting does the mood.
      c = mix(c, c * vec3(0.82, 1.06, 1.02), uAmount);
      c += vec3(0.010, 0.020, 0.024) * uAmount;
      c *= 1.0 - edge * 0.17 * uAmount;
      // Caustic filaments drifting with the current.
      vec2 cp = (uv - 0.5) * 8.0 + vec2(uTime * 0.22, uTime * 0.13);
      float k = caustics(cp + warp * 3.0, uTime) + 0.6 * caustics(cp * 1.7 - vec2(uTime * 0.11, uTime * 0.19), uTime * 0.8);
      c += vec3(0.30, 0.92, 0.72) * k * 0.025 * uAmount * (1.0 - edge * 0.45);
      // Sunlight shafts falling from the surface.
      float shaft = pow(max(0.0, sin(uv.x * 10.0 + sin(uv.y * 2.6 + uTime * 0.5) * 1.6 + uTime * 0.18)), 7.0);
      c += vec3(0.30, 0.92, 0.74) * shaft * 0.055 * uAmount * (0.25 + 0.75 * uv.y);
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export function createUnderwaterPass() {
  const pass = new ShaderPass(UnderwaterShader);
  return {
    pass,
    setActive(on) {
      pass.enabled=on;
      pass.uniforms.uAmount.value = on ? 1 : 0;
    },
    update(t) {
      pass.uniforms.uTime.value = t;
    },
  };
}
