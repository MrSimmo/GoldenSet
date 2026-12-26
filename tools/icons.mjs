// Renders the PNG icons from assets/icons/icon.svg.
import { readFileSync } from 'node:fs';
import { launch } from './browser.mjs';
const svg = readFileSync(new URL('../assets/icons/icon.svg', import.meta.url), 'utf8');
const b = await launch('chromium');
const page = await b.newPage();
for (const [name, size, pad] of [['icon-192', 192, 0], ['icon-512', 512, 0], ['icon-maskable-512', 512, 0.0], ['apple-touch-icon', 180, 0]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0;background:#2546a8}svg{display:block;width:${size}px;height:${size}px;padding:${pad * size}px;box-sizing:border-box}</style>${svg}`);
  await page.screenshot({ path: fileURL(`../assets/icons/${name}.png`) });
}
await b.close();
function fileURL(p) { return decodeURIComponent(new URL(p, import.meta.url).pathname); }
