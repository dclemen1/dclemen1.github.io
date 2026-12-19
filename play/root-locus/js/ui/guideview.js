// Field Guide view (design.md sections 9 and 10): a page list on the left, the page on the right, a small
// renderer for the light markdown of content/guide.js, and the lessons that open by themselves.
// The shell sets `el.dataset.page` to a page id before opening the modal at that page.

import { PAGES, PAGE_BY_ID, SECTIONS, lessonFor } from '../content/guide.js';
import { LESSON_PARTS, LESSON_BY_ID } from '../content/lessons.js';
import { BY_ID, nextStep } from '../game/catalog.js';
import { SPECIES } from '../sim/species.js';
import { FIGURES, figureSvg } from './locus.js';

const RUN_MARK = '# run';
const FIGURE_RE = /^# figure (\S+)$/;

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Typesets TeX with the vendored KaTeX (a classic script, `window.katex`). Without it the source is shown
 * in a <code>, so the game and the tests still run.
 * @param {string} tex
 * @param {boolean} display
 * @returns {string} HTML
 */
export function renderMath(tex, display) {
  const katex = typeof window !== 'undefined' ? window.katex : null;
  if (katex) return katex.renderToString(tex, { displayMode: display, throwOnError: false });
  return `<code class="tex">${esc(tex)}</code>`;
}

// $...$ : the first character after the opening $ and the last before the closing one are not blanks.
const INLINE_MATH = /\$([^$\s](?:[^$]*[^$\s])?)\$/g;

function renderText(text, linkOk) {
  return esc(text).replace(/\[([^\]]+)\]\(#([a-z0-9-]+)\)/g, (m, label, id) => (
    PAGE_BY_ID[id] && linkOk(id) ? `<a href="#" data-page="${id}">${label}</a>` : label));
}

/**
 * Renders inline markdown: `code` spans, $maths$ and [text](#page-id) links. Maths is not touched inside
 * code spans. Links to a page that `linkOk` refuses are shown as plain text.
 * @param {string} text
 * @param {(id: string) => boolean} [linkOk]
 * @returns {string} HTML
 */
export function renderInline(text, linkOk = () => true) {
  const parts = String(text).split('`');
  return parts.map((part, i) => {
    if (i % 2 === 1) return `<code>${esc(part)}</code>`;
    let html = '';
    let at = 0;
    for (const m of part.matchAll(INLINE_MATH)) {
      html += renderText(part.slice(at, m.index), linkOk) + renderMath(m[1], false);
      at = m.index + m[0].length;
    }
    return html + renderText(part.slice(at), linkOk);
  }).join('');
}

/**
 * Renders a page body (light markdown: headings, paragraphs, bullet lists, fenced code, inline code, maths
 * and page links) to HTML. A block between two lines holding only `$$` is display maths; fenced code is
 * left alone. A fenced block whose first line is `# run` is shown without that line, with a Copy
 * button; its text is pushed onto `codes` and the button carries its index. A fenced block whose only line is
 * `# figure <name>` draws that root-locus figure (ui/locus.js).
 * @param {string} src
 * @param {{ linkOk?: (id: string) => boolean, codes?: string[] }} [opts]
 * @returns {string} HTML
 */
export function renderMarkdown(src, { linkOk = () => true, codes = [] } = {}) {
  const lines = String(src).split('\n');
  const out = [];
  let para = [];
  let list = null; // array of item texts
  const flushPara = () => {
    if (para.length) out.push(`<p>${renderInline(para.join(' '), linkOk)}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) out.push(`<ul>${list.map((t) => `<li>${renderInline(t, linkOk)}</li>`).join('')}</ul>`);
    list = null;
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.startsWith('```')) {
      flushPara();
      flushList();
      const code = [];
      for (i += 1; i < lines.length && !lines[i].startsWith('```'); i += 1) code.push(lines[i]);
      const fig = code.length === 1 ? FIGURE_RE.exec(code[0]) : null;
      if (fig && FIGURES[fig[1]]) {
        out.push(`<figure class="figure">${figureSvg(fig[1])}<figcaption>${esc(FIGURES[fig[1]].title)}</figcaption></figure>`);
      } else if (code[0] === RUN_MARK) {
        const text = code.slice(1).join('\n');
        codes.push(text);
        out.push(`<div class="code run"><button type="button" class="btn copy" data-copy="${codes.length - 1}"`
          + ` title="Copy this script">Copy</button><pre>${esc(text)}</pre></div>`);
      } else {
        out.push(`<div class="code"><pre>${esc(code.join('\n'))}</pre></div>`);
      }
      continue;
    }
    if (line.trim() === '$$') {
      flushPara();
      flushList();
      const tex = [];
      for (i += 1; i < lines.length && lines[i].trim() !== '$$'; i += 1) tex.push(lines[i]);
      out.push(`<div class="math-block">${renderMath(tex.join('\n'), true)}</div>`);
      continue;
    }
    const h = /^(#{1,3}) (.*)$/.exec(line);
    if (h) {
      flushPara();
      flushList();
      const level = h[1].length + 1;
      out.push(`<h${level}>${renderInline(h[2], linkOk)}</h${level}>`);
      continue;
    }
    if (line.startsWith('- ')) {
      flushPara();
      if (!list) list = [];
      list.push(line.slice(2));
      continue;
    }
    if (list && line.startsWith('  ') && line.trim()) {
      list[list.length - 1] += ` ${line.trim()}`;
      continue;
    }
    if (!line.trim()) {
      flushPara();
      flushList();
      continue;
    }
    flushList();
    para.push(line.trim());
  }
  flushPara();
  flushList();
  return out.join('\n');
}

function article(name) {
  return /^[AEIOU]/.test(name) ? `an ${name}` : `a ${name}`;
}

/**
 * The exercise of a lesson in words, as the ladder states it (design.md section 8.1).
 * @param {{ species: string, harvests?: number, grade?: number, primes?: number } | null} ex
 * @returns {string}
 */
export function describeExercise(ex) {
  if (!ex) return 'none';
  const name = SPECIES[ex.species] ? SPECIES[ex.species].title : ex.species;
  if (ex.harvests !== undefined) return ex.harvests === 1 ? `reap ${article(name)}` : `${ex.harvests} ${name} harvests`;
  if (ex.grade !== undefined) return `${article(name)} at grade ${ex.grade.toFixed(2)}`;
  if (ex.primes !== undefined) return ex.primes === 1 ? `a prime ${name}` : `${ex.primes} prime ${name}s`;
  return 'none';
}

/**
 * @param {HTMLElement} el the modal body to fill
 * @param {object} game the Game
 * @param {{ openCatalog?(id?: string): void, openScript?(name: string, source: string): void }} [ctx] the
 *   shell: the Catalog button of a finished lesson, and "Open in a new tab" of a worked answer
 * @returns {{ update(): void, show(id: string): void }}
 */
export function mount(el, game, ctx = {}) {
  el.innerHTML = '<div class="guide"><nav class="guide-nav"></nav><article class="guide-page"></article></div>';
  const nav = el.querySelector('.guide-nav');
  const page = el.querySelector('.guide-page');
  const modal = el.closest('.modal');

  const visible = (p) => p.requires === null || game.unlocked.has(p.requires);
  const linkOk = (id) => visible(PAGE_BY_ID[id]);
  const done = (p) => !!(p.lesson && game.lessonStatus(p.id).done);

  /** The most advanced lesson the player can read: the Guide opens there by default. */
  function latestLesson() {
    let best = null;
    for (const p of PAGES) if (p.lesson && visible(p) && (!best || p.lesson.order > best.lesson.order)) best = p;
    return best ? best.id : PAGES[0].id;
  }

  let current = latestLesson();
  let codes = [];
  const cache = { nav: null, page: null };

  function renderNav() {
    const parts = [];
    for (const section of SECTIONS) {
      let pages = PAGES.filter((p) => p.section === section && visible(p));
      if (!pages.length) continue;
      if (section === 'Lessons') pages = pages.slice().sort((a, b) => a.lesson.order - b.lesson.order);
      parts.push(`<h4>${esc(section)}</h4><ul>`);
      for (const p of pages) {
        const n = p.lesson ? `<span class="n">${p.lesson.order}</span>` : '';
        let mark = '';
        if (p.lesson && game.lessonStatus(p.id).open) {
          mark = done(p) ? '<span class="tick" title="Done">✓</span>'
            : '<span class="tick todo" title="Not marked done yet">·</span>';
        }
        const cls = p.id === current ? ' class="active"' : '';
        parts.push(`<li><button type="button" data-page="${p.id}"${cls}>${n}<span class="t">${esc(p.title)}</span>`
          + `${mark}</button></li>`);
      }
      parts.push('</ul>');
    }
    return parts.join('');
  }

  function renderPage() {
    const p = PAGE_BY_ID[current];
    codes = [];
    if (!visible(p)) {
      const by = BY_ID[p.requires];
      return `<h2>${esc(p.title)}</h2><p class="muted">This page opens with ${esc(by ? by.title : p.requires)}.</p>`;
    }
    if (p.lesson) return renderLesson(p);
    return `<div class="kicker">${esc(p.section)}</div><h2>${esc(p.title)}</h2>`
      + renderMarkdown(p.body, { linkOk, codes });
  }

  /** A lesson page: kicker, title, the four parts, then the exercise, answer and Done boxes. */
  function renderLesson(p) {
    const x = p.lesson;
    const st = game.lessonStatus(p.id);
    let kicker = `Lesson ${x.order}`;
    if (p.requires) kicker += ` · ${esc(BY_ID[p.requires].title)}`;
    let html = `<div class="kicker">${kicker}</div><h2>${esc(p.title)}</h2>`;
    for (const [key, heading] of LESSON_PARTS) {
      html += `<h3>${esc(heading)}</h3>${renderMarkdown(x[key], { linkOk, codes })}`;
    }
    if (x.exercise) {
      html += `<div class="exercise${st.met ? ' met' : ''}"><div>Exercise: ${esc(describeExercise(x.exercise))}`
        + `<span class="progress">${esc(st.progress)}</span></div></div>`;
    }
    html += renderAnswer(p, st);
    html += renderDone(p, st);
    return html;
  }

  function priceText(price) {
    const keys = Object.keys(price);
    if (!keys.length) return 'free';
    return keys.map((k) => `${price[k]} ${k}`).join(', ');
  }

  function renderAnswer(p, st) {
    const a = p.lesson.answer;
    if (!st.answer) {
      const can = game.canBuyAnswer(p.id);
      const title = can.ok ? 'Show the tested script for this lesson' : esc(can.reason);
      return `<div class="answer"><button type="button" class="btn" data-buy="${p.id}" title="${title}"`
        + `${can.ok ? '' : ' disabled'}>Worked answer · ${esc(priceText(a.price))}</button></div>`;
    }
    codes.push(a.code);
    return '<div class="answer bought"><div class="code run">'
      + `<button type="button" class="btn copy" data-copy="${codes.length - 1}" title="Copy this script">Copy</button>`
      + `<pre>${esc(a.code)}</pre></div>`
      + `<button type="button" class="btn" data-open="${p.id}" title="Add it as a new script tab">Open in a new tab</button>`
      + `${renderMarkdown(a.note, { linkOk, codes })}</div>`;
  }

  function renderDone(p, st) {
    if (!st.done) {
      const title = st.met ? 'Mark this lesson done' : 'Meet the exercise first';
      return `<div class="donebox"><button type="button" class="btn${st.met ? ' primary' : ''}" data-done="${p.id}"`
        + ` title="${title}"${st.met ? '' : ' disabled'}>Done</button></div>`;
    }
    const next = nextStep(game.unlocked);
    const link = next
      ? `<span class="next-step">Next: ${esc(next.title)}</span>`
        + `<button type="button" class="btn" data-catalog="${next.id}">Open the Catalog</button>`
      : '';
    return `<div class="donebox finished"><span class="ok">Done ✓</span>${link}</div>`;
  }

  /** What a lesson page shows besides its text, as a string: the page is redrawn when it changes. */
  function lessonKey(p) {
    const st = game.lessonStatus(p.id);
    const next = st.done ? nextStep(game.unlocked) : null;
    return `${st.progress}|${st.met}|${st.done}|${st.answer}|${game.canBuyAnswer(p.id).ok}|${next ? next.id : ''}`;
  }

  function draw(force = false) {
    const ticks = PAGES.filter(done).map((p) => p.id).join(',');
    const navKey = `${current}|${[...game.unlocked].join(',')}|${ticks}`;
    if (force || navKey !== cache.nav) {
      nav.innerHTML = renderNav();
      cache.nav = navKey;
    }
    const cur = PAGE_BY_ID[current];
    const pageKey = `${current}|${game.unlocked.size}|${cur.lesson ? lessonKey(cur) : ''}`;
    if (force || pageKey !== cache.page) {
      const changed = !cache.page || !cache.page.startsWith(`${current}|`);
      const top = page.scrollTop;
      page.innerHTML = renderPage();
      cache.page = pageKey;
      page.scrollTop = changed ? 0 : top;
    }
  }

  /** Shows a page (the modal is opened by the caller). */
  function show(id) {
    if (!PAGE_BY_ID[id]) return;
    current = id;
    draw();
    const btn = nav.querySelector(`[data-page="${id}"]`);
    if (btn && btn.scrollIntoView) btn.scrollIntoView({ block: 'nearest' });
  }

  /** Opens the lesson an entry brings, once ever (design.md section 10). Returns whether it opened. */
  function autoOpen(entryId) {
    const p = lessonFor(entryId);
    if (!p || game.shown.has(p.id)) return false;
    game.shown.add(p.id);
    show(p.id);
    if (modal) modal.hidden = false;
    return true;
  }

  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-page], [data-copy], [data-buy], [data-open], [data-done], [data-catalog]');
    if (!t || !el.contains(t)) return;
    if (t.dataset.page) {
      e.preventDefault();
      show(t.dataset.page);
      return;
    }
    if (t.dataset.buy) {
      game.buyAnswer(t.dataset.buy);
      draw();
      return;
    }
    if (t.dataset.done) {
      game.markDone(t.dataset.done);
      draw();
      return;
    }
    if (t.dataset.catalog) {
      if (ctx.openCatalog) ctx.openCatalog(t.dataset.catalog);
      return;
    }
    if (t.dataset.open) {
      if (ctx.openScript) ctx.openScript(`answer-${t.dataset.open}`, LESSON_BY_ID[t.dataset.open].answer.code);
      return;
    }
    const text = codes[Number(t.dataset.copy)];
    if (text === undefined) return;
    const flash = (label) => {
      t.textContent = label;
      setTimeout(() => { t.textContent = 'Copy'; }, 1200);
    };
    const fallback = () => {
      const pre = t.parentElement.querySelector('pre');
      const range = document.createRange();
      range.selectNodeContents(pre);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      flash('Press Ctrl+C');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(`${text}\n`).then(() => flash('Copied'), fallback);
    } else {
      fallback();
    }
  });

  game.on('unlock', (entry) => autoOpen(entry.id));
  autoOpen(null); // lesson 1 on the first launch
  draw(true);

  return {
    update() {
      if (el.dataset.page) {
        const id = el.dataset.page;
        delete el.dataset.page;
        show(id);
      }
      draw();
    },
    show,
  };
}
