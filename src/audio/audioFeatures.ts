import { createModeArray, MODE_COUNT } from "../physics/circularPlateModes";

export interface AudioFeatureTimeline {
  duration: number;
  frameRate: number;
  rms: Float32Array;
  low: Float32Array;
  mid: Float32Array;
  high: Float32Array;
  flux: Float32Array;
  modes: Float32Array;
}

export interface AudioFrameFeatures {
  rms: number;
  low: number;
  mid: number;
  high: number;
  flux: number;
  modes: Float32Array;
}

export const silentFrame = (): AudioFrameFeatures => ({
  rms: 0.15,
  low: 0.15,
  mid: 0.12,
  high: 0.08,
  flux: 0,
  modes: createModeArray(),
});

export function sampleTimeline(
  timeline: AudioFeatureTimeline,
  time: number,
  out: AudioFrameFeatures,
): AudioFrameFeatures {
  const maxIndex = timeline.rms.length - 1;
  const frame = Math.max(0, Math.min(maxIndex, time * timeline.frameRate));
  const a = Math.floor(frame);
  const b = Math.min(maxIndex, a + 1);
  const mix = frame - a;
  const lerp = (array: Float32Array) => array[a] + (array[b] - array[a]) * mix;
  out.rms = lerp(timeline.rms);
  out.low = lerp(timeline.low);
  out.mid = lerp(timeline.mid);
  out.high = lerp(timeline.high);
  out.flux = lerp(timeline.flux);
  for (let index = 0; index < MODE_COUNT; index += 1) {
    const offsetA = a * MODE_COUNT + index;
    const offsetB = b * MODE_COUNT + index;
    out.modes[index] = timeline.modes[offsetA] + (timeline.modes[offsetB] - timeline.modes[offsetA]) * mix;
  }
  return out;
}

