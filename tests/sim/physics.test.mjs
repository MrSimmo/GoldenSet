import test from 'node:test';
import assert from 'node:assert/strict';
import { makeBall, Path, speedOf, stepBall } from '../../src/sim/ball.js';
import { COURT, STEP, SURFACES, inBox, inSingles, netHeight } from '../../src/sim/court.js';
import { SHOTS, aimPoint, aimServe, shotParams, solveShot } from '../../src/sim/shots.js';

const hit = (shot, power, from, to, surface = 'hard') => { const v = solveShot(from, to, shotParams(shot, power)); return { v, path: new Path().run(Object.assign(makeBall(), v, from), SURFACES[surface], 0) }; };
const base = { x: 1, y: 1, z: 12 }, deep = { x: -2, z: -9.5 };
const apex = (p) => { let h = 0; for (let i = p.bounce.tick; i < p.n; i++) h = Math.max(h, p.d[i * 4 + 1]); return h; };

test('every shot lands where it was aimed and clears the net', () => {
  for (const shot of Object.keys(SHOTS)) for (const power of [0, 0.5, 1]) {
    const serve = shot.startsWith('serve'), short = shot.startsWith('drop');
    const from = serve ? { x: 0.5, y: 2.72, z: 11.7 } : shot === 'smash' ? { x: 1, y: 2.6, z: 5 } : shot.includes('volley') ? { x: 1, y: 1.2, z: 3 } : base;
    const to = serve ? { x: -2, z: -5.9 } : short ? { x: -2, z: -2.4 } : deep, { path } = hit(shot, power, from, to);
    assert.equal(path.net, null, shot + ' touches the net');
    assert.ok(Math.hypot(path.bounce.x - to.x, path.bounce.z - to.z) < 0.45, `${shot} at ${power} landed ${JSON.stringify(path.bounce)}`);
  }
});
test('topspin dips, backspin floats', () => {
  const y = (spin) => { const b = Object.assign(makeBall(), { y: 1, z: 12, vz: -25, vy: 3, wx: -spin }); for (let t = 0; t < 0.5; t += STEP) stepBall(b, SURFACES.hard); return b.y; };
  assert.ok(y(300) < y(0) - 0.3); assert.ok(y(-300) > y(0) + 0.3);
});
test('the shots fly differently', () => {
  const T = (s, p, from = base, to = deep) => hit(s, p, from, to).v.T;
  assert.ok(T('flat', 1) < T('drive', 1)); assert.ok(T('drive', 1) < T('slice', 1)); assert.ok(T('slice', 1) < T('lob', 1));
  assert.ok(apex(hit('lob', 0.5, base, deep).path) > 2.4, 'lobs bounce over the head');
  assert.ok(apex(hit('slice', 1, base, deep).path) < apex(hit('drive', 0.3, base, deep).path), 'slices stay low');
});
test('clay sits up, grass skids', () => {
  const [h, c, g] = ['hard', 'clay', 'grass'].map((s) => hit('drive', 0.7, base, deep, s).path);
  assert.ok(apex(c) > apex(h) && apex(h) > apex(g));
  const after = (s) => { const b = Object.assign(makeBall(), { y: 0.5, vz: -25, vy: -4 }); while (stepBall(b, SURFACES[s]) !== 'bounce'); return -b.vz; };
  assert.ok(after('clay') < after('hard') && after('hard') < after('grass'), 'grass keeps the most pace');
});
test('a bounce never adds energy, and balls come to rest', () => {
  for (const s of Object.values(SURFACES)) {
    const b = Object.assign(makeBall(), { y: 2, vz: -8, vx: 3, wx: 200 }); let last = 1e9;
    for (let i = 0; i < 120 * 14; i++) { stepBall(b, s); const e = 0.5 * speedOf(b) ** 2 + 9.81 * b.y + 0.5 * 0.55 * 0.033 ** 2 * (b.wx ** 2 + b.wy ** 2 + b.wz ** 2); assert.ok(e <= last + 0.05, s.id + ' gained energy'); last = e; assert.ok(b.y > 0 && Number.isFinite(b.x)); }
    assert.ok(speedOf(b) < 0.3, `${s.id} still rolling at ${speedOf(b)}`);
  }
});
test('the net stops low balls and the tape lets grazing ones through', () => {
  const at = (y) => { const b = Object.assign(makeBall(), { y, z: 0.1, vz: -20 }); let h = null; for (let i = 0; i < 5 && !h; i++) h = stepBall(b, SURFACES.hard); return [h, b.z]; };
  assert.equal(at(0.5)[0], 'net'); assert.ok(at(0.5)[1] > 0); assert.equal(at(netHeight(0))[0], 'cord'); assert.ok(at(netHeight(0))[1] < 0); assert.equal(at(1.2)[0], null);
});
test('lines are in', () => {
  assert.ok(inSingles(COURT.W, 5)); assert.ok(inSingles(COURT.W + 0.03, 5)); assert.ok(!inSingles(COURT.W + 0.05, 5)); assert.ok(inSingles(0, -COURT.L));
  assert.ok(inBox(-1, -6.4, -1, -1)); assert.ok(!inBox(1, -6, -1, -1)); assert.ok(!inBox(-1, -6.6, -1, -1)); assert.ok(!inBox(-1, 6, -1, -1));
});
test('aim is seen from the hitter, on both ends', () => {
  assert.ok(aimPoint('drive', 1, 0, -1, 1).x > 0); assert.ok(aimPoint('drive', 1, 0, 1, -1).x < 0);
  for (const sx of [-1, 1]) for (const right of [-1, 1]) for (const ax of [-1, 0, 1]) { const p = aimServe(ax, 0, -right, sx, right); assert.ok(inBox(p.x, p.z, -right, sx)); }
  assert.ok(Math.abs(aimServe(1, 0, -1, 1, 1).x) > Math.abs(aimServe(-1, 0, -1, 1, 1).x));
});
