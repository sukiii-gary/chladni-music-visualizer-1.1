import type { SimulationFrame, SimulationStats } from "./ParticleSimulation";
import type { ColorTheme } from "./ParticleMaterial";
import {
  CIRCULAR_PLATE_MODES,
  createRadialModeLut,
  MODE_COUNT,
  PLATE_MODEL,
  RADIAL_LUT_SAMPLES,
} from "../physics/circularPlateModes";

const COLORS: Record<ColorTheme, string[]> = {
  ice: ["#6de6ff", "#b8f4ff", "#ffffff"],
  plasma: ["#784cff", "#d18aff", "#ffe2ff"],
  solar: ["#afd190", "#ffe09b", "#ffffed"],
};

export class CanvasFallback {
  private context: CanvasRenderingContext2D;
  private bufferCanvas = document.createElement("canvas");
  private bufferContext = this.bufferCanvas.getContext("2d")!;
  private points: Float32Array;
  private animationFrame = 0;
  private lastFrame = performance.now();
  private lastStats = this.lastFrame;
  private theme: ColorTheme;
  private disposed = false;
  private active = true;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private readonly radialLut = createRadialModeLut();

  constructor(
    private canvas: HTMLCanvasElement,
    private frameProvider: () => SimulationFrame,
    private statsCallback: (stats: SimulationStats) => void,
    theme: ColorTheme,
  ) {
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Canvas 2D is unavailable");
    this.context = context;
    this.theme = theme;
    const count = 18000;
    this.points = new Float32Array(count * 3);
    let seed = 0x82f63b78;
    const random = () => {
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      return (seed >>> 0) / 4294967296;
    };
    for (let index = 0; index < count; index += 1) {
      const radius = Math.sqrt(random()) * 0.995;
      const angle = random() * Math.PI * 2;
      this.points[index * 3] = Math.cos(angle) * radius;
      this.points[index * 3 + 1] = Math.sin(angle) * radius;
      this.points[index * 3 + 2] = random();
    }
    window.addEventListener("resize", this.resize);
    this.resize();
    this.animationFrame = requestAnimationFrame(this.animate);
  }

  setTheme(theme: ColorTheme): void { this.theme = theme; }
  setFrameProvider(provider: () => SimulationFrame): void { this.frameProvider = provider; }

  setActive(active: boolean): void {
    if (this.disposed || this.active === active) return;
    this.active = active;
    if (active) {
      this.lastFrame = performance.now();
      this.lastStats = this.lastFrame;
      this.animationFrame = requestAnimationFrame(this.animate);
    } else {
      cancelAnimationFrame(this.animationFrame);
    }
  }

  private field(x: number, y: number, modes: Float32Array): number {
    const radius = Math.max(0.0001, Math.sqrt(x * x + y * y));
    const theta = Math.atan2(y, x);
    let field = 0;
    for (let index = 0; index < MODE_COUNT; index += 1) {
      if (Math.abs(modes[index]) < 0.004) continue;
      const samplePosition = Math.min(1, radius) * (RADIAL_LUT_SAMPLES - 1);
      const sampleA = Math.floor(samplePosition);
      const sampleB = Math.min(RADIAL_LUT_SAMPLES - 1, sampleA + 1);
      const mix = samplePosition - sampleA;
      const offsetA = (index * RADIAL_LUT_SAMPLES + sampleA) * 4;
      const offsetB = (index * RADIAL_LUT_SAMPLES + sampleB) * 4;
      const radial = this.radialLut[offsetA]
        + (this.radialLut[offsetB] - this.radialLut[offsetA]) * mix;
      const angular = Math.cos(
        CIRCULAR_PLATE_MODES[index].angularOrder * (theta - PLATE_MODEL.excitationAngle),
      );
      field += modes[index] * radial * angular;
    }
    return field;
  }

  private animate = (now: number): void => {
    if (this.disposed || !this.active) return;
    this.animationFrame = requestAnimationFrame(this.animate);
    if (now - this.lastFrame < 32) return;
    this.lastFrame = now;
    const frame = this.frameProvider();
    const ctx = this.context;
    const draw = this.bufferContext;
    draw.clearRect(0, 0, this.width, this.height);
    draw.globalCompositeOperation = "lighter";
    const shortSide = Math.min(this.width, this.height);
    const scale = shortSide * 0.39;
    const centerX = this.width / 2;
    const centerY = this.height / 2;
    const palette = COLORS[this.theme];
    const time = now / 1000;
    for (let index = 0; index < this.points.length / 3; index += 1) {
      const offset = index * 3;
      const seed = this.points[offset + 2];
      const drift = Math.sin(time * 0.28 + seed * 9) * 0.002;
      const x = this.points[offset] + -this.points[offset + 1] * drift;
      const y = this.points[offset + 1] + this.points[offset] * drift;
      const field = Math.abs(this.field(x, y, frame.features.modes));
      const glow = Math.exp(-field * field * 118);
      if (glow < 0.075) continue;
      draw.globalAlpha = Math.min(0.98, glow * (0.38 + frame.features.rms * 0.78));
      draw.fillStyle = palette[index % 13 === 0 ? 2 : index % 3 === 0 ? 1 : 0];
      const size = (seed > 0.94 ? 2.3 : 1.15) * this.dpr;
      draw.fillRect(centerX + x * scale, centerY - y * scale, size, size);
    }
    draw.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "rgba(2,3,6,0.22)";
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.82;
    ctx.filter = `blur(${4.2 * this.dpr}px)`;
    ctx.drawImage(this.bufferCanvas, 0, 0);
    ctx.filter = "none";
    ctx.globalAlpha = 1;
    ctx.drawImage(this.bufferCanvas, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    if (now - this.lastStats > 500) {
      this.statsCallback({ fps: 30, particles: this.points.length / 3, backend: "compatibility" });
      this.lastStats = now;
    }
  };

  private resize = (): void => {
    this.dpr = Math.min(1.5, window.devicePixelRatio);
    this.width = Math.round(window.innerWidth * this.dpr);
    this.height = Math.round(window.innerHeight * this.dpr);
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.bufferCanvas.width = this.width;
    this.bufferCanvas.height = this.height;
    this.canvas.style.width = `${window.innerWidth}px`;
    this.canvas.style.height = `${window.innerHeight}px`;
    this.context.fillStyle = "#020306";
    this.context.fillRect(0, 0, this.width, this.height);
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animationFrame);
    window.removeEventListener("resize", this.resize);
  }
}
