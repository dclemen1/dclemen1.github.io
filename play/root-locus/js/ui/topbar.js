// Top bar: inventory chips, next step, clocks, warp, and the Catalog, Guide and Menu buttons
// (design.md section 9), and the rule that the world runs only while a script does (section 2).

import { SPECIES } from '../sim/species.js';
import { nextStep } from '../game/catalog.js';
import { produceKey, primeKey } from '../game/api.js';
import { LIMITS } from '../game/game.js';
import { DT } from '../sim/world.js';

export const WARPS = Object.freeze([1, 2, 5, 20]);

const ITEM_LABEL = (key) => {
  const prime = key.endsWith('_prime');
  const id = (prime ? key.slice(0, -6) : key).toUpperCase();
  const title = SPECIES[id] ? SPECIES[id].title : key;
  return prime ? `${title} ★` : title;
};

/**
 * Whether the world is frozen (design.md section 2): it moves only while a script runs, and never while the
 * player has paused it or a title or walkthrough screen holds it.
 * @param {object} game the Game
 * @param {{ paused?: boolean, hold?: boolean }} ctx the shell state
 * @returns {boolean}
 */
export function worldFrozen(game, ctx) {
  return !!(ctx.paused || ctx.hold) || game.status !== 'running';
}

/**
 * Advances the game by one frame's seconds, a step at a time, so the world stops on the very step where the
 * script ends or fails. Seconds asked while the world is frozen are dropped. At most LIMITS.stepsPerAdvance
 * steps run per call.
 * @param {object} game the Game
 * @param {{ paused?: boolean, hold?: boolean }} ctx the shell state
 * @param {number} seconds simulated seconds (real seconds times warp)
 * @returns {number} steps done
 */
export function advanceFrame(game, ctx, seconds) {
  let steps = 0;
  let left = seconds;
  while (left > 0 && steps < LIMITS.stepsPerAdvance && !worldFrozen(game, ctx)) {
    const chunk = Math.min(left, DT);
    steps += game.advance(chunk);
    left -= chunk;
  }
  return steps;
}

/** Formats seconds as mm:ss. */
export function formatClock(t) {
  const s = Math.floor(t);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * @param {HTMLElement} el the header to fill
 * @param {object} game the Game
 * @param {{ paused: boolean, openCatalog(id?: string): void, openGuide(): void, exportSave(): void,
 *           importSave(): void, newGame(): void, openSettings(): void, hold?: boolean }} ctx shell state and actions;
 *   `paused` (the manual pause) is read and written
 * @returns {{ update(): void }}
 */
export function mount(el, game, ctx) {
  el.innerHTML = '<span class="brand">ROOT LOCUS</span><div class="chips"></div>'
    + '<button type="button" class="chip next" data-act="next"></button>'
    + '<span class="readout">t <b data-f="t"></b> &nbsp; <b data-f="hz"></b>'
    + '<span class="frozen" data-f="frozen" hidden>paused</span></span>'
    + '<div class="warp"></div>'
    + '<button type="button" class="btn" data-act="catalog">Catalog</button>'
    + '<button type="button" class="btn" data-act="guide">Guide</button>'
    + '<div class="menu-wrap"><button type="button" class="btn" data-act="menu">Menu</button>'
    + '<div class="menu" hidden><button type="button" data-act="settings">Settings</button>'
    + '<button type="button" data-act="export">Export save</button>'
    + '<button type="button" data-act="import">Import save</button>'
    + '<button type="button" data-act="new">New game</button></div></div>';

  const chips = el.querySelector('.chips');
  const next = el.querySelector('.next');
  const tEl = el.querySelector('[data-f="t"]');
  const hzEl = el.querySelector('[data-f="hz"]');
  const frozenEl = el.querySelector('[data-f="frozen"]');
  const warp = el.querySelector('.warp');
  const menu = el.querySelector('.menu');

  const pauseBtn = document.createElement('button');
  pauseBtn.type = 'button';
  pauseBtn.className = 'btn';
  pauseBtn.textContent = '‖';
  pauseBtn.title = 'Pause';
  pauseBtn.addEventListener('click', () => { ctx.paused = !ctx.paused; });
  warp.appendChild(pauseBtn);
  const warpBtns = WARPS.map((w) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.textContent = `${w}×`;
    b.addEventListener('click', () => {
      game.settings.warp = w;
      ctx.paused = false;
    });
    warp.appendChild(b);
    return b;
  });

  let nextEntry = null;
  next.addEventListener('click', () => ctx.openCatalog(nextEntry ? nextEntry.id : undefined));
  el.querySelector('[data-act="catalog"]').addEventListener('click', () => ctx.openCatalog());
  el.querySelector('[data-act="guide"]').addEventListener('click', () => ctx.openGuide());
  el.querySelector('[data-act="menu"]').addEventListener('click', (e) => {
    e.stopPropagation();
    menu.hidden = !menu.hidden;
  });
  document.addEventListener('click', () => { menu.hidden = true; });
  menu.addEventListener('click', (e) => {
    const act = e.target && e.target.dataset ? e.target.dataset.act : null;
    menu.hidden = true;
    if (act === 'settings') ctx.openSettings();
    else if (act === 'export') ctx.exportSave();
    else if (act === 'import') ctx.importSave();
    else if (act === 'new') ctx.newGame();
  });

  // Rebuild a region only when its text changes.
  const cache = { chips: null, next: null };

  function chipHtml(id) {
    const sp = SPECIES[id];
    const n = game.inventory[produceKey(id)] || 0;
    const p = game.inventory[primeKey(id)] || 0;
    return `<span class="chip"><b>${sp.title}</b><span class="n">${n}</span><span class="p">★${p}</span></span>`;
  }

  function nextHtml(entry) {
    if (!entry) return { html: '<span>All unlocked</span>', fill: 1 };
    const keys = Object.keys(entry.price);
    let have = 0;
    let need = 0;
    const parts = keys.map((k) => {
      const h = game.inventory[k] || 0;
      have += Math.min(h, entry.price[k]);
      need += entry.price[k];
      return `${h}/${entry.price[k]} ${ITEM_LABEL(k)}`;
    });
    return {
      html: `<span>${entry.title} <span class="need">${parts.join(', ')}</span></span>`,
      fill: need ? have / need : 1,
    };
  }

  return {
    update() {
      const ids = [...game.derived.species].filter((id) => SPECIES[id]);
      const chipsHtml = ids.map(chipHtml).join('');
      if (chipsHtml !== cache.chips) {
        chips.innerHTML = chipsHtml;
        cache.chips = chipsHtml;
      }
      nextEntry = nextStep(game.unlocked);
      const n = nextHtml(nextEntry);
      const key = n.html + n.fill.toFixed(3);
      if (key !== cache.next) {
        next.innerHTML = `<span class="fill" style="width:${(n.fill * 100).toFixed(1)}%"></span>${n.html}`;
        cache.next = key;
      }
      tEl.textContent = formatClock(game.world.t);
      hzEl.textContent = `${game.bot.clock} Hz`;
      frozenEl.hidden = !worldFrozen(game, ctx);
      pauseBtn.classList.toggle('on', ctx.paused);
      WARPS.forEach((w, i) => warpBtns[i].classList.toggle('on', !ctx.paused && game.settings.warp === w));
    },
  };
}
