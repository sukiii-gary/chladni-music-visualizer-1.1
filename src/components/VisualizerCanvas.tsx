import { useEffect, useRef } from "react";
import { ParticleSimulation, type Quality, type SimulationFrame, type SimulationStats } from "../rendering/ParticleSimulation";
import type { ColorTheme } from "../rendering/ParticleMaterial";
import { CanvasFallback } from "../rendering/CanvasFallback";

interface VisualizerCanvasProps {
  getFrame: () => SimulationFrame;
  onStats: (stats: SimulationStats) => void;
  quality: Quality;
  theme: ColorTheme;
}

export function VisualizerCanvas({ getFrame, onStats, quality, theme }: VisualizerCanvasProps) {
  const gpuCanvasRef = useRef<HTMLCanvasElement>(null);
  const fallbackCanvasRef = useRef<HTMLCanvasElement>(null);
  const simulationRef = useRef<ParticleSimulation | null>(null);
  const fallbackRef = useRef<CanvasFallback | null>(null);
  const providerRef = useRef(getFrame);
  const statsRef = useRef(onStats);
  const initialThemeRef = useRef(theme);

  useEffect(() => { providerRef.current = getFrame; }, [getFrame]);
  useEffect(() => { statsRef.current = onStats; }, [onStats]);

  useEffect(() => {
    if (!gpuCanvasRef.current || !fallbackCanvasRef.current) return;
    const gpuCanvas = gpuCanvasRef.current;
    const fallbackCanvas = fallbackCanvasRef.current;
    const fallback = new CanvasFallback(
      fallbackCanvas,
      () => providerRef.current(),
      (stats) => statsRef.current(stats),
      initialThemeRef.current,
    );
    fallbackRef.current = fallback;

    const activateCompatibilityRenderer = (error?: unknown) => {
      if (error) console.warn("Using the compatibility particle renderer.", error);
      gpuCanvas.classList.remove("is-ready");
      fallback.setActive(true);
      simulationRef.current?.dispose();
      simulationRef.current = null;
    };

    const webglContext = gpuCanvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      powerPreference: "high-performance",
    });
    if (!webglContext) {
      console.info("WebGL2 unavailable; using the reduced mathematical canvas preview.");
      return () => {
        fallback.dispose();
        fallbackRef.current = null;
      };
    }
    try {
      const simulation = new ParticleSimulation(
        gpuCanvas,
        () => providerRef.current(),
        (stats) => statsRef.current(stats),
        "auto",
        initialThemeRef.current,
        webglContext,
        () => {
          gpuCanvas.classList.add("is-ready");
          fallback.setActive(false);
        },
        activateCompatibilityRenderer,
      );
      simulationRef.current = simulation;
    } catch (error) {
      console.error("Unable to initialize the GPU particle pipeline.", error);
      activateCompatibilityRenderer(error);
    }
    return () => {
      simulationRef.current?.dispose();
      simulationRef.current = null;
      fallback.dispose();
      fallbackRef.current = null;
    };
  }, []);

  useEffect(() => simulationRef.current?.setQuality(quality), [quality]);
  useEffect(() => {
    simulationRef.current?.setTheme(theme);
    fallbackRef.current?.setTheme(theme);
  }, [theme]);

  return (
    <div className="visualizer-surface" role="img" aria-label="实时圆形薄板克拉尼粒子可视化">
      <canvas ref={fallbackCanvasRef} className="visualizer-canvas fallback-canvas" aria-hidden="true" />
      <canvas ref={gpuCanvasRef} className="visualizer-canvas gpu-canvas" aria-hidden="true" />
    </div>
  );
}
