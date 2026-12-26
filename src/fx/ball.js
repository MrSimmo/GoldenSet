// The ball, its shadow and its trail, and the rings painted on the court that help with timing and aim.
import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, cameraPosition, cross, dot, float, fract, length, max, min, mix, mx_noise_float, normalGeometry, normalWorld, normalize, positionGeometry, positionWorld, pow, saturate, smoothstep, step, uniform, uv, vec2, vec3, vec4, atan } from 'three/tsl';
import { still } from '../world/build.js';
import { BALL_R } from '../sim/court.js';

export const BALL_COLORS = { yellow: '#d8ee3a', orange: '#ff8a1e', pink: '#ff7fc4' };
const N = 26;
export class BallView {
  constructor() {
    this.group = new THREE.Group(); this.u = { color: uniform(new THREE.Color(BALL_COLORS.yellow)), trail: uniform(new THREE.Color('#ffffff')), strength: uniform(0), squash: uniform(0), height: uniform(1) };
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 }), P = normalize(positionGeometry), u = this.u;
    // The seam is where two saddle curves meet: the same shape as on a real ball.
    const seam = abs(P.y.mul(1.0).sub(P.x.mul(P.x).sub(P.z.mul(P.z)).mul(0.78))), line = smoothstep(0.075, 0.045, seam), fuzz = mx_noise_float(P.mul(38.0)).mul(0.13).add(1.0), rim = pow(float(1).sub(saturate(dot(normalWorld, normalize(cameraPosition.sub(positionWorld))))), 2.0);
    m.colorNode = mix(vec3(u.color).mul(fuzz), vec3(0.93, 0.93, 0.88), line.mul(0.9)); m.emissiveNode = vec3(u.color).mul(rim.mul(0.35).add(0.10));
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R * 1.18, 32, 20), m); this.mesh.castShadow = true; this.group.add(this.mesh); // drawn a touch larger than it is, to be seen from the baseline
    const sm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), r = length(uv().sub(0.5)).mul(2); sm.colorNode = vec3(0.01, 0.012, 0.03); sm.opacityNode = smoothstep(1.0, 0.35, r).mul(mix(0.62, 0.22, saturate(u.height.div(3.5))));
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), sm); this.shadow.renderOrder = 2; this.group.add(this.shadow);
    // Trail: a strip through recent positions, turned to face the camera.
    const g = new THREE.BufferGeometry(); this.pos = new Float32Array(N * 6); this.dir = new Float32Array(N * 6); const side = [], idx = []; for (let i = 0; i < N; i++) { side.push(-1, i / (N - 1), 1, i / (N - 1)); if (i < N - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    this.ap = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage); this.ad = new THREE.BufferAttribute(this.dir, 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.ap); g.setAttribute('dir', this.ad); g.setAttribute('side', new THREE.Float32BufferAttribute(side, 2)); g.setIndex(idx);
    const tm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), D = attribute('dir', 'vec3'), S = attribute('side', 'vec2'), w = normalize(cross(D, cameraPosition.sub(positionGeometry)).add(1e-5)), taper = pow(float(1).sub(S.y), 0.7);
    tm.positionNode = still(positionGeometry.add(w.mul(S.x).mul(taper).mul(0.036))); tm.colorNode = vec3(u.trail).mul(u.strength.mul(0.7).add(0.9)); tm.opacityNode = pow(float(1).sub(S.y), 1.6).mul(smoothstep(1.0, 0.25, abs(S.x))).mul(u.strength).mul(0.42);
    this.trail = new THREE.Mesh(g, tm); this.trail.frustumCulled = false; this.trail.renderOrder = 4; this.group.add(this.trail); this.hist = []; this.spin = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.last = new THREE.Vector3();
  }
  cut() { this.hist.length = 0; }
  update(dt, p, w, speed, live) {
    this.mesh.position.copy(p); const wl = Math.hypot(w.x, w.y, w.z); if (wl > 1) { this.q.setFromAxisAngle(this.spin.set(w.x / wl, w.y / wl, w.z / wl), Math.min(1.4, wl * dt)); this.mesh.quaternion.premultiply(this.q); }
    const sq = (this.u.squash.value *= Math.exp(-26 * dt)); this.mesh.scale.set(1 + sq * 0.45, 1 - sq * 0.55, 1 + sq * 0.45);
    this.u.height.value = p.y; const s = 0.13 + Math.min(3.5, p.y) * 0.045; this.shadow.position.set(p.x, 0.009, p.z); this.shadow.scale.set(s, 1, s);
    if (this.last.distanceTo(p) > 3) this.cut(); this.last.copy(p); if (dt > 0) { this.hist.unshift({ x: p.x, y: p.y, z: p.z }); if (this.hist.length > N) this.hist.length = N; }
    const h = this.hist; for (let i = 0; i < N; i++) { const a = h[Math.min(i, h.length - 1)] || p, b = h[Math.min(i + 1, h.length - 1)] || p; for (let k = 0; k < 2; k++) { const o = (i * 2 + k) * 3; this.pos[o] = a.x; this.pos[o + 1] = a.y; this.pos[o + 2] = a.z; this.dir[o] = a.x - b.x; this.dir[o + 1] = a.y - b.y; this.dir[o + 2] = a.z - b.z; } } this.ap.needsUpdate = this.ad.needsUpdate = true;
    const want = live ? saturateN((speed - 7) / 22) : 0; this.u.strength.value += (want * (this.boost || 1) - this.u.strength.value) * Math.min(1, dt * 10);
  }
}
const saturateN = (x) => Math.max(0, Math.min(1, x));

// Rings and discs lying on the court, drawn like court paint.
export class Ring {
  constructor(color, width = 0.045, fill = 0) {
    this.u = { r: uniform(1), color: uniform(new THREE.Color(color)), a: uniform(0), w: uniform(width), fill: uniform(fill), arc: uniform(1) };
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), q = uv().sub(0.5).mul(2.0).mul(this.u.r.add(0.2)), d = length(q), w = this.u.w, e = 0.012, turn = atan(q.x, q.y).div(Math.PI * 2).add(0.5);
    m.colorNode = vec3(this.u.color); m.opacityNode = max(smoothstep(w.add(e), w, abs(d.sub(this.u.r))).mul(step(turn, this.u.arc)), step(d, this.u.r).mul(this.u.fill)).mul(this.u.a);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m); this.mesh.renderOrder = 3; this.mesh.visible = false;
  }
  set(x, z, r, a, arc = 1) { this.mesh.visible = a > 0.01; if (!this.mesh.visible) return; const s = (r + 0.2) * 2; this.mesh.position.set(x, 0.012, z); this.mesh.scale.set(s, 1, s); this.u.r.value = r; this.u.a.value = a; this.u.arc.value = arc; }
  hide() { this.mesh.visible = false; }
}
