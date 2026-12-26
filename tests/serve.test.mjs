// The local server can be opened to the network (npm run lan), so it must hand out the game only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileFor } from '../tools/serve.mjs';

test('the network gets every kind of game file', async () => { for (const p of ['/', '/?tier=low', '/index.html', '/sw.js', '/manifest.webmanifest', '/src/main.js', '/css/main.css', '/vendor/three/three.webgpu.js', '/assets/data/body-m.bin', '/assets/portraits/mika.webp']) assert.ok(await fileFor(p, '/', true), p); });
test('the network gets nothing else', async () => { for (const p of ['/.git/config', '/.git/HEAD', '/.gitignore', '/.lan/key.pem', '/.lan/cert.pem', '/README.md', '/package.json', '/BACKLOG.md', '/tickets/TEN-001-golden-set.md', '/docs/adr/0001-native-modules-no-bundler.md', '/tools/serve.mjs', '/tools/viewer.html', '/tests/helpers.mjs', '/src', '/src/', '/src/../.git/config', '/src/..%2f.lan/key.pem', '/src/..%2Ftools%2Fserve.mjs', '/%2e%2e/%2e%2e/etc/hosts', '//etc/hosts', '/..%5c..%5cetc', '/%00', '/%E0%A4%A', '/index.html/..%2f.git/HEAD', '/INDEX.html/']) assert.equal(await fileFor(p, '/', true), null, p); });
test('at home the development pages open, but hidden files never do', async () => { assert.ok(await fileFor('/tools/viewer.html')); assert.equal(await fileFor('/.git/config'), null); assert.equal(await fileFor('/.lan/key.pem'), null); assert.equal(await fileFor('/index.html', '/golden-set/'), null); assert.ok(await fileFor('/golden-set/', '/golden-set/')); });
