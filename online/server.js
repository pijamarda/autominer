// Accounts and saved mines. No dependencies: Node's own HTTP server and SQLite.
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomInt, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { newMine, load, advance, visit, act, view, score, boards, Refused } from './public/engine.js';

const hashPassword = promisify(scrypt);
const sha = text => createHash('sha256').update(text).digest('hex');
const SESSION_DAYS = 30;
const FILES = {
  '/': ['index.html', 'text/html'], '/style.css': ['style.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'], '/api.js': ['api.js', 'text/javascript'],
  '/engine.js': ['engine.js', 'text/javascript'],
};
const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'none'",
};

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

export function createServer({ file = ':memory:', clock = () => Date.now() / 1000, secure = false } = {}) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, key TEXT NOT NULL UNIQUE,
      salt BLOB NOT NULL, hash BLOB NOT NULL, mine TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, player INTEGER NOT NULL REFERENCES players(id), expires REAL NOT NULL);
  `);
  const q = {
    all: db.prepare('SELECT id, name, mine FROM players'),
    byKey: db.prepare('SELECT * FROM players WHERE key = ?'),
    bySession: db.prepare('SELECT p.* FROM sessions s JOIN players p ON p.id = s.player WHERE s.token = ? AND s.expires > ?'),
    add: db.prepare('INSERT INTO players (name, key, salt, hash, mine) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING'),
    save: db.prepare('UPDATE players SET mine = ? WHERE id = ?'),
    login: db.prepare('INSERT INTO sessions VALUES (?, ?, ?)'),
    logout: db.prepare('DELETE FROM sessions WHERE token = ?'),
    expire: db.prepare('DELETE FROM sessions WHERE expires <= ?'),
  };

  // At most 10 account attempts per address every 10 minutes.
  const attempts = new Map();
  function limit(address) {
    const now = clock();
    for (const [k, a] of attempts) if (a.until <= now) attempts.delete(k);
    const a = attempts.get(address) ?? { n: 0, until: now + 600 };
    attempts.set(address, a);
    if (++a.n > 10) throw new HttpError(429, 'Too many tries. Wait ten minutes.');
  }

  function credentials({ name, password }) {
    if (typeof name !== 'string' || typeof password !== 'string') throw new HttpError(400, 'Name and password are needed');
    name = name.normalize('NFC').trim();
    if (!/^[\p{L}\p{N} _-]{2,20}$/u.test(name)) throw new HttpError(400, 'Use 2 to 20 letters or numbers for the name');
    if (password.length < 8 || password.length > 200) throw new HttpError(400, 'Use at least 8 characters for the password');
    return { name, key: name.toLowerCase(), password };
  }

  function startSession(res, player) {
    const token = randomBytes(32).toString('base64url');
    q.expire.run(clock());
    q.login.run(sha(token), player.id, clock() + SESSION_DAYS * 86400);
    setCookie(res, token, SESSION_DAYS * 86400);
  }
  const setCookie = (res, token, age) =>
    res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secure ? '; Secure' : ''}`);
  const tokenOf = req => /(?:^|;\s*)sid=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];

  function look(player) {
    const mine = load(JSON.parse(player.mine));
    const away = visit(mine, clock());
    q.save.run(JSON.stringify(mine), player.id);
    return { name: player.name, now: clock(), away, mine: view(mine) };
  }

  // Every mine keeps digging, watched or not, so all of them are brought up to
  // date before ranking. Saving the result keeps the next round short.
  let ranking = { at: -Infinity, scores: [] };
  function scores() {
    const now = clock();
    if (now - ranking.at < 30) return ranking.scores;
    db.exec('BEGIN');
    try {
      const list = q.all.all().map(p => {
        const mine = advance(load(JSON.parse(p.mine)), now);
        q.save.run(JSON.stringify(mine), p.id);
        return score(mine, p.name);
      });
      db.exec('COMMIT');
      ranking = { at: now, scores: list };
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return ranking.scores;
  }

  const routes = {
    async 'POST /api/signup'(req, res, body) {
      limit(req.socket.remoteAddress);
      const { name, key, password } = credentials(body);
      const salt = randomBytes(16);
      const hash = await hashPassword(password, salt, 32);
      const mine = newMine(clock(), randomInt(2 ** 31));
      if (!q.add.run(name, key, salt, hash, JSON.stringify(mine)).changes) throw new HttpError(409, 'That name is taken');
      const player = q.byKey.get(key);
      startSession(res, player);
      return look(player);
    },
    async 'POST /api/login'(req, res, body) {
      limit(req.socket.remoteAddress);
      const { key, password } = credentials(body);
      const player = q.byKey.get(key);
      const hash = await hashPassword(password, player?.salt ?? 'nobody', 32);
      if (!player || !timingSafeEqual(hash, player.hash)) throw new HttpError(401, 'Wrong name or password');
      startSession(res, player);
      return look(q.byKey.get(key));
    },
    'POST /api/logout'(req, res) {
      q.logout.run(sha(tokenOf(req) ?? ''));
      setCookie(res, '', 0);
      return {};
    },
    'GET /api/scores'(req, res, body, player) {
      const others = scores().filter(x => x.name !== player.name);
      const mine = advance(load(JSON.parse(player.mine)), clock());
      return boards([...others, score(mine, player.name)], player.name);
    },
    'GET /api/mine': (req, res, body, player) => look(player),
    'POST /api/act'(req, res, body, player) {
      const mine = load(JSON.parse(player.mine));
      const args = body.args && typeof body.args === 'object' ? body.args : {};
      const result = act(mine, clock(), body.action, args);
      q.save.run(JSON.stringify(mine), player.id);
      return { name: player.name, now: clock(), result, mine: view(mine) };
    },
  };

  async function readBody(req) {
    // Requiring JSON also stops other sites from posting plain forms here.
    if (!req.headers['content-type']?.startsWith('application/json')) throw new HttpError(415, 'Send JSON');
    let text = '';
    for await (const chunk of req) {
      text += chunk;
      if (text.length > 4096) throw new HttpError(413, 'Too much data');
    }
    try {
      const body = JSON.parse(text);
      if (body && typeof body === 'object') return body;
    } catch { /* reported below */ }
    throw new HttpError(400, 'That is not valid JSON');
  }

  const server = http.createServer(async (req, res) => {
    for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v);
    const reply = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    };
    try {
      const path = req.url.split('?')[0];
      if (req.method === 'GET' && Object.hasOwn(FILES, path)) {
        const [name, type] = FILES[path];
        res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-cache' });
        return res.end(readFileSync(new URL(`public/${name}`, import.meta.url)));
      }
      const route = `${req.method} ${path}`;
      if (!Object.hasOwn(routes, route)) throw new HttpError(404, 'Not found');
      const body = req.method === 'POST' ? await readBody(req) : {};
      let player;
      if (['/api/mine', '/api/act', '/api/scores'].includes(path)) {
        // Read after the body has arrived: from here to the save nothing awaits,
        // so two requests can never overwrite each other's mine.
        player = q.bySession.get(sha(tokenOf(req) ?? ''), clock());
        if (!player) throw new HttpError(401, 'Log in first');
      }
      reply(200, await routes[route](req, res, body, player));
    } catch (e) {
      if (e instanceof Refused) return reply(409, { error: e.message });
      if (e instanceof HttpError) return reply(e.status, { error: e.message });
      console.error(e);
      reply(500, { error: 'Something broke on the server' });
    }
  });
  server.on('close', () => db.close());
  return server;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const port = Number(process.env.PORT ?? 3000);
  const file = process.env.DB ?? new URL('mines.db', import.meta.url).pathname;
  createServer({ file, secure: process.env.SECURE_COOKIES === '1' })
    .listen(port, () => console.log(`Auto Miner is running at http://localhost:${port}`));
}
