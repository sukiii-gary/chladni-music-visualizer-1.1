import * as THREE from "three";
import {
  createModeArray,
  createRadialModeLut,
  MODE_COUNT,
  RADIAL_LUT_SAMPLES,
} from "../physics/circularPlateModes";
import type { AudioFrameFeatures } from "../audio/audioFeatures";
import { createParticleMaterial, applyTheme, type ColorTheme } from "./ParticleMaterial";
import { createPostProcessing, type PostProcessingPipeline } from "./postprocessing";
import { computeFragmentShader, computeVertexShader } from "./shaders/computeShader";

export type Quality = "auto" | "low" | "medium" | "high";

export interface SimulationFrame {
  audioTime: number;
  playing: boolean;
  features: AudioFrameFeatures;
}

export interface SimulationStats {
  fps: number;
  particles: number;
  backend: "gpu" | "compatibility";
}

interface ParticleResources {
  size: number;
  count: number;
  targets: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  currentTexture: THREE.Texture;
  nextTarget: number;
  initialTexture: THREE.DataTexture;
  seedTexture: THREE.DataTexture;
  geometry: THREE.BufferGeometry;
  points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
}

export class ParticleSimulation {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -2, 2);
  private readonly computeScene = new THREE.Scene();
  private readonly computeCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly computeMaterial: THREE.ShaderMaterial;
  private readonly particleMaterial = createParticleMaterial();
  private readonly radialModeTexture: THREE.DataTexture;
  private readonly computeQuad: THREE.Mesh;
  private readonly smoothedModes = createModeArray();
  private readonly pointer = new THREE.Vector2(9, 9);
  private readonly pointerTarget = new THREE.Vector2(9, 9);
  private pipeline: PostProcessingPipeline;
  private resources!: ParticleResources;
  private quality: Quality;
  private resolvedQuality: Exclude<Quality, "auto">;
  private frameProvider: () => SimulationFrame;
  private statsCallback: (stats: SimulationStats) => void;
  private animationFrame = 0;
  private lastFrameTime = performance.now();
  private lastStatsTime = this.lastFrameTime;
  private renderedFrames = 0;
  private pointerStrength = 0;
  private disposed = false;
  private reducedMotion = false;
  private hidden = false;
  private ready = false;
  private validationFrames = 0;
  private readonly pixelProbe = new Uint8Array(4);
  private readonly readyCallback: () => void;
  private readonly failureCallback: (error: unknown) => void;

  constructor(
    canvas: HTMLCanvasElement,
    frameProvider: () => SimulationFrame,
    statsCallback: (stats: SimulationStats) => void,
    quality: Quality = "auto",
    theme: ColorTheme = "ice",
    webglContext?: WebGL2RenderingContext,
    readyCallback: () => void = () => undefined,
    failureCallback: (error: unknown) => void = () => undefined,
  ) {
    this.canvas = canvas;
    this.frameProvider = frameProvider;
    this.statsCallback = statsCallback;
    this.quality = quality;
    this.readyCallback = readyCallback;
    this.failureCallback = failureCallback;
    this.resolvedQuality = this.resolveQuality(quality);
    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.renderer = new THREE.WebGLRenderer({ canvas, context: webglContext, antialias: false, alpha: false, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x020306, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.radialModeTexture = new THREE.DataTexture(
      createRadialModeLut(),
      RADIAL_LUT_SAMPLES,
      MODE_COUNT,
      THREE.RGBAFormat,
      THREE.FloatType,
    );
    this.radialModeTexture.needsUpdate = true;
    this.radialModeTexture.minFilter = THREE.NearestFilter;
    this.radialModeTexture.magFilter = THREE.NearestFilter;
    this.radialModeTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.radialModeTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.radialModeTexture.generateMipmaps = false;
    this.computeMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        uState: { value: null },
        uSeedLife: { value: null },
        uDelta: { value: 0.016 },
        uVisualTime: { value: 0 },
        uFlux: { value: 0 },
        uRms: { value: 0.2 },
        uPointer: { value: this.pointer },
        uPointerStrength: { value: 0 },
        uMotionScale: { value: 1 },
        uAmplitudes: { value: this.smoothedModes },
        uRadialModes: { value: this.radialModeTexture },
      },
      vertexShader: computeVertexShader,
      fragmentShader: computeFragmentShader,
      depthWrite: false,
      depthTest: false,
    });
    this.computeQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.computeMaterial);
    this.computeScene.add(this.computeQuad);
    applyTheme(this.particleMaterial, theme);
    this.resources = this.createResources(this.textureSize(this.resolvedQuality));
    this.scene.add(this.resources.points);
    this.pipeline = createPostProcessing(this.renderer, this.scene, this.camera, window.innerWidth, window.innerHeight);
    this.validateGpuPipeline();
    this.bindEvents();
    this.resize();
    this.animationFrame = requestAnimationFrame(this.animate);
  }

  setTheme(theme: ColorTheme): void {
    applyTheme(this.particleMaterial, theme);
  }

  setQuality(quality: Quality): void {
    const resolved = this.resolveQuality(quality);
    this.quality = quality;
    if (resolved === this.resolvedQuality) return;
    const previous = this.resources;
    this.scene.remove(previous.points);
    this.resources = this.createResources(this.textureSize(resolved));
    this.scene.add(this.resources.points);
    this.disposeResources(previous);
    this.resolvedQuality = resolved;
    this.resize();
  }

  setFrameProvider(provider: () => SimulationFrame): void {
    this.frameProvider = provider;
  }

  private resolveQuality(quality: Quality): Exclude<Quality, "auto"> {
    if (quality !== "auto") return quality;
    const compact = Math.min(window.innerWidth, window.innerHeight) < 720;
    const constrained = navigator.hardwareConcurrency <= 6 || ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4;
    return compact || constrained ? "low" : "medium";
  }

  private textureSize(quality: Exclude<Quality, "auto">): number {
    return quality === "high" ? 512 : quality === "medium" ? 384 : 256;
  }

  private createResources(size: number): ParticleResources {
    const count = size * size;
    const stateData = new Float32Array(count * 4);
    const seedData = new Float32Array(count * 4);
    let randomState = 0x91e10da5;
    const random = () => {
      randomState ^= randomState << 13;
      randomState ^= randomState >>> 17;
      randomState ^= randomState << 5;
      return (randomState >>> 0) / 4294967296;
    };
    for (let index = 0; index < count; index += 1) {
      const radius = Math.sqrt(random()) * 0.985;
      const angle = random() * Math.PI * 2;
      stateData[index * 4] = Math.cos(angle) * radius;
      stateData[index * 4 + 1] = Math.sin(angle) * radius;
      stateData[index * 4 + 2] = (random() - 0.5) * 0.006;
      stateData[index * 4 + 3] = (random() - 0.5) * 0.006;
      seedData[index * 4] = random();
      seedData[index * 4 + 1] = random();
      seedData[index * 4 + 2] = random();
      seedData[index * 4 + 3] = 0.5 + random() * 0.5;
    }
    const initialTexture = new THREE.DataTexture(stateData, size, size, THREE.RGBAFormat, THREE.FloatType);
    initialTexture.needsUpdate = true;
    initialTexture.minFilter = THREE.NearestFilter;
    initialTexture.magFilter = THREE.NearestFilter;
    const seedTexture = new THREE.DataTexture(seedData, size, size, THREE.RGBAFormat, THREE.FloatType);
    seedTexture.needsUpdate = true;
    seedTexture.minFilter = THREE.NearestFilter;
    seedTexture.magFilter = THREE.NearestFilter;
    const makeTarget = () => new THREE.WebGLRenderTarget(size, size, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });
    const references = new Float32Array(count * 2);
    const positions = new Float32Array(count * 3);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const index = y * size + x;
        references[index * 2] = (x + 0.5) / size;
        references[index * 2 + 1] = (y + 0.5) / size;
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("reference", new THREE.BufferAttribute(references, 2));
    const points = new THREE.Points(geometry, this.particleMaterial);
    points.frustumCulled = false;
    this.computeMaterial.uniforms.uSeedLife.value = seedTexture;
    this.particleMaterial.uniforms.uSeedLife.value = seedTexture;
    return {
      size,
      count,
      targets: [makeTarget(), makeTarget()],
      currentTexture: initialTexture,
      nextTarget: 0,
      initialTexture,
      seedTexture,
      geometry,
      points,
    };
  }

  private validateGpuPipeline(): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl.getExtension("EXT_color_buffer_float")) {
      throw new Error("This browser cannot render the floating-point particle state texture.");
    }

    let shaderFailure = "";
    const previousShaderHandler = this.renderer.debug.onShaderError;
    this.renderer.debug.onShaderError = (context, program, vertexShader, fragmentShader) => {
      shaderFailure = [
        context.getProgramInfoLog(program),
        context.getShaderInfoLog(vertexShader),
        context.getShaderInfoLog(fragmentShader),
      ].filter(Boolean).join("\n");
    };
    this.renderer.compile(this.computeScene, this.computeCamera);
    this.renderer.compile(this.scene, this.camera);
    this.renderer.debug.onShaderError = previousShaderHandler;
    if (shaderFailure) throw new Error(`Particle shader compilation failed:\n${shaderFailure}`);

    this.renderer.setRenderTarget(this.resources.targets[0]);
    const framebufferStatus = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    this.renderer.setRenderTarget(null);
    if (framebufferStatus !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error(`Floating-point particle framebuffer is incomplete (${framebufferStatus}).`);
    }
  }

  private hasVisibleOutput(): boolean {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;
    if (width < 2 || height < 2) return false;
    let brightSamples = 0;
    for (let row = 1; row <= 7; row += 1) {
      for (let column = 1; column <= 7; column += 1) {
        const x = Math.min(width - 1, Math.floor((width * column) / 8));
        const y = Math.min(height - 1, Math.floor((height * row) / 8));
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.pixelProbe);
        if (this.pixelProbe[0] + this.pixelProbe[1] + this.pixelProbe[2] > 30) brightSamples += 1;
      }
    }
    return brightSamples >= 2;
  }

  private animate = (now: number): void => {
    if (this.disposed) return;
    try {
      const elapsed = (now - this.lastFrameTime) / 1000;
      if (!(this.hidden && elapsed < 1 / 15)) {
        this.lastFrameTime = now;
        const delta = Math.min(0.034, Math.max(0.001, elapsed));
        const frame = this.frameProvider();
        const smoothing = 1 - Math.exp(-delta / (frame.playing ? 0.22 : 0.38));
        for (let index = 0; index < MODE_COUNT; index += 1) {
          this.smoothedModes[index] += (frame.features.modes[index] - this.smoothedModes[index]) * smoothing;
        }
        this.pointer.lerp(this.pointerTarget, 1 - Math.exp(-delta * 3));
        this.pointerStrength *= Math.exp(-delta * 3.8);
        this.resources.points.rotation.x += ((this.pointer.y * 0.018) - this.resources.points.rotation.x) * delta * 1.6;
        this.resources.points.rotation.y += ((this.pointer.x * -0.018) - this.resources.points.rotation.y) * delta * 1.6;

        this.computeMaterial.uniforms.uState.value = this.resources.currentTexture;
        this.computeMaterial.uniforms.uDelta.value = delta;
        this.computeMaterial.uniforms.uVisualTime.value = frame.audioTime;
        this.computeMaterial.uniforms.uFlux.value = frame.features.flux;
        this.computeMaterial.uniforms.uRms.value = frame.features.rms;
        this.computeMaterial.uniforms.uPointerStrength.value = this.pointerStrength;
        this.computeMaterial.uniforms.uMotionScale.value = this.reducedMotion ? 0.28 : 1;
        const target = this.resources.targets[this.resources.nextTarget];
        this.renderer.setRenderTarget(target);
        this.renderer.render(this.computeScene, this.computeCamera);
        this.renderer.setRenderTarget(null);
        this.resources.currentTexture = target.texture;
        this.resources.nextTarget = this.resources.nextTarget === 0 ? 1 : 0;

        this.particleMaterial.uniforms.uState.value = this.resources.currentTexture;
        this.particleMaterial.uniforms.uRms.value = frame.features.rms;
        this.particleMaterial.uniforms.uHigh.value = frame.features.high;
        this.particleMaterial.uniforms.uVisualTime.value = frame.audioTime;
        this.particleMaterial.uniforms.uExposure.value = 0.78 + frame.features.rms * 0.48;
        this.pipeline.bloom.strength = 0.76 + frame.features.rms * 0.42;
        this.pipeline.composer.render(delta);

        if (!this.ready) {
          this.validationFrames += 1;
          if (this.validationFrames >= 3 && this.hasVisibleOutput()) {
            this.ready = true;
            this.readyCallback();
          } else if (this.validationFrames >= 24) {
            throw new Error("The GPU pipeline produced no visible particle output.");
          }
        }

        this.renderedFrames += 1;
        if (now - this.lastStatsTime >= 500) {
          this.statsCallback({
            fps: Math.round((this.renderedFrames * 1000) / (now - this.lastStatsTime)),
            particles: this.resources.count,
            backend: "gpu",
          });
          this.renderedFrames = 0;
          this.lastStatsTime = now;
        }
      }
      this.animationFrame = requestAnimationFrame(this.animate);
    } catch (error) {
      console.error("GPU particle rendering stopped; keeping the compatibility renderer visible.", error);
      this.failureCallback(error);
    }
  };

  private bindEvents(): void {
    window.addEventListener("resize", this.resize);
    document.addEventListener("visibilitychange", this.visibilityChange);
    this.canvas.addEventListener("pointermove", this.pointerMove, { passive: true });
    this.canvas.addEventListener("pointerdown", this.pointerDown, { passive: true });
    this.canvas.addEventListener("webglcontextlost", this.contextLost);
  }

  private pointerMove = (event: PointerEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    const shortSide = Math.min(rect.width, rect.height);
    this.pointerTarget.set(((event.clientX - rect.left - rect.width / 2) / shortSide) * 2.5, (-(event.clientY - rect.top - rect.height / 2) / shortSide) * 2.5);
  };

  private contextLost = (event: Event): void => {
    event.preventDefault();
    this.failureCallback(new Error("The WebGL context was lost."));
  };

  private pointerDown = (event: PointerEvent): void => {
    this.pointerMove(event);
    this.pointer.copy(this.pointerTarget);
    this.pointerStrength = 1;
  };

  private visibilityChange = (): void => {
    this.hidden = document.hidden;
    this.lastFrameTime = performance.now();
  };

  private resize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const aspect = width / height;
    const half = 1.25;
    if (aspect >= 1) {
      this.camera.left = -half * aspect;
      this.camera.right = half * aspect;
      this.camera.top = half;
      this.camera.bottom = -half;
    } else {
      this.camera.left = -half;
      this.camera.right = half;
      this.camera.top = half / aspect;
      this.camera.bottom = -half / aspect;
    }
    this.camera.updateProjectionMatrix();
    const qualityDpr = this.resolvedQuality === "high" ? 1.65 : this.resolvedQuality === "medium" ? 1.35 : 1;
    const pixelRatio = Math.min(window.devicePixelRatio, qualityDpr);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.pipeline?.composer.setPixelRatio(pixelRatio);
    this.pipeline?.composer.setSize(width, height);
    this.particleMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.particleMaterial.uniforms.uPointSize.value = this.resolvedQuality === "high" ? 1.42 : this.resolvedQuality === "medium" ? 1.58 : 1.82;
  };

  private disposeResources(resources: ParticleResources): void {
    resources.targets.forEach((target) => target.dispose());
    resources.initialTexture.dispose();
    resources.seedTexture.dispose();
    resources.geometry.dispose();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animationFrame);
    window.removeEventListener("resize", this.resize);
    document.removeEventListener("visibilitychange", this.visibilityChange);
    this.canvas.removeEventListener("pointermove", this.pointerMove);
    this.canvas.removeEventListener("pointerdown", this.pointerDown);
    this.canvas.removeEventListener("webglcontextlost", this.contextLost);
    this.disposeResources(this.resources);
    this.computeQuad.geometry.dispose();
    this.radialModeTexture.dispose();
    this.computeMaterial.dispose();
    this.particleMaterial.dispose();
    this.pipeline.dispose();
    this.renderer.dispose();
  }
}
