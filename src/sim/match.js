// A tennis match: phases, contact, calls and scoring. Pure: same seed and commands, same match.
import { Rng, clamp, lerp, saturate } from '../core/math.js';
import { BALL_R, COURT, STEP, SURFACES, inBox, inSingles, outBy } from './court.js';
import { makeBall, Path, speedOf, stepBall } from './ball.js';
import { aimPoint, aimServe, disturb, shotParams, solveShot } from './shots.js';
import { GRADES, LEAD, LUNGE, Player, TOSS, gradeOf } from './player.js';
import { Score } from './score.js';

const TOSS_UP = 0.36; // seconds after pressing that the ball leaves the hand
const REACH = 2.7; // for a player whose own reach is not given
export const contactHeight = (p) => p.spec.reach || REACH;

export class Match {
  // players: [{ stats, left }], controllers: [{ update(match, player) }], timing: "perfect" half-widths,
  // steady: how much of each side's natural error to keep (lower helps beginners).
  constructor({ surface = 'hard', format = 'short', players, controllers, seed = 1, pace = 1, timing = [0.05, 0.05], steady = [1, 1], firstServer = 0 }) {
    this.surface = SURFACES[surface]; this.rng = new Rng(seed); this.pace = pace; this.timing = timing; this.steady = steady;
    this.score = new Score(format, firstServer);
    this.players = players.map((p, i) => new Player(i, p));
    this.controllers = controllers;
    this.ball = makeBall(); this.path = new Path(); this.tick = 0; this.events = [];
    this.phase = 'idle'; this.target = { x: 0, z: 0 };
    this.stats = [0, 1].map(() => ({ points: 0, aces: 0, doubles: 0, winners: 0, errors: 0, firstIn: 0, firstTotal: 0, topSpeed: 0, perfect: 0, hits: 0 }));
    this.longest = 0;
  }
  emit(type, data = {}) { this.events.push({ type, tick: this.tick, ...data }); }
  drain() { const e = this.events; this.events = []; return e; }
  get time() { return this.tick * STEP; }

  startPoint(second = false) {
    const s = this.score.server, srv = this.players[s], rec = this.players[1 - s];
    // From the server's own view the deuce court is on the right.
    const sx = this.score.deuceCourt ? 1 : -1, xs = sx * srv.right;
    this.serve = { by: s, second, sx: -xs, from: xs }; // the diagonal box
    srv.reset(xs * 0.75, srv.side * (COURT.L + 0.42));
    rec.reset(-xs * 3.35, rec.side * (COURT.L + 1.15));
    this.phase = 'ready'; this.phaseTick = this.tick; this.rally = 0; this.lastHitter = -1; this.bounces = 0; this.live = true; this.touchedNet = false; this.cordServe = false; this.result = null;
    Object.assign(this.ball, makeBall());
    this.holdBall();
    this.emit('ready', { server: s, second });
  }
  holdBall() { const p = this.players[this.serve.by]; Object.assign(this.ball, { x: p.x - p.right * p.hand * 0.32, y: 1.02, z: p.z - p.side * 0.35, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 }); }

  // The half of the court the ball is travelling to, as a player index.
  get receiver() { return this.lastHitter < 0 ? 1 - this.serve.by : 1 - this.lastHitter; }
  incoming(p) { return this.phase === 'live' && this.lastHitter >= 0 && this.lastHitter !== p.i && this.bounces < 2; }

  step() {
    this.tick++;
    if (this.phase === 'idle') return;
    for (const p of this.players) { this.controllers[p.i].update(this, p); this.input(p); }
    for (const p of this.players) this.move(p);
    if (this.phase === 'ready') this.holdBall();
    else if (this.phase === 'toss') this.stepToss();
    else this.stepLive();
  }

  input(p) {
    const c = p.cmd, was = p.prevShot;
    p.prevShot = c.shot;
    if (c.golden && p.focus >= 1 && !p.golden && this.phase !== 'over') { p.golden = true; this.emit('golden', { who: p.i }); }
    if (this.phase === 'over') { p.want = null; return; }
    if (this.phase === 'ready' || this.phase === 'toss') {
      if (p.i !== this.serve.by) { if (c.shot && !was) { p.want = c.shot; p.held = true; p.pressTick = this.tick; } if (!c.shot) { p.held = false; p.want = null; } return; }
      if (c.shot && !was && this.phase === 'ready' && this.tick - this.phaseTick > 30) {
        p.want = c.shot; p.held = true; p.pressTick = this.tick; p.releaseTick = -1;
        this.phase = 'toss'; this.tossTick = this.tick; this.contactTick = this.tick + Math.round(TOSS / STEP);
        this.emit('toss', { who: p.i });
      } else if (!c.shot && was && this.phase === 'toss' && p.held) { p.held = false; p.releaseTick = this.tick; }
      return;
    }
    if (c.shot && c.shot !== was) { p.want = c.shot; if (!p.held) { p.pressTick = this.tick; p.releaseTick = -1; } p.held = true; }
    if (!c.shot && was && p.held) { p.held = false; p.releaseTick = p.plan ? this.tick : -2; } // -2: tapped before there was a ball to hit
    if (p.want && !p.plan && this.incoming(p) && this.tick - this.lastHitTick > 6) this.tryPlan(p);
  }

  tryPlan(p) {
    const serve = this.rally === 1;
    const plan = p.findContact(this.path, this.tick, { serve, minLead: 0.2 });
    if (!plan) return;
    p.plan = plan;
    this.emit('prep', { who: p.i, stroke: plan.stroke, contact: plan.tick });
  }

  move(p) {
    const c = p.cmd, s = this.surface;
    if (this.phase === 'toss' && p.i === this.serve.by) return p.drive(0, -p.side * 0.25, s);
    if (this.phase === 'ready' && p.i === this.serve.by) {
      // The server may shuffle along the baseline, on the correct side of the centre mark.
      p.runTo(clamp(p.x + c.mx, this.serve.from > 0 ? 0.3 : -3.6, this.serve.from > 0 ? 3.6 : -0.3), p.side * (COURT.L + 0.42), s, 0.35);
      return;
    }
    if (p.plan) {
      const late = this.tick >= p.plan.tick - 8;
      return p.runTo(p.plan.rx, p.plan.rz, s, late ? 0.85 : 1);
    }
    // Just after a hit the body is still finishing the swing.
    const since = (this.tick - p.hitTick) * STEP, cap = since < 0.42 ? lerp(0.25, 1, saturate(since / 0.42)) : 1;
    const m = Math.min(1, Math.hypot(c.mx, c.mz)) || 0, h = Math.hypot(c.mx, c.mz) || 1, v = p.vmax * s.run * cap * m;
    p.drive((c.mx / h) * v, (c.mz / h) * v, s);
  }

  stepToss() {
    const p = this.players[this.serve.by], t = (this.tick - this.tossTick) * STEP;
    if (t < TOSS_UP) { this.holdBall(); this.ball.y = 1.02 + 0.75 * saturate(t / TOSS_UP) ** 2; }
    else {
      // The toss peaks just before contact, a little in front of the server.
      const k = (t - TOSS_UP) / (TOSS - TOSS_UP), dur = TOSS - TOSS_UP, y0 = 1.77, v0 = (contactHeight(p) - y0) / dur + 0.5 * 9.81 * dur;
      this.ball.y = y0 + v0 * k * dur - 0.5 * 9.81 * (k * dur) ** 2;
      this.ball.x = p.x + p.right * p.hand * lerp(-0.32, 0.16, k); this.ball.z = p.z - p.side * lerp(0.35, 0.42, k);
    }
    if (this.tick >= this.contactTick) this.hitServe(p);
  }

  timingGrade(p, contact) {
    if (p.golden) return 'perfect';
    if (p.releaseTick === -2) return 'steady';
    const err = p.releaseTick < 0 ? 0.2 : (p.releaseTick - contact) * STEP + LEAD;
    p.lastErr = err;
    return gradeOf(err, this.timing[p.i]);
  }

  hitServe(p) {
    const grade = this.timingGrade(p, this.contactTick), st = p.spec.stats, second = this.serve.second;
    const shot = p.want === 'slice' ? 'serveSlice' : p.want === 'lob' ? 'serveKick' : 'serveFlat';
    let q = GRADES[grade].q;
    const power = clamp(lerp(0.12, 0.86, st.serve) + (q - 0.8) * 0.75 + (p.golden ? 0.2 : 0), 0, 1.12);
    aimServe(p.cmd.ax, p.cmd.ay, -p.side, this.serve.sx, p.right, this.target);
    const v = solveShot(this.ball, this.target, { ...shotParams(shot, power, this.pace), side: shotParams(shot, power).side * p.hand });
    const risk = { serveFlat: 1.05, serveSlice: 0.8, serveKick: 0.55 }[shot] * (second ? 0.6 : 1);
    q = clamp(q + (st.control - 0.5) * 0.12, 0, 1);
    disturb(v, q, this.rng, this.steady[p.i] * risk * 1.5);
    if (!second) this.stats[p.i].firstTotal++;
    this.launch(p, v, { stroke: 'serve', shot, grade, power });
    this.phase = 'live';
  }

  launch(p, v, info) {
    const b = this.ball;
    Object.assign(b, v);
    this.rally++; this.lastHitter = p.i; this.lastHitTick = this.tick; this.bounces = 0; this.touchedNet = false;
    this.path.run(b, this.surface, this.tick);
    const kmh = speedOf(b) * 3.6, st = this.stats[p.i];
    st.hits++; if (info.grade === 'perfect') st.perfect++;
    if (info.stroke === 'serve') st.topSpeed = Math.max(st.topSpeed, kmh);
    p.focus = Math.min(1, p.focus + (info.grade === 'perfect' ? 0.13 : info.grade === 'good' ? 0.05 : 0.01));
    if (p.golden) { p.golden = false; p.focus = 0; info.golden = true; }
    p.hitTick = this.tick; p.lastStroke = { ...info, x: b.x, y: b.y, z: b.z, tick: this.tick };
    p.plan = null; p.want = null; p.held = false; p.auto = null;
    const o = this.players[1 - p.i]; o.auto = null; o.plan = null;
    if (!o.held) o.want = null; else o.pressTick = this.tick;
    this.emit('hit', { who: p.i, ...info, x: b.x, y: b.y, z: b.z, kmh, rally: this.rally, land: this.path.bounce });
  }

  strike(p) {
    const c = p.plan, b = this.ball, st = p.spec.stats, dist = Math.hypot(p.x - c.rx, p.z - c.rz);
    if (dist > LUNGE) { this.emit('whiff', { who: p.i }); p.plan = null; p.want = null; p.hitTick = this.tick; return; }
    const stretch = saturate((dist - 0.22) / (LUNGE - 0.22)), grade = this.timingGrade(p, c.tick), g = GRADES[grade];
    const want = p.want || 'drive', pull = p.cmd.ay < -0.55;
    let shot;
    if (want === 'lob') shot = 'lob';
    else if (c.stroke === 'smash') shot = 'smash';
    else if (c.bounces === 0) shot = want === 'slice' && pull ? 'dropvolley' : 'volley';
    else shot = want === 'slice' ? (pull ? 'drop' : 'slice') : 'drive';
    const charge = p.charge(this.tick, this.lastHitTick);
    let power = saturate(0.12 + 0.55 * charge + (g.q - 0.7) * 0.8 + (st.power - 0.5) * 0.45 - stretch * 0.5);
    if (p.golden) power = 1;
    if (shot === 'drive' && power > 0.84 && grade === 'perfect' && b.y > 0.7) shot = 'flat';
    const net = shot === 'volley' || shot === 'dropvolley' || shot === 'smash';
    const low = saturate((0.45 - b.y) / 0.35) * 0.12, rush = saturate(speedOf(b) / 34 - 0.35) * 0.34 * (1.1 - st.control);
    const q = p.golden ? 1 : clamp(g.q - 0.42 * stretch * stretch - (p.speed / p.vmax) * 0.17 - low - rush + (st.control - 0.5) * 0.16 + (net ? (st.net - 0.5) * 0.1 : 0), 0.18, 1);
    aimPoint(shot, p.cmd.ax, p.cmd.ay, -p.side, p.right, this.target);
    // Off balance, nobody paints lines.
    this.target.x *= 1 - 0.35 * stretch;
    const how = shotParams(shot, shot === 'flat' ? (power - 0.84) / 0.16 : power, this.pace);
    how.clear *= saturate(q * 1.5 - 0.5); // a poor swing does not lift the ball safely over the net
    const v = solveShot(b, this.target, how);
    const sign = c.stroke === 'back' ? -1 : 1, off = grade === 'early' ? -1 : grade === 'late' ? 1 : 0;
    disturb(v, q, this.rng, this.steady[p.i] * (shot === 'lob' ? 0.6 : shot === 'drop' ? 0.75 : 1), off * sign * p.hand * 0.055 * this.steady[p.i]);
    this.launch(p, v, { stroke: c.stroke, shot, grade, power, stretch, volley: c.bounces === 0 });
  }

  stepLive() {
    if (this.phase === 'live') for (const p of this.players) if (p.plan && this.tick >= p.plan.tick) { this.strike(p); if (this.lastHitTick === this.tick) return; }
    const b = this.ball, vy = b.vy, hit = stepBall(b, this.surface);
    if (hit === 'net' || hit === 'cord') { this.emit(hit, { x: b.x, y: b.y, speed: Math.abs(vy) + Math.abs(b.vz) }); if (this.phase === 'live') this.touchedNet = true; if (hit === 'cord') this.path.run(b, this.surface, this.tick); }
    if (hit === 'wall') { this.emit('wall', { x: b.x, y: b.y, z: b.z }); if (this.phase === 'live') this.wallHit(); }
    if (hit === 'bounce') this.bounce(b, -vy);
  }
  // Only reachable on the full, or after one good bounce: a wall decides the point like a second bounce.
  wallHit() { if (this.bounces === 0) this.fault(this.lastHitter, 'out', { x: this.ball.x, z: this.ball.z, by: 9 }); else this.winPoint(this.lastHitter); }

  bounce(b, vy) {
    this.bounces++;
    const e = { x: b.x, z: b.z, n: this.bounces, vy, speed: Math.hypot(b.vx, b.vz), spin: Math.hypot(b.wx, b.wz), surface: this.surface.id };
    if (this.phase !== 'live') { this.emit('bounce', e); return; }
    const h = this.lastHitter, own = b.z * this.players[h].side > 0, serving = this.rally === 1;
    if (this.bounces === 1) {
      const box = serving ? this.serve : null;
      const good = !own && (serving ? inBox(b.x, b.z, -this.players[h].side, this.serve.sx) : inSingles(b.x, b.z));
      const by = outBy(b.x, b.z, box);
      this.emit('bounce', { ...e, good, by });
      if (own) return this.fault(h, 'net', { x: b.x, z: b.z, by: 9 });
      if (!good) return this.fault(h, 'out', { x: b.x, z: b.z, by });
      if (serving) {
        if (this.touchedNet) { if (!this.serve.second) this.stats[h].firstTotal--; this.live = false; this.phase = 'over'; this.result = { let: true }; this.emit('let'); return; }
        if (!this.serve.second) this.stats[h].firstIn++;
      }
      this.lastBounce = { x: b.x, z: b.z, by };
    } else { this.emit('bounce', e); this.winPoint(h); }
  }

  fault(h, reason, where) {
    if (this.rally === 1) {
      if (!this.serve.second) { this.phase = 'over'; this.result = { fault: true, reason, where }; this.emit('fault', { who: h, reason, ...where }); return; }
      this.stats[h].doubles++;
      return this.award(1 - h, 'double', where);
    }
    this.stats[h].errors++;
    this.award(1 - h, reason, where);
  }
  winPoint(h) {
    const st = this.stats[h], reason = this.rally === 1 ? 'ace' : 'winner';
    if (reason === 'ace') st.aces++; else st.winners++;
    this.award(h, reason, this.lastBounce);
  }
  award(w, reason, where = null) {
    this.phase = 'over';
    this.longest = Math.max(this.longest, this.rally);
    this.stats[w].points++;
    const p = this.players[w]; p.focus = Math.min(1, p.focus + 0.1);
    const happened = this.score.point(w);
    this.result = { winner: w, reason, where, happened, rally: this.rally };
    this.emit('point', { who: w, reason, where, happened, rally: this.rally });
  }
  // Moves on after a point, fault or let. Returns false when the match is finished.
  next() {
    if (this.score.winner >= 0) { this.phase = 'idle'; return false; }
    this.startPoint(!!(this.result && this.result.fault) || !!(this.result && this.result.let && this.serve.second));
    return true;
  }
}
