import test from 'node:test';
import assert from 'node:assert/strict';
import { newMine, load, advance, act, visit, view, bunks, goalCost, score, boards, Refused, WEEK, VEIN_HITS, SPECIALISTS, TUNNELS } from '../public/engine.js';
import { createServer } from '../server.js';
import { run, GOAL } from './pacing.mjs';

const near = (a, b) => assert.ok(Math.abs(a - b) <= 1e-3 * Math.max(1, Math.abs(b)), `${a} is not near ${b}`);

test('a mine left alone digs, hires, upgrades and collects by itself', () => {
  const s = advance(newMine(0, 1), 12 * 3600);
  assert.ok(s.depth > 100 && s.miners > 10 && s.found > 5 && s.sulfur >= 0 && s.iron >= 0);
  assert.ok(Object.values(s.up).some(l => l > 0));
});

test('looking often or once gives the same mine', () => {
  const once = advance(newMine(0, 7), 86400);
  const often = newMine(0, 7);
  for (let t = 0; t <= 86400; t += 13) advance(often, t);
  advance(often, 86400);
  near(often.depth, once.depth); near(often.iron, once.iron); near(often.mined.sulfur, once.mined.sulfur);
  assert.equal(often.miners, once.miners);
  assert.deepEqual(often.trophies, once.trophies);
});

test('ten years away is quick to work out, and there is no bottom', () => {
  const start = performance.now();
  const s = newMine(0, 3);
  let last = 0;
  for (const years of [1, 2, 5, 10]) {
    advance(s, years * 365 * 86400);
    assert.ok(s.depth > last + 500, 'still getting deeper');
    last = s.depth;
  }
  assert.ok(Number.isFinite(s.iron) && s.trophies.length <= 60);
  assert.ok(performance.now() - start < 5000);
});

test('active play is three to four times as fast as leaving it alone', () => {
  const idle = run(() => false).hoursTo[GOAL], active = run(() => true).hoursTo[GOAL];
  assert.ok(idle / active > 2.8 && idle / active < 4.5, `ratio ${idle / active}`);
});

test('impossible tapping is ignored', () => {
  const s = newMine(1000, 1);
  act(s, 1000, 'tap', { n: 5 });
  act(s, 1000, 'tap', { n: 1000 });
  assert.equal(s.hits, 6);
  for (const n of [-5, 0, 1.5, '9', NaN, undefined]) assert.throws(() => act(s, 1001, 'tap', { n }), Refused);
});

test('cracking a vein fires up the crew, then the vein rests', () => {
  const s = newMine(1000, 1);
  assert.ok(act(s, 1000, 'tap', { n: VEIN_HITS }).cracked.iron > 0);
  assert.ok(s.boostUntil > 1000);
  assert.throws(() => act(s, 1010, 'tap', { n: 1 }), Refused);
});

test('a goal is saved for while away, then joins and changes the rules', () => {
  const s = newMine(0, 1);
  act(s, 0, 'goal', { id: 'owl' });
  const away = visit(s, 5 * 3600);
  assert.deepEqual(away.joined, ['owl']);
  assert.equal(s.goal, null);
  assert.ok(Object.values(s.saved).every(n => n === 0));
  assert.ok(s.miners > 5, 'the foreman kept hiring');
});

test('ore the player digs up goes to the goal, and dropping the goal gives it back', () => {
  const s = newMine(1000, 1);
  act(s, 1000, 'goal', { id: 'cook' });
  act(s, 1000, 'tap', { n: 10 });
  assert.equal(s.iron, 0);
  assert.equal(s.saved.iron, 10);
  act(s, 1000, 'goal', { id: 'curator' });
  assert.equal(s.saved.iron, 10);
  act(s, 1000, 'goal', { id: null });
  assert.equal(s.iron, 10);
});

test('bunks limit the crew, and a taken bunk can be freed', () => {
  const s = newMine(0, 1);
  s.crew = ['cook'];
  assert.equal(bunks(s), 1);
  assert.throws(() => act(s, 0, 'goal', { id: 'owl' }), Refused);
  assert.throws(() => act(s, 0, 'dismiss', { id: 'owl' }), Refused);
  act(s, 0, 'dismiss', { id: 'cook' });
  act(s, 0, 'goal', { id: 'owl' });
  for (const id of ['toString', 'nobody', undefined]) assert.throws(() => act(s, 0, 'goal', { id }), Refused);
  for (s.hired = 0; s.hired < 8; s.hired++) assert.ok(goalCost(s).iron > 0 && Number.isFinite(goalCost(s).sulfur));
});

test('tunnels: two on offer, one pick, and ignoring them never stops the mine', () => {
  const s = newMine(0, 2);
  assert.throws(() => act(s, 0, 'tunnel', { id: 'soft' }), Refused);
  let t = 0;
  while (!s.fork) advance(s, t += 60);
  assert.equal(new Set(s.fork.options).size, 2);
  const [a, b] = s.fork.options;
  act(s, t, 'tunnel', { id: a });
  assert.throws(() => act(s, t, 'tunnel', { id: b }), Refused);
  assert.ok(TUNNELS[s.tunnel]);
  while (s.depth < 100) advance(s, t += 60);
  assert.equal(s.tunnel, null);
  const before = s.depth;
  assert.ok(advance(s, t + 30 * 86400).depth > before + 300);
});

test('the player cannot do the foreman\'s job', () => {
  const s = newMine(0, 1);
  for (const a of ['hire', 'upgrade', 'constructor']) assert.throws(() => act(s, 0, a, { id: 'picks' }), Refused);
});

test('mines saved by the first version still load', () => {
  const old = { v: 1, t: 0, seenAt: 0, rng: 5, depth: 162, iron: 61, sulfur: 4762, miners: 49, order: 'stock',
    up: { picks: 5, carts: 5, lamps: 5, pump: 3, powder: 4, canteen: 4 }, boostUntil: 0, hits: 3, veinAt: 0, lastTap: 0,
    gas: null, gasAt: 4000, findAt: 1000, dug: 162, minedIron: 5e4, minedSulfur: 6e3, trophies: ['Rusty spoon of Destiny'], found: 11, journal: [] };
  const s = load(structuredClone(old));
  assert.equal(s.order, 'haul');
  assert.equal(s.fork.options.length, 2);
  advance(s, 3600);
  assert.ok(s.depth > 162 && view(s).plan.name);
  assert.deepEqual(load(structuredClone(s)), s);
});

test('projects need depth, repeat by themselves and never touch the foreman\'s ore', () => {
  const s = newMine(0, 1);
  assert.throws(() => act(s, 0, 'goal', { id: 'train' }), Refused);
  advance(s, 2 * 86400);
  const { silver } = s;
  assert.ok(silver > 0 && s.depth > 300);
  act(s, s.t, 'goal', { id: 'train' });
  let spent = 0;
  for (let n = 0; n < s.done.train; n++) spent += goalCost({ ...s, done: { train: n } }).silver;
  assert.ok(spent > 0, 'the store pays for a round at once');
  assert.ok(goalCost(s).silver > s.saved.silver);
  near(s.silver + s.saved.silver + spent, silver);
  advance(s, s.t + 20 * 86400);
  assert.ok(s.done.train >= 2 && s.goal === 'train');
  assert.equal(s.saved.iron, 0);
});

test('switching goals never loses or creates ore', () => {
  const s = newMine(0, 1);
  advance(s, 10 * 86400);
  Object.assign(s, { iron: 1e9, sulfur: 1e9, silver: 1e9, gold: 1e9, hired: 3 });
  const total = () => ['iron', 'sulfur', 'silver', 'gold'].map(o => Math.round(s[o] + s.saved[o]));
  s.done.train = s.done.gild = 12;
  const before = total();
  for (const id of ['cook', 'train', 'owl', 'gild', 'train', 'cook', null]) { act(s, s.t, 'goal', { id }); assert.deepEqual(total(), before); }
});

test('score boards rank by depth and by first week, and always show the player', () => {
  const list = Array.from({ length: 30 }, (_, i) => ({ name: `p${i}`, depth: i, week: 30 - i, days: 1, fixed: true }));
  const b = boards(list, 'p2');
  assert.equal(b.deepest[0].name, 'p29');
  assert.equal(b.week[0].name, 'p0');
  assert.equal(b.deepest.length, 11);
  assert.deepEqual([b.deepest.at(-1).name, b.deepest.at(-1).rank, b.deepest.at(-1).you], ['p2', 28, true]);
  const s = advance(newMine(0, 1), WEEK);
  const { week } = score(s, 'x');
  advance(s, 3 * WEEK);
  assert.equal(score(s, 'x').week, week);
  assert.ok(s.depth > week);
});

test('every specialist can be saved for and played with', () => {
  for (const id of Object.keys(SPECIALISTS)) assert.ok(run(t => t % 21600 < 300, { goals: [id] }).hoursTo[GOAL]);
});

test('gas can be vented or lit, once', () => {
  for (let seed = 1; seed < 20; seed++) {
    const s = newMine(0, seed);
    for (let t = 0; !s.gas; t += 60) advance(s, t);
    const lit = structuredClone(s);
    act(s, s.t, 'vent');
    assert.ok(s.gas.until <= s.t + 120);
    assert.throws(() => act(s, s.t, 'ignite'), Refused);
    act(lit, lit.t, 'ignite');
    assert.equal(lit.gas, null);
    assert.ok(lit.miners >= 2);
  }
});

test('the away report covers the time away, and hidden values stay hidden', () => {
  const s = newMine(0, 1);
  assert.equal(visit(s, 60), null);
  const away = visit(s, 60 + 8 * 3600);
  assert.equal(away.seconds, 8 * 3600);
  assert.ok(away.dug > 0 && away.trophies > 0);
  for (const k of ['rng', 'gasAt', 'findAt']) assert.ok(!(k in view(s)));
});

test('accounts: sign up, play, leave, come back', async t => {
  let now = 1_000_000;
  const server = createServer({ clock: () => now });
  await new Promise(r => server.listen(0, r));
  t.after(() => server.close());
  const base = `http://localhost:${server.address().port}`;
  const call = async (path, body, cookie = '', type = 'application/json') => {
    const res = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { cookie, 'content-type': type }, body: body && JSON.stringify(body) });
    return { status: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0], raw: res.headers.get('set-cookie'), data: res.headers.get('content-type').includes('json') ? await res.json() : await res.text() };
  };
  assert.equal((await call('/api/mine')).status, 401);
  assert.equal((await call('/api/signup', { name: 'Ada', password: 'short' })).status, 400);
  const ada = await call('/api/signup', { name: 'Ada', password: 'long enough' });
  assert.equal(ada.status, 200);
  assert.match(ada.raw, /HttpOnly; SameSite=Strict/);
  assert.equal((await call('/api/signup', { name: 'ADA', password: 'long enough' })).status, 409);
  const bob = await call('/api/signup', { name: 'Bob', password: 'long enough' });

  assert.equal((await call('/api/act', { action: 'tap', args: { n: 15 } }, ada.cookie)).status, 200);
  assert.equal((await call('/api/act', { action: 'dismiss', args: { id: 'cook' } }, bob.cookie)).status, 409);
  assert.equal((await call('/api/act', { action: 'tap', args: { n: 1 } }, ada.cookie, 'text/plain')).status, 415);
  assert.equal((await call('/api/mine', null, bob.cookie)).data.mine.iron, 0);

  await call('/api/logout', {}, ada.cookie);
  assert.equal((await call('/api/mine', null, ada.cookie)).status, 401);
  now += 10 * 3600;
  assert.equal((await call('/api/scores')).status, 401);
  const seen = (await call('/api/scores', null, bob.cookie)).data;
  assert.deepEqual(seen.deepest.map(x => x.name).sort(), ['Ada', 'Bob']);
  assert.ok(seen.deepest.every(x => x.depth > 50), 'mines count while their players are away');
  assert.equal((await call('/api/login', { name: 'ada', password: 'wrong password' })).status, 401);
  const back = await call('/api/login', { name: 'ada', password: 'long enough' });
  assert.equal(back.data.away.seconds, 10 * 3600);
  assert.ok(back.data.mine.depth > 50);

  for (const path of ['/server.js', '/../server.js', '/mines.db']) assert.equal((await call(path)).status, 404);
  let last;
  for (let i = 0; i < 12; i++) last = await call('/api/login', { name: 'ada', password: 'guess guess' });
  assert.equal(last.status, 429);
});
