// Console view: the game's log, newest at the bottom (design.md section 9).

/** Formats a simulation time as mm:ss.s. */
export function formatStamp(t) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}

/**
 * @param {HTMLElement} el the panel to fill
 * @param {object} game the Game
 * @returns {{ update(): void }}
 */
export function mount(el, game) {
  el.innerHTML = '<div class="console-wrap"><div class="console-head"><h3>Console</h3>'
    + '<button type="button" class="btn" data-act="clear">Clear</button></div>'
    + '<div class="console-body"></div></div>';
  const body = el.querySelector('.console-body');
  let lastEntry = null; // the newest log entry already shown; a clear moves it to the newest entry

  function line(entry) {
    const div = document.createElement('div');
    div.className = `cl ${entry.kind}`;
    const ts = document.createElement('span');
    ts.className = 'ts';
    ts.textContent = formatStamp(entry.t);
    div.append(ts, document.createTextNode(entry.text));
    return div;
  }

  el.querySelector('[data-act="clear"]').addEventListener('click', () => {
    body.textContent = '';
    lastEntry = game.log.length ? game.log[game.log.length - 1] : null;
  });

  return {
    update() {
      const log = game.log;
      const newest = log.length ? log[log.length - 1] : null;
      if (newest === lastEntry) return;
      let from = 0;
      if (lastEntry) {
        const i = log.lastIndexOf(lastEntry);
        if (i >= 0) from = i + 1;
        else body.textContent = ''; // the shown tail was trimmed away: everything now in the log is newer
      }
      const stick = body.scrollTop + body.clientHeight >= body.scrollHeight - 8;
      for (let i = from; i < log.length; i += 1) body.appendChild(line(log[i]));
      while (body.childElementCount > 500) body.removeChild(body.firstChild);
      lastEntry = newest;
      if (stick) body.scrollTop = body.scrollHeight;
    },
  };
}
