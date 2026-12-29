// Stand-in for api.js in the shareable preview: same calls, no server, no login.
import { newMine, load, advance, visit, act, view, score, boards } from './public/engine.js';

const KEY = 'autoMinerPreview';
let save = null;
try { save = JSON.parse(localStorage.getItem(KEY)); if (save) load(save.mine); } catch { /* nothing saved, or storage is off */ }
const now = () => Date.now() / 1000 + save.skipped;
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* plays on, unsaved */ } };
function look() {
  if (!save) throw Object.assign(new Error('Start a mine first'), { status: 401 });
  const away = visit(save.mine, now());
  store();
  return { name: save.name, now: now(), away, mine: view(save.mine) };
}
// Nobody else plays in the preview, so these crews stand in for them. They are
// real mines that nobody visits, started some hours before yours, most of them
// with specialists from the first day.
const RIVALS = [['Lazy Lou', 0, []], ['Night Shift Nel', 8, ['owl']], ['The Moles', 30, ['curator']], ['Grandma Pick', 120, ['owl', 'curator']], ['Old Company', 400, []]];
function rivals() {
  const { born } = save.mine;
  return RIVALS.map(([name, hours, crew], i) =>
    score(advance(Object.assign(newMine(born - hours * 3600, i + 1), { crew, hired: crew.length }), now()), name));
}
export const api = {
  preview: true,
  look: async () => look(),
  signup: async name => {
    save = { name: name.trim().slice(0, 20) || 'Foreman', skipped: 0, mine: null };
    save.mine = newMine(now(), Math.floor(Math.random() * 2 ** 31));
    return look();
  },
  logout: async () => { save = null; try { localStorage.removeItem(KEY); } catch { /* storage is off */ } },
  act: async (action, args) => {
    const result = act(save.mine, now(), action, args);
    store();
    return { name: save.name, now: now(), result, mine: view(save.mine) };
  },
  scores: async () => boards([...rivals(), score(advance(structuredClone(save.mine), now()), save.name)], save.name),
  skip: async hours => { save.skipped += hours * 3600; return look(); },
};
