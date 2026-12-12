// Kangle: static site + mates leaderboard API.
import WORDS from './words.txt';
import { TRIPLES } from './triples.js';

const GOAL = 20, HOPS = 3;
const BUILTIN = { mates: 'Mates' };          // built-in boards; others live in the groups table
const EPOCH = Date.UTC(2026, 11, 1);          // puzzle No. 1 = 1 Dec 2026
const BAD = /(fuck|shit|cunt|bitch|bastard|dick|cock|pussy|whore|slut|fag|nigg|retard|wank|twat|arse|asshole|prick|rape|nazi|penis|vagina|dildo|cum)/i;

function sydneyDay(now = Date.now()) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' });
  const [y, m, d] = f.format(new Date(now)).split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - EPOCH) / 864e5);
}
const lettersFor = puzzleNo => { const n = TRIPLES.length; return TRIPLES[(((puzzleNo - 1) % n) + n) % n]; };

// words.txt is "\nword\nword\n...\n", sorted. Binary search without parsing it all.
function isWord(w) {
  if (!/^[a-z]{2,40}$/.test(w)) return false;
  let lo = 0, hi = WORDS.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const start = WORDS.lastIndexOf('\n', mid) + 1;
    const end = WORDS.indexOf('\n', start);
    if (end < 0) { hi = start - 1; continue; }
    const cur = WORDS.slice(start, end);
    if (cur === w) return true;
    if (cur < w) lo = end + 1; else hi = start - 1;
  }
  return false;
}
function inOrder(w, letters) {
  let k = 0;
  for (const c of w) if (c === letters[k]) k++;
  return k >= letters.length;
}

async function sha(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
const json = (o, status = 200) => new Response(JSON.stringify(o), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});
const bad = (error, status = 400) => json({ ok: false, error }, status);

function cleanName(n) {
  n = String(n || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  if (n.length < 1 || n.length > 16) return null;
  if (!/^[\p{L}\p{N} ._'-]+$/u.test(n)) return null;
  if (BAD.test(n.replace(/[^a-z]/gi, ''))) return null;
  return n;
}

async function groupName(env, slug) {
  if (!/^[a-z0-9-]{2,24}$/.test(slug)) return null;
  if (BUILTIN[slug]) return BUILTIN[slug];
  const row = await env.DB.prepare('SELECT name FROM groups WHERE slug = ?').bind(slug).first();
  return row ? row.name : null;
}
function slugify(name) {
  return name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 18) || 'crew';
}

async function board(env, grp, puzzle, myKey) {
  const { results } = await env.DB.prepare(
    'SELECT s.name_key, s.hops, s.letters, s.words, s.ts, n.name FROM scores s JOIN names n ON n.grp = s.grp AND n.name_key = s.name_key WHERE s.grp = ? AND s.puzzle = ?'
  ).bind(grp, puzzle).all();
  const played = !!myKey && results.some(r => r.name_key === myKey);
  const rows = results.map(r => ({
    name: r.name, me: r.name_key === myKey, hops: r.hops, letters: r.letters, found: r.letters >= GOAL, ts: r.ts,
    words: played ? JSON.parse(r.words) : null
  }));
  rows.sort((a, b) => (b.found - a.found) || (a.found ? a.hops - b.hops : 0) || (b.letters - a.letters) || (a.ts - b.ts));
  rows.forEach(r => delete r.ts);
  return { ok: true, puzzle, played, rows, group: grp, name: await groupName(env, grp) };
}

async function api(req, env, url) {
  const grp = String(url.searchParams.get('g') || '').toLowerCase();
  if (req.method === 'GET' && url.pathname === '/api/board') {
    if (!(await groupName(env, grp))) return bad('unknown group', 404);
    const puzzle = parseInt(url.searchParams.get('p'), 10);
    if (!Number.isInteger(puzzle)) return bad('bad puzzle');
    const token = req.headers.get('x-kangle-token') || '';
    let myKey = null;
    if (token) {
      const row = await env.DB.prepare('SELECT name_key FROM names WHERE grp = ? AND token_hash = ?').bind(grp, await sha(token)).first();
      myKey = row ? row.name_key : null;
    }
    return json(await board(env, grp, puzzle, myKey));
  }

  if (req.method === 'POST' && url.pathname === '/api/score') {
    let b; try { b = await req.json(); } catch { return bad('bad json'); }
    const g = String(b.g || '').toLowerCase();
    if (!(await groupName(env, g))) return bad('unknown group', 404);
    const name = cleanName(b.name);
    if (!name) return bad('Pick a name of 1 to 16 letters or numbers.');
    const token = String(b.token || '');
    if (!/^[a-f0-9]{32,64}$/.test(token)) return bad('bad token');
    const puzzle = parseInt(b.puzzle, 10);
    const today = sydneyDay() + 1;
    if (!(puzzle === today || puzzle === today - 1)) return bad("That puzzle isn't open.");
    const letters = lettersFor(puzzle);
    const words = Array.isArray(b.words) ? b.words.map(w => String(w).toLowerCase()) : [];
    if (words.length < 1 || words.length > HOPS || new Set(words).size !== words.length) return bad('bad words');
    let total = 0;
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (total >= GOAL) return bad('too many hops');
      if (!inOrder(w, letters) || !isWord(w)) return bad('bad word: ' + w);
      total += w.length;
    }
    if (total < GOAL && words.length < HOPS) return bad('round not finished');

    const nameKey = name.toLowerCase();
    const th = await sha(token);
    const owner = await env.DB.prepare('SELECT token_hash FROM names WHERE grp = ? AND name_key = ?').bind(g, nameKey).first();
    if (owner && owner.token_hash !== th) return bad('That name is taken. Try another.', 409);
    const mine = await env.DB.prepare('SELECT name_key FROM names WHERE grp = ? AND token_hash = ?').bind(g, th).first();
    if (mine && mine.name_key !== nameKey) return bad('This device already plays as someone else.', 409);
    if (!owner) await env.DB.prepare('INSERT INTO names (grp, name_key, name, token_hash, created) VALUES (?, ?, ?, ?, ?)').bind(g, nameKey, name, th, Date.now()).run();
    await env.DB.prepare('INSERT OR IGNORE INTO scores (grp, puzzle, name_key, hops, letters, words, ts) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(g, puzzle, nameKey, words.length, total, JSON.stringify(words), Date.now()).run();
    return json(await board(env, g, puzzle, nameKey));
  }
  if (req.method === 'POST' && url.pathname === '/api/group') {
    let b; try { b = await req.json(); } catch { return bad('bad json'); }
    const name = cleanName(b.name);
    if (!name) return bad('Use 1 to 16 letters or numbers.');
    const token = String(b.token || '');
    if (!/^[a-f0-9]{32,64}$/.test(token)) return bad('bad token');
    const th = await sha(token), now = Date.now();
    const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM groups WHERE creator_hash = ? AND created > ?').bind(th, now - 864e5).first();
    if (recent && recent.n >= 5) return bad('That is plenty of new boards for today.', 429);
    let slug = slugify(name);
    for (let i = 0; i < 6; i++) {
      const taken = BUILTIN[slug] || await env.DB.prepare('SELECT 1 FROM groups WHERE slug = ?').bind(slug).first();
      if (!taken) break;
      slug = slugify(name).slice(0, 14) + '-' + Math.floor(100 + Math.random() * 900);
    }
    const r = await env.DB.prepare('INSERT OR IGNORE INTO groups (slug, name, creator_hash, created) VALUES (?, ?, ?, ?)').bind(slug, name, th, now).run();
    if (!r.meta || !r.meta.changes) return bad('Try another name.', 409);
    return json({ ok: true, group: slug, name });
  }
  return bad('not found', 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.protocol === 'http:' && !env.DEV) {
      url.protocol = 'https:'; return Response.redirect(url.toString(), 301);
    }
    if (url.pathname.startsWith('/api/')) {
      try { return await api(req, env, url); }
      catch (e) { return bad('server error', 500); }
    }
    return env.ASSETS.fetch(req);
  }
};
