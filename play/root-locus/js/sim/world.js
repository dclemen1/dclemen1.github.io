// The plot of tiles and the fixed-step clock (design.md sections 2 and 3).
import { makeRng } from './rng.js';
import { createPlant, stepPlant } from './plant.js';

export const DT = 0.01;

export class World {
  /** @param {{ size: number, seed: number }} opts */
  constructor({ size, seed }) {
    this.size = size;
    this.seed = seed;
    this.steps = 0;
    this.sowCount = 0;
    this.cells = new Array(size * size).fill(null);
  }

  /** Simulation time in seconds. */
  get t() {
    return this.steps * DT;
  }

  _index(x, y) {
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= this.size || y >= this.size) {
      throw new RangeError(`tile (${x}, ${y}) is outside the plot`);
    }
    return y * this.size + x;
  }

  /** The plant on a tile, or null. RangeError outside the plot. */
  tile(x, y) {
    return this.cells[this._index(x, y)];
  }

  /** Sows a species on an empty tile. The k-th sowing uses makeRng(seed).fork(k). */
  sow(x, y, speciesId) {
    const i = this._index(x, y);
    if (this.cells[i]) throw new Error(`tile (${x}, ${y}) is not empty`);
    this.sowCount += 1;
    const plant = createPlant(speciesId, makeRng(this.seed).fork(this.sowCount), this.t);
    this.cells[i] = plant;
    return plant;
  }

  /** Empties a tile; returns the removed plant or null. */
  clear(x, y) {
    const i = this._index(x, y);
    const p = this.cells[i];
    this.cells[i] = null;
    return p;
  }

  /** Grows the plot (larger only); plants keep their coordinates. */
  resize(size) {
    if (size < this.size) throw new RangeError('the plot can only grow');
    const cells = new Array(size * size).fill(null);
    for (let y = 0; y < this.size; y += 1) {
      for (let x = 0; x < this.size; x += 1) cells[y * size + x] = this.cells[y * this.size + x];
    }
    this.cells = cells;
    this.size = size;
  }

  /** Physics for one DT, then the step count goes up. Runs no scripts. */
  step() {
    const t = this.t;
    for (const p of this.cells) if (p) stepPlant(p, t, DT);
    this.steps += 1;
  }
}
