// Offline install, install prompt and updates. All optional: the game never waits for the network.
export function registerPWA({ ui, idle }) {
  let prompt = null; const redraw = () => { if (ui.screen === 'title') ui.redraw(); };
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; ui.canInstall = true; redraw(); }); addEventListener('appinstalled', () => { ui.canInstall = false; redraw(); });
  ui.act.install = async () => { if (!prompt) return; prompt.prompt(); await prompt.userChoice.catch(() => {}); prompt = null; ui.canInstall = false; redraw(); };
  // Ask the browser not to evict the game when space runs low.
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if (!('serviceWorker' in navigator)) return;
  let accepted = false, reloading = false, had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register(new URL('../../sw.js', import.meta.url), { updateViaCache: 'none' }).then((reg) => {
    if (!reg) return; const offer = (w) => { ui.canUpdate = true; ui.act.update = () => { accepted = true; w.postMessage('activate'); }; redraw(); }; if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => { const w = reg.installing; if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); }); });
  }).catch((e) => console.warn('Offline mode unavailable:', e.message));
  // A new version took over, from here or from another tab. Restart into it, but never during a match.
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading) return; if (!had && !accepted) { had = true; return; } reloading = true; const go = () => { if (accepted || idle()) location.reload(); else setTimeout(go, 1000); }; go(); });
}
