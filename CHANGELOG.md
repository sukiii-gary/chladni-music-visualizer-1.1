# Changelog

## v1.1.0 — 2026-07-26

- Replaced the v1.0 sinusoidal topology approximation with clamped Kirchhoff–Love circular-plate eigenmodes.
- Added Bessel / modified-Bessel radial bases and 1024-sample runtime LUTs shared by GPU and compatibility renderers.
- Corrected relative modal frequencies to follow `λ²`; calibrated `(4,1)` to 440 Hz.
- Added a coherent off-centre point exciter at `0.524a, 0°`.
- Removed arbitrary per-mode angular phases and preserved a common mirror-symmetry axis.
- Replaced per-mode audio normalization with a global modal reference that preserves relative response and excitation participation.
- Added 5 automated physics checks and included them in GitHub Pages CI.
- Added v1.1 version labeling, model-verification UI, drag-and-drop audio, non-blocking errors, keyboard hints, fullscreen exit, and richer scientific status.
- Changed the default theme to Plasma to match the primary visual reference.
- Optimized and brightened the 18,000-particle compatibility renderer.
- Preserved GPU ping-pong simulation, one `THREE.Points` draw call, audio-clock synchronization, return/reset behavior, relative Vite assets, and GitHub Pages deployment.
