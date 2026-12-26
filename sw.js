// Offline support. Every file of one version is stored together at install, and requests are answered
// from that store first, always. Nothing expires and nothing is checked with a server, so an installed
// copy keeps working for as long as the browser keeps its data.
/* precache:start */
const VERSION = '761c74d4b8ad';
const FILES = [
 "index.html",
 "manifest.webmanifest",
 "css/main.css",
 "src/athlete/animator.js",
 "src/athlete/looks.js",
 "src/athlete/model.js",
 "src/athlete/racket.js",
 "src/athlete/skeleton.js",
 "src/athlete/strokes.js",
 "src/audio/audio.js",
 "src/audio/synth.js",
 "src/audio/worker.js",
 "src/boot-guard.js",
 "src/core/gfx.js",
 "src/core/governor.js",
 "src/core/input.js",
 "src/core/math.js",
 "src/core/pwa.js",
 "src/core/quality.js",
 "src/core/storage.js",
 "src/fx/ball.js",
 "src/fx/particles.js",
 "src/game/body.js",
 "src/game/camera.js",
 "src/game/game.js",
 "src/game/human.js",
 "src/game/replay.js",
 "src/game/tour.js",
 "src/main.js",
 "src/sim/ai.js",
 "src/sim/ball.js",
 "src/sim/court.js",
 "src/sim/drill.js",
 "src/sim/match.js",
 "src/sim/player.js",
 "src/sim/roster.js",
 "src/sim/score.js",
 "src/sim/shots.js",
 "src/ui/ui.js",
 "src/world/arena.js",
 "src/world/build.js",
 "src/world/court.js",
 "src/world/crowd.js",
 "src/world/light.js",
 "src/world/nature.js",
 "src/world/noise-texture.js",
 "src/world/scenery.js",
 "src/world/sky.js",
 "src/world/venues.js",
 "src/world/world.js",
 "vendor/three/addons/math/Halton.js",
 "vendor/three/addons/tsl/display/BloomNode.js",
 "vendor/three/addons/tsl/display/DepthOfFieldNode.js",
 "vendor/three/addons/tsl/display/GTAONode.js",
 "vendor/three/addons/tsl/display/GaussianBlurNode.js",
 "vendor/three/addons/tsl/display/TAAUNode.js",
 "vendor/three/addons/tsl/display/TRAANode.js",
 "vendor/three/addons/tsl/utils/TAAUtils.js",
 "vendor/three/addons/utils/Reprojection.js",
 "vendor/three/three.core.js",
 "vendor/three/three.nodes.js",
 "vendor/three/three.tsl.js",
 "vendor/three/three.webgpu.js",
 "assets/data/ada.bin",
 "assets/data/body-f.bin",
 "assets/data/body-m.bin",
 "assets/data/ines.bin",
 "assets/data/jonah.bin",
 "assets/data/luca.bin",
 "assets/data/mika.bin",
 "assets/data/priya.bin",
 "assets/data/tomas.bin",
 "assets/data/yuki.bin",
 "assets/fonts/jost-latin-ext-wght-normal.woff2",
 "assets/fonts/jost-latin-wght-normal.woff2",
 "assets/icons/apple-touch-icon.png",
 "assets/icons/icon-192.png",
 "assets/icons/icon-512.png",
 "assets/icons/icon-maskable-512.png",
 "assets/icons/icon.svg",
 "assets/portraits/ada.webp",
 "assets/portraits/ines.webp",
 "assets/portraits/jonah.webp",
 "assets/portraits/luca.webp",
 "assets/portraits/mika.webp",
 "assets/portraits/priya.webp",
 "assets/portraits/tomas.webp",
 "assets/portraits/yuki.webp"
];
/* precache:end */
// Copies in different folders of one site share its storage, so the folder is part of the name.
const PREFIX = 'golden-set' + new URL(self.registration.scope).pathname + '@', CACHE = PREFIX + VERSION, home = () => new URL('index.html', self.registration.scope).href;

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  // All or nothing: a half-filled store would break offline play, so any failure aborts the install.
  await cache.addAll(FILES.map((f) => new Request(new URL(f, self.registration.scope), { cache: 'reload' })));
  // The first install takes over at once. Updates wait until the player accepts them.
  if (!self.registration.active) await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('message', (e) => { if (e.data === 'activate') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url); if (req.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), page = req.mode === 'navigate';
    // Opening any address inside the game is the game, whatever its query string.
    const hit = await cache.match(page ? home() : req, { ignoreSearch: true }); if (hit) return hit;
    try { const res = await fetch(req), name = page ? 'index.html' : url.pathname.slice(new URL(self.registration.scope).pathname.length); if (res.ok && FILES.includes(name)) cache.put(new URL(name, self.registration.scope).href, res.clone()); return res; } // repairs a file the browser dropped
    catch { return new Response('Offline', { status: 503, statusText: 'Offline' }); }
  })());
});
