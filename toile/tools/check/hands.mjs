// fingers through cloth: node hands.mjs garments motion scale 0|1 frames. Counts frames in which the middle line of a finger or palm passes through a triangle of cloth, and frames in which a wrist is inside the garment: a line straight out to the side meets it an odd number of times. Starts from a standing pose, as the page does
import { engine } from './lib.mjs'; import { POSES } from '../../src/poses.js';
const [, , sets = 'gown', motion = 'walk', scale = '.7', long = '0', frames = '900'] = process.argv;
for (const set of sets.split(',')) {
  const e = engine(); e.setShape({}); e.scale = +scale; e.twice = long === '1'; e.configure({ shape: {}, items: set.split('+').map(type => ({ type })), tuck: false, quality: 'normal', pose: e.rig.build(POSES.contrapposto), motion: null, wind: { w: [0, 0, 0], gust: .5 }, detail: false, shoes: 'walk' });
  for (let f = 0; e.phase !== 'live' && f < 900; f++) { e.tick(); e.render(); }
  for (let f = 0; f < 60; f++) e.tick(); e.setMotion(motion);
  const B = e.body, of = new Map(); for (let i = 0; i < B.meta.bodyVerts; i++) { const b = B.meta.bones[B.a.skinIndex[i * 4]]; if (/^(finger|wrist)/.test(b)) of.has(b) ? of.get(b).push(i) : of.set(b, [i]); }
  const mid = (P, L) => [0, 1, 2].map(c => L.reduce((s, i) => s + P[i * 3 + c], 0) / L.length), bad = { L: 0, R: 0 }; const held = { L: 0, R: 0 }; let n = 0, most = 0, sum = 0;
  for (let t = 0; t < +frames;) {
    e.tick(); t += e.span || 1; if (t < 60) continue; const C = e.cloth, P = C.b1, x = C.x, T = C.tri, M = new Map([...of].map(([b, L]) => [b, mid(P, L)])), S = [];
    for (const s of ['L', 'R']) for (let f = 1; f < 6; f++) { const a = M.get(`finger${f}-1.${s}`), b = M.get(`finger${f}-2.${s}`), c = M.get(`finger${f}-3.${s}`); S.push([s, M.get(`wrist.${s}`), a], [s, a, b], [s, b, c]); }
    const hit = { L: 0, R: 0 }; for (const [s, a, b] of S) for (let k = 0; k < T.length; k += 3) {
      const A = T[k] * 3, D = T[k + 1] * 3, F = T[k + 2] * 3; if (Math.abs(x[A] - a[0]) > .08 || Math.abs(x[A + 1] - a[1]) > .08 || Math.abs(x[A + 2] - a[2]) > .08) continue;
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], u = [x[D] - x[A], x[D + 1] - x[A + 1], x[D + 2] - x[A + 2]], v = [x[F] - x[A], x[F + 1] - x[A + 1], x[F + 2] - x[A + 2]], h = [d[1] * v[2] - d[2] * v[1], d[2] * v[0] - d[0] * v[2], d[0] * v[1] - d[1] * v[0]], det = u[0] * h[0] + u[1] * h[1] + u[2] * h[2]; if (Math.abs(det) < 1e-12) continue;
      const w = [a[0] - x[A], a[1] - x[A + 1], a[2] - x[A + 2]], p = (w[0] * h[0] + w[1] * h[1] + w[2] * h[2]) / det; if (p < 0 || p > 1) continue; const q = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]], r = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det, z = (v[0] * q[0] + v[1] * q[1] + v[2] * q[2]) / det;
      if (r >= 0 && p + r <= 1 && z >= 0 && z <= 1) hit[s]++;
    }
    for (const s of ['L', 'R']) { const a = M.get(`wrist.${s}`), g = Math.sign(a[0]) || 1; let k = 0; for (let t = 0; t < T.length; t += 3) { const [A, D, F] = [T[t] * 3, T[t + 1] * 3, T[t + 2] * 3], y = i => x[i + 1] - a[1], z = i => x[i + 2] - a[2], c = (i, j) => y(i) * z(j) - y(j) * z(i), p = c(D, F), q = c(F, A), r = c(A, D), S = p + q + r; if (!S || p / S < 0 || q / S < 0 || r / S < 0) continue; if (((x[A] * p + x[D] * q + x[F] * r) / S - a[0]) * g > 0) k++; } if (k & 1) held[s]++; }
    n++; for (const s of ['L', 'R']) if (hit[s]) bad[s]++; most = Math.max(most, hit.L + hit.R); sum += hit.L + hit.R;
  }
  console.log(set.padEnd(14), motion, scale, long === '1' ? 'long steps' : '', `frames with cloth through a hand: left ${(bad.L / n * 100).toFixed(1)}% right ${(bad.R / n * 100).toFixed(1)}%  mean ${(sum / n).toFixed(2)} most ${most}  wrist inside: left ${(held.L / n * 100).toFixed(0)}% right ${(held.R / n * 100).toFixed(0)}%`);
}
