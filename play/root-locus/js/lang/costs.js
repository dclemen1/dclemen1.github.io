// Tick costs and size limits of the scripting language (docs/language.md sections 5.5, 5.6 and 6).
// Gameplay depends on these exact numbers; change them only together with the doc.

/** Ticks charged for each thing a script executes. Literals, names, displays and plain assignment are free. */
export const TICKS = Object.freeze({
  statement: 1, // every statement, when it starts; `if` and each `elif` that is reached
  loopTest: 1, // each evaluation of a `while` test, including the last, failing one
  forFetch: 1, // each time a `for` asks for the next item, including when it finds none
  binary: 1, // `+ - * / // % **`
  unary: 1, // `-x`, `+x`, `not x` (a sign folded into a number literal is free)
  boolOp: 1, // each `and` / `or`
  ifExp: 1, // `x if c else y`
  compare: 1, // each comparison link that is evaluated
  index: 1, // each `a[i]` read
  slice: 1, // each `a[lo:hi]`
  store: 1, // each write to a subscript
  call: 1, // any call or method call; host functions add their `extra`
});

/** Size and depth limits. */
export const LIMITS = Object.freeze({
  maxItems: 10000, // a longer list, tuple, dict or str is MemoryError
  maxDepth: 200, // a user-function call depth above this is RecursionError
});
