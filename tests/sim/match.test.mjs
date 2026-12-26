import test from 'node:test';
import assert from 'node:assert/strict';
import { Match } from '../../src/sim/match.js';
import { Brain } from '../../src/sim/ai.js';
import { ROSTER, byId } from '../../src/sim/roster.js';
import { Rng } from '../../src/core/math.js';
import { gradeOf } from '../../src/sim/player.js';
import { league, playMatch } from '../../tools/simulate.mjs';

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const brain = (id, seed) => new Brain(byId(id).skill, byId(id).style, new Rng(seed));

test('stronger players win and rallies are a sensible length on every surface', { concurrency: true }, async () => {
  const runs = await Promise.all(['hard', 'clay', 'grass', 'night'].map((s) => league(4, s, 2)));
  const wins = ROSTER.map((_, i) => runs.reduce((a, r) => a + r.wins[i], 0)), total = 4 * 4 * 7;
  assert.ok(wins[7] / total > 0.85, 'the number one is beatable too often: ' + wins);
  assert.ok(wins[0] / total < 0.2, 'the first opponent is too strong: ' + wins);
  assert.ok(wins[0] + wins[1] < wins[3] + wins[4] && wins[3] + wins[4] < wins[6] + wins[7], 'ladder out of order: ' + wins);
  for (const r of runs) {
    assert.ok(mean(r.eq) > 3 && mean(r.eq) < 12, 'rally mean ' + mean(r.eq));
    assert.ok(r.fi / r.ft > 0.5 && r.fi / r.ft < 0.85, 'first serves in ' + r.fi / r.ft);
    for (const shot of ['drive', 'flat', 'slice', 'lob', 'drop', 'volley', 'smash', 'serveFlat', 'serveSlice', 'serveKick']) assert.ok(r.shots[shot] > 0, shot + ' never played');
    for (const why of ['winner', 'out', 'net', 'ace', 'double']) assert.ok(r.reasons[why] > 0, why + ' never ended a point');
  }
});
test('the same seed gives the same match', () => {
  const a = playMatch(ROSTER[2], ROSTER[5], { seed: 9 }), b = playMatch(ROSTER[2], ROSTER[5], { seed: 9 });
  assert.deepEqual(a.log, b.log); assert.deepEqual(a.match.score, b.match.score);
});
test('styles differ: the net rusher volleys, the lefty slices', () => {
  const shots = (id) => { const o = {}; for (let s = 1; s < 9; s++) { const m = new Match({ format: 'short', seed: s, players: [byId(id), byId('priya')], controllers: [brain(id, s), brain('priya', s + 50)] }); m.startPoint(); for (let i = 0; i < 2e5; i++) { m.step(); for (const e of m.drain()) if (e.type === 'hit' && e.who === 0) { o[e.shot] = (o[e.shot] || 0) + 1; o.n = (o.n || 0) + 1; } if (m.phase === 'over' && !m.next()) break; } } return o; };
  const luca = shots('luca'), yuki = shots('yuki'), ada = shots('ada');
  assert.ok((luca.volley || 0) / luca.n > 2 * ((ada.volley || 0) / ada.n)); assert.ok(yuki.slice / yuki.n > 1.5 * (ada.slice || 0) / ada.n);
});
test('timing grades', () => {
  assert.equal(gradeOf(0.03, 0.05), 'perfect'); assert.equal(gradeOf(-0.1, 0.05), 'good'); assert.equal(gradeOf(-0.2, 0.05), 'early'); assert.equal(gradeOf(0.2, 0.05), 'late'); assert.equal(gradeOf(-0.6, 0.05), 'steady');
});

// A scripted player who runs to the ball like the AI but releases with a fixed timing error.
function timed(err) {
  const b = brain('priya', 3), base = b.update.bind(b);
  b.update = (m, p) => { b.err = err; base(m, p); b.err = err; };
  return b;
}
test('good timing gives more pace and accuracy than poor timing', () => {
  const run = (err) => { const out = { kmh: [], bad: 0, n: 0 }; for (let s = 1; s < 7; s++) { const m = new Match({ format: 'short', seed: s, players: [byId('priya'), byId('priya')], controllers: [timed(err), brain('priya', s + 9)] }); m.startPoint(); for (let i = 0; i < 2e5; i++) { m.step(); for (const e of m.drain()) { if (e.type === 'hit' && e.who === 0 && (e.shot === 'drive' || e.shot === 'flat')) { out.kmh.push(e.kmh); out.n++; } if (e.type === 'point' && e.who === 1 && (e.reason === 'out' || e.reason === 'net')) out.bad++; } if (m.phase === 'over' && !m.next()) break; } } return { kmh: mean(out.kmh), miss: out.bad / out.n }; };
  const good = run(0), poor = run(-0.2);
  assert.ok(good.kmh > poor.kmh * 1.1, `${good.kmh} v ${poor.kmh}`); assert.ok(good.miss < poor.miss * 0.6, `${good.miss} v ${poor.miss}`);
});
test('a player who never presses anything loses, and the match still ends', () => {
  const idle = { update() {} }, m = new Match({ format: 'tiebreak', seed: 2, players: [byId('mika'), byId('mika')], controllers: [idle, brain('mika', 4)], firstServer: 1 });
  m.startPoint(); let guard = 0; while (guard++ < 1e5 && !(m.phase === 'ready' && m.serve.by === 0)) { m.step(); if (m.phase === 'over') m.next(); }
  assert.equal(m.serve.by, 0); assert.equal(m.score.points[1], 1); assert.equal(m.phase, 'ready', 'an idle server is waited for, not punished');
});
test('mashing every button every step breaks nothing', () => {
  const r = new Rng(5), mash = { update(m, p) { p.cmd.shot = r.pick(['drive', 'slice', 'lob', null, null]); p.cmd.ax = r.range(-3, 3); p.cmd.ay = r.range(-3, 3); p.cmd.mx = r.range(-1, 1); p.cmd.mz = r.range(-1, 1); p.cmd.golden = r.chance(0.1); } };
  const m = new Match({ format: 'short', seed: 3, players: [byId('mika'), byId('ines')], controllers: [mash, mash] }); m.startPoint();
  let i = 0; for (; i < 3e6; i++) { m.step(); assert.ok(Number.isFinite(m.ball.x + m.ball.y + m.players[0].x + m.players[1].z)); if (m.phase === 'over' && !m.next()) break; }
  assert.ok(m.score.winner >= 0);
});
test('lets replay the serve without costing a point', () => {
  let lets = 0;
  for (let s = 1; s < 60 && lets < 2; s++) { const m = new Match({ format: 'short', seed: s, surface: 'hard', players: [byId('ada'), byId('mika')], controllers: [brain('ada', s), brain('mika', s)] }); m.startPoint(); for (let i = 0; i < 3e5; i++) { m.step(); if (m.drain().some((e) => e.type === 'let')) { lets++; const before = [...m.score.points], second = m.serve.second; m.next(); assert.deepEqual(m.score.points, before); assert.equal(m.serve.second, second); } else if (m.phase === 'over' && !m.next()) break; } }
  assert.ok(lets >= 2, 'no lets seen');
});
