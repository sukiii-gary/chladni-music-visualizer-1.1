export const particleVertexShader = `
precision highp float;
uniform sampler2D uState;
uniform sampler2D uSeedLife;
uniform float uPointSize;
uniform float uPixelRatio;
uniform float uRms;
uniform float uHigh;
uniform float uVisualTime;
in vec3 position;
in vec2 reference;
out float vEnergy;
out float vSeed;
out float vRadius;

void main() {
  vec4 state = texture(uState, reference);
  vec4 seedLife = texture(uSeedLife, reference);
  float speed = length(state.zw);
  vSeed = seedLife.x;
  vRadius = length(state.xy);
  vEnergy = clamp(0.28 + uRms * 0.72 + speed * 2.4 + uHigh * seedLife.y * 0.35, 0.0, 1.5);
  vec3 transformed = vec3(state.xy, 0.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
  float twinkle = 0.84 + 0.16 * sin(uVisualTime * (0.7 + seedLife.y) + seedLife.x * 21.0);
  gl_PointSize = clamp(uPointSize * uPixelRatio * twinkle * (0.82 + speed * 1.5), 1.0, 4.8);
}
`;

export const particleFragmentShader = `
precision highp float;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
uniform float uExposure;
in float vEnergy;
in float vSeed;
in float vRadius;
out vec4 outColor;

void main() {
  vec2 point = gl_PointCoord - 0.5;
  float distanceSquared = dot(point, point);
  if (distanceSquared > 0.25) discard;
  float gaussian = exp(-distanceSquared * 15.0);
  float core = smoothstep(0.12, 0.0, distanceSquared);
  vec3 color = mix(uColorA, uColorB, clamp(vRadius * 0.76 + vSeed * 0.18, 0.0, 1.0));
  color = mix(color, uColorC, core * 0.55 + max(0.0, vEnergy - 0.75) * 0.32);
  float alpha = gaussian * clamp(vEnergy, 0.24, 1.35);
  outColor = vec4(color * (0.72 + core * 1.12) * vEnergy * uExposure, alpha);
}
`;

