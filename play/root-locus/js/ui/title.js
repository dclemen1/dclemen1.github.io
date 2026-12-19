// Title screen, Settings panel and Credits panel (design.md section 9). The title screen is shown on every
// launch over the dimmed game; Settings is also opened from the in-game Menu. Styles are in css/menus.css.

import { BUS_NAMES, audioSettings } from './audio.js';

const CREDITS = [
  ['Root Locus', 'An original single-player programming game, conceived and directed by its author.'],
  ['Made with Claude', 'Claude, an AI model by Anthropic, wrote the code, the lessons and the Field Guide, and made the art '
    + "and the sounds in code, from the author's direction and choices."],
  ['CodeMirror 5', 'The script editor. MIT licence. Copyright Marijn Haverbeke and others.'],
  ['KaTeX 0.16.11', 'Typesets the maths in the Field Guide, with its fonts. MIT licence. Copyright Khan Academy and other contributors.'],
  ['Sounds', 'Every sound and the music are original, synthesized in code. There are no sound files.'],
];

const BUS_LABELS = {
  master: ['Master', 'Overall volume.'],
  effects: ['Effects', 'Sowing, reaping, steps and the other sounds of actions.'],
  ambience: ['Ambience', "The air, the drips and the plants' hum."],
  music: ['Music', 'A slow pad. Off until you unmute it.'],
};

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** A panel built like the shell's modals, but above the title screen. */
function makePanel(id, title, bodyHtml) {
  const root = document.createElement('div');
  root.id = id;
  root.className = 'modal menu-panel';
  root.hidden = true;
  root.innerHTML = `<div class="modal-panel panel-small" role="dialog" aria-label="${esc(title)}">`
    + `<div class="modal-head"><h2>${esc(title)}</h2><button type="button" class="btn modal-close">Close</button></div>`
    + `<div class="modal-body panel-text">${bodyHtml}</div></div>`;
  document.body.appendChild(root);
  const panel = {
    root,
    body: root.querySelector('.modal-body'),
    isOpen: () => !root.hidden,
    open() { root.hidden = false; },
    close() { root.hidden = true; },
  };
  root.querySelector('.modal-close').addEventListener('click', panel.close);
  root.addEventListener('mousedown', (e) => { if (e.target === root) panel.close(); });
  return panel;
}

/**
 * Builds the title screen, the Settings panel and the Credits panel, all hidden.
 * @param {object} game the Game (`game.settings` holds the options)
 * @param {{ startGame(): void, continueGame(): void, newGame(): void, replayWalkthrough(): void }} actions
 *   what the buttons do; the shell decides (it owns the save, the confirmation and the walkthrough)
 * @param {{ hasSave: boolean, audio?: object }} options whether a save existed at launch; `audio` is the
 *   engine from audio.js (absent in smoke mode and shots, where the sliders still show and save)
 * @returns {{ show(): void, hide(): void, isOpen(): boolean, openSettings(): void, openCredits(): void,
 *   closePanels(): void }}
 */
export function mount(game, actions, { hasSave, audio = null }) {
  const root = document.createElement('div');
  root.id = 'title';
  root.className = 'title-screen';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Root Locus');
  root.innerHTML = '<div class="title-box"><h1 class="title-name">Root Locus</h1>'
    + '<p class="title-tagline">Write the script. Keep the plants steady.</p>'
    + '<div class="title-menu">'
    + (hasSave
      ? '<button type="button" class="btn primary title-btn" data-act="continue">Continue</button>'
        + '<button type="button" class="btn title-btn" data-act="new">New game</button>'
      : '<button type="button" class="btn primary title-btn" data-act="start">Start</button>')
    + '<button type="button" class="btn title-btn" data-act="settings">Settings</button>'
    + '<button type="button" class="btn title-btn" data-act="credits">Credits</button></div></div>';
  document.body.appendChild(root);

  const settings = makePanel('modal-settings', 'Settings',
    '<div class="setting-row"><div class="setting-label"><b>Walkthrough</b>'
    + '<span class="setting-note" data-f="walk-note"></span></div>'
    + '<button type="button" class="btn" data-act="replay">Show it again</button></div>'
    + '<h3 class="setting-head">Sound</h3>'
    + BUS_NAMES.map((k) => `<div class="setting-row sound-row" data-bus="${k}">`
      + `<div class="setting-label"><b>${BUS_LABELS[k][0]}</b><span class="setting-note">${esc(BUS_LABELS[k][1])}</span></div>`
      + '<input type="range" min="0" max="100" step="1" aria-label="volume">'
      + '<span class="sound-val"></span>'
      + '<button type="button" class="btn" data-act="mute">Mute</button></div>').join(''));
  const credits = makePanel('modal-credits', 'Credits',
    `<dl class="credits">${CREDITS.map(([n, t]) => `<dt>${esc(n)}</dt><dd>${esc(t)}</dd>`).join('')}</dl>`);
  const walkNote = settings.body.querySelector('[data-f="walk-note"]');

  // Sound sliders: show the saved values (BUS_DEFAULTS where missing), apply changes at once, save them.
  const rows = [...settings.body.querySelectorAll('.sound-row')];
  const showSound = () => {
    const cur = audioSettings(game.settings.audio);
    for (const row of rows) {
      const v = cur[row.dataset.bus];
      row.querySelector('input').value = Math.round(v.volume * 100);
      row.querySelector('.sound-val').textContent = v.muted ? 'muted' : Math.round(v.volume * 100);
      const m = row.querySelector('[data-act="mute"]');
      m.textContent = v.muted ? 'Unmute' : 'Mute';
      m.classList.toggle('on', v.muted);
    }
  };
  const changeSound = (bus, patch) => {
    const cur = audioSettings(game.settings.audio);
    cur[bus] = { ...cur[bus], ...patch };
    game.settings.audio = cur;
    if (audio) audio.applySettings(cur);
    showSound();
    if (actions.settingsChanged) actions.settingsChanged();
  };
  for (const row of rows) {
    const bus = row.dataset.bus;
    row.querySelector('input').addEventListener('input', (e) => changeSound(bus, { volume: Number(e.target.value) / 100 }));
    row.querySelector('[data-act="mute"]').addEventListener('click', () => {
      changeSound(bus, { muted: !audioSettings(game.settings.audio)[bus].muted });
    });
  }
  showSound();

  const openSettings = () => {
    showSound();
    walkNote.textContent = game.settings.walkthroughDone
      ? 'A short tour of the interface. You have seen it.' : 'A short tour of the interface.';
    credits.close();
    settings.open();
  };
  const openCredits = () => { settings.close(); credits.open(); };
  const closePanels = () => { settings.close(); credits.close(); };

  root.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const name = act.dataset.act;
    if (name === 'start') actions.startGame();
    else if (name === 'continue') actions.continueGame();
    else if (name === 'new') actions.newGame();
    else if (name === 'settings') openSettings();
    else if (name === 'credits') openCredits();
  });
  settings.body.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="replay"]')) actions.replayWalkthrough();
  });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePanels(); });

  return {
    show() { root.hidden = false; },
    hide() { root.hidden = true; },
    isOpen: () => !root.hidden,
    openSettings,
    openCredits,
    closePanels,
  };
}
