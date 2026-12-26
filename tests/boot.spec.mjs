import { test, expect, webkit } from '@playwright/test';
import { executable } from '../tools/browser.mjs';
import { clean, open } from './helpers.mjs';

async function point(page) { return page.evaluate(async () => { await T.start({ kind: 'match', venue: 'cove', foe: 'tomas', format: 'tiebreak' }, 0.9); await T.ff(() => goldenSet.game.match.score.points.some(Boolean)); return { points: goldenSet.game.match.score.points, gpu: goldenSet.gfx.isWebGPU }; }); }
for (const [name, q, gpu] of [['WebGPU', '', true], ['WebGL 2', 'webgl', false]]) for (const tier of ['low', 'ultra']) test(`Chromium with ${name} at ${tier} boots and plays a point`, async ({ page }) => {
  const errors = await open(page, q, { tier }), r = await point(page); expect(r.gpu).toBe(gpu); expect(r.points[0] + r.points[1]).toBe(1); await page.waitForTimeout(300); clean(errors);
});
test('WebKit boots and plays a point', async ({ baseURL }) => {
  const b = await webkit.launch({ executablePath: executable('webkit') }), page = await b.newPage({ baseURL }); try { const errors = await open(page), r = await point(page); expect(r.points[0] + r.points[1]).toBe(1); clean(errors); } finally { await b.close(); }
});
test('the canvas really shows a picture', async ({ page }) => {
  await open(page, '', { tier: 'high' }); await page.waitForTimeout(400); const png = await page.screenshot({ clip: { x: 700, y: 60, width: 500, height: 500 } }); expect(png.length).toBeGreaterThan(60_000); // flat colour compresses to a few KB
});
test('nothing is requested from anywhere else', async ({ page }) => {
  const seen = []; page.on('request', (r) => seen.push(r.url())); await open(page); await page.evaluate(async () => { for (const s of ['tour', 'quickmatch', 'practice', 'locker', 'settings', 'how']) { goldenSet.ui.show(s); await new Promise((r) => setTimeout(r, 150)); } }); const away = seen.filter((u) => !/^(http:\/\/localhost:8141\/golden-set\/|data:|blob:)/.test(u)); expect(away).toEqual([]); expect(seen.length).toBeGreaterThan(40);
});
