// Serves the labeller and saves labels to labels.json: node server.mjs, then open http://localhost:8767
import { createServer } from 'node:http';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const here = new URL('.', import.meta.url).pathname, app = join(here, '../pig-listener');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.mp3': 'audio/mpeg', '.css': 'text/css' };
createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'POST' && url.pathname === '/save') {
    let body = ''; for await (const c of req) body += c;
    try { JSON.parse(body); await writeFile(join(here, 'labels.tmp'), body); await rename(join(here, 'labels.tmp'), join(here, 'labels.json')); res.end('ok'); }
    catch (e) { res.statusCode = 400; res.end(String(e)); }
    return;
  }
  const p = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
  const file = p.startsWith('/lib/') ? join(app, normalize(p.slice(5))) : join(here, normalize(p));
  if (!file.startsWith(here) && !file.startsWith(app)) { res.statusCode = 403; res.end(); return; }
  try { const b = await readFile(file); res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream'); res.setHeader('Cache-Control', 'no-store'); res.end(b); }
  catch { res.statusCode = 404; res.end('not found'); }
}).listen(8767, '127.0.0.1', () => console.log('http://localhost:8767'));
