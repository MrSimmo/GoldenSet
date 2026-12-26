// Joins a simulated player to what is seen of them.
import * as THREE from 'three/webgpu';
import { lerp } from '../core/math.js';
import { STEP } from '../sim/court.js';
import { contactHeight } from '../sim/match.js';
import { Animator } from '../athlete/animator.js';
import { buildAthlete, paint } from '../athlete/model.js';
import { buildRacket } from '../athlete/racket.js';
import { strokeFor } from '../athlete/strokes.js';

export class Body {
  static async make(spec, kit, detail) { const a = await buildAthlete(spec.id, kit, detail), b = new Body(); b.spec = spec; b.racket = buildRacket({ frame: kit.racket[0], accent: kit.racket[1] }); b.anim = new Animator(a, b.racket, { left: spec.left }); b.a = a; b.prev = { x: 0, z: 0 }; b.pos = new THREE.Vector3(); b.state = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0 }; b.cur = null; a.mesh.castShadow = true; return b; }
  dress(kit) { paint(this.a.material, this.spec.id, kit); const u = this.racket.userData.u; u.frame.value.set(kit.racket[0]); u.accent.value.set(kit.racket[1]); }
  light(dir, color) { const u = this.a.material.userData.u; u.sunDir.value.copy(dir); u.sunCol.value.copy(color); }
  reset(p, flip) { this.prev.x = p.x; this.prev.z = p.z; this.anim.place(p.x * flip, p.z * flip, this.yaw(p, flip)); this.cur = null; }
  yaw(p, flip) { return p.side * flip > 0 ? 0 : Math.PI; }

  // tick: simulation time with the fraction of the step still to come. watch: where the eyes go.
  update(dt, m, p, tick, alpha, flip, watch) {
    const s = this.state; s.x = lerp(this.prev.x, p.x, alpha) * flip; s.z = lerp(this.prev.z, p.z, alpha) * flip; s.vx = p.vx * flip; s.vz = p.vz * flip; s.yaw = this.yaw(p, flip); this.pos.set(s.x, 0, s.z);
    let k = null;
    if (m.phase === 'toss' && m.serve.by === p.i) k = this.stroke(m.contactTick, 'serve', (p.x + p.right * p.hand * 0.16) * flip, contactHeight(p), (p.z - p.side * 0.42) * flip, tick);
    else if (p.plan && (p.plan.tick - tick) * STEP < 0.95) { const c = p.plan; k = this.stroke(c.tick, strokeFor(c.stroke, p.want, c.bounces === 0), c.x * flip, c.y, c.z * flip, tick); }
    else if (p.lastStroke && p.hitTick === p.lastStroke.tick && (tick - p.lastStroke.tick) * STEP < 0.75) { const l = p.lastStroke; k = this.stroke(l.tick, strokeFor(l.stroke, l.shot, l.volley), l.x * flip, l.y, l.z * flip, tick); }
    this.anim.update(dt, s, k, watch);
  }
  // Once a swing has begun it keeps its name, even if the shot changes at the last moment.
  stroke(id, name, x, y, z, tick) { if (!this.cur || this.cur.id !== id) this.cur = { id, name, tc: 0, at: [0, 0, 0] }; const c = this.cur; c.tc = (id - tick) * STEP; if (c.tc > 0.35) c.name = name; c.at[0] = x; c.at[1] = y; c.at[2] = z; return c; }
  dispose() { this.a.mesh.geometry.dispose(); this.a.material.dispose(); this.a.mesh.skeleton.dispose(); for (const m of this.racket.children) m.material.dispose(); this.a.root.removeFromParent(); }
}
