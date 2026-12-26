import { expect } from '@playwright/test';
export const TIER = 'low';
// Opens the game and fails on any page error or console error.
export async function open(page, query = '', { save, tier = TIER } = {}) {
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); });
  if (save !== undefined) await page.addInitScript((s) => { if (!sessionStorage.seeded) { sessionStorage.seeded = 1; localStorage.setItem('golden-set/save', s); } }, typeof save === 'string' ? save : JSON.stringify(save));
  await page.goto('./?' + (tier ? `tier=${tier}&` : '') + query); await page.waitForFunction(() => window.__booted || document.querySelector('#boot.failed'), null, { timeout: 30_000 });
  await page.evaluate(() => {
    const g = window.goldenSet, raf = () => new Promise((r) => requestAnimationFrame(r));
    window.T = {
      until: async (fn, ms = 20000) => { const t = performance.now(); while (!fn()) { if (performance.now() - t > ms) throw new Error('timed out: ' + fn); await raf(); } },
      // Plays the game forward quickly, without waiting for the screen.
      ff: async (cond, max = 40000) => { for (let i = 0; i < max; i++) { if (cond()) return i; g.game.frame(1 / 60); if (i % 300 === 299) await raf(); } throw new Error('never happened: ' + cond); },
      onCourt: async () => { await T.until(() => g.game.human && g.game.state !== 'idle' && document.querySelector('#boot').className === 'gone'); },
      bot: async (skill = 0.9) => { const { Brain } = await import('./src/sim/ai.js').catch(() => import(new URL('src/sim/ai.js', location.href))), { Rng } = await import(new URL('src/core/math.js', location.href)); g.game.match.controllers[0] = new Brain(skill, {}, new Rng(5)); },
      start: async (cfg, skill) => { g.begin(cfg); await T.onCourt(); if (skill !== undefined) await T.bot(skill); if (cfg.kind === 'match') await T.ff(() => g.game.state === 'live'); return g.game.match; },
    };
  }).catch(() => {});
  return errors;
}
export const clean = (errors) => expect(errors, errors.join('\n')).toEqual([]);
export const state = (page) => page.evaluate(() => { const g = window.goldenSet.game; return { mode: g.mode, state: g.state, paused: g.paused, screen: window.goldenSet.ui.screen, phase: g.match && g.match.phase }; });
export const SEEN = { v: 1, seen: { lesson: true }, totals: { matches: 5 } };
