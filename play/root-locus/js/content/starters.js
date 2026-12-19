// Starter scripts: what the editor holds for a new game and for a new tab (design.md section 11).

import { DEFAULT_SCRIPT } from '../game/game.js';

/** Starter sources by key: `main` is the new game's script, `blank` fills a freshly added tab. */
export const STARTERS = Object.freeze({
  main: DEFAULT_SCRIPT,
  blank: '# A new script. Ctrl+Enter runs it.\n',
});
