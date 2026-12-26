// Keeps the last seconds of what was on screen, bone by bone, and plays it back at any speed.
const BONES = 29, BODY = 4 + BONES * 7, FRAME = 7 + BODY * 2, MAX = 60 * 11; // 28 bones and the racket
export class Replay {
  constructor() { this.d = new Float32Array(FRAME * MAX); this.t = new Float64Array(MAX); this.clear(); }
  clear() { this.n = 0; this.head = 0; this.clock = 0; this.marks = []; }
  mark(type) { this.marks.push({ type, t: this.clock }); if (this.marks.length > 40) this.marks.shift(); }
  record(dt, ball, w, bodies) {
    this.clock += dt; if (this.n && this.clock - this.t[(this.head + MAX - 1) % MAX] < 1 / 75) return;
    const o = this.head * FRAME, d = this.d; this.t[this.head] = this.clock; d.set([ball.x, ball.y, ball.z, w.x, w.y, w.z, 0], o);
    bodies.forEach((b, i) => { let k = o + 7 + i * BODY; const r = b.a.root; d[k++] = r.position.x; d[k++] = r.position.z; d[k++] = r.rotation.y; d[k++] = 0; for (const n of [...b.a.bones, b.racket]) { d[k++] = n.position.x; d[k++] = n.position.y; d[k++] = n.position.z; d[k++] = n.quaternion.x; d[k++] = n.quaternion.y; d[k++] = n.quaternion.z; d[k++] = n.quaternion.w; } });
    this.head = (this.head + 1) % MAX; this.n = Math.min(MAX, this.n + 1);
  }
  get start() { return this.n ? this.t[(this.head - this.n + MAX) % MAX] : 0; }
  // Poses everything as it was at `time`. Returns false when there is nothing recorded there.
  show(time, ball, w, bodies) {
    if (this.n < 2) return false; let i = 0; const at = (k) => (this.head - this.n + k + MAX * 2) % MAX; let lo = 0, hi = this.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.t[at(m)] <= time) lo = m; else hi = m; } i = lo;
    const a = at(i) * FRAME, b = at(i + 1) * FRAME, ta = this.t[at(i)], tb = this.t[at(i + 1)], u = Math.max(0, Math.min(1, (time - ta) / (tb - ta || 1))), d = this.d, L = (k) => d[a + k] + (d[b + k] - d[a + k]) * u;
    const jump = Math.hypot(d[a] - d[b], d[a + 2] - d[b + 2]) > 4; ball.set(jump ? d[b] : L(0), jump ? d[b + 1] : L(1), jump ? d[b + 2] : L(2)); w.x = d[a + 3]; w.y = d[a + 4]; w.z = d[a + 5];
    bodies.forEach((o, j) => { let k = 7 + j * BODY; const r = o.a.root; r.position.set(L(k), 0, L(k + 1)); r.rotation.y = d[a + k + 2]; k += 4; for (const n of [...o.a.bones, o.racket]) { n.position.set(L(k), L(k + 1), L(k + 2)); const s = d[a + k + 3] * d[b + k + 3] + d[a + k + 4] * d[b + k + 4] + d[a + k + 5] * d[b + k + 5] + d[a + k + 6] * d[b + k + 6] < 0 ? -1 : 1, q = (e) => d[a + k + e] + (d[b + k + e] * s - d[a + k + e]) * u; n.quaternion.set(q(3), q(4), q(5), q(6)).normalize(); k += 7; } });
    return time < this.clock;
  }
}
