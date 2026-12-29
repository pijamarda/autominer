// The rules of the game. Pure functions with no page, network or clock access, so
// the server and the browser preview run exactly the same code.
//
// Nothing ticks. A mine stores the moment it was last brought up to date (`t`, in
// seconds) and advance() jumps from one event to the next until it reaches `now`.

export const BAND = 10;          // rock gets harder every BAND metres
export const GAS_DEPTH = 40;     // gas pockets start here
export const VEIN_HITS = 15;     // taps to crack a vein
export const VEIN_REST = 90;     // seconds until the next vein
export const FORK = 50;          // the mine splits every FORK metres
export const GOAL_SHARE = 0.5;   // part of the ore set aside for the player's goal
export const WEEK = 7 * 86400;    // age at which a mine's first-week score is fixed
const AWAY = 300;                // seconds without a visit before the player counts as away
const TAPS_PER_SECOND = 12;
const JOURNAL_MAX = 80;

export const ORES = ['iron', 'sulfur', 'silver', 'gold'];
export const LAYERS = [
  { id: 'iron', name: 'Iron', from: 0, ore: { iron: 1 } },
  { id: 'sulfur', name: 'Sulfur', from: 100, ore: { iron: 0.85, sulfur: 0.12 } },
  { id: 'silver', name: 'Silver', from: 300, ore: { iron: 0.8, sulfur: 0.12, silver: 0.02 } },
  { id: 'gold', name: 'Gold', from: 600, ore: { iron: 0.8, sulfur: 0.12, silver: 0.02, gold: 0.004 } },
  // The last layer never ends.
  { id: 'deep', name: 'The Deep', from: 1000, ore: { iron: 0.8, sulfur: 0.12, silver: 0.03, gold: 0.008 } },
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

// Goals that can be bought again and again. Silver and gold are only for these
// and for specialists: the foreman is not allowed to touch them.
export const PROJECTS = {
  train: { name: 'Train the crew', about: 'Everyone works 15% faster, for good. Can be repeated.', from: 300, ore: 'silver', base: 2e5, grow: 4 },
  gild: { name: 'Gild the carts', about: 'Haul 15% more ore, for good. Can be repeated.', from: 600, ore: 'gold', base: 2e6, grow: 4 },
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
  picks: { name: 'Steel picks', about: 'Crew works 25% faster', max: Infinity, cost: l => ({ iron: 60 * 2.3 ** l, sulfur: hard(l) }) },
  carts: { name: 'Ore carts', about: '30% more ore', max: Infinity, cost: l => ({ iron: 90 * 2.3 ** l }) },
  lamps: { name: 'Headlamps', about: 'Digs 25% faster', max: Infinity, cost: l => ({ iron: 130 * 2.3 ** l, sulfur: hard(l) }) },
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
  300: 'The rock shines. Silver, and somebody has been polishing it.',
  400: 'The staircase now has a handrail.',
  500: 'A small sign reads: please wipe your boots.',
  600: 'Gold. The tapping stopped when we arrived.',
  750: 'Found a table set for exactly our number of miners.',
  1000: 'No more layers on the map. The map ends with a drawing of us.',
  1500: 'Whoever was below us is now above us.',
  2000: 'We found daylight. It was a lantern, very far down.',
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

const none = () => ({ iron: 0, sulfur: 0, silver: 0, gold: 0 });

export function newMine(now, seed) {
  const s = {
    v: 3, born: now, week: null, t: now, seenAt: now, rng: seed | 0, depth: 0, iron: 0, sulfur: 0, silver: 0, gold: 0, miners: 2, order: 'dig',
    up: Object.fromEntries(Object.keys(UPGRADES).map(k => [k, 0])),
    boostUntil: 0, hits: 0, veinAt: now, lastTap: now - 60, gas: null, gasAt: null, findAt: 0,
    dug: 0, mined: none(), trophies: [], found: 0,
    goal: null, saved: none(), crew: [], hired: 0, done: { train: 0, gild: 0 }, tunnel: null, fork: null, journal: [],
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
    if (s.depth >= FORK) openFork(s);
  }
  if (s.v === 2) {
    // Older saves did not note when the mine was started. The first journal line is the best clue.
    const born = Math.min(s.t, s.journal[0]?.t ?? s.t);
    Object.assign(s, {
      v: 3, born, week: null, silver: 0, gold: 0, done: { train: 0, gild: 0 },
      mined: { ...none(), iron: s.minedIron, sulfur: s.minedSulfur }, saved: { ...none(), ...s.saved },
    });
    delete s.minedIron; delete s.minedSulfur;
  }
  return s;
}

export const layerAt = depth => LAYERS.findLast(l => depth >= l.from);
export const hireCost = s => Math.ceil(12 * 1.13 ** (s.miners - 2));
// Steep at first, then a gentler curve that keeps rising but never becomes a wall.
const HARD = { until: 300, power: 4.5 };
function hardness(depth) {
  const band = Math.floor(depth / BAND + 1e-9), last = HARD.until / BAND;
  return 400 * 1.45 ** Math.min(band, last) * Math.max(1, band / last) ** HARD.power;
}
export const gasSpeed = s => (has(s, 'canary') ? 1 : 0.5 + 0.15 * s.up.pump);

export const has = (s, id) => s.crew.includes(id);
export const boost = s => (has(s, 'shouter') ? 3.5 : 2.5);
export const BUNK_DEPTHS = [100, 200, 500, 1000];
export const bunks = s => 1 + BUNK_DEPTHS.filter(d => s.depth >= d).length;
// Every specialist costs more than the last, whoever it is.
const SPECIALIST_COSTS = [
  { iron: 250 }, { iron: 40000, sulfur: 3000 }, { iron: 8e5, sulfur: 6e4 },
  { iron: 3e7, sulfur: 2e6, silver: 3e5 }, { iron: 1e9, sulfur: 1e8, silver: 1e7, gold: 1e6 },
];
export function goalCost(s, id = s.goal) {
  if (Object.hasOwn(PROJECTS, id ?? '')) {
    const p = PROJECTS[id];
    return { ...none(), [p.ore]: Math.ceil(p.base * p.grow ** s.done[id]) };
  }
  const last = SPECIALIST_COSTS.length - 1, extra = 6 ** Math.max(0, s.hired - last);
  const c = { ...none(), ...SPECIALIST_COSTS[Math.min(s.hired, last)] };
  for (const o of ORES) c[o] *= extra;
  return c;
}

// Per second. `active: false` leaves out the boost and gas, for sizing rewards.
export function rates(s, active = true) {
  const order = ORDERS[s.order], tunnel = TUNNELS[s.tunnel];
  let power = s.miners * 1.25 ** s.up.picks * 1.15 ** s.done.train;
  if (has(s, 'curator')) power *= 1 + Math.min(50, s.found) / 100;
  if (active && has(s, 'owl') && s.t >= s.seenAt + AWAY) power *= 1.3;
  if (active && s.boostUntil > s.t) power *= boost(s);
  if (active && s.gas) power *= gasSpeed(s);
  const ore = power * order.ore * 1.3 ** s.up.carts * 1.15 ** s.done.gild * 0.03 * (tunnel?.ore ?? 1);
  const mix = layerAt(s.depth).ore;
  return {
    dig: power * order.dig * 1.25 ** s.up.lamps * (tunnel?.dig ?? 1) / hardness(s.depth),
    ...Object.fromEntries(ORES.map(o => [o, ore * (mix[o] ?? 0)])),
  };
}

const missing = (s, ore) => (s.goal ? Math.max(0, goalCost(s)[ore] - s.saved[ore]) : 0);
const mineOnly = ore => ore === 'silver' || ore === 'gold';
// The part of each ore that is going to the goal right now.
export const shares = s => Object.fromEntries(ORES.map(o => [o, !missing(s, o) ? 0 : mineOnly(o) ? 1 : GOAL_SHARE]));

function gain(s, ore, amount, share = 0) {
  const kept = Math.min(missing(s, ore), amount * share);
  s.saved[ore] += kept;
  s[ore] += amount - kept;
  s.mined[ore] += amount;
}

function meetGoal(s) {
  if (!s.goal || ORES.some(o => missing(s, o))) return;
  const id = s.goal, project = PROJECTS[id];
  s.saved = none();
  if (project) {
    s.done[id]++;
    log(s, `${project.name}, round ${s.done[id]}. ${project.about}`, 'joined');
    startSaving(s); // projects carry on until the player picks something else
    meetGoal(s);    // a full store can pay for several rounds at once
    return;
  }
  s.crew.push(id);
  s.hired++;
  s.goal = null;
  log(s, `${SPECIALISTS[id].name} joined the crew. ${SPECIALISTS[id].about}`, 'joined');
}
// Silver and gold already in store count towards a new goal at once.
function startSaving(s) {
  for (const o of ORES.filter(mineOnly)) {
    const n = Math.min(missing(s, o), s[o]);
    s[o] -= n; s.saved[o] += n;
  }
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
  const wait = cost => Math.max(...['iron', 'sulfur'].map(o => (cost[o] > s[o] ? (cost[o] - s[o]) / (r[o] * (1 - share[o])) : 0)));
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
  if (s.week === null) events.push([s.born + WEEK, () => { s.week = s.depth; }]);
  {
    const edge = (Math.floor(s.depth / BAND + 1e-9) + 1) * BAND;
    events.push([s.t + (edge - s.depth) / r.dig, () => {
      s.depth = edge;
      if (edge === GAS_DEPTH) planGas(s);
      if (edge % FORK === 0) openFork(s);
      if (DEEP[edge]) log(s, `${edge} m. ${DEEP[edge]}`, 'depth');
    }]);
  }
  if (has(s, 'owl') && s.seenAt + AWAY > s.t) events.push([s.seenAt + AWAY, () => {}]);
  const plan = foremanPlan(s, r);
  events.push([s.t + plan.wait, () => (plan.id === 'miner' ? hire(s) : upgrade(s, plan.id))]);
  for (const ore of ORES) {
    const need = missing(s, ore);
    if (need && r[ore]) events.push([s.t + need / (r[ore] * shares(s)[ore]), () => { s.saved[ore] = goalCost(s)[ore]; meetGoal(s); }]);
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
    for (const o of ORES) gain(s, o, hits * (o === 'iron' ? Math.max(1, base.iron) : base[o]), 1);
    s.hits += hits;
    if (s.hits < VEIN_HITS) return {};
    const iron = Math.round(Math.max(10, base.iron * 90));
    gain(s, 'iron', iron, 1);
    for (const o of ORES.slice(1)) gain(s, o, base[o] * 90, 1);
    s.hits = 0;
    s.veinAt = s.t + VEIN_REST;
    fireUp(s, has(s, 'cook') ? 2400 : 1200);
    return { cracked: { iron } };
  },
  goal(s, { id }) {
    if (id === null || Object.hasOwn(PROJECTS, id)) {
      if (id && s.depth < PROJECTS[id].from) refuse('Not deep enough yet');
      if (id === s.goal) return;
      // A project uses other ore than what was saved so far, so that goes back.
      for (const ore of ORES) { s[ore] += s.saved[ore]; s.saved[ore] = 0; }
      s.goal = id;
      startSaving(s);
      return;
    }
    if (!Object.hasOwn(SPECIALISTS, id)) refuse('Nobody by that name');
    if (has(s, id)) refuse('Already on the crew');
    if (s.crew.length >= bunks(s)) refuse('No free bunk');
    s.goal = id;
    // Coming from a project, more may be saved than this one needs.
    for (const o of ORES) { const over = s.saved[o] - goalCost(s)[o]; if (over > 0) { s.saved[o] -= over; s[o] += over; } }
    startSaving(s);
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
  const before = { seenAt: s.seenAt, dug: s.dug, mined: { ...s.mined }, done: { ...s.done }, miners: s.miners, found: s.found, crew: [...s.crew] };
  advance(s, now);
  s.seenAt = Math.max(s.seenAt, now);
  if (now - before.seenAt < AWAY) return null;
  return {
    seconds: now - before.seenAt, dug: s.dug - before.dug, miners: s.miners - before.miners,
    trophies: s.found - before.found, joined: s.crew.filter(id => !before.crew.includes(id)),
    mined: Object.fromEntries(ORES.map(o => [o, s.mined[o] - before.mined[o]])),
    rounds: s.done.train - before.done.train + s.done.gild - before.done.gild,
  };
}

// What the player may see. Upcoming events and the random state stay out.
export function view(s) {
  return {
    t: s.t, depth: s.depth, iron: s.iron, sulfur: s.sulfur, silver: s.silver, gold: s.gold, mined: s.mined, done: s.done, miners: s.miners, order: s.order, up: s.up,
    boostUntil: s.boostUntil, hits: s.hits, veinAt: s.veinAt, gas: s.gas, trophies: s.trophies, found: s.found, journal: s.journal,
    goal: s.goal, saved: s.saved, crew: s.crew, hired: s.hired, tunnel: s.tunnel, fork: s.fork,
    rates: rates(s), shares: shares(s), plan: foremanPlan(s),
  };
}

// One line on the high score boards. A mine keeps digging while nobody looks,
// so the caller brings it up to `now` first, on a copy.
export const score = (s, name) => ({
  name, depth: s.depth, week: s.week ?? s.depth, days: Math.floor((s.t - s.born) / 86400), fixed: s.week !== null,
});

// The top of both boards, plus the player's own line if they are further down.
export function boards(scores, me, size = 10) {
  const top = key => {
    const sorted = scores.toSorted((a, b) => b[key] - a[key]).map((x, i) => ({
      rank: i + 1, name: x.name, depth: x[key], days: x.days, fixed: x.fixed, you: x.name === me,
    }));
    return sorted.filter(x => x.rank <= size || x.you);
  };
  return { deepest: top('depth'), week: top('week') };
}
