// Prints how long different kinds of player take. Run: npm run pacing
import { newMine, advance, visit, act, bunks, SPECIALISTS } from '../public/engine.js';

export const GOAL = 300; // the depth these runs are timed to

function play(s, now, { goals, tunnels }) {
  const go = (a, x) => act(s, now, a, x);
  if (s.gas && !s.gas.venting) go(s.miners > 8 ? 'ignite' : 'vent');
  if (s.veinAt <= now) go('tap', { n: 15 });
  const next = goals.find(id => !s.crew.includes(id));
  if (!s.goal && next && s.crew.length < bunks(s)) go('goal', { id: next });
  if (s.fork) go('tunnel', { id: tunnels.find(id => s.fork.options.includes(id)) });
}
const DEFAULT = { goals: ['shouter', 'cook', 'curator'], tunnels: ['soft', 'rich', 'old', 'gassy'], order: 'dig' };

export function run(isPlaying, { seed = 1, hours = 24 * 14, ...style } = {}) {
  const s = newMine(0, seed), at = {}, joined = [], how = { ...DEFAULT, ...style };
  s.order = how.order;
  for (let t = 0; t <= hours * 3600; t += 5) {
    if (isPlaying(t)) { visit(s, t); play(s, t, how); } else advance(s, t);
    while (joined.length < s.hired) joined.push(+(t / 3600).toFixed(1));
    for (const d of [10, 50, 100, 200, GOAL]) if (s.depth >= d && !at[d]) at[d] = +(t / 3600).toFixed(1);
    if (s.depth >= GOAL) break;
  }
  return { hoursTo: at, joined, miners: s.miners, up: Object.values(s.up).join('/') };
}
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const h = 3600, print = (name, r) => console.log(name.padEnd(26), JSON.stringify(r));
  const visits = t => t % (6 * h) < 300;
  print('never returns', run(() => false));
  print('5 min, 4x a day', run(visits));
  print('15 min, 4x a day', run(t => t % (6 * h) < 900));
  print('always playing', run(() => true));
  print('5 min, 4x, no goals', run(visits, { goals: [] }));
  print('5 min, 4x, hauling', run(visits, { order: 'haul' }));
  const deep = newMine(0, 1);
  print('never returns, by day', Object.fromEntries([1, 7, 30, 365].map(d => [d, Math.round(advance(deep, d * 24 * h).depth)])));
  for (const id of Object.keys(SPECIALISTS)) print(`5 min, 4x, only ${id}`, run(visits, { goals: [id] }));
}
