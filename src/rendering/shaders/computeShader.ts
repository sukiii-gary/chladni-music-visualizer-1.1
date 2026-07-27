import { chladniFieldGLSL } from "./chladniField.glsl";

export const computeVertexShader = `
in vec3 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 1.0);
}
`;

export const computeFragmentShader = `
precision highp float;
uniform sampler2D uState;
uniform sampler2D uSeedLife;
uniform float uDelta;
uniform float uVisualTime;
uniform float uFlux;
uniform float uRms;
uniform vec2 uPointer;
uniform float uPointerStrength;
uniform float uMotionScale;
in vec2 vUv;
out vec4 outState;

${chladniFieldGLSL}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec4 state = texture(uState, vUv);
  vec4 seedLife = texture(uSeedLife, vUv);
  vec2 position = state.xy;
  vec2 velocity = state.zw;
  float field;
  vec2 fieldGradient;
  evaluateField(position, field, fieldGradient);

  vec2 energyGradient = 2.0 * field * fieldGradient;
  float gradientLength = length(fieldGradient);
  vec2 tangent = gradientLength > 0.001 ? normalize(vec2(-fieldGradient.y, fieldGradient.x)) : vec2(0.0);
  float flowDirection = seedLife.x > 0.5 ? 1.0 : -1.0;
  float attraction = mix(2.6, 5.8, uRms);
  vec2 acceleration = -energyGradient * attraction;
  acceleration += tangent * flowDirection * (0.045 + 0.085 * uRms) / (0.5 + abs(field));

  float jitterAngle = 6.2831853 * hash21(position * 11.7 + seedLife.xy + uVisualTime * 0.017);
  vec2 jitter = vec2(cos(jitterAngle), sin(jitterAngle));
  acceleration += jitter * (0.008 + uFlux * 0.22) * uMotionScale;
  acceleration += normalize(position + vec2(0.0001)) * uFlux * 0.16;

  vec2 pointerDelta = position - uPointer;
  float pointerDistance = length(pointerDelta);
  float ripple = exp(-pointerDistance * 8.0) * uPointerStrength;
  acceleration += normalize(pointerDelta + vec2(0.0001)) * ripple * 0.7;

  float dt = min(uDelta, 0.034);
  velocity += acceleration * dt * uMotionScale;
  velocity *= exp(-2.15 * dt);
  velocity = clamp(velocity, vec2(-0.45), vec2(0.45));
  position += velocity * dt;

  float radius = length(position);
  if (radius > 0.995) {
    vec2 normal = position / radius;
    position = normal * 0.994;
    velocity = reflect(velocity, normal) * 0.46;
  }
  outState = vec4(position, velocity);
}
`;

