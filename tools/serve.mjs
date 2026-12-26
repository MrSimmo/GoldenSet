// Static file server for local play and tests.   node tools/serve.mjs [port] [base]
// `base` mimics a GitHub Pages project path, e.g. /golden-set/
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url))), [port = '8140', base = '/'] = process.argv.slice(2);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.bin': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8' };
createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!path.startsWith(base)) throw 0;
    const file = resolve(root, './' + (path.slice(base.length) || 'index.html'));
    // Nothing hidden: the folder also holds git history.
    if (!file.startsWith(root + sep) || file.slice(root.length).includes(sep + '.') || !(await stat(file)).isFile()) throw 0;
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' }).end(await readFile(file));
  } catch { res.writeHead(404).end('not found'); }
}).listen(Number(port), '127.0.0.1', () => console.log(`http://localhost:${port}${base}`));
