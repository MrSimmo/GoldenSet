// Puts a venue together and keeps it alive.
import * as THREE from 'three/webgpu';
import { Rng } from '../core/math.js';
import { fx } from '../core/gfx.js';
import { SURFACES } from '../sim/court.js';
import { Lawn, Marks, Net, courtMaterial } from './court.js';
import { Sky } from './sky.js';
import { buildArena } from './arena.js';
import { SCENERY } from './scenery.js';
import { VENUES } from './venues.js';
import { leafSun } from './nature.js';
import { mood } from './crowd.js';
import { makeSun, skyLight } from './light.js';

const lin = (hex) => { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); };
export class World {
  constructor(gfx) { this.gfx = gfx; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(38, 1, 0.12, 1600); this.stage = new THREE.Group(); this.players = new THREE.Group(); this.scene.add(this.players); this.cheer = 0; this.clap = 0; }

  load(id) {
    const v = (this.venue = VENUES[id]), tier = this.gfx.tier, rng = new Rng(id.length * 101 + 7), s = this.scene; this.unload();
    this.sky = new Sky(); this.sky.apply(v.sky); s.add(this.sky.mesh); s.fogNode = this.sky.fog;
    this.env = skyLight(this.gfx, this.sky, v.light.ground); s.environment = this.env.texture; s.environmentIntensity = v.light.ambient; s.add(this.sky.mesh);
    this.sun = makeSun(this.gfx, { dir: v.light.dir || v.sky.sun, color: v.light.color, intensity: v.light.intensity, softness: v.light.softness }); this.sunDir = new THREE.Vector3(...v.sky.sun).normalize(); this.sunSide = Math.sign((v.light.dir || v.sky.sun)[0]) || 1; this.stage.add(this.sun, this.sun.target);
    for (const f of v.light.fills || []) { const d = new THREE.DirectionalLight(f.color, f.intensity); d.position.set(...f.dir).multiplyScalar(50); this.stage.add(d); }
    leafSun.dir.value.copy(this.sunDir); leafSun.col.value.copy(lin(v.light.color)).multiplyScalar(v.light.intensity * 0.22);
    const kind = SURFACES[v.surface].id, cm = courtMaterial(kind, v.court, tier), court = new THREE.Mesh(new THREE.PlaneGeometry(19.4, 37.4).rotateX(-Math.PI / 2), cm); court.receiveShadow = true; this.stage.add(court); this.court = court; if (cm.userData.reflector) { court.add(cm.userData.reflector.target); }
    this.lawn = kind === 'grass' && tier.grass ? new Lawn(v.court, tier) : null; if (this.lawn) this.stage.add(this.lawn.mesh); this.net = new Net(v.net); this.stage.add(this.net.group); this.marks = new Marks(kind, tier); this.stage.add(this.marks.mesh);
    this.arena = buildArena({ v, tier, rng }); this.stage.add(this.arena); this.scenery = SCENERY[v.scenery]({ sky: this.sky, tier, rng, world: this }); this.stage.add(this.scenery); s.add(this.stage);
    const g = v.grade; fx.exposure.value = g.exposure; fx.saturation.value = g.saturation; fx.contrast.value = g.contrast; fx.warm.value.set(...g.warm); fx.cool.value.set(...g.cool); fx.bloom.value = g.bloom; fx.shaft.value.set(...(g.shaft || [0, 0, 0])); fx.occlusion.value.set(...(g.occlusion || [0.24, 0.24, 0.30]));
    this.noShaft = !g.shaft; this.stage.traverse((o) => { o.updateMatrix(); if (o !== this.stage && !o.userData.moves && !o.isLight) o.matrixAutoUpdate = false; });
  }
  unload() {
    if (!this.sky) return; this.scene.remove(this.sky.mesh); this.sky.mesh.geometry.dispose(); this.sky.mesh.material.dispose();
    const r = this.court.material.userData.reflector; if (r) r.reflector.dispose(); this.arena.userData.dispose(); this.stage.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } if (o.isLight && o.shadow) o.shadow.dispose(); }); this.stage.clear(); this.env.dispose(); if (this.arena.userData.signs) this.arena.userData.signs.dispose();
  }
  setScore(d) { this.arena.userData.score(d); }
  excite(cheer, clap = cheer) { this.wantCheer = cheer; this.wantClap = clap; }
  update(dt, ball) {
    if (this.lawn) this.lawn.update(this.camera, (this._look ||= new THREE.Vector3())); this.net.update(dt); this.marks.now.value += dt; mood.ball.value.lerp(ball, 1 - Math.exp(-9 * dt));
    this.wantCheer = Math.max(0, (this.wantCheer || 0) - dt * 0.30); this.wantClap = Math.max(0, (this.wantClap || 0) - dt * 0.24); this.cheer += (Math.min(1, this.wantCheer) - this.cheer) * (1 - Math.exp(-4 * dt)); this.clap += (Math.min(1, this.wantClap) - this.clap) * (1 - Math.exp(-5 * dt)); mood.cheer.value = this.cheer; mood.clap.value = this.clap;
    this.gfx.aimSun(this.sunDir); if (this.noShaft) fx.sun.value.z = 0;
    if (this.scenery.userData.update) this.scenery.userData.update(dt);
  }
}
