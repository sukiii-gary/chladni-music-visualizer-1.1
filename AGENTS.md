# Prototype Instructions

Run the local server yourself and open the preview in the browser available to this environment. Do not give the user server-start instructions when you can run it.

Before making substantial visual changes, use the Product Design plugin's `get-context` skill when the visual source is unclear or no longer matches the current goal. When the user gives durable prototype-specific design feedback, preferences, or decisions, record them in `AGENTS.md`.

When implementing from a selected generated mock, treat that image as the source of truth for layout, component anatomy, density, spacing, color, typography, visible content, and hierarchy.

Build app UI in `src/`. Keep `.openai/hosting.json`, `worker/index.js`, `scripts/prepare-sites-build.mjs`, and `tests/sites-worker.test.mjs` intact so the same local prototype can be handed to Sites. Before a Sites handoff, run `npm run build` and `npm run test:sites`; the build must leave `dist/client/index.html`, `dist/server/index.js`, and `dist/.openai/hosting.json`.

## Durable visual and technical decisions

- Keep the page almost black and visually quiet. The central circular particle field is the product; do not add unrelated 3D objects, planets, marketing sections, or dense chrome.
- The field must be computed at runtime from circular-plate modal bases. Never introduce Chladni image assets, GIFs, videos, sprite sheets, or frequency-indexed frame swaps.
- Preserve continuous multi-mode mixing and audio-clock synchronization. Theme changes affect color only.
- Preserve the GPU ping-pong simulation and one `THREE.Points` draw call. Do not replace it with per-particle React state, meshes, or CPU updates at production particle counts.
- Primary visual references are the three screenshots under `upload/`, especially the purple flower/web pattern in `截屏2026-07-22 13.10.57(1).png`.
- Keep production builds portable to GitHub Pages project subpaths by retaining relative Vite asset URLs and the Pages deployment workflow.
- The visualizer view must always offer an obvious return-to-home action. Returning must stop and clear the current audio, reset progress and analysis state, allow re-uploading the same file, and work with the browser Back button without requiring a refresh.
- Treat the previously delivered working build as v1.0. The next release is v1.1; preserve explicit semantic version labels for later iterations.
- From v1.1 onward, use Kirchhoff–Love clamped circular-plate eigenmodes with Bessel/modified-Bessel radial bases and a single physically coherent point-excitation axis. Do not reintroduce arbitrary per-mode angular phases that destroy ideal-plate symmetry.
