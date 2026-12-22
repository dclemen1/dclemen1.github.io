// The interface walkthrough (design.md section 9): a highlight ring around one part of the interface at a
// time and a card with a few sentences, Next and Skip. The world is frozen meanwhile (the shell sets
// `ctx.hold`). Styles are in css/menus.css. The text is data, at most 60 words a card.

/**
 * `targets` are CSS selectors; the ring covers their union. `side` is where the card goes relative to the
 * ring: 'right', 'left' or 'below'.
 */
export const STEPS = Object.freeze([
  {
    title: 'The plot and Lumen',
    targets: ['#plot'],
    side: 'left',
    text: 'Lumen, your bot, grows plants here. Every tile has a heater, the rods in its sides. Set it well and '
      + 'the plant stays near the warmth it likes, and grows until you can harvest it. Too cold and it stops growing; too hot for '
      + 'long and it dies. Lumen can only set the heater on the tile it stands on.',
  },
  {
    title: 'The scope',
    targets: ['#scope'],
    side: 'left',
    text: 'The scope draws one plant over time. The dashed line is the setpoint, the level to aim for, and '
      + 'the plant grows only inside the shaded band around it. The warmth line is the plant itself. The '
      + 'heater line is your setting, called the drive, u. Click a tile to pin the scope to its plant.',
  },
  {
    title: 'The editor',
    targets: ['#editor'],
    side: 'right',
    text: 'You tell Lumen what to do by writing a script. The tab named main holds a short one that plants a '
      + 'seed, sets the heater and waits. Lumen follows it one line after another. Click in the text to '
      + 'change it.',
  },
  {
    title: 'Run, Stop and Step',
    targets: ['#editor [data-act="run"]', '#editor [data-act="stop"]', '#editor [data-act="step"]'],
    side: 'below',
    text: 'Run starts the script and Stop ends it. Step runs one statement at a time after you pause. The '
      + 'plot moves only while a script is running, so the plants wait for you whenever you stop. Edits apply '
      + 'when you press Run again.',
  },
  {
    title: 'The top bar',
    targets: ['#topbar'],
    side: 'below',
    text: 'The top bar counts your harvest. A harvest with a high enough grade is a prime, and some things in '
      + 'the Catalog cost primes. It also shows what to buy next and how much of the price you hold, the '
      + 'clock, and the speed buttons. It says paused whenever the plot is frozen.',
  },
  {
    title: 'Catalog and Guide',
    targets: ['#topbar [data-act="catalog"]', '#topbar [data-act="guide"]'],
    side: 'below',
    text: 'The Catalog is where you spend your harvest on new abilities, plants and tiles. Many of them open '
      + 'a new lesson in the Guide, which explains the idea you need next.',
  },
  {
    title: 'Your first lesson',
    targets: ['#topbar [data-act="guide"]'],
    side: 'below',
    text: 'Your first lesson is in the Guide. It explains how the heater and the plant work together, then '
      + 'asks you to harvest one Lagwort. Read it, try it in the editor, and press Done when you have.',
    last: true,
  },
]);

/** The lesson the last card opens. */
export const FIRST_LESSON = 'open-loop';

const CARD_W = 340;
const GAP = 14;
const PAD = 6;

/** The smallest rectangle holding every visible element the selectors match, or null. */
function unionRect(selectors) {
  let box = null;
  for (const sel of selectors) {
    for (const node of document.querySelectorAll(sel)) {
      const r = node.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      box = box ? {
        left: Math.min(box.left, r.left), top: Math.min(box.top, r.top),
        right: Math.max(box.right, r.right), bottom: Math.max(box.bottom, r.bottom),
      } : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    }
  }
  return box;
}

/**
 * @param {object} game the Game (`game.settings.walkthroughDone` is written when the tour ends)
 * @param {{ hold?: boolean, openGuide(pageId?: string): void, saveNow?(): void }} ctx shell state and actions;
 *   `hold` is set while the walkthrough is up
 * @returns {{ start(from?: number): void, finish(): void, isActive(): boolean }}
 */
export function mount(game, ctx) {
  const root = document.createElement('div');
  root.id = 'walkthrough';
  root.className = 'wt';
  root.hidden = true;
  root.innerHTML = '<div class="wt-ring"></div><div class="wt-card" role="dialog" aria-label="Walkthrough">'
    + '<div class="wt-count"></div><h3 class="wt-title"></h3><p class="wt-text"></p>'
    + '<div class="wt-actions"><button type="button" class="btn" data-act="skip">Skip</button>'
    + '<button type="button" class="btn primary" data-act="next">Next</button></div></div>';
  document.body.appendChild(root);
  const ring = root.querySelector('.wt-ring');
  const card = root.querySelector('.wt-card');
  const countEl = root.querySelector('.wt-count');
  const titleEl = root.querySelector('.wt-title');
  const textEl = root.querySelector('.wt-text');
  const nextBtn = root.querySelector('[data-act="next"]');
  const skipBtn = root.querySelector('[data-act="skip"]');
  let index = 0;

  function place() {
    const step = STEPS[index];
    const box = unionRect(step.targets) || { left: 0, top: 0, right: 0, bottom: 0 };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    ring.style.left = `${box.left - PAD}px`;
    ring.style.top = `${box.top - PAD}px`;
    ring.style.width = `${box.right - box.left + 2 * PAD}px`;
    ring.style.height = `${box.bottom - box.top + 2 * PAD}px`;
    const h = card.offsetHeight;
    let x;
    let y;
    if (step.side === 'below') {
      x = box.left;
      y = box.bottom + PAD + GAP;
    } else if (step.side === 'left') {
      x = box.left - PAD - GAP - CARD_W;
      y = (box.top + box.bottom) / 2 - h / 2;
    } else {
      x = box.right + PAD + GAP;
      y = (box.top + box.bottom) / 2 - h / 2;
    }
    x = Math.max(GAP, Math.min(x, vw - CARD_W - GAP));
    y = Math.max(GAP, Math.min(y, vh - h - GAP));
    card.style.left = `${x}px`;
    card.style.top = `${y}px`;
  }

  function show(i) {
    index = i;
    const step = STEPS[i];
    countEl.textContent = `${i + 1} of ${STEPS.length}`;
    titleEl.textContent = step.title;
    textEl.textContent = step.text;
    nextBtn.textContent = step.last ? 'Open lesson 1' : 'Next';
    skipBtn.hidden = !!step.last;
    place();
  }

  /** Ends the tour: records it, hands the world back and opens lesson 1. */
  function finish() {
    root.hidden = true;
    ctx.hold = false;
    game.settings.walkthroughDone = true;
    if (ctx.saveNow) ctx.saveNow();
    ctx.openGuide(FIRST_LESSON);
  }

  nextBtn.addEventListener('click', () => {
    if (index >= STEPS.length - 1) finish();
    else show(index + 1);
  });
  skipBtn.addEventListener('click', finish);
  window.addEventListener('resize', () => { if (!root.hidden) place(); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !root.hidden) finish(); });

  return {
    start(from = 0) {
      ctx.hold = true;
      root.hidden = false;
      show(Math.max(0, Math.min(from, STEPS.length - 1)));
    },
    finish,
    isActive: () => !root.hidden,
  };
}
