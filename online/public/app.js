import { api } from './api.js';
import { UPGRADES, ORDERS, SPECIALISTS, TUNNELS, VEIN_HITS, FLOOR, BAND, FORK, layerAt, gasSpeed, goalCost, bunks, boost } from './engine.js';

const $ = id => document.getElementById(id);
const esc = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const pickOne = list => list[Math.floor(Math.random() * list.length)];

let mine = null;      // what the server last told us
let offset = 0;       // server clock minus ours, in seconds
let taps = 0;         // taps not yet sent
let queue = Promise.resolve();
const now = () => Date.now() / 1000 + offset;

function short(n) {
  n = Math.floor(n);
  if (n < 10000) return n.toLocaleString('en');
  const i = Math.min(4, Math.floor(Math.log10(n) / 3));
  return `${(Math.floor(n / 1000 ** i * 10) / 10)}${['', 'k', 'M', 'B', 'T'][i]}`;
}
function duration(seconds) {
  const m = Math.max(1, Math.round(seconds / 60)), h = Math.floor(m / 60), d = Math.floor(h / 24);
  const say = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (d) return `${say(d, 'day')}${h % 24 ? ` ${say(h % 24, 'hour')}` : ''}`;
  if (h) return `${say(h, 'hour')}${m % 60 ? ` ${say(m % 60, 'minute')}` : ''}`;
  return say(m, 'minute');
}
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const perMinute = r => `${r * 60 < 10 ? (r * 60).toFixed(1) : short(r * 60)} a minute`;
const set = (id, text) => { const el = $(id); if (el.textContent !== text) el.textContent = text; };
const lastHtml = {};
const setHtml = (id, html) => { if (lastHtml[id] !== html) { lastHtml[id] = html; $(id).innerHTML = html; } };

// --- Talking to the mine ---------------------------------------------------

function receive(data) {
  offset = data.now - Date.now() / 1000;
  const first = !mine;
  mine = data.mine;
  set('who', `Foreman ${data.name}.`);
  $('door').hidden = true; $('game').hidden = false;
  draw(); frame();
  if (first) nextTask();
  if (data.away) showAway(data.away);
  return data;
}
function showDoor() { mine = null; taps = 0; $('door').hidden = false; $('game').hidden = true; }

// One request at a time, so answers always arrive in order.
function send(work) {
  queue = queue.then(work).then(data => { if (data?.mine) receive(data); set('message', ''); return data; }).catch(e => {
    if (e.status === 401) showDoor();
    else set('message', e instanceof TypeError ? 'Cannot reach the mine. Trying again soon.' : e.message);
  });
  return queue;
}
const look = () => send(() => api.look());

function flushTaps() {
  if (!taps) return;
  const n = taps; taps = 0;
  if (mine) mine.hits = Math.min(VEIN_HITS, mine.hits + n);
  send(() => api.act('tap', { n })).then(data => {
    const c = data?.result?.cracked;
    if (c) float(`+${short(c.iron)} iron`);
  });
}
function float(text) {
  const el = document.createElement('i');
  el.textContent = text;
  el.style.setProperty('--dx', `${Math.random() * 60 - 30}px`);
  $('floats').append(el);
  setTimeout(() => el.remove(), 800);
}

// --- Drawing ---------------------------------------------------------------

function art() {
  const d = mine.depth, y = m => 250 + (m - d) * 7; // 7 units a metre, chamber floor at the current depth
  let s = '';
  for (let m = Math.floor(d / 4) * 4 - 44; m < d + 20; m += 4) {
    if (m < 0) continue;
    const w = ((m * 37) % 17) - 8, top = y(m);
    s += `<path d="M0 ${top}Q100 ${top + w} 200 ${top + 3}T390 ${top - w / 2}V${top + 13}Q290 ${top + 16 + w} 190 ${top + 13}T0 ${top + 14}Z" fill="var(--rock2)" opacity="${m % 8 ? 0.35 : 0.7}"/>`;
  }
  const top = y(0);
  if (d < 45) s += `<path d="M0 -900H390V${top}H0Z" fill="#8fc3cf"/><path d="M60 ${top} 88 ${top - 74}h44l28 74h-14l-10-26H84L74 ${top}Z" fill="#6b4a35"/>`;
  s += `<clipPath id="under"><path d="M0 ${Math.max(-10, top)}H390V360H0Z"/></clipPath>`;
  s += '<path clip-path="url(#under)" d="M88-10V200H22Q4 236 16 292H392V206Q330 176 250 190L132 196V-10Z" fill="var(--cave)"/>';
  s += '<path d="M0 290Q90 280 200 292T390 288V360H0Z" fill="var(--rock2)"/><path d="M0 306Q120 296 220 308T390 304V360H0Z" fill="var(--rock)"/>';
  s += `<path d="M104 ${Math.max(-10, y(0) - 70)}V232M116 ${Math.max(-10, y(0) - 70)}V232" stroke="var(--soft)" stroke-width="2"/><path d="M94 232h32v52H94Z" fill="var(--line)"/><path d="M99 238h22v40H99Z" fill="var(--cave)"/>`;
  for (let m = Math.ceil((d - 34) / 10) * 10; m <= d; m += 10) {
    if (m > 0 && y(m) < 190) s += `<path d="M88 ${y(m)}h-12" stroke="var(--ink)" stroke-width="3"/><text x="70" y="${y(m) + 5}" text-anchor="end" font-size="15" font-weight="600" fill="var(--ink)">${m} m</text>`;
  }
  const spots = [214, 172, 52, 240, 146, 30, 72];
  const shown = Math.min(spots.length, Math.ceil(Math.log2(mine.miners + 1)));
  const coats = ['#3f7f8c', '#e8e0d0', '#d9713c', '#5a5f9c'];
  spots.slice(0, shown).forEach((x, i) => {
    const flip = x < 90 ? -1 : 1, by = 288 + (i % 3) * 3;
    s += `<g transform="translate(${x} ${by}) scale(${flip} 1)">
      <path d="M-8 0v-14h6V0Zm8 0v-14h7V0Z" fill="#1b0b0c"/><path d="M-10-12v-15q0-8 9-8t10 8v15Z" fill="${coats[i % 4]}"/>
      <circle cy="-41" r="8" fill="#e9b48e"/><path d="M-10-42q0-11 10-11t10 11h4v3h-24Z" fill="var(--ore)"/><circle cx="9" cy="-46" r="3" fill="#fff"/>
      <g class="pick" style="transform-origin:4px -26px;animation-delay:-${i * 0.23}s"><path d="M4-26 24-40" stroke="#c99a68" stroke-width="4"/><path d="M14-50q12 4 18 20l-5-1q-4-10-15-15Z" fill="#d5dbe0"/></g></g>`;
  });
  return s;
}

function draw() {
  document.body.dataset.layer = layerAt(mine.depth).id;
  setHtml('art', art());
  $('art').classList.toggle('fired', mine.boostUntil > now());
  drawChoices();
  setHtml('upgrades', Object.entries(UPGRADES).map(([id, u]) =>
    `<li><b>${u.name}</b><small>${u.about}</small><span>Level ${mine.up[id]}</span></li>`).join(''));
  const today = new Date(now() * 1000).toDateString();
  setHtml('journal', mine.journal.slice().reverse().map(e => {
    const at = new Date(e.t * 1000);
    const time = at.toDateString() === today ? at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : at.toLocaleDateString([], { day: 'numeric', month: 'short' });
    return `<li class="${esc(e.kind)}"><time>${esc(time)}</time><span>${esc(e.text)}</span></li>`;
  }).join(''));
  set('found', mine.found ? String(mine.found) : '');
  setHtml('trophies', mine.trophies.length ? mine.trophies.slice().reverse().map(t => `<li>${esc(t)}</li>`).join('') : '<li>Empty. Give it a few minutes.</li>');
}

// One look for every choice: a filled card with a tick is what you have chosen.
function choice({ act, id, name, about, chosen, tag, disabled }) {
  return `<button class="choice" data-act="${act}" data-id="${id}" id="${act}-${id}" aria-pressed="${!!chosen}" ${disabled ? 'disabled' : ''}>
    <i class="tick" aria-hidden="true"></i><span>${esc(name)}<small>${esc(about)}</small></span><em>${esc(tag)}</em></button>`;
}
function drawChoices() {
  const { order, goal, crew, tunnel, fork } = mine;
  setHtml('orders', Object.entries(ORDERS).map(([id, o]) =>
    choice({ act: 'order', id, ...o, chosen: order === id, tag: order === id ? 'Selected' : 'Switch' })).join(''));
  set('chosen-order', ORDERS[order].name);

  const nextFork = (Math.floor(mine.depth / FORK + 1e-9) + 1) * FORK;
  set('tunnel-hint', fork ? 'The mine splits here. Pick a side tunnel, and the crew follows it until the next split.'
    : nextFork < FLOOR ? `The mine splits again at ${nextFork} m.` : 'No more splits below here.');
  setHtml('tunnels', (fork ? fork.options.map(id => choice({ act: 'tunnel', id, ...TUNNELS[id], tag: 'Choose' }))
    : tunnel ? [choice({ act: 'tunnel', id: tunnel, ...TUNNELS[tunnel], chosen: true, tag: 'Selected' })] : []).join(''));
  set('chosen-tunnel', fork ? 'Choose one!' : tunnel ? TUNNELS[tunnel].name : 'Main tunnel');
  $('chosen-tunnel').parentElement.classList.toggle('waiting', !!fork);

  const free = bunks(mine) - crew.length, c = goalCost(mine);
  const price = `${short(c.iron)} iron${c.sulfur ? ` and ${short(c.sulfur)} sulfur` : ''}`;
  set('bunks', `${crew.length} of ${bunks(mine)} ${bunks(mine) === 1 ? 'bunk' : 'bunks'} taken`);
  set('goal-hint', goal ? `Saving for ${SPECIALISTS[goal].name}. Half of all ore goes here, and everything you dig up yourself.`
    : free > 0 ? `Choose who to save up for. The next one costs ${price}.`
    : bunks(mine) < 3 ? `No free bunk. The next one opens at ${bunks(mine) * 100} m, or send someone away.` : 'No free bunk. Send someone away to make room.');
  $('goal-progress').hidden = !goal;
  setHtml('specialists', Object.entries(SPECIALISTS).map(([id, p]) => crew.includes(id)
    ? `<div class="choice on"><i class="tick" aria-hidden="true"></i><span>${esc(p.name)}<small>${esc(p.about)}</small></span><button class="link" data-act="dismiss" data-id="${id}" id="dismiss-${id}">Send away</button></div>`
    : choice({ act: 'goal', id, ...p, chosen: goal === id, tag: goal === id ? 'Selected' : free > 0 ? 'Choose' : '', disabled: free <= 0 })).join(''));
  set('chosen-goal', goal ? SPECIALISTS[goal].name : free > 0 ? 'Choose one!' : 'Bunks full');
  $('chosen-goal').parentElement.classList.toggle('waiting', !goal && free > 0);
}

// Runs four times a second. Between answers, counts on from the last known rates.
function frame() {
  if (!mine) return;
  const t = now(), dt = Math.max(0, t - mine.t), r = mine.rates;
  const edge = Math.min(FLOOR, (Math.floor(mine.depth / BAND + 1e-9) + 1) * BAND);
  const depth = Math.min(edge, mine.depth + r.dig * dt);
  const store = {}, saved = {}, cost = goalCost(mine);
  for (const o of ['iron', 'sulfur']) {
    store[o] = mine[o] + r[o] * (1 - mine.shares[o]) * dt;
    saved[o] = Math.min(cost[o], mine.saved[o] + r[o] * mine.shares[o] * dt);
  }
  set('depth', `${(Math.floor(depth * 10) / 10).toFixed(1)} m`);
  set('layer', depth >= FLOOR ? 'Hit silver rock' : `${layerAt(mine.depth).name} layer, digging ${(r.dig * 3600).toFixed(1)} m an hour`);
  set('iron', short(store.iron)); set('iron-rate', perMinute(r.iron));
  set('sulfur', short(store.sulfur)); set('sulfur-rate', r.sulfur ? perMinute(r.sulfur) : 'From 100 m down');
  set('miners', String(mine.miners));
  if (mine.goal) {
    const total = cost.iron + cost.sulfur;
    $('goal-bar').style.transform = `scaleX(${(saved.iron + saved.sulfur) / total})`;
    const left = Math.max(...['iron', 'sulfur'].map(o => (saved[o] < cost[o] ? (cost[o] - saved[o]) / (r[o] * mine.shares[o]) : 0)));
    set('goal-numbers', `${short(saved.iron)} of ${short(cost.iron)} iron${cost.sulfur ? `, ${short(saved.sulfur)} of ${short(cost.sulfur)} sulfur` : ''}. ${left < 1e7 ? `About ${duration(left)} to go.` : 'Dig to the sulfur first.'}`);
  }
  const { plan } = mine;
  const part = Math.min(...['iron', 'sulfur'].map(o => (plan.cost[o] ? Math.min(1, store[o] / plan.cost[o]) : 1)));
  $('plan-bar').style.transform = `scaleX(${part})`;
  set('plan', `Next: ${plan.name}, ${short(plan.cost.iron)} iron${plan.cost.sulfur ? ` and ${short(plan.cost.sulfur)} sulfur` : ''}`);
  const fired = mine.boostUntil - t;
  set('speed', fired > 0 ? `Fired up! Working ${boost(mine)} times as fast for ${fired > 90 ? duration(fired) : `${Math.ceil(fired)} seconds`}.` : 'Working at their own pace. Crack a vein to fire them up.');
  const rest = mine.veinAt - t, hits = Math.min(VEIN_HITS, mine.hits + taps);
  $('vein').disabled = rest > 0;
  set('vein-text', rest > 0 ? `Next vein ${clock(rest + 1)}` : `Tap! ${VEIN_HITS - hits} to go`);
  $('crack').style.strokeDasharray = `${rest > 0 ? 0 : hits / VEIN_HITS * 100} 100`;
  $('gas').hidden = !mine.gas || mine.gas.until <= t;
  if (mine.gas) {
    set('gas-text', mine.gas.venting ? `Venting. Clear in ${clock(Math.max(0, mine.gas.until - t))}.`
      : `The crew works at ${Math.round(gasSpeed(mine) * 100)}% speed. It clears by itself in ${duration(mine.gas.until - t)}.`);
    set('ignite-odds', mine.crew.includes('blaster') ? 'Otis never misses: double sulfur' : '70%: sulfur. 30%: miners quit');
    $('gas-choices').hidden = mine.gas.venting;
  }
}

function showAway(a) {
  set('away-time', `The crew was on its own for ${duration(a.seconds)}.`);
  const lines = [
    `Dug ${a.dug.toFixed(1)} m deeper`, ...a.joined.map(id => `${SPECIALISTS[id].name} joined your crew`), `Hauled up ${short(a.iron)} iron${a.sulfur >= 1 ? ` and ${short(a.sulfur)} sulfur` : ''}`,
    a.miners > 0 && `Hired ${a.miners} ${a.miners === 1 ? 'miner' : 'miners'}`,
    a.trophies && `Found ${a.trophies} ${a.trophies === 1 ? 'trophy' : 'trophies'}, including the ${mine.trophies.at(-1)}`,
    mine.fork && 'The mine splits. Choose a tunnel',
    !mine.goal && mine.crew.length < bunks(mine) && 'There is a free bunk. Choose a new goal',
  ];
  setHtml('away-list', lines.filter(Boolean).map(l => `<li>${esc(l)}</li>`).join(''));
  if (!$('away').open) $('away').showModal();
}

// --- What the crew claims to be doing. Only for show. ------------------------

const DOING = ['Arguing with', 'Tunnelling around', 'Politely moving', 'Naming', 'Undermining', 'Hitting', 'Apologising to', 'Filing a report about', 'Out-staring', 'Weighing', 'Licking', 'Negotiating with'];
const THING = {
  iron: ['a stubborn boulder', 'some very red dirt', 'a rock shaped like Otis', 'a load-bearing pebble', 'an iron nugget with ambitions', 'the same wall as yesterday', 'a mole of some importance', 'a suspicious echo'],
  sulfur: ['a smell with a personality', 'a yellow boulder', 'a crystal that hums', 'an egg-scented wall', 'a bubbling puddle', 'whoever keeps tapping back', 'a warm draught', 'a sulfur lump in a bad mood'],
};
let taskTimer;
function nextTask() {
  clearTimeout(taskTimer);
  let ms = 6000 + Math.random() * 6000;
  if (mine) {
    if (mine.boostUntil > now()) ms /= boost(mine);
    set('task', mine.gas ? 'Holding their breath…' : `${pickOne(DOING)} ${pickOne(THING[layerAt(mine.depth).id])}…`);
    $('task-bar').animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: ms, fill: 'forwards' });
  }
  taskTimer = setTimeout(nextTask, ms);
}

// --- Input -------------------------------------------------------------------

document.addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  const { act, id, skip, go } = button.dataset;
  if (go) return $(go).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  if (button.getAttribute('aria-pressed') === 'true') return;
  if (act === 'dismiss' && !button.dataset.sure) {
    button.dataset.sure = 1; button.textContent = 'Tap again to confirm';
    setTimeout(() => { delete button.dataset.sure; button.textContent = 'Send away'; }, 4000);
    return;
  }
  if (skip) { flushTaps(); send(() => api.skip(Number(skip))); }
  else if (act === 'tap') {
    if (mine.hits + taps >= VEIN_HITS) return;
    taps++; float('Clang!'); frame();
    if (mine.hits + taps >= VEIN_HITS) flushTaps();
  } else if (act) {
    flushTaps();
    send(() => api.act(act, id ? { id } : {}));
  }
});
$('enter').addEventListener('submit', async e => {
  e.preventDefault();
  set('door-error', '');
  try {
    receive(await api[e.submitter?.value === 'login' ? 'login' : 'signup']($('name').value, $('password').value));
    $('password').value = '';
  } catch (err) { set('door-error', err instanceof TypeError ? 'Cannot reach the server.' : err.message); }
});
$('logout').addEventListener('click', () => { flushTaps(); send(async () => { await api.logout(); showDoor(); }); });
document.addEventListener('visibilitychange', () => { if (mine && !document.hidden) look(); });

if (api.preview) {
  $('secret').hidden = $('login').hidden = true;
  $('tools').hidden = false;
}
$('logout').textContent = api.preview ? 'Start over' : 'Log out';
setInterval(frame, 250);
setInterval(flushTaps, 500);
setInterval(() => { if (mine && !document.hidden) look(); }, 10000);
look();
