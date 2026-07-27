import { CIRCULAR_PLATE_MODES, createModeArray, MODE_COUNT } from "./circularPlateModes";

const IDLE_GROUPS = [
  [1, 4, 7, 12],
  [2, 6, 9, 14],
  [3, 8, 11, 15],
  [0, 5, 13, 17],
] as const;

export function idleModalCoefficients(time: number, out: Float32Array = createModeArray()): Float32Array {
  out.fill(0);
  const phase = time * 0.075;
  const base = Math.floor(phase) % IDLE_GROUPS.length;
  const next = (base + 1) % IDLE_GROUPS.length;
  const x = phase - Math.floor(phase);
  const blend = x * x * (3 - 2 * x);
  const groups = [IDLE_GROUPS[base], IDLE_GROUPS[next]] as const;
  const weights = [1 - blend, blend];
  groups.forEach((group, groupIndex) => {
    group.forEach((mode, index) => {
      out[mode] += weights[groupIndex]
        * (0.75 - index * 0.12)
        * (0.86 + 0.14 * Math.sin(time * 0.21 + mode))
        * CIRCULAR_PLATE_MODES[mode].excitationGain;
    });
  });
  normalizeModalCoefficients(out);
  return out;
}

export function normalizeModalCoefficients(values: Float32Array): Float32Array {
  let sum = 0;
  for (let index = 0; index < MODE_COUNT; index += 1) sum += values[index] * values[index];
  const scale = 1 / Math.max(0.001, Math.sqrt(sum));
  for (let index = 0; index < MODE_COUNT; index += 1) values[index] *= scale;
  return values;
}
