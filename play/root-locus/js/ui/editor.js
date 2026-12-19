// Editor panel: script tabs, Run / Stop / Step, CodeMirror, the running-line highlight and error marks
// (design.md section 9). CodeMirror 5 is a classic-script global (`CodeMirror`).

import { STARTERS } from '../content/starters.js';

const RUN_CLASS = 'cm-run-line';
const ERR_CLASS = 'cm-err-line';

function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}

/**
 * @param {HTMLElement} el the panel to fill
 * @param {object} game the Game
 * @param {{ paused: boolean, onEdit?: () => void }} [ctx] shell state: `paused` enables Step; `onEdit` is
 *   called after any change to the scripts (tabs or text) so the shell can autosave
 * @returns {{ update(): void, focus(): void }}
 */
export function mount(el, game, ctx = { paused: false }) {
  el.innerHTML = '<div class="editor-wrap"><div class="editor-head"><div class="tabs"></div>'
    + '<button type="button" class="btn primary" data-act="run" title="Ctrl+Enter">Run</button>'
    + '<button type="button" class="btn" data-act="stop">Stop</button>'
    + '<button type="button" class="btn" data-act="step" title="Pause first, then step one statement">Step</button>'
    + '</div><div class="editor-notice" hidden>You&#39;ve edited the running script. Press Restart to run your changes.</div>'
    + '<div class="editor-host"></div></div>';
  const tabsEl = el.querySelector('.tabs');
  const host = el.querySelector('.editor-host');
  const btnRun = el.querySelector('[data-act="run"]');
  const btnStop = el.querySelector('[data-act="stop"]');
  const btnStep = el.querySelector('[data-act="step"]');
  const noticeEl = el.querySelector('.editor-notice');

  const edited = () => { if (ctx.onEdit) ctx.onEdit(); };
  const docs = new Map(); // script name -> CodeMirror.Doc
  let runName = null; // the script last started: its lines carry the run and error marks
  let dismissed = null; // an error object whose mark the player has already edited away
  const marks = { run: null, err: null }; // { doc, line } of each mark now on a line
  let renaming = false;
  let runText = null; // the text of the running script as it was when Run was pressed
  let recheck = true; // set by anything that can change whether the text differs from runText
  let stale = false; // the running script's tab holds text other than runText

  const cm = CodeMirror(host, {
    value: '',
    mode: 'python',
    theme: 'rl',
    lineNumbers: true,
    indentUnit: 4,
    tabSize: 4,
    indentWithTabs: false,
    matchBrackets: true,
    autoCloseBrackets: true,
    styleActiveLine: true,
    extraKeys: {
      'Ctrl-Enter': () => run(),
      'Ctrl-/': 'toggleComment',
      Tab: (c) => (c.somethingSelected() ? c.indentSelection('add') : c.execCommand('insertSoftTab')),
      'Shift-Tab': 'indentLess',
    },
  });

  function docFor(script) {
    let doc = docs.get(script.name);
    if (!doc) {
      doc = CodeMirror.Doc(script.source, 'python');
      doc.on('change', () => {
        script.source = doc.getValue();
        if (marks.err && marks.err.doc === doc) {
          dismissed = game.error;
          setMark('err', null, 0);
        }
        recheck = true;
        edited();
      });
      docs.set(script.name, doc);
    }
    return doc;
  }

  function activeScript() {
    return game.scripts.find((s) => s.name === game.activeScript) || game.scripts[0];
  }

  /** Puts the mark `kind` ('run' | 'err') on a line of a doc, removing it from where it was. */
  function setMark(kind, doc, line) {
    const cls = kind === 'run' ? RUN_CLASS : ERR_CLASS;
    const old = marks[kind];
    if (old && old.doc === doc && old.line === line) return;
    if (old) {
      if (old.line <= old.doc.lineCount()) old.doc.removeLineClass(old.line - 1, 'background', cls);
      marks[kind] = null;
    }
    if (doc && line >= 1 && line <= doc.lineCount()) {
      doc.addLineClass(line - 1, 'background', cls);
      marks[kind] = { doc, line };
    }
  }

  // ---- tabs ----

  let tabsKey = null;

  function renderTabs() {
    const running = game.status === 'running' ? runName : null;
    const key = JSON.stringify([game.scripts.map((s) => s.name), game.activeScript, running]);
    if (key === tabsKey || renaming) return;
    tabsKey = key;
    tabsEl.innerHTML = game.scripts.map((s) => {
      const cls = `tab${s.name === game.activeScript ? ' active' : ''}${s.name === running ? ' running' : ''}`;
      const x = s.name === game.activeScript && game.scripts.length > 1
        ? '<span class="x" data-x="1" title="Delete script">×</span>' : '';
      return `<span class="${cls}" data-name="${esc(s.name)}">${esc(s.name)}${x}</span>`;
    }).join('') + '<span class="tab add" data-add="1" title="New script">+</span>';
  }

  function activate(name) {
    game.activeScript = name;
    cm.swapDoc(docFor(activeScript()));
    tabsKey = null;
    recheck = true;
    edited();
  }

  function uniqueName(base) {
    let i = 2;
    let name = base;
    while (game.scripts.some((s) => s.name === name)) name = `${base}${i++}`;
    return name;
  }

  function addScript() {
    const script = { name: uniqueName('script'), source: STARTERS.blank };
    game.scripts.push(script);
    activate(script.name);
    cm.focus();
  }

  function deleteScript(name) {
    if (game.scripts.length <= 1) return;
    if (!window.confirm(`Delete the script "${name}"?`)) return;
    const i = game.scripts.findIndex((s) => s.name === name);
    game.scripts.splice(i, 1);
    docs.delete(name);
    if (runName === name) runName = null;
    if (game.activeScript === name) activate(game.scripts[Math.min(i, game.scripts.length - 1)].name);
    else tabsKey = null;
    edited();
  }

  function startRename(tab) {
    const old = tab.dataset.name;
    renaming = true;
    const input = document.createElement('input');
    input.value = old;
    input.maxLength = 24;
    tab.textContent = '';
    tab.appendChild(input);
    input.focus();
    input.select();
    let finished = false;
    const finish = (commit) => {
      if (finished) return;
      finished = true;
      renaming = false;
      const name = input.value.trim();
      if (commit && name && name !== old && !game.scripts.some((s) => s.name === name)) {
        const script = game.scripts.find((s) => s.name === old);
        script.name = name;
        docs.set(name, docs.get(old));
        docs.delete(old);
        if (game.activeScript === old) game.activeScript = name;
        if (runName === old) runName = name;
        edited();
      }
      tabsKey = null;
      renderTabs();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
      e.stopPropagation();
    });
    input.addEventListener('blur', () => finish(true));
  }

  tabsEl.addEventListener('click', (e) => {
    if (renaming) return;
    const t = e.target.closest('.tab');
    if (!t) return;
    if (t.dataset.add) addScript();
    else if (e.target.dataset.x) deleteScript(t.dataset.name);
    else if (t.dataset.name !== game.activeScript) activate(t.dataset.name);
  });
  tabsEl.addEventListener('dblclick', (e) => {
    const t = e.target.closest('.tab');
    if (t && t.dataset.name && !renaming) startRename(t);
  });

  // ---- run controls ----

  function run() {
    runName = game.activeScript;
    runText = docFor(activeScript()).getValue();
    recheck = true;
    dismissed = null;
    setMark('err', null, 0);
    return game.run(runName);
  }

  btnRun.addEventListener('click', run);
  btnStop.addEventListener('click', () => game.stop());
  btnStep.addEventListener('click', () => {
    if (game.status !== 'running') run();
    if (game.status === 'running') game.stepStatement();
  });

  game.on('status', () => { tabsKey = null; recheck = true; });

  cm.swapDoc(docFor(activeScript()));

  return {
    update() {
      renderTabs();
      const running = game.status === 'running';
      if (recheck) {
        recheck = false;
        const doc = runName ? docs.get(runName) : null;
        stale = running && doc !== undefined && doc !== null && game.activeScript === runName && doc.getValue() !== runText;
        noticeEl.hidden = !stale;
        btnRun.textContent = stale ? 'Restart' : 'Run';
      }
      btnStop.disabled = !running;
      btnStep.disabled = !ctx.paused;
      const runDoc = runName ? docs.get(runName) : null;
      if (running && runDoc && game.proc) setMark('run', runDoc, game.proc.line);
      else setMark('run', null, 0);
      const err = game.status === 'error' ? game.error : null;
      if (err && err !== dismissed && runDoc && err.line > 0) setMark('err', runDoc, err.line);
    },
    focus() { cm.focus(); },
  };
}
