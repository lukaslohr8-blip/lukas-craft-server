// Lukas Craft – Welt-Server
// Braucht KEINE zusätzlichen Pakete (nur Node.js ab Version 18).
// Eine Instanz kann viele Welten verwalten. Jede Welt läuft, solange Spieler drin sind.
// Ist eine Welt 60 Sekunden leer, wird sie gespeichert und aus dem Speicher genommen.

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const IDLE_MS = 60 * 1000;     // Leerlauf bis zum Entladen
const SAVE_MS = 30 * 1000;     // automatisches Speichern
const HEIGHT = 80;

fs.mkdirSync(DATA, { recursive: true });
const worlds = new Map();      // id -> Welt im Speicher

function newId() {
  let id;
  do { id = crypto.randomBytes(3).toString('hex').toUpperCase(); } while (worlds.has(id) || fs.existsSync(fileOf(id)));
  return id;
}
function fileOf(id) { return path.join(DATA, id.replace(/[^A-Z0-9]/g, '') + '.json'); }
function cleanText(s, n) { return String(s || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, n); }
function roleOf(name) { return name.toLowerCase() === 'lukas' ? 'Owner' : 'Spieler'; }
function pub(p) { return { pid: p.pid, name: p.name, role: roleOf(p.name), x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, dim: p.dim }; }

function loadWorld(id) {
  if (worlds.has(id)) return worlds.get(id);
  const f = fileOf(id);
  if (!fs.existsSync(f)) return null;
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  const w = { id, title: d.title, seed: d.seed, owner: d.owner, ov: d.ov || {}, dirty: false, players: new Map(), idleT: null };
  worlds.set(id, w);
  return w;
}
function saveWorld(w) {
  if (!w.dirty) return;
  fs.writeFileSync(fileOf(w.id), JSON.stringify({ id: w.id, title: w.title, seed: w.seed, owner: w.owner, ov: w.ov }));
  w.dirty = false;
}
function scheduleIdle(w) {
  if (w.players.size > 0) return;
  if (w.idleT) clearTimeout(w.idleT);
  w.idleT = setTimeout(() => {
    w.idleT = null;
    if (w.players.size === 0) {
      saveWorld(w);
      worlds.delete(w.id);
      console.log('Welt entladen (leer):', w.id);
    }
  }, IDLE_MS);
}
function sendTo(res, obj) { res.write('data: ' + JSON.stringify(obj) + '\n\n'); }
function broadcast(w, obj, exceptPid) {
  for (const p of w.players.values()) if (p.pid !== exceptPid) sendTo(p.res, obj);
}
function readBody(req, cb) {
  let s = '';
  req.on('data', c => { s += c; if (s.length > 200000) req.destroy(); });
  req.on('end', () => { try { cb(JSON.parse(s || '{}')); } catch (e) { cb(null); } });
}
function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
}

const server = http.createServer((req, res) => {
  cors(res);
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Lukas Craft Server läuft.');
  }

  // Neue Welt anlegen
  if (req.method === 'POST' && url.pathname === '/create') {
    return readBody(req, b => {
      if (!b) { res.writeHead(400); return res.end('Ungültige Anfrage'); }
      const id = newId();
      const w = {
        id, title: cleanText(b.title, 24) || 'Meine Welt', seed: (b.seed | 0),
        owner: cleanText(b.owner, 16) || 'Spieler', ov: {}, dirty: true, players: new Map(), idleT: null
      };
      worlds.set(id, w);
      saveWorld(w);
      scheduleIdle(w);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id }));
    });
  }

  // Spieler verbindet sich (Server-Sent Events: Server -> Spieler)
  if (req.method === 'GET' && url.pathname === '/events') {
    const id = (url.searchParams.get('w') || '').toUpperCase();
    const w = /^[A-Z0-9]{6}$/.test(id) ? loadWorld(id) : null;
    if (!w) { res.writeHead(404); return res.end('Welt nicht gefunden'); }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    const pid = crypto.randomBytes(6).toString('hex');
    const p = { pid, name: cleanText(url.searchParams.get('name'), 16) || 'Spieler', res, x: 8.5, y: 40, z: 8.5, yaw: 0, pitch: 0, dim: 0 };
    if (w.idleT) { clearTimeout(w.idleT); w.idleT = null; }
    const others = [...w.players.values()].map(pub);
    w.players.set(pid, p);
    sendTo(res, { t: 'welcome', pid, seed: w.seed, title: w.title, ov: w.ov, players: others });
    broadcast(w, { t: 'pl', p: pub(p) }, pid);
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => {
      clearInterval(ping);
      w.players.delete(pid);
      broadcast(w, { t: 'leave', pid });
      scheduleIdle(w);
    });
    return;
  }

  // Aktionen des Spielers (Spieler -> Server)
  if (req.method === 'POST' && url.pathname === '/act') {
    const id = (url.searchParams.get('w') || '').toUpperCase();
    const w = worlds.get(id);
    const p = w && w.players.get(url.searchParams.get('pid'));
    if (!p) { res.writeHead(404); return res.end(); }
    return readBody(req, b => {
      res.writeHead(204); res.end();
      if (!b) return;
      if (b.t === 'pos') {
        for (const k of ['x', 'y', 'z', 'yaw', 'pitch']) if (typeof b[k] === 'number' && isFinite(b[k])) p[k] = b[k];
        p.dim = b.dim === 1 ? 1 : 0;
        broadcast(w, { t: 'pos', ...pub(p) }, p.pid);
      } else if (b.t === 'blk') {
        const x = b.x | 0, y = b.y | 0, z = b.z | 0, bid = b.id | 0, dim = b.dim === 1 ? 1 : 0;
        if (y < 0 || y >= HEIGHT || bid < 0 || bid > 60) return;
        w.ov[dim + ':' + x + ',' + y + ',' + z] = bid;
        w.dirty = true;
        broadcast(w, { t: 'blk', x, y, z, id: bid, dim }, p.pid);
      } else if (b.t === 'chat') {
        const text = cleanText(b.text, 120);
        if (!text) return;
        broadcast(w, { t: 'chat', name: p.name, role: roleOf(p.name), text }, p.pid);
      }
    });
  }

  res.writeHead(404); res.end('Nicht gefunden');
});

setInterval(() => { for (const w of worlds.values()) saveWorld(w); }, SAVE_MS);

function shutdown() {
  for (const w of worlds.values()) saveWorld(w);
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

server.listen(PORT, () => console.log('Lukas Craft Server läuft auf Port', PORT, '· Daten in', DATA));
