# 让声音显形 v1.1

基于理想固支圆板本征模、Web Audio、Three.js 与 GPU 粒子计算的实时音乐克拉尼可视化。运行时不加载任何克拉尼图片、视频、GIF、Sprite Sheet 或预渲染帧。

v1.1 将 v1.0 的拓扑近似模态升级为 Kirchhoff–Love 固支圆板的 Bessel / modified-Bessel 本征函数，并加入物理一致的偏心点激振参与因子与自动验证测试。完整审计见 [`PHYSICS_VALIDATION_v1.1.md`](./PHYSICS_VALIDATION_v1.1.md)。

## 运行与验证

```bash
npm install
npm run dev
```

提交或部署前依次运行：

```bash
npm run typecheck
npm run test:physics
npm run build
npm run test:sites
```

推荐使用支持 WebGL2、浮点纹理和 Web Audio 的最新版 Chrome、Edge、Safari 或 Firefox。无法建立完整 GPU 管线时，页面自动保留 18,000 粒子的 Canvas 数学兼容渲染，不会出现有声音但画面全黑。

## GitHub Pages 发布

仓库包含 `.github/workflows/deploy-pages.yml`。将项目推送到公开 GitHub 仓库的 `main` 分支后：

1. 打开仓库的 **Settings → Pages**；
2. 在 **Build and deployment → Source** 中选择 **GitHub Actions**；
3. 等待 **Actions → Deploy to GitHub Pages** 变绿；
4. 网站地址通常为 `https://<用户名>.github.io/<仓库名>/`。

工作流会按以下顺序执行，避免在干净 Runner 中先测试不存在的 `dist`：

1. `npm ci`
2. `npm run typecheck`
3. `npm run test:physics`
4. `npm run build`
5. `npm run test:sites`
6. 上传 `dist/client` 并部署

Vite 使用相对资源路径，因此同一构建可部署到 GitHub Pages 项目子路径、自定义域名根路径或 Sites。

## v1.1 圆板数学模型

采用均匀、各向同性、线性、小挠度 Kirchhoff–Love 薄板：

```text
D ∇⁴w + ρh ∂²w/∂t² = p(r, θ, t)
D = Eh³ / [12(1 - ν²)]
```

固支圆边界同时满足：

```text
w(a, θ) = 0
∂w/∂r (a, θ) = 0
```

第 `(m,n)` 个本征模写为：

```text
Φₘₙ(r, θ) =
Nₘₙ [Jₘ(λₘₙ r/a) - Jₘ(λₘₙ)/Iₘ(λₘₙ) · Iₘ(λₘₙ r/a)]
· cos[m(θ - θ₀)]
```

其中 `λₘₙ` 是特征方程的根：

```text
Jₘ(λ) I'ₘ(λ) - J'ₘ(λ) Iₘ(λ) = 0
```

相对固有频率严格遵循：

```text
fₘₙ ∝ λₘₙ²
```

网站未假定某一块真实金属板的半径、厚度和材料参数，而是将 `(4,1)` 模态标定为 440 Hz，再保留所有模态的物理频率比。因此它适合实时可视化和节点拓扑研究，不应被当作指定实物板的计量级频率预测。

### 模态与对称性

- `m` 是节径数量；
- `n-1` 是内部节圆数量；
- 同一圆板的 `cos(mθ)` 与 `sin(mθ)` 是简并对；
- 单点激振位于 `r₀=0.524a, θ₀=0°`；
- 模态参与因子取 `Φₘₙ(r₀,θ₀)`，不再对每个模态单独归一化；
- 同一激振轴使单模态严格对称，多模态混合保留共同镜面对称轴；
- 位于正中心的理想点激振无法直接耦合 `m>0` 模态，因此 v1.1 使用偏心激振点。

18 组模态覆盖 0–8 条节径、0–3 条内部节圆以及约 65–1782 Hz 的标定频率范围。径向函数在应用启动时由 Bessel 公式生成 1024 点浮点查找表；GPU Shader 与 Canvas 兼容渲染读取同一张数学表，没有图像帧替换。

## 粒子模型

生产路径使用 RGBA 浮点纹理保存 `position.xy + velocity.xy`，通过两个 FBO 交替更新：

```text
acceleration = -k ∇(F²)
             - damping · velocity
             + tangentFlow
             + transientNoise
             + localRipple
```

- `F = Σ aₘₙ(t) Φₘₙ`；
- `-∇(F²)` 把粒子拉向 `F≈0` 的节线；
- `tangentFlow` 让粒子沿节线缓慢流动；
- spectral flux 只短暂增强扩散；
- 圆形边界柔和反射；
- 模态改变时不重置粒子；
- 全部粒子仍由一个 `THREE.Points` draw call 绘制；
- 后处理顺序为 Render → Afterimage → UnrealBloom → Vignette。

## 音频分析与映射

1. Web Audio API 解码 WAV、MP3、M4A 或浏览器支持的音频；
2. 多声道下混并重采样到 48 kHz；
3. Worker 中执行 4096 点 Hann 窗、1024 hop 和 radix-2 FFT；
4. 提取 RMS、低/中/高频能量和 spectral flux；
5. 在每个标定固有频率附近执行高斯加权积分；
6. 乘以单点激振参与因子和轻微可视化频谱补偿；
7. 对所有模态使用同一个全局参考值，保留模态间真实相对强弱；
8. 使用约 90 ms attack、380 ms release 并按音频时间连续插值。

示例音频首先激活 `(4,1)=440 Hz`，随后进入更高阶模态，方便立即观察清晰对称图案与连续复杂化过程。

## 音画同步与返回

音乐时间只来自 `AudioContext.currentTime - startedAt`，`requestAnimationFrame` 不累积自己的音乐时钟：

- 掉帧后直接读取正确音频时刻；
- 暂停时视觉相位同步暂停；
- 拖动后立即读取目标音频帧，粒子在数百毫秒内收敛；
- 页面隐藏时降低计算频率；
- “返回首页”、浏览器返回键或 `Esc` 都会停止并清空音频、进度和分析状态；
- 返回后可以重新选择同一个文件。

## 质量分级

| 档位 | 状态纹理 | 粒子数 | 典型设备 |
|---|---:|---:|---|
| Low | 256×256 | 65,536 | 移动端 / 受限设备 |
| Medium | 384×384 | 147,456 | 普通桌面 |
| High | 512×512 | 262,144 | 高性能桌面 |
| Compatibility | Canvas 2D | 18,000 | 无完整 WebGL2 / 浮点 FBO |

Auto 会根据视口、CPU 核数和设备内存选择 Low 或 Medium，并限制 DPR 与后处理分辨率。

## 目录

```text
src/
├── audio/                    # 音频解码、STFT、特征时间轴
├── physics/
│   ├── circularPlateModes.ts # Bessel 本征模、根、激振参与和 LUT
│   ├── modalResponse.ts      # 频率响应与主模态
│   └── chladniField.ts       # 空闲状态连续混合
├── rendering/
│   ├── ParticleSimulation.ts # GPU ping-pong 粒子
│   ├── CanvasFallback.ts     # 同一数学基的兼容渲染
│   ├── ParticleMaterial.ts
│   ├── postprocessing.ts
│   └── shaders/
└── components/
    └── VisualizerCanvas.tsx

tests/
├── physics-model.test.ts     # 边界、节点、对称、激振和频率比
└── sites-worker.test.mjs     # 部署产物与 Worker 路由
```

## 验收音频

- `test-fixtures/440hz.wav`：应稳定激活 `(4,1)` 四节径模态；
- `test-fixtures/60-1800hz-sweep.wav`：应连续经过由低阶到高阶的模态响应，不重置粒子。

`upload/` 只保存设计参考截图，不被应用 import，也不会进入运行时 Network。
