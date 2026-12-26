// Runs a match on screen: steps the simulation, reacts to what happens, and directs cameras, sound and crowd.
import * as THREE from 'three/webgpu';
import { clamp, damp, lerp, saturate } from '../core/math.js';
import { fx } from '../core/gfx.js';
import { STEP } from '../sim/court.js';
import { Match } from '../sim/match.js';
import { Drill } from '../sim/drill.js';
import { Brain } from '../sim/ai.js';
import { LEAD, TOSS } from '../sim/player.js';
import { ROSTER, byId } from '../sim/roster.js';
import { aimPoint, aimServe } from '../sim/shots.js';
import { Rng } from '../core/math.js';
import { VENUES } from '../world/venues.js';
import { BALL_COLORS, BallView, Ring } from '../fx/ball.js';
import { Particles } from '../fx/particles.js';
import { Body } from './body.js';
import { Director } from './camera.js';
import { Human } from './human.js';
import { Replay } from './replay.js';
import { KITS, LEVELS, foeKit, trained } from './tour.js';

const V = () => new THREE.Vector3(), CALL = { out: 'Out', net: 'Net', ace: 'Ace', winner: 'Winner', double: 'Double fault' };
const TRAIL = { slice: '#8fd0ff', drop: '#8fd0ff', dropvolley: '#8fd0ff', lob: '#ffffff', flat: '#ffe27a', serveFlat: '#ffe27a', serveSlice: '#8fd0ff', serveKick: '#ffb27a', smash: '#ff9a6a' };

export class Game {
  constructor({ gfx, world, store, input, audio, ui }) {
    Object.assign(this, { gfx, world, store, input, audio, ui }); this.cam = new Director(world.camera); this.bodies = []; this.pool = new Map(); this.queue = Promise.resolve(); this.mode = 'title'; this.state = 'idle'; this.flip = 1; this.acc = 0; this.scale = 1; this.freeze = 0; this.t = 0; this.paused = false; this.ballPos = V(); this.ballPrev = V(); this.ballNow = V(); this.replay = new Replay(); this.lastReplay = -9; this.points = 0;
    this.rings = { land: new Ring('#fbfbf2', 0.03), time: new Ring('#dcf03c', 0.05), goal: new Ring('#fbfbf2', 0.035), aim: new Ring('#dcf03c', 0.05, 0.22), t0: new Ring('#fbfbf2', 0.06, 0.16), t1: new Ring('#fbfbf2', 0.06, 0.16) }; this.overlay = new THREE.Group(); for (const r of Object.values(this.rings)) this.overlay.add(r.mesh); world.scene.add(this.overlay);
    input.project = (x, y) => this.pointAim(x, y); this.ray = new THREE.Raycaster(); this.ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); this.warp = 1; this.look = { me: V(), foe: V(), ball: this.ballPos, serving: false };
  }
  get S() { return this.store.data.settings; }
  get human() { return this.mode !== 'title'; }

  // ---------- setting up ----------
  // Changes of scene load files, so they take time. They run strictly one after another: two at once
  // would leave players of both on the court.
  turn(job) { const run = this.queue.then(job); this.queue = run.catch(() => {}); return run; }
  attract(venue) { return this.turn(() => this._attract(venue)); }
  start(cfg) { return this.turn(() => this._start(cfg)); }
  locker(on, dress) { return this.turn(() => this._locker(on, dress)); }
  recast() { return this.turn(() => this._recast()); }
  buildFx() { if (this.particles) { this.overlay.remove(this.particles.mesh, this.ball.group); for (const o of [this.particles.mesh, ...this.ball.group.children]) { o.geometry.dispose(); o.material.dispose(); } } this.particles = new Particles(this.gfx.tier); this.ball = new BallView(); this.setBall(); this.overlay.add(this.particles.mesh, this.ball.group); }
  setBall() { if (this.ball) this.ball.u.color.value.set(BALL_COLORS[this.S.ball]); }
  // Each player is built once and kept: there are only eight, and changing opponent is then instant.
  async cast(ids, kits) {
    const want = ids.map((id, i) => id + ':' + kits[i]).join(); if (this.casting === want) return; const next = [];
    for (let i = 0; i < 2; i++) { let b = this.pool.get(ids[i]); if (!b) { b = await Body.make(byId(ids[i]), KITS[kits[i]], this.gfx.tier.detail); this.pool.set(ids[i], b); } b.dress(KITS[kits[i]]); next.push(b); }
    for (const b of this.bodies) b.a.root.removeFromParent(); this.bodies = next; this.casting = want; for (const b of next) this.world.players.add(b.a.root); this.relight(); this.replay.clear();
  }
  relight() { const c = new THREE.Color(this.world.venue.light.color), d = new THREE.Vector3(...(this.world.venue.light.dir || this.world.venue.sky.sun)).normalize(), k = this.world.venue.light.intensity / 4; for (const b of this.bodies) b.light(d, new THREE.Vector3(c.r * k, c.g * k, c.b * k)); }

  // Two computer players keep a rally going behind the menus.
  async _attract(venue) {
    const me = this.store.data.player, foe = ROSTER.filter((p) => p.id !== me.id)[Math.floor(Math.random() * 7)]; this.stop(); await this.cast([me.id, foe.id], [me.kit, foeKit(foe.id, me.kit)]); this.mode = 'title'; this.cfg = null;
    const a = byId(me.id), r = Date.now() % 1e6; this.match = new Match({ surface: VENUES[venue].surface, format: 'match', seed: r, pace: 0.92, players: [a, foe], steady: [0.55, 0.55], controllers: [new Brain(0.8, a.style, new Rng(r)), new Brain(0.8, foe.style, new Rng(r + 1))] }); this.setEnds(1); this.begin(); this.cam.cut('title'); this.cam.t = Math.random() * 60; this.input.active = false; this.state = 'live'; this.replay.clear(); this.board();
  }
  // cfg: { kind: 'match' | 'targets' | 'lesson' | 'rally', foe, venue, format, level, tour }
  async _start(cfg) {
    const d = this.store.data, L = LEVELS[cfg.level || d.settings.level], me = trained(byId(d.player.id), d.tour.titles.length), foe = byId(cfg.foe || (me.id === 'mika' ? 'tomas' : 'mika')); this.stop(); await this.cast([me.id, foe.id], [d.player.kit, foeKit(foe.id, d.player.kit)]); this.mode = cfg.kind; this.cfg = cfg; this.level = L; this.points = 0; this.lastReplay = -9; this.count = 0; this.over = false;
    this.man = new Human(this.input.state, { autorun: d.settings.autorun || cfg.kind === 'lesson' }); const seed = (Date.now() ^ (Math.random() * 1e9)) >>> 0, common = { surface: VENUES[cfg.venue].surface, seed, pace: L.pace, timing: [L.window, 0.05], steady: [L.steady, 1], players: [me, foe] };
    if (cfg.kind === 'targets' || cfg.kind === 'lesson') this.match = new Drill({ ...common, kind: cfg.kind, pace: cfg.kind === 'lesson' ? 0.8 : L.pace, timing: [cfg.kind === 'lesson' ? 0.085 : L.window, 0.05], steady: [cfg.kind === 'lesson' ? 0.35 : L.steady, 1], controllers: [this.man, { update() {} }] });
    else if (cfg.kind === 'rally') { this.match = new Match({ ...common, format: 'match', firstServer: 1, steady: [L.steady, 0], controllers: [this.man, new Brain(0.9, { attack: 0, net: 0, slice: 0.2, lob: 0.05, drop: 0 }, new Rng(seed))] }); this.match.players[1].vmax = 12; }
    else { const k = clamp(foe.skill + L.skill + (cfg.boost || 0), 0.08, 1); this.match = new Match({ ...common, format: cfg.format, firstServer: Math.random() < 0.5 ? 0 : 1, controllers: [this.man, new Brain(k, foe.style, new Rng(seed + 1))] }); }
    this.setEnds(1); this.begin(); this.names = [me.name, foe.name]; this.board(); this.input.active = true; this.input.release(); this.world.marks.clear();
    if (cfg.kind === 'match') { this.state = 'intro'; this.t = 0; this.cam.cut('intro'); this.world.excite(0.5, 1); this.audio.applaud(0.5); this.ui.intro(this.names, VENUES[cfg.venue], cfg); } else { this.state = 'live'; this.cam.cut('play'); this.ui.drill(cfg.kind); }
    this.ui.hud(true, cfg.kind);
  }
  // The locker room: your player alone at the net post end, turned to the camera.
  async _locker(on, dress = false) {
    if (!on) { if (this.state === 'locker') { this.bodies[1].a.root.visible = true; await this._attract(this.world.venue.id); } return; } const me = this.store.data.player, foe = this.bodies[1] ? this.bodies[1].spec.id : 'tomas', other = foe === me.id ? ROSTER.find((p) => p.id !== me.id).id : foe; if (!dress || this.casting === '') this.stop(); await this.cast([me.id, other], [me.kit, foeKit(other, me.kit)]);
    const b = this.bodies[0], fresh = this.state !== 'locker' || b !== this.shown0; this.state = 'locker'; this.mode = 'title'; this.shown0 = b; if (fresh) { b.pos.set(0, 0, 7.5); b.anim.place(0, 7.5, 0); b.anim.setMood('hold'); this.poseT = 0; } this.bodies[1].a.root.visible = false; this.setEnds(1); const wide = innerWidth / innerHeight > 1; this.cam[this.cam.mode === 'locker' ? 'to' : 'cut']('locker', { yaw: 0.35, off: wide ? 0.85 : 0, up: wide ? 0.98 : 0.22 }); this.ball.mesh.visible = this.ball.shadow.visible = this.ball.trail.visible = false; for (const r of Object.values(this.rings)) r.hide();
  }
  // After a change of quality the players are rebuilt where they stand.
  async _recast() { const o = this.bodies, m = this.match; if (!o.length) return; const ids = o.map((b) => b.spec.id), kits = [this.store.data.player.kit, foeKit(ids[1], this.store.data.player.kit)], state = this.state; for (const b of this.pool.values()) b.dispose(); this.pool.clear(); this.casting = ''; await this.cast(ids, kits); if (state === 'locker') { this.state = 'live'; await this._locker(true); } else if (m) this.sync(true); }
  begin() { this.ball.mesh.visible = this.ball.shadow.visible = this.ball.trail.visible = true; for (const b of this.bodies) b.a.root.visible = true; this.match.startPoint(); this.match.drain(); this.sync(true); }
  stop() { this.state = 'idle'; this.freeze = 0; this.acc = 0; this.warp = 1; this.audio.slow(false); this.audio.quiet(); for (const r of Object.values(this.rings)) r.hide(); fx.gold.value = 0; this.paused = false; }
  setEnds(f) { this.flip = f; this.cam.flip = f; }
  sync(cut) { const m = this.match; m.players.forEach((p, i) => { const b = this.bodies[i]; if (cut) b.reset(p, this.flip); b.prev.x = p.x; b.prev.z = p.z; b.anim.setMood(null); }); const b = m.ball; this.ballPrev.set(b.x, b.y, b.z); this.ballNow.copy(this.ballPrev); this.ball.cut(); }
  board() {
    const s = this.match.score; if (this.mode !== 'match') { this.world.setScore({ names: this.mode === 'title' ? ['Golden', 'Set'] : ['Practice', 'court'], sets: [[], []], points: ['', ''], server: -1 }); return; }
    const sets = [0, 1].map((i) => [...s.history.map((h) => String(h[i])), ...(s.f.games && s.winner < 0 ? [String(s.games[i])] : [])]), d = { names: this.names, sets, points: [s.label(0), s.label(1)], server: s.winner < 0 ? s.server : -1, history: s.history }; this.world.setScore(d); this.ui.score(d);
  }

  // Mouse position as an aim, on the half the player is hitting to.
  pointAim(x, y) {
    const n = new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), q = (this._q ||= V()); this.ray.setFromCamera(n, this.world.camera); if (!this.ray.ray.intersectPlane(this.ground, q)) q.set(0, 0, -11 * this.flip); const X = q.x * this.flip, Z = -q.z * this.flip, m = this.match, serving = m && (m.phase === 'ready' || m.phase === 'toss') && m.serve.by === 0;
    if (serving) { const sx = m.serve.sx; return { ax: clamp((((X * sx - 0.28) / 3.5) * 2 - 1) * sx, -1, 1), ay: clamp(((Z - 4.6) / 1.5) * 2 - 1, -1, 1) }; }
    return { ax: clamp(X / 3.72, -1, 1), ay: Z < 3.6 ? -1 : clamp(((Z - 6.4) / 4.65) * 2 - 1, -0.5, 1) };
  }

  // ---------- each frame ----------
  frame(dt) {
    if (this.state === 'idle' || this.bodies.length < 2) return; const real = dt; if (this.state === 'locker') { const b = this.bodies[0]; this.poseT += dt; if (this.poseT > 7) { this.poseT = 0; b.anim.setMood(b.anim.mood === 'hold' ? 'wave' : 'hold'); } if (b.anim.mood === 'wave' && this.poseT > 2.6) { b.anim.setMood('hold'); this.poseT = 0; } b.anim.update(dt, { x: 0, z: 7.5, vx: 0, vz: 0, yaw: 0 }, null, this.world.camera.position); this.look.me.copy(b.pos); this.look.ball = this.ballPos; this.cam.update(dt, this.look); this.world.update(dt, this.ballPos); return; } if (this.paused) dt = 0; this.t += dt; const m = this.match;
    if (this.state === 'replay') this.playReplay(dt); else this.simulate(dt);
    const w = this.look; w.me.copy(this.bodies[0].pos); w.foe.copy(this.bodies[1].pos); w.serving = this.human && m.phase !== 'live' && m.phase !== 'over' && m.serve.by === 0;
    if (this.state === 'live' && this.human) this.cam.to(w.serving ? 'serve' : 'play'); this.cam.calm = this.store.reduced; this.cam.sunSide = this.world.sunSide; if (this.cine !== (this.cine = this.human && !['play', 'serve'].includes(this.cam.mode))) this.ui.cine(this.cine); this.cam.update(this.paused ? 0 : real, w); this.world.update(dt, this.ballPos); this.particles.update(dt * this.warp); this.guides(); if (!this.paused && this.state !== 'replay') this.direct(dt);
    const gold = this.human && m.players[0].golden ? 1 : 0; fx.gold.value = damp(fx.gold.value, gold, 6, real); if (this.human) this.ui.live(this);
  }
  simulate(dt) {
    const m = this.match, me = m.players[0]; let want = 1; if (this.human && me.golden && ((me.plan && m.phase === 'live') || (m.phase === 'toss' && m.serve.by === 0))) want = 0.42; if (this.over && this.t < 0.5) want = 0.35; if (this.store.reduced) want = Math.max(want, 0.6);
    this.warp = damp(this.warp, want, 12, dt); if (want < 0.9 !== this.slowed) { this.slowed = want < 0.9; this.audio.slow(this.slowed); } if (this.freeze > 0) { this.freeze -= dt; dt *= 0.04; }
    const sd = dt * this.warp; if (this.state !== 'intro') this.acc += sd; let n = 0; while (this.acc >= STEP && n++ < 14) { this.acc -= STEP; m.players.forEach((p, i) => { this.bodies[i].prev.x = p.x; this.bodies[i].prev.z = p.z; }); this.ballPrev.copy(this.ballNow); m.step(); const b = m.ball; this.ballNow.set(b.x, b.y, b.z); for (const e of m.drain()) this.react(e); if (this.match !== m) return; } if (n >= 14) this.acc = 0;
    const a = saturate(this.acc / STEP), tick = m.tick - 1 + a, f = this.flip; this.ballPos.lerpVectors(this.ballPrev, this.ballNow, a); if (this.ballPrev.distanceTo(this.ballNow) > 2) this.ballPos.copy(this.ballNow);
    const server = m.players[m.serve.by]; if (m.phase === 'ready' && !m.waiting && this.mode !== 'targets') { const u = (this.bodies[m.serve.by].anim.moodT * 9.2) / 6.283, k = u - Math.floor(u), s = Math.abs(1 - 2 * k); this.bodies[m.serve.by].anim.setMood('bounce'); this.ballPos.y = 0.034 + 0.86 * (1 - (1 - s) * 0.72 - (1 - s) ** 2 * 0.28); if (k < (this.bk ?? 0.5) && this.human && false) this.audio.bounce(m.surface.id, 1, 0, 4); this.ballPos.x = (server.x - server.right * server.hand * 0.14); this.ballPos.z = server.z - server.side * 0.46; if ((this.bk ?? 0) < 0.5 && k >= 0.5) this.audio.bounce(m.surface.id, server.side * f > 0 === f > 0 ? 0.7 : 0.2, this.pan(server.x), 6); this.bk = k; }
    else if (m.phase === 'toss') this.bodies[m.serve.by].anim.setMood(null);
    this.ballPos.x *= f; this.ballPos.z *= f; const b = m.ball, spin = { x: b.wx * f, y: b.wy, z: b.wz * f }; this.ball.update(sd, this.ballPos, spin, Math.hypot(b.vx, b.vy, b.vz), m.phase === 'live' || m.phase === 'over');
    m.players.forEach((p, i) => { const o = this.bodies[i], q = p.plan; if (q && q.tick - m.tick <= 16 && o.splitFor !== q.tick) { o.splitFor = q.tick; if (!m.players[1 - i].plan) this.bodies[1 - i].anim.split(); } o.update(sd, m, p, tick, a, f, m.phase === 'over' && this.t > 0.7 && this.mode !== 'targets' ? (this.cam.mode === 'face' || this.cam.mode === 'trophy' ? this.world.camera.position : this.bodies[1 - i].pos.clone().setY(1.5)) : this.ballPos); this.feet(o, p, i); });
    if (this.state !== 'intro') this.replay.record(sd, this.ballPos, spin, this.bodies);
  }
  pan(x) { return clamp((x / 9) * 1, -0.7, 0.7); }
  near(p) { return p.i === 0 ? 1 : 0; }
  feet(o, p, i) {
    const s = this.match.surface.id, soft = s === 'clay' || s === 'grass'; for (const q of o.anim.steps) { this.audio.foot('step', this.near(p) * (this.human ? 1 : 0.4), this.pan(p.x), !soft); if (soft && q.speed > 0.4) this.world.marks.add(q.x, q.z, q.yaw, 0.13, 0.30, 1, s === 'clay' ? 0.34 : 0.10); if (q.speed > 3.4) { if (s === 'clay') this.particles.burst('clay', q.x, 0, q.z, [-p.vx * 0.16 * this.flip, -p.vz * 0.16 * this.flip], 0.35); else if (s === 'grass') this.particles.burst('grass', q.x, 0, q.z, [0, 0], 0.25); else if (s === 'night') this.particles.burst('spray', q.x, 0, q.z, [p.vx * 0.1 * this.flip, p.vz * 0.1 * this.flip], 0.4); else if (Math.random() < 0.25) this.audio.foot('squeak', this.near(p), this.pan(p.x)); } }
    if (p.sliding) { if (!o.slid) { o.slid = true; this.audio.foot('slide', this.near(p), this.pan(p.x)); const f = o.anim.feet[p.vx * this.flip > 0 ? 1 : 0], l = Math.min(1.5, p.speed * 0.24); this.world.marks.add(f.x + p.vx * 0.10 * this.flip, f.z + p.vz * 0.10 * this.flip, Math.atan2(p.vx * this.flip, p.vz * this.flip), 0.16, l, 2, 0.5); } if (Math.random() < 0.4) this.particles.burst('clay', o.pos.x, 0, o.pos.z, [p.vx * 0.3 * this.flip, p.vz * 0.3 * this.flip], 0.3); } else o.slid = false;
  }

  // Painted rings: where the ball lands, when to let go, where the shot will go.
  guides() {
    const R = this.rings, m = this.match, f = this.flip, p = m.players[0], help = this.human && this.S.help && this.state === 'live', now = m.tick + this.acc / STEP; const c = p.plan;
    const b = m.path.bounce; if (help && m.incoming(p) && b && b.tick > now && b.z * p.side > 0) { const k = saturate(((b.tick - now) * STEP) / 0.9); R.land.set(b.x * f, b.z * f, 0.16 + 0.34 * k, 0.75); } else R.land.hide();
    let left = -1, x = 0, z = 0; if (help && c) { left = (c.tick - now) * STEP - LEAD; x = c.x * f; z = c.z * f; } else if (help && m.phase === 'toss' && m.serve.by === 0) { left = (m.contactTick - now) * STEP - LEAD; x = p.x * f; z = (p.z - 0.1) * f; }
    if (left > -0.06) { const g = 0.40; R.goal.set(x, z, g, 0.9); R.time.set(x, z, g + Math.max(0, left) * 1.9, p.held ? 1 : 0.45); R.time.u.color.value.set(p.golden ? '#ffc531' : left < 0.07 && p.held ? '#ffffff' : '#dcf03c'); } else { R.goal.hide(); R.time.hide(); }
    const s = this.input.state, wind = p.held || (m.phase === 'ready' && m.serve.by === 0); if (this.human && this.state === 'live' && wind && m.phase !== 'over' && (help || this.input.device === 'mouse')) { const q = (this._a ||= {}), serve = (m.phase === 'ready' || m.phase === 'toss') && m.serve.by === 0; if (serve) aimServe(s.ax, s.ay, -p.side, m.serve.sx, p.right, q); else aimPoint(p.want === 'lob' ? 'lob' : p.want === 'slice' && s.ay < -0.55 ? 'drop' : 'drive', s.ax, s.ay, -p.side, p.right, q); this.ax = this.ax === undefined ? q.x : lerp(this.ax, q.x, 0.35); this.az = this.az === undefined ? q.z : lerp(this.az, q.z, 0.35); if ((this.az > 0) !== (q.z > 0)) { this.ax = q.x; this.az = q.z; } R.aim.set(this.ax * f, this.az * f, 0.42, 0.95); } else R.aim.hide();
    if (this.mode === 'targets' && this.state === 'live') m.targets.forEach((t, i) => { const r = i ? R.t1 : R.t0; r.set(t.x * f, t.z * f, t.r, 0.85); }); else { R.t0.hide(); R.t1.hide(); }
  }

  // ---------- reactions ----------
  react(e) {
    const m = this.match, f = this.flip, mine = e.who === 0 && this.human, A = this.audio, W = this.world;
    switch (e.type) {
      case 'toss': A.hush(1); if (this.mode === 'match') A.any('swish', 2, { gain: 0.05 }); break;
      case 'hit': {
        const far = e.who === 0 ? 1 : 0, k = this.human ? 1 : 0.35; A.hit({ ...e, power: e.power * k }, far * k, this.pan(e.x)); this.ball.u.squash.value = 1; this.ball.u.trail.value.set(e.golden ? '#ffc531' : TRAIL[e.shot] || '#f4ffb0'); this.ball.boost = e.golden ? 2.2 : 1; this.ball.cut();
        this.particles.burst('felt', e.x * f, e.y, e.z * f, [m.ball.vx * 0.03 * f, m.ball.vz * 0.03 * f], 0.5 + e.power); if (e.golden) this.particles.burst('gold', e.x * f, e.y, e.z * f, [0, 0], 1.3);
        if (mine) { if (e.grade === 'perfect') { this.particles.burst('ring', e.x * f, e.y, e.z * f); this.freeze = this.store.reduced ? 0 : 0.045 + (e.golden ? 0.05 : 0); this.cam.kick(0.30 + e.power * 0.25); this.cam.punch = 1.2; } else this.cam.kick(0.12 + e.power * 0.12); this.ui.grade(e, m.players[0].lastErr); if (this.S.haptics && navigator.vibrate && this.input.device === 'touch') navigator.vibrate(e.grade === 'perfect' ? 22 : 9); this.store.data.best.serve = Math.max(this.store.data.best.serve, e.stroke === 'serve' ? Math.round(e.kmh) : 0); }
        if (e.stroke === 'serve' && this.mode === 'match') this.ui.speed(e.kmh); if (this.mode === 'rally' && mine && e.stroke !== 'serve') { this.count++; this.ui.count(this.count); if (this.count % 10 === 0) { W.excite(0.6, 1); A.applaud(0.6); A.ui('good'); } } if (this.mode === 'match' && e.rally > 9 && e.rally % 4 === 0) { W.excite(0.18, 0.4); A.gasp(0.25); } if (e.shot === 'smash' || e.shot === 'drop') A.gasp(0.3); break;
      }
      case 'feed': A.any('soft', 2, { gain: 0.4 }); this.ball.u.trail.value.set('#f4ffb0'); break;
      case 'bounce': {
        const s = m.surface.id, sp = Math.max(e.speed * 0.5, e.vy), nr = e.z > 0 ? 1 : 0.25; A.bounce(s, nr * (this.human ? 1 : 0.4), this.pan(e.x), e.speed + e.vy); this.ball.u.squash.value = Math.min(1, e.vy / 9); const x = e.x * f, z = e.z * f, d = [m.ball.vx * 0.05 * f, m.ball.vz * 0.05 * f]; if (e.vy > 1.4) { W.marks.add(x, z, Math.atan2(m.ball.vx * f, m.ball.vz * f), 0.062, 0.062 + Math.min(0.10, e.speed * 0.0035), 0, s === 'clay' ? 0.95 : s === 'grass' ? 0.25 : 0.35); if (s === 'clay') this.particles.burst('clay', x, 0, z, d, clamp(sp / 10, 0.3, 1.2)); if (s === 'grass') this.particles.burst('grass', x, 0, z, d, clamp(sp / 12, 0.2, 0.8)); if (s === 'night') this.particles.burst('spray', x, 0, z, d, clamp(sp / 12, 0.2, 1)); } if (e.by !== undefined && Math.abs(e.by) < 0.05 && e.n === 1 && s !== 'night') this.particles.burst('chalk', x, 0, z, d, 0.8); break;
      }
      case 'net': A.play('net', { gain: 0.45 }); W.net.shake(e.x * f, e.y, Math.min(0.22, e.speed * 0.010) * Math.sign(-m.ball.vz || 1) * f); break;
      case 'cord': A.play('cord', { gain: 0.6 }); A.gasp(0.5); W.net.shake(e.x * f, 0.93, 0.10); break;
      case 'whiff': if (this.human) A.any('swish', 2, { gain: 0.3 }); break;
      case 'golden': A.chord([64, 71, 76, 83], 0.45, 0.03); this.particles.burst('gold', this.bodies[e.who].pos.x, 1.2, this.bodies[e.who].pos.z, [0, 0], 0.7); break;
      case 'fault': this.after('fault', e); if (!this.human) break; this.ui.call(e.reason === 'net' ? 'Net' : 'Fault', 'bad'); A.say('Fault'); break;
      case 'let': this.after('let', e); if (!this.human) break; this.ui.call('Let', ''); A.say('Let. First service'.replace('First', m.serve.second ? 'Second' : 'First')); break;
      case 'point': this.pointOver(e); break;
      case 'missed': if (this.mode === 'targets') this.ui.count(m.score2, 'Missed'); this.after('drill', e); break;
      case 'scored': this.ui.count(m.score2, e.target ? `${e.gain}${e.combo > 1 ? `, ${Math.min(5, e.combo)} times` : ''}` : e.gain ? 'In' : 'Missed'); if (e.target) { A.ui('good'); this.particles.burst('chalk', e.x * f, 0, e.z * f, [0, 0], 1.6); W.excite(0.3, 0.7); A.applaud(0.3); } this.after('drill', e); break;
      case 'lesson': this.ui.lesson(e.step, e.got, e.ok); if (e.ok) { A.ui('good'); W.excite(0.2, 0.6); } this.after('drill', e); break;
      case 'step': this.ui.lesson(e.step, 0, null); A.applaud(0.4); break;
      case 'done': this.finish(); break;
    }
  }
  after(why, e) { this.state = 'over'; this.t = 0; this.why = why; this.last = e; this.shown = false; }
  pointOver(e) {
    const m = this.match, A = this.audio, W = this.world, win = e.who, big = saturate((e.rally - 3) / 9) * 0.6 + (e.reason === 'ace' || e.reason === 'winner' ? 0.35 : 0) + (e.happened.includes('game') ? 0.15 : 0) + (e.happened.includes('set') ? 0.4 : 0); this.points++; this.after('point', e);
    if (this.mode === 'rally') { if (win === 1 || e.reason === 'double') { this.over = true; this.ui.call(CALL[e.reason] || 'Missed', 'bad'); A.groan(0.6); } else this.ui.call('Keep going', ''); return; }
    if (!this.human) return; this.match.players.forEach(() => {}); this.ui.call(CALL[e.reason], win === 0 ? 'good' : 'bad', e.reason === 'winner' && e.rally > 8 ? `${e.rally}-shot rally` : ''); if (e.reason === 'out' || e.reason === 'net') { A.groan(0.25 + big * 0.5); A.applaud(0.18 + big * 0.5); } else A.applaud(0.35 + big * 0.65); W.excite(big > 0.5 ? big * 1.2 : 0, 0.5 + big);
    const d = this.store.data.totals; if (e.reason === 'ace' && win === 0) d.aces++; d.longest = Math.max(d.longest, e.rally); if (e.happened.includes('golden') && win === 0) d.goldenSets++; if (e.happened.includes('match')) { this.over = true; this.winner = win; W.excite(3, 3); A.applaud(1, { seconds: 6 }); this.particles.burst('confetti', this.bodies[win].pos.x, 5, this.bodies[win].pos.z); this.particles.burst('confetti', this.bodies[win].pos.x, 6, this.bodies[win].pos.z); }
  }
  // Between points: moods, replays, line reviews and moving on.
  direct(dt) {
    const m = this.match, t = this.t, e = this.last;
    if (this.state === 'intro') { if (t > 4.8 || (t > 0.8 && this.press())) { this.state = 'live'; this.cam.to('play'); this.ui.introDone(); this.audio.hush(0.6); const s = m.score; this.audio.say(`${s.f.games ? '' : 'Tie-break. '}${this.names[s.server]} to serve. Play.`); } return; }
    if (this.state !== 'over') return; const b = this.bodies;
    if (!this.human) { if (t > 1.0 && !this.shown && this.why === 'point') { this.shown = true; b[e.who].anim.setMood('pump'); b[1 - e.who].anim.setMood('slump'); } if (t > 2.6) { if (!m.next()) return void this.attract(this.world.venue.id); this.sync(true); this.state = 'live'; } return; }
    if (this.why === 'fault' || this.why === 'let') { if (t > 1.15) this.resume(); return; }
    if (this.why === 'drill') { if (t > 0.35 && m.phase !== 'idle') { m.next(); this.sync(false); this.state = 'live'; } return; }
    if (this.mode === 'rally') { if (this.over ? t > 1.6 : t > 0.9) { if (this.over) this.finish(); else this.resume(); } return; }
    if (t > 0.55 && !this.shown) { this.shown = true; const big = e.happened.includes('game') || e.rally > 9 || e.reason === 'ace'; b[e.who].anim.setMood(this.over || e.happened.includes('set') ? 'roar' : big ? 'pump' : 'idle'); b[1 - e.who].anim.setMood(e.happened.includes('game') || this.over ? 'slump' : e.reason === 'out' ? 'shrug' : 'idle'); this.board(); }
    if (this.over) { if (t > 1.1 && this.cam.mode !== 'trophy') { if (this.winner === 0) this.cam.cut('trophy'); else this.cam.cut('face', { who: 1, wide: true }); this.ui.call('', ''); } if (t > 4.6 || (t > 1.8 && this.press())) this.finish(); return; }
    const skip = t > 0.75 && this.press(), by = e.where ? e.where.by : 9;
    if (!this.staged && t > 1.05 && !skip) { // one follow-up shot at most
      this.staged = true; const close = e.where && Math.abs(by) < 0.075 && ['out', 'winner', 'ace', 'double'].includes(e.reason);
      if (close) { this.cam.cut('review', { at: new THREE.Vector3(e.where.x * this.flip, 0, e.where.z * this.flip) }); this.world.marks.add(e.where.x * this.flip, e.where.z * this.flip, 0, 0.075, 0.10, 0, 0.95); this.ui.review(by); this.until = 3.4; this.ui.call('', ''); }
      else if (this.S.replays && this.points - this.lastReplay >= 3 && (e.rally >= 9 || e.reason === 'ace' || (e.reason === 'winner' && e.rally >= 5) || e.happened.includes('set'))) { this.lastReplay = this.points; this.beginReplay(e); return; }
      else if (e.happened.includes('game') || this.points % 3 === 0) { this.cam.cut('face', { who: e.who }); this.ui.call('', ''); this.until = 2.9; } else this.until = 1.9;
    }
    if ((this.staged && t > this.until) || skip) this.resume();
  }
  press() { const h = !!this.input.state.shot, was = this.wasShot; this.wasShot = h; return h && !was; }
  resume() {
    const m = this.match, ends = this.result0(); this.staged = false; this.ui.review(null); this.ui.replay(false); m.next(); m.drain(); if (ends) this.setEnds(-this.flip); this.sync(true); this.state = 'live'; this.t = 0; this.cam.cut(m.serve.by === 0 ? 'serve' : 'play'); this.ui.call('', ''); this.board();
    const s = m.score, me = this.mode === 'match'; if (me) { this.audio.hush(0.7); this.ui.moment(this.pressure()); if (this.why === 'point') this.audio.say(this.spoken(s, ends)); else if (m.serve.second) this.audio.say('Second service'); }
  }
  result0() { const r = this.match.result; return !!(r && r.happened && r.happened.includes('ends')); }
  spoken(s, ends) { const h = this.last.happened, w = this.names[this.last.who]; if (h.includes('set')) return `Game and set, ${w}.`; if (h.includes('game')) return `Game, ${w}.${s.tiebreak ? ' Tie-break.' : s.games[0] === s.games[1] ? ` ${s.games[0]} games all.` : ` ${w === this.names[s.games[0] > s.games[1] ? 0 : 1] ? w : this.names[s.games[0] > s.games[1] ? 0 : 1]} leads, ${Math.max(...s.games)} ${Math.max(...s.games) === 1 ? 'game' : 'games'} to ${Math.min(...s.games) || 'love'}.`}`; return s.spoken(this.names); }
  pressure() { const s = this.match.score; for (const who of [0, 1]) { const k = s.pointFor(who); if (k === 'match') return ['Match point', who]; if (k === 'set') return ['Set point', who]; } const r = 1 - s.server; return s.pointFor(r) === 'game' && !s.tiebreak ? ['Break point', r] : null; }

  beginReplay(e) { this.state = 'replay'; this.t = 0; const len = Math.min(5.2, this.replay.clock - this.replay.start, 1.4 + e.rally * 1.3); this.rt = this.replay.clock - Math.max(1.6, len) - 0.9; this.rend = this.replay.clock - 0.35; this.cam.cut('replay', { kind: e.reason === 'ace' ? 1 : Math.floor(Math.random() * 3), who: e.who, side: Math.random() < 0.5 ? 1 : -1 }); this.ui.replay(true); this.ui.call('', ''); this.ball.cut(); }
  playReplay(dt) {
    const near = this.rend - this.rt < 1.6, rate = this.store.reduced ? 0.8 : near ? 0.38 : 0.85, w = { x: 0, y: 0, z: 0 }; this.rt += dt * rate; const old = this.ballPos.clone(), on = this.replay.show(this.rt, this.ballPos, w, this.bodies); for (const b of this.bodies) b.pos.copy(b.a.root.position); this.ball.update(dt * rate, this.ballPos, w, dt ? old.distanceTo(this.ballPos) / (dt * rate) : 0, true); if (this.rt >= this.rend || !on || (this.t > 0.6 && this.press())) this.resume();
  }
  finish() { if (this.state === 'done') return; this.state = 'done'; this.input.active = false; this.input.release(); this.audio.slow(false); this.ui.call('', ''); this.ui.finish(this.outcome()); }
  outcome() {
    const m = this.match, d = this.store.data, o = { kind: this.mode, cfg: this.cfg, names: this.names, stats: m.stats, longest: m.longest, history: m.score.history, won: this.winner === 0 };
    if (this.mode === 'targets') { o.score = m.score2; o.best = o.score > d.best.targets; d.best.targets = Math.max(d.best.targets, o.score); } if (this.mode === 'rally') { o.score = this.count; o.best = o.score > d.best.rally; d.best.rally = Math.max(d.best.rally, o.score); } if (this.mode === 'lesson') d.seen.lesson = true; if (this.mode === 'match') { d.totals.matches++; if (o.won) d.totals.wins++; } return o;
  }
  pause(on) { if (!this.human || this.state === 'done' || this.state === 'idle') return false; this.paused = on; this.input.active = !on; this.input.release(); this.audio.pause(on); if (on) this.audio.quiet(); return true; }
}
export { TOSS };
