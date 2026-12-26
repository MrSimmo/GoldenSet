// Plays computer matches without graphics and prints what happened. Used to tune the AI.
//   node tools/simulate.mjs [matches per pairing] [surface,surface…]
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { Match } from '../src/sim/match.js';
import { Brain } from '../src/sim/ai.js';
import { ROSTER } from '../src/sim/roster.js';
import { Rng } from '../src/core/math.js';

export function playMatch(a, b, { surface = 'hard', format = 'short', seed = 1, maxPoints = 400, pace = 1 } = {}) {
  const m = new Match({ surface, format, seed, pace, players: [a, b], controllers: [new Brain(a.skill, a.style, new Rng(seed * 7 + 1)), new Brain(b.skill, b.style, new Rng(seed * 13 + 5))], firstServer: seed % 2 });
  const log = { rallies: [], reasons: {}, shots: {}, grades: {}, ticks: 0, faults: 0, lets: 0 };
  m.startPoint();
  for (let guard = 0; guard < 120 * 60 * 60 && log.rallies.length < maxPoints; guard++) {
    m.step();
    for (const e of m.drain()) {
      if (e.type === 'hit') { log.shots[e.shot] = (log.shots[e.shot] || 0) + 1; log.grades[e.grade] = (log.grades[e.grade] || 0) + 1; }
      if (e.type === 'fault') log.faults++;
      if (e.type === 'let') log.lets++;
      if (e.type === 'point') { log.rallies.push(e.rally); log.reasons[e.reason] = (log.reasons[e.reason] || 0) + 1; }
    }
    if (m.phase === 'over' && !m.next()) break;
  }
  log.ticks = m.tick;
  return { match: m, log };
}

// One worker per share of the pairings: matches do not depend on each other.
function share(n, surface, part, parts) {
  const wins = ROSTER.map(() => 0), all = { r: [], eq: [], reasons: {}, shots: {}, grades: {}, s: 0, m: 0, faults: 0, lets: 0, fi: 0, ft: 0, wins };
  let job = 0;
  for (let i = 0; i < ROSTER.length; i++) for (let j = i + 1; j < ROSTER.length; j++) for (let k = 0; k < n; k++) {
    if (job++ % parts !== part) continue;
    const { match, log } = playMatch(ROSTER[i], ROSTER[j], { surface, seed: i * 100 + j * 10 + k + 1 });
    wins[match.score.winner === 0 ? i : j]++;
    if (j === i + 1) all.eq.push(...log.rallies);
    all.r.push(...log.rallies); all.s += log.ticks / 120; all.m++; all.faults += log.faults; all.lets += log.lets;
    for (const s of match.stats) { all.fi += s.firstIn; all.ft += s.firstTotal; }
    for (const key of ['reasons', 'shots', 'grades']) for (const [a, b] of Object.entries(log[key])) all[key][a] = (all[key][a] || 0) + b;
  }
  return all;
}
const add = (a, b) => {
  for (const k in b) if (Array.isArray(b[k])) { if (k === 'wins') b[k].forEach((v, i) => { a.wins[i] += v; }); else a[k].push(...b[k]); } else if (typeof b[k] === 'object') for (const q in b[k]) a[k][q] = (a[k][q] || 0) + b[k][q]; else a[k] += b[k];
  return a;
};
export async function league(n, surface, parts = Math.max(1, Math.min(8, availableParallelism() - 3))) {
  const done = await Promise.all(Array.from({ length: parts }, (_, part) => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { league: [n, surface, part, parts] } }); w.on('message', ok); w.on('error', no); })));
  return done.reduce(add);
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

if (!isMainThread && workerData && workerData.league) parentPort.postMessage(share(...workerData.league));
else if (process.argv[1] && import.meta.url.endsWith('/' + process.argv[1].split('/').pop())) {
  const n = +(process.argv[2] || 6);
  const pct = (o) => { const t = Object.values(o).reduce((a, b) => a + b, 0); return Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${((v / t) * 100).toFixed(1)}%`).join(', '); };
  for (const surface of (process.argv[3] || 'hard').split(',')) {
    const a = await league(n, surface);
    console.log(`${surface}: ${a.m} matches, mean ${(a.s / a.m / 60).toFixed(1)} min | wins`, ROSTER.map((p, i) => `${p.name} ${a.wins[i]}/${n * 7}`).join('  '));
    console.log(`  rally mean ${mean(a.r).toFixed(2)}, neighbours ${mean(a.eq).toFixed(2)}, longest ${Math.max(...a.r)}, first serve in ${((a.fi / a.ft) * 100).toFixed(0)}%, lets ${a.lets}`);
    console.log('  points:', pct(a.reasons)); console.log('  shots:', pct(a.shots)); console.log('  grades:', pct(a.grades));
  }
}
