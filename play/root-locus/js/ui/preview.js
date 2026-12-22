// Preview page (`/app/preview.html`): one Springbean under a PID script the visitor can edit and run, for a
// quick look at the game from outside it (design.md section 9, "Preview page"). It reuses the game's engine,
// editor, plot, console and scope, but has no title screen, walkthrough, lessons, catalog, sound or save:
// it never reads or writes localStorage, and a reload starts it afresh.

import { Game } from '../game/game.js';
import { advanceFrame, worldFrozen, formatClock } from './topbar.js';
import * as editor from './editor.js';
import * as consoleView from './console.js';
import * as plotview from './plotview.js';
import * as scope from './scope.js';

const MAX_FRAME = 0.25; // seconds of simulation one frame may ask for, as in main.js
const WARPS = [1, 2, 5];
const SCRIPT_NAME = 'pid';

// Everything the language offers, the Springbean and an 80 Hz clock; the plot stays one tile.
const UNLOCKED = ['loops', 'branches', 'arithmetic', 'variables', 'forloops', 'functions', 'sequences', 'dicts',
  'brimcup', 'cpu1', 'droopbell', 'springbean', 'cpu2'];

const STARTER = `# A PID loop holds a Springbean on its setpoint.
# Change a gain and press Run. With kd = 0 it
# overshoots and wilts; Reset brings a new plant.
kp = 1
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
        e = r - y
        d = (y - prev) / dt
        prev = y
        u = kp * e + ki * i - kd * d
        if u > 0 and u < 100:
            i = i + e * dt
        drive(u)
    reap()
`;

function bootError(e) {
  const box = document.getElementById('boot-error');
  if (box) box.textContent += `${e && e.stack ? e.stack : String(e)}\n`;
}

/** A new game holding one script, with seed stock for as many harvests as anyone will watch. */
function newGame(source) {
  const game = new Game({ version: 1, unlocked: UNLOCKED, scripts: [{ name: SCRIPT_NAME, source }] });
  for (const k of Object.keys(game.inventory)) game.inventory[k] = 1000;
  // The full game's way out of a husk is uproot(); here it is the Reset button.
  game.on('status', (status) => {
    const p = game.world.tile(game.bot.x, game.bot.y);
    if (status === 'error' && p && p.phase === 'husk') game.addLog('info', 'Press Reset for a new plant.');
  });
  return game;
}

/** The top bar: name, clock, pause and warp, Reset, Starter code and a link to the full game. */
function mountBar(el, state, actions) {
  el.innerHTML = '<span class="brand">ROOT LOCUS</span><span class="preview-tag">preview</span>'
    + '<span class="readout">t <b data-f="t"></b> &nbsp; <b data-f="hz"></b>'
    + '<span class="frozen" data-f="frozen" hidden>paused</span></span>'
    + '<div class="warp"></div><span class="grow"></span>'
    + '<button type="button" class="btn" data-act="reset" title="A new plant and clock; your code stays">Reset</button>'
    + '<button type="button" class="btn" data-act="starter" title="Put back the starting script">Starter code</button>'
    + '<a class="btn" href="index.html" target="_blank" rel="noopener">Full game</a>';
  const tEl = el.querySelector('[data-f="t"]');
  const hzEl = el.querySelector('[data-f="hz"]');
  const frozenEl = el.querySelector('[data-f="frozen"]');
  const warp = el.querySelector('.warp');
  const pauseBtn = document.createElement('button');
  pauseBtn.type = 'button';
  pauseBtn.className = 'btn';
  pauseBtn.textContent = '‖';
  pauseBtn.title = 'Pause';
  pauseBtn.addEventListener('click', () => { state.ctx.paused = !state.ctx.paused; });
  warp.appendChild(pauseBtn);
  const warpBtns = WARPS.map((w) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.textContent = `${w}×`;
    b.addEventListener('click', () => { state.game.settings.warp = w; state.ctx.paused = false; });
    warp.appendChild(b);
    return b;
  });
  el.querySelector('[data-act="reset"]').addEventListener('click', actions.reset);
  el.querySelector('[data-act="starter"]').addEventListener('click', actions.starter);
  return {
    update() {
      const { game, ctx } = state;
      tEl.textContent = formatClock(game.world.t);
      hzEl.textContent = `${game.bot.clock} Hz`;
      frozenEl.hidden = !worldFrozen(game, ctx);
      pauseBtn.classList.toggle('on', ctx.paused);
      WARPS.forEach((w, i) => warpBtns[i].classList.toggle('on', !ctx.paused && game.settings.warp === w));
    },
  };
}

/**
 * The full screen button: an icon in the page's bottom right corner, which the scope's axes leave empty. Added
 * only where the browser allows full screen (in a frame, only if the frame allows it).
 */
function mountFullscreen() {
  if (!document.fullscreenEnabled) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn fullscreen';
  const show = () => {
    const on = !!document.fullscreenElement;
    btn.title = on ? 'Exit full screen' : 'Full screen';
    btn.setAttribute('aria-label', btn.title);
    // Four corners, pointing out to enter and in to leave.
    btn.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="'
      + (on ? 'M6 2v4H2M14 6h-4V2M10 14v-4h4M2 10h4v4' : 'M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4')
      + '" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
  };
  btn.addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => {});
  });
  document.addEventListener('fullscreenchange', show);
  show();
  document.body.appendChild(btn);
}

function boot() {
  const state = { game: null, ctx: { paused: false, hold: false }, views: [] };

  /** Starts a new game running `source`, and mounts the panels on it afresh. */
  function start(source) {
    const game = newGame(source);
    state.game = game;
    state.ctx.paused = false;
    state.views = [
      editor.mount(document.getElementById('editor'), game, state.ctx),
      consoleView.mount(document.getElementById('console'), game),
      plotview.mount(document.getElementById('plot'), game),
      scope.mount(document.getElementById('scope'), game),
    ];
    // Run as the editor's Run button would, so its run and error marks follow this script.
    document.querySelector('#editor [data-act="run"]').click();
  }

  const current = () => state.game.scripts[0].source;
  const bar = mountBar(document.getElementById('topbar'), state, {
    reset: () => start(current()),
    starter: () => {
      if (current() !== STARTER && !window.confirm('Put back the starting script? Your changes will be lost.')) return;
      start(STARTER);
    },
  });

  mountFullscreen();

  start(STARTER);
  window.rootLocus = state; // for debugging from the console and for headless checks

  let last = null;
  function frame(now) {
    try {
      const dt = last === null ? 0 : Math.min((now - last) / 1000, MAX_FRAME);
      last = now;
      const { game, ctx } = state;
      if (dt > 0) advanceFrame(game, ctx, dt * game.settings.warp);
      bar.update();
      for (const v of state.views) v.update();
      requestAnimationFrame(frame);
    } catch (e) {
      bootError(e);
    }
  }
  requestAnimationFrame(frame);
  document.body.dataset.ready = '1';
}

try {
  boot();
} catch (e) {
  bootError(e);
}
