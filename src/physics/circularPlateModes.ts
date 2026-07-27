export const MODE_COUNT = 18;
export const RADIAL_LUT_SAMPLES = 1024;

export const PLATE_MODEL = {
  theory: "Kirchhoff–Love thin plate",
  boundary: "clamped",
  excitationRadius: 0.524,
  excitationAngle: 0,
  calibratedMode: { angularOrder: 4, radialOrder: 1, frequency: 440 },
} as const;

interface ModeDefinition {
  angularOrder: number;
  radialOrder: number;
  eigenvalue: number;
}

export interface CircularPlateMode extends ModeDefinition {
  id: string;
  naturalFrequency: number;
  frequencyRatio: number;
  excitationGain: number;
  normalization: number;
  nodalDiameters: number;
  nodalCircles: number;
  label: string;
}

// Roots of J_m(λ) I'_m(λ) - J'_m(λ) I_m(λ) = 0 for a clamped circular plate.
// The set is curated across the audible range; it is not an assertion that
// these are the first 18 eigenvalue families in strict frequency order.
const MODE_DEFINITIONS: readonly ModeDefinition[] = [
  { angularOrder: 0, radialOrder: 1, eigenvalue: 3.196220617 },
  { angularOrder: 1, radialOrder: 1, eigenvalue: 4.610899879 },
  { angularOrder: 2, radialOrder: 1, eigenvalue: 5.905678235 },
  { angularOrder: 0, radialOrder: 2, eigenvalue: 6.306437048 },
  { angularOrder: 3, radialOrder: 1, eigenvalue: 7.143531024 },
  { angularOrder: 1, radialOrder: 2, eigenvalue: 7.799273801 },
  { angularOrder: 4, radialOrder: 1, eigenvalue: 8.346605939 },
  { angularOrder: 2, radialOrder: 2, eigenvalue: 9.1968826 },
  { angularOrder: 0, radialOrder: 3, eigenvalue: 9.439499138 },
  { angularOrder: 5, radialOrder: 1, eigenvalue: 9.525701356 },
  { angularOrder: 3, radialOrder: 2, eigenvalue: 10.536669867 },
  { angularOrder: 6, radialOrder: 1, eigenvalue: 10.687025855 },
  { angularOrder: 4, radialOrder: 2, eigenvalue: 11.836718457 },
  { angularOrder: 2, radialOrder: 3, eigenvalue: 12.402220967 },
  { angularOrder: 0, radialOrder: 4, eigenvalue: 12.57713064 },
  { angularOrder: 8, radialOrder: 1, eigenvalue: 12.970908653 },
  { angularOrder: 6, radialOrder: 2, eigenvalue: 14.355156337 },
  { angularOrder: 8, radialOrder: 2, eigenvalue: 16.798740603 },
] as const;

function factorial(value: number): number {
  let result = 1;
  for (let index = 2; index <= value; index += 1) result *= index;
  return result;
}

function besselSeries(order: number, x: number, modified: boolean): number {
  if (x === 0) return order === 0 ? 1 : 0;
  const halfX = x * 0.5;
  let term = halfX ** order / factorial(order);
  let sum = term;
  const factor = halfX * halfX * (modified ? 1 : -1);
  for (let index = 0; index < 96; index += 1) {
    term *= factor / ((index + 1) * (index + order + 1));
    sum += term;
    if (Math.abs(term) <= Math.max(1, Math.abs(sum)) * 1e-15) break;
  }
  return sum;
}

export const besselJ = (order: number, x: number): number => besselSeries(order, x, false);
export const modifiedBesselI = (order: number, x: number): number => besselSeries(order, x, true);

function besselJDerivative(order: number, x: number): number {
  return order === 0 ? -besselJ(1, x) : 0.5 * (besselJ(order - 1, x) - besselJ(order + 1, x));
}

function modifiedBesselIDerivative(order: number, x: number): number {
  return order === 0
    ? modifiedBesselI(1, x)
    : 0.5 * (modifiedBesselI(order - 1, x) + modifiedBesselI(order + 1, x));
}

function rawRadialValue(definition: ModeDefinition, radius: number): number {
  const { angularOrder: order, eigenvalue } = definition;
  const coefficient = besselJ(order, eigenvalue) / modifiedBesselI(order, eigenvalue);
  const argument = eigenvalue * Math.max(0, Math.min(1, radius));
  return besselJ(order, argument) - coefficient * modifiedBesselI(order, argument);
}

function rawRadialDerivative(definition: ModeDefinition, radius: number): number {
  const { angularOrder: order, eigenvalue } = definition;
  const coefficient = besselJ(order, eigenvalue) / modifiedBesselI(order, eigenvalue);
  const argument = eigenvalue * Math.max(0, Math.min(1, radius));
  return eigenvalue * (
    besselJDerivative(order, argument)
    - coefficient * modifiedBesselIDerivative(order, argument)
  );
}

function radialNormalization(definition: ModeDefinition): number {
  let maximum = 0;
  for (let index = 0; index <= 2048; index += 1) {
    maximum = Math.max(maximum, Math.abs(rawRadialValue(definition, index / 2048)));
  }
  return Math.max(maximum, 1e-9);
}

const calibratedRoot = MODE_DEFINITIONS.find(
  (mode) => mode.angularOrder === PLATE_MODEL.calibratedMode.angularOrder
    && mode.radialOrder === PLATE_MODEL.calibratedMode.radialOrder,
)!.eigenvalue;

const calibratedScale = PLATE_MODEL.calibratedMode.frequency / (calibratedRoot * calibratedRoot);

const modeLabel = (mode: ModeDefinition) => {
  const diameterText = mode.angularOrder === 0 ? "轴对称" : `${mode.angularOrder} 条节径`;
  const circles = mode.radialOrder - 1;
  return circles === 0 ? diameterText : `${diameterText} · ${circles} 条节圆`;
};

export const CIRCULAR_PLATE_MODES: readonly CircularPlateMode[] = MODE_DEFINITIONS.map((definition) => {
  const normalization = radialNormalization(definition);
  const excitationGain = rawRadialValue(definition, PLATE_MODEL.excitationRadius) / normalization;
  return {
    ...definition,
    id: `(${definition.angularOrder},${definition.radialOrder})`,
    naturalFrequency: calibratedScale * definition.eigenvalue ** 2,
    frequencyRatio: definition.eigenvalue ** 2 / MODE_DEFINITIONS[0].eigenvalue ** 2,
    excitationGain,
    normalization,
    nodalDiameters: definition.angularOrder,
    nodalCircles: definition.radialOrder - 1,
    label: modeLabel(definition),
  };
});

export function radialModeValue(modeIndex: number, radius: number): number {
  const mode = CIRCULAR_PLATE_MODES[modeIndex];
  return rawRadialValue(mode, radius) / mode.normalization;
}

export function radialModeDerivative(modeIndex: number, radius: number): number {
  const mode = CIRCULAR_PLATE_MODES[modeIndex];
  return rawRadialDerivative(mode, radius) / mode.normalization;
}

export function evaluateCircularPlateMode(modeIndex: number, radius: number, theta: number): number {
  const mode = CIRCULAR_PLATE_MODES[modeIndex];
  return radialModeValue(modeIndex, radius)
    * Math.cos(mode.angularOrder * (theta - PLATE_MODEL.excitationAngle));
}

export function createRadialModeLut(samples = RADIAL_LUT_SAMPLES): Float32Array {
  const data = new Float32Array(samples * MODE_COUNT * 4);
  for (let modeIndex = 0; modeIndex < MODE_COUNT; modeIndex += 1) {
    for (let sample = 0; sample < samples; sample += 1) {
      const radius = sample / (samples - 1);
      const offset = (modeIndex * samples + sample) * 4;
      data[offset] = radialModeValue(modeIndex, radius);
      data[offset + 1] = radialModeDerivative(modeIndex, radius);
    }
  }
  return data;
}

export const MODE_GLSL_CONSTANTS = `
const int MODE_COUNT = ${MODE_COUNT};
const float MODE_M[MODE_COUNT] = float[MODE_COUNT](${CIRCULAR_PLATE_MODES.map((mode) => mode.angularOrder.toFixed(1)).join(",")});
const float EXCITATION_ANGLE = ${PLATE_MODEL.excitationAngle.toFixed(6)};
`;

export const createModeArray = () => new Float32Array(MODE_COUNT);
