// Prints how long different kinds of player take. Run: npm run pacing
import { newMine, advance, act, hireCost, upgradeCost, UPGRADES, FLOOR } from '../public/engine.js';

function play(s, now) {
  const go = (a, x) => { try { return act(s, now, a, x); } catch { return null; } };
  if (s.gas && !s.gas.venting) go(s.miners > 8 ? 'ignite' : 'vent');
  if (s.veinAt <= now) go('tap', { n: 15 });
  for (;;) {
    const ids = Object.keys(UPGRADES).filter(id => s.up[id] < UPGRADES[id].max && upgradeCost(s, id).iron <= s.iron && upgradeCost(s, id).sulfur <= s.sulfur);
    if (!ids.length) break;
    go('upgrade', { id: ids[0] });
  }
}
export function run(isPlaying, seed = 1, hours = 24 * 14, order = 'dig') {
  const s = newMine(0, seed), at = {};
  s.order = order;
  for (let t = 0; t <= hours * 3600; t += 5) {
    if (isPlaying(t)) play(s, t); else advance(s, t);
    for (const d of [10, 50, 100, 200, FLOOR]) if (s.depth >= d && !at[d]) at[d] = +(t / 3600).toFixed(1);
    if (s.depth >= FLOOR) break;
  }
  return { hoursTo: at, miners: s.miners, up: Object.values(s.up).join('/') };
}
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const h = 3600;
  console.log('never returns   ', JSON.stringify(run(() => false)));
  console.log('5 min, 4x a day ', JSON.stringify(run(t => t % (6 * h) < 300)));
  console.log('15 min, 4x a day', JSON.stringify(run(t => t % (6 * h) < 900)));
  console.log('always playing  ', JSON.stringify(run(() => true)));
}
