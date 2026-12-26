// Keyboard, mouse, touch and gamepad, reduced to one state per player:
//   move (x right, y forward), shot held ('drive' | 'slice' | 'lob' | null), aim (x, y) or null, golden.
import { clamp } from './math.js';

const KEYS = {
  move: { KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, 1], KeyS: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] },
  shot: { Space: 'drive', KeyJ: 'drive', KeyK: 'slice', KeyL: 'lob' }, gold: { KeyF: 1, KeyI: 1 }, // F beside the movement keys, I above the shot keys. Not Shift: that makes a click a lob
};
const typing = (e) => e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'range';

export class Input {
  constructor(canvas) {
    this.canvas = canvas; this.down = new Set(); this.state = { mx: 0, my: 0, shot: null, ax: 0, ay: 0.3, aimed: false, golden: false };
    this.active = false; this.device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys'; this.mouse = { x: 0, y: 0, at: -1e9, shot: null }; this.touch = { stick: null, shot: null, golden: false }; this.pad = { shot: null, golden: false, buttons: [], x: 0, y: 0 };
    this.onNav = () => {}; this.onPause = () => {}; this.onDevice = () => {}; this.project = null;
    addEventListener('keydown', (e) => {
      // macOS never reports letting go of a key while Cmd is down, so forget what is held.
      if (e.metaKey) this.down.clear(); if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Escape' || (e.code === 'KeyP' && (this.active || this.canResume?.()))) { if (!e.repeat) this.onPause(); e.preventDefault(); return; }
      if (this.active) { if (KEYS.move[e.code] || KEYS.shot[e.code] || KEYS.gold[e.code]) { this.use('keys'); this.down.add(e.code); e.preventDefault(); } return; }
      const m = KEYS.move[e.code]; if (m && e.code.startsWith('Arrow')) { if (this.onNav(m[0], -m[1], e)) e.preventDefault(); this.use('keys'); }
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.release()); document.addEventListener('visibilitychange', () => { if (document.hidden) this.release(); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { this.mouse.x = e.clientX; this.mouse.y = e.clientY; if (this.active && (Math.abs(e.movementX) + Math.abs(e.movementY) > 1)) this.mouse.at = performance.now(); } this.drag(e); });
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.active) return; e.preventDefault();
      if (e.pointerType === 'mouse') { this.use('mouse'); this.mouse.at = performance.now(); this.mouse.shot = e.button === 2 ? 'slice' : e.button === 1 || e.shiftKey ? 'lob' : 'drive'; return; }
      this.use('touch'); if (!this.touch.stick) { this.touch.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; this.onStick?.(this.touch.stick); }
    });
    const up = (e) => {
      if (e.pointerType === 'mouse') { this.mouse.shot = null; return; }
      if (this.touch.stick && this.touch.stick.id === e.pointerId) { this.touch.stick = null; this.onStick?.(null); }
      if (this.touch.shot && this.touch.shot.id === e.pointerId) { this.touch.shot.el.classList.remove('held'); this.touch.shot = null; }
    };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
  use(d) { if (this.device !== d) { this.device = d; this.onDevice(d); } }
  // Touch shot buttons: hold to wind up, drag to aim, let go to swing.
  bindShot(el, shot) {
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (!this.active) return; if (e.pointerType === 'mouse') { this.use('mouse'); this.mouse.shot = shot; return; } this.use('touch'); if (this.touch.shot) this.touch.shot.el.classList.remove('held'); this.touch.shot = { id: e.pointerId, shot, el, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; el.classList.add('held'); });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  bindGold(el) { el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.touch.golden = true; }); }
  drag(e) {
    for (const t of [this.touch.stick, this.touch.shot]) if (t && t.id === e.pointerId) {
      t.dx = e.clientX - t.x; t.dy = e.clientY - t.y;
      if (t === this.touch.stick) { const l = Math.hypot(t.dx, t.dy), R = 56; if (l > R) { t.x += t.dx * (1 - R / l); t.y += t.dy * (1 - R / l); t.dx *= R / l; t.dy *= R / l; } this.onStick?.(t); }
    }
  }
  release() { this.down.clear(); this.mouse.shot = null; if (this.touch.shot) this.touch.shot.el.classList.remove('held'); this.touch.stick = this.touch.shot = null; this.touch.golden = false; this.onStick?.(null); }

  pollPad(dt) {
    const p = (navigator.getGamepads ? [...navigator.getGamepads()] : []).find((g) => g && g.connected && g.mapping === 'standard') || null, was = this.pad.buttons; this.pad.shot = null; this.pad.x = this.pad.y = 0; this.pad.golden = false;
    if (!p) { this.pad.buttons = []; return; }
    const b = p.buttons.map((q) => q.pressed), hit = (i) => b[i] && !was[i], dead = (v) => (Math.abs(v) < 0.22 ? 0 : (v - Math.sign(v) * 0.22) / 0.78); let x = dead(p.axes[0] || 0), y = -dead(p.axes[1] || 0); if (b[14]) x = -1; if (b[15]) x = 1; if (b[12]) y = 1; if (b[13]) y = -1;
    if (b.some(Boolean) || Math.abs(x) + Math.abs(y) > 0.3) this.use('pad');
    if (this.active) { this.pad.x = x; this.pad.y = y; this.pad.shot = b[0] ? 'drive' : b[1] || b[2] ? 'slice' : b[3] ? 'lob' : null; this.pad.golden = hit(5) || hit(7); }
    else {
      const dir = Math.abs(x) > 0.55 ? [Math.sign(x), 0] : Math.abs(y) > 0.55 ? [0, -Math.sign(y)] : null; this.padWait = (this.padWait || 0) - dt;
      if (!dir) this.padWait = 0; else if (this.padWait <= 0) { this.onNav(dir[0], dir[1], null); this.padWait = this.padFirst ? 0.14 : 0.34; this.padFirst = true; } if (!dir) this.padFirst = false;
      if (hit(0)) this.onPress?.(); if (hit(1)) this.onBack?.();
    }
    if (hit(9)) this.onPause(); this.pad.buttons = b;
  }

  read(dt) {
    this.pollPad(dt); const s = this.state; let x = 0, y = 0, shot = null; if (!this.active) { s.mx = s.my = 0; s.shot = null; s.golden = false; return s; }
    for (const c of this.down) { const m = KEYS.move[c]; if (m) { x += m[0]; y += m[1]; } shot = KEYS.shot[c] || shot; }
    s.golden = this.pad.golden || this.touch.golden || [...this.down].some((c) => KEYS.gold[c]); this.touch.golden = false;
    const t = this.touch.stick; if (t) { const l = Math.hypot(t.dx, t.dy); if (l > 9) { x += t.dx / 46; y -= t.dy / 46; } } x += this.pad.x; y += this.pad.y; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    s.mx = x; s.my = y; s.shot = shot || this.mouse.shot || (this.touch.shot && this.touch.shot.shot) || this.pad.shot;
    // Aim: a dragged button, the mouse on the far court, or the way the stick points.
    const a = this.touch.shot, fresh = performance.now() - this.mouse.at < 4000 || this.mouse.shot; s.aimed = true;
    if (a) { s.ax = clamp(a.dx / 62, -1, 1); s.ay = clamp(0.3 - a.dy / 58, -1, 1); }
    else if (fresh && this.project && !shot && !this.pad.shot) { const q = this.project(this.mouse.x, this.mouse.y); s.ax = q.ax; s.ay = q.ay; }
    else { s.ax += (clamp(x * 1.15, -1, 1) - s.ax) * Math.min(1, dt * 14); s.ay += ((y > 0.35 ? 0.95 : y < -0.35 ? -1 : 0.3) - s.ay) * Math.min(1, dt * 14); s.aimed = Math.abs(x) + Math.abs(y) > 0.1 || !!s.shot; }
    return s;
  }
}
