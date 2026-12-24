// Marks every file the page loads with one version, so a browser never mixes files from two deploys (its cache keeps them for hours).
// Run before each commit that changes toile: node toile/tools/stamp.mjs; with --check it only reports whether that was forgotten.
import { createHash } from 'crypto'; import { readFileSync, writeFileSync, readdirSync } from 'fs';
const at = p => new URL('../' + p, import.meta.url), src = readdirSync(at('src')).filter(f => f.endsWith('.js')).sort().map(f => 'src/' + f), text = ['index.html', 'style.css', ...src], data = readdirSync(at('data')).sort().map(f => 'data/' + f);
const bare = s => s.replace(/\?v=[0-9a-f]+/g, ''), T = new Map(text.map(f => [f, readFileSync(at(f), 'utf8')])), h = createHash('sha256');
for (const [f, s] of T) h.update(f + '\0' + bare(s) + '\0'); for (const f of data) h.update(f + '\0').update(readFileSync(at(f)));
const v = '?v=' + h.digest('hex').slice(0, 10); let stale = 0;
for (const [f, s] of T) {
  const n = f === 'index.html' ? bare(s).replace(/(href="style\.css|src="src\/main\.js)"/g, `$1${v}"`) : f === 'style.css' ? bare(s).replace(/url\(data\/thumbs\.webp/g, '$&' + v) : bare(s).replace(/((?:from |import\(|new URL\()'\.\/\w+\.js)'/g, `$1${v}'`);
  if (n === s) continue; stale++; if (!process.argv.includes('--check')) writeFileSync(at(f), n);
}
if (process.argv.includes('--check')) { console.log(stale ? `stale: ${stale} files need node toile/tools/stamp.mjs` : 'ok ' + v); process.exit(stale ? 1 : 0); } console.log(v, stale + ' files stamped');
