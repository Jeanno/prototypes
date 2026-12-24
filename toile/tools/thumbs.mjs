// Redraws data/thumbs.webp for the list in src/thumbs.js. From the repo root, with playwright and cwebp installed: node toile/tools/thumbs.mjs, then node toile/tools/stamp.mjs. Two words, keys and a file name, draw a few to a PNG instead: tee,cape out.png
import { createServer } from 'http'; import { readFile, writeFile, rm } from 'fs/promises'; import { createRequire } from 'module'; import { execFileSync } from 'child_process';
const { chromium } = createRequire(process.cwd() + '/')('playwright'), [, , keys, file] = process.argv, png = file || 'thumbs.tmp.png';
const s = createServer(async (q, r) => { const p = q.url.split('?')[0]; try { const b = await readFile('.' + p); r.setHeader('content-type', { html: 'text/html', js: 'text/javascript', json: 'application/json' }[p.split('.').pop()] || 'application/octet-stream'); r.end(b); } catch { r.statusCode = 404; r.end(); } }).listen(0);
const b = await chromium.launch({ channel: process.env.CHANNEL }), p = await b.newPage(); p.on('pageerror', e => { console.log('ERR', e.message); process.exit(1); }); p.on('console', m => /done$/.test(m.text()) && console.log(m.text()));
await p.goto(`http://localhost:${s.address().port}/toile/tools/thumbs.html${keys ? '?k=' + keys : ''}`); await p.waitForFunction(() => window.out, null, { timeout: 0 });
await writeFile(png, Buffer.from((await p.evaluate(() => window.out)).split(',')[1], 'base64')); await b.close(); s.close();
if (!file) { execFileSync('cwebp', ['-quiet', '-q', '82', '-alpha_q', '90', png, '-o', 'toile/data/thumbs.webp']); await rm(png); }
