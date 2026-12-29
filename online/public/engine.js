// The rules of the game. Pure functions with no page, network or clock access, so
// the server and the browser preview run exactly the same code.
//
// Nothing ticks. A mine stores the moment it was last brought up to date (`t`, in
// seconds) and advance() jumps from one event to the next until it reaches `now`.

export const FLOOR = 300;        // deepest point in this version, in metres
export const BAND = 10;          // rock gets harder every BAND metres
export const GAS_DEPTH = 40;     // gas pockets start here
export const VEIN_HITS = 15;     // taps to crack a vein
export const VEIN_REST = 90;     // seconds until the next vein
export const BOOST = 2.5;        // speed while the crew is fired up
export const BOOST_PER_VEIN = 1200;
const BOOST_CAP = 3 * 3600;
const TAPS_PER_SECOND = 12;
const JOURNAL_MAX = 80;

export const LAYERS = [
  { id: 'iron', name: 'Iron', from: 0, to: 100, ore: { iron: 1, sulfur: 0 } },
  { id: 'sulfur', name: 'Sulfur', from: 100, to: FLOOR, ore: { iron: 0.85, sulfur: 0.12 } },
];

export const ORDERS = {
  dig: { name: 'Dig deeper', dig: 0.7, ore: 0.3, shops: true, about: 'Most hands dig. The foreman hires and upgrades with whatever comes up.' },
  stock: { name: 'Stockpile ore', dig: 0.25, ore: 0.75, shops: false, about: 'Most hands haul. The foreman leaves your ore alone.' },
};

// From level 5 on, picks and lamps also need sulfur, so it never piles up unused.
const hard = l => (l < 4 ? 0 : 150 * 2.3 ** (l - 4));

export const UPGRADES = {
  picks: { name: 'Steel picks', about: 'Crew works 25% faster', max: 14, cost: l => ({ iron: 60 * 2.3 ** l, sulfur: hard(l) }) },
  carts: { name: 'Ore carts', about: '30% more ore', max: 14, cost: l => ({ iron: 90 * 2.3 ** l }) },
  lamps: { name: 'Headlamps', about: 'Digs 25% faster', max: 14, cost: l => ({ iron: 130 * 2.3 ** l, sulfur: hard(l) }) },
  pump: { name: 'Air pump', about: 'Gas slows the crew less and clears sooner', max: 3, cost: l => ({ iron: 100 * 2.5 ** l, sulfur: 15 * 2.5 ** l }) },
  powder: { name: 'Blasting powder', about: 'Cracked veins give 60% more ore', max: 4, cost: l => ({ sulfur: 25 * 2.5 ** l }) },
  canteen: { name: 'Canteen', about: 'The crew can stay fired up 30 minutes longer', max: 4, cost: l => ({ iron: 250 * 2.2 ** l, sulfur: 20 * 2.2 ** l }) },
};

const NAMES = ['Marta', 'Otis', 'Inés', 'Bruno', 'Petra', 'Samir', 'Lola', 'Anders', 'Yuki', 'Teo', 'Greta', 'Paco', 'Nadia', 'Ivo', 'Rosa', 'Kofi', 'Elsa', 'Dario', 'Wren', 'Hugo'];
// Trophies are three random words, so the shelf rarely repeats itself.
const TROPHY = [
  ['Rusty', 'Suspicious', 'Slightly damp', 'Ceremonial', 'Left-handed', 'Haunted', 'Discount', 'Unlicensed', 'Lukewarm', 'Emotional', 'Second-best', 'Forbidden', 'Decorative', 'Overconfident'],
  ['lunchbox', 'boot', 'pickaxe', 'lantern', 'canary', 'helmet', 'spoon', 'pebble', 'wheelbarrow', 'moustache', 'teapot', 'ladder', 'whistle', 'sock'],
  ['of the Deep', 'of Mild Regret', 'of Unpaid Overtime', 'of Grandmothers', 'of Tuesday', 'of Poor Ventilation', 'of Destiny', 'of Somebody Else', 'of Loud Noises', 'of Paperwork', 'of the Lower Tunnel', 'of Snacks'],
];
const SHELF_MAX = 60;

const DEEP = {
  10: 'The daylight is a coin above us now.',
  30: 'Good red iron here. The crew is singing.',
  40: 'The air smells odd. Watch for gas from here on.',
  70: 'It is warmer than it should be.',
  100: 'The rock turned yellow. We reached the sulfur.',
  150: 'We stopped for a break. The tapping did not.',
  200: 'Found a staircase. It only goes down.',
  250: 'The staircase has been swept recently.',
  300: 'The picks bounce off. Silver, and something is polishing it from the other side. This is as deep as we can go for now.',
};

function rand(s) { // mulberry32, with its state kept in the save
  s.rng = (s.rng + 0x6D2B79F5) | 0;
  let x = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}
const between = (s, a, b) => a + (b - a) * rand(s);
const pick = (s, list) => list[Math.floor(rand(s) * list.length)];
function log(s, text, kind = 'note') {
  s.journal.push({ t: Math.floor(s.t), text, kind });
  if (s.journal.length > JOURNAL_MAX) s.journal.shift();
}

export function newMine(now, seed) {
  const s = {
    v: 1, t: now, seenAt: now, rng: seed | 0, depth: 0, iron: 0, sulfur: 0, miners: 2, order: 'dig',
    up: Object.fromEntries(Object.keys(UPGRADES).map(k => [k, 0])),
    boostUntil: 0, hits: 0, veinAt: now, lastTap: now - 60, gas: null, gasAt: null, findAt: 0,
    dug: 0, minedIron: 0, minedSulfur: 0, trophies: [], found: 0, journal: [],
  };
  s.findAt = now + between(s, 120, 400);
  log(s, 'Two miners, one hole. Tap the vein to get them going.');
  return s;
}

export const layerAt = depth => LAYERS.find(l => depth < l.to) ?? LAYERS.at(-1);
export const hireCost = s => Math.ceil(12 * 1.13 ** (s.miners - 2));
const hardness = depth => 340 * 1.45 ** Math.min(29, Math.floor(depth / BAND));
export const gasSpeed = s => 0.5 + 0.15 * s.up.pump;

// Per second. `active: false` leaves out the boost and gas, for sizing rewards.
export function rates(s, active = true) {
  const order = ORDERS[s.order];
  let power = s.miners * 1.25 ** s.up.picks;
  if (active && s.boostUntil > s.t) power *= BOOST;
  if (active && s.gas) power *= gasSpeed(s);
  const ore = power * order.ore * 1.3 ** s.up.carts * 0.03;
  const mix = layerAt(s.depth).ore;
  return {
    dig: s.depth >= FLOOR ? 0 : power * order.dig * 1.25 ** s.up.lamps / hardness(s.depth),
    iron: ore * mix.iron,
    sulfur: ore * mix.sulfur,
  };
}

function gain(s, iron, sulfur) {
  s.iron += iron; s.minedIron += iron;
  s.sulfur += sulfur; s.minedSulfur += sulfur;
}

function hire(s) {
  s.iron = Math.max(0, s.iron - hireCost(s));
  s.miners++;
  log(s, `${pick(s, NAMES)} joined the crew. That makes ${s.miners}.`, 'hire');
}

function upgrade(s, id) {
  const c = upgradeCost(s, id);
  s.iron = Math.max(0, s.iron - c.iron);
  s.sulfur = Math.max(0, s.sulfur - c.sulfur);
  s.up[id]++;
  log(s, `${UPGRADES[id].name}, level ${s.up[id]}. ${UPGRADES[id].about}.`, 'upgrade');
}

const planGas = s => { s.gasAt = s.t + between(s, 2400, 6000); };
function endGas(s) { s.gas = null; planGas(s); }

function nextEvent(s, r) {
  const events = [[s.findAt, () => {
    const iron = Math.round(Math.max(3, rates(s, false).iron * 120));
    const trophy = TROPHY.map(words => pick(s, words)).join(' ');
    gain(s, iron, 0);
    s.found++;
    s.trophies.push(trophy);
    if (s.trophies.length > SHELF_MAX) s.trophies.shift();
    log(s, `${pick(s, NAMES)} dug up a ${trophy}. Sold the dirt on it for ${iron} iron.`, 'find');
    s.findAt = s.t + between(s, 1500, 4500);
  }]];
  if (s.boostUntil > s.t) events.push([s.boostUntil, () => { s.boostUntil = 0; }]);
  if (s.gas) events.push([s.gas.until, () => {
    log(s, s.gas.venting ? 'The gas is vented. Everyone breathes again.' : 'The gas cleared by itself. We lost time.', 'gas');
    endGas(s);
  }]);
  else if (s.gasAt) events.push([s.gasAt, () => {
    s.gas = { until: s.t + 2400 - 600 * s.up.pump, venting: false };
    log(s, `Hit a gas pocket at ${Math.floor(s.depth)} m. Work slowed down.`, 'gas');
  }]);
  if (r.dig > 0) {
    const edge = (Math.floor(s.depth / BAND + 1e-9) + 1) * BAND;
    events.push([s.t + (edge - s.depth) / r.dig, () => {
      s.depth = edge;
      if (edge === GAS_DEPTH) planGas(s);
      if (DEEP[edge]) log(s, `${edge} m. ${DEEP[edge]}`, 'depth');
    }]);
  }
  if (ORDERS[s.order].shops) {
    // The foreman buys whichever thing he can afford soonest.
    const wait = c => Math.max(0, c.iron > s.iron ? (c.iron - s.iron) / r.iron : 0,
      c.sulfur > s.sulfur ? (c.sulfur - s.sulfur) / r.sulfur : 0);
    events.push([s.t + wait({ iron: hireCost(s), sulfur: 0 }), () => hire(s)]);
    for (const id of Object.keys(UPGRADES)) {
      if (s.up[id] < UPGRADES[id].max) events.push([s.t + wait(upgradeCost(s, id)), () => upgrade(s, id)]);
    }
  }
  // Near-ties go to the first in the list, so rounding cannot change the order.
  return events.reduce((a, b) => (b[0] < a[0] - 1e-6 ? b : a));
}

export function advance(s, now) {
  while (s.t < now) {
    const r = rates(s);
    const [at, run] = nextEvent(s, r);
    const end = Math.max(s.t, Math.min(at, now));
    const dt = end - s.t;
    s.depth += r.dig * dt; s.dug += r.dig * dt;
    gain(s, r.iron * dt, r.sulfur * dt);
    s.t = end;
    if (at <= now) run();
  }
  return s;
}

export class Refused extends Error {}
const refuse = why => { throw new Refused(why); };

const ACTIONS = {
  tap(s, { n }) {
    if (!Number.isInteger(n) || n < 1) refuse('That is not a number of taps');
    if (s.veinAt > s.t) refuse('The next vein is not ready yet');
    // The browser says how many taps, so only believe a humanly possible number.
    const hits = Math.min(n, VEIN_HITS - s.hits, Math.floor((s.t - s.lastTap) * TAPS_PER_SECOND) + 1);
    s.lastTap = s.t;
    const base = rates(s, false);
    gain(s, hits * Math.max(1, base.iron), hits * base.sulfur);
    s.hits += hits;
    if (s.hits < VEIN_HITS) return {};
    const more = 1.6 ** s.up.powder;
    const iron = Math.round(Math.max(8, base.iron * 30) * more);
    const sulfur = Math.round(base.sulfur * 30 * more);
    gain(s, iron, sulfur);
    s.hits = 0;
    s.veinAt = s.t + VEIN_REST;
    s.boostUntil = Math.min(Math.max(s.boostUntil, s.t) + BOOST_PER_VEIN, s.t + BOOST_CAP + 1800 * s.up.canteen);
    return { cracked: { iron, sulfur } };
  },
  hire(s) {
    if (s.iron < hireCost(s)) refuse('Not enough iron');
    hire(s);
  },
  upgrade(s, { id }) {
    if (!Object.hasOwn(UPGRADES, id)) refuse('No such upgrade');
    const u = UPGRADES[id];
    if (s.up[id] >= u.max) refuse('Already at the top level');
    const c = upgradeCost(s, id);
    if (s.iron < c.iron || s.sulfur < c.sulfur) refuse('Not enough ore');
    upgrade(s, id);
  },
  order(s, { id }) {
    if (!Object.hasOwn(ORDERS, id)) refuse('No such order');
    s.order = id;
  },
  vent(s) {
    if (!s.gas) refuse('There is no gas');
    if (s.gas.venting) refuse('Already venting');
    s.gas = { until: Math.min(s.gas.until, s.t + 120), venting: true };
  },
  ignite(s) {
    if (!s.gas) refuse('There is no gas');
    if (s.gas.venting) refuse('Already venting');
    endGas(s);
    if (rand(s) < 0.7) {
      const sulfur = Math.round(Math.max(12, rates(s, false).sulfur * 1200));
      gain(s, 0, sulfur);
      log(s, `Lit the gas. A clean blast! +${sulfur} sulfur.`, 'gas');
      return { blast: 'good', sulfur };
    }
    const lost = Math.min(s.miners - 2, Math.max(1, Math.round(s.miners * 0.08)));
    s.miners -= lost;
    log(s, lost ? `Lit the gas. Too much of it. ${lost === 1 ? 'One miner' : `${lost} miners`} quit on the spot.` : 'Lit the gas. Singed eyebrows, nothing more.', 'gas');
    return { blast: 'bad', lost };
  },
};

export function act(s, now, action, args = {}) {
  advance(s, now);
  if (!Object.hasOwn(ACTIONS, action)) refuse('No such action');
  return ACTIONS[action](s, args) ?? {};
}

export function upgradeCost(s, id) {
  const c = UPGRADES[id].cost(s.up[id]);
  return { iron: Math.ceil(c.iron ?? 0), sulfur: Math.ceil(c.sulfur ?? 0) };
}

// Bring the mine up to date for a player who is looking at it, and say what
// happened if they were gone for more than five minutes.
export function visit(s, now) {
  const before = { seenAt: s.seenAt, dug: s.dug, iron: s.minedIron, sulfur: s.minedSulfur, miners: s.miners, found: s.found };
  advance(s, now);
  s.seenAt = Math.max(s.seenAt, now);
  if (now - before.seenAt < 300) return null;
  return {
    seconds: now - before.seenAt, dug: s.dug - before.dug, iron: s.minedIron - before.iron,
    sulfur: s.minedSulfur - before.sulfur, miners: s.miners - before.miners,
    trophies: s.found - before.found,
  };
}

// What the player may see. Upcoming events and the random state stay out.
export function view(s) {
  return {
    t: s.t, depth: s.depth, iron: s.iron, sulfur: s.sulfur, miners: s.miners, order: s.order, up: s.up,
    boostUntil: s.boostUntil, hits: s.hits, veinAt: s.veinAt, gas: s.gas, trophies: s.trophies, found: s.found, journal: s.journal, rates: rates(s),
  };
}
