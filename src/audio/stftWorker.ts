/// <reference lib="webworker" />

interface AnalysisRequest {
  samples: Float32Array;
  sampleRate: number;
  frequencies: number[];
  excitationGains: number[];
  windowSize: number;
  hopSize: number;
}

const workerScope: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope;

function fft(real: Float32Array, imaginary: Float32Array): void {
  const length = real.length;
  let j = 0;
  for (let i = 1; i < length; i += 1) {
    let bit = length >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tempReal = real[i];
      real[i] = real[j];
      real[j] = tempReal;
      const tempImaginary = imaginary[i];
      imaginary[i] = imaginary[j];
      imaginary[j] = tempImaginary;
    }
  }
  for (let size = 2; size <= length; size <<= 1) {
    const angle = (-2 * Math.PI) / size;
    const half = size >> 1;
    for (let start = 0; start < length; start += size) {
      for (let offset = 0; offset < half; offset += 1) {
        const theta = angle * offset;
        const wr = Math.cos(theta);
        const wi = Math.sin(theta);
        const even = start + offset;
        const odd = even + half;
        const tr = wr * real[odd] - wi * imaginary[odd];
        const ti = wr * imaginary[odd] + wi * real[odd];
        real[odd] = real[even] - tr;
        imaginary[odd] = imaginary[even] - ti;
        real[even] += tr;
        imaginary[even] += ti;
      }
    }
  }
}

workerScope.onmessage = (event: MessageEvent<AnalysisRequest>) => {
  const { samples, sampleRate, frequencies, excitationGains, windowSize, hopSize } = event.data;
  const frameCount = Math.max(1, Math.floor((samples.length - windowSize) / hopSize) + 1);
  const rms = new Float32Array(frameCount);
  const low = new Float32Array(frameCount);
  const mid = new Float32Array(frameCount);
  const high = new Float32Array(frameCount);
  const flux = new Float32Array(frameCount);
  const modes = new Float32Array(frameCount * frequencies.length);
  const real = new Float32Array(windowSize);
  const imaginary = new Float32Array(windowSize);
  const magnitude = new Float32Array(windowSize / 2);
  const previousMagnitude = new Float32Array(windowSize / 2);
  const hann = new Float32Array(windowSize);
  for (let i = 0; i < windowSize; i += 1) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (windowSize - 1));
  const hzPerBin = sampleRate / windowSize;

  for (let frame = 0; frame < frameCount; frame += 1) {
    let squareSum = 0;
    const start = frame * hopSize;
    for (let i = 0; i < windowSize; i += 1) {
      const sample = samples[start + i] ?? 0;
      squareSum += sample * sample;
      real[i] = sample * hann[i];
      imaginary[i] = 0;
    }
    fft(real, imaginary);
    rms[frame] = Math.sqrt(squareSum / windowSize);
    let lowEnergy = 0;
    let midEnergy = 0;
    let highEnergy = 0;
    let positiveFlux = 0;
    for (let bin = 1; bin < magnitude.length; bin += 1) {
      const value = Math.sqrt(real[bin] * real[bin] + imaginary[bin] * imaginary[bin]) / windowSize;
      magnitude[bin] = value;
      const frequency = bin * hzPerBin;
      const energy = value * value;
      if (frequency < 180) lowEnergy += energy;
      else if (frequency < 2000) midEnergy += energy;
      else if (frequency < 12000) highEnergy += energy;
      positiveFlux += Math.max(0, value - previousMagnitude[bin]);
    }
    low[frame] = Math.sqrt(lowEnergy);
    mid[frame] = Math.sqrt(midEnergy);
    high[frame] = Math.sqrt(highEnergy);
    flux[frame] = positiveFlux / magnitude.length;

    frequencies.forEach((frequency, modeIndex) => {
      const center = frequency / hzPerBin;
      let response = 0;
      let weightSum = 0;
      for (let delta = -7; delta <= 7; delta += 1) {
        const bin = Math.max(1, Math.min(magnitude.length - 1, Math.round(center + delta)));
        const weight = Math.exp(-0.5 * (delta / 2.8) ** 2);
        response += magnitude[bin] * weight;
        weightSum += weight;
      }
      // A gentle spectral tilt keeps the display readable for ordinary music,
      // while the point-force participation factor preserves the plate physics.
      const spectralTilt = Math.max(0.72, Math.min(1.65, (frequency / 440) ** 0.28));
      modes[frame * frequencies.length + modeIndex] =
        (response / weightSum) * Math.abs(excitationGains[modeIndex]) * spectralTilt;
    });
    previousMagnitude.set(magnitude);
  }

  const normalize = (array: Float32Array, percentile = 0.96, gain = 1) => {
    const sorted = Array.from(array).sort((a, b) => a - b);
    const reference = sorted[Math.floor((sorted.length - 1) * percentile)] || 1;
    for (let index = 0; index < array.length; index += 1) array[index] = Math.min(1, (array[index] / reference) * gain);
  };
  normalize(rms, 0.95, 0.86);
  normalize(low);
  normalize(mid);
  normalize(high);
  normalize(flux, 0.93, 0.8);

  // One global reference preserves relative energy and point-excitation
  // participation. Per-mode normalization would incorrectly make every mode
  // appear equally excitable, even when the forcing point lies near its node.
  const sortedModeEnergy = Array.from(modes).sort((a, b) => a - b);
  const modalReference =
    sortedModeEnergy[Math.floor((sortedModeEnergy.length - 1) * 0.97)] || 1;
  for (let modeIndex = 0; modeIndex < frequencies.length; modeIndex += 1) {
    let smooth = 0;
    const attack = 1 - Math.exp(-hopSize / sampleRate / 0.09);
    const release = 1 - Math.exp(-hopSize / sampleRate / 0.38);
    for (let frame = 0; frame < frameCount; frame += 1) {
      const target = Math.min(1, modes[frame * frequencies.length + modeIndex] / modalReference);
      smooth += (target - smooth) * (target > smooth ? attack : release);
      modes[frame * frequencies.length + modeIndex] =
        smooth * Math.sign(excitationGains[modeIndex] || 1);
    }
  }

  workerScope.postMessage(
    { duration: samples.length / sampleRate, frameRate: sampleRate / hopSize, rms, low, mid, high, flux, modes },
    [rms.buffer, low.buffer, mid.buffer, high.buffer, flux.buffer, modes.buffer],
  );
};

export {};
