// The racket: frame, throat, grip and strings. Shaft along +y with the hand at the origin, face along z.
import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, color, float, fract, fwidth, max, mix, positionGeometry, saturate, smoothstep, step, uniform, vec3, sin } from 'three/tsl';
import { HEAD_AT } from './strokes.js';

const A = 0.124, BB = 0.166, CY = HEAD_AT; // half width and half height inside the hoop

function tube(points, width, depth, closed, seg = 8) {
  // Rounded-rectangle section swept along a curve in the xy plane.
  const pos = [], nor = [], idx = [], n = points.length, ring = []; for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = 0.62; ring.push([Math.sign(c) * Math.abs(c) ** k, Math.sign(s) * Math.abs(s) ** k, c, s]); }
  for (let i = 0; i < n; i++) {
    const a = points[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1, nx = -ty / l, ny = tx / l, w = typeof width === 'function' ? width(i / (n - 1)) : width, d = typeof depth === 'function' ? depth(i / (n - 1)) : depth;
    for (const [rx, rz, cx, cz] of ring) { pos.push(points[i][0] + nx * rx * w, points[i][1] + ny * rx * w, (points[i][2] || 0) + rz * d); const q = Math.hypot(cx / w, cz / d) || 1; nor.push((nx * cx) / w / q, (ny * cx) / w / q, cz / d / q); }
  }
  for (let i = 0; i < (closed ? n : n - 1); i++) for (let j = 0; j < seg; j++) { const p = i * seg + j, q = i * seg + ((j + 1) % seg), r = ((i + 1) % n) * seg + j, t = ((i + 1) % n) * seg + ((j + 1) % seg); idx.push(p, q, r, q, t, r); }
  return { pos, nor, idx };
}
function geometry() {
  const parts = [], hoop = []; for (let i = 0; i < 56; i++) { const a = (i / 56) * Math.PI * 2; hoop.push([Math.cos(a) * (A + 0.006), CY + Math.sin(a) * (BB + 0.006)]); }
  parts.push([tube(hoop, 0.0058, 0.0115, true), 0]);
  for (const s of [-1, 1]) { const arm = []; for (let i = 0; i <= 12; i++) { const t = i / 12, y = 0.125 + t * 0.165; arm.push([s * (0.010 + 0.082 * t ** 1.55), y]); } parts.push([tube(arm, 0.0062, 0.0105, false), 0]); }
  parts.push([tube([[-0.052, 0.236], [-0.026, 0.2445], [0, 0.247], [0.026, 0.2445], [0.052, 0.236]], 0.0052, 0.010, false), 0]);
  const g = []; for (let i = 0; i <= 10; i++) g.push([0, -0.112 + i * 0.0245]); parts.push([tube(g, (t) => (t < 0.05 ? 0.0168 : t > 0.93 ? 0.0118 : 0.0142), (t) => (t < 0.05 ? 0.0178 : 0.0156), false, 8), 1]);
  parts.push([tube([[0, -0.1135], [0, -0.112]], 0.0160, 0.0170, false), 2]);
  const pos = [], nor = [], part = [], idx = []; let v = 0; for (const [t, id] of parts) { pos.push(...t.pos); nor.push(...t.nor); idx.push(...t.idx.map((i) => i + v)); for (let i = 0; i < t.pos.length / 3; i++) part.push(id); v += t.pos.length / 3; }
  // Butt cap.
  const c = v; pos.push(0, -0.1135, 0); nor.push(0, -1, 0); part.push(2); const n0 = v - 16; for (let j = 0; j < 8; j++) idx.push(c, n0 + ((j + 1) % 8), n0 + j);
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('part', new THREE.Float32BufferAttribute(part, 1)); out.setIndex(idx); return out;
}
let shared = null;
export function buildRacket({ frame = '#e8332c', accent = '#ffffff', grip = '#f3f0e6', strings = '#f7f4e2' } = {}) {
  if (!shared) { const s = new THREE.CircleGeometry(1, 40); s.scale(A + 0.002, BB + 0.002, 1); s.translate(0, CY, 0); shared = { frame: geometry(), strings: s }; }
  const u = { frame: uniform(new THREE.Color(frame)), accent: uniform(new THREE.Color(accent)), grip: uniform(new THREE.Color(grip)), strings: uniform(new THREE.Color(strings)), ping: uniform(0) };
  const m = new THREE.MeshPhysicalNodeMaterial(), part = attribute('part', 'float'), P = positionGeometry;
  m.colorNode = Fn(() => { const band = step(0.62, fract(P.y.mul(5.0).add(abs(P.x).mul(2.0)))).mul(step(0.12, P.y)); const wrap = smoothstep(0.42, 0.5, abs(fract(P.y.mul(42.0).add(P.x.mul(9.0)).add(P.z.mul(9.0))).sub(0.5))); return mix(mix(u.frame, u.accent, band), part.greaterThan(1.5).select(u.accent, u.grip.mul(wrap.mul(-0.45).add(1.0))), step(0.5, part)); })();
  m.roughnessNode = part.greaterThan(0.5).select(0.85, 0.32); m.clearcoatNode = part.greaterThan(0.5).select(0, 0.6); m.clearcoatRoughness = 0.15;
  const mesh = new THREE.Mesh(shared.frame, m); mesh.castShadow = mesh.receiveShadow = true;
  // Strings are drawn as exact line coverage, so they fade evenly with distance instead of shimmering.
  const sm = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, roughness: 0.4 });
  const line = (c, pitch) => { const g = c.div(pitch), f = abs(fract(g.add(0.5)).sub(0.5)), w = fwidth(g), half = float(0.0009 / pitch); return saturate(smoothstep(half.add(w), max(half.sub(w), 0), f).mul(max(half.div(w.mul(0.5).add(half)), 0.10))); };
  sm.colorNode = u.strings; sm.opacityNode = saturate(max(line(P.x, 0.0148), line(P.y.sub(CY), 0.0170))); sm.positionNode = P.add(vec3(0, 0, u.ping));
  const bed = new THREE.Mesh(shared.strings, sm); bed.renderOrder = 3;
  const g = new THREE.Group(); g.add(mesh, bed); g.userData.u = u; return g;
}
