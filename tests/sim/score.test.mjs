import test from 'node:test';
import assert from 'node:assert/strict';
import { Score } from '../../src/sim/score.js';
const win = (s, seq) => { let last; for (const c of seq) last = s.point(+c); return last; };
const games = (s, w, n) => { for (let i = 0; i < n; i++) win(s, String(w).repeat(4)); };

test('points run love, fifteen, thirty, forty, game', () => {
  const s = new Score('set');
  assert.equal(s.label(0), '0'); s.point(0); assert.equal(s.label(0), '15'); s.point(0); assert.equal(s.label(0), '30'); s.point(0); assert.equal(s.label(0), '40');
  assert.equal(s.spoken(['A', 'B']), 'Forty, love');
  assert.equal(s.pointFor(0), 'game');
  assert.ok(s.point(0).includes('game')); assert.deepEqual(s.games, [1, 0]); assert.deepEqual(s.points, [0, 0]);
});
test('deuce needs two clear points, and advantage can be lost', () => {
  const s = new Score('set'); win(s, '000111');
  assert.equal(s.spoken(['A', 'B']), 'Deuce'); s.point(1); assert.equal(s.label(1), 'Ad'); assert.equal(s.label(0), ''); assert.equal(s.spoken(['A', 'B']), 'Advantage B');
  s.point(0); assert.equal(s.spoken(['A', 'B']), 'Deuce'); win(s, '0'); assert.deepEqual(s.games, [0, 0]); win(s, '0'); assert.deepEqual(s.games, [1, 0]);
});
test('short sets settle deuce with one point', () => { const s = new Score('short'); win(s, '000111'); assert.equal(s.pointFor(1), 'game'); assert.ok(s.point(1).includes('game')); });
test('serve alternates each game and the score is read server first', () => {
  const s = new Score('set', 0); games(s, 0, 1); assert.equal(s.server, 1); s.point(0); assert.equal(s.spoken(['A', 'B']), 'Love, fifteen'); win(s, '000'); assert.equal(s.server, 0);
});
test('a set needs six games and a lead of two', () => {
  const s = new Score('set'); games(s, 0, 5); games(s, 1, 5); games(s, 0, 1); assert.equal(s.winner, -1); assert.deepEqual(s.games, [6, 5]); games(s, 0, 1); assert.equal(s.winner, 0); assert.deepEqual(s.history, [[7, 5, null]]);
});
test('six all goes to a tie-break with its own serve order and ends', () => {
  const s = new Score('match', 0);
  for (let i = 0; i < 5; i++) { games(s, 0, 1); games(s, 1, 1); } games(s, 0, 1); games(s, 1, 1);
  assert.ok(s.tiebreak); assert.equal(s.server, 0);
  const servers = [s.server]; for (const c of '01010') { s.point(+c); servers.push(s.server); } assert.deepEqual(servers, [0, 1, 1, 0, 0, 1]);
  assert.ok(s.point(1).includes('ends')); // six points played
  win(s, '000'); assert.deepEqual(s.points, [6, 3]); win(s, '111'); assert.deepEqual(s.points, [6, 6]); assert.equal(s.pointFor(0), null);
  s.point(0); assert.equal(s.pointFor(0), 'set'); const e = s.point(0); assert.ok(e.includes('set') && e.includes('ends')); assert.deepEqual(s.history, [[7, 6, 6]]);
  assert.equal(s.server, 1, 'the next set opens with the receiver of the first tie-break point'); assert.equal(s.tiebreak, false);
});
test('ends change after odd games only', () => {
  const s = new Score('set'); const ends = [];
  for (let g = 0; g < 8; g++) { const e = win(s, String(g % 2).repeat(4)); ends.push(e.includes('ends')); }
  assert.deepEqual(ends, [true, false, true, false, true, false, true, false]);
});
test('best of three stops at two sets', () => { const s = new Score('match'); games(s, 0, 6); assert.equal(s.winner, -1); games(s, 1, 6); games(s, 0, 5); assert.equal(s.pointFor(0), null); win(s, '000'); assert.equal(s.pointFor(0), 'match'); assert.ok(s.point(0).includes('match')); assert.equal(s.winner, 0); assert.deepEqual(s.point(1), []); });
test('a golden set is a set without losing a point', () => {
  const s = new Score('short'); win(s, '00000000000'); assert.ok(s.point(0).includes('golden'));
  const t = new Score('short'); win(t, '100000000000'); assert.ok(!t.point(0).includes('golden'));
});
