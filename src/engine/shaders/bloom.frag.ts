export const BLOOM_EXTRACT_FRAG = `#version 300 es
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
`;

export const BLOOM_BLUR_FRAG = `#version 300 es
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
`;
