/**
 * Project Aeon-Shield — Custom GLSL Thermal Shader
 *
 * Maps die temperatures (25°C → Blue, 55°C → Green, 85°C → Red)
 * with Simplex noise pulses for organic thermal visualization.
 */

import * as THREE from 'three';

/* ----------------------------------------------------------------
 *  3D Simplex Noise (GLSL, inlined for portability)
 * ---------------------------------------------------------------- */

const simplexNoiseGLSL = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 10.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0/6.0, 1.0/3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);

  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);

  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;

  i = mod289(i);
  vec4 p = permute(permute(permute(
      i.z + vec4(0.0, i1.z, i2.z, 1.0))
    + i.y + vec4(0.0, i1.y, i2.y, 1.0))
    + i.x + vec4(0.0, i1.x, i2.x, 1.0));

  float n_ = 0.142857142857;
  vec3  ns = n_ * D.wyz - D.xzx;

  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);

  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);

  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);

  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));

  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);

  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;

  vec4 m = max(0.5 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
  m = m * m;
  return 105.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}
`;

/* ----------------------------------------------------------------
 *  Vertex Shader
 * ---------------------------------------------------------------- */

const vertexShader = /* glsl */ `
uniform float uTime;
uniform float uNoiseScale;
uniform float uNoiseAmplitude;

varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vPosition;
varying float vNoise;

${simplexNoiseGLSL}

void main() {
  vUv = uv;
  vNormal = normalize(normalMatrix * normal);
  vPosition = position;

  // Compute noise for vertex displacement
  float noise = snoise(position * uNoiseScale + uTime * 0.3);
  vNoise = noise;

  // Subtle vertex displacement along normal
  vec3 displaced = position + normal * noise * uNoiseAmplitude;

  gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
}
`;

/* ----------------------------------------------------------------
 *  Fragment Shader
 * ---------------------------------------------------------------- */

const fragmentShader = /* glsl */ `
uniform float uTime;
uniform float uTemperature;    // Die temperature in °C (25–85 range)
uniform float uNoiseScale;
uniform float uPulseSpeed;
uniform float uPulseIntensity;

varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vPosition;
varying float vNoise;

${simplexNoiseGLSL}

// Temperature-to-color mapping:
// 25°C = Deep Blue (cold)
// 55°C = Green (warm)
// 85°C = Bright Red (hot)
vec3 temperatureColor(float tempC) {
  float t = clamp((tempC - 25.0) / 60.0, 0.0, 1.0); // Normalize to [0, 1]

  vec3 cold   = vec3(0.05, 0.15, 0.95);   // Deep blue
  vec3 cool   = vec3(0.05, 0.70, 0.95);   // Cyan
  vec3 warm   = vec3(0.10, 0.90, 0.20);   // Green
  vec3 hot    = vec3(0.95, 0.70, 0.05);   // Orange
  vec3 danger = vec3(0.95, 0.10, 0.05);   // Red

  vec3 color;
  if (t < 0.25) {
    color = mix(cold, cool, t / 0.25);
  } else if (t < 0.5) {
    color = mix(cool, warm, (t - 0.25) / 0.25);
  } else if (t < 0.75) {
    color = mix(warm, hot, (t - 0.5) / 0.25);
  } else {
    color = mix(hot, danger, (t - 0.75) / 0.25);
  }

  return color;
}

void main() {
  // Base temperature color
  vec3 baseColor = temperatureColor(uTemperature);

  // Animated noise pulse
  float noise = snoise(vPosition * uNoiseScale * 2.0 + uTime * uPulseSpeed);
  float pulse = 0.5 + 0.5 * sin(uTime * 3.0 + noise * 6.28);

  // Combine: base color + noise modulation + pulse glow
  vec3 finalColor = baseColor;
  finalColor += baseColor * noise * 0.15;
  finalColor += baseColor * pulse * uPulseIntensity;

  // Rim lighting effect (Fresnel)
  float rim = 1.0 - max(dot(vNormal, vec3(0.0, 0.0, 1.0)), 0.0);
  rim = pow(rim, 3.0);
  finalColor += vec3(0.3, 0.5, 1.0) * rim * 0.3;

  // Emissive glow for high temperatures
  float emissive = smoothstep(65.0, 85.0, uTemperature);
  finalColor += baseColor * emissive * 0.5 * (0.7 + 0.3 * pulse);

  gl_FragColor = vec4(finalColor, 1.0);
}
`;

/* ----------------------------------------------------------------
 *  ShaderMaterial Factory
 * ---------------------------------------------------------------- */

export function createThermalMaterial(temperature = 45.0) {
    return new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
            uTime: { value: 0.0 },
            uTemperature: { value: temperature },
            uNoiseScale: { value: 1.5 },
            uNoiseAmplitude: { value: 0.02 },
            uPulseSpeed: { value: 1.0 },
            uPulseIntensity: { value: 0.1 },
        },
        side: THREE.DoubleSide,
    });
}

export { vertexShader, fragmentShader };
export default { createThermalMaterial, vertexShader, fragmentShader };
