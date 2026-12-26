// Dust, chalk, felt, grass, sparks and confetti: one pool of camera-facing cards.
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraViewMatrix, cos, float, fract, length, mix, modelViewMatrix, positionGeometry, saturate, sin, smoothstep, uv, vec2, vec3, vec4, cameraWorldMatrix } from 'three/tsl';
import { still } from '../world/build.js';
import { noise } from '../world/noise-texture.js';

const MAX = 700;
export class Particles {
  constructor(tier) {
    this.k = tier.dust; this.i = 0; this.p = Array.from({ length: MAX }, () => ({ life: 0 })); this.live = false;
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); for (const n of ['position', 'normal', 'uv']) g.setAttribute(n, q.attributes[n]); g.setIndex(q.index); g.instanceCount = MAX;
    const mk = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }; this.a = mk('pa'); this.b = mk('pb'); // a: xyz, size. b: rgb, alpha (negative alpha means a hard card, not a puff)
    const A = attribute('pa', 'vec4'), B = attribute('pb', 'vec4'), P = positionGeometry, m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const right = cameraWorldMatrix.element(0).xyz, up = cameraWorldMatrix.element(1).xyz, spin = A.x.mul(37.0).add(A.z.mul(11.0)).add(A.y.mul(B.a.lessThan(0).select(16.0, 0.6))), c = cos(spin), s = sin(spin), flat = B.a.lessThan(0).select(cos(A.y.mul(13.0).add(A.x.mul(5.0))), 1);
    m.positionNode = still(A.xyz.add(right.mul(P.x.mul(c).sub(P.y.mul(s))).add(up.mul(P.x.mul(s).add(P.y.mul(c)).mul(flat))).mul(A.w)));
    const r = length(uv().sub(0.5)).mul(2.0), puff = smoothstep(1.0, 0.1, r.add(noise(uv().mul(0.35).add(A.xz.mul(0.13))).r.sub(0.5).mul(0.9))); m.colorNode = B.rgb; m.opacityNode = B.a.lessThan(0).select(B.a.negate(), puff.mul(smoothstep(1.0, 0.45, r)).mul(B.a));
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
  }
  one(o) { const p = this.p[this.i]; this.i = (this.i + 1) % MAX; Object.assign(p, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0.05, grow: 0, life: 1, max: 1, r: 1, g: 1, b: 1, a: 1, drag: 2, fall: 0, hard: false }, o); p.max = p.life; this.live = true; }
  burst(kind, x, y, z, dir = [0, 0], power = 1) {
    const R = Math.random, n = (k) => Math.max(1, Math.round(k * this.k * Math.min(1.6, power)));
    if (kind === 'clay') for (let i = 0; i < n(16); i++) { const s = 0.4 + R() * 1.2; this.one({ x, y: y + 0.02, z, vx: dir[0] * s * 0.8 + (R() - 0.5) * 1.1, vy: 0.4 + R() * 1.2 * power, vz: dir[1] * s * 0.8 + (R() - 0.5) * 1.1, size: 0.05 + R() * 0.09, grow: 0.5 + R() * 0.5, life: 0.45 + R() * 0.6, r: 0.72, g: 0.36, b: 0.22, a: 0.34, drag: 3.4, fall: 0.5 }); }
    if (kind === 'chalk') for (let i = 0; i < n(18); i++) this.one({ x, y: y + 0.02, z, vx: dir[0] * R() + (R() - 0.5) * 1.3, vy: 0.5 + R() * 1.5, vz: dir[1] * R() + (R() - 0.5) * 1.3, size: 0.04 + R() * 0.07, grow: 0.5, life: 0.5 + R() * 0.5, r: 0.95, g: 0.95, b: 0.92, a: 0.5, drag: 3, fall: 0.8 });
    if (kind === 'grass') for (let i = 0; i < n(12); i++) this.one({ x, y: y + 0.02, z, vx: dir[0] * R() * 1.5 + (R() - 0.5) * 1.6, vy: 0.9 + R() * 2 * power, vz: dir[1] * R() * 1.5 + (R() - 0.5) * 1.6, size: 0.016 + R() * 0.018, life: 0.4 + R() * 0.45, r: 0.24 + R() * 0.2, g: 0.46, b: 0.14, a: 1, drag: 1.4, fall: 7, hard: true });
    if (kind === 'spray') for (let i = 0; i < n(12); i++) this.one({ x, y: y + 0.02, z, vx: dir[0] * R() * 1.8 + (R() - 0.5) * 1.2, vy: 0.8 + R() * 1.8 * power, vz: dir[1] * R() * 1.8 + (R() - 0.5) * 1.2, size: 0.014 + R() * 0.02, life: 0.35 + R() * 0.3, r: 0.8, g: 0.86, b: 1.2, a: 0.7, drag: 0.8, fall: 9 });
    if (kind === 'felt') for (let i = 0; i < n(9); i++) this.one({ x, y, z, vx: (R() - 0.5) * 2.2 + dir[0], vy: (R() - 0.3) * 1.8, vz: (R() - 0.5) * 2.2 + dir[1], size: 0.012 + R() * 0.018, grow: 0.03, life: 0.35 + R() * 0.4, r: 0.9, g: 0.98, b: 0.35, a: 0.75, drag: 4, fall: 0.6 });
    if (kind === 'gold') for (let i = 0; i < n(34); i++) { const a = R() * 6.28, b = R() * 2 - 1, s = 2 + R() * 4; this.one({ x, y, z, vx: Math.cos(a) * s, vy: b * s, vz: Math.sin(a) * s, size: 0.02 + R() * 0.035, life: 0.4 + R() * 0.5, r: 3.2, g: 1.9, b: 0.35, a: 0.9, drag: 3.5, fall: 1 }); }
    if (kind === 'ring') for (let i = 0; i < n(16); i++) { const a = (i / 16) * 6.283; this.one({ x, y, z, vx: Math.cos(a) * 2.6, vy: Math.sin(a) * 2.6, vz: 0, size: 0.018, life: 0.22, r: 1.6, g: 1.8, b: 0.8, a: 0.8, drag: 6 }); }
    if (kind === 'confetti') for (let i = 0; i < n(120); i++) { const c = [[1, 0.77, 0.19], [0.98, 0.98, 0.95], [0.86, 0.94, 0.24], [0.9, 0.35, 0.25], [0.25, 0.42, 0.8]][Math.floor(R() * 5)]; this.one({ x: x + (R() - 0.5) * 9, y: y + R() * 5, z: z + (R() - 0.5) * 9, vx: (R() - 0.5) * 2, vy: -0.4 - R(), vz: (R() - 0.5) * 2, size: 0.045 + R() * 0.04, life: 4 + R() * 3, r: c[0], g: c[1], b: c[2], a: 1, drag: 1.2, fall: 0.9, hard: true }); }
  }
  update(dt) {
    if (!this.live) return; let any = false;
    for (let i = 0; i < MAX; i++) { const p = this.p[i]; if (p.life <= 0) { this.a.setW(i, 0); continue; } any = true; p.life -= dt; const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy = p.vy * d - p.fall * dt; p.vz *= d; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.015) { p.y = 0.015; p.vx *= 0.8; p.vz *= 0.8; p.vy = 0; } p.size += p.grow * dt; const f = Math.min(1, (p.life / p.max) * (p.hard ? 5 : 1.6)); this.a.setXYZW(i, p.x, p.y, p.z, p.life > 0 ? p.size : 0); this.b.setXYZW(i, p.r, p.g, p.b, p.hard ? -Math.max(0.001, f) : p.a * f); }
    this.a.needsUpdate = this.b.needsUpdate = true; this.live = any;
  }
}
