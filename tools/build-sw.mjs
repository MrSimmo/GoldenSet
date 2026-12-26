// Writes the offline file list and a version made from the files' contents into sw.js.   node tools/build-sw.mjs [--check]
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
export const SHIP = ['index.html', 'manifest.webmanifest', 'css', 'src', 'vendor', 'assets'];
const root = fileURLToPath(new URL('..', import.meta.url)), walk = (p) => (statSync(join(root, p)).isDirectory() ? readdirSync(join(root, p)).sort().flatMap((f) => walk(p + '/' + f)) : [p]);
export function build() { const files = SHIP.flatMap(walk).filter((f) => !/(^|\/)\.|LICENSE$|OFL\.txt$/.test(f)), h = createHash('sha256'); for (const f of files) h.update(f).update(readFileSync(join(root, f))); return `/* precache:start */\nconst VERSION = '${h.digest('hex').slice(0, 12)}';\nconst FILES = ${JSON.stringify(files, null, 1)};\n/* precache:end */`; }
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) { const p = join(root, 'sw.js'), old = readFileSync(p, 'utf8'), next = old.replace(/\/\* precache:start \*\/[\s\S]*?\/\* precache:end \*\//, build()); if (process.argv.includes('--check')) { if (old !== next) { console.error('sw.js is out of date: run npm run sw'); process.exit(1); } } else { writeFileSync(p, next); console.log(next.match(/VERSION = '(\w+)'/)[1], next.match(/FILES = (\[[\s\S]*?\]);/)[1].split('\n').length - 2, 'files'); } }
