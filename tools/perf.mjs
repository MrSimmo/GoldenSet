// True frame cost during a rally: each frame is drawn, then the GPU is waited for, so nothing hides in a queue.
//   node tools/perf.mjs [venue …]   Environment: W, H, DPR, PORT, TIER, FRAMES
// Venues run one after another, because pages would otherwise share the GPU and all look slow.
import { launch } from './browser.mjs';
const E = process.env, list = process.argv.length > 2 ? process.argv.slice(2) : ['cove', 'pineta', 'lawn', 'skyline'], b = await launch('chromium');
for (const v of list) {
  const p = await (await b.newContext({ viewport: { width: +(E.W || 2560), height: +(E.H || 1440) }, deviceScaleFactor: +(E.DPR || 1), serviceWorkers: 'block' })).newPage(); p.on('pageerror', (e) => { console.error('pageerror', e.message); process.exit(1); });
  await p.goto(`http://localhost:${E.PORT || 8140}/?venue=${v}&tier=${E.TIER || 'ultra'}`); await p.waitForFunction(() => window.__booted, null, { timeout: 40000 });
  const r = await p.evaluate(async ([venue, frames]) => {
    const g = window.goldenSet, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), { Brain } = await import('/src/sim/ai.js'), { Rng } = await import('/src/core/math.js'); g.begin({ kind: 'rally', venue }); while (!g.game.human || document.querySelector('#boot').className !== 'gone') await wait(50); await wait(400);
    g.game.match.controllers[0] = new Brain(0.9, {}, new Rng(3)); const own = g.game.frame; let hold = false; const real = window.requestAnimationFrame; window.requestAnimationFrame = () => 0; await wait(60); // stop the game's own loop
    // Passes that run once per frame look at this counter, which the stopped loop used to advance.
    const R = g.gfx.renderer; let calls = 0, tris = 0; const q = g.gfx.renderer.backend.device && g.gfx.renderer.backend.device.queue, t = []; for (let i = 0; i < frames + 30; i++) { const a = performance.now(); R._nodes.nodeFrame.update(); R.info.reset(); g.game.frame(1 / 60); g.gfx.render(); if (q) await q.onSubmittedWorkDone(); if (i >= 30) { t.push(performance.now() - a); calls = Math.max(calls, R.info.render.drawCalls); tris = Math.max(tris, R.info.render.triangles); } } window.requestAnimationFrame = real;
    t.sort((x, y) => x - y); const at = (k) => +t[Math.floor(t.length * k)].toFixed(1), px = g.gfx.renderer.getDrawingBufferSize(new (await import('three/webgpu')).Vector2()); return { size: `${px.x}x${px.y}`, median: at(0.5), p95: at(0.95), max: at(0.999), fps: Math.round(1000 / at(0.5)), calls, tris };
  }, [v, +(E.FRAMES || 150)]); console.log(v, JSON.stringify(r)); await p.context().close();
}
await b.close();
