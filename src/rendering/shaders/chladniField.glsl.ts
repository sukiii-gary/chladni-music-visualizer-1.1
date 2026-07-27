import { MODE_GLSL_CONSTANTS } from "../../physics/circularPlateModes";

export const chladniFieldGLSL = `
${MODE_GLSL_CONSTANTS}

uniform float uAmplitudes[MODE_COUNT];
uniform sampler2D uRadialModes;

void evaluateField(vec2 p, out float field, out vec2 gradient) {
  float radius = max(length(p), 0.0008);
  float theta = atan(p.y, p.x);
  vec2 radialDirection = p / radius;
  vec2 tangentDirection = vec2(-radialDirection.y, radialDirection.x);
  field = 0.0;
  gradient = vec2(0.0);

  for (int index = 0; index < MODE_COUNT; index++) {
    float amplitude = uAmplitudes[index];
    float m = MODE_M[index];
    vec2 radialData = texture(
      uRadialModes,
      vec2(clamp(radius, 0.0, 1.0), (float(index) + 0.5) / float(MODE_COUNT))
    ).rg;
    float radial = radialData.x;
    float radialDerivative = radialData.y;
    float angularArgument = m * (theta - EXCITATION_ANGLE);
    float angular = cos(angularArgument);
    float angularDerivative = -m * sin(angularArgument);
    float dRadius = radialDerivative * angular;
    float dTheta = radial * angularDerivative;
    field += amplitude * radial * angular;
    gradient += amplitude * (dRadius * radialDirection + (dTheta / radius) * tangentDirection);
  }
}
`;
