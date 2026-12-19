// A plant: species parameters and state plus the lifecycle of design.md section 4.
import { SPECIES } from './species.js';

export const HIST_EVERY = 5;
export const HIST_MAX = 4800;

/**
 * Draws parameters and setpoint, builds state. Draw order: parameters, setpoint, initial state.
 * @param {string} speciesId
 * @param {object} rng the plant's own generator (parameters, noise and disturbances)
 * @param {number} t sowing time in seconds
 */
export function createPlant(speciesId, rng, t) {
  const species = SPECIES[speciesId];
  if (!species) throw new RangeError(`unknown species ${speciesId}`);
  const params = species.draw(rng);
  const r = species.target * (1 + species.targetSpread * rng.uniform(-1, 1));
  const state = species.init(params, rng, t);
  return {
    species, params, state, rng,
    u: 0, r, phase: 'growing',
    growth: 0, wilt: 0, tSow: t, tRipe: null, grade: 0,
    nSteps: 0,
    hist: { t: [], y: [], u: [] },
  };
}

/** True output of the plant (no noise). */
export function trueOutput(plant) {
  return plant.species.output(plant.state);
}

/**
 * Lifecycle, design.md section 4 steps 2 to 4. Call after the dynamics, and only for growing plants
 * (it does nothing otherwise).
 */
export function lifecycle(plant, t, dt) {
  if (plant.phase !== 'growing') return;
  const sp = plant.species;
  const y = sp.output(plant.state);
  if (sp.hazard(y, plant.r)) {
    plant.wilt += dt;
    if (plant.wilt > sp.wiltTime) {
      plant.phase = 'husk';
      return;
    }
  } else {
    plant.wilt = 0; // only an unbroken stretch in the hazard counts
  }
  const e = plant.r - y;
  plant.growth += Math.max(0, 1 - Math.abs(e) / sp.band) * dt / sp.growTime;
  if (plant.growth >= 1) {
    plant.phase = 'ripe';
    plant.tRipe = t;
    // two decimals, as the console shows it, so the grade a player sees is the grade that counts for a prime
    plant.grade = Math.round(Math.min(1, sp.growTime / (plant.tRipe - plant.tSow)) * 100) / 100;
  }
}

/**
 * Advances the plant one step: species dynamics, then lifecycle. A husk is frozen. A ripe plant keeps
 * running its dynamics. Appends to hist every fifth step.
 * @param {object} plant
 * @param {number} t time at the start of the step
 * @param {number} dt
 */
export function stepPlant(plant, t, dt) {
  if (plant.phase === 'husk') return;
  plant.species.step(plant.state, plant.params, plant.u, t, dt, plant.rng);
  lifecycle(plant, t, dt);
  plant.nSteps += 1;
  if (plant.nSteps % HIST_EVERY === 0) {
    const h = plant.hist;
    h.t.push(t);
    h.y.push(plant.species.output(plant.state));
    h.u.push(plant.u);
    if (h.t.length > HIST_MAX) {
      h.t.shift();
      h.y.shift();
      h.u.shift();
    }
  }
}

/** What a sensor reads: y plus Gaussian noise of the species' sigma. */
export function measure(plant) {
  return plant.species.output(plant.state) + plant.species.noise * plant.rng.gauss();
}

/** Clamps u to the species range, stores it as the held value, returns the value used. */
export function actuate(plant, u) {
  const sp = plant.species;
  const v = Math.min(sp.uMax, Math.max(sp.uMin, u));
  plant.u = v;
  return v;
}
