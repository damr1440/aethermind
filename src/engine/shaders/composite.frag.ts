export const COMPOSITE_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 oFragColor;

uniform sampler2D uSceneTex;
uniform sampler2D uBloomTex;
uniform float uBloomIntensity;
uniform float uTime;
uniform float uTimeDilation;   // 0..1 Chrono Stasis emerald-gold peripheral warp
uniform float uDamageFlash;    // 0..1 radial crimson-amber hit feedback
uniform float uSurgeFlash;     // 0..1 golden cognitive breakthrough surge
uniform float uDashFactor;     // 0..1 subtle radial speed lensing
uniform int uDebugMode;

// Narkowicz ACES Filmic Tone Mapping Curve
vec3 acesFilm(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec2 centered = vUv - 0.5;
  float r2 = dot(centered, centered);
  float radial = sqrt(r2);

  // Subtle physical lens chromatic aberration on dash, damage, or Chrono Stasis
  float ca = 0.0012 + uDamageFlash * 0.008 + uDashFactor * 0.007 + uTimeDilation * 0.004;
  vec2 caOff = centered * ca * radial * 2.4;

  vec3 hdr;
  if (uDebugMode == 2) {
    // Raw world normals inspection (no tonemap distortion)
    hdr = texture(uSceneTex, vUv).rgb;
    oFragColor = vec4(hdr, 1.0);
    return;
  }

  hdr.r = texture(uSceneTex, vUv + caOff).r;
  hdr.g = texture(uSceneTex, vUv).g;
  hdr.b = texture(uSceneTex, vUv - caOff).b;

  vec3 bloom = texture(uBloomTex, vUv).rgb;
  hdr += bloom * uBloomIntensity;

  // Cinematic film exposure calibration
  hdr *= 0.92;

  // Chrono Stasis peripheral color grade & luminous emerald-gold ring
  if (uTimeDilation > 0.01) {
    float luma = dot(hdr, vec3(0.2126, 0.7152, 0.0722));
    vec3 chronoTint = mix(hdr, vec3(luma) * vec3(0.82, 1.08, 0.98), 0.32 * uTimeDilation);
    float ring = smoothstep(0.28, 0.68, radial) * uTimeDilation;
    hdr = mix(hdr, chronoTint, clamp(uTimeDilation * 0.85, 0.0, 1.0));
    hdr += vec3(0.08, 0.38, 0.28) * ring * 0.55;
  }

  // Cognitive Surge golden halo flash (Cipher Solved / Ricochet Execution!)
  if (uSurgeFlash > 0.01) {
    hdr += vec3(0.65, 0.48, 0.16) * uSurgeFlash * smoothstep(0.18, 0.72, radial) * 0.65;
  }

  // Subtle photographic lens vignette
  float vig = 1.0 - smoothstep(0.36, 0.88, radial) * (0.28 + uDashFactor * 0.14);
  hdr *= vig;

  // ACES Filmic Tone Mapping
  vec3 ldr = acesFilm(hdr);

  // Radial Damage Feedback (crimson-copper peripheral pulse)
  if (uDamageFlash > 0.01) {
    float dmgEdge = smoothstep(0.22, 0.72, radial) * uDamageFlash;
    ldr = mix(ldr, vec3(0.88, 0.16, 0.08), clamp(dmgEdge * 0.68, 0.0, 0.75));
  }

  // Subtle unnoticeable film grain to eliminate 8-bit sky gradient banding
  float grain = (fract(sin(dot(vUv * vec2(1291.7, 783.3) + fract(uTime), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  ldr = clamp(pow(max(ldr, vec3(0.0)), vec3(1.0 / 2.2)) + grain * 1.4, 0.0, 1.0);

  oFragColor = vec4(ldr, 1.0);
}
`;
