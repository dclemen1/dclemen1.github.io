// Tree-walking interpreter built from generator functions (docs/language.md sections 5, 6 and 8).
// Every exec/eval method is a generator that yields events; calls between them use `yield*`.
// DOM-free, synchronous and deterministic.

import { LangError } from './errors.js';
import { parse } from './parser.js';
import { TICKS, LIMITS } from './costs.js';
import { BUILTIN_FEATURES, lockedError, makeBuiltins } from './builtins.js';
import {
  Builtin, Dict, Func, Tuple, ITER_END, binary, callMethod, compare, getIndex, getSlice, iterate, setIndex,
  truthy, typeName, unary,
} from './values.js';

/**
 * Parses a script for the given unlocked features.
 * @param {string} source
 * @param {Set<string>|string[]} [features] unlocked feature ids; omitted means everything is unlocked
 * @returns {object} an opaque Program for `new Process(program, host)`
 * @throws {LangError} SyntaxError, IndentationError or LockedError
 */
export function compile(source, features) {
  const set = features === undefined || features === null ? null
    : features instanceof Set ? features : new Set(features);
  const tree = parse(source, set);
  return { type: 'Program', body: tree.body, features: set };
}

// Control-flow signals returned by the statement executor.
const BREAK = { signal: 'break' };
const CONTINUE = { signal: 'continue' };

/** A plain `{ value, sleep }` object returned by a host function. */
function isSleepResult(r) {
  return r !== null && typeof r === 'object' && Object.getPrototypeOf(r) === Object.prototype && 'sleep' in r;
}

function argsWord(n) {
  return `${n} argument${n === 1 ? '' : 's'}`;
}

export class Process {
  /**
   * @param {object} program from compile()
   * @param {{ features?: Set<string>, globals?: Map<string, any>, locked?: Map<string, string>,
   *           print?: (text: string) => void }} host
   */
  constructor(program, host = {}) {
    this.program = program;
    this.host = host;
    this.features = host.features !== undefined && host.features !== null ? host.features : program.features;
    this.globals = new Map(); // script globals
    this.builtins = makeBuiltins({
      print: (text) => { if (this.host.print) this.host.print(text); },
      hasFeature: (id) => this.hasFeature(id),
    });
    this.pending = 0; // ticks used since the last ticks event
    this.line = 0; // line of the statement now executing
    this.done = false;
    this.last = null; // the final event, returned again by later next() calls
    this.frame = null; // { vars: Map, locals: Set } inside a user function
    this.stack = []; // active user calls: { fn, callLine }
    this.gen = this.run();
  }

  /**
   * Runs the script up to its next event.
   * @returns {{type: 'ticks', ticks: number} | {type: 'sleep', seconds: number} | {type: 'done'} |
   *           {type: 'error', error: LangError}}
   */
  next() {
    if (this.done) return this.last;
    let r;
    try {
      r = this.gen.next();
    } catch (e) {
      if (!(e instanceof LangError)) throw e;
      if (!e.line) e.line = this.line;
      this.done = true;
      this.last = { type: 'error', error: e };
      return this.last;
    }
    if (r.done) {
      this.done = true;
      this.last = { type: 'done' };
      return this.last;
    }
    return r.value;
  }

  hasFeature(id) {
    return this.features === null || this.features === undefined || this.features.has(id);
  }

  /** Returns the pending ticks as an event and resets the counter. Call only when pending > 0. */
  take() {
    const ticks = this.pending;
    this.pending = 0;
    return { type: 'ticks', ticks };
  }

  error(kind, message) {
    return new LangError(kind, message, this.line);
  }

  // ---- program and statements ----

  * run() {
    yield* this.execBlock(this.program.body);
    if (this.pending > 0) yield this.take();
  }

  * execBlock(stmts) {
    for (let i = 0; i < stmts.length; i += 1) {
      const sig = yield* this.exec(stmts[i]);
      if (sig) return sig;
    }
    return null;
  }

  /** Executes one statement. Returns null, BREAK, CONTINUE or { signal: 'return', value }. */
  * exec(s) {
    if (s.type === 'While') return yield* this.execWhile(s);
    if (s.type === 'For') return yield* this.execFor(s);

    // Statement start: flush, then set the line and charge the statement.
    if (this.pending > 0) yield this.take();
    this.line = s.line;
    this.pending += TICKS.statement;

    switch (s.type) {
      case 'ExprStmt':
        yield* this.eval(s.expr);
        return null;
      case 'Assign': {
        const value = yield* this.eval(s.value);
        yield* this.assignAll(s.targets, value);
        return null;
      }
      case 'AugAssign':
        yield* this.execAugAssign(s);
        return null;
      case 'If': {
        const test = yield* this.eval(s.test);
        if (truthy(test)) return yield* this.execBlock(s.body);
        return yield* this.execBlock(s.orelse); // an elif is a nested If and charges itself; else is free
      }
      case 'Def': {
        const defaults = [];
        for (const p of s.params) if (p.default !== null) defaults.push(yield* this.eval(p.default));
        this.globals.set(s.name, new Func(s.name, s.params.map((p) => p.name), defaults, s.body, s.locals));
        return null;
      }
      case 'Return':
        return { signal: 'return', value: s.value === null ? null : yield* this.eval(s.value) };
      case 'Break':
        return BREAK;
      case 'Continue':
        return CONTINUE;
      case 'Pass':
      case 'Global':
        return null;
      default:
        throw this.error('SyntaxError', `unknown statement '${s.type}'`);
    }
  }

  * execWhile(s) {
    for (;;) {
      // Each test is a statement start.
      if (this.pending > 0) yield this.take();
      this.line = s.line;
      this.pending += TICKS.loopTest;
      const test = yield* this.eval(s.test);
      if (!truthy(test)) return null;
      const sig = yield* this.execBlock(s.body);
      if (sig === BREAK) return null;
      if (sig !== null && sig !== CONTINUE) return sig;
    }
  }

  * execFor(s) {
    let fetch = null;
    for (;;) {
      // Each fetch is a statement start; the first one also evaluates the iterable.
      if (this.pending > 0) yield this.take();
      this.line = s.line;
      this.pending += TICKS.forFetch;
      if (fetch === null) fetch = iterate(yield* this.eval(s.iter));
      const item = fetch();
      if (item === ITER_END) return null;
      yield* this.assignAll(s.targets, item);
      const sig = yield* this.execBlock(s.body);
      if (sig === BREAK) return null;
      if (sig !== null && sig !== CONTINUE) return sig;
    }
  }

  * execAugAssign(s) {
    const t = s.target;
    if (t.type === 'Name') {
      const cur = this.lookup(t.id);
      const rhs = yield* this.eval(s.value);
      const v = binary(s.op, cur, rhs);
      this.pending += TICKS.binary;
      this.store(t.id, v);
      return;
    }
    // Subscript target: object and index evaluated once; pays the read, the operator and the write.
    const obj = yield* this.eval(t.obj);
    const idx = yield* this.eval(t.index);
    const cur = getIndex(obj, idx);
    this.pending += TICKS.index;
    const rhs = yield* this.eval(s.value);
    const v = binary(s.op, cur, rhs);
    this.pending += TICKS.binary;
    setIndex(obj, idx, v);
    this.pending += TICKS.store;
  }

  /** Assigns value to one target, or unpacks it over several. */
  * assignAll(targets, value) {
    if (targets.length === 1) {
      yield* this.assign(targets[0], value);
      return;
    }
    const items = Array.isArray(value) ? value : value instanceof Tuple ? value.items : null;
    if (items === null) {
      throw this.error('ValueError', `cannot unpack '${typeName(value)}' into ${targets.length} names`);
    }
    if (items.length < targets.length) {
      throw this.error('ValueError', `not enough values to unpack (expected ${targets.length}, got ${items.length})`);
    }
    if (items.length > targets.length) {
      throw this.error('ValueError', `too many values to unpack (expected ${targets.length})`);
    }
    const snapshot = items.slice();
    for (let i = 0; i < targets.length; i += 1) yield* this.assign(targets[i], snapshot[i]);
  }

  * assign(t, value) {
    if (t.type === 'Name') {
      this.store(t.id, value);
      return;
    }
    const obj = yield* this.eval(t.obj);
    const idx = yield* this.eval(t.index);
    setIndex(obj, idx, value);
    this.pending += TICKS.store;
  }

  // ---- names ----

  store(id, value) {
    if (this.frame !== null && this.frame.locals.has(id)) this.frame.vars.set(id, value);
    else this.globals.set(id, value);
  }

  lookup(id) {
    if (this.frame !== null && this.frame.locals.has(id)) {
      if (this.frame.vars.has(id)) return this.frame.vars.get(id);
      throw this.error('NameError', `local variable '${id}' referenced before assignment`);
    }
    if (this.globals.has(id)) return this.globals.get(id);
    if (this.builtins.has(id)) {
      const feature = BUILTIN_FEATURES[id];
      if (feature && !this.hasFeature(feature)) {
        const e = lockedError(id, feature);
        e.line = this.line;
        throw e;
      }
      return this.builtins.get(id);
    }
    const hg = this.host.globals;
    if (hg && hg.has(id)) return hg.get(id);
    const hl = this.host.locked;
    if (hl && hl.has(id)) {
      throw new LangError('LockedError', `\`${id}\` needs the ${hl.get(id)} unlock`, this.line);
    }
    throw this.error('NameError', `name '${id}' is not defined`);
  }

  // ---- expressions ----

  * eval(n) {
    switch (n.type) {
      case 'Num':
      case 'Str':
      case 'Const':
        return n.value;
      case 'Name':
        return this.lookup(n.id);
      case 'Unary': {
        const v = yield* this.eval(n.operand);
        const r = unary(n.op, v);
        this.pending += TICKS.unary;
        return r;
      }
      case 'Binary': {
        const a = yield* this.eval(n.left);
        const b = yield* this.eval(n.right);
        const r = binary(n.op, a, b);
        this.pending += TICKS.binary;
        return r;
      }
      case 'BoolOp': {
        let r = yield* this.eval(n.left);
        if (n.op === 'and' ? truthy(r) : !truthy(r)) r = yield* this.eval(n.right);
        this.pending += TICKS.boolOp;
        return r;
      }
      case 'Compare': {
        let left = yield* this.eval(n.first);
        for (let i = 0; i < n.ops.length; i += 1) {
          const right = yield* this.eval(n.rest[i]);
          const ok = compare(n.ops[i], left, right);
          this.pending += TICKS.compare;
          if (!ok) return false;
          left = right;
        }
        return true;
      }
      case 'IfExp': {
        const test = yield* this.eval(n.test);
        const r = truthy(test) ? yield* this.eval(n.body) : yield* this.eval(n.orelse);
        this.pending += TICKS.ifExp;
        return r;
      }
      case 'Call': {
        const f = yield* this.eval(n.func);
        const args = yield* this.evalList(n.args);
        return yield* this.call(f, args);
      }
      case 'Method': {
        const obj = yield* this.eval(n.obj);
        const args = yield* this.evalList(n.args);
        const r = callMethod(obj, n.name, args);
        this.pending += TICKS.call;
        return r;
      }
      case 'Index': {
        const obj = yield* this.eval(n.obj);
        const idx = yield* this.eval(n.index);
        const r = getIndex(obj, idx);
        this.pending += TICKS.index;
        return r;
      }
      case 'Slice': {
        const obj = yield* this.eval(n.obj);
        const lo = n.lo === null ? null : yield* this.eval(n.lo);
        const hi = n.hi === null ? null : yield* this.eval(n.hi);
        const r = getSlice(obj, lo, hi);
        this.pending += TICKS.slice;
        return r;
      }
      case 'List':
        return yield* this.evalList(n.items);
      case 'Tuple':
        return new Tuple(yield* this.evalList(n.items));
      case 'Dict': {
        const d = new Dict();
        for (let i = 0; i < n.keys.length; i += 1) {
          const k = yield* this.eval(n.keys[i]);
          const v = yield* this.eval(n.values[i]);
          d.set(k, v);
        }
        return d;
      }
      default:
        throw this.error('SyntaxError', `unknown expression '${n.type}'`);
    }
  }

  * evalList(nodes) {
    const out = [];
    for (let i = 0; i < nodes.length; i += 1) out.push(yield* this.eval(nodes[i]));
    return out;
  }

  // ---- calls ----

  /** Calls a builtin or user function with evaluated arguments. */
  * call(f, args) {
    if (f instanceof Builtin) {
      // A sync builtin acts at a known moment: flush first, charge the call afterwards.
      if (f.sync && this.pending > 0) yield this.take();
      const r = f.call(args);
      this.pending += TICKS.call + (f.extra || 0);
      if (isSleepResult(r)) {
        if (this.pending > 0) yield this.take();
        yield { type: 'sleep', seconds: r.sleep };
        return r.value === undefined ? null : r.value;
      }
      return r === undefined ? null : r;
    }
    if (f instanceof Func) {
      const r = yield* this.callFunc(f, args);
      this.pending += TICKS.call;
      return r;
    }
    throw this.error('TypeError', `'${typeName(f)}' object is not callable`);
  }

  * callFunc(f, args) {
    const np = f.params.length;
    const min = np - f.defaults.length;
    if (args.length < min || args.length > np) {
      const want = min === np ? argsWord(np) : `from ${min} to ${np} arguments`;
      throw this.error('TypeError',
        `${f.name}() takes ${want} but ${args.length} ${args.length === 1 ? 'was' : 'were'} given`);
    }
    if (this.stack.length >= LIMITS.maxDepth) {
      throw this.error('RecursionError', 'maximum recursion depth exceeded');
    }
    const vars = new Map();
    for (let i = 0; i < np; i += 1) vars.set(f.params[i], i < args.length ? args[i] : f.defaults[i - min]);

    const callerFrame = this.frame;
    const callLine = this.line;
    this.stack.push({ fn: f.name, callLine });
    this.frame = { vars, locals: f.locals };
    let sig;
    try {
      sig = yield* this.execBlock(f.body);
    } catch (e) {
      if (e instanceof LangError) {
        if (!e.line) e.line = this.line;
        if (e.trace.length === 0) e.trace = this.traceHere();
      }
      throw e;
    } finally {
      this.stack.pop();
      this.frame = callerFrame;
    }
    this.line = callLine; // back in the calling statement
    return sig !== null && sig.signal === 'return' ? sig.value : null;
  }

  /** The active user calls, innermost first, ending with the top-level statement. */
  traceHere() {
    const out = [];
    let line = this.line;
    for (let i = this.stack.length - 1; i >= 0; i -= 1) {
      out.push({ fn: this.stack[i].fn, line });
      line = this.stack[i].callLine;
    }
    out.push({ fn: '<module>', line });
    return out;
  }
}

