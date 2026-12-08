import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// The surfaces carry the caustics. Keep the three-sample lens effect at the
// outskirts of the view so the snake and nearby pickups stay sharp.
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
      // Slow, broad water lenses with a faster fine current underneath.
      vec2 warp = vec2(
        sin(uv.y * 9.0 + uTime * 0.9) + 0.6 * sin(uv.y * 23.0 - uTime * 1.7 + uv.x * 5.0),
        cos(uv.x * 8.0 + uTime * 0.75) + 0.6 * cos(uv.x * 19.0 + uTime * 1.4 + uv.y * 4.5)
      );
      uv += warp * .0018 * uAmount * (.16 + edge);
      vec2 fringe = (uv-.5) * .0013 * uAmount * edge;
      vec3 c = vec3(texture2D(tDiffuse, uv+fringe).r,
                    texture2D(tDiffuse, uv).g,
                    texture2D(tDiffuse, uv-fringe).b);
      c *= mix(vec3(1.), vec3(.91,1.035,1.025), uAmount);
      c *= 1. - .11*edge*uAmount;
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
