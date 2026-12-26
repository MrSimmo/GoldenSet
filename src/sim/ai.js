// Computer players. They use the same commands a person does: run, press, aim, release.
import { clamp, lerp, saturate } from '../core/math.js';
import { COURT, STEP } from './court.js';
import { LEAD } from './player.js';
import { aimPoint } from './shots.js';

// Where to wait for the next ball: the middle of the angles the hitter has.
export function homeSpot(p, hitX, depth = COURT.L + 1.0) { return { x: clamp(-0.16 * hitX, -1.2, 1.2), z: p.side * depth }; }

export class Brain {
  // skill 0..1. style: { attack, net, slice, lob, drop } each 0..1.
  constructor(skill, style, rng) { this.k = skill; this.s = { attack: 0.5, net: 0.2, slice: 0.25, lob: 0.15, drop: 0.12, ...style }; this.r = rng; this.reset(); }
  reset() { this.seen = -1; this.read = 0; this.err = 0; this.dec = null; this.rush = false; this.wait = 0; }

  update(m, p) {
    const c = p.cmd, k = this.k, r = this.r;
    c.golden = false;
    if (m.phase === 'ready') {
      c.shot = null; c.mx = c.mz = 0;
      if (this.seen !== -1) { this.reset(); }
      if (m.serve.by !== p.i) return;
      if (!this.wait) { this.wait = m.tick + Math.round(r.range(0.9, 1.5) / STEP); this.pickServe(m, p); }
      if (m.tick >= this.wait) { c.shot = this.sv.shot; c.ax = this.sv.ax; c.ay = this.sv.ay; }
      return;
    }
    if (m.phase === 'toss') {
      if (m.serve.by === p.i && m.tick >= m.contactTick + Math.round((this.err - LEAD) / STEP)) c.shot = null;
      return;
    }
    if (m.phase === 'over') { c.shot = null; c.mx = c.mz = 0; return; }

    if (m.lastHitTick !== this.seen) {
      // A new ball. Reaction time and misjudgement are where skill shows most.
      this.seen = m.lastHitTick;
      this.read = m.tick + Math.round(lerp(0.42, 0.2, k) * r.range(0.8, 1.25) / STEP);
      this.err = r.gauss() * lerp(0.17, 0.055, k);
      this.dec = null; c.shot = null;
      if (m.lastHitter === p.i) this.rush = this.wantsNet(m, p);
    }
    if (m.tick < this.read && m.lastHitter !== p.i) return this.steer(p, p.x, p.z, 0);
    if (!m.incoming(p)) {
      const h = homeSpot(p, m.lastHitter === p.i && m.path.bounce ? m.path.bounce.x : m.ball.x, this.rush ? 3.4 : COURT.L + lerp(1.5, 0.7, this.s.attack));
      return this.steer(p, h.x, h.z, this.rush ? 1 : 0.8);
    }
    if (p.plan) {
      if (!this.dec) this.dec = this.choose(m, p);
      c.shot = m.tick >= p.plan.tick + Math.round((this.err - LEAD) / STEP) ? null : this.dec.shot;
      c.ax = this.dec.ax; c.ay = this.dec.ay;
      if (p.focus >= 1 && k > 0.5 && !p.golden && p.plan.miss < 0.2 && r.chance(0.02)) c.golden = true;
      return;
    }
    // Leave balls that are clearly going out.
    if (!this.judged) this.judged = {};
    if (this.judged.t !== this.seen) {
      const b = m.path.bounce, by = b ? Math.max(Math.abs(b.x) - COURT.W, Math.abs(b.z) - COURT.L) : 1;
      this.judged = { t: this.seen, leave: m.rally > 1 && by > lerp(0.9, 0.15, k) * r.range(0.6, 1.4) };
    }
    if (this.judged.leave) return this.steer(p, p.x, p.z, 0);
    if (m.tick % 6 === p.i || !p.auto) p.auto = p.findContact(m.path, m.tick, { serve: m.rally === 1, minLead: 0.05 }) || p.auto;
    if (!p.auto) { const b = m.path.at(m.tick + 60); return this.steer(p, b.x, p.side * Math.max(2, Math.abs(b.z)), 1); }
    this.steer(p, p.auto.rx, p.auto.rz, 1);
    const eta = (p.auto.tick - m.tick) * STEP;
    if (eta < lerp(0.55, 0.8, k)) { if (!this.dec) this.dec = this.choose(m, p); c.shot = this.dec.shot; }
  }
  steer(p, x, z, cap) {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), v = d < 0.05 ? 0 : cap * Math.min(1, d / 0.7);
    p.cmd.mx = d ? (dx / d) * v : 0; p.cmd.mz = d ? (dz / d) * v : 0;
  }
  wantsNet(m, p) {
    const deep = m.path.bounce && Math.abs(m.path.bounce.z) > 8.2, inside = Math.abs(p.z) < COURT.L - 1.2;
    if (Math.abs(p.z) < 5.2) return true;
    return !!deep && m.rally > 1 && this.r.chance(this.s.net * (inside ? 1.1 : 0.4));
  }
  pickServe(m, p) {
    const r = this.r, second = m.serve.second, shot = second ? (r.chance(0.75) ? 'lob' : 'slice') : r.chance(lerp(0.35, 0.8, this.s.attack)) ? 'drive' : 'slice';
    const wide = r.pick(second ? [-0.5, 0, 0.5] : [-0.92, -0.85, 0, 0.85, 0.92]);
    this.sv = { shot, ax: wide * lerp(0.7, 1, this.k), ay: second ? 0 : 0.45 };
    this.err = r.gauss() * lerp(0.12, 0.05, this.k);
  }

  choose(m, p) {
    const r = this.r, k = this.k, s = this.s, o = m.players[1 - p.i], c = p.plan || p.auto;
    const stretched = saturate((c ? c.miss : 0) / 0.8), oppNet = Math.abs(o.z) < 6, deepIn = c ? Math.abs(c.z) : 12;
    const list = [], from = c || p, tmp = {};
    const add = (shot, ax, ay, bias) => {
      const kind = shot === 'slice' && ay < -0.55 ? 'drop' : shot, a = aimPoint(kind, ax, ay, -p.side, p.right, tmp);
      // Where the ball will be when it reaches the opponent's depth.
      const reach = kind === 'drop' ? 1 : (Math.abs(from.z) + Math.max(Math.abs(o.z), 6)) / (Math.abs(from.z) + Math.abs(a.z));
      const bx = from.x + (a.x - from.x) * reach, gap = Math.abs(bx - o.x);
      const risk = Math.abs(ax) * lerp(0.9, 0.35, k) * (1 + 2 * stretched);
      list.push({ shot, ax, ay, v: gap * 0.42 * lerp(0.5, 1.15, k) + bias - risk + r.gauss() * lerp(0.7, 0.32, k) });
    };
    const edge = lerp(0.6, 0.93, k) * lerp(0.85, 1.03, s.attack);
    for (const ax of [-edge, -0.45, 0, 0.45, edge]) {
      add('drive', ax, r.range(0.15, 0.75), 0.75 + s.attack * 0.35 - stretched * 0.6);
      add('slice', ax * 0.8, 0.4, s.slice * 0.9 + stretched * 0.7);
    }
    if (deepIn < 12 && !oppNet) for (const ax of [-0.8, 0.8]) add('slice', ax, -0.8, s.drop * 1.7 + (Math.abs(o.z) > 12.6 ? 0.45 : 0) + (deepIn < 9.8 ? 0.4 : 0) - 0.1);
    for (const ax of [-0.5, 0.5]) add('lob', ax, 0.3, s.lob * 0.8 + (oppNet ? 1.1 : -0.1) + stretched * 0.75);
    return list.reduce((a, b) => (b.v > a.v ? b : a));
  }
}
