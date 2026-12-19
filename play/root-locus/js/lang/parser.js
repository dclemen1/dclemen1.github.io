// Parser: tokens to the syntax tree of docs/language.md section 3, with the feature gates of section 4.
// Recursive descent. DOM-free and deterministic.

import { LangError } from './errors.js';
import { tokenize } from './lexer.js';

/** Feature id -> title shown in the "needs the <Title> unlock" message. */
export const FEATURE_TITLES = {
  loops: 'Loops',
  branches: 'Branches',
  arithmetic: 'Arithmetic',
  variables: 'Variables',
  functions: 'Functions',
  forloops: 'For loops',
  sequences: 'Sequences',
  dicts: 'Dictionaries',
};

const AUGOPS = new Set(['+=', '-=', '*=', '/=', '//=', '%=', '**=']);
const CMPS = new Set(['==', '!=', '<', '<=', '>', '>=']);
// Tokens that end an expression list, so a comma just before them is a trailing comma.
const LIST_END = new Set(['=', ')', ']', '}', ':']);

/**
 * Parses source text into a Program.
 * @param {string} source
 * @param {Set<string>} [features] unlocked feature ids; when omitted every construct is allowed
 * @returns {{type: 'Program', line: number, body: object[]}}
 * @throws {LangError} SyntaxError, IndentationError or LockedError
 */
export function parse(source, features) {
  const set = features === undefined || features === null ? null
    : features instanceof Set ? features : new Set(features);
  return new Parser(tokenize(source), set).parseProgram();
}

class Parser {
  constructor(tokens, features) {
    this.tokens = tokens;
    this.pos = 0;
    this.features = features; // null means everything is unlocked
    this.blockDepth = 0;
    this.loopDepth = 0;
    this.inDef = false;
    this.params = null; // Set of parameter names of the def being parsed
  }

  // ---- token helpers ----

  peek(offset = 0) {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  next() {
    const tok = this.tokens[this.pos];
    if (tok.type !== 'EOF') this.pos += 1;
    return tok;
  }

  isOp(value, offset = 0) {
    const t = this.peek(offset);
    return t.type === 'OP' && t.value === value;
  }

  isKw(value, offset = 0) {
    const t = this.peek(offset);
    return t.type === 'KEYWORD' && t.value === value;
  }

  fail(message, tok = this.peek(), kind = 'SyntaxError') {
    return new LangError(kind, message, tok.line, { col: tok.col });
  }

  expectOp(value) {
    if (!this.isOp(value)) throw this.fail(value === ':' ? "expected ':'" : `expected '${value}'`);
    return this.next();
  }

  expectKw(value) {
    if (!this.isKw(value)) throw this.fail(`expected '${value}'`);
    return this.next();
  }

  expectNewline() {
    if (this.peek().type !== 'NEWLINE') throw this.fail('invalid syntax');
    this.next();
  }

  /** Throws LockedError unless `feature` is unlocked. */
  need(feature, construct, tok) {
    if (this.features === null || this.features.has(feature)) return;
    throw new LangError('LockedError', `\`${construct}\` needs the ${FEATURE_TITLES[feature]} unlock`,
      tok.line, { col: tok.col, feature });
  }

  // ---- statements ----

  parseProgram() {
    const body = [];
    while (this.peek().type !== 'EOF') body.push(this.parseStatement());
    return { type: 'Program', line: 1, body };
  }

  parseStatement() {
    const tok = this.peek();
    if (tok.type === 'INDENT') throw this.fail('unexpected indent', tok, 'IndentationError');
    if (tok.type === 'KEYWORD') {
      switch (tok.value) {
        case 'if': return this.parseIf();
        case 'while': return this.parseWhile();
        case 'for': return this.parseFor();
        case 'def': return this.parseDef();
        default: break;
      }
    }
    const stmt = this.parseSimple();
    this.expectNewline();
    return stmt;
  }

  /** block := NEWLINE INDENT statement+ DEDENT | simple NEWLINE */
  parseBlock(header) {
    if (this.peek().type === 'NEWLINE') {
      this.next();
      const tok = this.peek();
      if (tok.type !== 'INDENT') {
        const at = tok.type === 'EOF' ? header : tok;
        throw this.fail('expected an indented block', at, 'IndentationError');
      }
      this.next();
      this.blockDepth += 1;
      const body = [];
      while (this.peek().type !== 'DEDENT' && this.peek().type !== 'EOF') body.push(this.parseStatement());
      if (this.peek().type === 'DEDENT') this.next();
      this.blockDepth -= 1;
      return body;
    }
    const stmt = this.parseSimple();
    this.expectNewline();
    return [stmt];
  }

  parseIf() {
    const tok = this.next(); // 'if' or 'elif'
    this.need('branches', 'if', tok);
    const test = this.parseExpr();
    this.expectOp(':');
    const body = this.parseBlock(tok);
    let orelse = [];
    if (this.isKw('elif')) {
      orelse = [this.parseIf()];
    } else if (this.isKw('else')) {
      const elseTok = this.next();
      this.expectOp(':');
      orelse = this.parseBlock(elseTok);
    }
    return { type: 'If', line: tok.line, test, body, orelse };
  }

  parseWhile() {
    const tok = this.next();
    this.need('loops', 'while', tok);
    const test = this.parseExpr();
    this.expectOp(':');
    this.loopDepth += 1;
    const body = this.parseBlock(tok);
    this.loopDepth -= 1;
    return { type: 'While', line: tok.line, test, body };
  }

  parseFor() {
    const tok = this.next();
    this.need('forloops', 'for', tok);
    const targets = [];
    let trailing = false;
    for (;;) {
      targets.push(this.toTarget(this.parsePostfix()));
      if (!this.isOp(',')) break;
      this.next();
      if (this.isKw('in')) { trailing = true; break; }
    }
    if (targets.length > 1 || trailing) {
      if (targets.length === 1) throw this.fail('unpacking a single target is not supported', tok);
      this.need('sequences', 'unpacking', tok);
    }
    this.expectKw('in');
    const iter = this.parseExprList();
    this.expectOp(':');
    this.loopDepth += 1;
    const body = this.parseBlock(tok);
    this.loopDepth -= 1;
    return { type: 'For', line: tok.line, targets, iter, body };
  }

  parseDef() {
    const tok = this.next();
    this.need('functions', 'def', tok);
    if (this.blockDepth > 0) throw this.fail("'def' is only allowed at the top level", tok);
    const nameTok = this.next();
    if (nameTok.type !== 'NAME') throw this.fail('expected a function name', nameTok);
    this.expectOp('(');
    const params = [];
    const seen = new Set();
    if (!this.isOp(')')) {
      for (;;) {
        const p = this.next();
        if (p.type !== 'NAME') throw this.fail('expected a parameter name', p);
        if (seen.has(p.value)) throw this.fail(`duplicate parameter '${p.value}'`, p);
        seen.add(p.value);
        let def = null;
        if (this.isOp('=')) {
          this.next();
          def = this.parseExpr();
        } else if (params.length > 0 && params[params.length - 1].default !== null) {
          throw this.fail('non-default parameter follows default parameter', p);
        }
        params.push({ name: p.value, default: def });
        if (!this.isOp(',')) break;
        this.next();
      }
    }
    this.expectOp(')');
    this.expectOp(':');
    const savedParams = this.params;
    this.params = seen;
    this.inDef = true;
    const body = this.parseBlock(tok);
    this.inDef = false;
    this.params = savedParams;
    return { type: 'Def', line: tok.line, name: nameTok.value, params, body, locals: collectLocals(body, params) };
  }

  parseSimple() {
    const tok = this.peek();
    if (tok.type === 'KEYWORD') {
      switch (tok.value) {
        case 'pass':
          this.next();
          return { type: 'Pass', line: tok.line };
        case 'break':
        case 'continue':
          this.next();
          this.need('loops', tok.value, tok);
          if (this.loopDepth === 0) throw this.fail(`'${tok.value}' outside loop`, tok);
          return { type: tok.value === 'break' ? 'Break' : 'Continue', line: tok.line };
        case 'return': {
          this.next();
          this.need('functions', 'return', tok);
          if (!this.inDef) throw this.fail("'return' outside function", tok);
          let value = null;
          if (this.peek().type !== 'NEWLINE') value = this.parseExprList();
          return { type: 'Return', line: tok.line, value };
        }
        case 'global': {
          this.next();
          this.need('functions', 'global', tok);
          if (!this.inDef) throw this.fail("'global' outside function", tok);
          const names = [];
          for (;;) {
            const n = this.next();
            if (n.type !== 'NAME') throw this.fail('expected a name', n);
            if (this.params.has(n.value)) throw this.fail(`name '${n.value}' is parameter and global`, n);
            names.push(n.value);
            if (!this.isOp(',')) break;
            this.next();
          }
          return { type: 'Global', line: tok.line, names };
        }
        default: break;
      }
    }
    return this.parseExprOrAssign();
  }

  parseExprOrAssign() {
    const startTok = this.peek();
    const lhs = this.parseExprItems();
    const multi = lhs.items.length > 1 || lhs.trailing;

    if (this.isOp('=')) {
      const eq = this.next();
      const targets = lhs.items.map((e) => this.toTarget(e));
      if (multi && targets.length === 1) throw this.fail('unpacking a single target is not supported', startTok);
      if (targets.some((t) => t.type === 'Name')) this.need('variables', 'assignment', eq);
      if (multi) this.need('sequences', 'unpacking', eq);
      const rhs = this.parseExprItems();
      if (this.isOp('=')) throw this.fail('chained assignment is not supported');
      return { type: 'Assign', line: startTok.line, targets, value: this.makeExpr(rhs, startTok) };
    }

    if (this.peek().type === 'OP' && AUGOPS.has(this.peek().value)) {
      const opTok = this.next();
      if (multi) throw this.fail('illegal expression for augmented assignment', startTok);
      const target = this.toTarget(lhs.items[0]);
      this.need('variables', opTok.value, opTok);
      this.need('arithmetic', opTok.value, opTok);
      const value = this.parseExpr();
      return { type: 'AugAssign', line: startTok.line, target, op: opTok.value.slice(0, -1), value };
    }

    return { type: 'ExprStmt', line: startTok.line, expr: this.makeExpr(lhs, startTok) };
  }

  /** Checks that an expression can be assigned to and returns it. */
  toTarget(node) {
    if (node.type === 'Name' || node.type === 'Index') return node;
    const what = {
      Num: 'literal', Str: 'literal', Const: 'literal', Call: 'function call', Method: 'method call',
      Tuple: 'tuple', List: 'list', Dict: 'dict', Slice: 'slice', Compare: 'comparison', IfExp: 'conditional expression',
    }[node.type] || 'expression';
    throw new LangError('SyntaxError', `cannot assign to ${what}`, node.line);
  }

  // ---- expressions ----

  /** exprlist items: returns the parsed expressions and whether a trailing comma was seen. */
  parseExprItems() {
    const items = [this.parseExpr()];
    let trailing = false;
    while (this.isOp(',')) {
      this.next();
      const t = this.peek();
      if (t.type === 'NEWLINE' || t.type === 'EOF' || (t.type === 'OP' && LIST_END.has(t.value))) {
        trailing = true;
        break;
      }
      items.push(this.parseExpr());
    }
    return { items, trailing };
  }

  /** Two or more items, or a trailing comma, make a tuple. */
  makeExpr({ items, trailing }, tok) {
    if (items.length === 1 && !trailing) return items[0];
    this.need('sequences', 'tuple', tok);
    return { type: 'Tuple', line: items[0].line, items };
  }

  parseExprList() {
    const tok = this.peek();
    return this.makeExpr(this.parseExprItems(), tok);
  }

  parseExpr() {
    const body = this.parseOr();
    if (this.isKw('if')) {
      const tok = this.next();
      this.need('branches', 'x if c else y', tok);
      const test = this.parseOr();
      this.expectKw('else');
      const orelse = this.parseExpr();
      return { type: 'IfExp', line: body.line, test, body, orelse };
    }
    return body;
  }

  parseOr() {
    let left = this.parseAnd();
    while (this.isKw('or')) {
      const tok = this.next();
      this.need('branches', 'or', tok);
      left = { type: 'BoolOp', line: left.line, op: 'or', left, right: this.parseAnd() };
    }
    return left;
  }

  parseAnd() {
    let left = this.parseNot();
    while (this.isKw('and')) {
      const tok = this.next();
      this.need('branches', 'and', tok);
      left = { type: 'BoolOp', line: left.line, op: 'and', left, right: this.parseNot() };
    }
    return left;
  }

  parseNot() {
    if (this.isKw('not')) {
      const tok = this.next();
      this.need('branches', 'not', tok);
      return { type: 'Unary', line: tok.line, op: 'not', operand: this.parseNot() };
    }
    return this.parseCompare();
  }

  parseCompare() {
    const first = this.parseArith();
    const ops = [];
    const rest = [];
    for (;;) {
      const tok = this.peek();
      let op = null;
      let feature = 'branches';
      if (tok.type === 'OP' && CMPS.has(tok.value)) {
        op = tok.value;
        this.next();
      } else if (this.isKw('in')) {
        op = 'in';
        feature = 'sequences';
        this.next();
      } else if (this.isKw('not') && this.isKw('in', 1)) {
        op = 'not in';
        feature = 'sequences';
        this.next();
        this.next();
      } else if (this.isKw('is')) {
        this.next();
        op = 'is';
        if (this.isKw('not')) {
          this.next();
          op = 'is not';
        }
      } else {
        break;
      }
      this.need(feature, op, tok);
      ops.push(op);
      rest.push(this.parseArith());
    }
    if (ops.length === 0) return first;
    return { type: 'Compare', line: first.line, first, ops, rest };
  }

  parseArith() {
    let left = this.parseTerm();
    while (this.isOp('+') || this.isOp('-')) {
      const tok = this.next();
      this.need('arithmetic', tok.value, tok);
      left = { type: 'Binary', line: left.line, op: tok.value, left, right: this.parseTerm() };
    }
    return left;
  }

  parseTerm() {
    let left = this.parseFactor();
    while (this.isOp('*') || this.isOp('/') || this.isOp('//') || this.isOp('%')) {
      const tok = this.next();
      this.need('arithmetic', tok.value, tok);
      left = { type: 'Binary', line: left.line, op: tok.value, left, right: this.parseFactor() };
    }
    return left;
  }

  parseFactor() {
    if (this.isOp('-') || this.isOp('+')) {
      const tok = this.next();
      const startTok = this.peek();
      const startPos = this.pos;
      const operand = this.parseFactor();
      // A sign applied directly to a NUMBER token folds into the literal (free, needs no unlock).
      if (startTok.type === 'NUMBER' && operand.type === 'Num' && this.pos === startPos + 1) {
        return { type: 'Num', line: tok.line, value: tok.value === '-' ? -operand.value : operand.value };
      }
      this.need('arithmetic', tok.value, tok);
      return { type: 'Unary', line: tok.line, op: tok.value, operand };
    }
    return this.parsePower();
  }

  parsePower() {
    const base = this.parsePostfix();
    if (this.isOp('**')) {
      const tok = this.next();
      this.need('arithmetic', '**', tok);
      return { type: 'Binary', line: base.line, op: '**', left: base, right: this.parseFactor() };
    }
    return base;
  }

  parsePostfix() {
    let node = this.parseAtom();
    for (;;) {
      const tok = this.peek();
      if (this.isOp('(')) {
        this.next();
        node = { type: 'Call', line: node.line, func: node, args: this.parseArgs(')') };
      } else if (this.isOp('[')) {
        this.next();
        node = this.parseSubscript(node, tok);
      } else if (this.isOp('.')) {
        this.next();
        this.need('sequences', 'method call', tok);
        const nameTok = this.next();
        if (nameTok.type !== 'NAME') throw this.fail('expected a method name', nameTok);
        if (!this.isOp('(')) throw this.fail('attribute access is not supported, only method calls', nameTok);
        this.next();
        node = { type: 'Method', line: node.line, obj: node, name: nameTok.value, args: this.parseArgs(')') };
      } else {
        return node;
      }
    }
  }

  /** After '[': an index or a slice. */
  parseSubscript(obj, open) {
    let lo = null;
    if (!this.isOp(':')) lo = this.parseExpr();
    if (this.isOp(':')) {
      this.next();
      this.need('sequences', 'slicing', open);
      let hi = null;
      if (!this.isOp(']') && !this.isOp(':')) hi = this.parseExpr();
      if (this.isOp(':')) throw this.fail('slices with a step are not supported');
      this.expectOp(']');
      return { type: 'Slice', line: obj.line, obj, lo, hi };
    }
    this.need('sequences', 'indexing', open);
    this.expectOp(']');
    return { type: 'Index', line: obj.line, obj, index: lo };
  }

  /** Comma-separated expressions up to the closing bracket, which is consumed. */
  parseArgs(close) {
    const args = [];
    while (!this.isOp(close)) {
      args.push(this.parseExpr());
      if (this.isOp('=')) throw this.fail('keyword arguments are not supported');
      if (this.isKw('for')) throw this.fail('comprehensions are not supported');
      if (!this.isOp(',')) break;
      this.next();
    }
    this.expectOp(close);
    return args;
  }

  parseAtom() {
    const tok = this.peek();
    switch (tok.type) {
      case 'NUMBER':
        this.next();
        return { type: 'Num', line: tok.line, value: tok.value };
      case 'STRING':
        this.next();
        return { type: 'Str', line: tok.line, value: tok.value };
      case 'NAME':
        this.next();
        return { type: 'Name', line: tok.line, id: tok.value };
      case 'KEYWORD':
        if (tok.value === 'True' || tok.value === 'False' || tok.value === 'None') {
          this.next();
          return { type: 'Const', line: tok.line, value: tok.value === 'True' ? true : tok.value === 'False' ? false : null };
        }
        break;
      case 'OP':
        if (tok.value === '(') return this.parseParen();
        if (tok.value === '[') {
          this.next();
          this.need('sequences', 'list', tok);
          return { type: 'List', line: tok.line, items: this.parseArgs(']') };
        }
        if (tok.value === '{') return this.parseDict();
        break;
      default: break;
    }
    throw this.fail('invalid syntax');
  }

  parseParen() {
    const open = this.next();
    if (this.isOp(')')) {
      this.next();
      this.need('sequences', 'tuple', open);
      return { type: 'Tuple', line: open.line, items: [] };
    }
    const list = this.parseExprItems();
    if (this.isKw('for')) throw this.fail('comprehensions are not supported');
    this.expectOp(')');
    if (list.items.length === 1 && !list.trailing) return list.items[0]; // grouping
    this.need('sequences', 'tuple', open);
    return { type: 'Tuple', line: open.line, items: list.items };
  }

  parseDict() {
    const open = this.next();
    this.need('dicts', 'dict', open);
    const keys = [];
    const values = [];
    while (!this.isOp('}')) {
      keys.push(this.parseExpr());
      this.expectOp(':');
      values.push(this.parseExpr());
      if (this.isKw('for')) throw this.fail('comprehensions are not supported');
      if (!this.isOp(',')) break;
      this.next();
    }
    this.expectOp('}');
    return { type: 'Dict', line: open.line, keys, values };
  }
}

/**
 * Names local to a function: its parameters plus every name its body assigns (assignment, augmented
 * assignment, for target), minus names declared `global`.
 * @returns {Set<string>}
 */
function collectLocals(body, params) {
  const assigned = new Set(params.map((p) => p.name));
  const globals = new Set();
  const addTarget = (t) => { if (t.type === 'Name') assigned.add(t.id); };
  const walk = (stmts) => {
    for (const s of stmts) {
      switch (s.type) {
        case 'Assign': s.targets.forEach(addTarget); break;
        case 'AugAssign': addTarget(s.target); break;
        case 'For': s.targets.forEach(addTarget); walk(s.body); break;
        case 'While': walk(s.body); break;
        case 'If': walk(s.body); walk(s.orelse); break;
        case 'Global': s.names.forEach((n) => globals.add(n)); break;
        default: break;
      }
    }
  };
  walk(body);
  for (const g of globals) assigned.delete(g);
  return assigned;
}
