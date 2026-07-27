import { CIRCULAR_PLATE_MODES, MODE_COUNT } from "./circularPlateModes";

export function responseAtFrequency(modeIndex: number, frequency: number): number {
  const f0 = CIRCULAR_PLATE_MODES[modeIndex].naturalFrequency;
  const q = 5.5 + modeIndex * 0.08;
  const ratio = frequency / f0;
  const denominator = Math.sqrt((1 - ratio * ratio) ** 2 + (ratio / q) ** 2);
  return Math.min(8, 1 / Math.max(0.12, denominator));
}

export function dominantModeIndices(amplitudes: Float32Array, count = 4): number[] {
  const indices = Array.from({ length: MODE_COUNT }, (_, index) => index);
  indices.sort((a, b) => Math.abs(amplitudes[b]) - Math.abs(amplitudes[a]));
  return indices.slice(0, count);
}
