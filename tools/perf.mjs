// Frame times with the display limit off.  node tools/perf.mjs [page?query …]   Environment: W, H, DPR, PORT, SECS
// Pages run one after another, because they would otherwise share the GPU and all look slow.
import { chromiumArgs, launch } from './browser.mjs';
const E = process.env, list = process.argv.slice(2), secs = +(E.SECS || 3);
for (const q of list) {
  const b = await launch('chromium', { args: [...chromiumArgs, '--disable-frame-rate-limit', '--disable-gpu-vsync'] }), p = await (await b.newContext({ viewport: { width: +(E.W || 2560), height: +(E.H || 1440) }, deviceScaleFactor: +(E.DPR || 1), serviceWorkers: 'block' })).newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message)); await p.goto(`http://localhost:${E.PORT || 8140}/${q}`); await p.waitForFunction(() => window.__booted, null, { timeout: 40000 });
  const r = await p.evaluate((s) => new Promise((ok) => { const t = []; let last = performance.now(); const start = last; const f = (n) => { t.push(n - last); last = n; if (n - start < s * 1000) requestAnimationFrame(f); else { t.sort((a, b) => a - b); const at = (k) => t[Math.floor(t.length * k)].toFixed(1); ok({ fps: Math.round((t.length * 1000) / (n - start)), median: at(0.5), p95: at(0.95), p99: at(0.99) }); } }; requestAnimationFrame(f); }), secs);
  console.log(q, JSON.stringify(r)); await b.close();
}
