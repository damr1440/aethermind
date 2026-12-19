export const TEMPORAL_FRAG = `#version 300 es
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
`;
