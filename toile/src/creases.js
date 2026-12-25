import { clamp, lerp, smooth } from './math.js?v=5f2f24aeba';

/**
 * Creases that wear has set into the cloth, finer than the simulated mesh can carry: a height
 * field over the flat pattern, in metres, for cloth that creases fully. The surface raises them
 * where the solver finds the cloth pushed together and lets them pull out where it is taut.
 * U and PO are the pattern coordinates and panel of each point wanted.
 */
export function creases(M, F, o, U, PO) {
  const { x, part, panels } = M, n = PO.length, H = new Float32Array(n), { m, body } = F, { up } = F, uv = U;
  let seed = 7; for (const c of M.type) seed = seed * 31 + c.charCodeAt(0) | 0;
  const rnd = () => { seed = Math.imul(seed ^ seed >>> 15, 2246822519) + 1013904223 | 0; return (seed >>> 8) / 16777216; }, jit = (a, k = .25) => a * (1 + (rnd() * 2 - 1) * k);
  const byPanel = panels.map(() => []), own = panels.map(() => []); PO.forEach((p, i) => byPanel[p].push(i)); M.panelOf.forEach((p, i) => own[p].push(i));
  const nearest = (L, q) => { L = own[PO[L[0]]]; let d = 1e9, b = L[0]; for (const i of L) { const p = part[i] * 3, e = (x[p] - q[0]) ** 2 + (x[p + 1] - q[1]) ** 2 + (x[p + 2] - q[2]) ** 2; if (e < d) { d = e; b = i; } } return [M.uv[b * 2], M.uv[b * 2 + 1]]; };
  /** One fold: a rounded ridge with a hollow either side, running from a point, widening and fading out. */
  const fold = (L, u0, v0, ang, len, amp, wide = .013, bend = 0) => {
    const c = Math.cos(ang), s = Math.sin(ang);
    for (const i of L) {
      const a = uv[i * 2] - u0, b = uv[i * 2 + 1] - v0, t = a * c + b * s; if (t < -.03 || t > len) continue;
      const w = wide * (.75 + .7 * t / len), d = (b * c - a * s - bend * t * t / len) / w; if (d > 3 || d < -3) continue;
      H[i] += amp * (1 - 1.1 * d * d) * Math.exp(-d * d) * smooth(-.03, .035, t) * (1 - smooth(.45, 1, t / len));
    }
  };
  /** Cloth pushed down on itself: broken rings across a tube. */
  const pile = (L, v0, dir, reach, step, amp, zig, wave) => {
    const p = rnd() * 6, q = rnd() * 6;
    for (const i of L) {
      const u = uv[i * 2], h = (uv[i * 2 + 1] - v0) * dir; if (h < 0 || h > reach) continue;
      const r = (h * (1 + h * 1.2) + zig * Math.sin(u / wave * 2 * Math.PI + p) + zig * .5 * Math.sin(u / wave * 3.7 * Math.PI + q)) / step, k = Math.floor(r), f = .5 - .5 * Math.cos((r - k) * 2 * Math.PI);
      H[i] += amp * (f ** 1.4 - .4) * (1 - smooth(.3, 1, h / reach)) * smooth(0, .012, h) * (.55 + .45 * Math.sin(u / wave * 2.1 * Math.PI + k * 2.4 + q));
    }
  };
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7 + (seed & 255)) * 43758.5453; return s - Math.floor(s); };
  const noise = (a, b) => { const i = Math.floor(a), j = Math.floor(b), u = smooth(0, 1, a - i), v = smooth(0, 1, b - j); return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
  /** Faint, scattered folds with no cause in particular. */
  const crumple = (L, amp, k = PO[L[0]] * 9) => { for (const i of L) { const u = uv[i * 2], v = uv[i * 2 + 1], r = 1 - Math.abs(2 * noise(u / .075 + v / .19 + k, v / .11 - u / .3) - 1), s = smooth(.38, .72, noise(u / .13 + k * 3, v / .16)); H[i] += amp * r * r * s; } };

  const knee = body.joint('lowerleg01.L'), D = Math.PI / 180;
  panels.forEach((P, k) => {
    const L = byPanel[k], nm = P.name; if (!L.length || P.rib || P.trim || P.pleat || (P.stiff || 1) > 1 || /^(Band|Belt|Cuff|Collar|Hood|Rib|LegCuff|Lapel)/.test(nm)) return;
    const mirrored = nm.endsWith('R') && /^(Front|Back)/.test(nm) ? -1 : 1, leg = M.tube && /^(Front|Back)/.test(nm);
    const ray = (at, deg, len, amp, wide, bend = 0) => { const a = jit(deg, .12) * D; mirrored > 0 ? fold(L, ...at, a, jit(len), jit(amp), wide, bend) : fold(L, ...at, Math.PI - a, jit(len), jit(amp), wide, -bend); };
    if (leg) {
      const sg = nm.endsWith('L') ? 1 : -1, front = nm.startsWith('Front'); let lo = 9; for (const i of L) lo = Math.min(lo, uv[i * 2 + 1]);
      const slack = clamp(cm(o.ease) / .06, .5, 1.3), w = .013;
      if (front) { // whiskers across the lap
        const c = nearest(L, [0, m.crotch, .02]); for (const [a, l, h] of [[52, .15, .0035], [30, .17, .0045], [9, .16, .004], [-14, .15, .0045], [-38, .19, .004]]) ray(c, a, l, h, w * .9);
      } else { const c = nearest(L, [0, m.crotch, -.06]); for (const [a, l, h] of [[24, .15, .004], [-6, .16, .004], [-30, .18, .005], [-52, .2, .004]]) ray(c, a, l, h, w); }
      if (lo < knee[1] - .1) { // the knee folds behind and strains in front
        for (const side of [1, -1]) {
          const c = nearest(L, [sg * (knee[0] + side * .05), knee[1] - (front ? .01 : 0), knee[2] + (front ? .03 : -.03)]), out = side > 0 ? 180 : 0;
          for (const [a, l, h] of front ? [[24, .1, .003], [-20, .11, .0035], [-46, .13, .003]] : [[34, .13, .005], [10, .12, .0055], [-14, .12, .0055], [-38, .14, .005]]) ray(c, side > 0 ? 180 - a : a, l, h * slack, w);
        }
        if (cm(o.hem || 40) < .5 || o.cuff) pile(L, lo, 1, o.cuff ? .16 : .26, .046, .0058, .011, .13);
      }
      crumple(L, .0022);
    } else if (nm.startsWith('Sleeve')) {
      let lo = 9, wide = 0; for (const i of L) { lo = Math.min(lo, uv[i * 2 + 1]); wide = Math.max(wide, uv[i * 2]); }
      const sg = nm.endsWith('L') ? 1 : -1, pit = [wide * .8, -.012], back = [-wide * .8, -.012];
      for (const [a, l, h] of [[222, .15, .0045], [246, .17, .005], [268, .15, .004]]) { const s = h * (o.puff ? .4 : 1); fold(L, ...pit, jit(a, .04) * D, jit(l), jit(s), .012); fold(L, ...back, Math.PI - jit(a, .04) * D, jit(l), jit(s), .012); }
      if (-lo > .28) { // long enough to reach past the elbow
        const c = nearest(L, F.arm(up, Math.PI / 2, F.armRadius(up), sg)); c[0] += wide * .1;
        for (const [a, l, h] of [[146, .12, .005], [172, .11, .006], [196, .12, .0055], [222, .13, .005]]) fold(L, ...c, jit(a, .04) * D, jit(l), jit(h), .0115);
        for (const [a, l, h] of [[30, .06, .004], [-4, .06, .005], [-36, .07, .004]]) fold(L, ...c, jit(a, .1) * D, jit(l), jit(h), .011);
        if (o.cuff || o.rib) pile(L, lo, 1, .17, .04, .0055, .01, .11);
        else pile(L, lo + .03, 1, .14, .055, .0035, .012, .13);
      }
      crumple(L, .0022);
    } else if (/^(Front|Back|FrontL|FrontR)$/.test(nm)) {
      const sides = nm === 'FrontL' ? [1] : nm === 'FrontR' ? [-1] : [1, -1], front = nm !== 'Back', yw = m.waist.y; let lo = 9; for (const i of L) lo = Math.min(lo, uv[i * 2 + 1]);
      const loose = clamp(cm(o.ease ?? 10) / .16, .35, 1.2);
      for (const s of sides) {
        const c = nearest(L, [s * .2, m.underarm, .02]), R = (a, l, h, w = .015, b = 0) => fold(L, ...c, (s > 0 ? 180 + jit(a, .1) : -jit(a, .1)) * D, jit(l), jit(h) * loose, w, s * b);
        for (const [a, l, h] of front ? [[28, .15, .004], [50, .2, .005], [70, .19, .004]] : [[14, .14, .004], [38, .2, .005], [62, .2, .0045]]) R(a, l, h);
        const q = nearest(L, [s * .16, yw + .01, .02]); // the bend at the waist
        for (const [a, l, h] of [[-22, .12, .004], [2, .13, .0045], [26, .13, .004]]) fold(L, ...q, (s > 0 ? 180 + jit(a, .1) : -jit(a, .1)) * D, jit(l), jit(h) * loose, .014);
      }
      const shut = front && M.shirt ? M.marks.filter(b => b.kind === 'shirt' && panels[b.panel].name === 'FrontL') : [], s = sides[0], tight = clamp(1.5 - cm(o.ease) / .3, .6, 1.4);
      for (const b of shut) for (const [a, l, h] of [[17, .085, .0022], [-13, .1, .0026]]) fold(L, s * .019, b.y, (s > 0 ? jit(a, .5) : 180 - jit(a, .5)) * D, jit(l, .4), jit(h, .4) * tight, .0085); // the cloth is drawn towards each button that is done up
      crumple(L, .0026 * loose);
    } else crumple(L, .002);
  });
  for (let i = 0; i < n; i++) H[i] = 9e-3 * Math.tanh(H[i] * 1.9 / 9e-3); // crossing folds do not pile up without end
  return H;
}
const cm = v => v / 100;
