// Starts everything and connects the screens to the game.
import { Gfx } from './core/gfx.js';
import { Governor } from './core/governor.js';
import { Input } from './core/input.js';
import { registerPWA } from './core/pwa.js';
import { TIERS, detectTier } from './core/quality.js';
import { Store } from './core/storage.js';
import { Audio } from './audio/audio.js';
import { Game } from './game/game.js';
import { KITS, STAGES, foeKit, opponent, unlocked } from './game/tour.js';
import { UI } from './ui/ui.js';
import { VENUES } from './world/venues.js';
import { World } from './world/world.js';

const $ = (s) => document.querySelector(s), query = new URLSearchParams(location.search), bar = $('#boot-line i'), say = $('#boot-text');
const progress = (k, text) => { bar.style.width = k * 100 + '%'; if (text) say.textContent = text; return new Promise((r) => setTimeout(r)); };

async function boot() {
  const store = new Store(), canvas = $('#view'), gfx = new Gfx(canvas); await progress(0.1);
  await gfx.init({ forceWebGL: query.has('webgl') }); const auto = detectTier(gfx.isWebGPU), choose = () => { const t = query.get('tier') || store.data.settings.tier; return TIERS[t] ? t : auto; }; gfx.setTier(choose()); await progress(0.25, 'Rolling out the net');
  const fonts = document.fonts ? Promise.race([Promise.all([document.fonts.load('600 40px Jost'), document.fonts.load('700 40px Jost'), document.fonts.load('400 40px Jost')]), new Promise((r) => setTimeout(r, 3000))]).catch(() => {}) : null; await fonts;
  const input = new Input(canvas), audio = new Audio(store), ui = new UI({ store, input, audio }); audio.prepare(); audio.onReady = () => audio.settle(); ui.tier = gfx.tierName;
  const world = new World(gfx), game = new Game({ gfx, world, store, input, audio, ui }), governor = new Governor(gfx); ui.game = game;
  let venue = null, busy = false; const size = () => { gfx.resize(innerWidth, innerHeight); game.cam.aspect(innerWidth / innerHeight); };
  const visit = async (id, force) => { if (venue === id && !force) return; venue = id; world.load(id); ui.theme(id); game.buildFx(); gfx.build(world.scene, world.camera); size(); audio.scene(VENUES[id].ambience, true); if (game.bodies.length) game.relight(); governor.reset(); };
  const curtain = async (job) => { // cover the screen while a venue is built
    if (busy) return; busy = true; const b = $('#boot'); b.className = ''; bar.style.width = '35%'; say.textContent = 'Walking on court'; await new Promise((r) => setTimeout(r, 380)); try { await job(); await gfx.compile(); bar.style.width = '100%'; await settle(); } finally { b.className = 'gone'; busy = false; governor.reset(); }
  };
  const settle = async () => { for (let i = 0; i < 4; i++) { game.frame(1 / 60); gfx.render(); await new Promise((r) => requestAnimationFrame(r)); } };

  const home = STAGES[Math.min(3, store.data.tour.stage)].venue; await progress(0.45, 'Seating the crowd'); await visit(query.get('venue') in VENUES ? query.get('venue') : home); await progress(0.6, 'Warming up'); await game.attract(venue); await gfx.compile(); await progress(0.85); await settle(); await progress(1);

  const menu = async (screen = 'title', fresh = false) => { document.body.dataset.mode = 'menu'; ui.hud(false); audio.music(true); audio.scene(VENUES[venue].ambience, true); if (fresh || game.mode !== 'title' || game.state === 'idle') await game.attract(venue); ui.show(screen); };
  const play = async (cfg) => { ui.hide(); audio.music(false); const go = async () => { await visit(cfg.venue); await game.start(cfg); audio.scene(VENUES[cfg.venue].ambience, false); document.body.dataset.mode = 'play'; }; const same = cfg.venue === venue && game.casting === [store.data.player.id, cfg.foe].map((id, i) => id + ':' + (i ? foeKit(id, store.data.player.kit) : store.data.player.kit)).join(); if (!same) await curtain(go); else await go(); };
  // One journey between menu and court at a time: a second press while the first is under way is ignored.
  let last = null, moving = false; const go1 = (job) => async (...a) => { if (moving) return; moving = true; try { await job(...a); } catch (e) { fail(e); } finally { moving = false; } };
  const begin = go1(async (cfg) => { last = cfg; await play(cfg); }); const fail = (e) => { console.error(e); window.__bootFail('Something went wrong on court. Reload to carry on; your progress is saved.', true); };
  const tourCfg = () => { const t = store.data.tour; return { kind: 'match', tour: true, venue: STAGES[t.stage].venue, foe: opponent(t.stage, t.round, store.data.player.id).id, format: 'short', boost: t.season * 0.06 + t.stage * 0.015 }; };
  Object.assign(ui.act, {
    goTour: () => begin(tourCfg()), goQuick: () => begin({ kind: 'match', venue: ui.quick.venue, foe: ui.quick.foe, format: ui.quick.format }), goLesson: () => begin({ kind: 'lesson', venue: 'cove' }), goTargets: () => begin({ kind: 'targets', venue }), goRally: () => begin({ kind: 'rally', venue }), again: () => { if (last) { game.pause(false); begin(last); } },
    goSeason: () => { const t = store.data.tour; t.stage = 0; t.round = 0; t.season = Math.min(99, t.season + 1); store.save(); ui.show('tour', null, { from: false }); }, goTourMenu: go1(async () => { await menu('tour'); ui.trail = ['title']; }), quit: go1(async () => { game.pause(false); store.save(); await menu(); }),
    erased: go1(async () => { store.reset(); had.clear(); remember(); game.pause(false); game.setBall(); calm(); audio.volumes(); audio.voice = null; const t = choose(); if (t !== gfx.tierName) ui.act.setting('tier'); await menu('title', true); }),
    pause: () => { if (game.pause(true)) { ui.show('pause'); audio.music(false); } }, resume: () => { ui.hide(); game.pause(false); },
    venue: (v) => { ui.theme(v); }, dress: () => game.locker(true, true).catch(fail), locker: (on) => { game.locker(on).catch(fail); },
    setting: (k) => { if (k === 'tier') { const t = choose(); if (t !== gfx.tierName) { gfx.setTier(t); ui.tier = t; gfx.dynamicScale = 1; game.casting = ''; visit(venue, true); game.recast().catch(fail); game.board(); } } if (k === 'motion') calm(); if (k === 'ball') game.setBall(); if (k === 'autorun' && game.man) game.man.autorun = store.data.settings.autorun || game.mode === 'lesson'; audio.volumes(); if (k === 'voice' && !store.data.settings.voice) audio.quiet(); },
    finished: (o) => {
      const d = store.data, before = KITS.map((k) => had.has(k.name)); if (o.cfg.tour) { const t = d.tour, S = STAGES[t.stage]; if (o.won) { if (t.round < 2) { t.round++; o.tour = `Through to the ${['', 'semi-final', 'final'][t.round]} of the ${S.title}.`; } else { if (!t.titles.includes(S.venue)) t.titles.push(S.venue); t.stage++; t.round = 0; o.tour = t.stage >= STAGES.length ? 'You have won all four titles. The season is yours.' : `Champion of the ${S.title}. Next, the ${STAGES[t.stage].title}.`; } } else o.tour = 'You stay in the draw. Play the round again when you are ready.'; }
      o.awards = KITS.filter((k, i) => !before[i] && unlocked(k, d)).map((k) => k.name); remember(); store.save(); ui.hud(false); audio.ui(o.kind !== 'match' || o.won ? 'win' : 'lose'); document.body.dataset.mode = 'menu'; ui.show('results', o);
    },
  });
  const calm = () => document.body.classList.toggle('calm', store.reduced); calm(); matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', calm);
  const had = new Set(), remember = () => { for (const k of KITS) if (unlocked(k, store.data)) had.add(k.name); }; remember(); if (!unlocked(KITS[store.data.player.kit], store.data)) store.data.player.kit = 0;

  const wake = () => audio.unlock(); for (const e of ['pointerdown', 'keydown', 'touchend']) addEventListener(e, wake, { capture: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { store.save(); ui.act.pause(); audio.pause(true); } else { audio.pause(game.paused); governor.reset(); prev = performance.now(); } }); addEventListener('pagehide', () => store.save()); addEventListener('resize', size);
  const lost = () => window.__bootFail('The graphics stopped responding. Reload to carry on; your progress is saved.', true); canvas.addEventListener('webglcontextlost', lost); if (gfx.isWebGPU) gfx.renderer.backend.device?.lost?.then((i) => { if (i.reason !== 'destroyed') lost(); });

  let prev = performance.now(); const loop = (now) => {
    requestAnimationFrame(loop); const raw = (now - prev) / 1000; prev = now; if (busy || document.hidden) return; const dt = Math.min(0.05, Math.max(0.0005, raw)); input.read(dt); game.frame(dt); audio.update(dt); gfx.render(); governor.sample(raw, !game.paused);
  };
  window.goldenSet = { game, gfx, world, ui, input, store, audio, governor, begin }; requestAnimationFrame(loop);
  document.body.dataset.mode = 'menu'; audio.music(true); ui.show('title'); $('#boot').className = 'gone'; window.__booted = true; registerPWA({ ui, idle: () => !game.human && !busy });
}
boot().catch((e) => { console.error(e); window.__bootFail(/adapter|context/i.test(e.message) ? window.__bootOld : 'Golden Set could not start. Reload to try again.'); });
