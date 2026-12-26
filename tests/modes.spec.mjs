import { test, expect } from '@playwright/test';
import { SEEN, clean, open } from './helpers.mjs';

test('winning a tour round moves on, and the title brings a kit', async ({ page }) => {
  const errors = await open(page, '', { save: { ...SEEN, tour: { stage: 0, round: 1, season: 0, titles: [] } } });
  const play = () => page.evaluate(async () => { goldenSet.ui.act.goTour(); await T.onCourt(); await T.bot(1); goldenSet.game.match.controllers[1].k = 0; await T.ff(() => goldenSet.ui.screen === 'results', 90000); return { tour: goldenSet.store.data.tour, text: document.querySelector('#screen').innerText }; });
  const semi = await play(); expect(semi.tour).toMatchObject({ stage: 0, round: 2 }); expect(semi.text).toContain('Through to the final');
  await page.click('[data-act=goTourMenu]'); await page.waitForFunction(() => goldenSet.ui.screen === 'tour'); await page.waitForSelector('text=for the title'); const final = await play(); expect(final.tour).toMatchObject({ stage: 1, round: 0, titles: ['cove'] }); expect(final.text).toContain('Champion of the Cala Rossa Open'); expect(final.text).toContain('Pine'); clean(errors);
});
test('losing a tour round keeps you in the draw', async ({ page }) => {
  await open(page, '', { save: SEEN }); const r = await page.evaluate(async () => { goldenSet.ui.act.goTour(); await T.onCourt(); await T.bot(0); goldenSet.game.match.controllers[1].k = 1; await T.ff(() => goldenSet.ui.screen === 'results', 90000); return { t: goldenSet.store.data.tour, text: document.querySelector('#screen').innerText, m: goldenSet.store.data.totals }; });
  expect(r.t).toMatchObject({ stage: 0, round: 0 }); expect(r.text).toContain('Try again now'); expect(r.m.matches).toBe(6); expect(r.m.wins).toBe(0);
});
test('all four titles end the season, and the next one is harder', async ({ page }) => {
  await open(page, '', { save: { ...SEEN, tour: { stage: 4, round: 0, season: 0, titles: ['cove', 'pineta', 'lawn', 'skyline'] } } }); await page.click('[data-act=tour]'); await page.click('text=Start season 2'); const t = await page.evaluate(() => goldenSet.store.data.tour); expect(t).toMatchObject({ stage: 0, round: 0, season: 1 }); expect(t.titles).toHaveLength(4);
});
test('ends change after the first game, and the view turns round', async ({ page }) => {
  await open(page, '', { save: SEEN }); const r = await page.evaluate(async () => { const g = goldenSet.game; await T.start({ kind: 'match', venue: 'pineta', foe: 'ada', format: 'short' }, 1); const before = [g.flip, Math.sign(goldenSet.world.camera.position.z)]; await T.ff(() => g.match.score.games[0] + g.match.score.games[1] === 1 && g.state === 'live'); await T.ff(() => g.cam.t > 1.5); return { before, after: [g.flip, Math.sign(goldenSet.world.camera.position.z)], me: Math.sign(g.bodies[0].pos.z) }; });
  expect(r.before).toEqual([1, 1]); expect(r.after).toEqual([-1, -1]); expect(r.me).toBe(-1);
});
test('targets drill scores, ends after a minute and keeps the best', async ({ page }) => {
  await open(page, '', { save: SEEN }); const r = await page.evaluate(async () => { const g = goldenSet; await T.start({ kind: 'targets', venue: 'cove' }); const m = g.game.match, s = g.input.state; g.input.read = () => s; const loop = () => { const p = m.players[0], t = m.targets.find((k) => k.z < -6.4); if (t) { s.ax = t.x / 3.72; s.ay = ((-t.z - 6.4) / 4.65) * 2 - 1; } s.shot = p.plan ? (m.tick >= p.plan.tick - 12 ? null : 'drive') : m.incoming(p) ? 'drive' : null; }; const f = g.game.simulate.bind(g.game); g.game.simulate = (dt) => { loop(); f(dt); }; await T.ff(() => g.ui.screen === 'results'); return { best: g.store.data.best.targets, text: document.querySelector('#screen').innerText }; });
  expect(r.best).toBeGreaterThan(100); expect(r.text).toContain('Your best yet'); expect(r.text).toContain(String(r.best));
});
test('the long rally counts your shots and ends on a miss', async ({ page }) => {
  await open(page, '', { save: SEEN }); const r = await page.evaluate(async () => { const g = goldenSet; await T.start({ kind: 'rally', venue: 'lawn' }, 0.95); await T.ff(() => g.game.count >= 5); g.game.match.controllers[0] = { update(m, p) { p.cmd.mx = p.cmd.mz = 0; p.cmd.shot = null; } }; await T.ff(() => g.ui.screen === 'results' || (g.game.match.phase === 'ready' && g.game.match.serve.by === 0)); return { best: g.store.data.best.rally, screen: g.ui.screen }; }); expect(r.best).toBeGreaterThanOrEqual(5); expect(r.screen).toBe('results');
});
test('close calls are reviewed, long rallies replayed, games end on a face, and any of them can be skipped', async ({ page }) => {
  const errors = await open(page, '', { save: SEEN }); const r = await page.evaluate(async () => {
    const g = goldenSet, out = {}, G = g.game; await T.start({ kind: 'match', venue: 'cove', foe: 'luca', format: 'match' }, 0.75);
    // Each kind of point is dressed up as it finishes, so nothing here depends on luck.
    const looks = { review: { reason: 'out', rally: 3, where: { x: 4.16, z: 6, by: 0.012 }, happened: ['point'] }, replay: { reason: 'winner', rally: 12, where: { x: 1, z: 6, by: -3 }, happened: ['point'] }, face: { reason: 'winner', rally: 2, where: { x: 1, z: 6, by: -3 }, happened: ['point', 'game'] } }, react = G.react.bind(G); let as = null; G.react = (e) => react(e.type === 'point' && as ? { ...e, ...looks[as] } : e);
    for (const kind of Object.keys(looks)) { as = kind; G.lastReplay = -9; await T.ff(() => G.cam.mode === kind); const call = document.querySelector('#call b'); if (kind === 'review') { await new Promise((q) => setTimeout(q, 900)); out.text = call.textContent; } await T.ff(() => G.t > 0.8 && (G.state === 'replay' || G.state === 'over')); const read = g.input.read; G.wasShot = false; g.input.state.shot = 'drive'; g.input.read = () => g.input.state; G.frame(1 / 60); out[kind] = G.state; g.input.read = read; g.input.state.shot = null; } return out; });
  expect(r).toEqual({ text: 'Out by 12 mm', review: 'live', replay: 'live', face: 'live' }); clean(errors);
});
test('the locker changes player and kit, and only earned kits can be worn', async ({ page }) => {
  await open(page, '', { save: SEEN }); await page.click('[data-act=locker]'); await page.click('[data-act=next]'); await page.waitForFunction(() => goldenSet.game.bodies[0].spec.id === 'tomas'); await page.click('[data-pick=kit][data-v="1"]'); await expect(page.locator('[data-pick=kit][data-v="7"]')).toBeDisabled(); await page.reload(); await page.waitForFunction(() => window.__booted); expect(await page.evaluate(() => [goldenSet.store.data.player, goldenSet.game.bodies[0].spec.id])).toEqual([{ id: 'tomas', kit: 1 }, 'tomas']);
});
test('the racket strings are on the ball at contact, for every stroke', async ({ page }) => {
  await open(page, '', { save: SEEN }); const r = await page.evaluate(async () => { const g = goldenSet.game, out = {}; await T.start({ kind: 'match', venue: 'cove', foe: 'yuki', format: 'set' }, 0.8); g.input.active = false; const { STEP } = await import(new URL('src/sim/court.js', location.href)); let n = 0; for (let i = 0; i < 60000 && n < 60; i++) { g.frame(1 / 120); if (i % 200 === 0) await new Promise((q) => requestAnimationFrame(q)); g.bodies.forEach((b, k) => { const c = b.cur, p = g.match.players[k]; if (!c || c.seen === c.id || g.state !== 'live' || Math.abs(c.tc) > STEP * 0.6) return; c.seen = c.id; if (p.plan && Math.hypot(p.x - p.plan.rx, p.z - p.plan.rz) > 0.5) return; const s = b.anim.sweet, a = b.a.root, v = s.clone().applyMatrix4(a.matrixWorld.compose(a.position, a.quaternion, a.scale)); const d = Math.hypot(v.x - c.at[0], v.y - c.at[1], v.z - c.at[2]); (out[c.name] ||= []).push(d); (window.far ||= []).push([c.name, +d.toFixed(2), +c.at[1].toFixed(2), +b.anim.off.length().toFixed(2), +b.anim.sw.toFixed(2)]); n++; }); } return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [v.length, v.sort((x, y) => x - y)[Math.floor(v.length / 2)]]])); });
  expect(Object.keys(r).length).toBeGreaterThan(2); for (const [k, [n, mid]] of Object.entries(r)) expect(mid, `${k}, ${n} hits`).toBeLessThan(0.12);
});
