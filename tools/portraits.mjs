// Photographs each player for the menus: assets/portraits/<id>.webp. Needs the dev server and ffmpeg.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './browser.mjs';
import { LOOKS } from '../src/athlete/looks.js';
import { ROSTER } from '../src/sim/roster.js';
const out = fileURLToPath(new URL('../assets/portraits/', import.meta.url)), tmp = mkdtempSync(join(tmpdir(), 'gs-')); mkdirSync(out, { recursive: true });
const b = await launch('chromium'); await Promise.all(ROSTER.map(async ({ id }) => { const p = await b.newPage({ viewport: { width: 288, height: 288 } }), h = LOOKS[id].height * (LOOKS[id].body === 'f' ? 1.595 : 1.665); await p.goto(`http://localhost:${process.env.PORT || 8140}/tools/viewer.html?ids=${id}&cam=0.42,${(h + 0.03).toFixed(3)},-1.62&at=0,${(h - 0.02).toFixed(3)},0&fov=17&sun=-3,4,-6&bg=b9cbe6`); await p.waitForFunction(() => window.__booted, null, { timeout: 40000 }); await p.screenshot({ path: join(tmp, id + '.png') }); execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', join(tmp, id + '.png'), '-vf', 'scale=160:160', '-quality', '82', join(out, id + '.webp')]); })); await b.close(); console.log('portraits', ROSTER.length);
