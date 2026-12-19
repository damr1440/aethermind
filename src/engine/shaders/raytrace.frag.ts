export const RAYTRACE_FRAG = `#version 300 es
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
`;
