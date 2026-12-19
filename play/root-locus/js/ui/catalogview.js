// Catalog view (design.md sections 8.2 and 9): every entry as a card, in groups, with its price against
// the inventory and a Buy button. The next step is outlined. Buying an entry that opens a lesson closes
// the Catalog; the Field Guide opens that lesson (ui/guideview.js listens for the unlock).
// The shell sets `el.dataset.focus` to a catalog id before opening the modal from the next-step chip.

import { CATALOG, GROUPS, BY_ID, nextStep } from '../game/catalog.js';
import { SPECIES } from '../sim/species.js';
import { lessonFor } from '../content/guide.js';
import { renderInline } from './guideview.js';

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Display name of an inventory item: `lagwort` -> Lagwort, `lagwort_prime` -> Lagwort ★. */
export function itemLabel(key) {
  const prime = key.endsWith('_prime');
  const id = (prime ? key.slice(0, -6) : key).toUpperCase();
  const title = SPECIES[id] ? SPECIES[id].title : key;
  return prime ? `${title} ★` : title;
}

/**
 * @param {HTMLElement} el the modal body to fill
 * @param {object} game the Game
 * @returns {{ update(): void }}
 */
export function mount(el, game) {
  const modal = el.closest('.modal');
  let key = null;

  function card(e, next) {
    const owned = game.unlocked.has(e.id);
    const missing = e.requires.filter((r) => !game.unlocked.has(r));
    const cls = ['card'];
    if (owned) cls.push('owned');
    else if (missing.length) cls.push('locked');
    if (next && next.id === e.id) cls.push('next');

    const price = Object.keys(e.price).map((k) => {
      const need = e.price[k];
      if (owned) return `<span class="cost">${need} ${esc(itemLabel(k))}</span>`;
      const have = game.inventory[k] || 0;
      return `<span class="cost${have < need ? ' short' : ''}">${Math.min(have, need)}/${need} ${esc(itemLabel(k))}</span>`;
    }).join('');

    const lesson = lessonFor(e.id);
    const lessonHtml = lesson ? `<div class="card-lesson">Lesson ${lesson.lesson.order}: ${esc(lesson.title)}</div>` : '';

    let foot;
    if (owned) {
      foot = '<span class="badge">Owned</span>';
    } else {
      const needs = missing.length ? `<span class="needs">Needs ${esc(missing.map((r) => BY_ID[r].title).join(', '))}</span>` : '<span></span>';
      const ok = game.canBuy(e.id).ok;
      foot = `${needs}<button type="button" class="btn primary" data-buy="${e.id}"${ok ? '' : ' disabled'}>Buy</button>`;
    }
    const tag = next && next.id === e.id ? '<span class="badge next">Next step</span>' : '';
    return `<div class="${cls.join(' ')}" data-id="${e.id}"><div class="card-head"><b>${esc(e.title)}</b>${tag}</div>`
      + `<div class="card-text">${renderInline(e.text)}</div>${lessonHtml}`
      + `<div class="card-price">${price}</div><div class="card-foot">${foot}</div></div>`;
  }

  function render() {
    const next = nextStep(game.unlocked);
    const parts = [];
    if (game.unlocked.has('rootlocus')) {
      parts.push('<div class="catalog-done">You have reached the Root Locus: the course is complete. Play continues.</div>');
    }
    parts.push('<p class="catalog-note">Prices are paid in produce. A star (★) is a prime: one comes with every'
      + ' harvest graded at or above its species\' prime grade.</p>');
    for (const group of GROUPS) {
      const entries = CATALOG.filter((e) => e.group === group);
      if (!entries.length) continue;
      parts.push(`<section class="catalog-group"><h3>${esc(group)}</h3><div class="cards">`);
      for (const e of entries) parts.push(card(e, next));
      parts.push('</div></section>');
    }
    el.innerHTML = `<div class="catalog">${parts.join('')}</div>`;
  }

  function draw() {
    const k = JSON.stringify([game.inventory, [...game.unlocked]]);
    if (k === key) return;
    key = k;
    render();
  }

  el.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-buy]');
    if (!btn || !el.contains(btn)) return;
    const shownBefore = game.shown.size;
    const r = game.buy(btn.dataset.buy);
    if (r.ok && game.shown.size > shownBefore && modal) modal.hidden = true; // its lesson has opened
    draw();
  });

  return {
    update() {
      draw();
      if (el.dataset.focus) {
        const id = el.dataset.focus;
        delete el.dataset.focus;
        const c = el.querySelector(`.card[data-id="${id}"]`);
        if (c) {
          if (c.scrollIntoView) c.scrollIntoView({ block: 'center' });
          c.classList.remove('focus');
          void c.offsetWidth; // restart the highlight animation
          c.classList.add('focus');
        }
      }
    },
  };
}
