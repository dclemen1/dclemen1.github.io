// Seeded random numbers. mulberry32 core; no Math.random anywhere in the engine.

function mix32(a, b) {
  // Fixed 32-bit mix of two integers (murmur3-style finaliser).
  let h = (a ^ Math.imul(b + 0x9e3779b9, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Makes a generator.
 * @param {number} seed uint32
 * @returns {{ seed: number, next(): number, uniform(a: number, b: number): number, gauss(): number, fork(n: number): object }}
 */
export function makeRng(seed) {
  const start = seed >>> 0;
  let s = start;
  const rng = {
    seed: start,
    /** Uniform in [0, 1). */
    next() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    /** Uniform in [a, b). */
    uniform(a, b) {
      return a + (b - a) * rng.next();
    },
    /** Standard normal by Box-Muller, from two next() calls. */
    gauss() {
      const u1 = 1 - rng.next(); // in (0, 1]
      const u2 = rng.next();
      return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    },
    /** A new generator whose seed is a fixed mix of this seed and n. */
    fork(n) {
      return makeRng(mix32(start, n >>> 0));
    },
  };
  return rng;
}

/** Deterministic stand-in for tests: uniform(a, b) is the midpoint, gauss() is 0, fork() is itself. */
export const centreRng = {
  seed: 0,
  next() { return 0.5; },
  uniform(a, b) { return (a + b) / 2; },
  gauss() { return 0; },
  fork() { return centreRng; },
};
