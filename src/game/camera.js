// Broadcast cameras: the playing view, cuts to faces, the line review and replays.
import * as THREE from 'three/webgpu';
import { clamp, damp, lerp, smoothstep } from '../core/math.js';
import { fx } from '../core/gfx.js';

const v = () => new THREE.Vector3();
export class Director {
  constructor(camera) { this.cam = camera; this.pos = v(); this.at = v(); this.fov = 38; this.mode = 'play'; this.t = 0; this.shake = 0; this.flip = 1; this.calm = false; this.focus = 12; this.dof = 0; this.p = v(); this.q = v(); this.sx = 0; this.deep = 0; this.sunSide = 1; this.punch = 0; this.args = {}; }
  aspect(a) { // find the closest view that still holds the whole court between the sidelines
    this.cam.aspect = a; this.fit = [38, 23.6, 7.3]; for (let t = 0; t <= 1; t += 0.02) { const fov = lerp(36, 52, t), d = lerp(25.2, 32, t), h = lerp(7.8, 15.5, t), near = Math.hypot(d - 12.6, h - 0.5), half = Math.tan((fov * Math.PI) / 360) * a * near; this.fit = [fov, d, h]; if (half > 5.3) break; }
  }
  cut(mode, args = {}) { this.mode = mode; this.t = 0; this.args = args; this.snap = true; }
  to(mode, args = {}) { if (this.mode !== mode) { this.mode = mode; this.t = 0; this.args = args; } }
  kick(k) { if (!this.calm) this.shake = Math.min(1, this.shake + k); }

  // w: { me, foe, ball } as world positions; dt is real time.
  update(dt, w) {
    this.t += dt; const m = this.mode, f = this.flip, P = this.p, A = this.q, t = this.t; let fov = 38, k = 6, dof = 0, focus = 12;
    if (m === 'play' || m === 'serve') {
      const [F, d, h] = this.fit, wide = this.cam.aspect > 1; this.sx = damp(this.sx, w.me.x * f, 3.2, dt);
      // A player driven far behind the baseline would leave the bottom of the picture. Rise and look down on
      // them: stepping back instead puts the front rows in the way.
      // A narrow screen has to follow further sideways.
      this.deep = damp(this.deep, Math.max(0, Math.abs(w.me.z) - 12.8), 5, dt); const D = this.deep, side = wide ? 0.42 : 0.66;
      P.set(this.sx * side, h + D * 0.45, d + D * 0.40); A.set(this.sx * side * 0.72, 0.2, (wide ? 1.0 : 1.6) + D * 1.95); fov = F; if (m === 'serve' && w.serving) { P.set(this.sx * 0.55, h * 0.82 + D * 0.45, d - 0.6 + D * 0.40); fov = F - 1.5; }
      const near = clamp((8 - Math.abs(w.me.z)) / 6, 0, 1); P.z -= near * 1.2; P.x *= f; P.z *= f; A.x *= f; A.z *= f; k = 5;
    } else if (m === 'title') {
      const a = 0.12 + 0.62 * Math.sin(t * 0.055), r = 19 + Math.sin(t * 0.11) * 2; P.set(Math.sin(a) * r * 0.62, 2.6 + Math.sin(t * 0.09) * 1.0, Math.cos(a) * r); A.set(-0.6, 1.5, 0).lerp(w.ball, 0.12).lerp(w.me, 0.22); A.y = 1.4; if (this.cam.aspect > 1.1) { const lx = A.z - P.z, lz = P.x - A.x; A.x += lx * 0.27; A.z += lz * 0.27; } fov = 38; k = 3; dof = 0.16; focus = P.distanceTo(w.me);
    } else if (m === 'locker') {
      const s = w.me, y = this.args.yaw || 0, d = this.cam.aspect < 0.8 ? 5.0 : 3.9, off = this.args.off || 0; P.set(s.x + Math.sin(y) * d, 1.35, s.z - Math.cos(y) * d); A.set(s.x + Math.cos(y) * off, (this.args.up ?? 0.98), s.z + Math.sin(y) * off); fov = 34; k = 7; dof = 1; focus = d;
    } else if (m === 'intro') { // sweep in low over the net, rise to the playing view
      const e = smoothstep(0, 1, t / 4.6), [F, d, h] = this.fit; P.set(lerp(-8.4, 0, e), lerp(1.5, h, e * e), lerp(-11, d, smoothstep(0, 1, e))).multiply(A.set(f, 1, f)); A.set(0, lerp(1.7, 0.2, e), lerp(2.5, 1.0, e) * f); fov = lerp(46, F, e); k = 60; dof = 0.3 * (1 - e); focus = 12;
    } else if (m === 'face') {
      const s = this.args.who === 0 ? w.me : w.foe, dir = this.args.who === 0 ? f : -f, side = this.sunSide, d = this.args.wide ? 4.6 : 2.7; P.set(s.x + side * lerp(1.5, 1.1, Math.min(1, t / 3)), 1.55, s.z - dir * d); A.set(s.x - side * 0.12, this.args.wide ? 1.15 : 1.42, s.z); fov = 32; k = this.snap ? 99 : 5; dof = 1; focus = d;
    } else if (m === 'review') {
      const b = this.args.at, e = smoothstep(0, 1.6, t), s = Math.sign(b.x) || 1; P.set(b.x + s * lerp(1.5, 0.42, e), lerp(1.15, 0.62, e), b.z + lerp(1.1, 0.55, e) * f); A.set(b.x, 0, b.z); fov = 34; k = 99; dof = 0.25; focus = 0.9;
    } else if (m === 'replay') {
      const a = this.args; if (a.kind === 0) { P.set(9.4 * f * a.side, 1.5, 3.5 * f); A.copy(w.ball).lerp(w.me, 0.35); A.y = lerp(A.y, 1.1, 0.4); fov = 30; k = this.snap ? 99 : 6; dof = 0.6; focus = P.distanceTo(A); }
      else if (a.kind === 1) { const s = a.who === 0 ? w.me : w.foe, dir = a.who === 0 ? f : -f; P.set(s.x + a.side * 2.6, 0.75, s.z - dir * 3.4); A.set(s.x * 0.6 + w.ball.x * 0.4, 1.25, s.z); fov = 38; k = this.snap ? 99 : 5; dof = 0.9; focus = 4; }
      else { P.set(0.8 * a.side, 9.5, (a.who === 0 ? 14 : -14) * f); A.copy(w.ball).multiplyScalar(0.75); A.y = 0; fov = 40; k = this.snap ? 99 : 4; }
    } else if (m === 'trophy') { const a = (0.75 - 0.75 * Math.sin(Math.min(t * 0.16, 1.57) + Math.max(0, t - 9.8) * 0.05)) * this.sunSide, s = w.me; P.set(s.x + Math.sin(a) * 4.4, 1.1 + Math.min(6, t) * 0.10, s.z - Math.cos(a) * 4.4 * f); A.set(s.x, 1.25, s.z); fov = 36; k = this.snap ? 99 : 5; dof = 0.9; focus = 4.4; }

    if (this.snap || this.calm) { this.pos.copy(P); this.at.copy(A); this.fov = fov; if (this.snap) { this.focus = focus; this.dof = dof; } this.snap = false; }
    else { const e = 1 - Math.exp(-k * dt); this.pos.lerp(P, e); this.at.lerp(A, e); this.fov = lerp(this.fov, fov, e); }
    this.focus = damp(this.focus, focus, 8, dt); this.dof = damp(this.dof, dof, 7, dt); fx.focus.value = this.focus; fx.dof.value = this.dof;
    this.shake = Math.max(0, this.shake - dt * 3.4); const s = this.shake * this.shake * 0.09, n = performance.now() * 0.06; this.punch = damp(this.punch, 0, 7, dt);
    this.cam.position.set(this.pos.x + Math.sin(n * 1.3) * s, this.pos.y + Math.sin(n * 1.7 + 2) * s, this.pos.z + Math.cos(n) * s); this.cam.lookAt(this.at); const fv = this.fov - this.punch; if (Math.abs(this.cam.fov - fv) > 0.001 || this.asp !== this.cam.aspect) { this.cam.fov = fv; this.asp = this.cam.aspect; this.cam.updateProjectionMatrix(); }
  }
}
