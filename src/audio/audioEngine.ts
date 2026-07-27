import type { AudioFeatureTimeline } from "./audioFeatures";
import { CIRCULAR_PLATE_MODES } from "../physics/circularPlateModes";

export class AudioEngine {
  private context: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private offset = 0;
  private startedAt = 0;
  private playing = false;
  onEnded?: () => void;

  get duration(): number {
    return this.buffer?.duration ?? 0;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  get currentTime(): number {
    if (!this.playing || !this.context) return this.offset;
    return Math.min(this.duration, Math.max(0, this.context.currentTime - this.startedAt));
  }

  private async ensureContext(): Promise<AudioContext> {
    if (!this.context) {
      this.context = new AudioContext({ sampleRate: 48000, latencyHint: "interactive" });
      this.gain = this.context.createGain();
      this.gain.gain.value = 0.82;
      this.gain.connect(this.context.destination);
    }
    if (this.context.state === "suspended") await this.context.resume();
    return this.context;
  }

  async loadFile(file: File): Promise<AudioFeatureTimeline> {
    const context = await this.ensureContext();
    const data = await file.arrayBuffer();
    const decoded = await context.decodeAudioData(data.slice(0));
    return this.setAndAnalyze(decoded);
  }

  async loadExample(): Promise<AudioFeatureTimeline> {
    const context = await this.ensureContext();
    const sampleRate = 48000;
    const duration = 24;
    const audio = context.createBuffer(1, sampleRate * duration, sampleRate);
    const channel = audio.getChannelData(0);
    // Start with the calibrated four-diameter mode so the example immediately
    // demonstrates a recognisable symmetric Chladni family, then climb through
    // progressively denser nodal structures.
    const notes = [6, 9, 10, 12, 15, 16, 17, 2].map(
      (modeIndex) => CIRCULAR_PLATE_MODES[modeIndex].naturalFrequency,
    );
    let padPhase = 0;
    let overtonePhase = 0.7;
    let shimmerPhase = 0;
    for (let index = 0; index < channel.length; index += 1) {
      const t = index / sampleRate;
      const notePosition = t / 3;
      const section = Math.floor(notePosition) % notes.length;
      const transition = notePosition - Math.floor(notePosition);
      const smoothTransition = transition * transition * (3 - 2 * transition);
      const f0 = notes[section] + (notes[(section + 1) % notes.length] - notes[section]) * smoothTransition;
      padPhase += (Math.PI * 2 * f0) / sampleRate;
      overtonePhase += (Math.PI * 2 * f0 * 1.5) / sampleRate;
      shimmerPhase += (Math.PI * 2 * f0 * 4) / sampleRate;
      const swell = 0.38 + 0.32 * Math.sin(Math.PI * ((t % 3) / 3));
      const pad = Math.sin(padPhase) * 0.24 + Math.sin(overtonePhase) * 0.15;
      const shimmer = Math.sin(shimmerPhase + Math.sin(t * 0.7)) * 0.04;
      const beatPhase = t % 0.75;
      const kick = Math.sin(2 * Math.PI * (58 - beatPhase * 34) * t) * Math.exp(-beatPhase * 18) * 0.34;
      const tickPhase = (t + 0.375) % 0.75;
      const tick = Math.sin(2 * Math.PI * 1760 * t) * Math.exp(-tickPhase * 42) * 0.055;
      channel[index] = Math.tanh((pad * swell + shimmer + kick + tick) * 1.25);
    }
    return this.setAndAnalyze(audio);
  }

  private async setAndAnalyze(buffer: AudioBuffer): Promise<AudioFeatureTimeline> {
    this.playing = false;
    this.stopSource();
    this.buffer = buffer;
    this.offset = 0;
    const mono = this.downmixAndResample(buffer, 48000);
    return this.analyze(mono, 48000);
  }

  private downmixAndResample(buffer: AudioBuffer, targetRate: number): Float32Array {
    const sourceLength = buffer.length;
    const mono = new Float32Array(sourceLength);
    for (let channelIndex = 0; channelIndex < buffer.numberOfChannels; channelIndex += 1) {
      const channel = buffer.getChannelData(channelIndex);
      for (let index = 0; index < sourceLength; index += 1) mono[index] += channel[index] / buffer.numberOfChannels;
    }
    if (buffer.sampleRate === targetRate) return mono;
    const output = new Float32Array(Math.round((sourceLength * targetRate) / buffer.sampleRate));
    const ratio = buffer.sampleRate / targetRate;
    for (let index = 0; index < output.length; index += 1) {
      const position = index * ratio;
      const a = Math.floor(position);
      const b = Math.min(sourceLength - 1, a + 1);
      output[index] = mono[a] + (mono[b] - mono[a]) * (position - a);
    }
    return output;
  }

  private analyze(samples: Float32Array, sampleRate: number): Promise<AudioFeatureTimeline> {
    return new Promise((resolve, reject) => {
      const worker = new Worker(new URL("./stftWorker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (event: MessageEvent<AudioFeatureTimeline>) => {
        resolve(event.data);
        worker.terminate();
      };
      worker.onerror = (error) => {
        reject(error);
        worker.terminate();
      };
      worker.postMessage(
        {
          samples,
          sampleRate,
          frequencies: CIRCULAR_PLATE_MODES.map((mode) => mode.naturalFrequency),
          excitationGains: CIRCULAR_PLATE_MODES.map((mode) => mode.excitationGain),
          windowSize: 4096,
          hopSize: 1024,
        },
        [samples.buffer],
      );
    });
  }

  async play(): Promise<void> {
    if (!this.buffer || this.playing) return;
    const context = await this.ensureContext();
    if (this.offset >= this.duration - 0.02) this.offset = 0;
    const source = context.createBufferSource();
    source.buffer = this.buffer;
    source.connect(this.gain!);
    source.onended = () => {
      if (this.source !== source) return;
      this.playing = false;
      this.offset = this.duration;
      this.source = null;
      this.onEnded?.();
    };
    this.startedAt = context.currentTime - this.offset;
    this.source = source;
    this.playing = true;
    source.start(0, this.offset);
  }

  pause(): void {
    if (!this.playing) return;
    this.offset = this.currentTime;
    this.playing = false;
    this.stopSource();
  }

  seek(time: number): void {
    const wasPlaying = this.playing;
    if (wasPlaying) this.pause();
    this.offset = Math.max(0, Math.min(this.duration, time));
    if (wasPlaying) void this.play();
  }

  private stopSource(): void {
    if (!this.source) return;
    this.source.onended = null;
    try { this.source.stop(); } catch { /* already stopped */ }
    this.source.disconnect();
    this.source = null;
  }

  clear(): void {
    this.playing = false;
    this.stopSource();
    this.buffer = null;
    this.offset = 0;
    this.startedAt = 0;
  }

  dispose(): void {
    this.clear();
    void this.context?.close();
    this.context = null;
    this.gain = null;
  }
}
