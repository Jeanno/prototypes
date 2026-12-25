// arms and legs must stay inside their sleeves and trouser legs: changes clothes while the doll moves.
// For points along each limb, the winding number of the garment round them: about 1 inside a sleeve, 0 outside.
import { engine } from './lib.mjs';
const [, , motions = 'walk,run,twirl,sway', types = 'shirt,hoodie,sweater,kimono,jeans,trousers,coat', pace = 1] = process.argv; let bad = 0;
const ARM = [['fore', 'hand', .1], ['fore', 'hand', .5]], LEG = [['shin', 'foot', .1], ['shin', 'foot', .5]];
export function wind(C, g, p) {
  const { x, tri } = C; let s = 0; for (let t = 0; t < tri.length; t += 3) {
    if (tri[t] < g.at || tri[t] >= g.at + g.mesh.n) continue; const v = [0, 1, 2].map(k => { const i = tri[t + k] * 3, a = x[i] - p[0], b = x[i + 1] - p[1], c = x[i + 2] - p[2]; return [a, b, c, Math.hypot(a, b, c)]; }), [a, b, c] = v, d = (u, w) => u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
    s += 2 * Math.atan2(a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]), a[3] * b[3] * c[3] + d(a, b) * c[3] + d(b, c) * a[3] + d(c, a) * b[3]);
  } return Math.abs(s) / (4 * Math.PI);
}
for (const motion of motions.split(',')) for (const type of types.split(',')) {
  const e = engine(); e.pace = +pace; const set = t => [{ type: t }], rest = { q: {}, offset: [0, 0, 0], curlL: .2, curlR: .2 }; e.configure({ shape: {}, items: set('tee'), tuck: true, quality: 'normal', pose: rest, motion, wind: { w: [0, 0, 0], gust: .5 }, detail: false, shoes: null });
  for (let f = 0; f < 200 + type.length * 13; f++) e.tick(); e.dress(set(type), true); let out = 0, first = -1, n = 0, low = 9;
  for (let f = 0; f < 420; f++) { e.tick(); if (e.phase !== 'live' || f % 6) continue; const J = e.jointPositions(), g = e.list[0]; n++; let m = 9;
    for (const s of ['L', 'R']) for (const [a, b, k] of /jeans|trousers|wide|harem|hakama|joggers|bell|leggings/.test(type) ? LEG : ARM) { const A = J[a + s] || J[a + '.' + s], B = J[b + s] || J[b + '.' + s]; if (!A || !B) throw Error('joints: ' + Object.keys(J)); m = Math.min(m, wind(e.cloth, g, A.map((q, i) => q + (B[i] - q) * k))); }
    low = Math.min(low, m); if (m < .4) { out++; if (first < 0) first = f; } }
  bad += out > 0; console.log(motion.padEnd(6), type.padEnd(9), out ? 'OUT' : 'ok ', 'samples', out + '/' + n, 'first', first, 'lowest', low.toFixed(2));
}
console.log('bad', bad);
