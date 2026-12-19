export const DENOISE_FRAG = `#version 300 es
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
`;
