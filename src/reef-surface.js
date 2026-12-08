import * as THREE from "three";

// The same tide pattern wraps across the ceiling and the last metre of rock.
export const reefWaterline = `
  float tidePhase(vec2 direction, float time) {
    return .51*sin(dot(direction,vec2(9.4,13.7)) + 1.06*time)
         + .29*sin(dot(direction,vec2(-21.8,14.6)) - .67*time)
         + .20*cos(dot(direction,vec2(23.1,32.7)) + 1.63*time);
  }
  float tideFoam(vec2 direction, float edgeDistance, float time, float footprint) {
    float chop = tidePhase(direction,time);
    float wetEdge = edgeDistance - .19*chop;
    float width = .13 + footprint * .82;
    float crest = 1. - smoothstep(.018,width,abs(wetEdge-.22));
    float lace = sin(dot(direction,vec2(63.7,-84.1)) - 9.5*wetEdge + time*.95)
               * cos(dot(direction,vec2(89.8,49.7)) + 14.2*wetEdge - time*.68);
    float tracer = 1. - smoothstep(.035,width+.08,abs(wetEdge-.59));
    return crest * smoothstep(-.43,.78,chop+.40*lace)
      + .48 * tracer * smoothstep(.29,.8,lace + .16*chop);
  }`;

export function createReefSurface(clock, sky, reef, mobile, radius, height) {
  return new THREE.ShaderMaterial({
    side: THREE.FrontSide,
    uniforms: {
      tideTime: clock,
      skyMap: { value: sky },
      reefMap: { value: reef },
      poolRadius: { value: radius },
      poolHeight: { value: height },
    },
    defines: mobile ? {} : { FINE_RIPPLES: 1 },
    vertexShader: `
      uniform float tideTime, poolRadius;
      varying vec3 site;
      varying vec3 sheetNormal;

      void main() {
        vec3 point = position;
        float rim = 1. - smoothstep(poolRadius-4.,poolRadius-.5,length(point.xz));
        // Keep the moving sheet inside the static ceiling and sealed at the rim.
        point.y -= rim*(.095 + .065*sin(dot(point.xz,vec2(.49,.36))-tideTime*1.15)
                             + .025*sin(dot(point.xz,vec2(-.63,.72))+tideTime*.88));
        site = (modelMatrix * vec4(point,1.)).xyz;
        sheetNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(point,1.);
      }`,
    fragmentShader: `
      #include <common>
      uniform float tideTime, poolRadius, poolHeight;
      uniform sampler2D skyMap, reefMap;
      varying vec3 site;
      varying vec3 sheetNormal;
      ${reefWaterline}

      vec2 waveSlope(vec2 at, vec2 frequency, float rate, float height) {
        float phase = dot(at,frequency) + tideTime*rate;
        float visible = 1. - smoothstep(.26,1.28,fwidth(phase));
        return frequency*(cos(phase)*height*visible);
      }

      // Project the reflected ray onto the reef floor or wall. The existing
      // rock texture and distance haze suggest the underwater environment.
      vec3 reefReflection(vec3 ray) {
        vec2 start = site.xz;
        float horizontal = max(.0001,dot(ray.xz,ray.xz));
        float advance = dot(start,ray.xz);
        float circle = advance*advance + horizontal*max(0.,poolRadius*poolRadius-dot(start,start));
        float wallTravel = (sqrt(circle)-advance)/horizontal;
        float bottomTravel = (-poolHeight-site.y)/min(ray.y,-.002);
        float travel = min(wallTravel,bottomTravel);
        vec3 hit = site + ray*travel;
        vec2 texel = hit.xz*.075;
        if (wallTravel < bottomTravel) {
          texel = vec2(atan(hit.z,hit.x)*1.27324,hit.y*.06154);
        }
        vec3 stone = texture2D(reefMap,texel,1.2).rgb;
        float tideLight = .70 + .19*sin(dot(hit.xz,vec2(.49,.35)) + tideTime*.64)
                             + .11*cos(dot(hit.xz,vec2(-.35,.69)) - tideTime*.55 + hit.y*.17);
        vec3 reflected = vec3(.017,.090,.113) + stone * vec3(.042,.16,.17)*tideLight;
        float murk = 1. - exp(-travel*.041);
        return mix(reflected,vec3(.018,.142,.179),murk*.80);
      }

      void main() {
        vec2 p = site.xz;
        float radius = length(p);
        vec2 direction = p / max(radius,.001);
        float edge = poolRadius - radius;
        vec2 drift = p + vec2(sin(p.y*.27-tideTime*.31),sin(p.x*.29+tideTime*.28))*.42;
        vec2 slope = waveSlope(drift,vec2(.49,.36),-1.15,.14)
             + waveSlope(drift,vec2(-.64,.70),.88,.068)
             + waveSlope(drift,vec2(1.35,1.12),-1.72,.049)
             + waveSlope(drift,vec2(2.6,-1.46),2.53,.029);
        #ifdef FINE_RIPPLES
          slope += waveSlope(drift,vec2(-4.57,3.48),3.24,.009)
                 + waveSlope(drift,vec2(6.75,2.39),-4.17,.006);
        #endif
        slope += waveSlope(drift, direction*2.15,-1.6,.037)*(1.-smoothstep(.15,6.,edge));
        vec3 normal = normalize(vec3(-slope.x,1.,-slope.y) + .29*sheetNormal*sign(sheetNormal.y));
        vec3 eyeToSurface = normalize(site-cameraPosition);
        float incidence = clamp(dot(eyeToSurface,normal),0.,1.);
        // Snell's window. At glancing angles all three colour channels reflect
        // back into the water. This is the view from inside the pool.
        const float index = 1.333;
        float transmission = 1. - index*index*(1. - incidence*incidence);
        float exitCos = sqrt(max(transmission,.0001));
        vec3 exitRay = normalize(index*eyeToSurface + (exitCos-index*incidence)*normal);
        float u = atan(exitRay.z,exitRay.x) * RECIPROCAL_PI2 + .5;
        // Restrict refraction to the sky above the hills in the panorama.
        float skyHeight = .556 + .106 * sqrt(max(0.,exitRay.y));
        float seam = 1. - smoothstep(.06,.15,min(u,1.-u));
        skyHeight = mix(skyHeight,.76,seam);
        vec3 horizon = texture2D(skyMap,vec2(u,skyHeight)).rgb;
        vec3 daylight = horizon * vec3(.53,.92,.98) + vec3(.017,.096,.13);
        float toSun = max(0.,dot(exitRay,vec3(-.455,.844,-.283)));
        daylight += vec3(3.1,2.23,1.14)*pow(toSun,215.)
                  + vec3(.27,.31,.32)*pow(toSun,16.);
        float s = (index*incidence-exitCos) / max(.001,index*incidence+exitCos);
        float pPolarized = (incidence-index*exitCos) / max(.001,incidence+index*exitCos);
        float glass = .5 * (s*s+pPolarized*pPolarized);
        float antialias = max(.022,fwidth(transmission));
        float window = smoothstep(-antialias,antialias,transmission) * (1.-glass);
        vec3 mirror = reefReflection(reflect(eyeToSurface,normal));
        float swell = .5 + .5*sin(dot(drift,vec2(.34,.47)) + .48*sin(drift.y*.73-tideTime*.65));
        float ripple = cos(dot(drift,vec2(.94,1.57)) - tideTime*1.22 + 1.9*swell);
        float flicker = smoothstep(.62,.97,ripple)*( .15 + .85*swell);
        mirror += vec3(.015,.065,.068)*flicker;
        vec3 water = mix(mirror,daylight,window*.94);
        // Bright crest lines arrive just ahead of the soft wet-rock band.
        float footprint = fwidth(edge);
        if (edge < 2.2) {
          float foam = tideFoam(direction,edge,tideTime,footprint);
          float rim = 1. - smoothstep(.0,1.86,edge);
          water = mix(water,vec3(.024,.121,.143),rim*.48);
          water += vec3(.23,.48,.44)*foam;
        }
        gl_FragColor = vec4(water,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
