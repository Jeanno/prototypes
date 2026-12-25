// how deep the drawn cloth is in the drawn stool, round the back of its edge, where it shows: node stool.mjs robe,gown sit [seat radius] [rounding of its edge] [cut scale, down to .45 as on a slow page]
import { engine } from './lib.mjs'; import { POSES } from '../../src/poses.js';
const [,, sets = 'robe,gown,tee+circle', pose = 'sit', R = '.165', B = '.012', cut = '1'] = process.argv, r = +R, b = +B, H = .0175;
const inside = (s, x, y, z) => { const p = Math.hypot(x - s.x, z - s.z) - r + b, q = Math.abs(y - s.y + H) - H + b; return b - Math.hypot(Math.max(p, 0), Math.max(q, 0)) - Math.min(Math.max(p, q), 0); };
for (const o of sets.split(',')) {
  const e = engine(); e.scale = +cut; e.setShape({}); e.setPose(e.rig.build(POSES[pose])); e.dress(o.split('+').map(type => ({ type })), false, 'normal'); e.setShoes('walk');
  let f = 0, t = 0, on = -1; for (; f < 900; f++) { if (on < 0 && e.phase === 'live' && !e.target && f > 5) on = f; const a = performance.now(), go = e.tick(); t += performance.now() - a; if (on >= 0 && (!go || f - on > 170)) break; }
  const { pos } = e.render(), s = e.cloth.stool; let worst = 0, n = 0, m = 0;
  for (const S of e.surfaces) for (let i = 0; i < S.index.length; i += 3) { const [A, C, D] = [0, 1, 2].map(k => (S.at + S.index[i + k]) * 3), P = [0, 1, 2].map(k => (pos[A + k] + pos[C + k] + pos[D + k]) / 3), d = Math.max(inside(s, ...P), inside(s, pos[A], pos[A + 1], pos[A + 2])); if (P[2] > s.z || Math.hypot(P[0] - s.x, P[2] - s.z) < .145) continue; m++; if (d > .0003) n++; worst = Math.max(worst, d); }
  console.log(o.padEnd(16), pose, 'triangles in the stool', n, 'of', m, ' deepest', (worst * 1000).toFixed(1) + 'mm', ' ', (t / f).toFixed(1) + 'ms a frame', 'still after', f - on);
}
