// The one error type of the scripting language (docs/language.md section 7).

/** Every error kind a script can raise. */
export const KINDS = [
  'SyntaxError', 'IndentationError', 'LockedError', 'NameError', 'TypeError', 'ValueError',
  'IndexError', 'KeyError', 'ZeroDivisionError', 'AttributeError', 'RecursionError', 'MemoryError',
  'RuntimeError',
];

export class LangError extends Error {
  /**
   * @param {string} kind one of KINDS
   * @param {string} message text after the kind, in Python's wording
   * @param {number} [line] 1-based source line; 0 when not known yet (the interpreter fills it in)
   * @param {{ col?: number, feature?: string, trace?: Array<{fn: string, line: number}> }} [extra]
   */
  constructor(kind, message, line = 0, extra = {}) {
    super(message);
    this.name = 'LangError';
    this.kind = kind;
    this.line = line;
    if (extra.col !== undefined) this.col = extra.col;
    if (extra.feature !== undefined) this.feature = extra.feature;
    this.trace = extra.trace || [];
  }
}
