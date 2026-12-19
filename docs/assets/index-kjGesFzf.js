(function(){const e=document.createElement("link").relList;if(e&&e.supports&&e.supports("modulepreload"))return;for(const i of document.querySelectorAll('link[rel="modulepreload"]'))s(i);new MutationObserver(i=>{for(const o of i)if(o.type==="childList")for(const a of o.addedNodes)a.tagName==="LINK"&&a.rel==="modulepreload"&&s(a)}).observe(document,{childList:!0,subtree:!0});function t(i){const o={};return i.integrity&&(o.integrity=i.integrity),i.referrerPolicy&&(o.referrerPolicy=i.referrerPolicy),i.crossOrigin==="use-credentials"?o.credentials="include":i.crossOrigin==="anonymous"?o.credentials="omit":o.credentials="same-origin",o}function s(i){if(i.ep)return;i.ep=!0;const o=t(i);fetch(i.href,o)}})();const ee=`#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
out vec2 vUv;

void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`,Rt=`#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;

layout(location = 0) out vec4 oColorDepth;
layout(location = 1) out vec4 oNormalId;

// ---------------- Camera & Frame Uniforms ----------------
uniform vec2 uResolution;
uniform float uTime;
uniform int uFrameIndex;
uniform vec3 uCamPos;
uniform vec3 uCamForward;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uTanHalfFov;
uniform float uAspect;
uniform float uCameraBlend;      // 0 = FPS, 1 = TPS
uniform int uMaxBounces;         // 1..3
uniform int uVolumetrics;        // 0 or 1
uniform int uAtmosphere;         // 0 Golden Solstice, 1 Lunar Eclipse, 2 Storm Horizon
uniform int uDebugMode;          // 0 Beauty, 1 Reflections, 2 Normals, 3 Direct/GI, 4 Depth/Vol
uniform int uQualityTier;        // 0 Fast/Software, 1 Balanced, 2 High/Ultra GPU
uniform float uTimeDilation;     // 0..1 Chrono Stasis

// ---------------- Synaptic Pulse Uniforms ----------------
uniform vec3 uPulseOrigin;
uniform float uPulseRadius;
uniform float uPulseIntensity;

// ---------------- Player Uniforms ----------------
uniform vec3 uPlayerPos;
uniform vec4 uPlayerPose;        // x=yaw, y=pitch, z=speed, w=gaitPhase
uniform vec4 uPlayerWeapon;      // x=weaponId, y=recoil, z=adsFactor, w=swapFactor
uniform vec4 uPlayerFX;          // x=weaponSpin, y=muzzleFlash, z=hpFrac, w=airborne

// ---------------- Dynamic World Uniforms ----------------
const int MAX_ENEMIES = 10;
const int MAX_CIPHERS = 4;
const int MAX_BEAMS   = 8;
const int MAX_ORBS    = 12;
const int MAX_LIGHTS  = 8;

uniform int uEnemyCount;
uniform vec4 uEnemyPosRad[MAX_ENEMIES];  // xyz=pos, w=radius
uniform vec4 uEnemyMeta[MAX_ENEMIES];    // x=type + element*4, y=yaw, z=hpFrac, w=hitFlash + shield*2

uniform int uCipherCount;
uniform vec4 uCipherPos[MAX_CIPHERS];    // xyz=pos, w=element
uniform vec4 uCipherMeta[MAX_CIPHERS];   // x=state (0 idle,1 cued,2 solved,3 err), y=pulse, z=active, w=0

uniform int uBeamCount;
uniform vec4 uBeamStart[MAX_BEAMS];      // xyz=start, w=radius
uniform vec4 uBeamEnd[MAX_BEAMS];        // xyz=end, w=intensity
uniform vec4 uBeamColor[MAX_BEAMS];      // rgb=color, w=active

uniform int uOrbCount;
uniform vec4 uOrbPos[MAX_ORBS];          // xyz=pos, w=radius
uniform vec4 uOrbColor[MAX_ORBS];        // rgb=color, w=intensity

uniform int uLightCount;
uniform vec4 uLightPos[MAX_LIGHTS];      // xyz=pos, w=radius
uniform vec4 uLightColor[MAX_LIGHTS];    // rgb=color, w=intensity

uniform vec4 uPrismWallPos;              // xyz=pos, w=active (>0.5)
uniform vec4 uPrismWallDir;              // xyz=normal, w=remainingFrac

// ---------------- Constants & Material IDs ----------------
const float PI = 3.14159265359;
const float MAX_DIST = 95.0;

const int MAT_SKY        = 0;
const int MAT_OBSIDIAN   = 1;
const int MAT_MARBLE     = 2;
const int MAT_GOLD       = 3;
const int MAT_WATER      = 4;
const int MAT_MIRROR     = 5;
const int MAT_PRISM_WALL = 6;
const int MAT_ENEMY_DARK = 7;
const int MAT_ENEMY_CORE = 8;
const int MAT_CIPHER     = 9;
const int MAT_PLAYER_ARM = 10;
const int MAT_PLAYER_CLK = 11;
const int MAT_PLAYER_VIS = 12;
const int MAT_GUN_BODY   = 13;
const int MAT_GUN_GOLD   = 14;
const int MAT_GUN_CORE   = 15;
const int MAT_BRAZIER    = 16;

// ---------------- Fast Hashing, Value Noise & IGN ----------------
float ign(vec2 p, int frame) {
  vec2 pf = p + 5.588238 * float(frame & 63);
  return fract(52.9829189 * fract(dot(pf, vec2(0.06711056, 0.00583715))));
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

float noise2(vec2 x) {
  vec2 i = floor(x);
  vec2 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise2(p);
    p = p * 2.04 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

float noise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i + vec3(0,0,0)), hash13(i + vec3(1,0,0)), f.x),
        mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x),
        mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}

float fbm3Fast(vec3 p) {
  float v = 0.54 * noise3(p);
  p = p * 2.05 + vec3(13.7, 29.1, 7.3);
  v += 0.30 * noise3(p);
  p = p * 2.07 + vec3(5.3, 19.4, 23.1);
  v += 0.16 * noise3(p);
  return v;
}

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

vec3 elementColor(int elem) {
  if (elem == 0) return vec3(1.0, 0.72, 0.20);   // Solar Gold
  if (elem == 1) return vec3(0.22, 0.86, 1.0);   // Cryo Cyan
  if (elem == 2) return vec3(0.24, 0.96, 0.62);  // Chrono Emerald
  return vec3(1.0, 0.42, 0.16);                  // Vortex Copper
}

// ---------------- SDF Primitives ----------------
float sdBox(vec3 p, vec3 b) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
}

float sdRoundBox(vec3 p, vec3 b, float r) {
  vec3 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}

float sdCylinder(vec3 p, float r, float h) {
  vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r, h);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0));
}

float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
  vec3 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

float sdTorus(vec3 p, vec2 t) {
  vec2 q = vec2(length(p.xz) - t.x, p.y);
  return length(q) - t.y;
}

float sdOctahedron(vec3 p, float s) {
  p = abs(p);
  return (p.x + p.y + p.z - s) * 0.57735027;
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

// ---------------- Atmosphere & Sun Lighting ----------------
struct AtmoParams {
  vec3 sunDir;
  vec3 sunColor;
  vec3 skyZenith;
  vec3 skyHorizon;
  vec3 ambientTint;
  float wetBoost;
  float fogDensity;
};

AtmoParams getAtmosphere() {
  AtmoParams a;
  if (uAtmosphere == 1) {
    // Lunar Eclipse: deep nocturnal sapphire-obsidian contrast, silver moonbeams, glowing runes
    a.sunDir = normalize(vec3(-0.38, 0.64, -0.66));
    a.sunColor = vec3(0.68, 0.84, 1.22) * 1.95;
    a.skyZenith = vec3(0.008, 0.018, 0.048);
    a.skyHorizon = vec3(0.045, 0.095, 0.175);
    a.ambientTint = vec3(0.045, 0.082, 0.145);
    a.wetBoost = 0.28;
    a.fogDensity = 0.0065;
  } else if (uAtmosphere == 2) {
    // Storm Horizon: dramatic wet obsidian mirror puddles & fiery amber-copper twilight
    a.sunDir = normalize(vec3(0.58, 0.36, -0.73));
    a.sunColor = vec3(1.22, 0.62, 0.28) * 2.55;
    a.skyZenith = vec3(0.025, 0.036, 0.056);
    a.skyHorizon = vec3(0.32, 0.16, 0.095);
    a.ambientTint = vec3(0.085, 0.078, 0.095);
    a.wetBoost = 0.56;
    a.fogDensity = 0.0085;
  } else {
    // Golden Solstice: sunlit alpine marble sanctuary with rich shadow contrast & golden shafts
    a.sunDir = normalize(vec3(0.42, 0.60, -0.68));
    a.sunColor = vec3(1.12, 0.86, 0.54) * 3.15;
    a.skyZenith = vec3(0.045, 0.165, 0.42);
    a.skyHorizon = vec3(0.86, 0.54, 0.28);
    a.ambientTint = vec3(0.11, 0.14, 0.20);
    a.wetBoost = 0.20;
    a.fogDensity = 0.0045;
  }
  return a;
}

vec3 evalSky(vec3 rd, AtmoParams atmo) {
  float elev = clamp(rd.y, 0.0, 1.0);
  vec3 col = mix(atmo.skyHorizon, atmo.skyZenith, pow(elev, 0.52));

  float sunCos = max(dot(rd, atmo.sunDir), 0.0);
  float mie = pow(sunCos, 10.0) * 0.38 + pow(sunCos, 96.0) * 1.45;
  col += atmo.sunColor * mie * 0.42;

  float disk = smoothstep(0.9985, 0.9994, sunCos);
  if (uAtmosphere == 1) {
    float corona = smoothstep(0.9952, 0.9984, sunCos) * (1.0 - smoothstep(0.9984, 0.9993, sunCos));
    col += vec3(0.96, 0.84, 0.54) * corona * 5.8 + vec3(0.02, 0.03, 0.05) * disk;
  } else {
    col += atmo.sunColor * disk * 6.5;
  }

  // High-altitude wispy clouds
  if (rd.y > 0.05) {
    vec2 cloudUv = rd.xz / (rd.y + 0.15) * 1.25 + vec2(uTime * 0.014, -uTime * 0.008);
    float c1 = fbm2(cloudUv);
    float cloudMask = smoothstep(0.46, 0.78, c1) * smoothstep(0.05, 0.26, rd.y);
    vec3 cloudLit = mix(atmo.skyHorizon * 0.88, atmo.sunColor * 0.55 + vec3(0.55), 0.35 + 0.65 * pow(sunCos, 3.0));
    if (uAtmosphere == 1) cloudLit *= 0.45;
    col = mix(col, cloudLit, cloudMask * 0.68);
  }

  if (uAtmosphere == 1 && rd.y > 0.16) {
    vec3 starGrid = floor(rd * 240.0);
    float s = hash13(starGrid);
    if (s > 0.996) {
      float twinkle = 0.65 + 0.35 * sin(uTime * 3.0 + s * 100.0);
      col += vec3(0.85, 0.92, 1.0) * twinkle * 1.5 * smoothstep(0.16, 0.5, rd.y);
    }
  }

  return col;
}

// ---------------- Scene Hit Payload ----------------
struct HitInfo {
  float d;
  int mat;
  int objId;
  vec4 extra;
};

HitInfo hitMin(HitInfo a, HitInfo b) {
  if (a.d < b.d) return a;
  return b;
}

// ---------------- Third-Person Articulated Arcane Operative ----------------
HitInfo mapPlayerTPS(vec3 p) {
  HitInfo res;
  res.d = MAX_DIST;
  res.mat = MAT_PLAYER_ARM;
  res.objId = 90;
  res.extra = vec4(uPlayerWeapon.x, 0.0, 0.0, 0.0);

  vec3 feet = uPlayerPos;
  vec3 relC = p - (feet + vec3(0.0, 0.95, 0.0));
  float bound2 = dot(relC, relC);
  if (bound2 > 2.8) {
    res.d = sqrt(bound2) - 1.45;
    return res;
  }

  vec3 q = p - feet;
  float yaw = uPlayerPose.x;
  float pitch = uPlayerPose.y;
  float speed = clamp(uPlayerPose.z / 7.5, 0.0, 1.2);
  float gait = uPlayerPose.w;
  float airborne = uPlayerFX.w;

  vec2 fwd = vec2(sin(yaw), -cos(yaw));
  vec2 rgt = vec2(cos(yaw), sin(yaw));
  vec3 lp = vec3(dot(q.xz, rgt), q.y, dot(q.xz, fwd));

  float bob = abs(sin(gait)) * 0.045 * speed + sin(uTime * 2.4) * 0.01;
  lp.y -= bob;

  // Articulated legs + boots
  float strideL = sin(gait) * 0.32 * speed + airborne * 0.16;
  float strideR = -sin(gait) * 0.32 * speed - airborne * 0.12;
  float kneeL = max(0.0, cos(gait)) * 0.18 * speed + airborne * 0.20;
  float kneeR = max(0.0, -cos(gait)) * 0.18 * speed + airborne * 0.10;

  vec3 hipL = vec3(-0.14, 0.92, 0.0);
  vec3 knL  = vec3(-0.15, 0.48 + kneeL * 0.4, strideL * 0.65 + kneeL * 0.25);
  vec3 ftL  = vec3(-0.15, 0.08 + kneeL * 0.5, strideL);

  vec3 hipR = vec3(0.14, 0.92, 0.0);
  vec3 knR  = vec3(0.15, 0.48 + kneeR * 0.4, strideR * 0.65 + kneeR * 0.25);
  vec3 ftR  = vec3(0.15, 0.08 + kneeR * 0.5, strideR);

  float dLegs = min(
    min(sdCapsule(lp, hipL, knL, 0.085), sdCapsule(lp, knL, ftL, 0.072)),
    min(sdCapsule(lp, hipR, knR, 0.085), sdCapsule(lp, knR, ftR, 0.072))
  );
  dLegs = min(dLegs, min(
    sdRoundBox(lp - (ftL + vec3(0.0, -0.02, 0.05)), vec3(0.075, 0.055, 0.12), 0.025),
    sdRoundBox(lp - (ftR + vec3(0.0, -0.02, 0.05)), vec3(0.075, 0.055, 0.12), 0.025)
  ));

  // Sculpted armored cuirass & pauldrons
  vec3 tp = lp - vec3(0.0, 1.24, 0.0);
  float dTorso = sdRoundBox(tp, vec3(0.21 + tp.y * 0.18, 0.28, 0.13), 0.06);
  float dPelvis = sdRoundBox(lp - vec3(0.0, 0.95, 0.0), vec3(0.18, 0.11, 0.12), 0.05);
  float dArmor = smin(smin(dTorso, dPelvis, 0.05), dLegs, 0.04);

  float dPauldron = min(
    sdRoundBox(lp - vec3(-0.30, 1.46, 0.0), vec3(0.11, 0.09, 0.13), 0.045),
    sdRoundBox(lp - vec3( 0.30, 1.46, 0.0), vec3(0.11, 0.09, 0.13), 0.045)
  );
  dArmor = min(dArmor, dPauldron);

  // Hooded Arcane Helm
  vec3 hp = lp - vec3(0.0, 1.66, 0.02);
  hp.yz = rot2(clamp(pitch, -0.5, 0.5) * 0.45) * hp.yz;
  float dHelm = length(hp * vec3(1.05, 0.92, 0.95)) - 0.145;
  float dHood = sdRoundBox(hp - vec3(0.0, 0.02, -0.03), vec3(0.155, 0.16, 0.16), 0.07);
  dArmor = min(dArmor, smin(dHelm, dHood, 0.03));

  // Visor slit & diegetic glowing spine conduit
  float dVisor = sdBox(hp - vec3(0.0, 0.01, 0.12), vec3(0.095, 0.022, 0.04));
  float dSpine = sdCapsule(lp, vec3(0.0, 1.04, -0.145), vec3(0.0, 1.44, -0.145), 0.022);
  float dGlow = min(dVisor, dSpine);

  // Flowing Segmented Arcane Cloak / Mantle
  vec3 cp = lp - vec3(0.0, 1.02, -0.18);
  float cloakSway = sin(uTime * 4.5 - cp.y * 4.2 + gait * 0.5) * (0.04 + 0.09 * speed);
  cp.z -= max(0.0, (1.42 - lp.y)) * (0.14 + 0.24 * speed) + cloakSway * max(0.0, 1.4 - lp.y);
  float cloakWidth = 0.25 + max(0.0, 1.42 - lp.y) * 0.14;
  float dCloak = sdRoundBox(cp, vec3(cloakWidth, 0.46, 0.026), 0.015);

  // Aiming Arms + Held Magic Gun
  vec3 shR = vec3(0.28, 1.42, 0.02);
  vec3 shL = vec3(-0.26, 1.40, 0.02);
  vec3 aimDirLocal = normalize(vec3(0.0, sin(pitch), cos(pitch)));
  vec3 handR = shR + aimDirLocal * 0.42 + vec3(-0.04, -0.05, 0.04) - aimDirLocal * uPlayerWeapon.y * 0.08;
  vec3 handL = handR + aimDirLocal * 0.14 + vec3(-0.14, -0.03, 0.0);

  dArmor = min(dArmor, min(sdCapsule(lp, shR, handR, 0.058), sdCapsule(lp, shL, handL, 0.054)));

  vec3 gunTip = handR + aimDirLocal * 0.58;
  float dGunBody = sdCapsule(lp, handR - aimDirLocal * 0.08, gunTip, 0.048);
  float dGunCore = length(lp - (handR + aimDirLocal * 0.34)) - 0.062;

  res.d = dArmor;
  res.mat = MAT_PLAYER_ARM;
  res.extra.z = step(0.18, abs(lp.x)) * step(1.36, lp.y);

  if (dCloak < res.d) { res.d = dCloak; res.mat = MAT_PLAYER_CLK; }
  if (dGunBody < res.d) { res.d = dGunBody; res.mat = MAT_GUN_BODY; }
  if (dGunCore < res.d) { res.d = dGunCore; res.mat = MAT_GUN_CORE; res.extra.x = uPlayerWeapon.x; }
  if (dGlow < res.d) { res.d = dGlow; res.mat = MAT_PLAYER_VIS; res.extra.x = uPlayerWeapon.x; res.extra.y = uPlayerFX.z; }
  return res;
}

// ---------------- Static Sanctum Architecture SDF (100% Lipschitz-Safe, Zero Overshoot!) ----------------
HitInfo mapSanctum(vec3 p) {
  HitInfo res;
  res.d = MAX_DIST;
  res.mat = MAT_OBSIDIAN;
  res.objId = 1;
  res.extra = vec4(0.0);

  float r = length(p.xz);

  // 1. Courtyard floor & sunken reflecting mirror pool cavity
  float dFloor = p.y;
  if (r > 6.8 && r < 12.7 && p.y < 0.45) {
    float dPoolWall = max(abs(r - 9.7) - 2.5, -p.y - 0.55);
    dFloor = max(p.y, -dPoolWall);
    dFloor = min(dFloor, p.y + 0.52);
  }
  res.d = dFloor;
  res.mat = (r > 7.22 && r < 12.18 && p.y < -0.12) ? MAT_MARBLE : MAT_OBSIDIAN;
  res.objId = 1;

  // 2. Central 2-Tiered Circular White Marble Sanctum Dais + Gold Astrolabe Rings
  float dDaisBound = max(r - 7.5, p.y - 1.1);
  if (dDaisBound < res.d) {
    float dTier1 = sdCylinder(p - vec3(0.0, 0.18, 0.0), 7.2, 0.18) - 0.02;
    float dTier2 = sdCylinder(p - vec3(0.0, 0.54, 0.0), 5.5, 0.18) - 0.02;
    float dDais = min(dTier1, dTier2);
    if (dDais < res.d) {
      res.d = dDais;
      bool isGoldRim = (abs(r - 5.45) < 0.12 && p.y > 0.65) ||
                       (abs(r - 7.15) < 0.12 && p.y > 0.30) ||
                       (p.y > 0.70 && (abs(r - 3.6) < 0.07 || abs(r - 1.8) < 0.06));
      res.mat = isGoldRim ? MAT_GOLD : MAT_MARBLE;
      res.objId = 2;
    }
  }

  // 3. Four Cardinal Marble Causeway Bridges across the Mirror Pool
  float dBridgeBound = max(abs(r - 9.75) - 3.05, p.y - 0.45);
  if (dBridgeBound < res.d) {
    vec3 bp = vec3(abs(p.x), p.y, abs(p.z));
    if (bp.x < bp.z) bp.xz = bp.zx;
    float dBridge = sdRoundBox(bp - vec3(9.75, 0.02, 0.0), vec3(2.85, 0.12, 1.65), 0.03);
    float dCurb = sdRoundBox(bp - vec3(9.75, 0.18, 1.56), vec3(2.75, 0.06, 0.10), 0.02);
    float dB = min(dBridge, dCurb);
    if (dB < res.d) {
      res.d = dB;
      res.mat = (dCurb < dBridge + 0.002 && bp.y > 0.21) ? MAT_GOLD : MAT_MARBLE;
      res.objId = 3;
    }
  }

  // 4. Eight Monumental Fluted Classical Columns (Lipschitz-safe radial ring bound!)
  float dColBound = max(abs(r - 13.8) - 1.45, p.y - 12.0);
  if (dColBound < res.d) {
    float ang = atan(p.z, p.x);
    float sector = PI * 0.25;
    float foldedAng = mod(ang, sector) - sector * 0.5;
    vec3 cp = vec3(r * cos(foldedAng) - 13.8, p.y, r * sin(foldedAng));

    float flute = 0.040 * cos(16.0 * atan(cp.z, cp.x)) * smoothstep(1.0, 1.4, cp.y) * (1.0 - smoothstep(10.0, 10.5, cp.y));
    float dShaft = sdCylinder(cp - vec3(0.0, 5.8, 0.0), 0.80 + flute, 5.8);
    float dPlinth = sdRoundBox(cp - vec3(0.0, 0.45, 0.0), vec3(1.04, 0.45, 1.04), 0.05);
    float dCap = sdRoundBox(cp - vec3(0.0, 11.15, 0.0), vec3(1.12, 0.42, 1.12), 0.05);
    float dGoldBand = sdCylinder(cp - vec3(0.0, 10.55, 0.0), 0.90, 0.14);

    float dCol = min(min(dShaft, dPlinth), min(dCap, dGoldBand));
    if (dCol < res.d) {
      res.d = dCol;
      res.mat = (dGoldBand <= dCol + 0.004) ? MAT_GOLD : MAT_MARBLE;
      res.objId = 4;
    }
  }

  // 5. Four Raised Elemental Altar Terraces, Steps, Arches & Braziers (Lipschitz-safe!)
  float dAltarBound = max(14.8 - r, p.y - 8.6);
  if (dAltarBound < res.d) {
    vec3 ap = vec3(abs(p.x), p.y, abs(p.z));
    if (ap.x < ap.z) ap.xz = ap.zx;

    float dPlat = sdRoundBox(ap - vec3(20.55, 0.74, 0.0), vec3(3.05, 0.74, 3.10), 0.04);
    float stepIdx = clamp(floor((ap.x - 15.1) / 0.40), 0.0, 5.0);
    float stepH = (stepIdx + 1.0) * (1.48 / 6.0);
    float dStair = sdRoundBox(ap - vec3(16.3, stepH * 0.5, 0.0), vec3(1.22, stepH * 0.5, 2.55), 0.02);

    float dPillar = sdRoundBox(ap - vec3(22.4, 4.4, 2.35), vec3(0.55, 3.1, 0.55), 0.05);
    float dLintel = sdRoundBox(ap - vec3(22.4, 7.65, 0.0), vec3(0.65, 0.45, 3.05), 0.06);

    vec3 bp = vec3(ap.x - 18.2, ap.y - 1.48, abs(ap.z) - 2.45);
    float dBrazPed = sdCylinder(bp - vec3(0.0, 0.55, 0.0), 0.34, 0.55);
    float dBrazBowl = length(bp - vec3(0.0, 1.24, 0.0)) - 0.26;

    float dAltar = min(min(dPlat, dStair), min(dPillar, dLintel));
    if (dAltar < res.d) {
      res.d = dAltar;
      res.mat = (ap.y > 7.95 && ap.x > 21.7) ? MAT_GOLD : MAT_MARBLE;
      res.objId = 5;
    }
    if (dBrazPed < res.d) { res.d = dBrazPed; res.mat = MAT_GOLD; res.objId = 6; }
    if (dBrazBowl < res.d) { res.d = dBrazBowl; res.mat = MAT_BRAZIER; res.objId = 7; }
  }

  // 6. Monumental Pantheon Entablature Roof & Open Circular Oculus (ALWAYS exact distance — zero ceiling banding!)
  float dRoofSlab = abs(p.y - 12.35) - 0.78;
  float dOculusCut = 11.2 - r;
  float dRoof = max(dRoofSlab, dOculusCut);
  if (dRoof < res.d) {
    res.d = dRoof;
    res.mat = MAT_MARBLE;
    res.objId = 8;
  }
  float dOculusRing = sdTorus(p - vec3(0.0, 11.60, 0.0), vec2(11.28, 0.24));
  if (dOculusRing < res.d) {
    res.d = dOculusRing;
    res.mat = MAT_GOLD;
    res.objId = 9;
  }

  // 7. Giant Rotating Gilded Astrolabe Rings suspended in the Oculus (Lipschitz-safe sphere bound!)
  float dAstroBound = length(p - vec3(0.0, 9.6, 0.0)) - 8.1;
  if (dAstroBound < res.d) {
    vec3 op1 = p - vec3(0.0, 9.6, 0.0);
    op1.xz = rot2(uTime * 0.14) * op1.xz;
    op1.xy = rot2(0.36) * op1.xy;
    float dRing1 = sdTorus(op1, vec2(7.6, 0.17));

    vec3 op2 = p - vec3(0.0, 9.6, 0.0);
    op2.xz = rot2(-uTime * 0.21) * op2.xz;
    op2.yz = rot2(-0.44) * op2.yz;
    float dRing2 = sdTorus(op2, vec2(5.2, 0.14));

    float dRings = min(dRing1, dRing2);
    if (dRings < res.d) { res.d = dRings; res.mat = MAT_GOLD; res.objId = 10; }
  }

  // 8. Perimeter Cloister Wall with 8 Tall Arched Light-Slit Windows (ALWAYS exact distance — zero wall banding!)
  float dWall = 24.4 - r;
  if (dWall < res.d) {
    // Only carve windows cleanly near the wall cylinder so distance remains smooth everywhere
    float dWallCut = dWall;
    if (r > 21.8 && p.y > 1.0 && p.y < 10.0) {
      float ang = atan(p.z, p.x);
      float sector = PI * 0.25;
      float fa = mod(ang + sector * 0.5, sector) - sector * 0.5;
      vec2 winP = vec2(fa * 24.4, p.y - 5.2);
      // Rounded arch window opening
      float dWin = length(max(abs(winP) - vec2(1.15, 2.8), 0.0)) - 0.35;
      dWallCut = max(dWall, -dWin);
    }
    if (dWallCut < res.d) {
      res.d = dWallCut;
      res.mat = (p.y < 1.2 || p.y > 10.6) ? MAT_OBSIDIAN : MAT_MARBLE;
      res.objId = 11;
    }
  }

  // 9. Four Floating Tactical Optical Mirror Prisms (Lipschitz-safe bound!)
  float dMirBound = max(abs(r - 10.6) - 1.6, abs(p.y - 2.55) - 1.7);
  if (dMirBound < res.d) {
    vec3 mp = vec3(abs(p.x), p.y - 2.55, abs(p.z));
    vec3 rel = mp - vec3(7.49533, 0.0, 7.49533);
    float alongN = (rel.x + rel.z) * -0.70710678;
    float alongR = (rel.z - rel.x) * -0.70710678;
    vec3 loc = vec3(alongR, rel.y, alongN);

    float dMirrorFace = sdRoundBox(loc, vec3(0.94, 1.34, 0.09), 0.02);
    float dMirrorFrame = sdRoundBox(loc, vec3(1.06, 1.46, 0.13), 0.04);
    float dFrameHollow = max(dMirrorFrame, -sdBox(loc, vec3(0.92, 1.32, 0.30)));

    if (dMirrorFace < res.d) { res.d = dMirrorFace; res.mat = MAT_MIRROR; res.objId = 12; }
    if (dFrameHollow < res.d) { res.d = dFrameHollow; res.mat = MAT_GOLD; res.objId = 13; }
  }

  return res;
}

// ---------------- Dynamic World Entities SDF ----------------
HitInfo mapDynamic(vec3 p, bool includePlayer) {
  HitInfo res;
  res.d = MAX_DIST;
  res.mat = MAT_ENEMY_DARK;
  res.objId = 0;
  res.extra = vec4(0.0);

  if (p.y > 6.8) return res;

  // 1. Deployable Borealis Cryo Prism Wall
  if (uPrismWallPos.w > 0.5) {
    vec3 rel = p - uPrismWallPos.xyz;
    if (dot(rel, rel) < 9.0) {
      vec3 n = normalize(uPrismWallDir.xyz);
      vec3 rgt = normalize(vec3(n.z, 0.0, -n.x));
      vec3 loc = vec3(dot(rel, rgt), rel.y, dot(rel, n));
      float dWall = sdRoundBox(loc, vec3(1.70, 1.30, 0.12), 0.05) + 0.014 * sin(loc.x * 9.0 + loc.y * 5.0);
      if (dWall < res.d) {
        res.d = dWall;
        res.mat = MAT_PRISM_WALL;
        res.objId = 80;
        res.extra = vec4(1.0, uPrismWallDir.w, 0.0, 0.0);
      }
    }
  }

  // 2. Cipher Monoliths
  for (int i = 0; i < MAX_CIPHERS; i++) {
    if (i >= uCipherCount) break;
    if (uCipherMeta[i].z < 0.5) continue;
    vec3 cp = p - uCipherPos[i].xyz;
    float d2 = dot(cp, cp);
    if (d2 > 3.6) continue;

    float elem = uCipherPos[i].w;
    float state = uCipherMeta[i].x;
    float pulse = uCipherMeta[i].y;

    float dBase = sdRoundBox(cp - vec3(0.0, -0.78, 0.0), vec3(0.46, 0.42, 0.46), 0.06);
    vec3 cr = cp - vec3(0.0, 0.25 + sin(uTime * 2.4 + float(i) * 1.6) * 0.10, 0.0);
    cr.xz = rot2(uTime * (0.9 + state * 0.9) + float(i)) * cr.xz;
    float dCrystal = sdOctahedron(cr, 0.52 + pulse * 0.08);
    vec3 hr = cp - vec3(0.0, 0.25, 0.0);
    hr.xy = rot2(0.55) * hr.xy;
    hr.xz = rot2(-uTime * 1.4 + float(i)) * hr.xz;
    float dHalo = sdTorus(hr, vec2(0.70, 0.032));

    if (dBase < res.d) { res.d = dBase; res.mat = MAT_OBSIDIAN; res.objId = 20 + i; res.extra = vec4(elem, state, 0.0, 0.0); }
    if (dHalo < res.d) { res.d = dHalo; res.mat = MAT_GOLD; res.objId = 20 + i; }
    if (dCrystal < res.d) { res.d = dCrystal; res.mat = MAT_CIPHER; res.objId = 25 + i; res.extra = vec4(elem, state, pulse, 0.0); }
  }

  // 3. Arcane Constructs / Enemies
  for (int i = 0; i < MAX_ENEMIES; i++) {
    if (i >= uEnemyCount) break;
    vec4 pr = uEnemyPosRad[i];
    if (pr.w <= 0.01) continue;

    vec3 ep = p - pr.xyz;
    float maxB = pr.w * 1.45;
    if (dot(ep, ep) > maxB * maxB) continue;

    vec4 meta = uEnemyMeta[i];
    int packed = int(meta.x + 0.5);
    int eType = packed & 3;
    int eElem = (packed >> 2) & 3;
    float yaw = meta.y;
    float hitFlash = fract(meta.w);
    bool hasShield = meta.w >= 1.5;

    vec3 lp = ep;
    lp.xz = rot2(-yaw) * lp.xz;

    float dDark = MAX_DIST;
    float dGold = MAX_DIST;
    float dCore = MAX_DIST;

    if (eType == 0) {
      vec3 c1 = lp; c1.xz = rot2(uTime * 1.8 + float(i)) * c1.xz;
      dCore = sdOctahedron(c1, pr.w * 0.56);
      vec3 r1 = lp; r1.xy = rot2(uTime * 2.1 + float(i)) * r1.xy;
      vec3 r2 = lp; r2.yz = rot2(-uTime * 1.7 + float(i) * 2.0) * r2.yz;
      dGold = min(sdTorus(r1, vec2(pr.w * 0.85, 0.055)), sdTorus(r2, vec2(pr.w * 0.68, 0.045)));
      dDark = sdRoundBox(lp - vec3(0.0, 0.0, -pr.w * 0.35), vec3(0.18, 0.32, 0.14), 0.05);
    } else if (eType == 1) {
      dDark = min(sdRoundBox(lp, vec3(0.42, 0.72, 0.28), 0.10), length(lp - vec3(0.0, 0.92, 0.0)) - 0.24);
      if (hasShield) {
        vec3 sp = lp - vec3(0.0, 0.05, 0.62);
        sp.z += sp.x * sp.x * 0.25;
        dDark = min(dDark, sdRoundBox(sp, vec3(0.72, 0.88, 0.08), 0.04));
        dGold = sdRoundBox(sp - vec3(0.0, 0.0, 0.06), vec3(0.14, 0.66, 0.04), 0.02);
      }
      dCore = length(lp - vec3(0.0, 0.14, -0.44)) - 0.30;
    } else if (eType == 2) {
      vec3 sp = lp; sp.y *= 0.52;
      dDark = sdOctahedron(sp, pr.w * 0.52);
      dCore = length(lp - vec3(0.0, 0.18, 0.0)) - pr.w * 0.34;
      vec3 op = lp; op.xz = rot2(uTime * 2.8 + float(i)) * op.xz;
      float ang = atan(op.z, op.x);
      float fa = mod(ang + PI / 3.0, 2.0 * PI / 3.0) - PI / 3.0;
      float rr = length(op.xz);
      vec3 shardP = vec3(rr * cos(fa) - pr.w * 0.88, op.y - sin(uTime * 3.0 + float(i)) * 0.15, rr * sin(fa));
      dCore = min(dCore, sdOctahedron(shardP, 0.22));
      dGold = sdTorus(lp - vec3(0.0, 0.72, 0.0), vec2(0.38, 0.035));
    } else {
      vec3 c1 = lp; c1.xz = rot2(uTime * 1.1) * c1.xz; c1.xy = rot2(uTime * 0.7) * c1.xy;
      dCore = sdOctahedron(c1, pr.w * 0.48);
      vec3 g1 = lp; g1.xy = rot2(uTime * 0.9) * g1.xy;
      vec3 g2 = lp; g2.yz = rot2(-uTime * 1.2) * g2.yz;
      vec3 g3 = lp; g3.xz = rot2(uTime * 0.6) * g3.xz; g3.xy = rot2(0.75) * g3.xy;
      dGold = min(sdTorus(g1, vec2(pr.w * 0.96, 0.085)),
              min(sdTorus(g2, vec2(pr.w * 0.76, 0.075)),
                  sdTorus(g3, vec2(pr.w * 1.12, 0.065))));
      vec3 cp = lp; cp.xz = rot2(-uTime * 0.5) * cp.xz;
      float a = mod(atan(cp.z, cp.x) + PI * 0.25, PI * 0.5) - PI * 0.25;
      float cr = length(cp.xz);
      vec3 pp = vec3(cr * cos(a) - pr.w * 0.65, cp.y, cr * sin(a));
      dDark = sdRoundBox(pp, vec3(0.18, pr.w * 0.65, 0.26), 0.06);
    }

    if (dDark < res.d) { res.d = dDark; res.mat = MAT_ENEMY_DARK; res.objId = 40 + i; res.extra = vec4(float(eElem), hitFlash, hasShield ? 1.0 : 0.0, 0.0); }
    if (dGold < res.d) { res.d = dGold; res.mat = MAT_GOLD; res.objId = 40 + i; res.extra = vec4(float(eElem), hitFlash, 0.0, 0.0); }
    if (dCore < res.d) { res.d = dCore; res.mat = MAT_ENEMY_CORE; res.objId = 55 + i; res.extra = vec4(float(eElem), hitFlash, meta.z, 0.0); }
  }

  // 4. Third-Person Ray-Traced Player Operative
  if (includePlayer && uCameraBlend > 0.08) {
    HitInfo ph = mapPlayerTPS(p);
    res = hitMin(res, ph);
  }

  return res;
}

HitInfo mapScene(vec3 p, bool includePlayer) {
  HitInfo a = mapSanctum(p);
  HitInfo b = mapDynamic(p, includePlayer);
  return hitMin(a, b);
}

vec3 calcNormal(vec3 p, bool includePlayer) {
  const float e = 0.003;
  const vec2 k = vec2(1.0, -1.0);
  return normalize(
    k.xyy * mapScene(p + k.xyy * e, includePlayer).d +
    k.yyx * mapScene(p + k.yyx * e, includePlayer).d +
    k.yxy * mapScene(p + k.yxy * e, includePlayer).d +
    k.xxx * mapScene(p + k.xxx * e, includePlayer).d
  );
}

// ---------------- Fast Ray Marching + Analytical Water Plane ----------------
struct TraceResult {
  bool hit;
  float t;
  vec3 pos;
  int mat;
  int objId;
  vec4 extra;
};

TraceResult traceScene(vec3 ro, vec3 rd, float maxT, int maxSteps, bool includePlayer, bool includeWater) {
  TraceResult tr;
  tr.hit = false;
  tr.t = maxT;
  tr.mat = MAT_SKY;
  tr.objId = 0;
  tr.extra = vec4(0.0);

  // Analytical mirror-pool water intersection (y = -0.05)
  float tWater = MAX_DIST;
  if (includeWater && abs(rd.y) > 1e-4) {
    float tw = (-0.05 - ro.y) / rd.y;
    if (tw > 0.01 && tw < maxT) {
      vec3 wp = ro + rd * tw;
      float wr = length(wp.xz);
      bool inBridge = (abs(wp.x) < 1.66) || (abs(wp.z) < 1.66);
      if (wr > 7.18 && wr < 12.22 && !inBridge) {
        tWater = tw;
      }
    }
  }

  float t = 0.018;
  for (int i = 0; i < 68; i++) {
    if (i >= maxSteps || t >= maxT || t >= tWater) break;
    vec3 p = ro + rd * t;
    if (p.y > 14.4 && rd.y > 0.0) break;
    if (dot(p.xz, p.xz) > 680.0 && dot(p.xz, rd.xz) > 0.0) break;

    HitInfo h = mapScene(p, includePlayer);
    if (h.d < 0.0028 * (1.0 + t * 0.22)) {
      tr.hit = true;
      tr.t = t;
      tr.pos = p;
      tr.mat = h.mat;
      tr.objId = h.objId;
      tr.extra = h.extra;
      return tr;
    }
    t += max(h.d * 0.96, 0.016 + t * 0.004);
  }

  if (tWater < maxT) {
    tr.hit = true;
    tr.t = tWater;
    tr.pos = ro + rd * tWater;
    tr.mat = MAT_WATER;
    tr.objId = 15;
    return tr;
  }

  return tr;
}

// ---------------- Fast Ray-Traced Soft Penumbra Shadows ----------------
float traceSoftShadow(vec3 ro, vec3 rd, float minT, float maxT, float k, bool includePlayer) {
  float res = 1.0;
  float t = minT;
  int maxS = (uQualityTier == 0) ? 12 : 20;
  for (int i = 0; i < 20; i++) {
    if (i >= maxS || t >= maxT) break;
    vec3 p = ro + rd * t;
    if (p.y > 13.8 && rd.y > 0.0) break;
    float h = mapScene(p, includePlayer).d;
    if (h < 0.003) return 0.0;
    res = min(res, clamp(k * h / t, 0.0, 1.0));
    t += clamp(h, (uQualityTier == 0) ? 0.24 : 0.14, 2.0);
  }
  return res * res * (3.0 - 2.0 * res);
}

// ---------------- Fast 3-Tap Ray-Traced Ambient Occlusion ----------------
float calcAO(vec3 pos, vec3 nor, bool includePlayer) {
  float occ = 0.0;
  float d1 = mapScene(pos + 0.08 * nor, includePlayer).d;
  float d2 = mapScene(pos + 0.30 * nor, includePlayer).d;
  float d3 = mapScene(pos + 0.72 * nor, includePlayer).d;
  occ = (0.08 - d1) * 1.1 + (0.30 - d2) * 0.65 + (0.72 - d3) * 0.35;
  return clamp(1.0 - 1.35 * occ, 0.18, 1.0);
}

// ---------------- Microfacet GGX PBR BRDF ----------------
struct Material {
  vec3 albedo;
  float roughness;
  float metallic;
  vec3 emissive;
  vec3 normal;
  float coat;
};

vec3 fresnelSchlick(float cosTheta, vec3 F0) {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

float distributionGGX(vec3 N, vec3 H, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float NdotH = max(dot(N, H), 0.0);
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / max(PI * denom * denom, 1e-4);
}

float geometrySmith(vec3 N, vec3 V, vec3 L, float roughness) {
  float k = (roughness + 1.0);
  k = (k * k) / 8.0;
  float NdotV = max(dot(N, V), 0.001);
  float NdotL = max(dot(N, L), 0.001);
  return (NdotV / (NdotV * (1.0 - k) + k)) * (NdotL / (NdotL * (1.0 - k) + k));
}

vec3 evalPBR(vec3 N, vec3 V, vec3 L, vec3 radiance, Material m) {
  float NdotL = max(dot(N, L), 0.0);
  if (NdotL <= 0.0) return vec3(0.0);

  vec3 H = normalize(V + L);
  vec3 F0 = mix(vec3(0.04), m.albedo, m.metallic);
  vec3 F = fresnelSchlick(max(dot(H, V), 0.0), F0);
  float D = distributionGGX(N, H, max(m.roughness, 0.04));
  float G = geometrySmith(N, V, L, max(m.roughness, 0.04));

  vec3 spec = (D * G * F) / max(4.0 * max(dot(N, V), 0.001) * NdotL, 0.001);
  vec3 kD = (1.0 - F) * (1.0 - m.metallic);
  vec3 diffuse = kD * m.albedo / PI;

  if (m.coat > 0.01) {
    float Dc = distributionGGX(N, H, 0.06);
    float Fc = 0.04 + 0.96 * pow(clamp(1.0 - max(dot(H, V), 0.0), 0.0, 1.0), 5.0);
    spec += vec3(Dc * Fc * 0.25 * m.coat);
  }

  return (diffuse + spec) * radiance * NdotL;
}

// ---------------- Water Normal & Underwater Caustics ----------------
vec3 evalWaterNormal(vec3 p) {
  float t = uTime * (1.0 - uTimeDilation * 0.72);
  vec2 uv = p.xz;
  float gx =
    cos(uv.x * 2.8 + t * 1.9) * 0.039 +
    cos((uv.x + uv.y) * 4.5 + t * 2.7) * 0.036 +
    cos((uv.x - uv.y * 1.3) * 6.2 - t * 3.1) * 0.031;
  float gz =
    cos(uv.y * 3.4 - t * 2.2) * 0.041 +
    cos((uv.x + uv.y) * 4.5 + t * 2.7) * 0.036 -
    cos((uv.x - uv.y * 1.3) * 6.2 - t * 3.1) * 0.040;

  float dp = length(uv - uPlayerPos.xz);
  float wake = exp(-dp * 1.6) * sin(dp * 12.0 - t * 7.5) * 0.025 * clamp(uPlayerPose.z * 0.2 + 0.2, 0.0, 1.0);
  return normalize(vec3(-gx + wake, 1.0, -gz + wake));
}

float evalCaustics(vec2 p, float t) {
  vec2 uv1 = p * 0.75 + vec2(t * 0.16, -t * 0.12);
  vec2 uv2 = p * 1.05 + vec2(-t * 0.14, t * 0.18);
  float n1 = sin(uv1.x * 3.1 + sin(uv1.y * 2.7 + t)) * cos(uv1.y * 3.3 + cos(uv1.x * 2.5 - t));
  float n2 = sin(uv2.x * 3.7 - cos(uv2.y * 3.1 + t * 1.2)) * cos(uv2.y * 2.9 + sin(uv2.x * 3.4));
  return pow(clamp(1.0 - abs(n1 + n2) * 0.68, 0.0, 1.0), 4.2);
}

// ---------------- Procedural PBR Material Evaluation ----------------
Material evalMaterial(vec3 p, vec3 N, int matId, vec4 extra, AtmoParams atmo, bool highDetail) {
  Material m;
  m.albedo = vec3(0.5);
  m.roughness = 0.4;
  m.metallic = 0.0;
  m.emissive = vec3(0.0);
  m.normal = N;
  m.coat = 0.0;

  if (matId == MAT_MARBLE) {
    float warp = highDetail ? fbm3Fast(p * 0.65) : noise3(p * 0.65);
    float vein = abs(sin((p.x * 0.9 + p.z * 0.7 + p.y * 0.45) * 1.8 + warp * 5.0));
    float fineVein = pow(1.0 - smoothstep(0.0, 0.22, vein), 2.0);
    float goldStreak = pow(1.0 - smoothstep(0.0, 0.08, abs(vein - 0.12)), 2.0);
    vec3 baseIvory = vec3(0.76, 0.71, 0.63);
    m.albedo = mix(baseIvory, vec3(0.20, 0.19, 0.18), fineVein * 0.62);
    m.albedo = mix(m.albedo, vec3(0.62, 0.45, 0.22), goldStreak * 0.48);

    vec2 tile = abs(fract(p.xz * 0.5 + 0.5) - 0.5);
    float seam = 1.0 - smoothstep(0.472, 0.495, max(tile.x, tile.y));
    float ySeam = 1.0 - smoothstep(0.468, 0.495, abs(fract(p.y * 0.45) - 0.5));
    float joint = mix(ySeam, seam, abs(N.y));
    m.albedo *= (0.76 + 0.24 * joint);
    m.roughness = mix(0.22, 0.44, fineVein * 0.4 + (1.0 - joint) * 0.5);
    m.coat = 0.22 * joint;

    if (highDetail) {
      float b = (noise3(p * 11.0) - 0.5) * 0.036;
      m.normal = normalize(N + vec3(b, 0.0, -b) * (1.0 - abs(N.y) * 0.5));
    }
  } else if (matId == MAT_OBSIDIAN) {
    vec2 uv = p.xz * 0.55;
    vec2 grid = abs(fract(uv) - 0.5);
    float grout = smoothstep(0.462, 0.495, max(grid.x, grid.y));
    float grain = highDetail ? fbm2(p.xz * 2.2) : 0.45;

    vec3 dryStone = mix(vec3(0.028, 0.036, 0.048), vec3(0.072, 0.086, 0.105), grain);
    dryStone *= (1.0 - grout * 0.60);

    float puddleNoise = fbm2(p.xz * 0.22 + vec2(3.1, -1.7));
    float wetness = smoothstep(0.48 - atmo.wetBoost, 0.62 - atmo.wetBoost, puddleNoise) * smoothstep(0.7, 0.95, N.y);

    m.albedo = mix(dryStone, dryStone * 0.38, wetness);
    m.roughness = mix(0.36 + grout * 0.35 + grain * 0.10, 0.020, wetness);
    m.metallic = mix(0.08, 0.22, wetness);
    m.coat = wetness * 0.92;

    // Gold arcane energy channels etched into the obsidian plaza
    float r = length(p.xz);
    float runeRing = smoothstep(0.065, 0.01, abs(r - 13.8)) + smoothstep(0.065, 0.01, abs(r - 17.0));
    float runeRay = smoothstep(0.065, 0.01, min(abs(p.x), abs(p.z))) * step(12.2, r) * step(r, 17.5);
    float inlay = clamp(runeRing + runeRay, 0.0, 1.0) * smoothstep(0.85, 0.98, N.y);
    if (inlay > 0.01) {
      m.albedo = mix(m.albedo, vec3(0.92, 0.68, 0.24), inlay);
      m.metallic = mix(m.metallic, 0.95, inlay);
      m.roughness = mix(m.roughness, 0.12, inlay);
      float flow = 0.55 + 0.45 * sin(r * 1.4 - uTime * 2.2);
      m.emissive += vec3(0.92, 0.58, 0.16) * inlay * flow * (uAtmosphere == 1 ? 0.85 : 0.38);
    }
  } else if (matId == MAT_GOLD) {
    float brush = highDetail ? noise2(p.xz * 18.0 + p.y * 5.0) : 0.5;
    m.albedo = mix(vec3(0.84, 0.60, 0.22), vec3(0.98, 0.78, 0.38), brush * 0.6);
    m.metallic = 0.96;
    m.roughness = 0.13 + brush * 0.08;
    m.coat = 0.3;
  } else if (matId == MAT_MIRROR) {
    m.albedo = vec3(0.90, 0.93, 0.96);
    m.metallic = 0.99;
    m.roughness = 0.012;
    m.coat = 1.0;
  } else if (matId == MAT_PRISM_WALL) {
    m.albedo = vec3(0.32, 0.84, 0.98);
    m.metallic = 0.12;
    m.roughness = 0.05;
    m.emissive = vec3(0.10, 0.48, 0.72) * (0.35 + 0.22 * sin(uTime * 5.0 + p.y * 4.0));
    m.coat = 0.95;
  } else if (matId == MAT_ENEMY_DARK) {
    int elem = int(extra.x + 0.5);
    vec3 ec = elementColor(elem);
    m.albedo = vec3(0.05, 0.062, 0.082);
    m.metallic = 0.82;
    m.roughness = 0.17;
    float trim = smoothstep(0.86, 0.98, abs(sin(p.y * 14.0)));
    m.emissive = ec * trim * 0.42 + vec3(1.4, 1.1, 0.8) * extra.y;
  } else if (matId == MAT_ENEMY_CORE) {
    int elem = int(extra.x + 0.5);
    vec3 ec = elementColor(elem);
    m.albedo = ec;
    m.metallic = 0.22;
    m.roughness = 0.06;
    float pulse = 0.85 + 0.25 * sin(uTime * 6.0);
    m.emissive = ec * pulse * (0.95 + extra.y * 1.6);
    m.coat = 1.0;
  } else if (matId == MAT_CIPHER) {
    int elem = int(extra.x + 0.5);
    float state = extra.y;
    vec3 ec = elementColor(elem);
    if (state > 2.5) ec = vec3(1.0, 0.16, 0.10);
    float glow = (state > 0.5 && state < 1.5) ? 1.55 : (state >= 1.5 && state < 2.5 ? 1.05 : 0.48);
    m.albedo = ec * 0.82;
    m.metallic = 0.25;
    m.roughness = 0.06;
    m.emissive = ec * (glow + extra.z * 0.85);
    m.coat = 1.0;
  } else if (matId == MAT_PLAYER_ARM) {
    float trim = extra.z;
    m.albedo = mix(vec3(0.07, 0.085, 0.11), vec3(0.94, 0.72, 0.30), trim);
    m.metallic = mix(0.75, 0.96, trim);
    m.roughness = mix(0.20, 0.12, trim);
    m.coat = 0.4;
  } else if (matId == MAT_PLAYER_CLK) {
    m.albedo = vec3(0.09, 0.11, 0.14);
    m.metallic = 0.10;
    m.roughness = 0.62;
  } else if (matId == MAT_PLAYER_VIS) {
    int wid = int(extra.x + 0.5);
    vec3 ec = elementColor(wid);
    m.albedo = vec3(1.0);
    m.roughness = 0.05;
    m.emissive = mix(vec3(1.0, 0.25, 0.15), ec, clamp(extra.y, 0.2, 1.0)) * 1.65;
  } else if (matId == MAT_GUN_BODY) {
    float br = noise2(p.xz * 36.0 + p.y * 18.0);
    m.albedo = mix(vec3(0.048, 0.058, 0.075), vec3(0.105, 0.122, 0.148), br);
    m.metallic = 0.88;
    m.roughness = 0.16 + br * 0.08;
    m.coat = 0.40;
  } else if (matId == MAT_GUN_GOLD) {
    m.albedo = vec3(0.95, 0.72, 0.30);
    m.metallic = 0.97;
    m.roughness = 0.11;
    m.coat = 0.42;
  } else if (matId == MAT_GUN_CORE) {
    int wid = int(extra.x + 0.5);
    vec3 ec = elementColor(wid);
    m.albedo = ec;
    m.metallic = 0.18;
    m.roughness = 0.04;
    m.emissive = ec * (1.35 + uPlayerFX.y * 2.4);
    m.coat = 1.0;
  } else if (matId == MAT_BRAZIER) {
    float flk = 0.85 + 0.25 * sin(uTime * 11.0 + p.x * 3.0) * cos(uTime * 7.3 + p.z * 2.0);
    m.albedo = vec3(1.0, 0.52, 0.14);
    m.roughness = 0.2;
    m.emissive = vec3(1.0, 0.44, 0.12) * 2.4 * flk;
  }

  // Synaptic Pulse 3D Wavefront scanlines across all architecture
  if (uPulseIntensity > 0.01 && matId != MAT_GUN_BODY && matId != MAT_GUN_GOLD && matId != MAT_GUN_CORE) {
    float dPulse = abs(length(p - uPulseOrigin) - uPulseRadius);
    float ring = smoothstep(1.35, 0.0, dPulse) * uPulseIntensity;
    if (ring > 0.005) {
      vec3 g = abs(fract(p * 0.85) - 0.5);
      float wire = smoothstep(0.45, 0.495, max(g.x, max(g.y, g.z)));
      vec3 scanCol = mix(vec3(0.25, 0.85, 1.0), vec3(1.0, 0.78, 0.32), wire);
      m.emissive += scanCol * ring * (0.65 + 2.2 * wire);
    }
  }

  return m;
}

// ---------------- Direct Lighting + Dynamic Arcane Point Lights + Sky GI ----------------
vec3 shadeSurface(vec3 p, vec3 N, vec3 V, Material m, AtmoParams atmo, bool includePlayer, bool doShadow, float jitter) {
  vec3 sunDir = atmo.sunDir;
  float shadow = 1.0;
  if (doShadow && dot(N, sunDir) > 0.0) {
    vec3 tangent = normalize(cross(sunDir, vec3(0.0, 1.0, 0.01)));
    vec3 bitan = cross(sunDir, tangent);
    float a = jitter * 6.2831853;
    vec3 jSun = normalize(sunDir + (tangent * cos(a) + bitan * sin(a)) * 0.014);
    shadow = traceSoftShadow(p + N * 0.035, jSun, 0.08, 30.0, 12.0, includePlayer);
  }
  vec3 direct = evalPBR(N, V, sunDir, atmo.sunColor * shadow, m);

  for (int i = 0; i < MAX_LIGHTS; i++) {
    if (i >= uLightCount) break;
    vec4 lp = uLightPos[i];
    vec4 lc = uLightColor[i];
    if (lc.w <= 0.01) continue;
    vec3 toL = lp.xyz - p;
    float d2 = dot(toL, toL);
    float maxR = lp.w;
    if (d2 > maxR * maxR) continue;
    float d = sqrt(d2);
    vec3 L = toL / max(d, 0.001);
    float atten = clamp(1.0 - d / maxR, 0.0, 1.0);
    atten = (atten * atten) / (1.0 + 0.16 * d2);
    direct += evalPBR(N, V, L, lc.rgb * lc.w * atten, m);
  }

  float ao = doShadow ? calcAO(p, N, includePlayer) : 0.85;
  float skyVis = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
  float floorBounce = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0) * smoothstep(22.0, 5.0, length(p.xz));
  vec3 giIrradiance = mix(atmo.ambientTint * 0.55, atmo.skyHorizon * 0.26 + atmo.skyZenith * 0.36, skyVis);
  giIrradiance += atmo.sunColor * 0.042 * floorBounce;

  vec3 F0 = mix(vec3(0.04), m.albedo, m.metallic);
  vec3 F = fresnelSchlick(max(dot(N, V), 0.0), F0);
  vec3 kD = (1.0 - F) * (1.0 - m.metallic);
  vec3 ambient = (kD * m.albedo * giIrradiance + F * giIrradiance * (1.0 - m.roughness * 0.65) * 0.48) * ao;

  return direct + ambient + m.emissive;
}

// ---------------- Sculpted Cinematic Volumetric God Rays ----------------
vec3 evalVolumetrics(vec3 ro, vec3 rd, float maxT, AtmoParams atmo, float jitter) {
  if (uVolumetrics == 0) return vec3(0.0);
  float distLimit = min(maxT, 34.0);
  int steps = (uQualityTier == 0) ? 6 : 10;
  float stepLen = distLimit / float(steps);

  float cosTheta = dot(rd, atmo.sunDir);
  float g = 0.72;
  float phase = (1.0 - g * g) / (4.0 * PI * pow(max(1.0 + g * g - 2.0 * g * cosTheta, 0.06), 1.5));

  vec3 accum = vec3(0.0);
  float t = stepLen * jitter;
  for (int i = 0; i < 10; i++) {
    if (i >= steps) break;
    vec3 p = ro + rd * t;
    float vis = 0.0;
    if (p.y < 12.0) {
      float tRoof = (11.6 - p.y) / max(atmo.sunDir.y, 0.08);
      vec2 oculusHit = p.xz + atmo.sunDir.xz * tRoof;
      float oculusVis = 1.0 - smoothstep(9.6, 11.2, length(oculusHit));
      vis = oculusVis;
      // Carve crisp sunlit architectural beams behind the 8 fluted columns!
      if (vis > 0.02) {
        vec2 cp = p.xz + atmo.sunDir.xz * 1.4;
        float r = length(cp);
        if (r > 11.8 && r < 15.8) {
          float ang = mod(atan(cp.y, cp.x), PI * 0.25) - PI * 0.125;
          float dCol = length(vec2(r * cos(ang) - 13.8, r * sin(ang))) - 0.88;
          vis *= smoothstep(-0.08, 0.55, dCol);
        }
      }
    }

    float heightFade = exp(-max(p.y, 0.0) * 0.09);
    // Physically subtle atmospheric scattering (~0.08–0.28 HDR contribution, never milky whiteout!)
    accum += atmo.sunColor * vis * (0.0014 + 0.0085 * phase) * heightFade * stepLen;
    t += stepLen;
  }

  return clamp(accum * (uAtmosphere == 1 ? 0.45 : 0.78), vec3(0.0), vec3(0.32));
}

// ---------------- Analytical 3D Ray-Traced Energy Beams & Magic Orbs ----------------
float distRayToSegment(vec3 ro, vec3 rd, vec3 a, vec3 b, out float segT, out float rayT) {
  vec3 u = rd;
  vec3 v = b - a;
  vec3 w = ro - a;
  float aDot = dot(u, u);
  float bDot = dot(u, v);
  float cDot = dot(v, v);
  float dDot = dot(u, w);
  float eDot = dot(v, w);
  float D = aDot * cDot - bDot * bDot;
  float tc;
  if (D < 1e-6) {
    tc = (bDot > cDot ? dDot / bDot : eDot / max(cDot, 1e-6));
  } else {
    tc = (aDot * eDot - bDot * dDot) / D;
  }
  tc = clamp(tc, 0.0, 1.0);
  float sc = max(dot(a + v * tc - ro, u), 0.0);
  segT = tc;
  rayT = sc;
  return length((ro + u * sc) - (a + v * tc));
}

vec3 evalMagicVFX(vec3 ro, vec3 rd, float maxT) {
  vec3 glow = vec3(0.0);

  for (int i = 0; i < MAX_BEAMS; i++) {
    if (i >= uBeamCount) break;
    if (uBeamColor[i].w < 0.5) continue;
    float segT, rayT;
    float d = distRayToSegment(ro, rd, uBeamStart[i].xyz, uBeamEnd[i].xyz, segT, rayT);
    if (rayT < maxT && rayT > 0.05) {
      float rad = uBeamStart[i].w;
      float core = exp(-d * d / max(rad * rad, 1e-5));
      float halo = exp(-d / max(rad * 4.5, 0.02)) * 0.45;
      glow += (vec3(1.0, 0.98, 0.94) * core * 1.8 + uBeamColor[i].rgb * (core + halo)) * uBeamEnd[i].w;
    }
  }

  for (int i = 0; i < MAX_ORBS; i++) {
    if (i >= uOrbCount) break;
    vec4 op = uOrbPos[i];
    vec4 oc = uOrbColor[i];
    if (op.w <= 0.001 || oc.w <= 0.001) continue;
    vec3 toO = op.xyz - ro;
    float proj = dot(toO, rd);
    if (proj < 0.05 || proj > maxT) continue;
    float d = length(toO - rd * proj);
    float r = op.w;
    if (d < r * 6.5) {
      float core = exp(-(d * d) / max(r * r * 0.45, 1e-5));
      float halo = exp(-d / max(r * 1.4, 0.02)) * 0.55;
      glow += (vec3(1.0, 0.97, 0.90) * core * 1.6 + oc.rgb * (core + halo)) * oc.w;
    }
  }

  for (int i = 0; i < MAX_CIPHERS; i++) {
    if (i >= uCipherCount) break;
    if (uCipherMeta[i].z < 0.5) continue;
    float state = uCipherMeta[i].x;
    if (state < 0.5) continue;
    vec3 baseP = uCipherPos[i].xyz + vec3(0.0, 0.65, 0.0);
    vec3 topP = baseP + vec3(0.0, 9.5, 0.0);
    float segT, rayT;
    float d = distRayToSegment(ro, rd, baseP, topP, segT, rayT);
    if (rayT < maxT && rayT > 0.2) {
      vec3 ec = (state > 2.5) ? vec3(1.0, 0.16, 0.12) : elementColor(int(uCipherPos[i].w + 0.5));
      float bStrength = (state < 1.5) ? 0.95 : (state < 2.5 ? 0.35 : 0.9);
      float beam = exp(-d * 3.8) * (1.0 - segT * 0.85) * bStrength;
      glow += ec * beam;
    }
  }

  return glow;
}

// ---------------- First-Person Ray-Traced Magic Gun & Arcane Gauntlet ----------------
HitInfo mapFPSWeapon(vec3 p) {
  HitInfo res;
  res.d = MAX_DIST;
  res.mat = MAT_GUN_BODY;
  res.objId = 100;
  res.extra = vec4(uPlayerWeapon.x, 0.0, 0.0, 0.0);

  int wid = int(uPlayerWeapon.x + 0.5);
  float recoil = uPlayerWeapon.y;
  float ads = uPlayerWeapon.z;
  float swapDip = uPlayerWeapon.w;
  float spin = uPlayerFX.x;
  float speed = clamp(uPlayerPose.z / 7.5, 0.0, 1.0);
  float gait = uPlayerPose.w;

  float bobX = cos(gait) * 0.011 * speed * (1.0 - ads * 0.72);
  float bobY = abs(sin(gait)) * 0.013 * speed * (1.0 - ads * 0.72) + sin(uTime * 2.1) * 0.0025;
  vec3 anchor = mix(vec3(0.175, -0.175, 0.50), vec3(0.0, -0.145, 0.44), ads);
  anchor += vec3(bobX, bobY - swapDip * 0.32, -recoil * 0.065);

  vec3 q = p - anchor;
  q.yz = rot2(recoil * 0.16 - swapDip * 0.45) * q.yz;
  q.xz = rot2(-0.04 * (1.0 - ads)) * q.xz;

  float bDist = length(q - vec3(0.0, 0.0, 0.15));
  if (bDist > 0.72) {
    res.d = bDist - 0.68;
    return res;
  }

  float dBody = MAX_DIST;
  float dGold = MAX_DIST;
  float dCore = MAX_DIST;

  float dGrip = sdRoundBox(q - vec3(0.0, -0.09, -0.14), vec3(0.032, 0.075, 0.045), 0.014);
  float dHand = sdCapsule(q, vec3(0.02, -0.14, -0.18), vec3(0.11, -0.28, -0.44), 0.052);
  dBody = min(dGrip, dHand);
  dGold = sdTorus((q - vec3(0.04, -0.17, -0.24)).xzy, vec2(0.056, 0.009));

  if (wid == 0) {
    // [1] HELIOS LANCE
    float dRailL = sdRoundBox(q - vec3(-0.042, 0.015, 0.22), vec3(0.015, 0.022, 0.28), 0.006);
    float dRailR = sdRoundBox(q - vec3( 0.042, 0.015, 0.22), vec3(0.015, 0.022, 0.28), 0.006);
    float dRec   = sdRoundBox(q - vec3(0.0, -0.015, -0.04), vec3(0.052, 0.048, 0.14), 0.012);
    dBody = min(dBody, min(dRec, min(dRailL, dRailR)));

    vec3 rp = q - vec3(0.0, 0.018, 0.34);
    rp.xy = rot2(spin + uTime * 2.4) * rp.xy;
    dGold = min(dGold, min(sdTorus(rp.xzy, vec2(0.058, 0.008)), sdTorus((q - vec3(0.0, 0.068, -0.02)).xzy, vec2(0.032, 0.0045))));

    vec3 cp = q - vec3(0.0, 0.018, 0.14);
    cp.xy = rot2(uTime * 3.0) * cp.xy;
    cp.xz = rot2(uTime * 2.2) * cp.xz;
    dCore = min(sdOctahedron(cp, 0.032 + uPlayerFX.y * 0.012),
                sdCapsule(q, vec3(0.0, 0.018, 0.16), vec3(0.0, 0.018, 0.44), 0.007 + uPlayerFX.y * 0.007));
  } else if (wid == 1) {
    // [2] BOREALIS SHARDCASTER
    float dChassis = sdRoundBox(q - vec3(0.0, -0.01, 0.10), vec3(0.068, 0.052, 0.26), 0.014);
    float dBoreL = sdCylinder((q - vec3(-0.038, 0.012, 0.28)).xzy, 0.024, 0.16);
    float dBoreR = sdCylinder((q - vec3( 0.038, 0.012, 0.28)).xzy, 0.024, 0.16);
    dBody = min(dBody, min(dChassis, min(dBoreL, dBoreR)));
    dGold = min(dGold, sdRoundBox(q - vec3(0.0, -0.048, 0.22), vec3(0.072, 0.014, 0.12), 0.005));

    vec3 c1 = q - vec3(0.0, 0.065, 0.06); c1.yz = rot2(-0.35) * c1.yz;
    vec3 c2 = q - vec3(-0.032, 0.056, 0.18); c2.xy = rot2(0.35) * c2.xy;
    vec3 c3 = q - vec3( 0.032, 0.056, 0.18); c3.xy = rot2(-0.35) * c3.xy;
    dCore = min(sdOctahedron(c1 * vec3(1.5, 0.65, 1.5), 0.046),
            min(sdOctahedron(c2 * vec3(1.6, 0.7, 1.6), 0.038),
                sdOctahedron(c3 * vec3(1.6, 0.7, 1.6), 0.038)));
  } else if (wid == 2) {
    // [3] AEON-VI CHRONO REVOLVER
    float dBarrel = sdRoundBox(q - vec3(0.0, 0.028, 0.24), vec3(0.022, 0.028, 0.24), 0.007);
    float dFrame  = sdRoundBox(q - vec3(0.0, -0.015, -0.02), vec3(0.028, 0.048, 0.12), 0.010);
    dBody = min(dBody, min(dBarrel, dFrame));

    vec3 cy = q - vec3(0.0, 0.008, 0.05);
    cy.xy = rot2(spin) * cy.xy;
    float flute = 0.006 * cos(6.0 * atan(cy.y, cy.x));
    float dCyl = sdCylinder(cy.xzy, 0.044 + flute, 0.052);
    float dRib = sdRoundBox(q - vec3(0.0, 0.058, 0.22), vec3(0.011, 0.007, 0.20), 0.003);
    dGold = min(dGold, min(dCyl, dRib));

    dCore = min(sdCapsule(q, vec3(0.0, 0.028, 0.12), vec3(0.0, 0.028, 0.44), 0.010),
                sdCylinder(cy.xzy, 0.018, 0.056));
  } else {
    // [4] AETHER VORTEX GRIMOIRE-CANNON
    float dShroudL = sdRoundBox(q - vec3(-0.068, -0.01, 0.14), vec3(0.020, 0.044, 0.22), 0.009);
    float dShroudR = sdRoundBox(q - vec3( 0.068, -0.01, 0.14), vec3(0.020, 0.044, 0.22), 0.009);
    float dBase    = sdRoundBox(q - vec3(0.0, -0.055, 0.05), vec3(0.072, 0.024, 0.18), 0.010);
    dBody = min(dBody, min(dBase, min(dShroudL, dShroudR)));

    vec3 sp = q - vec3(0.0, 0.022, 0.20);
    vec3 r1 = sp; r1.xy = rot2(uTime * 3.2) * r1.xy; r1.yz = rot2(0.75) * r1.yz;
    vec3 r2 = sp; r2.xz = rot2(-uTime * 2.6) * r2.xz; r2.xy = rot2(-0.65) * r2.xy;
    dGold = min(dGold, min(sdTorus(r1, vec2(0.062, 0.007)), sdTorus(r2, vec2(0.048, 0.006))));
    dCore = length(sp) - (0.032 + 0.005 * sin(uTime * 8.0) + uPlayerFX.y * 0.014);
  }

  res.d = dBody;
  res.mat = MAT_GUN_BODY;
  if (dGold < res.d) { res.d = dGold; res.mat = MAT_GUN_GOLD; }
  if (dCore < res.d) { res.d = dCore; res.mat = MAT_GUN_CORE; res.extra.x = uPlayerWeapon.x; }
  return res;
}

vec3 calcFPSNormal(vec3 p) {
  const float e = 0.0014;
  const vec2 k = vec2(1.0, -1.0);
  return normalize(
    k.xyy * mapFPSWeapon(p + k.xyy * e).d +
    k.yyx * mapFPSWeapon(p + k.yyx * e).d +
    k.yxy * mapFPSWeapon(p + k.yxy * e).d +
    k.xxx * mapFPSWeapon(p + k.xxx * e).d
  );
}

// ---------------- Main Real-Time Ray-Tracing Entry Point ----------------
void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  float jitter = ign(gl_FragCoord.xy, uFrameIndex);
  vec2 subJit = (hash22(gl_FragCoord.xy + float(uFrameIndex & 31) * 19.7) - 0.5) / uResolution;
  vec2 jNdc = ndc + subJit * 1.05;

  vec3 rd = normalize(
    uCamForward +
    uCamRight * (jNdc.x * uAspect * uTanHalfFov) +
    uCamUp * (jNdc.y * uTanHalfFov)
  );
  vec3 ro = uCamPos;

  AtmoParams atmo = getAtmosphere();
  bool includePlayer = (uCameraBlend > 0.08);

  vec3 finalColor = vec3(0.0);
  vec3 debugRefl = vec3(0.0);
  vec3 debugDirect = vec3(0.0);
  vec3 outNormal = -rd;
  float outDepth = MAX_DIST;
  int outObjId = 0;

  // 1. Check First-Person Ray-Traced Magic Gun FIRST (screen-space early-out skips world ray!)
  bool hitFPS = false;
  if (uCameraBlend < 0.22 && uPlayerWeapon.w < 1.45 && ndc.y < 0.42 && ndc.x > -0.52) {
    vec3 rdLocal = normalize(vec3(jNdc.x * uAspect * uTanHalfFov, jNdc.y * uTanHalfFov, 1.0));
    float t = 0.12;
    for (int i = 0; i < 38; i++) {
      vec3 lp = rdLocal * t;
      HitInfo fh = mapFPSWeapon(lp);
      if (fh.d < 0.0014) {
        hitFPS = true;
        vec3 nl = calcFPSNormal(lp);
        vec3 fpsWorldNormal = normalize(uCamRight * nl.x + uCamUp * nl.y + uCamForward * nl.z);
        vec3 worldP = ro + rd * t;
        Material gm = evalMaterial(lp * 4.0, fpsWorldNormal, fh.mat, fh.extra, atmo, true);
        vec3 direct = shadeSurface(worldP, gm.normal, -rd, gm, atmo, false, false, jitter);

        // Real-time environment reflection ray cast from gun surface into the Sanctum!
        vec3 reflDir = reflect(rd, gm.normal);
        TraceResult reflHit = traceScene(worldP + reflDir * 0.18, reflDir, 32.0, 26, false, false);
        vec3 reflCol;
        if (reflHit.hit) {
          vec3 rn = calcNormal(reflHit.pos, false);
          Material rm = evalMaterial(reflHit.pos, rn, reflHit.mat, reflHit.extra, atmo, false);
          reflCol = shadeSurface(reflHit.pos, rm.normal, -reflDir, rm, atmo, false, false, jitter);
        } else {
          reflCol = evalSky(reflDir, atmo);
        }

        vec3 F0 = mix(vec3(0.04), gm.albedo, gm.metallic);
        vec3 F = fresnelSchlick(max(dot(gm.normal, -rd), 0.0), F0);
        vec3 reflWeight = F * (1.0 - gm.roughness * 0.72);

        if (uPlayerFX.y > 0.01) {
          vec3 ec = elementColor(int(uPlayerWeapon.x + 0.5));
          direct += ec * uPlayerFX.y * 1.45 * (0.4 + 0.6 * max(dot(gm.normal, uCamForward), 0.0));
        }

        finalColor = direct + reflCol * reflWeight;
        debugRefl = reflCol * reflWeight;
        debugDirect = direct;
        outNormal = gm.normal;
        outDepth = t * 0.15;
        outObjId = 100;
        break;
      }
      t += max(fh.d * 0.90, 0.008);
      if (t > 1.12) break;
    }
  }

  // 2. Primary World Ray Trace (skipped cleanly if FPS gun occluded pixel!)
  if (!hitFPS) {
    int primSteps = (uQualityTier == 0) ? 44 : 66;
    int refl0Steps = (uQualityTier == 0) ? 20 : 36;
    int refl1Steps = (uQualityTier == 0) ? 14 : 22;
    TraceResult primary = traceScene(ro, rd, MAX_DIST, primSteps, includePlayer, true);

    if (!primary.hit) {
      finalColor = evalSky(rd, atmo);
      vec3 vol = evalVolumetrics(ro, rd, 38.0, atmo, jitter);
      vec3 vfx = evalMagicVFX(ro, rd, MAX_DIST);
      finalColor += vol + vfx;
      debugDirect = finalColor;
      outNormal = -rd;
      outDepth = MAX_DIST;
      outObjId = 0;
    } else {
      vec3 p = primary.pos;
      vec3 N = (primary.mat == MAT_WATER) ? evalWaterNormal(p) : calcNormal(p, includePlayer);
      vec3 V = -rd;
      outNormal = N;
      outDepth = primary.t;
      outObjId = primary.objId;

      if (primary.mat == MAT_WATER) {
        // -------- CRYSTAL-CLEAR RAY-TRACED REFLECTING MIRROR POOL WATER --------
        float NdotV = max(dot(N, V), 0.001);
        float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 5.0);

        vec3 reflDir = reflect(rd, N);
        if (reflDir.y < 0.01) reflDir.y = 0.01;
        reflDir = normalize(reflDir);
        TraceResult rh = traceScene(p + vec3(0.0, 0.05, 0.0), reflDir, 46.0, refl0Steps, includePlayer, false);
        vec3 reflCol;
        if (rh.hit) {
          vec3 rn = calcNormal(rh.pos, includePlayer);
          Material rm = evalMaterial(rh.pos, rn, rh.mat, rh.extra, atmo, false);
          reflCol = shadeSurface(rh.pos, rm.normal, -reflDir, rm, atmo, includePlayer, false, jitter);
          reflCol += evalMagicVFX(p + vec3(0.0, 0.05, 0.0), reflDir, rh.t);
        } else {
          reflCol = evalSky(reflDir, atmo);
          reflCol += evalMagicVFX(p + vec3(0.0, 0.05, 0.0), reflDir, 46.0);
        }
        vec3 H = normalize(V + atmo.sunDir);
        reflCol += atmo.sunColor * pow(max(dot(N, H), 0.0), 280.0) * 6.0;

        // Refracted underwater ray + animated caustic light network + Beer-Lambert absorption
        vec3 refrDir = refract(rd, N, 1.0 / 1.333);
        float tBottom = (-0.52 - p.y) / min(refrDir.y, -0.05);
        vec3 botPos = p + refrDir * clamp(tBottom, 0.0, 4.0);
        float chk = mod(floor(botPos.x) + floor(botPos.z), 2.0);
        vec3 botAlbedo = mix(vec3(0.24, 0.30, 0.33), vec3(0.56, 0.58, 0.54), chk);
        float caust = evalCaustics(botPos.xz, uTime * (1.0 - uTimeDilation * 0.7));
        vec3 refrCol = botAlbedo * (atmo.ambientTint * 0.8 + atmo.sunColor * (0.28 + caust * 1.45));
        refrCol *= exp(-clamp(tBottom, 0.1, 3.0) * vec3(0.48, 0.20, 0.16));

        float rMix = clamp(fresnel * 1.15 + 0.10, 0.0, 0.98);
        finalColor = mix(refrCol, reflCol, rMix);
        debugRefl = reflCol * rMix;
        debugDirect = refrCol;
      } else if (primary.mat == MAT_PRISM_WALL) {
        // -------- RAY-TRACED REFRACTIVE CRYO PRISM WALL --------
        Material m = evalMaterial(p, N, primary.mat, primary.extra, atmo, true);
        float NdotV = max(dot(N, V), 0.001);
        float fresnel = 0.06 + 0.94 * pow(1.0 - NdotV, 4.0);

        vec3 refrDir = normalize(refract(rd, N, 1.0 / 1.44));
        TraceResult bg = traceScene(p + rd * 0.34, refrDir, 48.0, refl0Steps, includePlayer, true);
        vec3 bgCol;
        if (bg.hit) {
          vec3 bgn = (bg.mat == MAT_WATER) ? evalWaterNormal(bg.pos) : calcNormal(bg.pos, includePlayer);
          Material bgm = evalMaterial(bg.pos, bgn, bg.mat, bg.extra, atmo, false);
          bgCol = shadeSurface(bg.pos, bgm.normal, -refrDir, bgm, atmo, includePlayer, false, jitter);
        } else {
          bgCol = evalSky(refrDir, atmo);
        }

        vec3 reflDir = reflect(rd, N);
        vec3 reflCol = evalSky(reflDir, atmo);
        vec3 direct = shadeSurface(p, N, V, m, atmo, includePlayer, false, jitter);

        finalColor = mix(bgCol * vec3(0.72, 0.94, 1.08), reflCol, fresnel * 0.65) + m.emissive * 0.7 + direct * 0.35;
        debugRefl = reflCol * fresnel;
        debugDirect = direct;
      } else {
        // -------- OPAQUE / METALLIC / POLISHED PBR SURFACE + MULTI-BOUNCE RT REFLECTIONS --------
        Material m = evalMaterial(p, N, primary.mat, primary.extra, atmo, uQualityTier > 0);
        vec3 direct = shadeSurface(p, m.normal, V, m, atmo, includePlayer, true, jitter);
        finalColor = direct;
        debugDirect = direct;

        vec3 throughput = vec3(1.0);
        vec3 curP = p;
        vec3 curN = m.normal;
        vec3 curRd = rd;
        Material curM = m;

        int bounces = clamp(uMaxBounces, 1, 3);
        for (int b = 0; b < 3; b++) {
          if (b >= bounces) break;
          if (curM.roughness > 0.48 && curM.metallic < 0.25 && curM.coat < 0.2) break;

          vec3 F0 = mix(vec3(0.04), curM.albedo, curM.metallic);
          vec3 F = fresnelSchlick(max(dot(curN, -curRd), 0.0), F0);
          float glossFactor = clamp(1.0 - curM.roughness * 1.15, 0.0, 1.0);
          vec3 bounceWeight = max(F * glossFactor, vec3(curM.coat * 0.34 * F.r));
          if (max(bounceWeight.r, max(bounceWeight.g, bounceWeight.b)) < 0.03) break;

          throughput *= bounceWeight;

          vec3 reflDir = reflect(curRd, curN);
          if (curM.roughness > 0.04) {
            vec2 rnd = hash22(gl_FragCoord.xy + vec2(float(b) * 13.7, float(uFrameIndex & 63) * 7.3));
            vec3 t1 = normalize(cross(reflDir, abs(reflDir.y) < 0.9 ? vec3(0,1,0) : vec3(1,0,0)));
            vec3 t2 = cross(reflDir, t1);
            float spread = curM.roughness * curM.roughness * 0.38;
            float ang = rnd.x * 6.2831853;
            float rad = sqrt(rnd.y) * spread;
            reflDir = normalize(reflDir + (t1 * cos(ang) + t2 * sin(ang)) * rad);
            if (dot(reflDir, curN) < 0.02) reflDir = reflect(curRd, curN);
          }

          int stepBudget = (b == 0) ? refl0Steps : refl1Steps;
          TraceResult rh = traceScene(curP + curN * 0.04, reflDir, 46.0, stepBudget, includePlayer, (b == 0));
          if (!rh.hit) {
            vec3 skyR = evalSky(reflDir, atmo) + evalMagicVFX(curP + curN * 0.04, reflDir, 46.0);
            finalColor += throughput * skyR;
            debugRefl += throughput * skyR;
            break;
          }

          vec3 rn = (rh.mat == MAT_WATER) ? evalWaterNormal(rh.pos) : calcNormal(rh.pos, includePlayer);
          Material rm = evalMaterial(rh.pos, rn, rh.mat, rh.extra, atmo, false);
          vec3 rShade = shadeSurface(rh.pos, rm.normal, -reflDir, rm, atmo, includePlayer, false, jitter);
          rShade += evalMagicVFX(curP + curN * 0.04, reflDir, rh.t);

          finalColor += throughput * rShade;
          debugRefl += throughput * rShade;

          curP = rh.pos;
          curN = rm.normal;
          curRd = reflDir;
          curM = rm;
        }
      }

      float fogFactor = 1.0 - exp(-primary.t * atmo.fogDensity);
      vec3 fogCol = mix(atmo.skyHorizon * 0.36, atmo.ambientTint * 0.95, 0.55);
      finalColor = mix(finalColor, fogCol, clamp(fogFactor * 0.42, 0.0, 0.38));

      vec3 vol = evalVolumetrics(ro, rd, primary.t, atmo, jitter);
      vec3 vfx = evalMagicVFX(ro, rd, primary.t);
      finalColor += vol + vfx;
    }
  }

  // Optional RT Render Buffer Inspector Modes (RT Lab!)
  if (uDebugMode == 1) {
    finalColor = debugRefl * 1.45;
  } else if (uDebugMode == 2) {
    finalColor = outNormal * 0.5 + 0.5;
  } else if (uDebugMode == 3) {
    finalColor = debugDirect;
  } else if (uDebugMode == 4) {
    float zNorm = clamp(outDepth / 42.0, 0.0, 1.0);
    vec3 volOnly = evalVolumetrics(ro, rd, min(outDepth, 42.0), atmo, jitter);
    finalColor = vec3(1.0 - zNorm) * vec3(0.28, 0.44, 0.58) + volOnly * 2.8;
  }

  finalColor = clamp(finalColor, vec3(0.0), vec3(32.0));

  oColorDepth = vec4(finalColor, outDepth);
  oNormalId = vec4(outNormal * 0.5 + 0.5, float(outObjId) / 255.0);
}
`,At=`#version 300 es
precision highp float;

in vec2 vUv;
out vec4 oAccum;

uniform sampler2D uCurrentColor;   // rgb=HDR radiance, a=depth
uniform sampler2D uCurrentNormal;  // rgb=normal*0.5+0.5, a=objId/255
uniform sampler2D uHistoryColor;   // previous accumulated rgb, a=depth
uniform sampler2D uHistoryNormal;  // previous normal & objId

uniform vec2 uTexelSize;
uniform int uResetHistory;
uniform int uEnabled;

// Current camera basis
uniform vec3 uCamPos;
uniform vec3 uCamForward;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uTanHalfFov;
uniform float uAspect;

// Previous frame camera basis
uniform vec3 uPrevCamPos;
uniform vec3 uPrevCamForward;
uniform vec3 uPrevCamRight;
uniform vec3 uPrevCamUp;
uniform float uPrevTanHalfFov;

vec3 rgbToYCoCg(vec3 c) {
  float Y  =  0.25 * c.r + 0.5 * c.g + 0.25 * c.b;
  float Co =  0.5  * c.r             - 0.5  * c.b;
  float Cg = -0.25 * c.r + 0.5 * c.g - 0.25 * c.b;
  return vec3(Y, Co, Cg);
}

vec3 yCoCgToRgb(vec3 ycc) {
  float tmp = ycc.x - ycc.z;
  return max(vec3(tmp + ycc.y, ycc.x + ycc.z, tmp - ycc.y), vec3(0.0));
}

void main() {
  vec4 cur = texture(uCurrentColor, vUv);
  vec4 curNormId = texture(uCurrentNormal, vUv);

  if (uEnabled == 0 || uResetHistory == 1) {
    oAccum = cur;
    return;
  }

  float depth = cur.a;
  int objId = int(curNormId.a * 255.0 + 0.5);

  // Reconstruct world-space hit position (or far sky direction)
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 rd = normalize(
    uCamForward +
    uCamRight * (ndc.x * uAspect * uTanHalfFov) +
    uCamUp * (ndc.y * uTanHalfFov)
  );

  // FPS viewmodel (objId == 100) stays screen-locked, blend gently without world reprojection
  vec2 prevUv;
  if (objId == 100) {
    prevUv = vUv;
  } else {
    vec3 worldPos = (depth > 88.0) ? (uPrevCamPos + rd * 80.0) : (uCamPos + rd * depth);
    vec3 toPrev = worldPos - uPrevCamPos;
    float pz = dot(toPrev, uPrevCamForward);
    if (pz <= 0.05) {
      oAccum = cur;
      return;
    }
    float pNdcX = dot(toPrev, uPrevCamRight) / (pz * uAspect * uPrevTanHalfFov);
    float pNdcY = dot(toPrev, uPrevCamUp) / (pz * uPrevTanHalfFov);
    prevUv = vec2(pNdcX, pNdcY) * 0.5 + 0.5;
  }

  if (prevUv.x < 0.002 || prevUv.x > 0.998 || prevUv.y < 0.002 || prevUv.y > 0.998) {
    oAccum = cur;
    return;
  }

  vec4 hist = texture(uHistoryColor, prevUv);
  vec4 histNormId = texture(uHistoryNormal, prevUv);

  // Disocclusion check via object ID, normal alignment & depth continuity
  int prevObjId = int(histNormId.a * 255.0 + 0.5);
  vec3 nCur = normalize(curNormId.rgb * 2.0 - 1.0 + vec3(1e-5));
  vec3 nPrev = normalize(histNormId.rgb * 2.0 - 1.0 + vec3(1e-5));
  float normSim = dot(nCur, nPrev);
  float depthRelDiff = abs(depth - hist.a) / max(depth, 0.5);

  bool isDynamicObj = (objId >= 20 && objId < 100);
  if (prevObjId != objId || normSim < 0.84 || depthRelDiff > 0.14) {
    oAccum = cur;
    return;
  }

  // 3x3 Neighborhood Variance Clamping in YCoCg space (prevents ghosting!)
  vec3 m1 = vec3(0.0);
  vec3 m2 = vec3(0.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec3 s = rgbToYCoCg(texture(uCurrentColor, vUv + vec2(float(x), float(y)) * uTexelSize).rgb);
      m1 += s;
      m2 += s * s;
    }
  }
  vec3 mean = m1 / 9.0;
  vec3 sigma = sqrt(max(m2 / 9.0 - mean * mean, vec3(0.0)));
  float gamma = isDynamicObj ? 0.85 : 1.35;
  vec3 minC = mean - gamma * sigma;
  vec3 maxC = mean + gamma * sigma;

  vec3 histYcc = clamp(rgbToYCoCg(hist.rgb), minC, maxC);
  vec3 clampedHist = yCoCgToRgb(histYcc);

  // Adaptive temporal alpha: slower blend for static reflections/GI, snappy on moving entities/camera
  float camMove = length(uCamPos - uPrevCamPos) + length(uCamForward - uPrevCamForward) * 3.0;
  float baseAlpha = isDynamicObj ? 0.34 : (objId == 100 ? 0.32 : 0.14);
  float alpha = clamp(baseAlpha + camMove * 0.45, 0.12, 0.72);

  vec3 blended = mix(clampedHist, cur.rgb, alpha);
  oAccum = vec4(blended, depth);
}
`,St=`#version 300 es
precision highp float;

in vec2 vUv;
out vec4 oDenoised;

uniform sampler2D uColorTex;
uniform sampler2D uNormalIdTex;
uniform vec2 uTexelSize;
uniform float uStepScale; // 1.0 or 2.0 (À-Trous wavelet step)
uniform int uEnabled;

float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

void main() {
  vec4 center = texture(uColorTex, vUv);
  if (uEnabled == 0 || center.a > 88.0) {
    oDenoised = center;
    return;
  }

  vec4 cNormId = texture(uNormalIdTex, vUv);
  vec3 cNormal = normalize(cNormId.rgb * 2.0 - 1.0 + vec3(1e-5));
  float cDepth = center.a;
  float cId = cNormId.a;
  float cLum = luma(center.rgb);

  // 3x3 Edge-Stopping Bilateral À-Trous Kernel (preserves crisp marble flutes & gold inlays!)
  const float kernel[3] = float[3](0.25, 0.5, 0.25);

  vec3 sumCol = center.rgb * 0.25;
  float sumW = 0.25;

  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      if (x == 0 && y == 0) continue;
      vec2 offset = vec2(float(x), float(y)) * uTexelSize * uStepScale;
      vec2 suv = clamp(vUv + offset, vec2(0.001), vec2(0.999));

      vec4 sCol = texture(uColorTex, suv);
      vec4 sNormId = texture(uNormalIdTex, suv);

      // Strict object ID boundary preservation
      if (abs(sNormId.a - cId) > 0.003) continue;

      vec3 sNormal = normalize(sNormId.rgb * 2.0 - 1.0 + vec3(1e-5));
      float wNorm = pow(max(dot(cNormal, sNormal), 0.0), 28.0);
      float wDepth = exp(-abs(sCol.a - cDepth) / max(cDepth * 0.04, 0.06));
      float wLum = exp(-abs(luma(sCol.rgb) - cLum) / max(cLum * 0.65 + 0.25, 0.25));
      float wKern = kernel[x + 1] * kernel[y + 1];

      float w = wKern * wNorm * wDepth * wLum;
      sumCol += sCol.rgb * w;
      sumW += w;
    }
  }

  oDenoised = vec4(sumCol / max(sumW, 1e-4), cDepth);
}
`,Ct=`#version 300 es
precision highp float;

in vec2 vUv;
out vec4 oBloom;

uniform sampler2D uSceneTex;
uniform float uThreshold;

void main() {
  vec3 c = texture(uSceneTex, vUv).rgb;
  float br = max(c.r, max(c.g, c.b));
  float knee = uThreshold * 0.5;
  float soft = br - uThreshold + knee;
  soft = clamp(soft, 0.0, 2.0 * knee);
  soft = soft * soft / max(4.0 * knee, 1e-4);
  float contrib = max(soft, br - uThreshold) / max(br, 1e-4);
  oBloom = vec4(clamp(c * max(contrib, 0.0), vec3(0.0), vec3(10.0)), 1.0);
}
`,Mt=`#version 300 es
precision highp float;

in vec2 vUv;
out vec4 oBlur;

uniform sampler2D uInputTex;
uniform vec2 uDirection; // texelSize * (1,0) or (0,1)

void main() {
  // Smooth 9-tap separable Gaussian blur
  const float w[5] = float[5](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
  vec3 res = texture(uInputTex, vUv).rgb * w[0];
  for (int i = 1; i < 5; i++) {
    vec2 off = uDirection * float(i) * 1.45;
    res += texture(uInputTex, vUv + off).rgb * w[i];
    res += texture(uInputTex, vUv - off).rgb * w[i];
  }
  oBlur = vec4(res, 1.0);
}
`,Pt=`#version 300 es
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
`,L={0:{x:1,y:.74,z:.24},1:{x:.24,y:.85,z:1},2:{x:.26,y:.94,z:.64},3:{x:1,y:.44,z:.18}},at={ultra:{renderScale:.9,maxBounces:3,volumetrics:!0,temporalDenoiser:!0,spatialDenoiser:!0},high:{renderScale:.75,maxBounces:2,volumetrics:!0,temporalDenoiser:!0,spatialDenoiser:!0},balanced:{renderScale:.62,maxBounces:2,volumetrics:!0,temporalDenoiser:!0,spatialDenoiser:!1},performance:{renderScale:.48,maxBounces:1,volumetrics:!1,temporalDenoiser:!0,spatialDenoiser:!1}},ze=10,Le=4,ue=8,Fe=12,De=8;class Et{canvas;gl;quadVao;quadVbo;rtProg;temporalProg;denoiseProg;bloomExtractProg;bloomBlurProg;compositeProg;useFloatBuffers=!1;rendererName="WebGL2 GPU";isSoftwareRenderer=!1;frameFence=null;frameSubmitTime=0;lastCompletedTime=0;lastStats;rtWidth=640;rtHeight=360;bloomWidth=320;bloomHeight=180;pingPong=0;historyValid=!1;rtFbo=[null,null];rtColorTex=[null,null];rtNormalTex=[null,null];histFbo=[null,null];histColorTex=[null,null];denoiseFbo=null;denoiseTex=null;bloomFboA=null;bloomTexA=null;bloomFboB=null;bloomTexB=null;enemyPosBuf=new Float32Array(ze*4);enemyMetaBuf=new Float32Array(ze*4);cipherPosBuf=new Float32Array(Le*4);cipherMetaBuf=new Float32Array(Le*4);beamStartBuf=new Float32Array(ue*4);beamEndBuf=new Float32Array(ue*4);beamColorBuf=new Float32Array(ue*4);orbPosBuf=new Float32Array(Fe*4);orbColorBuf=new Float32Array(Fe*4);lightPosBuf=new Float32Array(De*4);lightColorBuf=new Float32Array(De*4);settings;dynamicScale=.75;smoothedFrameMs=16.6;constructor(e,t){this.canvas=e;const s=e.getContext("webgl2",{alpha:!1,antialias:!1,depth:!1,stencil:!1,powerPreference:"high-performance",preserveDrawingBuffer:!0});if(!s)throw new Error("WebGL2 is required for AETHERMIND Real-Time Ray Tracing.");this.gl=s;const i=s.getExtension("WEBGL_debug_renderer_info");i?this.rendererName=String(s.getParameter(i.UNMASKED_RENDERER_WEBGL)||"WebGL2 GPU"):this.rendererName=String(s.getParameter(s.RENDERER)||"WebGL2 GPU"),this.isSoftwareRenderer=/swiftshader|llvmpipe|software|mesa offscreen/i.test(this.rendererName);const o=s.getExtension("EXT_color_buffer_float"),a=s.getExtension("EXT_color_buffer_half_float");this.useFloatBuffers=!!(o||a);const r=this.isSoftwareRenderer?"performance":"high",l=at[r];this.settings={quality:r,renderScale:this.isSoftwareRenderer?.28:l.renderScale,maxBounces:this.isSoftwareRenderer?1:l.maxBounces,volumetrics:!0,temporalDenoiser:!0,spatialDenoiser:!this.isSoftwareRenderer,bloomIntensity:.26,atmosphere:0,debugMode:0,adaptiveResolution:!this.isSoftwareRenderer,...t},this.dynamicScale=this.settings.renderScale,this.lastStats={fps:60,frameMs:16.6,renderWidth:this.rtWidth,renderHeight:this.rtHeight,raysPerSecondM:0,rendererName:this.rendererName,isSoftwareRenderer:this.isSoftwareRenderer,floatBufferSupported:this.useFloatBuffers};const n=s.createVertexArray(),m=s.createBuffer();if(!n||!m)throw new Error("Failed to create fullscreen VAO/VBO");this.quadVao=n,this.quadVbo=m,s.bindVertexArray(n),s.bindBuffer(s.ARRAY_BUFFER,m),s.bufferData(s.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),s.STATIC_DRAW),s.enableVertexAttribArray(0),s.vertexAttribPointer(0,2,s.FLOAT,!1,0,0),s.bindVertexArray(null),s.bindBuffer(s.ARRAY_BUFFER,null),this.rtProg=this.createProgram("raytrace",ee,Rt),this.temporalProg=this.createProgram("temporal",ee,At),this.denoiseProg=this.createProgram("denoise",ee,St),this.bloomExtractProg=this.createProgram("bloom_extract",ee,Ct),this.bloomBlurProg=this.createProgram("bloom_blur",ee,Mt),this.compositeProg=this.createProgram("composite",ee,Pt),this.resize(e.clientWidth||window.innerWidth,e.clientHeight||window.innerHeight)}getSettings(){return{...this.settings}}updateSettings(e){if(e.quality&&e.quality!==this.settings.quality){const t=at[e.quality];this.settings={...this.settings,...t,...e},this.dynamicScale=this.settings.renderScale}else this.settings={...this.settings,...e},e.renderScale!==void 0&&(this.dynamicScale=e.renderScale);this.historyValid=!1,this.rebuildTargetsIfNeeded()}invalidateHistory(){this.historyValid=!1}resize(e,t){const s=Math.min(window.devicePixelRatio||1,this.isSoftwareRenderer?1:1.75),i=Math.max(320,Math.floor(e*s)),o=Math.max(200,Math.floor(t*s));(this.canvas.width!==i||this.canvas.height!==o)&&(this.canvas.width=i,this.canvas.height=o),this.rebuildTargetsIfNeeded()}rebuildTargetsIfNeeded(){const e=Math.max(.24,Math.min(1,this.dynamicScale)),t=Math.max(220,Math.floor(this.canvas.width*e)),s=Math.max(124,Math.floor(this.canvas.height*e));t===this.rtWidth&&s===this.rtHeight&&this.rtFbo[0]!==null||(this.rtWidth=t,this.rtHeight=s,this.bloomWidth=Math.max(110,Math.floor(t*.5)),this.bloomHeight=Math.max(62,Math.floor(s*.5)),this.allocateFramebuffers(),this.historyValid=!1)}allocateFramebuffers(){const e=this.gl;this.unbindTextures(),this.disposeFramebuffers();const t=s=>{const i=(a,r,l)=>{const n=e.createTexture();e.bindTexture(e.TEXTURE_2D,n);const m=s?e.RGBA16F:e.RGBA8,u=s?e.HALF_FLOAT:e.UNSIGNED_BYTE;e.texImage2D(e.TEXTURE_2D,0,m,a,r,0,e.RGBA,u,null);const d=l?e.LINEAR:e.NEAREST;return e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,d),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,d),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE),n},o=a=>{const r=e.createFramebuffer();return e.bindFramebuffer(e.FRAMEBUFFER,r),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,a,0),e.drawBuffers([e.COLOR_ATTACHMENT0]),e.checkFramebufferStatus(e.FRAMEBUFFER)!==e.FRAMEBUFFER_COMPLETE?null:r};for(let a=0;a<2;a++){this.rtColorTex[a]=i(this.rtWidth,this.rtHeight,!0),this.rtNormalTex[a]=i(this.rtWidth,this.rtHeight,!1);const r=e.createFramebuffer();if(e.bindFramebuffer(e.FRAMEBUFFER,r),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,this.rtColorTex[a],0),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT1,e.TEXTURE_2D,this.rtNormalTex[a],0),e.drawBuffers([e.COLOR_ATTACHMENT0,e.COLOR_ATTACHMENT1]),e.checkFramebufferStatus(e.FRAMEBUFFER)!==e.FRAMEBUFFER_COMPLETE)return e.deleteFramebuffer(r),!1;if(this.rtFbo[a]=r,this.histColorTex[a]=i(this.rtWidth,this.rtHeight,!0),this.histFbo[a]=o(this.histColorTex[a]),!this.histFbo[a])return!1}return this.denoiseTex=i(this.rtWidth,this.rtHeight,!0),this.denoiseFbo=o(this.denoiseTex),!this.denoiseFbo||(this.bloomTexA=i(this.bloomWidth,this.bloomHeight,!0),this.bloomFboA=o(this.bloomTexA),this.bloomTexB=i(this.bloomWidth,this.bloomHeight,!0),this.bloomFboB=o(this.bloomTexB),!this.bloomFboA||!this.bloomFboB)?!1:(e.bindFramebuffer(e.FRAMEBUFFER,null),e.bindTexture(e.TEXTURE_2D,null),!0)};this.useFloatBuffers?t(!0)||(console.warn("RGBA16F FBO incomplete; falling back cleanly to RGBA8 pipeline."),this.useFloatBuffers=!1,this.disposeFramebuffers(),t(!1)):t(!1)}disposeFramebuffers(){const e=this.gl;for(let t=0;t<2;t++)this.rtFbo[t]&&e.deleteFramebuffer(this.rtFbo[t]),this.rtColorTex[t]&&e.deleteTexture(this.rtColorTex[t]),this.rtNormalTex[t]&&e.deleteTexture(this.rtNormalTex[t]),this.histFbo[t]&&e.deleteFramebuffer(this.histFbo[t]),this.histColorTex[t]&&e.deleteTexture(this.histColorTex[t]),this.rtFbo[t]=null,this.rtColorTex[t]=null,this.rtNormalTex[t]=null,this.histFbo[t]=null,this.histColorTex[t]=null;this.denoiseFbo&&e.deleteFramebuffer(this.denoiseFbo),this.denoiseTex&&e.deleteTexture(this.denoiseTex),this.bloomFboA&&e.deleteFramebuffer(this.bloomFboA),this.bloomTexA&&e.deleteTexture(this.bloomTexA),this.bloomFboB&&e.deleteFramebuffer(this.bloomFboB),this.bloomTexB&&e.deleteTexture(this.bloomTexB),this.denoiseFbo=null,this.denoiseTex=null,this.bloomFboA=null,this.bloomTexA=null,this.bloomFboB=null,this.bloomTexB=null}createProgram(e,t,s){const i=this.gl,o=this.compileShader(i.VERTEX_SHADER,t,`${e}.vert`),a=this.compileShader(i.FRAGMENT_SHADER,s,`${e}.frag`),r=i.createProgram();if(i.attachShader(r,o),i.attachShader(r,a),i.linkProgram(r),!i.getProgramParameter(r,i.LINK_STATUS)){const l=i.getProgramInfoLog(r);throw i.deleteProgram(r),new Error(`Shader link failed (${e}): ${l}`)}return i.deleteShader(o),i.deleteShader(a),{program:r,uniforms:new Map}}compileShader(e,t,s){const i=this.gl,o=i.createShader(e);if(i.shaderSource(o,t),i.compileShader(o),!i.getShaderParameter(o,i.COMPILE_STATUS)){const a=i.getShaderInfoLog(o)||"Unknown shader compile error";throw i.deleteShader(o),new Error(`Shader compile failed (${s}):
${a}`)}return o}uLoc(e,t){if(e.uniforms.has(t))return e.uniforms.get(t);const s=this.gl.getUniformLocation(e.program,t);return e.uniforms.set(t,s),s}unbindTextures(){const e=this.gl;for(let t=0;t<4;t++)e.activeTexture(e.TEXTURE0+t),e.bindTexture(e.TEXTURE_2D,null)}checkGlError(e){}canSubmitFrame(){const e=this.gl;if(this.frameFence){if(e.getSyncParameter(this.frameFence,e.SYNC_STATUS)===e.UNSIGNALED)return!1;e.deleteSync(this.frameFence),this.frameFence=null;const s=Math.max(1,performance.now()-this.frameSubmitTime);this.smoothedFrameMs=this.smoothedFrameMs*.72+Math.min(s,1500)*.28,this.lastCompletedTime=performance.now()}return!(this.isSoftwareRenderer&&this.lastCompletedTime>0&&performance.now()-this.lastCompletedTime<75)}getLastStats(){return this.lastStats}render(e){const t=this.gl;this.settings.adaptiveResolution&&e.frameIndex%30===0&&e.frameIndex>45&&(this.smoothedFrameMs>25&&this.dynamicScale>.45?(this.dynamicScale=Math.max(.45,this.dynamicScale-.05),this.rebuildTargetsIfNeeded()):this.smoothedFrameMs<13&&this.dynamicScale<this.settings.renderScale&&(this.dynamicScale=Math.min(this.settings.renderScale,this.dynamicScale+.04),this.rebuildTargetsIfNeeded()));const s=this.pingPong,i=1-s;t.bindVertexArray(this.quadVao),t.disable(t.DEPTH_TEST),t.disable(t.BLEND),t.disable(t.CULL_FACE),this.unbindTextures(),t.bindFramebuffer(t.FRAMEBUFFER,this.rtFbo[s]),t.viewport(0,0,this.rtWidth,this.rtHeight),t.useProgram(this.rtProg.program);const o=this.rtProg;t.uniform2f(this.uLoc(o,"uResolution"),this.rtWidth,this.rtHeight),t.uniform1f(this.uLoc(o,"uTime"),e.time),t.uniform1i(this.uLoc(o,"uFrameIndex"),e.frameIndex),t.uniform3f(this.uLoc(o,"uCamPos"),e.camera.pos.x,e.camera.pos.y,e.camera.pos.z),t.uniform3f(this.uLoc(o,"uCamForward"),e.camera.forward.x,e.camera.forward.y,e.camera.forward.z),t.uniform3f(this.uLoc(o,"uCamRight"),e.camera.right.x,e.camera.right.y,e.camera.right.z),t.uniform3f(this.uLoc(o,"uCamUp"),e.camera.up.x,e.camera.up.y,e.camera.up.z),t.uniform1f(this.uLoc(o,"uTanHalfFov"),e.camera.tanHalfFov),t.uniform1f(this.uLoc(o,"uAspect"),e.camera.aspect),t.uniform1f(this.uLoc(o,"uCameraBlend"),e.cameraBlend),t.uniform1i(this.uLoc(o,"uMaxBounces"),this.settings.maxBounces),t.uniform1i(this.uLoc(o,"uVolumetrics"),this.settings.volumetrics?1:0),t.uniform1i(this.uLoc(o,"uAtmosphere"),this.settings.atmosphere),t.uniform1i(this.uLoc(o,"uDebugMode"),this.settings.debugMode);const a=this.isSoftwareRenderer||this.settings.quality==="performance"?0:this.settings.quality==="balanced"?1:2;t.uniform1i(this.uLoc(o,"uQualityTier"),a),t.uniform1f(this.uLoc(o,"uTimeDilation"),e.timeDilation),t.uniform3f(this.uLoc(o,"uPulseOrigin"),e.pulseOrigin.x,e.pulseOrigin.y,e.pulseOrigin.z),t.uniform1f(this.uLoc(o,"uPulseRadius"),e.pulseRadius),t.uniform1f(this.uLoc(o,"uPulseIntensity"),e.pulseIntensity);const r=e.player,l=Math.max(r.swapFactor,e.cameraBlend*1.65);t.uniform3f(this.uLoc(o,"uPlayerPos"),r.pos.x,r.pos.y,r.pos.z),t.uniform4f(this.uLoc(o,"uPlayerPose"),r.yaw,r.pitch,r.speed,r.gaitPhase),t.uniform4f(this.uLoc(o,"uPlayerWeapon"),r.weaponId,r.recoil,r.adsFactor,l),t.uniform4f(this.uLoc(o,"uPlayerFX"),r.weaponSpin,r.muzzleFlash,r.hpFrac,r.airborne);const n=Math.min(e.enemies.length,ze);for(let C=0;C<n;C++){const x=e.enemies[C],T=C*4;this.enemyPosBuf[T]=x.pos.x,this.enemyPosBuf[T+1]=x.pos.y,this.enemyPosBuf[T+2]=x.pos.z,this.enemyPosBuf[T+3]=x.active?x.radius:0;const K=x.type&3|(x.element&3)<<2,$=Math.min(.95,Math.max(0,x.hitFlash));this.enemyMetaBuf[T]=K,this.enemyMetaBuf[T+1]=x.yaw,this.enemyMetaBuf[T+2]=x.hpFrac,this.enemyMetaBuf[T+3]=$+(x.shieldActive?2:0)}t.uniform1i(this.uLoc(o,"uEnemyCount"),n),n>0&&(t.uniform4fv(this.uLoc(o,"uEnemyPosRad[0]"),this.enemyPosBuf),t.uniform4fv(this.uLoc(o,"uEnemyMeta[0]"),this.enemyMetaBuf));const m=Math.min(e.ciphers.length,Le);for(let C=0;C<m;C++){const x=e.ciphers[C],T=C*4;this.cipherPosBuf[T]=x.pos.x,this.cipherPosBuf[T+1]=x.pos.y,this.cipherPosBuf[T+2]=x.pos.z,this.cipherPosBuf[T+3]=x.element,this.cipherMetaBuf[T]=x.state,this.cipherMetaBuf[T+1]=x.pulse,this.cipherMetaBuf[T+2]=x.active?1:0,this.cipherMetaBuf[T+3]=0}t.uniform1i(this.uLoc(o,"uCipherCount"),m),m>0&&(t.uniform4fv(this.uLoc(o,"uCipherPos[0]"),this.cipherPosBuf),t.uniform4fv(this.uLoc(o,"uCipherMeta[0]"),this.cipherMetaBuf));const u=Math.min(e.beams.length,ue);for(let C=0;C<u;C++){const x=e.beams[C],T=C*4;this.beamStartBuf[T]=x.start.x,this.beamStartBuf[T+1]=x.start.y,this.beamStartBuf[T+2]=x.start.z,this.beamStartBuf[T+3]=x.radius,this.beamEndBuf[T]=x.end.x,this.beamEndBuf[T+1]=x.end.y,this.beamEndBuf[T+2]=x.end.z,this.beamEndBuf[T+3]=x.intensity,this.beamColorBuf[T]=x.color.x,this.beamColorBuf[T+1]=x.color.y,this.beamColorBuf[T+2]=x.color.z,this.beamColorBuf[T+3]=x.active?1:0}t.uniform1i(this.uLoc(o,"uBeamCount"),u),u>0&&(t.uniform4fv(this.uLoc(o,"uBeamStart[0]"),this.beamStartBuf),t.uniform4fv(this.uLoc(o,"uBeamEnd[0]"),this.beamEndBuf),t.uniform4fv(this.uLoc(o,"uBeamColor[0]"),this.beamColorBuf));const d=Math.min(e.orbs.length,Fe);for(let C=0;C<d;C++){const x=e.orbs[C],T=C*4;this.orbPosBuf[T]=x.pos.x,this.orbPosBuf[T+1]=x.pos.y,this.orbPosBuf[T+2]=x.pos.z,this.orbPosBuf[T+3]=x.active?x.radius:0,this.orbColorBuf[T]=x.color.x,this.orbColorBuf[T+1]=x.color.y,this.orbColorBuf[T+2]=x.color.z,this.orbColorBuf[T+3]=x.active?x.intensity:0}t.uniform1i(this.uLoc(o,"uOrbCount"),d),d>0&&(t.uniform4fv(this.uLoc(o,"uOrbPos[0]"),this.orbPosBuf),t.uniform4fv(this.uLoc(o,"uOrbColor[0]"),this.orbColorBuf));const p=Math.min(e.lights.length,De);for(let C=0;C<p;C++){const x=e.lights[C],T=C*4;this.lightPosBuf[T]=x.pos.x,this.lightPosBuf[T+1]=x.pos.y,this.lightPosBuf[T+2]=x.pos.z,this.lightPosBuf[T+3]=x.radius,this.lightColorBuf[T]=x.color.x,this.lightColorBuf[T+1]=x.color.y,this.lightColorBuf[T+2]=x.color.z,this.lightColorBuf[T+3]=x.intensity}t.uniform1i(this.uLoc(o,"uLightCount"),p),p>0&&(t.uniform4fv(this.uLoc(o,"uLightPos[0]"),this.lightPosBuf),t.uniform4fv(this.uLoc(o,"uLightColor[0]"),this.lightColorBuf));const g=e.prismWall;t.uniform4f(this.uLoc(o,"uPrismWallPos"),g.pos.x,g.pos.y,g.pos.z,g.active?1:0),t.uniform4f(this.uLoc(o,"uPrismWallDir"),g.normal.x,g.normal.y,g.normal.z,g.maxTime>0?g.remainingTime/g.maxTime:0),t.drawArrays(t.TRIANGLES,0,3),this.checkGlError("Pass1_Raytrace"),this.unbindTextures(),t.bindFramebuffer(t.FRAMEBUFFER,this.histFbo[s]),t.viewport(0,0,this.rtWidth,this.rtHeight),t.useProgram(this.temporalProg.program);const f=this.temporalProg;this.bindTex(0,this.rtColorTex[s]),this.bindTex(1,this.rtNormalTex[s]),this.bindTex(2,this.histColorTex[i]),this.bindTex(3,this.rtNormalTex[i]),t.uniform1i(this.uLoc(f,"uCurrentColor"),0),t.uniform1i(this.uLoc(f,"uCurrentNormal"),1),t.uniform1i(this.uLoc(f,"uHistoryColor"),2),t.uniform1i(this.uLoc(f,"uHistoryNormal"),3),t.uniform2f(this.uLoc(f,"uTexelSize"),1/this.rtWidth,1/this.rtHeight),t.uniform1i(this.uLoc(f,"uResetHistory"),!this.historyValid||e.cutReset?1:0),t.uniform1i(this.uLoc(f,"uEnabled"),this.settings.temporalDenoiser&&this.settings.debugMode===0?1:0),t.uniform3f(this.uLoc(f,"uCamPos"),e.camera.pos.x,e.camera.pos.y,e.camera.pos.z),t.uniform3f(this.uLoc(f,"uCamForward"),e.camera.forward.x,e.camera.forward.y,e.camera.forward.z),t.uniform3f(this.uLoc(f,"uCamRight"),e.camera.right.x,e.camera.right.y,e.camera.right.z),t.uniform3f(this.uLoc(f,"uCamUp"),e.camera.up.x,e.camera.up.y,e.camera.up.z),t.uniform1f(this.uLoc(f,"uTanHalfFov"),e.camera.tanHalfFov),t.uniform1f(this.uLoc(f,"uAspect"),e.camera.aspect),t.uniform3f(this.uLoc(f,"uPrevCamPos"),e.prevCamera.pos.x,e.prevCamera.pos.y,e.prevCamera.pos.z),t.uniform3f(this.uLoc(f,"uPrevCamForward"),e.prevCamera.forward.x,e.prevCamera.forward.y,e.prevCamera.forward.z),t.uniform3f(this.uLoc(f,"uPrevCamRight"),e.prevCamera.right.x,e.prevCamera.right.y,e.prevCamera.right.z),t.uniform3f(this.uLoc(f,"uPrevCamUp"),e.prevCamera.up.x,e.prevCamera.up.y,e.prevCamera.up.z),t.uniform1f(this.uLoc(f,"uPrevTanHalfFov"),e.prevCamera.tanHalfFov),t.drawArrays(t.TRIANGLES,0,3),this.checkGlError("Pass2_Temporal"),this.historyValid=!0;let A=this.histColorTex[s];if(this.settings.spatialDenoiser&&this.settings.debugMode===0){this.unbindTextures(),t.bindFramebuffer(t.FRAMEBUFFER,this.denoiseFbo),t.viewport(0,0,this.rtWidth,this.rtHeight),t.useProgram(this.denoiseProg.program);const C=this.denoiseProg;this.bindTex(0,this.histColorTex[s]),this.bindTex(1,this.rtNormalTex[s]),t.uniform1i(this.uLoc(C,"uColorTex"),0),t.uniform1i(this.uLoc(C,"uNormalIdTex"),1),t.uniform2f(this.uLoc(C,"uTexelSize"),1/this.rtWidth,1/this.rtHeight),t.uniform1f(this.uLoc(C,"uStepScale"),1.25),t.uniform1i(this.uLoc(C,"uEnabled"),1),t.drawArrays(t.TRIANGLES,0,3),this.checkGlError("Pass3_Denoise"),A=this.denoiseTex}this.unbindTextures(),t.bindFramebuffer(t.FRAMEBUFFER,this.bloomFboA),t.viewport(0,0,this.bloomWidth,this.bloomHeight),t.useProgram(this.bloomExtractProg.program),this.bindTex(0,A),t.uniform1i(this.uLoc(this.bloomExtractProg,"uSceneTex"),0),t.uniform1f(this.uLoc(this.bloomExtractProg,"uThreshold"),1.65),t.drawArrays(t.TRIANGLES,0,3),this.unbindTextures(),t.bindFramebuffer(t.FRAMEBUFFER,this.bloomFboB),t.useProgram(this.bloomBlurProg.program),this.bindTex(0,this.bloomTexA),t.uniform1i(this.uLoc(this.bloomBlurProg,"uInputTex"),0),t.uniform2f(this.uLoc(this.bloomBlurProg,"uDirection"),1/this.bloomWidth,0),t.drawArrays(t.TRIANGLES,0,3),this.unbindTextures(),t.bindFramebuffer(t.FRAMEBUFFER,this.bloomFboA),this.bindTex(0,this.bloomTexB),t.uniform2f(this.uLoc(this.bloomBlurProg,"uDirection"),0,1/this.bloomHeight),t.drawArrays(t.TRIANGLES,0,3),this.checkGlError("Pass4_Bloom"),this.unbindTextures(),t.bindFramebuffer(t.FRAMEBUFFER,null),t.viewport(0,0,this.canvas.width,this.canvas.height),t.useProgram(this.compositeProg.program);const R=this.compositeProg;this.bindTex(0,A),this.bindTex(1,this.bloomTexA),t.uniform1i(this.uLoc(R,"uSceneTex"),0),t.uniform1i(this.uLoc(R,"uBloomTex"),1),t.uniform1f(this.uLoc(R,"uBloomIntensity"),this.settings.debugMode===0?this.settings.bloomIntensity:0),t.uniform1f(this.uLoc(R,"uTime"),e.time),t.uniform1f(this.uLoc(R,"uTimeDilation"),e.timeDilation),t.uniform1f(this.uLoc(R,"uDamageFlash"),e.damageFlash),t.uniform1f(this.uLoc(R,"uSurgeFlash"),e.surgeFlash),t.uniform1f(this.uLoc(R,"uDashFactor"),r.dashFactor),t.uniform1i(this.uLoc(R,"uDebugMode"),this.settings.debugMode),t.drawArrays(t.TRIANGLES,0,3),this.checkGlError("Pass5_Composite"),this.frameFence&&t.deleteSync(this.frameFence),this.frameSubmitTime=performance.now(),this.frameFence=t.fenceSync(t.SYNC_GPU_COMMANDS_COMPLETE,0),t.flush(),this.pingPong=i;const M=1e3/Math.max(this.smoothedFrameMs,1),_=4+this.settings.maxBounces*1.15+(this.settings.volumetrics?1.5:0),H=this.rtWidth*this.rtHeight*_*M/1e6;return this.lastStats={fps:M,frameMs:this.smoothedFrameMs,renderWidth:this.rtWidth,renderHeight:this.rtHeight,raysPerSecondM:H,rendererName:this.rendererName,isSoftwareRenderer:this.isSoftwareRenderer,floatBufferSupported:this.useFloatBuffers},this.lastStats}bindTex(e,t){const s=this.gl;s.activeTexture(s.TEXTURE0+e),s.bindTexture(s.TEXTURE_2D,t)}dispose(){const e=this.gl;this.frameFence&&(e.deleteSync(this.frameFence),this.frameFence=null),this.disposeFramebuffers(),e.deleteProgram(this.rtProg.program),e.deleteProgram(this.temporalProg.program),e.deleteProgram(this.denoiseProg.program),e.deleteProgram(this.bloomExtractProg.program),e.deleteProgram(this.bloomBlurProg.program),e.deleteProgram(this.compositeProg.program),e.deleteBuffer(this.quadVbo),e.deleteVertexArray(this.quadVao)}}function y(c=0,e=0,t=0){return{x:c,y:e,z:t}}function S(c,e){return{x:c.x+e.x,y:c.y+e.y,z:c.z+e.z}}function D(c,e){return{x:c.x-e.x,y:c.y-e.y,z:c.z-e.z}}function P(c,e){return{x:c.x*e,y:c.y*e,z:c.z*e}}function V(c,e,t){return{x:c.x+e.x*t,y:c.y+e.y*t,z:c.z+e.z*t}}function k(c,e){return c.x*e.x+c.y*e.y+c.z*e.z}function fe(c,e){return{x:c.y*e.z-c.z*e.y,y:c.z*e.x-c.x*e.z,z:c.x*e.y-c.y*e.x}}function W(c,e){const t=c.x-e.x,s=c.y-e.y,i=c.z-e.z;return Math.sqrt(t*t+s*s+i*i)}function w(c){const e=Math.sqrt(c.x*c.x+c.y*c.y+c.z*c.z);return e<1e-8?{x:0,y:0,z:-1}:{x:c.x/e,y:c.y/e,z:c.z/e}}function mt(c,e){const t=2*k(c,e);return{x:c.x-t*e.x,y:c.y-t*e.y,z:c.z-t*e.z}}function G(c,e,t){return c+(e-c)*t}function B(c,e,t){return c<e?e:c>t?t:c}function F(c,e,t,s){return G(c,e,1-Math.exp(-t*s))}function rt(c,e,t,s,i){const o=Math.cos(t),a=Math.sin(t),r=Math.sin(e),l=Math.cos(e),n=w({x:r*o,y:a,z:-l*o}),m=w(fe(n,{x:0,y:1,z:0})),u=fe(m,n),d=s*Math.PI/180,p=Math.tan(d*.5);return{pos:c,forward:n,right:m,up:u,fovY:d,aspect:i,tanHalfFov:p}}function nt(c,e,t,s){const i=w(D(e,c)),o=Math.abs(i.y)>.99?{x:0,y:0,z:1}:{x:0,y:1,z:0},a=w(fe(i,o)),r=fe(a,i),l=t*Math.PI/180,n=Math.tan(l*.5);return{pos:c,forward:i,right:a,up:r,fovY:l,aspect:s,tanHalfFov:n}}function oe(c,e,t,s){const i=D(c,e.pos),o=k(i,e.forward);if(o<=.05)return{x:-1e3,y:-1e3,depth:o,visible:!1,ndcX:0,ndcY:0};const a=k(i,e.right)/(o*e.aspect*e.tanHalfFov),r=k(i,e.up)/(o*e.tanHalfFov),l=(a*.5+.5)*t,n=(.5-r*.5)*s,m=a>=-1.15&&a<=1.15&&r>=-1.15&&r<=1.15;return{x:l,y:n,depth:o,visible:m,ndcX:a,ndcY:r}}const b={ARENA_RADIUS:23.8,WALL_INNER_R:24.4,DAIS_OUTER_R:7.2,DAIS_OUTER_H:.36,DAIS_INNER_R:5.5,DAIS_INNER_H:.72,POOL_INNER_R:7.2,POOL_OUTER_R:12.2,POOL_FLOOR_Y:-.52,WATER_Y:-.05,BRIDGE_HALF_W:1.65,BRIDGE_TOP_Y:.14,COLUMN_RING_R:13.8,COLUMN_RADIUS:.92,COLUMN_HEIGHT:11.6,COLUMN_COUNT:8,ALTAR_START_R:17.5,ALTAR_END_R:23.6,ALTAR_HALF_W:3.1,ALTAR_TOP_Y:1.48,STAIR_START_R:15.1,ROOF_Y:11.6,OCULUS_R:11.2},ut=Array.from({length:b.COLUMN_COUNT},(c,e)=>{const t=(e+.5)*Math.PI*2/b.COLUMN_COUNT;return{x:Math.cos(t)*b.COLUMN_RING_R,z:Math.sin(t)*b.COLUMN_RING_R,radius:b.COLUMN_RADIUS,height:b.COLUMN_HEIGHT}}),dt=[0,1,2,3].map(c=>{const e=(c+.5)*Math.PI/2,t=10.6,s=Math.cos(e)*t,i=Math.sin(e)*t,o=w({x:-s,y:0,z:-i}),a=Math.atan2(o.x,o.z),r=w({x:o.z,y:0,z:-o.x});return{id:c,pos:{x:s,y:2.55,z:i},yaw:a,normal:o,right:r,halfWidth:1.05,halfHeight:1.45,halfThick:.14}});function ae(c,e){const t=Math.hypot(c,e);if(t<=b.DAIS_INNER_R)return b.DAIS_INNER_H;if(t<=b.DAIS_OUTER_R)return b.DAIS_OUTER_H;if(t>b.POOL_INNER_R&&t<b.POOL_OUTER_R){const o=Math.abs(e)<=b.BRIDGE_HALF_W,a=Math.abs(c)<=b.BRIDGE_HALF_W;return o||a?b.BRIDGE_TOP_Y:b.POOL_FLOOR_Y}const s=Math.abs(c),i=Math.abs(e);return i<=b.ALTAR_HALF_W&&s>=b.STAIR_START_R&&s<=b.ALTAR_END_R?s>=b.ALTAR_START_R?b.ALTAR_TOP_Y:B((s-b.STAIR_START_R)/(b.ALTAR_START_R-b.STAIR_START_R),0,1)*b.ALTAR_TOP_Y:s<=b.ALTAR_HALF_W&&i>=b.STAIR_START_R&&i<=b.ALTAR_END_R?i>=b.ALTAR_START_R?b.ALTAR_TOP_Y:B((i-b.STAIR_START_R)/(b.ALTAR_START_R-b.STAIR_START_R),0,1)*b.ALTAR_TOP_Y:0}function wt(c,e,t){const s=Math.hypot(c,e);return s<=b.POOL_INNER_R||s>=b.POOL_OUTER_R||Math.abs(c)<=b.BRIDGE_HALF_W||Math.abs(e)<=b.BRIDGE_HALF_W?!1:t<b.WATER_Y+.1}function lt(c,e,t){let s=c.x,i=c.z;const o=b.ARENA_RADIUS-e,a=Math.hypot(s,i);if(a>o){const n=o/a;s*=n,i*=n}for(const n of ut){const m=s-n.x,u=i-n.z,d=Math.hypot(m,u),p=n.radius+e;if(d<p&&d>1e-5){const g=(p-d)/d;s+=m*g,i+=u*g}}const r=e,l=(n,m)=>{if(n>b.ALTAR_START_R-r&&n<b.ALTAR_END_R&&Math.abs(m)<b.ALTAR_HALF_W+r&&c.y<b.ALTAR_TOP_Y-.55&&Math.abs(m)>b.ALTAR_HALF_W-.35){const u=m>=0?1:-1;return[n,u*(b.ALTAR_HALF_W+r)]}return[n,m]};if(Math.abs(s)>Math.abs(i)){const n=s>=0?1:-1,[m,u]=l(Math.abs(s),i);s=n*m,i=u}else{const n=i>=0?1:-1,[m,u]=l(Math.abs(i),s);i=n*m,s=u}if(t&&t.active&&c.y<t.pos.y+t.halfHeight){const n={x:s-t.pos.x,y:0,z:i-t.pos.z},m=k(n,t.normal),u=k(n,t.right),d=t.halfThick+e,p=t.halfWidth+e*.5;if(Math.abs(m)<d&&Math.abs(u)<p){const g=m>=0?1:-1,f=d-Math.abs(m);s+=t.normal.x*g*f,i+=t.normal.z*g*f}}return{x:s,y:c.y,z:i}}function ct(c,e,t,s,i,o,a,r){const l={x:0,y:1,z:0},n=D(c,t),m=k(n,i),u=k(n,l),d=k(n,s),p=k(e,i),g=k(e,l),f=k(e,s),A=Math.abs(p)>1e-7?1/p:1e9,R=Math.abs(g)>1e-7?1/g:1e9,M=Math.abs(f)>1e-7?1/f:1e9,_=(-o-m)*A,H=(o-m)*A,C=(-a-u)*R,x=(a-u)*R,T=(-r-d)*M,K=(r-d)*M,$=Math.min(_,H),ve=Math.max(_,H),ne=Math.min(C,x),ge=Math.max(C,x),le=Math.min(T,K),ye=Math.max(T,K),U=Math.max($,ne,le),te=Math.min(ve,ge,ye);if(te<0||U>te)return null;const ce=U>.001?U:te;if(ce<=.001)return null;let q;return U===le?q=f>0?P(s,-1):s:U===$?q=p>0?P(i,-1):i:q=g>0?{x:0,y:-1,z:0}:{x:0,y:1,z:0},{t:ce,normal:q}}function re(c,e,t=80,s,i=!0){let o=t,a=y(0,1,0),r="floor",l,n=!1;if(e.y<-1e-5){const u=(0-c.y)/e.y;if(u>.01&&u<o){const d=c.x+e.x*u,p=c.z+e.z*u;Math.hypot(d,p)<=b.WALL_INNER_R+.5&&(o=u,a=y(0,1,0),r="floor",n=!0)}for(const[d,p]of[[b.DAIS_INNER_R,b.DAIS_INNER_H],[b.DAIS_OUTER_R,b.DAIS_OUTER_H]]){const g=(p-c.y)/e.y;if(g>.01&&g<o){const f=c.x+e.x*g,A=c.z+e.z*g;Math.hypot(f,A)<=d&&(o=g,a=y(0,1,0),r="floor",n=!0)}}}const m=e.x*e.x+e.z*e.z;if(m>1e-7){const u=2*(c.x*e.x+c.z*e.z),d=c.x*c.x+c.z*c.z-b.WALL_INNER_R*b.WALL_INNER_R,p=u*u-4*m*d;if(p>=0){const g=Math.sqrt(p),f=(-u+g)/(2*m);if(f>.01&&f<o){const A=c.y+e.y*f;if(A>=-.6&&A<=b.ROOF_Y+2){const R=c.x+e.x*f,M=c.z+e.z*f;o=f,a=w({x:-R,y:0,z:-M}),r="wall",n=!0}}}}if(e.y>1e-5){const u=(b.ROOF_Y-c.y)/e.y;if(u>.01&&u<o){const d=c.x+e.x*u,p=c.z+e.z*u,g=Math.hypot(d,p);g>=b.OCULUS_R&&g<=b.WALL_INNER_R+1&&(o=u,a=y(0,-1,0),r="roof",n=!0)}}for(const u of ut){const d=c.x-u.x,p=c.z-u.z,g=e.x*e.x+e.z*e.z;if(g<1e-7)continue;const f=2*(d*e.x+p*e.z),A=d*d+p*p-u.radius*u.radius,R=f*f-4*g*A;if(R<0)continue;const M=(-f-Math.sqrt(R))/(2*g);if(M>.01&&M<o){const _=c.y+e.y*M;if(_>=0&&_<=u.height){const H=c.x+e.x*M,C=c.z+e.z*M;o=M,a=w({x:H-u.x,y:0,z:C-u.z}),r="column",n=!0}}}if(i)for(const u of dt){const d=ct(c,e,u.pos,u.normal,u.right,u.halfWidth,u.halfHeight,u.halfThick);d&&d.t<o&&(o=d.t,a=d.normal,r="mirror",l=u.id,n=!0)}if(s&&s.active){const u=ct(c,e,s.pos,s.normal,s.right,s.halfWidth,s.halfHeight,s.halfThick);u&&u.t<o&&(o=u.t,a=u.normal,r="prism_wall",l=99,n=!0)}return{hit:n,t:o,pos:S(c,P(e,o)),normal:a,kind:r,mirrorId:l}}function It(c,e,t,s){const i=[c],o=[];let a=c,r=w(e),l=!1,n;for(let m=0;m<=t;m++){const u=re(a,r,65,s,!0);if(i.push(u.pos),u.hit&&(u.kind==="mirror"||u.kind==="prism_wall")&&m<t)l=!0,n===void 0&&(n=u.mirrorId),u.mirrorId!==void 0&&o.push(u.mirrorId),r=w(mt(r,u.normal)),a=S(u.pos,P(u.normal,.04));else break}return{points:i,bounced:l,hitMirrorId:n,hitMirrorIds:o}}const O=[{id:0,key:"1",name:"HELIOS LANCE",subtitle:"Solar Rail-Carbine",elementName:"SOLAR",accentHex:"#e6b14a",color:L[0],fireInterval:.27,baseDamage:42,maxCharge:100,chargeCost:11,rechargeRate:24,specialName:"PRISM OVERDRIVE",specialDesc:"Refracting triple solar beam that shatters shields and chains across constructs",specialCooldown:8.5,recoilKick:.55,adsFov:48},{id:1,key:"2",name:"BOREALIS SHARDCASTER",subtitle:"Cryo Prism Scattergun",elementName:"CRYO",accentHex:"#4fd1e8",color:L[1],fireInterval:.58,baseDamage:16,maxCharge:100,chargeCost:18,rechargeRate:22,specialName:"MIRROR AEGIS",specialDesc:"Conjures a ray-traced refractive crystal wall that blocks fire & ricochets Solar beams",specialCooldown:10,recoilKick:.92,adsFov:58},{id:2,key:"3",name:"AEON-VI REVOLVER",subtitle:"Chrono Hand-Cannon",elementName:"CHRONO",accentHex:"#4be3a8",color:L[2],fireInterval:.44,baseDamage:66,maxCharge:100,chargeCost:16,rechargeRate:25,specialName:"CHRONO STASIS",specialDesc:"Dilates Sanctum time to 22% speed for 4.5s — decode ciphers & dodge mid-air salvos",specialCooldown:12,recoilKick:1,adsFov:46},{id:3,key:"4",name:"AETHER VORTEX",subtitle:"Singularity Grimoire",elementName:"VORTEX",accentHex:"#ef7b45",color:L[3],fireInterval:.72,baseDamage:74,maxCharge:100,chargeCost:22,rechargeRate:21,specialName:"SINGULARITY",specialDesc:"Pulls all nearby constructs into a convergence well and breaks frontal shields",specialCooldown:11,recoilKick:.85,adsFov:56}];function pt(c){return c===0?1:c===1?0:c===2?3:2}function zt(c,e,t){return t?c===pt(e)?{multiplier:2.8,label:"INVERTED"}:c===e?{multiplier:.55,label:"RESIST"}:{multiplier:1,label:"NORMAL"}:c===e?{multiplier:2.4,label:"RESONANT"}:{multiplier:1,label:"NORMAL"}}function ht(){return{shotsFired:0,shotsHit:0,resonantHits:0,resistHits:0,ricochetHits:0,flankCrits:0,ciphersAttempted:0,ciphersSolvedPerfect:0,cipherMistakes:0,mathSolved:0,mathMistakes:0,solveTimesSec:[],dashDodges:0,chronoSolves:0}}function Lt(c){const e=c.shotsFired>0?c.shotsHit/c.shotsFired:.65,t=c.shotsHit>0?c.resonantHits/Math.max(1,c.shotsHit):.5,s=c.resistHits*4,i=B(Math.round(e*68+t*34),18,100),o=B(Math.round(45+c.ricochetHits*16+c.flankCrits*14+c.dashDodges*6),20,100),a=Math.max(1,c.ciphersAttempted),r=c.ciphersAttempted===0?58:c.ciphersSolvedPerfect/a*85+15,l=B(Math.round(r-c.cipherMistakes*9+c.ciphersSolvedPerfect*6),15,100),n=48+c.resonantHits*3.5+c.mathSolved*15-c.mathMistakes*10-s,m=B(Math.round(n),15,100),u=c.solveTimesSec.length>0?c.solveTimesSec.reduce((A,R)=>A+R,0)/c.solveTimesSec.length:9,d=B(Math.round(100-(u-3.5)*4.8+c.chronoSolves*8),22,100),p=(o+l+m+d+i)/5,g=Math.round(85+p*1.18);let f="INITIATE";return g>=185?f="TRANSCENDENT":g>=165?f="LUMINARCH":g>=145?f="ARCHIVIST":g>=125?f="SAVANT":g>=108&&(f="ADEPT"),{spatial:o,memory:l,logic:m,speed:d,precision:i,synapticIQ:g,rank:f}}const Ft=["I","II","III","IV"],Dt=[7,11,13,17,19,23,29,31],Bt=[9,12,14,15,18,21,24,25,27,28,33,35];function Y(c,e){const t=[...c];let s=e??Math.floor(Math.random()*99991);for(let i=t.length-1;i>0;i--){s=s*1664525+1013904223>>>0;const o=s%(i+1),a=t[i];t[i]=t[o],t[o]=a}return t}function de(c,e,t,s){const o=Y([0,1,2,3],s);if(c==="none")return{kind:"none",prompt:"SANCTUM FREE-ROAM & RAY-TRACING LAB",subPrompt:"Test all 4 magic guns [1–4], Special Abilities [Q], Synaptic Pulse [E], and FPS/TPS [V]",nodeLabels:["I","II","III","IV"],nodeElements:[0,1,2,3],nodeValues:[1,2,3,4],targetOrder:[],requireElementMatch:!1,progress:0,cueTimer:0,cueActiveIdx:-1,solved:!0,startedAt:t};if(c==="memory_sequence"||c==="reverse_memory"){const d=B(e,3,4),p=Y([0,1,2,3],(s??137)+17).slice(0,d),g=c==="reverse_memory",f=g?[...p].reverse():p,A=["•","•","•","•"];return p.forEach((R,M)=>{A[R]=Ft[M]}),{kind:c,prompt:g?"REVERSE MEMORY CIPHER":"RESONANCE MEMORY CIPHER",subPrompt:g?"Observe the beacon sequence — then shoot Monoliths in REVERSE order (Press [E] to replay)":"Shoot Cipher Monoliths in sequence I → II → III using matching Magic Gun element ([E] replays)",nodeLabels:A,nodeElements:o,nodeValues:[1,2,3,4],targetOrder:f,requireElementMatch:!0,progress:0,cueTimer:.01,cueActiveIdx:p[0],solved:!1,startedAt:t}}if(c==="prime_sigil"){const d=Y(Dt,(s??41)+3).slice(0,2),p=Y(Bt,(s??41)+9).slice(0,2),g=Y([{v:d[0],p:!0},{v:d[1],p:!0},{v:p[0],p:!1},{v:p[1],p:!1}],(s??41)+21),f=g.map(R=>R.v),A=g.map((R,M)=>({idx:M,v:R.v,p:R.p})).filter(R=>R.p).sort((R,M)=>R.v-M.v).map(R=>R.idx);return{kind:c,prompt:"PRIME SIGIL LOCKDOWN",subPrompt:"Snipe ONLY the 2 PRIME NUMBERS in ascending order (Tip: Activate Chrono Stasis [3] + [Q]!)",nodeLabels:f.map(String),nodeElements:o,nodeValues:f,targetOrder:A,requireElementMatch:!1,progress:0,cueTimer:0,cueActiveIdx:-1,solved:!1,startedAt:t}}if(c==="ascending_math"){const d=Y([4,7,9,12,15,18,22,26],(s??73)+5).slice(0,4),p=d.map((f,A)=>({v:f,idx:A})).sort((f,A)=>f.v-A.v).map(f=>f.idx),g=d.map((f,A)=>{if(A%2===0){const M=Math.floor(f/2);return`${M}+${f-M}`}const R=3+A%4;return`${f+R}-${R}`});return{kind:c,prompt:"ASCENDING EQUATION CIPHER",subPrompt:"Solve & shoot all 4 Floating Equations from LOWEST to HIGHEST value!",nodeLabels:g,nodeElements:o,nodeValues:d,targetOrder:p,requireElementMatch:!1,progress:0,cueTimer:0,cueActiveIdx:-1,solved:!1,startedAt:t}}const a=6+(s??Math.floor(Math.random()*100))%7,r=9+((s??Math.floor(Math.random()*100))+5)%8,l=a+r,n=[a+3,r+4].map(d=>d===a||d===r?d+2:d),m=Y([{v:a,ok:!0},{v:r,ok:!0},{v:n[0],ok:!1},{v:n[1],ok:!1}],(s??99)+11),u=m.map((d,p)=>({idx:p,ok:d.ok})).filter(d=>d.ok).map(d=>d.idx);return{kind:"target_sum",prompt:`HARMONIC SUM LOCK = ${l}`,subPrompt:`Shoot the 2 Cipher Monoliths whose values SUM TO ${l}!`,nodeLabels:m.map(d=>String(d.v)),nodeElements:o,nodeValues:m.map(d=>d.v),targetOrder:u,requireElementMatch:!1,progress:0,cueTimer:0,cueActiveIdx:-1,solved:!1,startedAt:t}}const j=[{id:1,title:"TRIAL I · HARMONIC AWAKENING",subtitle:"Elemental Resonance & Working Memory",cognitiveFocus:"WORKING MEMORY + MATCHING",rulePrompt:"Match weapon element [1-4] to Enemy Aura for 2.4× Crit · Solve the 3-Node Memory Cipher!",atmosphere:0,inversionActive:!1,puzzleKind:"memory_sequence",puzzleLength:3,enemyWaves:[{type:0,element:0,angleDeg:-30,radius:10.5,hp:110},{type:0,element:1,angleDeg:35,radius:11.2,hp:110},{type:0,element:2,angleDeg:145,radius:11.5,hp:120}]},{id:2,title:"TRIAL II · THE MIRROR GEOMETRY",subtitle:"Spatial Ricochet & Shield Flanking",cognitiveFocus:"SPATIAL REASONING",rulePrompt:"Aegis Knights block frontal fire! Ricochet Helios Lance [1] off Mirror Prisms or flank in TPS [V]!",atmosphere:0,inversionActive:!1,puzzleKind:"target_sum",puzzleLength:2,enemyWaves:[{type:1,element:0,angleDeg:0,radius:9.2,hp:165},{type:1,element:1,angleDeg:180,radius:9.8,hp:165},{type:0,element:3,angleDeg:90,radius:12.2,hp:125},{type:0,element:2,angleDeg:-90,radius:12.2,hp:125}]},{id:3,title:"TRIAL III · PRIME SIGIL LOCKDOWN",subtitle:"Arithmetic Filtering Under Pressure",cognitiveFocus:"SPEED LOGIC",rulePrompt:"Snipe ONLY Prime Numbers in ascending order · Trigger Chrono Stasis [3]+[Q] to slow time!",atmosphere:2,inversionActive:!1,puzzleKind:"prime_sigil",puzzleLength:2,enemyWaves:[{type:2,element:2,angleDeg:-45,radius:12.5,hp:135},{type:2,element:1,angleDeg:45,radius:12.5,hp:135},{type:1,element:3,angleDeg:180,radius:10,hp:175},{type:0,element:0,angleDeg:130,radius:11.5,hp:130}]},{id:4,title:"TRIAL IV · POLARITY INVERSION",subtitle:"Executive Rule-Switching Matrix",cognitiveFocus:"COGNITIVE FLEXIBILITY",rulePrompt:"INVERSION ACTIVE! Strike with OPPOSITE element: Solar↔Cryo [1↔2] · Chrono↔Vortex [3↔4]!",atmosphere:1,inversionActive:!0,puzzleKind:"ascending_math",puzzleLength:4,enemyWaves:[{type:0,element:0,angleDeg:-20,radius:11,hp:150},{type:2,element:1,angleDeg:40,radius:12.2,hp:155},{type:1,element:2,angleDeg:160,radius:10.2,hp:190},{type:2,element:3,angleDeg:-140,radius:12.6,hp:155}]},{id:5,title:"TRIAL V · CONVERGENCE MATRIX",subtitle:"Reverse Memory & High-Intensity Combat",cognitiveFocus:"WORKING MEMORY + SPATIAL",rulePrompt:"Shoot the 4-Node Cipher in REVERSE order while neutralizing shielded Sentinels!",atmosphere:2,inversionActive:!1,puzzleKind:"reverse_memory",puzzleLength:4,enemyWaves:[{type:1,element:0,angleDeg:25,radius:9.8,hp:190},{type:1,element:3,angleDeg:-155,radius:9.8,hp:190},{type:2,element:1,angleDeg:115,radius:13,hp:160},{type:2,element:2,angleDeg:-65,radius:13,hp:160},{type:0,element:0,angleDeg:180,radius:12,hp:145}]},{id:6,title:"TRIAL VI · ARCHON OF LIGHT",subtitle:"Final Cognitive Sovereign Encounter",cognitiveFocus:"FULL SYNAPTIC MASTERY",rulePrompt:"Solve the Sanctum Cipher to shatter the Archon Aegis, then strike its rotating elemental core!",atmosphere:1,inversionActive:!1,puzzleKind:"prime_sigil",puzzleLength:2,enemyWaves:[{type:3,element:0,angleDeg:0,radius:1.5,hp:920},{type:0,element:1,angleDeg:120,radius:11.5,hp:130},{type:0,element:2,angleDeg:-120,radius:11.5,hp:130}]}];function Be(c){const e=["memory_sequence","prime_sigil","target_sum","ascending_math","reverse_memory"],t=e[(c-1)%e.length],s=c>=3&&c%2===1,i=(c-1)%3,o=Math.min(7,3+Math.floor(c*.8)),a=c%4===0,r=[];a&&r.push({type:3,element:c%4,angleDeg:0,radius:2,hp:750+c*90});for(let l=0;l<o;l++){const n=l%3;r.push({type:n,element:(l+c)%4,angleDeg:l*360/o+c*19,radius:9.5+l%3*2.1,hp:115+c*18+(n===1?45:0)})}return{id:c,title:`GAUNTLET WAVE ${c}`,subtitle:s?"Polarity Inversion Protocol":"Escalating Synaptic Trial",cognitiveFocus:s?"INVERSION + LOGIC":"ADAPTIVE COGNITION",rulePrompt:s?"INVERSION ACTIVE! Strike with OPPOSITE weapon element (1↔2, 3↔4) & crack the Cipher!":"Match weapon elements for 2.4× Resonant Crits · Ricochet off Mirror Prisms · Solve the Cipher!",atmosphere:i,inversionActive:s,puzzleKind:t,puzzleLength:Math.min(4,3+Math.floor(c/4)),enemyWaves:r}}const ke=[y(-4.55,1.56,-4.55),y(4.55,1.56,-4.55),y(4.55,1.56,4.55),y(-4.55,1.56,4.55)],kt=[y(18.2,2.9,2.45),y(-18.2,2.9,-2.45),y(2.45,2.9,18.2),y(-2.45,2.9,-18.2)];class _t{audio;phase="title";mode="trials";trialIndex=0;currentTrial=j[0];time=0;frameIndex=0;score=0;combo=1;comboTimer=0;bestScore=0;playerPos=y(0,.72,4.2);playerVel=y(0,0,0);yaw=0;pitch=-.04;grounded=!0;coyoteTimer=0;gaitPhase=0;lastFootstepCycle=0;hp=100;maxHp=100;shield=60;maxShield=60;shieldRegenDelay=0;invulnTimer=0;cameraMode="fps";cameraBlend=0;shoulderSide=1;currentFov=72;camera;prevCamera;cutReset=!0;aspect=16/9;weaponId=0;weaponCharges=[100,100,100,100];fireCooldown=0;specialCooldowns=[0,0,0,0];weaponRecoil=0;weaponSpin=0;swapFactor=0;muzzleFlash=0;adsFactor=0;dashCharges=2;dashMaxCharges=2;dashRecharge=0;dashRechargeTime=3;dashFactor=0;chronoTimer=0;timeDilation=0;pulseCooldown=0;pulseMaxCooldown=6.5;pulseOrigin=y(0,1.5,0);pulseRadius=0;pulseIntensity=0;pulseExposeTimer=0;damageFlash=0;surgeFlash=0;hitmarkerTimer=0;hitmarkerKind="normal";bannerText="";bannerSub="";bannerTimer=0;enemies=[];nextEntityId=1;ciphers=[];puzzle;beams=[];orbs=[];callouts=[];nextCalloutId=1;ricochetPreview=[];prismWall={active:!1,pos:y(0,-10,0),yaw:0,normal:y(0,0,-1),right:y(1,0,0),halfWidth:1.7,halfHeight:1.3,halfThick:.13,remainingTime:0,maxTime:10};keys=new Set;mouseFireHeld=!1;mouseAdsHeld=!1;mouseSensitivity=.0022;pointerLocked=!1;dragLookActive=!1;lastDragX=0;lastDragY=0;tracker=ht();trialCompleteTimer=0;onAtmosphereChange;constructor(e,t){this.audio=e,this.onAtmosphereChange=t,this.camera=nt(y(0,5.2,17.5),y(0,1.4,0),62,this.aspect),this.prevCamera={...this.camera},this.puzzle=de("none",0,0);try{const s=localStorage.getItem("aethermind_best_score");s&&(this.bestScore=parseInt(s,10)||0)}catch{}this.setupTitleShowcase()}setAspect(e){this.aspect=Math.max(.5,e)}setSensitivity(e){this.mouseSensitivity=B(e,6e-4,.006)}getSensitivity(){return this.mouseSensitivity}setPointerLocked(e){this.pointerLocked=e}getPhase(){return this.phase}getCameraMode(){return this.cameraMode}setCameraMode(e){this.cameraMode!==e&&(this.cameraMode=e,this.cutReset=!0)}toggleCameraMode(){this.setCameraMode(this.cameraMode==="fps"?"tps":"fps"),this.showBanner(this.cameraMode==="tps"?"THIRD-PERSON OPERATIVE":"FIRST-PERSON ARCANE SIGHT",this.cameraMode==="tps"?"Wider tactical awareness · Press [B] to swap shoulder":"Precision ray-traced weapon optics",2.1)}swapShoulder(){this.shoulderSide=-this.shoulderSide}pause(){this.phase==="playing"&&(this.phase="paused",this.mouseFireHeld=!1,this.mouseAdsHeld=!1,this.keys.clear())}resume(){this.phase==="paused"&&(this.phase="playing",this.cutReset=!0)}returnToTitle(){this.phase="title",this.mouseFireHeld=!1,this.mouseAdsHeld=!1,this.keys.clear(),this.setupTitleShowcase(),this.cutReset=!0}setupTitleShowcase(){this.enemies=[],this.beams=[],this.orbs=[],this.callouts=[],this.prismWall.active=!1,this.ciphers=ke.map((e,t)=>({index:t,pos:{...e},element:t,label:["I","II","III","IV"][t],value:t+1,state:t===0?1:0,pulse:t===0?.6:0,errorTimer:0})),this.spawnEnemy(3,0,y(0,3.2,-1.5),900),this.spawnEnemy(0,1,y(-8.5,2.6,-5.5),140),this.spawnEnemy(2,2,y(8.5,2.7,-5.5),140)}startGame(e,t){this.audio.unlock(),this.mode=e,t&&(this.cameraMode=t),this.cameraBlend=this.cameraMode==="tps"?1:0,this.phase="playing",this.score=0,this.combo=1,this.comboTimer=0,this.tracker=ht(),this.trialIndex=0,this.resetPlayerForTrial(),e==="sandbox"?this.loadSandbox():e==="gauntlet"?this.loadTrial(Be(1)):this.loadTrial(j[0]),this.cutReset=!0}nextTrial(){if(this.mode==="trials"){if(this.trialIndex++,this.trialIndex>=j.length){this.phase="victory";return}this.phase="playing",this.resetPlayerForTrial(),this.loadTrial(j[this.trialIndex])}else this.mode==="gauntlet"&&(this.trialIndex++,this.phase="playing",this.resetPlayerForTrial(),this.loadTrial(Be(this.trialIndex+1)));this.cutReset=!0}retryTrial(){this.phase="playing",this.resetPlayerForTrial(),this.mode==="sandbox"?this.loadSandbox():this.mode==="gauntlet"?this.loadTrial(Be(this.trialIndex+1)):this.loadTrial(j[this.trialIndex]),this.cutReset=!0}resetPlayerForTrial(){this.playerPos=y(0,.14,9.6),this.playerVel=y(0,0,0),this.yaw=0,this.pitch=-.02,this.grounded=!0,this.hp=this.maxHp,this.shield=this.maxShield,this.invulnTimer=3.2,this.weaponCharges=[100,100,100,100],this.specialCooldowns=[0,0,0,0],this.pulseCooldown=0,this.dashCharges=this.dashMaxCharges,this.chronoTimer=0,this.timeDilation=0,this.prismWall.active=!1,this.beams=[],this.orbs=[],this.callouts=[],this.damageFlash=0,this.surgeFlash=0,this.trialCompleteTimer=0}loadSandbox(){this.currentTrial={id:0,title:"SANCTUM RAY-TRACING LAB",subtitle:"Free-Roam Magic Weapons & Optics Sandbox",cognitiveFocus:"OPTICS & MAGIC SANDBOX",rulePrompt:"Switch guns [1-4], Abilities [Q], Synaptic Pulse [E], FPS/TPS [V], Settings/RT Lab [P]",atmosphere:0,inversionActive:!1,puzzleKind:"none",puzzleLength:0,enemyWaves:[]},this.enemies=[],this.puzzle=de("none",0,this.time),this.ciphers=ke.map((e,t)=>({index:t,pos:{...e},element:t,label:["I","II","III","IV"][t],value:t+1,state:0,pulse:0,errorTimer:0})),this.spawnEnemy(0,0,y(-6.2,2.3,-4.5),240),this.spawnEnemy(1,1,y(0,1.5,-5.2),280),this.spawnEnemy(2,2,y(6.2,2.4,-4.5),240),this.showBanner("RAY-TRACING SANCTUM LAB","Test all 4 Magic Guns, Mirror Ricochets & FPS/TPS [V]",3.6)}loadTrial(e){this.currentTrial=e,this.enemies=[],this.beams=[],this.orbs=[],this.onAtmosphereChange&&this.onAtmosphereChange(e.atmosphere),this.puzzle=de(e.puzzleKind,e.puzzleLength,this.time,Math.floor(Math.random()*1e5)),this.ciphers=ke.map((s,i)=>({index:i,pos:{...s},element:this.puzzle.nodeElements[i],label:this.puzzle.nodeLabels[i],value:this.puzzle.nodeValues[i],state:0,pulse:0,errorTimer:0})),e.puzzleKind!=="none"&&this.tracker.ciphersAttempted++;for(const s of e.enemyWaves){const i=s.angleDeg*Math.PI/180,o=Math.sin(i)*s.radius,a=-Math.cos(i)*s.radius,r=s.type===3?3.2:s.type===1?ae(o,a)+1.05:2.35;this.spawnEnemy(s.type,s.element,y(o,r,a),s.hp)}const t=this.enemies.find(s=>s.type===3);t&&!this.puzzle.solved&&(t.invulnerable=!0),this.showBanner(e.cognitiveFocus,e.rulePrompt,3.2)}spawnEnemy(e,t,s,i){const o=e===3?1.85:e===1?.92:.78;this.enemies.push({id:this.nextEntityId++,type:e,element:t,pos:{...s},vel:y(0,0,0),radius:o,yaw:Math.atan2(this.playerPos.x-s.x,this.playerPos.z-s.z),hp:i,maxHp:i,hitFlash:0,shieldActive:e===1,shieldBreakTimer:0,chillTimer:0,fireCooldown:3+Math.random()*2.4,strafeDir:Math.random()<.5?-1:1,strafeTimer:2+Math.random()*2.5,phase:Math.random()*Math.PI*2,bossPhase:1,bossElemTimer:11,bossStaggerTimer:0,invulnerable:!1})}onKeyDown(e){if(this.keys.add(e),this.phase!=="title"){if(e==="Escape"||e==="KeyP"){this.phase==="playing"?this.pause():this.phase==="paused"&&this.resume();return}this.phase==="playing"&&(e==="Digit1"?this.selectWeapon(0):e==="Digit2"?this.selectWeapon(1):e==="Digit3"?this.selectWeapon(2):e==="Digit4"?this.selectWeapon(3):e==="KeyV"?this.toggleCameraMode():e==="KeyB"?this.swapShoulder():e==="KeyQ"?this.triggerSpecialAbility():e==="KeyE"||e==="Tab"?this.triggerSynapticPulse():e==="KeyF"||e==="ControlLeft"||e==="KeyC"?this.triggerDash():e==="Space"?this.triggerJump():e==="KeyJ"&&this.fireActiveWeapon())}}onKeyUp(e){this.keys.delete(e)}onMouseMove(e,t,s){if(this.phase!=="playing"||!s&&!this.dragLookActive)return;const i=G(1,.56,this.adsFactor);this.yaw+=e*this.mouseSensitivity*i,this.pitch=B(this.pitch-t*this.mouseSensitivity*i,-1.32,1.32)}onMouseDown(e,t,s,i){this.phase==="playing"&&(this.audio.unlock(),e===0?(this.mouseFireHeld=!0,this.fireActiveWeapon(),i||(this.dragLookActive=!0,this.lastDragX=t,this.lastDragY=s)):e===2&&(this.mouseAdsHeld=!0))}onMouseUp(e){e===0?(this.mouseFireHeld=!1,this.dragLookActive=!1):e===2&&(this.mouseAdsHeld=!1)}onDragMove(e,t){if(!this.dragLookActive||this.pointerLocked||this.phase!=="playing")return;const s=e-this.lastDragX,i=t-this.lastDragY;this.lastDragX=e,this.lastDragY=t,this.onMouseMove(s*1.4,i*1.4,!1)}onWheel(e){if(this.phase!=="playing")return;const t=e>0?1:-1,s=(this.weaponId+t+4)%4;this.selectWeapon(s)}selectWeapon(e){e!==this.weaponId&&(this.weaponId=e,this.swapFactor=1,this.fireCooldown=Math.max(this.fireCooldown,.14))}update(e){const t=Math.min(e,.05);if(this.frameIndex++,this.prevCamera={pos:{...this.camera.pos},forward:{...this.camera.forward},right:{...this.camera.right},up:{...this.camera.up},fovY:this.camera.fovY,aspect:this.camera.aspect,tanHalfFov:this.camera.tanHalfFov},this.phase==="title"){this.time+=t,this.updateTitleCamera(t),this.updateTitleEntities(t);const o=this.buildRenderFrameState(t);return this.cutReset=!1,o}if(this.phase==="paused"||this.phase==="trial_complete"||this.phase==="victory"||this.phase==="defeat"){this.time+=t*.35;const o=this.buildRenderFrameState(t*.35);return this.cutReset=!1,o}this.time+=t,this.chronoTimer>0?(this.chronoTimer=Math.max(0,this.chronoTimer-t),this.timeDilation=F(this.timeDilation,1,9,t)):this.timeDilation=F(this.timeDilation,0,6,t),this.audio.setChronoMuffle(this.timeDilation);const s=t*G(1,.22,this.timeDilation);this.updatePlayer(t),this.updateCamera(t),this.updateWeaponsAndAbilities(t),this.updatePuzzleCues(t),this.updateEnemies(s),this.updateProjectilesAndBeams(t,s),this.updateCallouts(t),this.updateRicochetPreview(),this.checkTrialCompletion(t);const i=this.buildRenderFrameState(t);return this.cutReset=!1,i}updateTitleCamera(e){const t=this.time*.14,s=16.2+Math.sin(this.time*.25)*1.4,i=y(Math.sin(t)*s,4.4+Math.sin(this.time*.32)*.9,Math.cos(t)*s),o=y(0,1.8+Math.cos(this.time*.28)*.35,0);this.camera=nt(i,o,60,this.aspect),this.cameraBlend=0}updateTitleEntities(e){for(const t of this.enemies)if(t.phase+=e,t.type===3)t.pos.y=3.1+Math.sin(this.time*1.1)*.35,t.yaw=this.time*.45;else{const s=t.phase*.35+t.id*Math.PI;t.pos.x=Math.cos(s)*9.8,t.pos.z=Math.sin(s)*9.8,t.pos.y=2.4+Math.sin(this.time*1.8+t.id)*.28,t.yaw=Math.atan2(-t.pos.x,-t.pos.z)}for(const t of this.ciphers)t.pulse=.25+.25*Math.sin(this.time*2.2+t.index*1.5)}updatePlayer(e){this.keys.has("ArrowLeft")&&(this.yaw-=1.95*e),this.keys.has("ArrowRight")&&(this.yaw+=1.95*e),this.keys.has("ArrowUp")&&(this.pitch=B(this.pitch+1.95*.7*e,-1.3,1.3)),this.keys.has("ArrowDown")&&(this.pitch=B(this.pitch-1.95*.7*e,-1.3,1.3));let s=0,i=0;this.keys.has("KeyW")&&(s+=1),this.keys.has("KeyS")&&(s-=1),this.keys.has("KeyD")&&(i+=1),this.keys.has("KeyA")&&(i-=1);const o=y(Math.sin(this.yaw),0,-Math.cos(this.yaw)),a=y(Math.cos(this.yaw),0,Math.sin(this.yaw));let r=S(P(o,s),P(a,i));const l=Math.hypot(r.x,r.z);l>1e-4&&(r=P(r,1/l));const n=this.keys.has("ShiftLeft")||this.keys.has("ShiftRight"),m=wt(this.playerPos.x,this.playerPos.z,this.playerPos.y),u=(n?10.6:7.4)*(this.adsFactor>.3?.72:1)*(m?.85:1),d=this.grounded?14:5.2;this.playerVel.x=F(this.playerVel.x,r.x*u,d,e),this.playerVel.z=F(this.playerVel.z,r.z*u,d,e),this.playerVel.y-=24*e,this.playerPos=V(this.playerPos,this.playerVel,e),this.playerPos=lt(this.playerPos,.52,this.prismWall);const p=ae(this.playerPos.x,this.playerPos.z);this.playerPos.y<=p+.02&&this.playerVel.y<=0?(this.playerPos.y=p,this.playerVel.y=0,this.grounded=!0,this.coyoteTimer=.14):(this.grounded=!1,this.coyoteTimer=Math.max(0,this.coyoteTimer-e));const g=Math.hypot(this.playerVel.x,this.playerVel.z);if(this.grounded&&g>.6){this.gaitPhase+=e*g*1.45;const f=Math.floor(this.gaitPhase/Math.PI);f!==this.lastFootstepCycle&&(this.lastFootstepCycle=f,this.audio.playFootstep(m))}this.invulnTimer=Math.max(0,this.invulnTimer-e),this.dashFactor=F(this.dashFactor,0,7.5,e),this.dashCharges<this.dashMaxCharges&&(this.dashRecharge+=e,this.dashRecharge>=this.dashRechargeTime&&(this.dashRecharge=0,this.dashCharges++)),this.shieldRegenDelay>0?this.shieldRegenDelay-=e:this.shield<this.maxShield&&(this.shield=Math.min(this.maxShield,this.shield+14*e)),this.comboTimer>0&&(this.comboTimer-=e,this.comboTimer<=0&&(this.combo=1))}updateCamera(e){const t=this.cameraMode==="tps"?1:0;this.cameraBlend=F(this.cameraBlend,t,14,e);const s=O[this.weaponId],i=this.mouseAdsHeld?1:0;this.adsFactor=F(this.adsFactor,i,14,e);const o=G(72,s.adsFov,this.adsFactor)+this.dashFactor*9;this.currentFov=F(this.currentFov,o,12,e);const a=S(this.playerPos,y(0,1.66,0)),r=rt(a,this.yaw,this.pitch,this.currentFov,this.aspect),l=G(3.65,2.35,this.adsFactor),n=G(.72,.58,this.adsFactor)*this.shoulderSide,m=S(this.playerPos,y(0,1.72,0)),u=S(S(m,P(r.right,n)),P(r.forward,-l)),d=D(u,m),p=Math.hypot(d.x,d.y,d.z);let g=u;if(p>.05){const R=P(d,1/p),M=re(m,R,p+.35,void 0,!1);if(M.hit&&M.t<p+.25){const _=Math.max(.65,M.t-.32);g=V(m,R,_)}}const f=ae(g.x,g.z)+.42;g.y<f&&(g.y=f);const A=y(G(a.x,g.x,this.cameraBlend),G(a.y,g.y,this.cameraBlend),G(a.z,g.z,this.cameraBlend));this.camera=rt(A,this.yaw,this.pitch,this.currentFov,this.aspect)}updateWeaponsAndAbilities(e){this.fireCooldown=Math.max(0,this.fireCooldown-e),this.weaponRecoil=F(this.weaponRecoil,0,13,e),this.swapFactor=F(this.swapFactor,0,12,e),this.muzzleFlash=F(this.muzzleFlash,0,22,e),this.damageFlash=F(this.damageFlash,0,5.5,e),this.surgeFlash=F(this.surgeFlash,0,3.8,e),this.hitmarkerTimer=Math.max(0,this.hitmarkerTimer-e),this.bannerTimer=Math.max(0,this.bannerTimer-e),this.pulseExposeTimer=Math.max(0,this.pulseExposeTimer-e);const t=this.mode==="sandbox"?2.4:1;for(let s=0;s<4;s++){const i=O[s];this.weaponCharges[s]=Math.min(i.maxCharge,this.weaponCharges[s]+i.rechargeRate*e*(this.mode==="sandbox"?1.8:1)),this.specialCooldowns[s]=Math.max(0,this.specialCooldowns[s]-e*t)}this.pulseCooldown=Math.max(0,this.pulseCooldown-e*t),this.pulseIntensity>.005&&(this.pulseRadius+=28*e,this.pulseIntensity=Math.max(0,1-this.pulseRadius/38)),this.prismWall.active&&(this.prismWall.remainingTime-=e,this.prismWall.remainingTime<=0&&(this.prismWall.active=!1)),this.mouseFireHeld&&this.fireCooldown<=0&&this.fireActiveWeapon()}triggerJump(){(this.grounded||this.coyoteTimer>0)&&(this.playerVel.y=9.4,this.grounded=!1,this.coyoteTimer=0)}triggerDash(){if(this.dashCharges<=0)return;this.dashCharges--,this.dashFactor=1,this.invulnTimer=.34;const e=y(Math.sin(this.yaw),0,-Math.cos(this.yaw)),t=y(Math.cos(this.yaw),0,Math.sin(this.yaw));let s=y(0,0,0);this.keys.has("KeyW")&&(s=S(s,e)),this.keys.has("KeyS")&&(s=D(s,e)),this.keys.has("KeyD")&&(s=S(s,t)),this.keys.has("KeyA")&&(s=D(s,t)),Math.hypot(s.x,s.z)<.01&&(s=e),s=w(s),this.playerVel.x=s.x*19.5,this.playerVel.z=s.z*19.5,this.audio.playDash();for(const i of this.orbs)if(!i.fromPlayer&&W(i.pos,S(this.playerPos,y(0,1.2,0)))<4.5){this.tracker.dashDodges++,this.addCallout(S(this.playerPos,y(0,2.2,0)),"PHASE DODGE","+75","#4be3a8"),this.addScore(75);break}}triggerSynapticPulse(){this.pulseCooldown>0||(this.pulseCooldown=this.pulseMaxCooldown,this.pulseOrigin=S(this.playerPos,y(0,1.3,0)),this.pulseRadius=.2,this.pulseIntensity=1,this.pulseExposeTimer=5.5,this.audio.playSynapticPulse(),(this.puzzle.kind==="memory_sequence"||this.puzzle.kind==="reverse_memory")&&!this.puzzle.solved&&(this.puzzle.cueTimer=.01),this.showBanner("SYNAPTIC PULSE ACTIVE","Weakpoints exposed (+40% Crit) · Cipher sequence illuminated",2.4))}triggerSpecialAbility(){const e=O[this.weaponId];if(this.specialCooldowns[this.weaponId]>0)return;this.specialCooldowns[this.weaponId]=e.specialCooldown,this.audio.playSpecialAbility(this.weaponId);const t=this.computeCrosshairWorldTarget(),s=this.getMuzzleWorldPos();if(this.weaponId===0){this.weaponRecoil=1,this.muzzleFlash=1;const i=[...this.enemies].sort((o,a)=>W(o.pos,t)-W(a.pos,t)).slice(0,3);if(i.length===0)this.spawnBeam(s,t,L[0],.14,4.5,.45);else{const o=i[0];this.spawnBeam(s,o.pos,L[0],.15,5.2,.5),this.damageEnemy(o,135,0,!0,!1,o.pos),o.shieldActive&&(o.shieldActive=!1,o.shieldBreakTimer=6,this.addCallout(o.pos,"AEGIS SHATTERED!","SOLAR OVERDRIVE","#ffd060"));for(let a=1;a<i.length;a++)this.spawnBeam(o.pos,i[a].pos,L[0],.1,4.2,.46),this.damageEnemy(i[a],105,0,!0,!1,i[a].pos)}this.surgeFlash=.65,this.showBanner("SOLAR PRISM OVERDRIVE","Refracted beam shattered arcane armor!",2)}else if(this.weaponId===1){const i=w(y(Math.sin(this.yaw),0,-Math.cos(this.yaw))),o=V(this.playerPos,i,4.1),a=ae(o.x,o.z),r=P(i,-1),l=w(y(r.z,0,-r.x));this.prismWall={active:!0,pos:y(o.x,a+1.32,o.z),yaw:this.yaw,normal:r,right:l,halfWidth:1.7,halfHeight:1.3,halfThick:.13,remainingTime:10,maxTime:10},this.showBanner("MIRROR AEGIS CONJURED","Blocks plasma & reflects Solar Lance beams for 10s",2.4)}else if(this.weaponId===2)this.chronoTimer=4.6,this.weaponSpin+=Math.PI*2,this.showBanner("CHRONO STASIS FIELD","World time dilated to 22% · Decode & strike!",2.6);else{this.weaponRecoil=.95,this.muzzleFlash=1;const i=w(D(t,s));this.orbs.push({pos:{...s},vel:P(i,22),radius:.44,color:L[3],intensity:4.8,fromPlayer:!0,kind:"singularity",element:3,damage:110,age:0,maxAge:2.2}),this.showBanner("SINGULARITY COLLAPSE","Gravitational convergence pulls & breaks shields!",2.2)}}getMuzzleWorldPos(){if(this.cameraBlend<.5)return S(S(this.camera.pos,P(this.camera.forward,.72)),S(P(this.camera.right,G(.18,0,this.adsFactor)),P(this.camera.up,-.13)));const e=y(Math.sin(this.yaw),0,-Math.cos(this.yaw)),t=y(Math.cos(this.yaw),0,Math.sin(this.yaw));return S(S(this.playerPos,y(0,1.38,0)),S(P(e,.75),P(t,.25)))}computeCrosshairWorldTarget(){const e=this.camera.pos,t=this.camera.forward;let s=70;const i=re(e,t,s,this.prismWall,!0);i.hit&&(s=i.t);for(const o of this.enemies){const a=this.intersectSphere(e,t,o.pos,o.radius*1.15);a!==null&&a<s&&(s=a)}for(const o of this.ciphers){const a=this.intersectSphere(e,t,S(o.pos,y(0,.2,0)),.82);a!==null&&a<s&&(s=a)}return V(e,t,s)}fireActiveWeapon(){const e=O[this.weaponId];if(this.fireCooldown>0||this.weaponCharges[this.weaponId]<e.chargeCost)return;this.fireCooldown=e.fireInterval,this.weaponCharges[this.weaponId]=Math.max(0,this.weaponCharges[this.weaponId]-e.chargeCost),this.weaponRecoil=Math.min(1,this.weaponRecoil+e.recoilKick),this.muzzleFlash=1,this.tracker.shotsFired++,this.audio.playWeaponFire(this.weaponId,this.timeDilation),this.weaponId===2?this.weaponSpin+=Math.PI/3:this.weaponId===0&&(this.weaponSpin+=.9);const t=this.getMuzzleWorldPos(),s=this.computeCrosshairWorldTarget(),i=w(D(s,t));if(this.weaponId===0)this.fireRicochetBeam(t,i,e.baseDamage,2);else if(this.weaponId===1){const o=G(.068,.036,this.adsFactor);for(let a=0;a<7;a++){const r=a/6*Math.PI*2,l=a===0?0:o*(.6+.4*(a%2)),n=w(S(i,S(P(this.camera.right,Math.cos(r)*l),P(this.camera.up,Math.sin(r)*l))));this.fireHitscanShot(t,n,e.baseDamage,1,.032,.16)}}else this.weaponId===2?this.fireHitscanShot(t,i,e.baseDamage,2,.055,.24):this.orbs.push({pos:{...t},vel:P(i,25),radius:.28,color:L[3],intensity:3.6,fromPlayer:!0,kind:"vortex",element:3,damage:e.baseDamage,age:0,maxAge:2.6})}fireRicochetBeam(e,t,s,i){let o=e,a=w(t),r=!1;for(let l=0;l<=i;l++){const n=this.traceShotSegment(o,a,65,!0);if(this.spawnBeam(o,n.pos,L[0],r?.075:.052,r?4.4:3.2,.24),n.enemy){this.damageEnemy(n.enemy,s,0,r,!1,n.pos);break}if(n.cipher){this.handleCipherHit(n.cipher,0);break}if(n.worldHit&&(n.worldHit.kind==="mirror"||n.worldHit.kind==="prism_wall")&&l<i)r=!0,this.spawnImpactOrb(n.pos,L[0],.22,.2),a=w(mt(a,n.worldHit.normal)),o=V(n.pos,n.worldHit.normal,.05);else{this.spawnImpactOrb(n.pos,L[0],.16,.16);break}}}fireHitscanShot(e,t,s,i,o,a){const r=this.traceShotSegment(e,t,62,!1);this.spawnBeam(e,r.pos,L[i],o,2.8,a),this.spawnImpactOrb(r.pos,L[i],.18,.18),r.enemy?this.damageEnemy(r.enemy,s,i,!1,!1,r.pos):r.cipher&&this.handleCipherHit(r.cipher,i)}traceShotSegment(e,t,s,i){const o=re(e,t,s,this.prismWall,i);let a=o.hit?o.t:s,r,l;for(const n of this.enemies){const m=this.intersectSphere(e,t,n.pos,n.radius*1.18);m!==null&&m<a&&(a=m,r=n,l=void 0)}for(const n of this.ciphers){const m=this.intersectSphere(e,t,S(n.pos,y(0,.25,0)),.85);m!==null&&m<a&&(a=m,l=n,r=void 0)}return{pos:V(e,t,a),t:a,enemy:r,cipher:l,worldHit:!r&&!l?o:void 0}}damageEnemy(e,t,s,i,o,a){if(this.tracker.shotsHit++,e.invulnerable){this.hitmarkerTimer=.22,this.hitmarkerKind="blocked",this.audio.playHit("blocked"),this.addCallout(a,"SEALED — SOLVE CIPHER!",void 0,"#e6b14a");return}if(e.shieldActive&&!o){const f=y(Math.sin(e.yaw),0,Math.cos(e.yaw)),A=w(D(a,e.pos));if(k(f,A)>.25&&!i){this.hitmarkerTimer=.22,this.hitmarkerKind="blocked",this.audio.playHit("blocked"),this.addCallout(a,"AEGIS BLOCKED","FLANK OR RICOCHET!","#9eb0c4");return}}const r=zt(s,e.element,this.currentTrial.inversionActive);let l=r.multiplier,n=r.label==="NORMAL"?"":r.label,m="#f4efe6";r.label==="RESONANT"||r.label==="INVERTED"?(this.tracker.resonantHits++,m="#ffd262"):r.label==="RESIST"&&(this.tracker.resistHits++,m="#ff6b52");const u=y(Math.sin(e.yaw),0,Math.cos(e.yaw)),d=w(D(a,e.pos));let p=!1;e.type===1&&k(u,d)<-.25&&(l*=2.1,p=!0,this.tracker.flankCrits++,n="FLANK CORE!",m="#4be3a8"),i&&(l*=3,this.tracker.ricochetHits++,n="RICOCHET CRIT!",m="#ffd86b",this.surgeFlash=.55),this.pulseExposeTimer>0&&(l*=1.4),e.bossStaggerTimer>0&&(l*=1.8),s===1&&(e.chillTimer=3.2);const g=Math.round(t*l);e.hp-=g,e.hitFlash=1,this.hitmarkerTimer=.22,e.hp<=0?(this.hitmarkerKind=i?"ricochet":"crit",this.audio.playHit(i?"ricochet":"kill")):i?(this.hitmarkerKind="ricochet",this.audio.playHit("ricochet")):l>=2||p?(this.hitmarkerKind="crit",this.audio.playHit("crit")):(this.hitmarkerKind="normal",this.audio.playHit("normal")),this.addCallout(S(a,y(0,.45,0)),`${g}`,n||void 0,m,l>=2.2?1.25:1),e.type===3&&e.hp>0&&(e.bossPhase===1&&e.hp/e.maxHp<.62?(e.bossPhase=2,e.invulnerable=!0,this.puzzle=de("target_sum",2,this.time,Math.floor(this.time*1e3)),this.applyPuzzleToCiphers(),this.tracker.ciphersAttempted++,this.showBanner("ARCHON AEGIS SEALED!",this.puzzle.subPrompt,4.2)):e.bossPhase===2&&e.hp/e.maxHp<.32&&(e.bossPhase=3,this.currentTrial={...this.currentTrial,inversionActive:!0},this.onAtmosphereChange&&this.onAtmosphereChange(1),this.showBanner("ECLIPSE INVERSION FINALE!","Archon inverted polarity — strike with OPPOSITE element!",4.2))),e.hp<=0&&this.handleEnemyKilled(e,i)}handleEnemyKilled(e,t){this.spawnImpactOrb(e.pos,L[e.element],e.radius*1.4,.42),this.enemies=this.enemies.filter(i=>i.id!==e.id);const s=(e.type===3?1500:e.type===1?350:220)*(t?2:1);if(this.combo=Math.min(8,this.combo+1),this.comboTimer=6.5,this.addScore(s),this.shield=Math.min(this.maxShield,this.shield+14),this.mode==="sandbox"){const i=(e.element+1)%4;this.spawnEnemy(e.type,i,y(e.pos.x,e.pos.y,e.pos.z),e.maxHp),this.addCallout(S(e.pos,y(0,1.2,0)),"CONSTRUCT REFORMED","SANDBOX LAB","#4fd1e8")}}applyPuzzleToCiphers(){for(let e=0;e<this.ciphers.length;e++)this.ciphers[e].element=this.puzzle.nodeElements[e],this.ciphers[e].label=this.puzzle.nodeLabels[e],this.ciphers[e].value=this.puzzle.nodeValues[e],this.ciphers[e].state=0,this.ciphers[e].pulse=0,this.ciphers[e].errorTimer=0}handleCipherHit(e,t){if(this.mode==="sandbox"){e.state=1,e.pulse=1,this.audio.playCipherStep(e.index,!1,!1),this.addCallout(S(e.pos,y(0,1.3,0)),`${O[e.element].elementName} RESONANCE`,void 0,"#ffd262");return}if(this.puzzle.solved||this.puzzle.targetOrder.length===0)return;const s=this.puzzle.targetOrder[this.puzzle.progress],i=this.puzzle.kind==="target_sum",o=this.puzzle.targetOrder.slice(this.puzzle.progress),a=i?o.includes(e.index)&&e.state!==2:e.index===s,r=!this.puzzle.requireElementMatch||t===e.element;if(a&&r){if(i&&e.index!==s){const n=this.puzzle.targetOrder.indexOf(e.index,this.puzzle.progress);n>=0&&(this.puzzle.targetOrder[n]=s,this.puzzle.targetOrder[this.puzzle.progress]=e.index)}e.state=2,e.pulse=1,this.puzzle.progress++;const l=this.puzzle.progress>=this.puzzle.targetOrder.length;if(this.audio.playCipherStep(this.puzzle.progress-1,l,!1),this.timeDilation>.3&&this.tracker.chronoSolves++,l){this.puzzle.solved=!0;const n=Math.max(1,this.time-this.puzzle.startedAt);this.tracker.solveTimesSec.push(n),this.puzzle.kind==="memory_sequence"||this.puzzle.kind==="reverse_memory"?this.tracker.ciphersSolvedPerfect++:this.tracker.mathSolved++,this.onCipherSolved()}else this.addCallout(S(e.pos,y(0,1.35,0)),`CIPHER ${this.puzzle.progress}/${this.puzzle.targetOrder.length}`,"+150 SYNAPSE","#4be3a8"),this.addScore(150)}else{e.state=3,e.errorTimer=1.1,e.pulse=1,this.audio.playCipherStep(0,!1,!0),this.puzzle.kind==="memory_sequence"||this.puzzle.kind==="reverse_memory"?this.tracker.cipherMistakes++:this.tracker.mathMistakes++,this.puzzle.progress=0;for(const n of this.ciphers)n.state===2&&(n.state=0);(this.puzzle.kind==="memory_sequence"||this.puzzle.kind==="reverse_memory")&&(this.puzzle.cueTimer=.01);const l=r?"WRONG SEQUENCE!":`USE ${O[e.element].elementName} [${e.element+1}]!`;this.addCallout(S(e.pos,y(0,1.4,0)),l,"CIPHER RESET","#ff5c47")}}onCipherSolved(){this.surgeFlash=1,this.combo=Math.min(8,this.combo+2),this.comboTimer=8,this.addScore(550),this.hp=Math.min(this.maxHp,this.hp+20),this.shield=this.maxShield;for(const e of this.enemies)e.shieldActive=!1,e.shieldBreakTimer=9,e.invulnerable&&(e.invulnerable=!1,e.bossStaggerTimer=8.5),e.hp-=e.type===3?95:55,e.hitFlash=1,this.spawnBeam(y(0,2.5,0),e.pos,L[0],.12,4.5,.55),e.hp<=0&&this.handleEnemyKilled(e,!1);this.showBanner("CIPHER SOLVED · HARMONIC SURGE!","Enemy Shields Shattered · +550 Synaptic Bonus!",3.2)}updatePuzzleCues(e){for(const t of this.ciphers)t.pulse=F(t.pulse,0,3.2,e),t.errorTimer>0&&(t.errorTimer-=e,t.errorTimer<=0&&t.state===3&&(t.state=0));if((this.puzzle.kind==="memory_sequence"||this.puzzle.kind==="reverse_memory")&&!this.puzzle.solved&&this.puzzle.cueTimer>0){this.puzzle.cueTimer+=e;const t=this.puzzle.kind==="reverse_memory"?[...this.puzzle.targetOrder].reverse():this.puzzle.targetOrder,i=Math.floor(this.puzzle.cueTimer/.92);if(i<t.length){const o=t[i];this.puzzle.cueActiveIdx=o;for(const a of this.ciphers)a.state!==2&&a.state!==3&&(a.state=a.index===o?1:0,a.index===o&&(a.pulse=.85))}else{this.puzzle.cueTimer=0,this.puzzle.cueActiveIdx=-1;for(const o of this.ciphers)o.state===1&&(o.state=0)}}}updateEnemies(e){const t=S(this.playerPos,y(0,1.25,0));for(const s of this.enemies){s.phase+=e,s.hitFlash=F(s.hitFlash,0,8,e),s.chillTimer=Math.max(0,s.chillTimer-e),s.bossStaggerTimer=Math.max(0,s.bossStaggerTimer-e),s.shieldBreakTimer>0&&(s.shieldBreakTimer-=e,s.shieldBreakTimer<=0&&s.type===1&&(s.shieldActive=!0)),s.type===3&&(s.bossElemTimer-=e,s.bossElemTimer<=0&&(s.bossElemTimer=10.5,s.element=(s.element+1)%4,this.addCallout(S(s.pos,y(0,2.2,0)),`ELEMENT SHIFT: ${O[s.element].elementName}`,void 0,O[s.element].accentHex)));const i=s.chillTimer>0?.52:1,o=D(t,s.pos),a=Math.hypot(o.x,o.z),r=Math.atan2(o.x,o.z),l=s.type===1?2.1:5.2;let n=r-s.yaw;for(;n>Math.PI;)n-=Math.PI*2;for(;n<-Math.PI;)n+=Math.PI*2;if(s.yaw+=B(n,-l*e*i,l*e*i),this.mode==="sandbox"){s.pos.y+=Math.sin(s.phase*2)*.25*e;continue}s.strafeTimer-=e,s.strafeTimer<=0&&(s.strafeTimer=2.2+Math.random()*2.4,s.strafeDir=-s.strafeDir);const m=a>.1?y(o.x/a,0,o.z/a):y(0,0,1),u=y(-m.z,0,m.x);let d=3.2*i,p=y(0,0,0);if(s.type===0){const f=a<8.5?-.6:a>13.5?.8:0;p=P(S(P(m,f),P(u,s.strafeDir*.85)),d),s.pos.y=F(s.pos.y,2.45+Math.sin(s.phase*2.3)*.35,4,e)}else if(s.type===1){d=2.6*i;const f=a>6.5?.9:a<4.5?-.3:.15;p=P(S(P(m,f),P(u,s.strafeDir*.35)),d);const A=ae(s.pos.x,s.pos.z)+1.05;s.pos.y=F(s.pos.y,A,8,e)}else if(s.type===2){d=4.9*i;const f=a<10?-.7:a>15?.75:0;p=P(S(P(m,f),P(u,s.strafeDir)),d),s.pos.y=F(s.pos.y,2.75+Math.sin(s.phase*3.1)*.45,5,e)}else{const f=this.time*.25,A=y(Math.cos(f)*3.2,3.2+Math.sin(s.phase*1.4)*.35,Math.sin(f)*3.2);p=P(D(A,s.pos),1.4*i)}s.vel.x=F(s.vel.x,p.x,4,e),s.vel.z=F(s.vel.z,p.z,4,e),s.pos.x+=s.vel.x*e,s.pos.z+=s.vel.z*e,s.type===3&&(s.pos.y+=p.y*e);const g=lt(s.pos,s.radius*.85,this.prismWall);if(s.pos.x=g.x,s.pos.z=g.z,s.bossStaggerTimer<=0&&(s.fireCooldown-=e*i,s.fireCooldown<=0&&a<26)){s.fireCooldown=s.type===3?1.65:s.type===2?2.1:2.9+Math.random()*1.2;const f=w(D(t,s.pos)),A=s.type===2?14.5:s.type===3?13:11.5,R=s.type===3?3:s.type===2?2:1;for(let M=0;M<R;M++){const _=R===1?0:(M-(R-1)*.5)*.14,H=w(S(f,P(u,_)));this.orbs.push({pos:V(s.pos,H,s.radius+.3),vel:P(H,A),radius:s.type===3?.32:.22,color:L[s.element],intensity:3.6,fromPlayer:!1,kind:"enemy_plasma",element:s.element,damage:s.type===3?16:12,age:0,maxAge:4.5})}}}}updateProjectilesAndBeams(e,t){for(let i=this.beams.length-1;i>=0;i--)this.beams[i].age+=e,this.beams[i].age>=this.beams[i].maxAge&&this.beams.splice(i,1);const s=S(this.playerPos,y(0,1.15,0));for(let i=this.orbs.length-1;i>=0;i--){const o=this.orbs[i],a=o.fromPlayer?e:t;if(o.age+=a,o.age>=o.maxAge){(o.kind==="vortex"||o.kind==="singularity")&&this.detonateVortex(o),this.orbs.splice(i,1);continue}if(o.kind==="explosion"){o.radius+=5.5*e,o.intensity=Math.max(0,o.intensity*(1-e*3.8));continue}const r={...o.pos};if(o.pos=V(o.pos,o.vel,a),o.kind==="singularity"||o.kind==="vortex"){const m=o.kind==="singularity"?10.5:5.5,u=o.kind==="singularity"?18:8.5;for(const d of this.enemies){const p=W(d.pos,o.pos);if(p<m&&p>.4){const g=w(D(o.pos,d.pos));d.vel=V(d.vel,g,u*e)}}}const l=D(o.pos,r),n=Math.hypot(l.x,l.y,l.z);if(n>1e-4){const m=re(r,P(l,1/n),n+o.radius*.5,this.prismWall,!1);if(m.hit){o.kind==="vortex"||o.kind==="singularity"?(o.pos=m.pos,this.detonateVortex(o)):m.kind==="prism_wall"&&(this.spawnImpactOrb(m.pos,L[1],.35,.24),this.addCallout(m.pos,"AEGIS BLOCKED",void 0,"#4fd1e8",.85)),this.orbs.splice(i,1);continue}}if(o.fromPlayer){let m=!1;for(const u of this.enemies)if(W(o.pos,u.pos)<u.radius+o.radius+.35){this.detonateVortex(o),m=!0;break}if(!m){for(const u of this.ciphers)if(W(o.pos,S(u.pos,y(0,.25,0)))<1.05){this.handleCipherHit(u,o.element),this.detonateVortex(o),m=!0;break}}m&&this.orbs.splice(i,1)}else W(o.pos,s)<.72+o.radius&&(this.damagePlayer(o.damage),this.orbs.splice(i,1))}}detonateVortex(e){const t=e.kind==="singularity"?10.5:5.6;this.spawnImpactOrb(e.pos,L[3],e.kind==="singularity"?1.2:.75,.42),this.audio.playHit("crit");for(const s of[...this.enemies]){const i=W(s.pos,e.pos);if(i<=t){const o=B(1-i/t*.45,.45,1);if(e.kind==="singularity"){const a=D(e.pos,s.pos);s.pos=V(s.pos,a,.45),s.shieldActive&&(s.shieldActive=!1,s.shieldBreakTimer=7)}this.damageEnemy(s,e.damage*o,3,!1,!0,s.pos)}}}damagePlayer(e){if(this.invulnTimer>0||this.mode==="sandbox")return;this.damageFlash=1,this.shieldRegenDelay=3.2,this.audio.playPlayerDamage();let t=e;if(this.shield>0){const s=Math.min(this.shield,t);this.shield-=s,t-=s}t>0&&(this.hp=Math.max(0,this.hp-t)),this.hp<=0&&(this.phase="defeat",this.mouseFireHeld=!1,this.mouseAdsHeld=!1)}updateRicochetPreview(){if(this.weaponId!==0){this.ricochetPreview=[];return}const e=this.getMuzzleWorldPos(),t=this.computeCrosshairWorldTarget(),s=w(D(t,e)),i=It(e,s,2,this.prismWall);this.ricochetPreview=i.bounced?i.points:[]}checkTrialCompletion(e){this.mode!=="sandbox"&&(this.enemies.length===0&&(this.puzzle.solved||this.puzzle.kind==="none")?(this.trialCompleteTimer+=e,this.trialCompleteTimer>=1.25&&(this.addScore(400),this.mode==="trials"&&this.trialIndex>=j.length-1?this.phase="victory":this.phase="trial_complete",this.mouseFireHeld=!1,this.mouseAdsHeld=!1)):this.enemies.length===0&&!this.puzzle.solved&&this.bannerTimer<=0&&this.showBanner("CONSTRUCTS NEUTRALIZED",`Complete the Cipher to finish: ${this.puzzle.prompt}`,3))}addScore(e){if(this.score+=Math.round(e*this.combo),this.score>this.bestScore){this.bestScore=this.score;try{localStorage.setItem("aethermind_best_score",String(this.bestScore))}catch{}}}spawnBeam(e,t,s,i,o,a){this.beams.push({start:{...e},end:{...t},color:{...s},radius:i,age:0,maxAge:a,intensity:o}),this.beams.length>8&&this.beams.shift()}spawnImpactOrb(e,t,s,i){this.orbs.push({pos:{...e},vel:y(0,0,0),radius:s,color:{...t},intensity:4,fromPlayer:!0,kind:"explosion",element:0,damage:0,age:0,maxAge:i})}addCallout(e,t,s,i="#f5eedc",o=1){this.callouts.push({id:this.nextCalloutId++,worldPos:{...e},text:t,subText:s,color:i,age:0,maxAge:1.25,scale:o}),this.callouts.length>18&&this.callouts.shift()}updateCallouts(e){for(let t=this.callouts.length-1;t>=0;t--){const s=this.callouts[t];s.age+=e,s.worldPos.y+=.65*e,s.age>=s.maxAge&&this.callouts.splice(t,1)}}showBanner(e,t,s=3){this.bannerText=e,this.bannerSub=t,this.bannerTimer=s}intersectSphere(e,t,s,i){const o=D(e,s),a=k(o,t),r=k(o,o)-i*i,l=a*a-r;if(l<0)return null;const n=-a-Math.sqrt(l);return n>.05?n:null}buildRenderFrameState(e){const t=this.enemies.map(l=>({active:!0,pos:l.pos,radius:l.radius,type:l.type,element:l.element,yaw:l.yaw,hpFrac:B(l.hp/l.maxHp,0,1),hitFlash:l.hitFlash,shieldActive:l.shieldActive,phase:l.phase})),s=this.ciphers.map(l=>({active:!0,pos:l.pos,element:l.element,state:l.state,pulse:l.pulse})),i=this.beams.map(l=>{const n=B(1-l.age/l.maxAge,0,1);return{active:!0,start:l.start,end:l.end,color:l.color,radius:l.radius*(.4+.6*n),intensity:l.intensity*n*n}}),o=this.orbs.slice(0,12).map(l=>({active:!0,pos:l.pos,radius:l.radius,color:l.color,intensity:l.intensity,kind:l.kind==="singularity"?1:l.kind==="explosion"?2:l.fromPlayer?0:3})),a=[];if(this.phase==="playing"){const l=this.getMuzzleWorldPos(),n=L[this.weaponId];a.push({pos:l,color:n,intensity:1.4+this.muzzleFlash*9,radius:5.5+this.muzzleFlash*9})}for(const l of this.orbs){if(a.length>=6)break;a.push({pos:l.pos,color:l.color,intensity:l.intensity*1.45,radius:9})}for(const l of this.enemies){if(a.length>=6)break;a.push({pos:l.pos,color:L[l.element],intensity:l.type===3?6.5:2.6,radius:l.type===3?16:8.5})}for(const l of kt){if(a.length>=8)break;const n=.85+.2*Math.sin(this.time*9.2+l.x);a.push({pos:l,color:y(1,.54,.18),intensity:4.8*n,radius:14.5})}const r=Math.hypot(this.playerVel.x,this.playerVel.z);return{time:this.time,dt:e,frameIndex:this.frameIndex,camera:this.camera,prevCamera:this.prevCamera,cameraBlend:this.cameraBlend,cutReset:this.cutReset,timeDilation:this.timeDilation,damageFlash:this.damageFlash,surgeFlash:this.surgeFlash,pulseOrigin:this.pulseOrigin,pulseRadius:this.pulseRadius,pulseIntensity:this.pulseIntensity,player:{pos:this.playerPos,yaw:this.yaw,pitch:this.pitch,speed:r,gaitPhase:this.gaitPhase,airborne:this.grounded?0:1,weaponId:this.weaponId,recoil:this.weaponRecoil,adsFactor:this.adsFactor,swapFactor:this.phase==="title"?2:this.swapFactor,weaponSpin:this.weaponSpin,muzzleFlash:this.muzzleFlash,dashFactor:this.dashFactor,hpFrac:B(this.hp/this.maxHp,0,1),shoulderSide:this.shoulderSide},enemies:t,ciphers:s,beams:i,orbs:o,lights:a,prismWall:this.prismWall}}getHudSnapshot(){const e=this.enemies.find(t=>t.type===3);return{phase:this.phase,mode:this.mode,trialIndex:this.trialIndex,trialTotal:this.mode==="trials"?j.length:this.trialIndex+1,trialTitle:this.currentTrial.title,trialSubtitle:this.currentTrial.subtitle,cognitiveFocus:this.currentTrial.cognitiveFocus,rulePrompt:this.currentTrial.rulePrompt,inversionActive:this.currentTrial.inversionActive,puzzle:this.puzzle,score:this.score,combo:this.combo,bestScore:this.bestScore,hp:Math.ceil(this.hp),maxHp:this.maxHp,shield:Math.ceil(this.shield),maxShield:this.maxShield,weaponId:this.weaponId,weaponCharges:[...this.weaponCharges],specialCooldowns:[...this.specialCooldowns],specialMaxCooldowns:O.map(t=>t.specialCooldown),pulseCooldown:this.pulseCooldown,pulseMaxCooldown:this.pulseMaxCooldown,dashCharges:this.dashCharges,dashMaxCharges:this.dashMaxCharges,dashRechargeFrac:this.dashRecharge/this.dashRechargeTime,timeDilation:this.timeDilation,cameraMode:this.cameraMode,shoulderSide:this.shoulderSide,adsFactor:this.adsFactor,pointerLocked:this.pointerLocked,hitmarkerTimer:this.hitmarkerTimer,hitmarkerKind:this.hitmarkerKind,enemiesRemaining:this.enemies.length,bossActive:!!e,bossName:"ARCHON OF LIGHT",bossHpFrac:e?B(e.hp/e.maxHp,0,1):0,bossElement:e?e.element:0,bossInvulnerable:e?e.invulnerable:!1,metrics:Lt(this.tracker),camera:this.camera,enemies:this.enemies,ciphers:this.ciphers,callouts:this.callouts,ricochetPreview:this.ricochetPreview,bannerText:this.bannerText,bannerSub:this.bannerSub,bannerTimer:this.bannerTimer,pulseExposeTimer:this.pulseExposeTimer,atmosphereHint:this.currentTrial.atmosphere}}}class Nt{ctx=null;masterGain=null;reverbNode=null;ambientGain=null;noiseBuffer=null;volume=.65;muted=!1;initialized=!1;unlock(){if(this.initialized){this.ctx&&this.ctx.state==="suspended"&&this.ctx.resume().catch(()=>{});return}try{const e=window.AudioContext||window.webkitAudioContext;if(!e)return;const t=new e;this.ctx=t;const s=t.createGain();s.gain.value=this.muted?0:this.volume,s.connect(t.destination),this.masterGain=s;const i=t.sampleRate,o=t.createBuffer(1,i*2,i),a=o.getChannelData(0);for(let u=0;u<a.length;u++)a[u]=Math.random()*2-1;this.noiseBuffer=o;const r=Math.floor(i*1.65),l=t.createBuffer(2,r,i);for(let u=0;u<2;u++){const d=l.getChannelData(u);for(let p=0;p<r;p++){const g=p/r,f=Math.pow(1-g,2.8);d[p]=(Math.random()*2-1)*f*(p<120?p/120:1)}}const n=t.createConvolver();n.buffer=l;const m=t.createGain();m.gain.value=.28,n.connect(m),m.connect(s),this.reverbNode=n,this.startAmbientBed(),this.initialized=!0}catch{}}startAmbientBed(){if(!this.ctx||!this.masterGain||!this.noiseBuffer)return;const e=this.ctx,t=e.createGain();t.gain.value=.045,t.connect(this.masterGain),this.ambientGain=t;const s=e.createBufferSource();s.buffer=this.noiseBuffer,s.loop=!0;const i=e.createBiquadFilter();i.type="bandpass",i.frequency.value=280,i.Q.value=2.2,s.connect(i),i.connect(t),s.start();for(const o of[73.42,110]){const a=e.createOscillator();a.type="sine",a.frequency.value=o;const r=e.createGain();r.gain.value=.14,a.connect(r),r.connect(t),a.start()}}setVolume(e){this.volume=Math.max(0,Math.min(1,e)),this.masterGain&&this.ctx&&this.masterGain.gain.setTargetAtTime(this.muted?0:this.volume,this.ctx.currentTime,.03)}setMuted(e){this.muted=e,this.masterGain&&this.ctx&&this.masterGain.gain.setTargetAtTime(e?0:this.volume,this.ctx.currentTime,.03)}isMuted(){return this.muted}getVolume(){return this.volume}route(e,t=.25){if(this.masterGain&&(e.connect(this.masterGain),this.reverbNode&&t>0)){const s=this.ctx.createGain();s.gain.value=t,e.connect(s),s.connect(this.reverbNode)}}playWeaponFire(e,t=0){if(!this.ctx||!this.masterGain||this.muted)return;const s=this.ctx,i=s.currentTime,o=1-t*.28;if(e===0){const a=s.createOscillator(),r=s.createGain();a.type="sawtooth",a.frequency.setValueAtTime(920*o,i),a.frequency.exponentialRampToValueAtTime(145*o,i+.16);const l=s.createBiquadFilter();l.type="lowpass",l.frequency.setValueAtTime(3600,i),l.frequency.exponentialRampToValueAtTime(420,i+.16),r.gain.setValueAtTime(.24,i),r.gain.exponentialRampToValueAtTime(.001,i+.18),a.connect(l),l.connect(r),this.route(r,.35),a.start(i),a.stop(i+.19);const n=s.createOscillator(),m=s.createGain();n.type="sine",n.frequency.setValueAtTime(160*o,i),n.frequency.exponentialRampToValueAtTime(42,i+.12),m.gain.setValueAtTime(.32,i),m.gain.exponentialRampToValueAtTime(.001,i+.14),n.connect(m),this.route(m,.15),n.start(i),n.stop(i+.15)}else if(e===1){this.playNoiseBurst(.18,2200*o,"bandpass",.3,.35);for(let l=0;l<3;l++){const n=s.createOscillator(),m=s.createGain();n.type="triangle",n.frequency.setValueAtTime((1600+l*520)*o,i+l*.012),n.frequency.exponentialRampToValueAtTime(640*o,i+.15),m.gain.setValueAtTime(.1,i+l*.012),m.gain.exponentialRampToValueAtTime(.001,i+.16),n.connect(m),this.route(m,.45),n.start(i+l*.012),n.stop(i+.17)}const a=s.createOscillator(),r=s.createGain();a.type="sine",a.frequency.setValueAtTime(125,i),a.frequency.exponentialRampToValueAtTime(34,i+.22),r.gain.setValueAtTime(.38,i),r.gain.exponentialRampToValueAtTime(.001,i+.24),a.connect(r),this.route(r,.2),a.start(i),a.stop(i+.25)}else if(e===2){this.playNoiseBurst(.14,950*o,"lowpass",.34,.4);const a=s.createOscillator(),r=s.createGain();a.type="triangle",a.frequency.setValueAtTime(240*o,i),a.frequency.exponentialRampToValueAtTime(48,i+.24),r.gain.setValueAtTime(.42,i),r.gain.exponentialRampToValueAtTime(.001,i+.26),a.connect(r),this.route(r,.45),a.start(i),a.stop(i+.27);const l=s.createOscillator(),n=s.createGain();l.type="sine",l.frequency.setValueAtTime(2400,i+.11),l.frequency.exponentialRampToValueAtTime(1100,i+.15),n.gain.setValueAtTime(.09,i+.11),n.gain.exponentialRampToValueAtTime(.001,i+.16),l.connect(n),this.route(n,.1),l.start(i+.11),l.stop(i+.17)}else{const a=s.createOscillator(),r=s.createGain();a.type="sine",a.frequency.setValueAtTime(210*o,i),a.frequency.exponentialRampToValueAtTime(55*o,i+.32),r.gain.setValueAtTime(.36,i),r.gain.exponentialRampToValueAtTime(.001,i+.34),a.connect(r),this.route(r,.4),a.start(i),a.stop(i+.35),this.playNoiseBurst(.24,520,"bandpass",.2,.35)}}playSpecialAbility(e){if(!this.ctx||!this.masterGain||this.muted)return;const t=this.ctx,s=t.currentTime;if(e===0)[440,659.25,880,1318.5].forEach((i,o)=>{const a=t.createOscillator(),r=t.createGain();a.type=o%2===0?"sawtooth":"triangle",a.frequency.setValueAtTime(i*.75,s),a.frequency.exponentialRampToValueAtTime(i*1.15,s+.38);const l=t.createBiquadFilter();l.type="lowpass",l.frequency.value=2600,r.gain.setValueAtTime(.11,s),r.gain.exponentialRampToValueAtTime(.001,s+.55),a.connect(l),l.connect(r),this.route(r,.6),a.start(s),a.stop(s+.56)});else if(e===1)[1046.5,1318.5,1567.98,2093].forEach((i,o)=>{const a=t.createOscillator(),r=t.createGain();a.type="sine",a.frequency.setValueAtTime(i,s+o*.04),r.gain.setValueAtTime(.12,s+o*.04),r.gain.exponentialRampToValueAtTime(.001,s+.5+o*.04),a.connect(r),this.route(r,.65),a.start(s+o*.04),a.stop(s+.55+o*.04)});else if(e===2){const i=t.createOscillator(),o=t.createGain();i.type="sine",i.frequency.setValueAtTime(190,s),i.frequency.exponentialRampToValueAtTime(34,s+.65),o.gain.setValueAtTime(.45,s),o.gain.exponentialRampToValueAtTime(.001,s+.72),i.connect(o),this.route(o,.6),i.start(s),i.stop(s+.74);const a=t.createOscillator(),r=t.createGain();a.type="triangle",a.frequency.setValueAtTime(1174.66,s),a.frequency.exponentialRampToValueAtTime(587.33,s+.7),r.gain.setValueAtTime(.14,s),r.gain.exponentialRampToValueAtTime(.001,s+.75),a.connect(r),this.route(r,.7),a.start(s),a.stop(s+.76)}else{const i=t.createOscillator(),o=t.createGain();i.type="sawtooth",i.frequency.setValueAtTime(65,s),i.frequency.exponentialRampToValueAtTime(320,s+.35),i.frequency.exponentialRampToValueAtTime(36,s+.68);const a=t.createBiquadFilter();a.type="lowpass",a.frequency.value=900,o.gain.setValueAtTime(.24,s),o.gain.exponentialRampToValueAtTime(.001,s+.72),i.connect(a),a.connect(o),this.route(o,.5),i.start(s),i.stop(s+.74)}}playSynapticPulse(){if(!this.ctx||!this.masterGain||this.muted)return;const e=this.ctx,t=e.currentTime;[523.25,783.99,1046.5].forEach((s,i)=>{const o=e.createOscillator(),a=e.createGain();o.type="sine",o.frequency.setValueAtTime(s,t+i*.045),a.gain.setValueAtTime(.12,t+i*.045),a.gain.exponentialRampToValueAtTime(.001,t+.75+i*.045),o.connect(a),this.route(a,.75),o.start(t+i*.045),o.stop(t+.8+i*.045)})}playDash(){!this.ctx||!this.masterGain||this.muted||this.playNoiseBurst(.16,1400,"bandpass",.24,.25)}playHit(e){if(!this.ctx||!this.masterGain||this.muted)return;const t=this.ctx,s=t.currentTime;if(e==="blocked"){const o=t.createOscillator(),a=t.createGain();o.type="triangle",o.frequency.setValueAtTime(195,s),o.frequency.exponentialRampToValueAtTime(110,s+.11),a.gain.setValueAtTime(.18,s),a.gain.exponentialRampToValueAtTime(.001,s+.12),o.connect(a),this.route(a,.2),o.start(s),o.stop(s+.13);return}(e==="ricochet"?[1318.5,1975.5]:e==="kill"?[587.33,880,1174.66]:e==="crit"?[1046.5,1567.98]:[720]).forEach((o,a)=>{const r=t.createOscillator(),l=t.createGain();r.type="sine",r.frequency.setValueAtTime(o,s+a*.03),l.gain.setValueAtTime(e==="normal"?.11:.16,s+a*.03),l.gain.exponentialRampToValueAtTime(.001,s+(e==="kill"?.36:.18)+a*.03),r.connect(l),this.route(l,e==="normal"?.15:.55),r.start(s+a*.03),r.stop(s+.4+a*.03)})}playCipherStep(e,t,s=!1){if(!this.ctx||!this.masterGain||this.muted)return;const i=this.ctx,o=i.currentTime;if(s){[220,207.65].forEach(m=>{const u=i.createOscillator(),d=i.createGain();u.type="sawtooth",u.frequency.setValueAtTime(m,o);const p=i.createBiquadFilter();p.type="lowpass",p.frequency.value=600,d.gain.setValueAtTime(.14,o),d.gain.exponentialRampToValueAtTime(.001,o+.32),u.connect(p),p.connect(d),this.route(d,.3),u.start(o),u.stop(o+.34)});return}if(t){[293.66,440,587.33,739.99,1174.66].forEach((m,u)=>{const d=i.createOscillator(),p=i.createGain();d.type="sine",d.frequency.setValueAtTime(m,o+u*.05),p.gain.setValueAtTime(.13,o+u*.05),p.gain.exponentialRampToValueAtTime(.001,o+1.15),d.connect(p),this.route(p,.8),d.start(o+u*.05),d.stop(o+1.2)});return}const a=[587.33,659.25,783.99,987.77,1174.66],r=a[e%a.length],l=i.createOscillator(),n=i.createGain();l.type="sine",l.frequency.setValueAtTime(r,o),n.gain.setValueAtTime(.18,o),n.gain.exponentialRampToValueAtTime(.001,o+.45),l.connect(n),this.route(n,.65),l.start(o),l.stop(o+.46)}playFootstep(e){!this.ctx||!this.masterGain||this.muted||(e?this.playNoiseBurst(.12,1300,"bandpass",.075,.35):this.playNoiseBurst(.05,360,"lowpass",.055,.18))}playPlayerDamage(){if(!this.ctx||!this.masterGain||this.muted)return;const e=this.ctx,t=e.currentTime,s=e.createOscillator(),i=e.createGain();s.type="sawtooth",s.frequency.setValueAtTime(140,t),s.frequency.exponentialRampToValueAtTime(48,t+.22);const o=e.createBiquadFilter();o.type="lowpass",o.frequency.value=480,i.gain.setValueAtTime(.28,t),i.gain.exponentialRampToValueAtTime(.001,t+.24),s.connect(o),o.connect(i),this.route(i,.25),s.start(t),s.stop(t+.25)}playNoiseBurst(e,t,s,i,o){if(!this.ctx||!this.noiseBuffer)return;const a=this.ctx,r=a.currentTime,l=a.createBufferSource();l.buffer=this.noiseBuffer;const n=a.createBiquadFilter();n.type=s,n.frequency.setValueAtTime(t,r);const m=a.createGain();m.gain.setValueAtTime(i,r),m.gain.exponentialRampToValueAtTime(.001,r+e),l.connect(n),n.connect(m),this.route(m,o),l.start(r),l.stop(r+e+.02)}setChronoMuffle(e){!this.ambientGain||!this.ctx||this.ambientGain.gain.setTargetAtTime(.045+e*.035,this.ctx.currentTime,.1)}}const _e=["#e6b14a","#4fd1e8","#4be3a8","#ef7b45"],pe=["SOLAR","CRYO","CHRONO","VORTEX"];class Ot{canvas;ctx;constructor(e){this.canvas=e;const t=e.getContext("2d");if(!t)throw new Error("2D HUD canvas context unavailable");this.ctx=t}resize(e,t){const s=Math.min(window.devicePixelRatio||1,2),i=Math.max(1,Math.floor(e*s)),o=Math.max(1,Math.floor(t*s));(this.canvas.width!==i||this.canvas.height!==o)&&(this.canvas.width=i,this.canvas.height=o),this.ctx.setTransform(s,0,0,s,0,0)}draw(e,t,s){const i=this.ctx;if(i.clearRect(0,0,t,s),e.phase!=="title"){if(e.ricochetPreview.length>=3&&e.phase==="playing"&&this.drawRicochetPreview(e,t,s),e.weaponId===0&&e.phase==="playing")for(const o of dt){const a=oe(S(o.pos,y(0,1.75,0)),e.camera,t,s);!a.visible||a.depth>34||(i.save(),i.translate(a.x,a.y),i.rotate(Math.PI/4),i.strokeStyle="rgba(230, 177, 74, 0.55)",i.lineWidth=1.25,i.strokeRect(-4.5,-4.5,9,9),i.restore())}for(const o of e.ciphers){const a=S(o.pos,y(0,1.45,0)),r=oe(a,e.camera,t,s);if(!r.visible||r.depth>40)continue;const l=Math.max(.62,Math.min(1.18,12.5/Math.max(r.depth,5))),n=o.state===3?"#ff5544":_e[o.element],m=o.state===1,u=o.state===2;i.save(),i.translate(r.x,r.y),i.scale(l,l);const d=Math.max(54,o.label.length*11+24),p=34;i.fillStyle=u?"rgba(24, 54, 42, 0.82)":m?"rgba(32, 26, 16, 0.90)":"rgba(11, 14, 19, 0.78)",i.strokeStyle=u?"#4be3a8":n,i.lineWidth=m?2.2:1.3,this.roundRect(i,-d/2,-p/2,d,p,6),i.fill(),i.stroke(),i.font='700 15px "JetBrains Mono", monospace',i.textAlign="center",i.textBaseline="middle",i.fillStyle=u?"#8ff5cb":"#f7f2e7",i.fillText(u?"✓":o.label,0,-2),i.font='600 8.5px "Space Grotesk", sans-serif',i.fillStyle=n,i.fillText(pe[o.element],0,11),i.restore()}for(const o of e.enemies){const a=o.type===3?2.55:o.type===1?1.55:1.25,r=oe(S(o.pos,y(0,a,0)),e.camera,t,s);if(!r.visible||r.depth>38)continue;const l=_e[o.element],n=e.inversionActive?pt(o.element):o.element,m=o.type===3?112:56,u=o.type===3?6:4;i.save(),i.translate(r.x,r.y),i.fillStyle="rgba(10, 13, 18, 0.78)",i.fillRect(-m/2-1,-u/2-1,m+2,u+2);const d=Math.max(0,Math.min(1,o.hp/o.maxHp));i.fillStyle=o.invulnerable?"#c8d1dc":l,i.fillRect(-m/2,-u/2,m*d,u),i.font='600 9px "Space Grotesk", sans-serif',i.textAlign="center",i.textBaseline="bottom",i.fillStyle=_e[n];const p=o.invulnerable?"SEALED · SOLVE CIPHER":o.shieldActive?`AEGIS · ${pe[n]} [${n+1}]`:e.inversionActive?`USE ${pe[n]} [${n+1}]`:`${pe[o.element]} [${o.element+1}]`;i.fillText(p,0,-u/2-4),i.restore()}for(const o of e.callouts){const a=oe(o.worldPos,e.camera,t,s);if(!a.visible)continue;const r=Math.max(0,Math.min(1,1-o.age/o.maxAge));i.save(),i.globalAlpha=r,i.translate(a.x,a.y),i.scale(o.scale,o.scale),i.font='700 17px "JetBrains Mono", monospace',i.textAlign="center",i.textBaseline="middle",i.lineWidth=3.5,i.strokeStyle="rgba(9, 12, 16, 0.85)",i.strokeText(o.text,0,0),i.fillStyle=o.color,i.fillText(o.text,0,0),o.subText&&(i.font='700 10px "Space Grotesk", sans-serif',i.strokeText(o.subText,0,-15),i.fillStyle="#f5efe2",i.fillText(o.subText,0,-15)),i.restore()}e.phase==="playing"&&this.drawReticle(e,t*.5,s*.5)}}drawRicochetPreview(e,t,s){const i=this.ctx,o=e.ricochetPreview.map(l=>oe(l,e.camera,t,s));i.save(),i.beginPath();let a=!1;for(let l=1;l<o.length;l++){const n=o[l-1],m=o[l];!n.visible&&!m.visible||(a||(i.moveTo(n.x,n.y),a=!0),i.lineTo(m.x,m.y))}i.setLineDash([7,6]),i.strokeStyle="rgba(255, 208, 96, 0.78)",i.lineWidth=1.8,i.stroke(),i.setLineDash([]);const r=o[1];r&&r.visible&&(i.translate(r.x,r.y),i.rotate(Math.PI/4),i.fillStyle="rgba(255, 224, 128, 0.9)",i.fillRect(-4,-4,8,8),i.strokeStyle="#ffffff",i.lineWidth=1.2,i.strokeRect(-7,-7,14,14)),i.restore()}drawReticle(e,t,s){const i=this.ctx,o=O[e.weaponId],a=e.ricochetPreview.length>=3,r=a?"#ffe07a":o.accentHex,l=1-e.adsFactor*.45;if(i.save(),i.translate(t,s),i.fillStyle="#fbf7ee",i.beginPath(),i.arc(0,0,1.8,0,Math.PI*2),i.fill(),i.strokeStyle=r,i.lineWidth=1.5,e.weaponId===0){const n=7*l,m=8;i.beginPath(),i.moveTo(-n-m,0),i.lineTo(-n,0),i.moveTo(n,0),i.lineTo(n+m,0),i.moveTo(0,-n-m),i.lineTo(0,-n),i.moveTo(0,n),i.lineTo(0,n+m),i.stroke(),a&&(i.save(),i.rotate(Math.PI/4),i.strokeStyle="#ffe285",i.strokeRect(-11,-11,22,22),i.restore())}else if(e.weaponId===1){const n=18*l;i.beginPath(),i.arc(0,0,n,-.55,.55),i.stroke(),i.beginPath(),i.arc(0,0,n,Math.PI-.55,Math.PI+.55),i.stroke()}else if(e.weaponId===2){const n=15*l;for(let m=0;m<6;m++){const u=m*Math.PI/3-Math.PI/2;i.fillStyle=m<Math.ceil(e.weaponCharges[2]/17)?r:"rgba(255,255,255,0.2)",i.beginPath(),i.arc(Math.cos(u)*n,Math.sin(u)*n,1.8,0,Math.PI*2),i.fill()}}else{const n=16*l;i.beginPath(),i.arc(0,0,n,0,Math.PI*2),i.strokeStyle="rgba(239, 123, 69, 0.65)",i.stroke(),i.beginPath(),i.arc(0,0,n*.48,-1.1,1.1),i.strokeStyle=r,i.stroke()}if(e.hitmarkerTimer>0){const n=Math.min(1,e.hitmarkerTimer/.14);i.globalAlpha=n,i.strokeStyle=e.hitmarkerKind==="ricochet"?"#ffe072":e.hitmarkerKind==="crit"?"#e6b14a":e.hitmarkerKind==="blocked"?"#96a9be":"#ffffff",i.lineWidth=e.hitmarkerKind==="ricochet"?2.4:1.8;const m=5,u=e.hitmarkerKind==="ricochet"?14:11;i.beginPath(),i.moveTo(-m,-m),i.lineTo(-u,-u),i.moveTo(m,-m),i.lineTo(u,-u),i.moveTo(-m,m),i.lineTo(-u,u),i.moveTo(m,m),i.lineTo(u,u),i.stroke()}i.restore()}roundRect(e,t,s,i,o,a){e.beginPath(),e.moveTo(t+a,s),e.arcTo(t+i,s,t+i,s+o,a),e.arcTo(t+i,s+o,t,s+o,a),e.arcTo(t,s+o,t,s,a),e.arcTo(t,s,t+i,s,a),e.closePath()}}const v=c=>{const e=document.getElementById(c);if(!e)throw new Error(`Missing DOM element #${c}`);return e};function Ht(){const c=v("rt-canvas"),e=v("hud-canvas");let t;try{t=new Et(c)}catch(h){document.body.innerHTML=`<div style="padding:40px;font-family:sans-serif;color:#f2ece0;background:#0a0d12;height:100vh">
      <h1>WebGL2 Ray Tracing Unavailable</h1>
      <p style="margin-top:12px;color:#aba497">${String(h)}</p>
    </div>`;return}const s=new Nt,i=new Ot(e),o=new _t(s,h=>{t.updateSettings({atmosphere:h}),N()}),a=v("title-overlay"),r=v("game-hud"),l=v("rt-drawer"),n=v("debrief-modal"),m=v("title-gpu-badge"),u=v("title-best-score"),d=v("hud-trial-title"),p=v("hud-inversion-tag"),g=v("hud-enemies-left"),f=v("hud-puzzle-prompt"),A=v("hud-cipher-pips"),R=v("hud-rule-sub"),M=v("hud-boss-bar"),_=v("hud-boss-name"),H=v("hud-boss-status"),C=v("hud-boss-fill"),x=v("hud-score"),T=v("hud-iq"),K=v("hud-combo"),$=v("hud-rt-stats"),ve=v("hud-cam-label"),ne=v("hud-banner"),ge=v("hud-banner-title"),le=v("hud-banner-sub"),ye=v("hud-chrono-badge"),U=v("hud-shield-val"),te=v("hud-shield-fill"),ce=v("hud-hp-val"),q=v("hud-hp-fill"),Ne=v("hud-dash-pips"),ft=v("hud-persp-tag"),vt=v("hud-weapon-name"),gt=v("hud-weapon-sub"),xe=v("hud-weapon-elem"),Oe=v("hud-weapon-charge"),yt=v("hud-weapon-charge-val"),xt=v("hud-special-name"),He=v("hud-special-cd"),Ge=v("hud-pulse-cd"),Ve=v("btn-hud-special"),We=v("btn-hud-pulse"),bt=v("hud-controls-hint"),Ue=Array.from(document.querySelectorAll(".hotbar-slot")),be=v("slider-scale"),qe=v("val-scale"),Te=v("slider-sens"),Xe=v("val-sens"),Re=v("slider-vol"),Ye=v("val-vol"),Ae=v("chk-volumetrics"),Se=v("chk-temporal"),Ce=v("chk-spatial"),Me=v("chk-mute"),Tt=v("drawer-hw-info");let je="trials",Ke="fps",ie=!1,he="";function Pe(){ie=!0,l.classList.remove("hidden"),o.getPhase()==="playing"&&o.pause(),document.pointerLockElement&&document.exitPointerLock(),N()}function Q(h){ie=!1,l.classList.add("hidden"),h&&o.getPhase()==="paused"&&o.resume()}function N(){const h=t.getSettings(),E=o.getCameraMode();v("set-cam-fps").classList.toggle("active",E==="fps"),v("set-cam-tps").classList.toggle("active",E==="tps"),document.querySelectorAll(".atmo-opt").forEach(I=>{I.classList.toggle("active",Number(I.dataset.atmo)===h.atmosphere)}),document.querySelectorAll("#title-atmo-group .seg-btn").forEach(I=>{I.classList.toggle("active",Number(I.dataset.atmo)===h.atmosphere)}),document.querySelectorAll(".qual-opt").forEach(I=>{I.classList.toggle("active",I.dataset.qual===h.quality)}),document.querySelectorAll(".bounce-opt").forEach(I=>{I.classList.toggle("active",Number(I.dataset.bounces)===h.maxBounces)}),document.querySelectorAll(".dbg-opt").forEach(I=>{I.classList.toggle("active",Number(I.dataset.dbg)===h.debugMode)}),be.value=String(Math.round(h.renderScale*100)),qe.textContent=`${Math.round(h.renderScale*100)}%`,Ae.checked=h.volumetrics,Se.checked=h.temporalDenoiser,Ce.checked=h.spatialDenoiser,Me.checked=s.isMuted(),Te.value=String(Math.round(o.getSensitivity()*1e4)),Xe.textContent=(o.getSensitivity()*1e3).toFixed(1),Re.value=String(Math.round(s.getVolume()*100)),Ye.textContent=`${Math.round(s.getVolume()*100)}%`}document.querySelectorAll(".mode-btn").forEach(h=>{h.addEventListener("click",()=>{je=h.dataset.mode||"trials",document.querySelectorAll(".mode-btn").forEach(E=>E.classList.remove("active")),h.classList.add("active")})}),document.querySelectorAll("#title-cam-group .seg-btn").forEach(h=>{h.addEventListener("click",()=>{Ke=h.dataset.cam||"fps",document.querySelectorAll("#title-cam-group .seg-btn").forEach(E=>E.classList.remove("active")),h.classList.add("active")})}),document.querySelectorAll("#title-atmo-group .seg-btn").forEach(h=>{h.addEventListener("click",()=>{const E=Number(h.dataset.atmo);t.updateSettings({atmosphere:E}),N()})}),v("btn-enter-sanctum").addEventListener("click",()=>{Q(!1),o.startGame(je,Ke),N()}),v("btn-title-rt-lab").addEventListener("click",()=>{Pe()}),v("btn-hud-cam").addEventListener("click",()=>{o.toggleCameraMode(),N()}),v("btn-hud-settings").addEventListener("click",()=>{ie?Q(!0):Pe()}),Ve.addEventListener("click",()=>o.triggerSpecialAbility()),We.addEventListener("click",()=>o.triggerSynapticPulse()),Ue.forEach(h=>{h.addEventListener("click",()=>{const E=Number(h.dataset.weapon);o.selectWeapon(E)})}),v("btn-drawer-close").addEventListener("click",()=>Q(!0)),v("btn-drawer-resume").addEventListener("click",()=>Q(!0)),v("btn-drawer-title").addEventListener("click",()=>{Q(!1),o.returnToTitle()}),v("set-cam-fps").addEventListener("click",()=>{o.setCameraMode("fps"),N()}),v("set-cam-tps").addEventListener("click",()=>{o.setCameraMode("tps"),N()}),v("set-cam-shoulder").addEventListener("click",()=>{o.swapShoulder()}),document.querySelectorAll(".atmo-opt").forEach(h=>{h.addEventListener("click",()=>{t.updateSettings({atmosphere:Number(h.dataset.atmo)}),N()})}),document.querySelectorAll(".qual-opt").forEach(h=>{h.addEventListener("click",()=>{t.updateSettings({quality:h.dataset.qual,adaptiveResolution:!1}),N()})}),document.querySelectorAll(".bounce-opt").forEach(h=>{h.addEventListener("click",()=>{t.updateSettings({maxBounces:Number(h.dataset.bounces)}),N()})}),document.querySelectorAll(".dbg-opt").forEach(h=>{h.addEventListener("click",()=>{t.updateSettings({debugMode:Number(h.dataset.dbg)}),N()})}),be.addEventListener("input",()=>{const h=Number(be.value);qe.textContent=`${h}%`,t.updateSettings({renderScale:h/100,adaptiveResolution:!1})}),Ae.addEventListener("change",()=>{t.updateSettings({volumetrics:Ae.checked})}),Se.addEventListener("change",()=>{t.updateSettings({temporalDenoiser:Se.checked})}),Ce.addEventListener("change",()=>{t.updateSettings({spatialDenoiser:Ce.checked})}),Me.addEventListener("change",()=>{s.setMuted(Me.checked)}),Te.addEventListener("input",()=>{const h=Number(Te.value)/1e4;o.setSensitivity(h),Xe.textContent=(h*1e3).toFixed(1)}),Re.addEventListener("input",()=>{const h=Number(Re.value)/100;s.setVolume(h),Ye.textContent=`${Math.round(h*100)}%`}),v("btn-debrief-next").addEventListener("click",()=>{n.classList.add("hidden"),o.nextTrial()}),v("btn-debrief-retry").addEventListener("click",()=>{n.classList.add("hidden"),o.retryTrial()}),v("btn-debrief-menu").addEventListener("click",()=>{n.classList.add("hidden"),o.returnToTitle()}),window.addEventListener("keydown",h=>{if(h.code==="Tab"&&o.getPhase()==="playing"&&h.preventDefault(),(h.code==="Escape"||h.code==="KeyP")&&o.getPhase()==="playing"){Pe();return}if((h.code==="Escape"||h.code==="KeyP")&&ie){Q(!0);return}o.onKeyDown(h.code)}),window.addEventListener("keyup",h=>o.onKeyUp(h.code)),c.addEventListener("mousedown",h=>{if(o.getPhase()==="playing"){if(h.button===0&&!document.pointerLockElement&&c.requestPointerLock)try{c.requestPointerLock()}catch{}o.onMouseDown(h.button,h.clientX,h.clientY,document.pointerLockElement===c)}}),window.addEventListener("mouseup",h=>o.onMouseUp(h.button)),window.addEventListener("contextmenu",h=>{o.getPhase()==="playing"&&h.preventDefault()}),window.addEventListener("mousemove",h=>{document.pointerLockElement===c?o.onMouseMove(h.movementX,h.movementY,!0):o.onDragMove(h.clientX,h.clientY)}),window.addEventListener("wheel",h=>{o.getPhase()==="playing"&&o.onWheel(h.deltaY)}),document.addEventListener("pointerlockchange",()=>{o.setPointerLocked(document.pointerLockElement===c)});function $e(){const h=window.innerWidth,E=window.innerHeight;t.resize(h,E),i.resize(h,E),o.setAspect(h/Math.max(1,E))}window.addEventListener("resize",$e),$e(),N();function Qe(h,E){const I=h.phase==="title",Ee=h.phase==="trial_complete"||h.phase==="victory"||h.phase==="defeat";if(a.classList.toggle("hidden",!I),r.classList.toggle("hidden",I),I){const z=E.isSoftwareRenderer?"WebGL2 RT (Software)":E.rendererName.replace(/ANGLE \(|Direct3D11.*|\)/g,"").split(",")[0].trim().slice(0,22);m.textContent=`${z} · ${E.renderWidth}×${E.renderHeight} · ${E.raysPerSecondM.toFixed(1)}M rays/s`,u.textContent=h.bestScore>0?`BEST ${h.bestScore.toLocaleString()}`:"",n.classList.add("hidden"),he="";return}if(ie&&(Tt.innerHTML=`GPU: ${E.rendererName}<br/>RT Buffer: ${E.renderWidth}×${E.renderHeight} (${E.floatBufferSupported?"RGBA16F HDR":"RGBA8"}) · ${E.fps.toFixed(0)} FPS (${E.frameMs.toFixed(1)} ms)<br/>Throughput: ${E.raysPerSecondM.toFixed(1)}M rays/sec · ${t.getSettings().maxBounces}-Bounce PBR`),Ee){if(n.classList.remove("hidden"),he!==h.phase){he=h.phase,document.pointerLockElement&&document.exitPointerLock();const z=v("debrief-eyebrow"),J=v("debrief-title"),we=v("debrief-sub"),Ie=v("btn-debrief-next");h.phase==="victory"?(z.textContent="SANCTUM MASTERED · ALL 6 TRIALS COMPLETE",J.textContent="ARCHON VANQUISHED",we.textContent="You mastered optical geometry, working memory, and inversion combat across the Solstice Sanctum.",Ie.classList.add("hidden")):h.phase==="defeat"?(z.textContent="RESONANCE COLLAPSED",J.textContent="TRIAL INTERRUPTED",we.textContent="Use Aether Blink [F], Borealis Mirror Aegis [2]+[Q], or Chrono Stasis [3]+[Q] to control incoming fire.",Ie.classList.add("hidden")):(z.textContent=`${h.trialTitle} · COMPLETE`,J.textContent="SYNAPTIC BREAKTHROUGH",we.textContent=`Cognitive Focus Mastered: ${h.cognitiveFocus}`,Ie.classList.remove("hidden")),v("debrief-iq").textContent=String(h.metrics.synapticIQ),v("debrief-rank").textContent=h.metrics.rank,v("debrief-score").textContent=h.score.toLocaleString();const se=(st,ot)=>{v(`cog-${st}`).style.width=`${ot}%`,v(`cog-${st}-v`).textContent=String(ot)};se("spatial",h.metrics.spatial),se("memory",h.metrics.memory),se("logic",h.metrics.logic),se("speed",h.metrics.speed),se("precision",h.metrics.precision)}}else n.classList.add("hidden"),he="";d.textContent=h.trialTitle,p.classList.toggle("hidden",!h.inversionActive),g.textContent=h.mode==="sandbox"?"RT SANDBOX":`${h.enemiesRemaining} CONSTRUCT${h.enemiesRemaining===1?"":"S"}`,f.textContent=h.puzzle.solved&&h.puzzle.kind!=="none"?`${h.puzzle.prompt} · SOLVED`:h.puzzle.prompt,R.textContent=h.puzzle.solved?h.rulePrompt:h.puzzle.subPrompt;const Z=h.puzzle.targetOrder.length;if(A.childElementCount!==Z){A.innerHTML="";for(let z=0;z<Z;z++){const J=document.createElement("span");J.className="cipher-pip",A.appendChild(J)}}for(let z=0;z<Z;z++)A.children[z].classList.toggle("done",z<h.puzzle.progress);M.classList.toggle("hidden",!h.bossActive),h.bossActive&&(_.textContent=h.bossName,H.textContent=h.bossInvulnerable?"AEGIS SEALED · SOLVE SANCTUM CIPHER":`${O[h.bossElement].elementName} CORE · ${Math.round(h.bossHpFrac*100)}%`,C.style.width=`${Math.round(h.bossHpFrac*100)}%`),x.textContent=h.score.toLocaleString(),T.textContent=String(h.metrics.synapticIQ),K.textContent=`${h.combo}×`,$.textContent=`${Math.round(E.fps)} FPS · ${t.getSettings().maxBounces}B RT · ${E.raysPerSecondM.toFixed(1)}M/s`,ve.textContent=h.cameraMode==="tps"?"TPS [V]":"FPS [V]";const tt=h.bannerTimer>0&&h.phase==="playing";ne.classList.toggle("hidden",!tt),tt&&(ge.textContent=h.bannerText,le.textContent=h.bannerSub,ne.style.opacity=String(Math.min(1,h.bannerTimer*1.6))),ye.classList.toggle("hidden",h.timeDilation<.15),U.textContent=String(h.shield),te.style.width=`${h.shield/h.maxShield*100}%`,ce.textContent=String(h.hp),q.style.width=`${h.hp/h.maxHp*100}%`,q.classList.toggle("low",h.hp<32),ft.textContent=h.cameraMode==="tps"?"THIRD-PERSON [V]":"FIRST-PERSON [V]";for(let z=0;z<Ne.children.length;z++)Ne.children[z].classList.toggle("ready",z<h.dashCharges);const X=O[h.weaponId],it=Math.round(h.weaponCharges[h.weaponId]);vt.textContent=X.name,gt.textContent=X.subtitle,xe.textContent=X.elementName,xe.style.color=X.accentHex,xe.style.borderColor=`${X.accentHex}77`,Oe.style.width=`${it}%`,Oe.style.background=X.accentHex,yt.textContent=`${it}%`;const me=h.specialCooldowns[h.weaponId];xt.textContent=X.specialName,He.textContent=me>.05?`${me.toFixed(1)}s`:"READY",He.style.color=me>.05?"#aba497":"#4be3a8",Ve.classList.toggle("cooling",me>.05),Ge.textContent=h.pulseCooldown>.05?`${h.pulseCooldown.toFixed(1)}s`:"READY",Ge.style.color=h.pulseCooldown>.05?"#aba497":"#4be3a8",We.classList.toggle("cooling",h.pulseCooldown>.05),Ue.forEach(z=>{z.classList.toggle("active",Number(z.dataset.weapon)===h.weaponId)}),bt.classList.toggle("hidden",h.pointerLocked)}let Ze=performance.now(),Je=0;function et(h){const E=Math.max(.001,Math.min(.05,(h-Ze)/1e3));if(Ze=h,t.canSubmitFrame()){const I=o.update(E),Ee=t.render(I),Z=o.getHudSnapshot();i.draw(Z,window.innerWidth,window.innerHeight),Qe(Z,Ee)}else if(Je++,Je%4===0){const I=o.getHudSnapshot();i.draw(I,window.innerWidth,window.innerHeight),Qe(I,t.getLastStats())}requestAnimationFrame(et)}requestAnimationFrame(et)}Ht();
