// The preview page's game (design.md section 9, "Preview page"): the full game's engine holding one script and
// one Springbean. DOM-free, so the tests can run it; ui/preview.js draws it.

import { Game } from '../game/game.js';

const SCRIPT_NAME = 'pid';

// Everything the language offers, the Springbean and an 80 Hz clock; the plot stays one tile.
const UNLOCKED = ['loops', 'branches', 'arithmetic', 'variables', 'forloops', 'functions', 'sequences', 'dicts',
  'brimcup', 'cpu1', 'droopbell', 'springbean', 'cpu2'];

// A plant that gains less than this growth in this long (s) gets a console line saying why. With the starting
// gains a Springbean gains at least a third in its first 20 s, and more after that.
const STALL_TIME = 20;
const STALL_GROWTH = 0.05;
const STALL_WINDOW = 200; // samples of the plant's history the line describes: the last 10 s

export const STARTER = `# A Springbean stretches up when it is heated.
# It grows only while its height is near the
# dashed line. This script reads the height and
# sets the heater rods to keep it there.
# Change a gain and press Run for a new plant.
# With kd = 0 it overshoots and wilts.
kp = 1    # more heat the further below the line
ki = 0.6  # more heat the longer it stays below
kd = 1.5  # less heat the faster it is rising
while True:
    sow(SPRINGBEAN)
    r = target()
    i = 0
    prev = sense()
    last = time()
    while not ripe():
        now = time()
        dt = now - last
        last = now
        y = sense()
        e = r - y
        d = (y - prev) / dt
        prev = y
        u = kp * e + ki * i - kd * d
        if u >= 0 and u <= 100:
            i = i + e * dt
        drive(u)
    reap()
`;

/**
 * The full game's rules, made safe for a visitor who only changes numbers. Run always starts on an empty tile,
 * so new gains never meet the last run's husk or its grade clock. A plant that wilts ends the run there, before
 * the script can fail on a dead plant's None. A plant that is not growing says why.
 */
export class PreviewGame extends Game {
  /** @param {string} source the script to hold */
  constructor(source) {
    super({ version: 1, unlocked: UNLOCKED, scripts: [{ name: SCRIPT_NAME, source }] });
    // Seed stock for as many harvests as anyone will watch.
    for (const k of Object.keys(this.inventory)) this.inventory[k] = 1000;
    this.clearsHusks = false; // the running script calls uproot(), so its husks are its own business
    this.watch = { plant: null, t: 0, growth: 0, told: false }; // the plant explainStall() is watching
    this.on('wilt', () => {
      if (this.clearsHusks) return;
      this.stop();
      this.addLog('info', 'Run clears it for you here: change a gain and press Run for a new plant.');
    });
  }

  run(name) {
    const result = super.run(name);
    if (result.ok) {
      this.world.clear(this.bot.x, this.bot.y);
      this.clearsHusks = /\buproot\b/.test(this.scripts.find((s) => s.name === name).source);
    }
    return result;
  }

  step() {
    const last = super.step();
    this.explainStall();
    return last;
  }

  /** Once per plant: a console line when it has gone STALL_TIME with next to no growth. */
  explainStall() {
    const p = this.world.tile(this.bot.x, this.bot.y);
    if (p === null || p.phase !== 'growing') return;
    const { t } = this.world;
    const w = this.watch;
    if (w.plant !== p) this.watch = { plant: p, t, growth: p.growth, told: false };
    if (w.plant !== p || w.told || t - w.t < STALL_TIME) return;
    const gained = p.growth - w.growth;
    w.t = t;
    w.growth = p.growth;
    if (gained >= STALL_GROWTH) return;
    w.told = true;
    const ys = p.hist.y.slice(-STALL_WINDOW);
    const lo = Math.min(...ys);
    const hi = Math.max(...ys);
    const { band, outputName } = p.species;
    const does = hi - lo < band ? `is resting near ${((lo + hi) / 2).toFixed(0)}`
      : `is swinging between ${lo.toFixed(0)} and ${hi.toFixed(0)}`;
    this.addLog('info', `This plant is barely growing: its ${outputName} ${does}, and it grows only between `
      + `${(p.r - band).toFixed(0)} and ${(p.r + band).toFixed(0)}. Change a gain and press Run.`);
  }
}
