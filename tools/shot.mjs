// Screenshots for visual review; several at once in one browser.
//   node tools/shot.mjs 'out.png|<page and query>|<js to run once it is up>' ...
// The js runs in an async function. Environment: W, H, DPR, ENGINE, PORT, TOUCH, SAVE (json), LOG.
import { launch } from './browser.mjs';
const E = process.env, jobs = process.argv.slice(2).map((a) => { const [out, query = '', ...js] = a.split('|'); return { out, query, js: js.join('|') }; });
// One browser each, a few at a time: pages in one browser queue for the same GPU process.
await Promise.all(Array.from({ length: Math.min(jobs.length, +(E.JOBS || 4)) }, async () => { for (let j; (j = jobs.shift());) await shoot(j); }));
async function shoot({ out, query, js }) {
  const browser = await launch(E.ENGINE || 'chromium');
  const size = out.match(/(\d+)x(\d+)/), ctx = await browser.newContext({ viewport: { width: +(size ? size[1] : E.W || 1600), height: +(size ? size[2] : E.H || 900) }, deviceScaleFactor: +(E.DPR || 1), hasTouch: !!E.TOUCH, isMobile: !!E.TOUCH && E.ENGINE !== 'webkit', serviceWorkers: 'block' });
  const page = await ctx.newPage(), logs = [];
  if (E.SAVE) await page.addInitScript((s) => localStorage.setItem('golden-set/save', s), E.SAVE);
  page.on('console', (m) => { if (m.type() !== 'log' || E.LOG) logs.push(m.type() + ': ' + m.text().slice(0, 1200)); });
  let fail; const failed = new Promise((_, r) => { fail = r; }); failed.catch(() => {});
  page.on('pageerror', (e) => { logs.push('pageerror: ' + (e.stack || e.message).slice(0, 900)); fail(e); });
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('favicon.ico')) logs.push(r.status() + ' ' + r.url()); });
  await page.goto(`http://localhost:${E.PORT || 8140}/${query}`); let res;
  try {
    await Promise.race([failed, page.waitForFunction(() => window.__booted || document.querySelector('#boot.failed'), null, { timeout: 30000 })]);
    if (js) res = await Promise.race([failed, page.evaluate(`(async () => { const g = window.goldenSet, raf = () => new Promise((r) => requestAnimationFrame(r)), wait = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (fn, ms = 20000) => { const t = performance.now(); while (!fn()) { if (performance.now() - t > ms) throw new Error('until timed out: ' + fn); await raf(); } }; ${js} })()`)]);
    await page.waitForTimeout(+(E.SETTLE || 200));
  } catch (e) { logs.push('stopped: ' + e.message.slice(0, 400)); }
  await page.screenshot({ path: out });
  console.log(out.split('/').pop(), res === undefined ? '' : JSON.stringify(res)); if (logs.length) console.log([...new Set(logs)].slice(0, 8).join('\n'));
  await browser.close();
}
