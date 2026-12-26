# ADR-0001 — three.js WebGPURenderer, vendored, with native modules and no bundler

Date: 2026-12-26
Status: Accepted
Supersedes: –
Ticket: TEN-001
Spec: –

## Context
The game must run offline for ever, deploy to GitHub Pages, use WebGPU on capable devices and still run on phones without it. Every tool between the source and the deployed files is something that can break or need updating.

## Decision
- three.js 0.188.0 is copied into `vendor/three/` and resolved with an import map in `index.html`.
- `WebGPURenderer` with TSL node materials is the only renderer. It compiles the same materials to WGSL (WebGPU) or GLSL (WebGL 2).
- Source is plain ES modules. The deployed site is the repository itself. `tools/build-sw.mjs` only rewrites the precache list in `sw.js`.
- Athlete meshes are baked by `tools/` scripts into small binary files that are committed.

## Alternatives Considered
- Vite and npm: smaller download through minification, but adds dependencies and a build step.
- `WebGLRenderer` with GLSL: no WebGPU, so no compute and no cheap multi-target post-processing.
- Babylon.js: comparable WebGPU support; the operator suggested three.js.

## Consequences
- About 800 KB (gzip) of engine code is fetched once, then kept by the service worker.
- Upgrading three.js means replacing the vendored files and rerunning the tests on both back ends.
- No type checking or minification.
