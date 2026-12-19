// Entry point: boots the game, mounts the views, shows the title screen and the walkthrough, runs the frame
// loop (the world advances only while a script runs, design.md section 2), autosaves, and smoke mode
// (design.md sections 9 and 11). Only ui/ touches the DOM, localStorage and the clock.

import { Game } from '../game/game.js';
import { CATALOG, BY_ID } from '../game/catalog.js';
import * as storage from './storage.js';
import * as topbar from './topbar.js';
import { advanceFrame, worldFrozen } from './topbar.js';
import * as editor from './editor.js';
import * as consoleView from './console.js';
import * as plotview from './plotview.js';
import * as scope from './scope.js';
import * as catalogview from './catalogview.js';
import * as guideview from './guideview.js';
import * as title from './title.js';
import * as walkthrough from './walkthrough.js';
import { createAudio, audioSettings } from './audio.js';

const AUTOSAVE_MS = 15000; // design.md section 11
const EDIT_SAVE_MS = 1000;
// Buttons that play the UI click: the title screen, Settings and Credits, the top bar's Catalog, Guide and Menu,
// the modals' Close and the walkthrough's buttons. The editor and the rest of the page stay silent.
const CLICK_SOUND = '.title-btn, .menu-panel .btn, #topbar [data-act="catalog"], #topbar [data-act="guide"], '
  + '#topbar [data-act="menu"], #topbar .menu button, .modal-close, .wt-actions button';
const NO_PLANTS = { world: { size: 0 } }; // what the audio is shown while the world is frozen: no hum
const MAX_FRAME = 0.25; // seconds of simulation one frame may ask for (a hidden tab resumes with a big gap)

// Demo mode (`?smoke=1&demo=<SPECIES>`, WP-06): never touches a save. Each script is the matching reference
// script of design.md section 12 plus a trace() of the raw sensor reading; `seconds` is how long the demo runs.
const PI_LOOP = (species, kp, ki) => `kp = ${kp}
ki = ${ki}
while True:
    sow(${species})
    r = target()
    i = 0
    last = time()
    while not ripe():
        now = time()
        dt = now - last
        last = now
        y = sense()
        trace("sense", y)
        e = r - y
        u = kp * e + ki * i
        if u > 0 and u < 100:
            i = i + e * dt
        drive(u)
    reap()
`;
const DEMOS = {
  LAGWORT: { seconds: 16, source: `while True:
    sow(LAGWORT)
    while not ripe():
        y = sense()
        trace("sense", y)
        drive(target() - 10 + 8 * (target() - y))
    reap()
` },
  BRIMCUP: { seconds: 20, source: PI_LOOP('BRIMCUP', 8, 3) },
  DROOPBELL: { seconds: 40, source: PI_LOOP('DROOPBELL', 0.8, 0.15) },
  SPRINGBEAN: { seconds: 24, source: `kp = 1
ki = 0.6
kd = 1.5
while True:
    sow(SPRINGBEAN)
    r = target()
    i = 0
    prev = sense()
    last = time()
    while not ripe():
        now = time()
        dt = now - last
        last = now
        y = sense()
        trace("sense", y)
        d = (y - prev) / dt
        prev = y
        e = r - y
        u = kp * e + ki * i - kd * d
        if u > 0 and u < 100:
            i = i + e * dt
        drive(u)
    reap()
` },
  ECHOVINE: { seconds: 28, source: `K = 1
tau = 2
N = 8
kp = 3
ki = 1.5
while True:
    sow(ECHOVINE)
    r = target()
    xm = 0
    i = 0
    u = 0
    buf = [0] * N
    last = time()
    while not ripe():
        now = time()
        dt = now - last
        last = now
        y = sense()
        trace("model", xm)
        xm = xm + (K * u - xm) * dt / tau
        buf.append(xm)
        xd = buf.pop(0)
        e = r - (y + xm - xd)
        u = kp * e + ki * i
        if u > 0 and u < 100:
            i = i + e * dt
        u = max(0, min(100, u))
        drive(u)
    reap()
` },
  TEETERSTALK: { seconds: 24, source: `while True:
    sow(TEETERSTALK)
    prev = sense()
    last = time()
    while not ripe():
        now = time()
        dt = now - last
        last = now
        y = sense()
        trace("sense", y)
        d = (y - prev) / dt
        prev = y
        drive(-12 * y - 5 * d)
    reap()
` },
};

/**
 * Demo mode: grants the species, what its demo script needs (variables, a fast clock, a 3x3 plot) and seed
 * stock, then replaces the scripts with the demo script. The game is not saved in smoke mode.
 */
function setupDemo(game, id) {
  const demo = DEMOS[id];
  if (!demo) throw new Error(`unknown demo species '${id}'`);
  const need = [CATALOG.find((e) => e.grants.species === id)?.id, 'variables', 'cpu2', 'plot3'].filter(Boolean);
  const grant = (name) => {
    if (game.unlocked.has(name)) return;
    game.unlocked.add(name);
    for (const r of BY_ID[name].requires) grant(r);
  };
  need.forEach(grant);
  game.applyUnlocks();
  for (const k of Object.keys(game.inventory)) game.inventory[k] = 1000;
  game.scripts = [{ name: 'demo', source: demo.source }];
  game.activeScript = 'demo';
  return demo.seconds;
}

function bootError(e) {
  const box = document.getElementById('boot-error');
  const msg = e && e.stack ? e.stack : String(e);
  if (box) box.textContent += `${msg}\n`;
}

/** A modal opened and closed by the shell; `body` is where its view mounts. */
function makeModal(id) {
  const root = document.getElementById(id);
  const modal = {
    root,
    body: root.querySelector('.modal-body'),
    isOpen: () => !root.hidden,
    open() { root.hidden = false; },
    close() { root.hidden = true; },
  };
  root.querySelector('.modal-close').addEventListener('click', modal.close);
  root.addEventListener('mousedown', (e) => { if (e.target === root) modal.close(); });
  return modal;
}

/**
 * Screenshot states (`?shot=<state>`, tools/screenshot.py only): the title screen, Settings and the
 * walkthrough cards need a state the plain URL cannot reach. Like smoke mode, a shot never reads or writes
 * the player's save. States: `title` (a new game), `title-save` (a made-up save), `settings`, `walk1`,
 * `walk-scope`, `lesson1` (the end of the walkthrough), `edited` (a running script with an unrun edit).
 */
const SHOT_SAVE = () => ({
  version: 1,
  t: 754,
  unlocked: CATALOG.slice(0, 3).map((e) => e.id),
  inventory: { lagwort: 14 },
});

function boot() {
  const params = new URLSearchParams(window.location.search);
  const smoke = params.get('smoke') === '1';
  const shot = smoke ? null : params.get('shot');
  // Smoke mode and shots never read or write the player's save.
  const save = smoke ? null : (shot ? (shot === 'title-save' ? SHOT_SAVE() : null) : storage.load());
  const game = new Game(save);
  const demoId = smoke ? new URLSearchParams(window.location.search).get('demo') : null;
  const demoSeconds = demoId ? setupDemo(game, demoId) : 0;

  let suspendSave = false;
  // A new game is not saved while its title screen is up, or the next launch would offer Continue.
  const saveNow = () => { if (!smoke && !shot && !suspendSave && !titleView.isOpen()) storage.store(game.toSave()); };
  let editTimer = null;

  const catalogModal = makeModal('modal-catalog');
  const guideModal = makeModal('modal-guide');
  const closeModals = () => { catalogModal.close(); guideModal.close(); };

  const ctx = {
    paused: false, // the player's manual pause, on top of the rule that the world runs only with a script
    hold: false, // set while the title screen or the walkthrough has the game
    saveNow,
    onEdit() {
      if (editTimer !== null) clearTimeout(editTimer);
      editTimer = setTimeout(() => { editTimer = null; saveNow(); }, EDIT_SAVE_MS);
    },
    openCatalog(id) {
      guideModal.close();
      if (id) catalogModal.body.dataset.focus = id;
      else delete catalogModal.body.dataset.focus;
      catalogModal.open();
    },
    openGuide(pageId) {
      catalogModal.close();
      if (pageId) guideModal.body.dataset.page = pageId;
      guideModal.open();
    },
    /** Adds a script tab holding `source` (a free name from `base`), makes it active and closes the Guide. */
    openScript(base, source) {
      let name = base;
      for (let n = 2; game.scripts.some((x) => x.name === name); n += 1) name = `${base}-${n}`;
      game.scripts.push({ name, source });
      editorView.update(); // draws the new tab; a click on it swaps the editor to its text and autosaves
      for (const tab of document.querySelectorAll('#editor .tab[data-name]')) if (tab.dataset.name === name) tab.click();
      guideModal.close();
    },
    openSettings() { titleView.openSettings(); },
    exportSave() { storage.exportFile(game.toSave()); },
    importSave() {
      storage.importFile().then((obj) => {
        if (!obj) return;
        if (!window.confirm('Replace the current game with the imported save?')) return;
        suspendSave = true;
        storage.store(obj);
        window.location.reload();
      }).catch((e) => window.alert(`Import failed: ${e.message}`));
    },
    newGame() {
      if (!shot && !window.confirm('Start a new game? Your progress and scripts will be erased.')) return;
      suspendSave = true;
      storage.clear();
      window.location.reload();
    },
  };

  // Sound: only in a real session (never in smoke mode or for shots, so tests make no AudioContext). The
  // context itself is made on the first gesture, because browsers refuse before one.
  const audio = smoke || shot ? null : createAudio();
  if (audio) {
    audio.applySettings(game.settings.audio);
    audio.attach(game);
    const first = () => {
      window.removeEventListener('pointerdown', first, true);
      window.removeEventListener('keydown', first, true);
      audio.start();
    };
    window.addEventListener('pointerdown', first, true);
    window.addEventListener('keydown', first, true);
    document.addEventListener('click', (e) => {
      if (e.target.closest && e.target.closest(CLICK_SOUND)) audio.play('click');
    }, true);
  }

  const walk = walkthrough.mount(game, ctx);
  const titleView = title.mount(game, {
    startGame() {
      titleView.hide();
      ctx.hold = false;
      // The walkthrough is for a new game; a save means the player has been here before.
      if (!game.settings.walkthroughDone) walk.start();
    },
    continueGame() {
      titleView.hide();
      ctx.hold = false;
    },
    newGame: () => ctx.newGame(),
    // Sound settings persist at once. A brand-new game waits for its first autosave, as the rule in saveNow says.
    settingsChanged() {
      if (!smoke && !shot && !suspendSave && (save || !titleView.isOpen())) storage.store(game.toSave());
    },
    replayWalkthrough() {
      titleView.closePanels();
      titleView.hide();
      closeModals();
      walk.start();
    },
  }, { hasSave: !!save, audio });

  const editorView = editor.mount(document.getElementById('editor'), game, ctx);
  const views = [
    topbar.mount(document.getElementById('topbar'), game, ctx),
    editorView,
    consoleView.mount(document.getElementById('console'), game),
    plotview.mount(document.getElementById('plot'), game),
    scope.mount(document.getElementById('scope'), game),
  ];
  const modalViews = [
    catalogview.mount(catalogModal.body, game),
    guideview.mount(guideModal.body, game, ctx),
  ];
  const updateAll = () => {
    for (const v of views) v.update();
    for (const v of modalViews) v.update();
  };

  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModals(); });
  window.rootLocus = { game, ctx, updateAll }; // for debugging from the console and for headless checks

  if (smoke) {
    runSmoke(game, ctx, updateAll, closeModals, demoSeconds);
    return;
  }

  // Every launch opens on the title screen, over the game, which is held still. The Guide opens itself on a
  // first launch (lesson 1); the walkthrough takes it from there, so close it.
  closeModals();
  ctx.hold = true;
  titleView.show();
  if (shot) runShot(shot, titleView, walk);

  game.on('unlock', saveNow);
  game.on('lesson', saveNow);
  window.addEventListener('pagehide', saveNow);
  setInterval(saveNow, AUTOSAVE_MS);

  let last = null;
  function frame(now) {
    try {
      const dt = last === null ? 0 : Math.min((now - last) / 1000, MAX_FRAME);
      last = now;
      if (dt > 0) advanceFrame(game, ctx, dt * game.settings.warp);
      // The hum follows the plants only while the world runs; frozen, it fades out. Air and drips go on.
      if (audio) audio.update(worldFrozen(game, ctx) ? NO_PLANTS : game, dt);
      for (const v of views) v.update();
      if (catalogModal.isOpen() || guideModal.isOpen()) for (const v of modalViews) v.update();
      requestAnimationFrame(frame);
    } catch (e) {
      bootError(e);
    }
  }
  updateAll();
  requestAnimationFrame(frame);
}

/** Puts the page in a screenshot state (see SHOT_SAVE). */
function runShot(shot, titleView, walk) {
  if (shot === 'settings') {
    titleView.openSettings();
  } else if (shot === 'edited') {
    // A running script with an edit not yet run: the editor's notice and its Restart button.
    titleView.hide();
    document.querySelector('#editor [data-act="run"]').click();
    document.querySelector('#editor .CodeMirror').CodeMirror.replaceRange('# a change\n', { line: 0, ch: 0 });
  } else if (shot === 'walk1' || shot === 'walk-scope' || shot === 'lesson1') {
    titleView.hide();
    walk.start(shot === 'walk-scope' ? 3 : 0);
    if (shot === 'lesson1') walk.finish();
  }
}

/** Smoke mode (design.md section 9): run the starter, 30 simulated seconds, every view, both modals. */
function runSmoke(game, ctx, updateAll, closeModals, demoSeconds = 0) {
  const r = game.run(game.activeScript);
  if (!r.ok) throw new Error(`the starter script did not start: ${r.error.message}`);
  for (let i = 0; i < (demoSeconds || 30); i += 1) game.advance(1);
  updateAll();
  ctx.openCatalog();
  updateAll();
  closeModals();
  ctx.openGuide();
  updateAll();
  closeModals();
  document.body.dataset.ready = '1';
}

try {
  boot();
} catch (e) {
  bootError(e);
}
