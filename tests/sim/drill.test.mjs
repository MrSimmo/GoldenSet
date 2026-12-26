import test from 'node:test';
import assert from 'node:assert/strict';
import { Drill, LESSON } from '../../src/sim/drill.js';
import { Human } from '../../src/game/human.js';
import { byId } from '../../src/sim/roster.js';

// Holds the shot button as each ball comes and lets go on time, aiming where asked.
const input = { mx: 0, my: 0, shot: null, ax: 0, ay: 0.3, golden: false };
function run(kind, steer, seconds) {
  const h = new Human(input), idle = { update() {} }, d = new Drill({ kind, surface: 'hard', seed: 4, players: [byId('priya'), byId('mika')], controllers: [h, idle] }), seen = []; d.startPoint(); let over = 0;
  for (let i = 0; i < seconds * 120 && d.phase !== 'idle'; i++) {
    const p = d.players[0]; steer(d, p); if (d.phase === 'ready') input.shot = d.tick - d.phaseTick > 60 ? 'drive' : null; else if (d.phase === 'toss') { if (d.tick >= d.contactTick - 12) input.shot = null; } else if (p.plan) { if (d.tick >= p.plan.tick - 12) input.shot = null; } else input.shot = d.incoming(p) ? (d.lesson && d.lesson.shot) || 'drive' : null;
    d.step(); seen.push(...d.drain()); if (d.phase === 'over' && ++over > 40) { over = 0; d.next(); }
  }
  return { d, seen };
}
test('a steady player scores on the targets drill, which ends after a minute', () => {
  const { d, seen } = run('targets', (q) => { const t = q.targets.find((k) => k.z < -6.4); if (t) { input.ax = t.x / 3.72; input.ay = ((-t.z - 6.4) / 4.65) * 2 - 1; } }, 90);
  assert.ok(d.score2 >= 300, 'scored ' + d.score2); assert.ok(seen.some((e) => e.type === 'done')); assert.ok(d.left <= 0); assert.ok(d.feeds > 8, 'feeds ' + d.feeds);
});
test('the lesson can be finished step by step', () => {
  const { d, seen } = run('lesson', (q) => { input.ax = q.lesson && q.lesson.side ? 0.85 : 0; input.ay = 0.3; }, 240);
  assert.ok(seen.some((e) => e.type === 'done'), 'stuck at step ' + d.stepIndex); assert.equal(d.stepIndex, LESSON.length);
});
