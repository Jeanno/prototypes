// arms through cloth from pose to pose: node reach.mjs garments [poses]. Per change of pose, how many triangles the middle lines of the fingers and forearms pass through once the cloth has settled
import { engine } from './lib.mjs'; import { POSES } from '../../src/poses.js';
const [, , sets = 'gown', list = 'hips,sit,kneel,contrapposto,crossed,rest'] = process.argv;
for (const set of sets.split(',')) {
  const e = engine(), P = k => e.rig.build(POSES[k]); e.setShape({}); e.scale = .7; e.configure({ shape: {}, items: set.split('+').map(type => ({ type })), tuck: false, quality: 'normal', pose: P('rest'), motion: null, wind: { w: [0, 0, 0], gust: .5 }, detail: false, shoes: 'walk' });
  for (let f = 0; e.phase !== 'live' && f < 900; f++) { e.tick(); e.render(); }
  const B = e.body, of = new Map(); for (let i = 0; i < B.meta.bodyVerts; i++) { const b = B.meta.bones[B.a.skinIndex[i * 4]]; if (/^(finger|wrist|lowerarm)/.test(b)) of.has(b) ? of.get(b).push(i) : of.set(b, [i]); }
  const count = () => {
    const C = e.cloth, Q = C.b1, x = C.x, T = C.tri, M = new Map([...of].map(([b, L]) => [b, [0, 1, 2].map(c => L.reduce((s, i) => s + Q[i * 3 + c], 0) / L.length)])), out = [];
    for (const s of ['L', 'R']) { const S = [], arm = [...M].filter(m => m[0].startsWith('lowerarm') && m[0].endsWith(s)).map(m => m[1]); for (const a of arm) S.push([a, M.get(`wrist.${s}`)]); for (let f = 1; f < 6; f++) { const a = M.get(`finger${f}-1.${s}`), b = M.get(`finger${f}-2.${s}`), c = M.get(`finger${f}-3.${s}`); S.push([M.get(`wrist.${s}`), a], [a, b], [b, c]); }
      let n = 0; for (const [a, b] of S) for (let k = 0; k < T.length; k += 3) {
        const A = T[k] * 3, D = T[k + 1] * 3, F = T[k + 2] * 3; if (C.home[T[k]] & 6 || Math.abs(x[A] - a[0]) > .25 || Math.abs(x[A + 1] - a[1]) > .25 || Math.abs(x[A + 2] - a[2]) > .25) continue;
        const d = [0, 1, 2].map(c => b[c] - a[c]), u = [0, 1, 2].map(c => x[D + c] - x[A + c]), v = [0, 1, 2].map(c => x[F + c] - x[A + c]), X = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], O = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], h = X(d, v), det = O(u, h); if (Math.abs(det) < 1e-12) continue;
        const w = [0, 1, 2].map(c => a[c] - x[A + c]), p = O(w, h) / det, q = X(w, u), r = O(d, q) / det, z = O(v, q) / det; if (p >= 0 && r >= 0 && p + r <= 1 && z >= 0 && z <= 1) n++;
      } out.push(n); } return out;
  };
  const row = []; for (const k of list.split(',')) { e.setPose(P(k)); for (let f = 0; f < 240; f++) e.tick(); row.push(k + ' ' + count().join('/')); }
  console.log(set.padEnd(12), row.join('  '));
}
