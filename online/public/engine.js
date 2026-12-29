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
export const FORK = 50;          // the mine splits every FORK metres
export const GOAL_SHARE = 0.5;   // part of the ore set aside for the player's goal
const AWAY = 300;                // seconds without a visit before the player counts as away
const TAPS_PER_SECOND = 12;
const JOURNAL_MAX = 80;

export const LAYERS = [
  { id: 'iron', name: 'Iron', from: 0, to: 100, ore: { iron: 1, sulfur: 0 } },
  { id: 'sulfur', name: 'Sulfur', from: 100, to: FLOOR, ore: { iron: 0.85, sulfur: 0.12 } },
];

// The player decides these. Everything keeps running if they never do.
export const ORDERS = {
  dig: { name: 'Dig deeper', dig: 0.7, ore: 0.4, about: 'Most of the crew digs. Deeper sooner, less ore.' },
  haul: { name: 'Haul ore', dig: 0.25, ore: 0.7, about: 'Most of the crew hauls. More ore for your goal and the foreman.' },
};

// Goals. Each one changes a rule, and there are never enough bunks for all.
export const SPECIALISTS = {
  cook: { name: 'Rosa the cook', about: 'Each vein fires the crew up for 40 minutes instead of 20, and up to 6 hours in total.' },
  shouter: { name: 'Bruno the loudmouth', about: 'A fired up crew works 3.5 times as fast instead of 2.5.' },
  owl: { name: 'Ivo the night owl', about: 'The crew works 30% faster while you are away.' },
  canary: { name: 'Petra and her canary', about: 'Gas never slows the crew down, so you can light it when you like.' },
  blaster: { name: 'Otis the blaster', about: 'Lighting gas always works, pays double and fires the crew up for an hour.' },
  curator: { name: 'Greta the curator', about: 'Every trophy makes the crew 1% faster, up to 50%.' },
};

export const TUNNELS = {
  soft: { name: 'Soft clay', about: 'Dig 50% faster, but haul 30% less ore.', dig: 1.5, ore: 0.7 },
  rich: { name: 'Glittering walls', about: 'Haul 70% more ore, but dig 20% slower.', dig: 0.8, ore: 1.7 },
  gassy: { name: 'Bad smell', about: 'Gas comes three times as often, and lighting it pays double.', gas: 3 },
  old: { name: 'Somebody else\'s tunnel', about: 'Trophies turn up four times as often.', finds: 4 },
};

// From level 5 on, picks and lamps also need sulfur, so it never piles up unused.
const hard = l => (l < 4 ? 0 : 150 * 2.3 ** (l - 4));

// Bought by the foreman, together with new miners. The player never has to.
export const UPGRADES = {
  picks: { name: 'Steel picks', about: 'Crew works 25% faster', max: 14, cost: l => ({ iron: 60 * 2.3 ** l, sulfur: hard(l) }) },
  carts: { name: 'Ore carts', about: '30% more ore', max: 14, cost: l => ({ iron: 90 * 2.3 ** l }) },
  lamps: { name: 'Headlamps', about: 'Digs 25% faster', max: 14, cost: l => ({ iron: 130 * 2.3 ** l, sulfur: hard(l) }) },
  pump: { name: 'Air pump', about: 'Gas slows the crew less and clears sooner', max: 3, cost: l => ({ iron: 100 * 2.5 ** l, sulfur: 15 * 2.5 ** l }) },
};

const NAMES = ['Marta', 'Inés', 'Samir', 'Lola', 'Anders', 'Yuki', 'Teo', 'Paco', 'Nadia', 'Kofi', 'Elsa', 'Dario', 'Wren', 'Hugo', 'Olga', 'Emil', 'Zoe', 'Rafa', 'Mina', 'Karl'];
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
    v: 2, t: now, seenAt: now, rng: seed | 0, depth: 0, iron: 0, sulfur: 0, miners: 2, order: 'dig',
    up: Object.fromEntries(Object.keys(UPGRADES).map(k => [k, 0])),
    boostUntil: 0, hits: 0, veinAt: now, lastTap: now - 60, gas: null, gasAt: null, findAt: 0,
    dug: 0, minedIron: 0, minedSulfur: 0, trophies: [], found: 0,
    goal: null, saved: { iron: 0, sulfur: 0 }, crew: [], hired: 0, tunnel: null, fork: null, journal: [],
  };
  s.findAt = now + between(s, 120, 400);
  log(s, 'Two miners, one hole. Tap the vein to get them going.');
  return s;
}

// Brings saves from older versions up to date.
export function load(s) {
  if (s.v === 1) {
    const { picks, carts, lamps, pump } = s.up;
    Object.assign(s, {
      v: 2, up: { picks, carts, lamps, pump }, order: s.order === 'stock' ? 'haul' : 'dig',
      goal: null, saved: { iron: 0, sulfur: 0 }, crew: [], hired: 0, tunnel: null, fork: null,
    });
    if (s.depth >= FORK && s.depth < FLOOR) openFork(s);
  }
  return s;
}

export const layerAt = depth => LAYERS.find(l => depth < l.to) ?? LAYERS.at(-1);
export const hireCost = s => Math.ceil(12 * 1.13 ** (s.miners - 2));
const hardness = depth => 400 * 1.45 ** Math.min(29, Math.floor(depth / BAND));
export const gasSpeed = s => (has(s, 'canary') ? 1 : 0.5 + 0.15 * s.up.pump);

export const has = (s, id) => s.crew.includes(id);
export const boost = s => (has(s, 'shouter') ? 3.5 : 2.5);
export const bunks = s => 1 + (s.depth >= 100) + (s.depth >= 200);
// Every specialist costs more than the last, whoever it is.
export const goalCost = s => ({
  iron: [250, 40000, 800000][s.hired] ?? 800000 * 6 ** (s.hired - 2),
  sulfur: [0, 3000, 60000][s.hired] ?? 60000 * 6 ** (s.hired - 2),
});

// Per second. `active: false` leaves out the boost and gas, for sizing rewards.
export function rates(s, active = true) {
  const order = ORDERS[s.order], tunnel = TUNNELS[s.tunnel];
  let power = s.miners * 1.25 ** s.up.picks;
  if (has(s, 'curator')) power *= 1 + Math.min(50, s.found) / 100;
  if (active && has(s, 'owl') && s.t >= s.seenAt + AWAY) power *= 1.3;
  if (active && s.boostUntil > s.t) power *= boost(s);
  if (active && s.gas) power *= gasSpeed(s);
  const ore = power * order.ore * 1.3 ** s.up.carts * 0.03 * (tunnel?.ore ?? 1);
  const mix = layerAt(s.depth).ore;
  return {
    dig: s.depth >= FLOOR ? 0 : power * order.dig * 1.25 ** s.up.lamps * (tunnel?.dig ?? 1) / hardness(s.depth),
    iron: ore * mix.iron,
    sulfur: ore * mix.sulfur,
  };
}

const ORES = ['iron', 'sulfur'];
const MINED = { iron: 'minedIron', sulfur: 'minedSulfur' };
const missing = (s, ore) => (s.goal ? Math.max(0, goalCost(s)[ore] - s.saved[ore]) : 0);
// The part of each ore that is going to the goal right now.
export const shares = s => ({ iron: missing(s, 'iron') ? GOAL_SHARE : 0, sulfur: missing(s, 'sulfur') ? GOAL_SHARE : 0 });

function gain(s, ore, amount, share = 0) {
  const kept = Math.min(missing(s, ore), amount * share);
  s.saved[ore] += kept;
  s[ore] += amount - kept;
  s[MINED[ore]] += amount;
}

function meetGoal(s) {
  if (!s.goal || missing(s, 'iron') || missing(s, 'sulfur')) return;
  const { name, about } = SPECIALISTS[s.goal];
  s.crew.push(s.goal);
  s.hired++;
  s.goal = null;
  s.saved = { iron: 0, sulfur: 0 };
  log(s, `${name} joined the crew. ${about}`, 'joined');
}

function hire(s) {
  s.iron = Math.max(0, s.iron - hireCost(s));
  s.miners++;
  log(s, `The foreman hired ${pick(s, NAMES)}. That makes ${s.miners}.`, 'hire');
}

function upgrade(s, id) {
  const c = upgradeCost(s, id);
  s.iron = Math.max(0, s.iron - c.iron);
  s.sulfur = Math.max(0, s.sulfur - c.sulfur);
  s.up[id]++;
  log(s, `The foreman bought ${UPGRADES[id].name.toLowerCase()}, level ${s.up[id]}. ${UPGRADES[id].about}.`, 'upgrade');
}

// The foreman buys whichever thing is affordable soonest.
export function foremanPlan(s, r = rates(s)) {
  const share = shares(s);
  const wait = cost => Math.max(...ORES.map(o => (cost[o] > s[o] ? (cost[o] - s[o]) / (r[o] * (1 - share[o])) : 0)));
  const plans = [{ id: 'miner', name: 'a new miner', cost: { iron: hireCost(s), sulfur: 0 } }];
  for (const [id, u] of Object.entries(UPGRADES)) {
    if (s.up[id] < u.max) plans.push({ id, name: `${u.name.toLowerCase()}, level ${s.up[id] + 1}`, cost: upgradeCost(s, id) });
  }
  for (const p of plans) p.wait = wait(p.cost);
  return plans.reduce((a, b) => (b.wait < a.wait - 1e-6 ? b : a));
}

function openFork(s) {
  const left = Object.keys(TUNNELS), options = [];
  while (options.length < 2) options.push(...left.splice(Math.floor(rand(s) * left.length), 1));
  s.tunnel = null;
  s.fork = { options };
  log(s, `The mine splits at ${Math.floor(s.depth)} m. The crew stays in the main tunnel until you pick another.`, 'fork');
}

const planGas = s => { s.gasAt = s.t + between(s, 2400, 6000) / (TUNNELS[s.tunnel]?.gas ?? 1); };
function endGas(s) { s.gas = null; planGas(s); }

function nextEvent(s, r) {
  const events = [[s.findAt, () => {
    const iron = Math.round(Math.max(3, rates(s, false).iron * 120));
    const trophy = TROPHY.map(words => pick(s, words)).join(' ');
    gain(s, 'iron', iron);
    s.found++;
    s.trophies.push(trophy);
    if (s.trophies.length > SHELF_MAX) s.trophies.shift();
    log(s, `${pick(s, NAMES)} dug up a ${trophy}. Sold the dirt on it for ${iron} iron.`, 'find');
    s.findAt = s.t + between(s, 1500, 4500) / (TUNNELS[s.tunnel]?.finds ?? 1);
  }]];
  if (s.boostUntil > s.t) events.push([s.boostUntil, () => { s.boostUntil = 0; }]);
  if (s.gas) events.push([s.gas.until, () => {
    log(s, s.gas.venting ? 'The gas is vented. Everyone breathes again.' : 'The gas cleared by itself.', 'gas');
    endGas(s);
  }]);
  else if (s.gasAt) events.push([s.gasAt, () => {
    s.gas = { until: s.t + 2400 - (has(s, 'canary') ? 0 : 600 * s.up.pump), venting: false };
    log(s, `Hit a gas pocket at ${Math.floor(s.depth)} m.${has(s, 'canary') ? '' : ' Work slowed down.'}`, 'gas');
  }]);
  if (r.dig > 0) {
    const edge = (Math.floor(s.depth / BAND + 1e-9) + 1) * BAND;
    events.push([s.t + (edge - s.depth) / r.dig, () => {
      s.depth = edge;
      if (edge === GAS_DEPTH) planGas(s);
      if (edge % FORK === 0 && edge < FLOOR) openFork(s);
      if (DEEP[edge]) log(s, `${edge} m. ${DEEP[edge]}`, 'depth');
    }]);
  }
  if (has(s, 'owl') && s.seenAt + AWAY > s.t) events.push([s.seenAt + AWAY, () => {}]);
  const plan = foremanPlan(s, r);
  events.push([s.t + plan.wait, () => (plan.id === 'miner' ? hire(s) : upgrade(s, plan.id))]);
  for (const ore of ORES) {
    const need = missing(s, ore);
    if (need && r[ore]) events.push([s.t + need / (r[ore] * GOAL_SHARE), () => { s.saved[ore] = goalCost(s)[ore]; meetGoal(s); }]);
  }
  // Near-ties go to the first in the list, so rounding cannot change the order.
  return events.reduce((a, b) => (b[0] < a[0] - 1e-6 ? b : a));
}

export function advance(s, now) {
  while (s.t < now) {
    const r = rates(s), share = shares(s);
    const [at, run] = nextEvent(s, r);
    const end = Math.max(s.t, Math.min(at, now));
    const dt = end - s.t;
    s.depth += r.dig * dt; s.dug += r.dig * dt;
    for (const ore of ORES) gain(s, ore, r[ore] * dt, share[ore]);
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
    // What the player digs up goes to their goal first.
    gain(s, 'iron', hits * Math.max(1, base.iron), 1);
    gain(s, 'sulfur', hits * base.sulfur, 1);
    s.hits += hits;
    if (s.hits < VEIN_HITS) return {};
    const iron = Math.round(Math.max(10, base.iron * 90));
    const sulfur = Math.round(base.sulfur * 90);
    gain(s, 'iron', iron, 1);
    gain(s, 'sulfur', sulfur, 1);
    s.hits = 0;
    s.veinAt = s.t + VEIN_REST;
    fireUp(s, has(s, 'cook') ? 2400 : 1200);
    return { cracked: { iron, sulfur } };
  },
  goal(s, { id }) {
    if (id === null) {
      for (const ore of ORES) { s[ore] += s.saved[ore]; s.saved[ore] = 0; }
      s.goal = null;
      return;
    }
    if (!Object.hasOwn(SPECIALISTS, id)) refuse('Nobody by that name');
    if (has(s, id)) refuse('Already on the crew');
    if (s.crew.length >= bunks(s)) refuse('No free bunk');
    s.goal = id;
  },
  dismiss(s, { id }) {
    if (!has(s, id)) refuse('Not on the crew');
    s.crew = s.crew.filter(c => c !== id);
    log(s, `${SPECIALISTS[id].name} packed up and left.`, 'joined');
  },
  tunnel(s, { id }) {
    if (!s.fork?.options.includes(id)) refuse('That tunnel is not here');
    const t = TUNNELS[id];
    s.tunnel = id;
    s.fork = null;
    if (t.finds) s.findAt = s.t + (s.findAt - s.t) / t.finds;
    if (t.gas && s.gasAt && !s.gas) s.gasAt = s.t + (s.gasAt - s.t) / t.gas;
    log(s, `You sent the crew down a side tunnel: ${t.name.toLowerCase()}. ${t.about}`, 'fork');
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
    const lucky = rand(s) < 0.7;
    if (lucky || has(s, 'blaster')) {
      const times = (has(s, 'blaster') ? 2 : 1) * (s.tunnel === 'gassy' ? 2 : 1);
      const sulfur = Math.round(Math.max(12, rates(s, false).sulfur * 1200)) * times;
      gain(s, 'sulfur', sulfur, 1);
      if (has(s, 'blaster')) fireUp(s, 3600);
      log(s, `Lit the gas. A clean blast! +${sulfur} sulfur.`, 'gas');
      return { blast: 'good', sulfur };
    }
    const lost = Math.min(s.miners - 2, Math.max(1, Math.round(s.miners * 0.08)));
    s.miners -= lost;
    log(s, lost ? `Lit the gas. Too much of it. ${lost === 1 ? 'One miner' : `${lost} miners`} quit on the spot.` : 'Lit the gas. Singed eyebrows, nothing more.', 'gas');
    return { blast: 'bad', lost };
  },
};

function fireUp(s, seconds) {
  const cap = (has(s, 'cook') ? 6 : 3) * 3600;
  s.boostUntil = Math.min(Math.max(s.boostUntil, s.t) + seconds, s.t + cap);
}

export function act(s, now, action, args = {}) {
  advance(s, now);
  if (!Object.hasOwn(ACTIONS, action)) refuse('No such action');
  const result = ACTIONS[action](s, args) ?? {};
  meetGoal(s);
  return result;
}

export function upgradeCost(s, id) {
  const c = UPGRADES[id].cost(s.up[id]);
  return { iron: Math.ceil(c.iron ?? 0), sulfur: Math.ceil(c.sulfur ?? 0) };
}

// Bring the mine up to date for a player who is looking at it, and say what
// happened if they were gone for more than five minutes.
export function visit(s, now) {
  const before = { seenAt: s.seenAt, dug: s.dug, iron: s.minedIron, sulfur: s.minedSulfur, miners: s.miners, found: s.found, crew: [...s.crew] };
  advance(s, now);
  s.seenAt = Math.max(s.seenAt, now);
  if (now - before.seenAt < AWAY) return null;
  return {
    seconds: now - before.seenAt, dug: s.dug - before.dug, iron: s.minedIron - before.iron,
    sulfur: s.minedSulfur - before.sulfur, miners: s.miners - before.miners,
    trophies: s.found - before.found, joined: s.crew.filter(id => !before.crew.includes(id)),
  };
}

// What the player may see. Upcoming events and the random state stay out.
export function view(s) {
  return {
    t: s.t, depth: s.depth, iron: s.iron, sulfur: s.sulfur, miners: s.miners, order: s.order, up: s.up,
    boostUntil: s.boostUntil, hits: s.hits, veinAt: s.veinAt, gas: s.gas, trophies: s.trophies, found: s.found, journal: s.journal,
    goal: s.goal, saved: s.saved, crew: s.crew, hired: s.hired, tunnel: s.tunnel, fork: s.fork,
    rates: rates(s), shares: shares(s), plan: foremanPlan(s),
  };
}
