#!/usr/bin/env node
// Serves the game and relays co-op messages. No dependencies: `node server.mjs [port]`, then open the printed address.
// The host's browser runs the zombies; this process only passes messages between the players of a room.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomInt } from 'node:crypto';

const ROOT = import.meta.dirname, PORT = +(process.argv[2] || process.env.PORT || 8080), HOST = process.env.HOST || '0.0.0.0', MAX = 2e6, SEATS = 4;
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream' };
const lan = () => Object.values(os.networkInterfaces()).flat().filter(i => i.family === 'IPv4' && !i.internal).map(i => `http://${i.address}:${PORT}`);

const server = http.createServer((req, res) => {
  const end = (code, body = '', type = 'text/plain') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' }); res.end(body); };
  if (req.method !== 'GET' && req.method !== 'HEAD') return end(405);
  let p; try { p = decodeURIComponent(req.url.split('?')[0]); } catch { return end(400); }
  if (p === '/api/coop') return end(200, JSON.stringify({ urls: HOST === '0.0.0.0' ? lan() : [] }), TYPE['.json']);
  if (p === '/') p = '/index.html';
  const f = path.join(ROOT, path.normalize(p)); if (!f.startsWith(ROOT + path.sep) || !TYPE[path.extname(f)] || p.includes('/.') || /^\/(test|tools)\//.test(p)) return end(404);
  fs.readFile(f, (e, d) => e ? end(404) : end(200, d, TYPE[path.extname(f)]));
});

// ---------- rooms ----------
// Wire format, as text: "<to>|<json>" from a player ("" = everyone else, "c" = this server), "<from>|<json>" to a player ("s" = this server).
const rooms = new Map(), CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ', newCode = () => { let c; do c = Array.from({ length: 4 }, () => CODE[randomInt(CODE.length)]).join(''); while (rooms.has(c)); return c; };
const clean = n => String(n || '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 16) || 'Survivor';
function control(c, m) {
  if (c.room) return; const say = o => c.send('s|' + JSON.stringify(o));
  if (m.t === 'host') { const code = newCode(), r = { code, map: m.map === 'mongkok' ? 'mongkok' : 'metrotown', who: new Map([[0, c]]) }; rooms.set(code, r); c.room = r; c.id = 0; c.name = clean(m.name); say({ t: 'room', code, id: 0 }); }
  if (m.t === 'join') {
    const r = rooms.get(String(m.code || '').toUpperCase()); if (!r) return say({ t: 'err', m: 'No game with that code' }); if (m.map !== r.map) return say({ t: 'map', map: r.map }); let id = 1; while (r.who.has(id)) id++; if (id >= SEATS) return say({ t: 'err', m: 'That game is full' });
    c.room = r; c.id = id; c.name = clean(m.name); say({ t: 'joined', code: r.code, id, peers: [...r.who].map(([i, q]) => [i, q.name]) }); for (const q of r.who.values()) q.send('s|' + JSON.stringify({ t: 'came', id, name: c.name })); r.who.set(id, c);
  }
}
function relay(c, text) {
  const k = text.indexOf('|'), to = text.slice(0, k), body = text.slice(k + 1); if (k < 0) return;
  if (to === 'c') { let m; try { m = JSON.parse(body); } catch { return; } if (m) control(c, m); return; }
  const r = c.room; if (!r) return; const out = c.id + '|' + body; if (to === '') { for (const q of r.who.values()) if (q !== c) q.send(out); } else r.who.get(+to)?.send(out);
}
function gone(c) { const r = c.room; if (!r || r.who.get(c.id) !== c) return; r.who.delete(c.id); if (c.id === 0) { rooms.delete(r.code); for (const q of r.who.values()) { q.send('s|{"t":"closed"}'); q.room = null; } } else for (const q of r.who.values()) q.send('s|' + JSON.stringify({ t: 'left', id: c.id })); c.room = null; }

// ---------- WebSocket (RFC 6455, the part browsers use) ----------
function frame(op, data) { const n = data.length, h = Buffer.alloc(n < 126 ? 2 : n < 65536 ? 4 : 10); h[0] = 0x80 | op; if (n < 126) h[1] = n; else if (n < 65536) { h[1] = 126; h.writeUInt16BE(n, 2); } else { h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); } return Buffer.concat([h, data]); }
server.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key']; let origin = ''; try { origin = new URL(req.headers.origin).host; } catch { /* refused below */ }
  if (req.url !== '/api/ws' || !key || origin !== req.headers.host) return sock.destroy(); // only pages this server served
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`); sock.setNoDelay(true);
  let buf = Buffer.alloc(0), parts = [], size = 0, alive = true; const c = { room: null, id: null, send: s => { if (!sock.destroyed && sock.writableLength < 8e6) sock.write(frame(1, Buffer.from(s))); } }, close = () => { clearInterval(beat); gone(c); sock.destroy(); };
  const beat = setInterval(() => { if (!alive) return close(); alive = false; sock.write(frame(9, Buffer.alloc(0))); }, 15000);
  sock.on('data', d => {
    buf = buf.length ? Buffer.concat([buf, d]) : d; alive = true;
    for (;;) {
      if (buf.length < 2) return; const fin = buf[0] & 0x80, op = buf[0] & 15; let n = buf[1] & 127, o = 2; if (!(buf[1] & 0x80)) return close();
      if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); o = 4; } else if (n === 127) { if (buf.length < 10) return; n = Number(buf.readBigUInt64BE(2)); o = 10; }
      if (n + size > MAX) return close(); if (buf.length < o + 4 + n) return; const mask = buf.subarray(o, o + 4), data = Buffer.from(buf.subarray(o + 4, o + 4 + n)); for (let i = 0; i < n; i++) data[i] ^= mask[i & 3]; buf = buf.subarray(o + 4 + n);
      if (op === 8) return close(); if (op === 9) { sock.write(frame(10, data)); continue; } if (op === 10) continue; parts.push(data); size += n; if (fin) { const t = Buffer.concat(parts).toString(); parts = []; size = 0; relay(c, t); }
    }
  });
  sock.on('error', close); sock.on('close', close);
});
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Try: node server.mjs ${PORT + 1}` : e.message); process.exit(1); });
server.listen(PORT, HOST, () => console.log(`Last Block\n  This computer:   http://localhost:${PORT}\n${HOST === '0.0.0.0' ? lan().map(u => `  Other computers: ${u}\n`).join('') : ''}Host a co-op game from the menu, then open the invite link on the other computer. Ctrl+C stops the server.`));
