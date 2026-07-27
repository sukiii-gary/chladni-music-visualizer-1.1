import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowsInSimple,
  ArrowsOutSimple,
  CaretDown,
  CaretUp,
  CheckCircle,
  Crosshair,
  FileAudio,
  Flask,
  Gauge,
  MusicNotes,
  Pause,
  Play,
  SpeakerHigh,
  UploadSimple,
  Waveform,
  X,
} from "@phosphor-icons/react";
import { AudioEngine } from "./audio/audioEngine";
import { sampleTimeline, silentFrame, type AudioFeatureTimeline } from "./audio/audioFeatures";
import { idleModalCoefficients } from "./physics/chladniField";
import { CIRCULAR_PLATE_MODES, PLATE_MODEL } from "./physics/circularPlateModes";
import { dominantModeIndices } from "./physics/modalResponse";
import { VisualizerCanvas } from "./components/VisualizerCanvas";
import type { Quality, SimulationFrame, SimulationStats } from "./rendering/ParticleSimulation";
import type { ColorTheme } from "./rendering/ParticleMaterial";

const formatTime = (seconds: number) => {
  const value = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  return `${Math.floor(value / 60)}:${Math.floor(value % 60).toString().padStart(2, "0")}`;
};

const THEME_OPTIONS: { id: ColorTheme; label: string }[] = [
  { id: "ice", label: "Ice" },
  { id: "plasma", label: "Plasma" },
  { id: "solar", label: "Solar" },
];

export function App() {
  const engineRef = useRef(new AudioEngine());
  const timelineRef = useRef<AudioFeatureTimeline | null>(null);
  const sampledFrameRef = useRef(silentFrame());
  const idleStartRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<"intro" | "visualizer">("intro");
  const hasVisualizerHistoryEntryRef = useRef(false);
  const [stage, setStage] = useState<"intro" | "visualizer">("intro");
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [trackName, setTrackName] = useState("示例：Resonant Field");
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [theme, setTheme] = useState<ColorTheme>("plasma");
  const [quality, setQuality] = useState<Quality>("auto");
  const [panelOpen, setPanelOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [stats, setStats] = useState<SimulationStats>({ fps: 0, particles: 0, backend: "compatibility" });
  const [timeline, setTimeline] = useState<AudioFeatureTimeline | null>(null);

  const resetToIntro = useCallback((navigateBack = true) => {
    engineRef.current.clear();
    timelineRef.current = null;
    sampledFrameRef.current = silentFrame();
    idleStartRef.current = null;
    stageRef.current = "intro";
    setStage("intro");
    setTimeline(null);
    setPlaying(false);
    setTrackName("示例：Resonant Field");
    setDuration(0);
    setCurrentTime(0);
    setPanelOpen(false);
    setLoading(false);
    setDragging(false);
    setErrorMessage("");
    if (inputRef.current) inputRef.current.value = "";

    if (document.fullscreenElement) void document.exitFullscreen?.();
    if (navigateBack && hasVisualizerHistoryEntryRef.current) {
      hasVisualizerHistoryEntryRef.current = false;
      window.history.back();
    }
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    engine.onEnded = () => setPlaying(false);
    const interval = window.setInterval(() => {
      setCurrentTime(engine.currentTime);
      setPlaying((value) => value === engine.isPlaying ? value : engine.isPlaying);
    }, 120);
    return () => {
      window.clearInterval(interval);
      engine.dispose();
    };
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      if (stageRef.current === "visualizer") resetToIntro(false);
      hasVisualizerHistoryEntryRef.current = false;
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && stageRef.current === "visualizer" && !document.fullscreenElement) {
        resetToIntro();
      }
      const target = event.target as HTMLElement | null;
      const isInteractive = target?.matches("button, input, select, textarea, [contenteditable='true']");
      if (event.code === "Space" && stageRef.current === "visualizer" && !isInteractive) {
        event.preventDefault();
        const engine = engineRef.current;
        if (engine.isPlaying) {
          engine.pause();
          setPlaying(false);
        } else {
          void engine.play().then(() => setPlaying(engine.isPlaying));
        }
      }
    };
    const handleFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    window.addEventListener("popstate", handlePopState);
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("fullscreenchange", handleFullscreen);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("fullscreenchange", handleFullscreen);
    };
  }, [resetToIntro]);

  const getSimulationFrame = useCallback((): SimulationFrame => {
    const engine = engineRef.current;
    const activeTimeline = timelineRef.current;
    const features = sampledFrameRef.current;
    if (activeTimeline) {
      sampleTimeline(activeTimeline, engine.currentTime, features);
      return { audioTime: engine.currentTime, playing: engine.isPlaying, features };
    }
    const now = performance.now() / 1000;
    const idleStart = idleStartRef.current ?? now;
    idleStartRef.current = idleStart;
    const idleTime = now - idleStart;
    idleModalCoefficients(idleTime, features.modes);
    features.rms = 0.34 + 0.08 * Math.sin(idleTime * 0.31);
    features.low = 0.3;
    features.mid = 0.35;
    features.high = 0.18;
    features.flux = 0.04 + 0.02 * Math.sin(idleTime * 0.8);
    return { audioTime: idleTime, playing: true, features };
  }, []);

  const acceptTimeline = async (nextTimeline: AudioFeatureTimeline, name: string) => {
    timelineRef.current = nextTimeline;
    setTimeline(nextTimeline);
    setDuration(engineRef.current.duration);
    setTrackName(name);
    setCurrentTime(0);
    setErrorMessage("");
    if (!hasVisualizerHistoryEntryRef.current) {
      window.history.pushState({ chladniView: "visualizer" }, "");
      hasVisualizerHistoryEntryRef.current = true;
    }
    stageRef.current = "visualizer";
    setStage("visualizer");
    setLoading(false);
    await engineRef.current.play();
    setPlaying(engineRef.current.isPlaying);
  };

  const loadExample = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const nextTimeline = await engineRef.current.loadExample();
      await acceptTimeline(nextTimeline, "示例：Resonant Field");
    } catch (error) {
      console.error(error);
      setLoading(false);
      setErrorMessage("示例音频生成失败，请稍后重试。");
    }
  };

  const loadFile = async (file: File) => {
    setLoading(true);
    try {
      const nextTimeline = await engineRef.current.loadFile(file);
      await acceptTimeline(nextTimeline, file.name.replace(/\.[^.]+$/, ""));
    } catch (error) {
      console.error(error);
      setLoading(false);
      setErrorMessage("无法解码该音频，请尝试 WAV、MP3、M4A 或浏览器支持的格式。");
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragging(false);
    if (loading) return;
    const file = Array.from(event.dataTransfer.files).find((candidate) =>
      candidate.type.startsWith("audio/") || /\.(wav|mp3|m4a)$/i.test(candidate.name),
    );
    if (file) void loadFile(file);
    else setErrorMessage("请拖入 WAV、MP3 或 M4A 音频文件。");
  };

  const togglePlayback = async () => {
    const engine = engineRef.current;
    if (engine.isPlaying) engine.pause();
    else await engine.play();
    setPlaying(engine.isPlaying);
  };

  const dominantModes = useMemo(() => {
    if (!timeline) return [7, 12, 1];
    const displayFrame = silentFrame();
    sampleTimeline(timeline, currentTime, displayFrame);
    return dominantModeIndices(displayFrame.modes, 3);
  }, [timeline, currentTime]);

  const displayedRms = useMemo(() => {
    if (!timeline) return 0.15;
    const displayFrame = silentFrame();
    return sampleTimeline(timeline, currentTime, displayFrame).rms;
  }, [timeline, currentTime]);

  const frequencyRange = useMemo(() => {
    const frequencies = dominantModes.map((index) => CIRCULAR_PLATE_MODES[index].naturalFrequency);
    return `${Math.min(...frequencies).toFixed(0)}–${Math.max(...frequencies).toFixed(0)} Hz`;
  }, [dominantModes]);

  return (
    <main
      className={`app-shell stage-${stage} ${dragging ? "is-dragging" : ""}`}
      onDragEnter={(event) => {
        event.preventDefault();
        if (!loading) setDragging(true);
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) setDragging(false);
      }}
      onDrop={handleDrop}
    >
      <VisualizerCanvas getFrame={getSimulationFrame} onStats={setStats} quality={quality} theme={theme} />
      <div className="grain-overlay" aria-hidden="true" />

      {stage === "intro" ? (
        <section className="intro" aria-labelledby="hero-title">
          <div className="intro-heading">
            <span className="eyebrow"><Flask size={14} weight="regular" /> CIRCULAR PLATE / REAL-TIME <em>v1.1</em></span>
            <h1 id="hero-title">让声音显形</h1>
            <p>基于理想固支圆板本征模的实时音乐可视化</p>
            <div className="verification-line">
              <span><CheckCircle size={13} weight="fill" /> Kirchhoff–Love 模型</span>
              <span><Crosshair size={13} weight="fill" /> 单点激振</span>
              <span><Waveform size={13} weight="fill" /> 连续模态混合</span>
            </div>
          </div>
          <div className="intro-actions">
            <button className="primary-action" type="button" onClick={() => inputRef.current?.click()} disabled={loading}>
              <UploadSimple size={18} weight="bold" />
              <span>{loading ? "正在解析音频…" : "上传音乐"}</span>
            </button>
            <button className="secondary-action" type="button" onClick={loadExample} disabled={loading}>
              <MusicNotes size={18} weight="fill" />
              <span>播放示例</span>
            </button>
            <p className="model-note">可拖入音频 · 18 组 Jₘ + Iₘ 本征模 · GPU 粒子场</p>
          </div>
        </section>
      ) : (
        <>
          <header className="topbar">
            <div className="topbar-start">
              <button className="quiet-button back-button" type="button" onClick={() => resetToIntro()} aria-label="停止播放并返回首页">
                <ArrowLeft size={16} /> 返回首页
              </button>
              <div className="brand-mark">
                <span className="brand-dot" />
                <div><strong>让声音显形</strong><small>PHYSICS MODEL / v1.1</small></div>
              </div>
            </div>
            <button className="quiet-button" type="button" onClick={() => setPanelOpen((value) => !value)} aria-expanded={panelOpen}>
              <Gauge size={17} /> 科学信息 {panelOpen ? <CaretUp size={13} /> : <CaretDown size={13} />}
            </button>
          </header>

          <aside className={`science-panel ${panelOpen ? "is-open" : ""}`} aria-hidden={!panelOpen}>
            <div className="panel-title">
              <span><Flask size={16} /> 实时场状态</span>
              <em><CheckCircle size={12} weight="fill" /> VERIFIED</em>
            </div>
            <dl>
              <div><dt>当前时间</dt><dd>{formatTime(currentTime)}</dd></div>
              <div><dt>主要频率</dt><dd>{frequencyRange}</dd></div>
              <div><dt>RMS</dt><dd>{displayedRms.toFixed(3)}</dd></div>
              <div><dt>活跃粒子</dt><dd>{stats.particles.toLocaleString()}</dd></div>
              <div><dt>帧率</dt><dd>{stats.fps} FPS</dd></div>
              <div><dt>渲染模式</dt><dd>{stats.backend === "gpu" ? "GPU" : "兼容模式"}</dd></div>
              <div><dt>薄板模型</dt><dd>Kirchhoff–Love</dd></div>
              <div><dt>边界</dt><dd>w = ∂w/∂r = 0</dd></div>
              <div><dt>激振点</dt><dd>{PLATE_MODEL.excitationRadius.toFixed(3)}a · 0°</dd></div>
              <div><dt>保留对称</dt><dd>共同镜面对称轴</dd></div>
            </dl>
            <div className="mode-list">
              <span>主要模态</span>
              {dominantModes.map((index) => (
                <div key={CIRCULAR_PLATE_MODES[index].id}>
                  <code>{CIRCULAR_PLATE_MODES[index].id}</code>
                  <span>
                    {CIRCULAR_PLATE_MODES[index].label}
                    <small>{CIRCULAR_PLATE_MODES[index].naturalFrequency.toFixed(0)} Hz</small>
                  </span>
                </div>
              ))}
            </div>
            <p className="panel-note">绝对频率以 (4,1) 模态 = 440 Hz 标定；相对频率遵循 λ²。</p>
          </aside>

          <section className="player-dock" aria-label="音乐控制">
            <div className="track-row">
              <div className="track-title">
                <span className={`play-state ${playing ? "is-playing" : ""}`} aria-hidden="true" />
                <SpeakerHigh size={15} weight="fill" />
                <span>{trackName}</span>
              </div>
              <div className="time-readout">{formatTime(currentTime)} <span>/</span> {formatTime(duration)}</div>
            </div>
            <input
              className="timeline"
              type="range"
              min={0}
              max={Math.max(duration, 0.01)}
              step={0.01}
              value={Math.min(currentTime, duration || 0)}
              aria-label="播放进度"
              style={{ "--progress": `${duration ? (currentTime / duration) * 100 : 0}%` } as React.CSSProperties}
              onChange={(event) => {
                const value = Number(event.currentTarget.value);
                engineRef.current.seek(value);
                setCurrentTime(value);
              }}
            />
            <div className="control-row">
              <div className="theme-switch" aria-label="配色">
                {THEME_OPTIONS.map((option) => (
                  <button key={option.id} type="button" className={theme === option.id ? "active" : ""} onClick={() => setTheme(option.id)}>
                    <span className={`theme-swatch swatch-${option.id}`} />{option.label}
                  </button>
                ))}
              </div>
              <button className="play-button" type="button" onClick={togglePlayback} aria-label={playing ? "暂停" : "播放"}>
                {playing ? <Pause size={20} weight="fill" /> : <Play size={20} weight="fill" />}
              </button>
              <div className="dock-actions">
                <label className="quality-select">
                  <span>QUALITY</span>
                  <select value={quality} onChange={(event) => setQuality(event.target.value as Quality)} aria-label="画质">
                    <option value="auto">AUTO</option><option value="low">LOW</option><option value="medium">MEDIUM</option><option value="high">HIGH</option>
                  </select>
                </label>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={fullscreen ? "退出全屏" : "全屏"}
                  title={fullscreen ? "退出全屏" : "全屏"}
                  onClick={() => {
                    if (document.fullscreenElement) void document.exitFullscreen?.();
                    else void document.documentElement.requestFullscreen?.();
                  }}
                >
                  {fullscreen ? <ArrowsInSimple size={18} /> : <ArrowsOutSimple size={18} />}
                </button>
              </div>
            </div>
            <div className="keyboard-hint"><span>Space 播放 / 暂停</span><span>Esc 返回</span></div>
          </section>
        </>
      )}

      <input
        ref={inputRef}
        className="visually-hidden"
        type="file"
        accept="audio/wav,audio/mpeg,audio/mp4,audio/x-m4a,.wav,.mp3,.m4a"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void loadFile(file);
        }}
      />
      {loading && <div className="loading-pill"><FileAudio size={16} /> 正在执行 STFT 与模态响应分析</div>}
      {dragging && (
        <div className="drop-overlay" aria-hidden="true">
          <FileAudio size={28} weight="duotone" />
          <strong>释放以分析音频</strong>
          <span>WAV · MP3 · M4A</span>
        </div>
      )}
      {errorMessage && (
        <div className="error-toast" role="alert">
          <span>{errorMessage}</span>
          <button type="button" onClick={() => setErrorMessage("")} aria-label="关闭提示"><X size={15} /></button>
        </div>
      )}
    </main>
  );
}
