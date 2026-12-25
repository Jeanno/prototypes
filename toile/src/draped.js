import { lerp, clamp, smooth } from './math.js?v=d4bf8e8cf0';
import { curve, polyLen } from './pattern.js?v=d4bf8e8cf0';

const PI = Math.PI, cm = x => x / 100;
/** Point and direction at distance d along a polyline. */
export function along(p, d) {
  let i = 1; for (; i < p.length - 1; i++) { const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (d <= l) break; d -= l; }
  const a = p[i - 1], b = p[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = clamp(d / l, -.2, 1.2); return [[lerp(a[0], b[0], t), lerp(a[1], b[1], t)], [(b[0] - a[0]) / l, (b[1] - a[1]) / l]];
}

/**
 * Two flat sheets joined along the shoulders: poncho, tabard, kaftan, chiton.
 * width: half-span at the shoulder line; pin: how far out the shoulders are sewn;
 * sides: whether the side edges are sewn below the armhole.
 */
export function flat(D, F, o) {
  const W = cm(o.width), L = cm(o.length), nx = cm(o.neckWide), pin = Math.min(cm(o.pin ?? 999), W), top = F.hps + .008, xs = F.S[0], arm = cm(o.arm ?? 24), y0 = top - L, depth = f => cm(f > 0 ? o.neck : o.neckBack ?? 1.5), point = cm(o.point || 0), wide = y => W + cm(o.flare || 0) * (top - y) / L;
  const ridge = x => { const a = Math.abs(x), s = Math.sign(x) || 1; if (a <= xs) { const [y, z] = F.top(a); return [x, y, z, 0]; } const d = Math.min(a - xs, F.armLen + .12), p = F.arm(d, 0, F.armRadius(Math.min(d, F.armLen)), s); return [p[0], p[1], p[2], F.armRadius(Math.min(d, F.armLen))]; };
  const zF = Math.max(F.loop(F.m.bust.y).front, F.loop(F.m.waist.y).front), zB = Math.min(F.loop(F.m.underarm).back, F.loop(F.m.hips.y).back);
  const place = f => (x, y, g) => {
    const [X, Y, Z, r] = ridge(x * W / wide(y)), t = Math.max(0, top - y), G = o.gap + g, a = Math.abs(X), body = f > 0 ? zF - Z : Z - zB, off = lerp(Math.sqrt(Math.max(0, 1 - (a / .24) ** 2)) * body, r + .012, smooth(xs - .03, xs + .04, a)); let H = Y + G - t, out = 0; if (H < .014) { out = .014 - H; H = .014; }
    return [X * (1 + t * .06), H, Z + f * ((a > pin - .01 ? .005 : 0) + off * Math.sqrt(clamp(t / .09, 0, 1)) + G * smooth(0, .03, t) + t * .05 + out)];
  };
  for (const f of [1, -1]) {
    const d = depth(f), hem = point ? [[-wide(y0), y0 + point], [0, y0], [wide(y0), y0 + point]] : [[-wide(y0), y0], [wide(y0), y0]], yh = hem.at(-1)[1], ya = Math.max(top - arm, yh + .02), side = [[wide(yh), yh], [wide(ya), ya]], hole = [[wide(ya), ya], [W, top]], mir = p => p.map(([x, y]) => [-x, y]).reverse();
    const neck = d > .025 ? curve([nx, top], [nx * .86, top - d * .55], [nx * .45, top - d * .93], [0, top - d]) : [[nx, top], [0, top - d]];
    D.panel(f > 0 ? 'Front' : 'Back', [['hem', hem], ['sideL', side], ['armL', hole], ...(pin < W ? [['openL', [[W, top], [pin, top]]]] : []), ['shoulderL', [[pin, top], [nx, top]]], ['neckL', neck], ['neckR', mir(neck)], ['shoulderR', [[-nx, top], [-pin, top]]], ...(pin < W ? [['openR', [[-pin, top], [-W, top]]]] : []), ['armR', mir(hole)], ['sideR', mir(side)]], place(f), (x, y) => [x / W, (y - y0) / L]);
  }
  for (const s of ['L', 'R']) { D.sew('Front.shoulder' + s, 'Back.shoulder' + s); if (o.sides) D.sew('Front.side' + s, 'Back.side' + s); }
  return { hold: ['Back.shoulderL', 'Back.shoulderR'], kind: 'pins' };
}

/** A long strip once round the neck, both ends hanging in front. Which end lies on top is only settled round the neck: the hanging tails may turn over. */
export function scarf(D, F, o) {
  const L = cm(o.length) / 2, w = cm(o.width), rn = F.neckR + .016, c = F.neck, turn = 2.8, arc = rn * 1.45 * turn, base = F.hps + .05, fold = q => Math.sin(q * PI * 6) * .012;
  const place = (x, v, g) => {
    const a = Math.abs(x), s = x < 0 ? -1 : 1, q = v / w, th = Math.min(a, arc) / arc * turn, down = Math.max(0, a - arc), G = o.gap + g + (s > 0 ? .016 : 0) * smooth(1.2, 2.1, th), r = rn + q * w * .34 + G;
    const ring = [s * Math.sin(th) * r, base - q * w * .36 - .05 * (1 - Math.cos(th)) / 2, c[2] + .012 - Math.cos(th) * r * 1.02]; if (!down) return ring;
    const y = ring[1] - down, z = F.loop(clamp(y, F.m.crotch, F.m.underarm + .02)).front + .014 + G + fold(q), k = smooth(0, .12, down), X = -s * (.01 + (q - .1) * w * .34);
    return [lerp(ring[0], X, k), y, Math.max(lerp(ring[2], z, k), ring[2] * (1 - k))];
  };
  D.panel('Scarf', [['low', [[-L, w], [L, w]]], ['endL', [[L, w], [L, 0]]], ['top', [[L, 0], [-L, 0]]], ['endR', [[-L, 0], [-L, w]]]].reverse().map(([n, p]) => [n, p.slice().reverse()]), place, (x, v) => [x / L, v / w], { lap: x => Math.abs(x) > arc * .5 && Math.abs(x) < arc + .03 ? x > 0 ? 4 : 2 : 0 });
  return { hold: [], kind: 'nape', tied: (n, x, v) => Math.abs(x) < arc && Math.abs(v - w * .3) < .008 };
}

/** Bib apron: one front piece, tied at the waist, with a loop round the neck. */
export function apron(D, F, o) {
  const { m } = F, y1 = m.waist.y, y0 = y1 - cm(o.length), yb = Math.min(m.bust.y + .05, m.underarm - .005), wb = .115, ww = m.waist.c * .33, wh = ww + cm(o.flare || 6), S = .022, half = curve([ww, y1], [ww * .72, lerp(y1, yb, .22)], [wb + .008, lerp(y1, yb, .62)], [wb, yb]), mir = p => p.map(([x, y]) => [-x, y]).reverse(), hw = y => lerp(ww, wh, (y1 - y) / (y1 - y0));
  D.panel('Apron', [['hem', [[-wh, y0], [wh, y0]]], ['sideL', [[wh, y0], [ww, y1]]], ['bibL', half], ['tabL', [[wb, yb], [wb - S, yb]]], ['top', [[wb - S, yb], [S - wb, yb]]], ['tabR', [[S - wb, yb], [-wb, yb]]], ['bibR', mir(half)], ['sideR', [[-ww, y1], [-wh, y0]]]],
    (x, y, g) => { const l = Math.max(0, y1 - y), Y = Math.max(y, m.hips.y - .02), C = F.circ(Y); const [X, , Z] = F.wrap(Y, x / Math.max(C, y < y1 ? hw(y) * 3 : C), C, o.gap + g + l * .1); return [X, y, Z]; }, (x, y) => [x / wh, (y - y0) / (yb - y0)], { label: 'Apron' });
  // neck loop: corner of the bib, side of the neck, nape
  const [tx, ty, tz] = (() => { const [X, , Z] = F.wrap(yb, wb / F.circ(yb), F.circ(yb), o.gap); return [X, yb, Z]; })(), sx = F.hpsX + .012, [sy, sz] = F.top(sx), path = [[tx - S / 2, ty, tz], [lerp(tx, sx, .6), lerp(ty, sy, .62), lerp(tz, sz, .35) + .008], [sx, sy + .012 + o.gap, sz + .002], [sx * .72, sy + .02, F.neck[2] - .05], [0, sy + .012, F.neck[2] - .066]], seg = path.slice(1).map((p, i) => Math.hypot(...p.map((q, k) => q - path[i][k]))), T = seg.reduce((a, b) => a + b, 0);
  const at = d => { let i = 0; while (i < seg.length - 1 && d > seg[i]) d -= seg[i++]; const t = d / seg[i]; return path[i].map((q, k) => lerp(q, path[i + 1][k], t)); };
  D.panel('Loop', [['a', [[-T, 0], [T, 0]]], ['endL', [[T, 0], [T, S]]], ['b', [[T, S], [-T, S]]], ['endR', [[-T, S], [-T, 0]]]], (x, v, g) => { const p = at(T - Math.abs(x)), s = x < 0 ? -1 : 1, k = Math.abs(x) / T; return [s * (p[0] + (v - S / 2) * k), p[1] + (v - S / 2) * (1 - k) * .8 + g, p[2] + (k > .45 ? g : -g)]; }, (x, v) => [x / T, v / S], { stiff: 3, fine: .012, label: 'Neck loop' });
  D.sew('Loop.endL', '-Apron.tabL'); D.sew('Loop.endR', '-Apron.tabR');
  // ties run round to the back
  const tie = m.waist.c + .02 - ww * 2, h = .028;
  D.panel('Ties', [['a', [[0, 0], [tie, 0]]], ['e2', [[tie, 0], [tie, h]]], ['b', [[tie, h], [0, h]]], ['e1', [[0, h], [0, 0]]]], (x, v, g) => { const C = F.circ(y1); return F.wrap(y1 - h / 2 + v, (ww + x / tie * (C - ww * 2)) / C, C, o.gap + g); }, (x, v) => [x / tie, v / h], { stiff: 3, trim: 1, fine: .013, label: 'Ties' });
  return { hold: ['Ties.a', 'Ties.b'], kind: 'belt', tied: (n, x, y) => n === 'Apron' && Math.abs(x) > ww - .02 && Math.abs(y - y1) < .016 };
}
