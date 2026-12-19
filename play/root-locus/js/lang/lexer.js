// Lexer: source text to tokens (docs/language.md section 1). DOM-free and deterministic.

import { LangError } from './errors.js';

const KEYWORDS = new Set([
  'and', 'or', 'not', 'is', 'in', 'if', 'elif', 'else', 'while', 'for', 'break', 'continue', 'pass',
  'def', 'return', 'global', 'True', 'False', 'None',
]);

const RESERVED = new Set([
  'class', 'try', 'except', 'finally', 'raise', 'with', 'as', 'lambda', 'yield', 'assert', 'del',
  'import', 'from', 'nonlocal', 'async', 'await',
]);

const OPS3 = ['**=', '//='];
const OPS2 = ['**', '//', '==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '%='];
const OPS1 = '+-*/%<>=()[]{},:.';
const ESCAPES = { n: '\n', t: '\t', '\\': '\\', "'": "'", '"': '"' };
const CLOSERS = { ')': '(', ']': '[', '}': '{' };
const NUMBER_RE = /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;

const isDigit = (c) => c >= '0' && c <= '9';
const isNameStart = (c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_';
const isNameChar = (c) => isNameStart(c) || isDigit(c);

/**
 * Splits source text into tokens `{ type, value, line, col }`.
 * @param {string} source
 * @returns {Array<{type: string, value: any, line: number, col: number}>}
 * @throws {LangError} SyntaxError or IndentationError
 */
export function tokenize(source) {
  const src = String(source).replace(/\r\n?/g, '\n');
  const n = src.length;
  const tokens = [];
  const indents = [0];
  const brackets = []; // { ch, line, col } of each open bracket
  let i = 0;
  let line = 1;
  let lineStart = 0;
  let atLineStart = true;

  const err = (kind, msg, ln, col) => new LangError(kind, msg, ln, { col });
  const push = (type, value, ln, col) => tokens.push({ type, value, line: ln, col });

  while (i < n) {
    if (atLineStart && brackets.length === 0) {
      let j = i;
      let hasTab = false;
      while (src[j] === ' ' || src[j] === '\t') {
        if (src[j] === '\t') hasTab = true;
        j += 1;
      }
      if (j >= n) { i = j; break; }
      if (src[j] === '\n' || src[j] === '#') {
        // blank or comment-only line: emits nothing, whatever its indentation
        while (j < n && src[j] !== '\n') j += 1;
        if (j < n) { j += 1; line += 1; lineStart = j; }
        i = j;
        continue;
      }
      if (hasTab) throw err('IndentationError', 'indent with spaces, not tabs', line, 1);
      const width = j - i;
      const top = indents[indents.length - 1];
      if (width > top) {
        indents.push(width);
        push('INDENT', width, line, 1);
      } else if (width < top) {
        while (indents[indents.length - 1] > width) {
          indents.pop();
          push('DEDENT', width, line, 1);
        }
        if (indents[indents.length - 1] !== width) {
          throw err('IndentationError', 'unindent does not match any outer indentation level', line, 1);
        }
      }
      i = j;
      atLineStart = false;
      continue;
    }

    const c = src[i];
    const col = i - lineStart + 1;

    if (c === ' ' || c === '\t' || c === '\f') { i += 1; continue; }
    if (c === '#') { while (i < n && src[i] !== '\n') i += 1; continue; }
    if (c === '\n') {
      if (brackets.length === 0) {
        push('NEWLINE', '', line, col);
        atLineStart = true;
      }
      i += 1;
      line += 1;
      lineStart = i;
      continue;
    }

    if (isDigit(c) || (c === '.' && isDigit(src[i + 1] || ''))) {
      NUMBER_RE.lastIndex = i;
      const m = NUMBER_RE.exec(src);
      const end = i + m[0].length;
      if (end < n && isNameChar(src[end])) throw err('SyntaxError', 'invalid number', line, col);
      push('NUMBER', Number(m[0]), line, col);
      i = end;
      continue;
    }

    if (isNameStart(c)) {
      let j = i + 1;
      while (j < n && isNameChar(src[j])) j += 1;
      const word = src.slice(i, j);
      if (RESERVED.has(word)) throw err('SyntaxError', `'${word}' is not supported`, line, col);
      push(KEYWORDS.has(word) ? 'KEYWORD' : 'NAME', word, line, col);
      i = j;
      continue;
    }

    if (c === '"' || c === "'") {
      let j = i + 1;
      let out = '';
      for (;;) {
        const d = src[j];
        if (j >= n || d === '\n') throw err('SyntaxError', 'unterminated string literal', line, col);
        if (d === c) break;
        if (d === '\\') {
          const e = src[j + 1];
          if (j + 1 >= n || e === '\n') throw err('SyntaxError', 'unterminated string literal', line, col);
          out += Object.prototype.hasOwnProperty.call(ESCAPES, e) ? ESCAPES[e] : '\\' + e;
          j += 2;
        } else {
          out += d;
          j += 1;
        }
      }
      push('STRING', out, line, col);
      i = j + 1;
      continue;
    }

    if ('([{'.includes(c)) {
      brackets.push({ ch: c, line, col });
    } else if (c === ')' || c === ']' || c === '}') {
      if (brackets.length === 0) throw err('SyntaxError', `unmatched '${c}'`, line, col);
      const open = brackets.pop();
      if (open.ch !== CLOSERS[c]) {
        throw err('SyntaxError', `closing '${c}' does not match opening '${open.ch}' on line ${open.line}`, line, col);
      }
    }

    const three = src.substr(i, 3);
    const two = src.substr(i, 2);
    if (OPS3.includes(three)) {
      push('OP', three, line, col);
      i += 3;
    } else if (OPS2.includes(two)) {
      push('OP', two, line, col);
      i += 2;
    } else if (OPS1.includes(c)) {
      push('OP', c, line, col);
      i += 1;
    } else {
      throw err('SyntaxError', `invalid character '${c}'`, line, col);
    }
  }

  if (brackets.length > 0) {
    const open = brackets[brackets.length - 1];
    throw err('SyntaxError', `'${open.ch}' was never closed`, open.line, open.col);
  }
  const endCol = i - lineStart + 1;
  if (!atLineStart) push('NEWLINE', '', line, endCol);
  while (indents.length > 1) {
    indents.pop();
    push('DEDENT', 0, line, endCol);
  }
  push('EOF', '', line, endCol);
  return tokens;
}
