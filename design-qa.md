# v1.1 Design QA

- Source visual truth: `upload/截屏2026-07-22 13.10.57(1).png`
- Source pixels: 1600 × 1270
- Browser-rendered implementation: `design-qa-v1.1-final-updated.jpg`
- Implementation pixels / CSS viewport: 1363 × 936 at DPR 1
- Normalization: source scaled proportionally to 936 px high; implementation kept at native capture size
- Combined comparison: `design-qa-v1.1-comparison-final.jpg`
- State: desktop visualizer, example audio playing near the opening 440 Hz showcase, Plasma theme, science panel closed, compatibility renderer

**Findings**

- No actionable P0/P1/P2 issues remain.
- The implementation preserves the source’s dominant qualities: almost-black field, one large circular particle object, purple-white luminous grains, low chrome density, and a restrained bottom control dock.
- The source image contains a denser, brighter multi-mode web. The first v1.1 compatibility capture produced thinner and sparser lines than the source.

**Comparison History**

1. Initial capture: `design-qa-v1.1-final.jpg`
   - [P2] Compatibility-mode nodal lines were too thin and sparse relative to the source.
   - Fix: replaced repeated CPU Bessel-series evaluation with the shared 1024-sample radial LUT, widened the node-visibility kernel, slightly increased particle point size and blur contribution.
2. Post-fix capture: `design-qa-v1.1-final-updated.jpg`
   - Nodal structures are materially denser and brighter without changing the mathematical field.
   - No remaining P0/P1/P2 mismatch.

**Required Fidelity Surfaces**

- Fonts and typography: lightweight Chinese display title, compact monospaced scientific labels, and hierarchy remain consistent with the quiet technical direction. No clipping observed at the desktop viewport.
- Spacing and layout rhythm: the circular field remains the dominant region; top controls and bottom dock stay outside the main focal structure. The player remains fully visible.
- Colors and visual tokens: background remains almost black; Plasma is now the default and better matches the purple reference. Ice and Solar remain color-only alternatives.
- Image quality and asset fidelity: no Chladni raster, GIF, video, sprite, or frame asset is used. The reference image is not shipped into the runtime. The cloud browser used the 18,000-particle compatibility renderer; the higher-density GPU path remains the intended production renderer.
- Copy and content: v1.1, Kirchhoff–Love model, clamped boundary, excitation coordinate, common symmetry axis, dominant modes, and frequency calibration are visible and internally consistent.

**Interaction Evidence**

- Example audio enters the visualizer and animates.
- Science panel opens and exposes live model data.
- Pause/play works.
- Return-to-home stops and resets the experience.
- The same example can be started again.
- `Esc` returns home.
- Browser Back returns home.
- Console check found no application errors; only unrelated cloud-browser extension metadata errors were present.

**Focused Region Comparison**

- Player dock and top controls were inspected in the full 1363 × 936 capture and in the opened science-panel state. Text, control labels, progress, quality selector, and return action were readable, so a separate crop was unnecessary.

**Follow-up Polish**

- P3: test the 262,144-particle GPU path on a physical WebGL2 desktop and tune Bloom only if it remains visibly dimmer than the source.
- P3: capture a dedicated mobile browser screenshot on a real mobile/WebGL device; responsive CSS and control reflow are present, but the current cloud browser exposes only the desktop viewport.

final result: passed
