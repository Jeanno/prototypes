import { lerp, clamp, smooth, add, mul, sub, norm, orth, cross, mix } from './math.js?v=bd3ebeaf39';
import { Draft, curve, polyLen } from './pattern.js?v=bd3ebeaf39';
import { flat, scarf, apron, along } from './draped.js?v=bd3ebeaf39';
import { creases } from './creases.js?v=bd3ebeaf39';
import { Near } from './flesh.js?v=bd3ebeaf39';

const PI = Math.PI;

/** Everything the pattern blocks need to know about one doll. */
export class Fit {
  constructor(body) {
    this.body = body; const m = this.m = body.measure(), { rest, region } = body;
    const line = this.line = [];
    for (let i = 0; i <= 26; i++) {
      const x = i * .01; let y = -9, z = 0;
      for (let v = 0; v < body.meta.bodyVerts; v++) {
        if (region[v] !== 0 && region[v] !== 2 || Math.abs(Math.abs(rest[v * 3]) - x) > .008) continue;
        if (rest[v * 3 + 1] > y) { y = rest[v * 3 + 1]; z = rest[v * 3 + 2]; }
      }
      line.push([y, z]);
    }
    const J = n => body.joint(n);
    this.S = J('upperarm01.L'); this.E = J('lowerarm01.L'); this.W = J('wrist.L');
    this.armLen = Math.hypot(...sub(this.E, this.S)) + Math.hypot(...sub(this.W, this.E));
    this.up = Math.hypot(...sub(this.E, this.S));
    this.neckR = m.neck.c / (2 * PI);
    this.neck = J('neck01');
    this.hpsX = this.neckR + .012;
    this.hps = this.top(this.hpsX)[0];
    const r = (c, d, b) => body.limbRadius(c, d, b);
    const a = norm(sub(this.E, this.S)), f = norm(sub(this.W, this.E));
    this.armR = [.25, .6, 1.05, 1.35, 1.7, 1.95].map(t => t < 1 ? [t, r(mix(this.S, this.E, t), a, ['upperarm01.L', 'upperarm02.L', 'shoulder01.L']).max] : [t, r(mix(this.E, this.W, t - 1), f, ['lowerarm01.L', 'lowerarm02.L', 'wrist.L', 'upperarm02.L']).max]);
    this.thigh = body.slice(m.crotch - .025, 'legL')?.len ?? .52;
  }
  /** Moves starting positions that landed inside the doll out to its surface. */
  eject(M, gap) {
    const { rest, region, meta } = this.body, nr = this.body.restNrm, sets = this.near ||= {};
    const pick = k => sets[k] ||= new Near(rest, Uint32Array.from({ length: meta.bodyVerts }, (_, i) => i).filter(i => k === 'arm' ? region[i] === 1 || region[i] === 2 : k === 'head' ? region[i] === 5 || region[i] === 0 : k === 'body' ? region[i] !== 1 : region[i] !== 1 && region[i] !== 2));
    const kind = new Array(M.n), rise = new Float32Array(M.n);
    M.part.forEach((p, i) => { const n = M.panels[M.panelOf[i]].name, k = /^(Sleeve|Cuff)/.test(n) ? 'arm' : /^(Hood|Collar)/.test(n) ? 'head' : /^(Front|Back|Cape|Lapel|Edging)/.test(n) ? 'body' : 'low'; if (!kind[p] || k === 'body') kind[p] = k; const l = M.panels[M.panelOf[i]].lift; if (l) rise[p] = Math.max(rise[p], l(M.uv[i * 2], M.uv[i * 2 + 1])); });
    for (let i = 0; i < M.n; i++) {
      const o = i * 3; let X = M.x[o], Y = M.x[o + 1], Z = M.x[o + 2];
      if (Y > this.body.height + .02) continue;
      for (let pass = 0; pass < 2; pass++) {
        const v = pick(kind[i]).nearest(X, Y, Z); if (v < 0) break;
        const n = v * 3, d = (X - rest[n]) * nr[n] + (Y - rest[n + 1]) * nr[n + 1] + (Z - rest[n + 2]) * nr[n + 2]; const q = gap + rise[i] - d; if (q <= 0) break;
        X += nr[n] * q; Y += nr[n + 1] * q; Z += nr[n + 2] * q;
      }
      M.x[o] = X; M.x[o + 1] = Y; M.x[o + 2] = Z;
    }
  }
  top(x) { const t = clamp(Math.abs(x), 0, .259) * 100, i = t | 0, a = this.line[i], b = this.line[i + 1]; return [lerp(a[0], b[0], t - i), lerp(a[1], b[1], t - i)]; }
  /** How much longer the surface is than its height, from y0 up to the shoulder line at x. dir 1 front, -1 back. */
  drape(x, y0, dir) {
    const { rest, region, meta } = this.body, [ty, tz] = this.top(x), N = 9, d = new Float32Array(N);
    for (let v = 0; v < meta.bodyVerts; v++) {
      if (region[v] !== 0 || Math.abs(rest[v * 3] - x) > .015) continue;
      const k = Math.round((ty - rest[v * 3 + 1]) / (ty - y0) * (N - 1)); if (k >= 0 && k < N) d[k] = Math.max(d[k], (rest[v * 3 + 2] - tz) * dir);
    }
    let s = 0; for (let k = 1; k < N; k++) { d[k] = Math.max(d[k], d[k - 1]); s += Math.hypot(d[k] - d[k - 1], (ty - y0) / (N - 1)); }
    return clamp(s / (ty - y0), 1.02, 1.45);
  }
  loop(y) { return this.body.slice(clamp(y, this.m.crotch - .03, this.m.underarm + .03)); }
  leg(y) { return this.body.slice(clamp(y, .09, this.m.crotch - .02), 'legL'); }
  circ(y) { return this.loop(y).len; }
  armRadius(d) {
    const t = d < this.up ? d / this.up : 1 + (d - this.up) / (this.armLen - this.up), A = this.armR;
    if (t <= A[0][0]) return A[0][1];
    for (let i = 1; i < A.length; i++) if (t <= A[i][0]) return lerp(A[i - 1][1], A[i][1], (t - A[i - 1][0]) / (A[i][0] - A[i - 1][0]));
    return A.at(-1)[1] * .9;
  }
  /** Tube round the arm: d along it from the shoulder joint, a = angle from the top towards the front. */
  arm(d, a, r, side) {
    const { S, E, W, up } = this, u1 = norm(sub(E, S)), u2 = norm(sub(W, E)), b = Math.max(.03, r * .9), k = smooth(up - b, up + b, d);
    const dir = norm(mix(u1, u2, k)), c = d < up ? add(S, mul(u1, d)) : add(E, mul(u2, d - up));
    const top = orth([0, 1, 0], dir), fr = orth(sub([0, 0, 1], mul(top, top[2])), dir);
    const p = add(c, add(mul(top, Math.cos(a) * r), mul(fr, Math.sin(a) * r)));
    return [p[0] * side, p[1], p[2]];
  }
  /** Point on the torso hull at height y, a fraction f round from front centre, for a cloth tube of circumference c. */
  wrap(y, f, c, g, waves = 0, k = 1) {
    const L = this.loop(y), gap = g + Math.max(0, (c - L.len) / (2 * PI)) * (waves ? lerp(1, .45, k) : 1);
    let r = gap;
    if (waves) { const R = L.len / (2 * PI) + gap, ex = c / (2 * PI * R); if (ex > 1) r += R / waves * Math.sqrt(2 * (ex * ex - 1)) * .9 * k * (1 + Math.cos(f * 2 * PI * waves)) / 1.5; }
    const [x, z] = L.at(f, r); return [x, y, z];
  }
}

const cm = x => x / 100;
/** The doll every length and neckline is given for: heights of its floor, ankle, knee, crotch, underarm and neck, then waist and hips; its neck's radius. In metres, as Fit measures the default doll. */
const MODEL = { marks: [0, .0666, .4627, .7557, 1.1704, 1.3426], waist: 1.0258, hips: .7857, neckR: .0464 };
/**
 * How this doll differs from the model, so that a garment ends at the same place on both: a knee-length skirt at the knee, a jacket at the hip, however long
 * the legs and however large the head. drop(L, from, top): the length in cm of what is L cm long on the model and hangs from the height from there, top here.
 */
export function sizing(F) {
  const J = n => F.body.joint(n)[1], A = MODEL.marks, B = [0, J('foot.L'), J('lowerleg01.L'), F.m.crotch, F.m.underarm, F.hps];
  const at = y => { let i = 1; while (i < A.length - 1 && y > A[i]) i++; return B[i - 1] + (y - A[i - 1]) * (B[i] - B[i - 1]) / (A[i] - A[i - 1]); };
  const chest = (F.hps - F.m.underarm) / (A[5] - A[4]);
  return { drop: (L, from, top) => (top - at(from - cm(L))) * 100, leg: B[2] / A[2], torso: (F.hps - F.m.crotch) / (A[5] - A[3]), neck: d => Math.min(d, 7) * F.neckR / MODEL.neckR + Math.max(0, d - 7) * chest, wide: F.neckR / MODEL.neckR, arm: F.armLen / .4885 };
}

/** The top of a sleeve: its height capH and half its width hw, for an armhole of the given length. An arm too thick for that gets a flatter, wider one. tight: even that is too narrow. */
function sleeveCap(F, o, xs, height, need) {
  const over = Math.max(0, xs - F.S[0]) * .9, full = clamp(height * (o.cap ?? .62) * (o.puff ? 1.25 : 1) - over * .4, .035, .2), long = need * (o.puff || 1.02);
  const bell = (w, H, n = 24) => Array.from({ length: n + 1 }, (_, i) => { const x = lerp(w, -w, i / n); return [x, H * .5 * (1 + Math.cos(PI * x / w))]; });
  const half = H => { let a = .05, b = .6; for (let i = 0; i < 30; i++) { const c = (a + b) / 2; polyLen(bell(c, H)) < long ? a = c : b = c; } return a; };
  const want = o.sleeveFlare > 30 ? 0 : PI * F.armRadius(full + over) + ROOM / 2; let H = full, hw = half(H);
  for (const low = full * .6; hw < want && H > low; hw = half(H)) H = Math.max(low, H - .004);
  return { capH: H, hw, over, bell: bell(hw, H), tight: hw < want };
}
/** Least room round the upper arm, in metres. */
const ROOM = .03;

/**
 * Bodice, optionally with sleeves, open front, waist seam, hood or collar.
 * Pattern x runs to the doll's left; pattern y is the height it hangs at.
 */
function bodice(D, F, o) {
  const { m } = F, gap = o.gap;
  const bare = !o.sleeve && !o.open && o.drop == null, ys = m.underarm - cm(o.drop ?? (bare ? 3 : 1.5)) - (o.deeper || 0) - .01, loopA = bare ? lerp(F.circ(ys), F.circ(ys - .05), .8) : F.circ(ys + (o.deeper || 0)); // at the armpit the loop takes in the start of the arm: a sleeveless side seam cut to it stands out in a point; the gown's armhole (drop: 4) is clear of it
  const C = loopA + cm(o.ease), hwA = C / 4;
  // necklines and cut-in armholes are given for shoulders 31 cm apart at the joints; on narrower ones both keep their share, or straps thin out
  const inset = cm(o.shoulder || 0) * (o.shoulder < 0 ? Math.min(1, F.S[0] / .155) : 1), seam = F.S[0] + .008 + inset - F.hpsX, part = Math.min(1, seam / (.163 + cm(o.shoulder || 0) - F.hpsX));
  const tipX = F.S[0] + .008 + inset, xs = Math.min(tipX, .255), [yTip] = F.top(Math.min(xs, F.S[0] + .01));
  const neckX = Math.min(F.hpsX + cm(o.neckWide || 0) * part, xs - .02), yN = F.top(neckX)[0] + .006 - cm(o.neckLow || 0), yS = yTip + .004 - Math.max(0, xs - F.S[0] - .01) * .55;
  // a ribbed hem grips the hips and the body, cut longer, puffs out over it
  const ribH = o.tuckY ? 0 : cm(o.hemRib || 0), ribY = Math.max(F.hps - cm(o.length), .02) + ribH, seat = o.tuckY || (ribH ? ribY : 0);
  // a high waist runs under the bust, clear of the armholes
  const hem = seat ? seat - cm(o.blouse ?? 1.4) : o.waistSeam ? Math.min(m.waist.y + cm(o.rise || 0), ys - .065) : Math.max(F.hps - cm(o.length), .015);
  const wy = m.waist.y, hy = m.hips.y;
  // half-widths down the side seam
  const need = y => Math.min(y > m.crotch ? F.circ(y) : F.circ(m.crotch), bare && y > ys - .05 ? loopA : 9) / 4;
  const half = y => {
    const e = cm(o.ease) / 4, flare = cm(o.flare || 0) / 4;
    if (o.tuckY) return lerp(hwA, Math.min(hwA, need(o.tuckY) * 1.1), smooth(ys - .02, hem + .02, y)); // taken in, so only a little is left to gather
    let w = lerp(hwA, Math.max(need(clamp(y, m.crotch, ys)) + e, 0), o.shape ?? 0);
    if (o.shape == null || o.shape < 1) w = Math.max(w, y < hy + .1 ? need(Math.max(y, hy)) + Math.min(e, .012) : 0);
    if (o.taper) w *= 1 - o.taper * smooth(m.crotch + .03, m.crotch - .25, y);
    return w + flare * clamp((ys - y) / Math.max(ys - Math.min(hem, wy - .1), .1), 0, 3);
  };
  const side = []; const steps = Math.max(2, Math.ceil((ys - hem) / .045)), tail = o.tuckY ? 0 : cm(o.tail || 0);
  for (let i = 0; i <= steps; i++) { const y = lerp(ys, hem + tail, i / steps); side.push([half(y), y]); }
  const hemHalf = side.at(-1)[0], chest = Math.min(hwA - .012, xs - .012 + cm(o.shoulder || 0) * .3);

  const kF = F.drape(Math.min((neckX + xs) / 2, .13), ys, 1), kB = F.drape(Math.min((neckX + xs) / 2, .13), ys, -1);
  const raise = (p, k) => p.map(([x, y]) => [x, y > ys ? ys + (y - ys) * k : y]);
  const place = f => (x, py, g) => {
    const y = py > ys ? ys + (py - ys) / (f > 0 ? kF : kB) : py, G = gap + g, w = half(Math.min(y, ys));
    const low = () => F.wrap(seat ? lerp(seat, ys, (y - hem) / (ys - hem)) : y, f > 0 ? x / w * .25 : .5 - x / w * .25, w * 4, G, y < hy && o.flare > 40 ? 7 : 0, smooth(hy, hy - .15, y));
    if (y <= ys) return low();
    const [ty, tz] = F.top(x), t = clamp((y - ys) / Math.max(yS - ys, .02), 0, 1), L = F.loop(Math.min(y, m.underarm));
    const fr = clamp(x / w, -1, 1) * .25, p = L.at(f > 0 ? fr : .5 - fr, G + Math.max(0, (w * 4 - L.len) / (2 * PI)) * (1 - smooth(0, .6, t))), k = smooth(.35, 1.02, (y - ys) / Math.max(ty + .004 - ys, .05));
    const X = lerp(p[0], x, smooth(0, .5, t));
    return [X, Math.min(y, ty + .006) + (y > ty - .02 ? G : 0) + g * k, lerp(p[1], tz, k * k)];
  };
  const stT = k => (x, y) => [x / half(Math.min(y, ys)), y > ys ? 1 + (y - ys) / (yN - ys) / k : (y - hem) / (ys - hem)];

  const frontDepth = cm(o.neck ?? 8), backDepth = cm(o.neckBack ?? 2);
  const neckLine = (dep, v) => {
    const y0 = yN - dep;
    if (v) return curve([0, y0], [neckX * .52, lerp(y0, yN, .5)], [neckX, yN]);
    if (dep < 0) return Array.from({ length: 15 }, (_, i) => { const x = neckX * i / 14; return [x, yN - dep * smooth(neckX, neckX * .2, x)]; }); // the stand of a turned-back collar
    const p = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * PI / 2, q = o.square ? .45 : .86; p.push([neckX * Math.sin(a) ** q, y0 + dep * (1 - Math.cos(a) ** q)]); } return p;
  };
  const hole = back => { const c = chest + (back ? .006 : -.004); return curve([hwA, ys], [lerp(c, hwA, .3), lerp(ys, yS, .13)], [c, lerp(ys, yS, .42)], [xs, yS]); };
  const mir = p => p.map(([x, y]) => [-x, y]).reverse(), rev = p => p.slice().reverse();
  const yw = wy + cm(o.wrapAt ?? 2), ov = -cm(o.wrap || 0), sideUp = rev(side);
  const hemLine = x0 => tail ? Array.from({ length: 17 }, (_, i) => { const x = lerp(x0, hemHalf, i / 16); return [x, hem + tail * smooth(.35, 1, Math.abs(x) / hemHalf)]; }) : [[x0, hem], [hemHalf, hem]]; // shirt tails are cut up at the sides

  const fall = !o.sleeve || o.lapel || o.collar === 'shirt' || o.cross ? cm(o.neckFall || 0) : .025; // the front is this much shorter than the back beside the neck, or it stands up there in a point; shirt collars and open lapels need the length, and so does what hangs from its whole shoulder seam
  const trim = o.sleeve ? 0 : .01, tr = y => trim * smooth(yN - .09, yN, y); // straps lie on the skin, so they are cut shorter than the line of the shoulder seam
  const half1 = (dep, v, back) => { const k = back ? kB : kF, drop = back ? trim : fall + trim, low = p => p.map(([x, y]) => [x, y - drop * smooth(yN - .09, yN, y)]), nl = raise(low(o.wrap && !back ? curve([ov, yw], [lerp(ov, neckX, .55) + .004, lerp(yw, yN, .52)], [neckX, yN]) : neckLine(dep, v)), k); return { hole: raise(hole(back).map(([x, y]) => [x, y - tr(y)]), k), sh: raise([[xs, yS - tr(yS)], [neckX, yN - drop]], k), nk: rev(nl) }; };
  const fr = half1(frontDepth, o.vneck, 0), bk = half1(backDepth, false, 1);
  if (o.sleeve > 0 && (o.deeper || 0) < .045 && sleeveCap(F, o, xs, yS - ys, polyLen(fr.hole) + polyLen(bk.hole)).tight) return bodice(D, F, { ...o, deeper: (o.deeper || 0) + .005 }); // a thick arm needs a deeper armhole
  const x0 = o.wrap ? ov : o.open ? -cm(o.overlap ?? 0) : 0, lapW = cm(o.wrap || o.overlap || 0), up1 = o.lapel ? .016 : o.edging ? .013 : o.overlap ? .007 : .011, xh = o.across ? Math.min(x0, -hemHalf * o.across) : x0, // the edge runs out to the far side seam below the waist
    lapAt = y => lapW && y < yw ? lerp(lapW, -xh, clamp((yw - y) / (yw - hem), 0, 1)) : lapW, lift = (x, y = 9) => lapW ? up1 * smooth(lapAt(y) + .1, lapAt(y) + .04, x) : 0, over = (x, y, g) => place(1)(x, y, g + lift(x, y)); // the left front laps over the right
  // a side seam left open below the slit
  const ySlit = o.slit ? Math.min(hem + cm(o.slit), ys - .12) : 0, cutAt = p => { let i = p.findIndex(q => q[1] >= ySlit); const a = p[i - 1], b = p[i], t = (ySlit - a[1]) / (b[1] - a[1]), m = [lerp(a[0], b[0], t), ySlit]; return [p.slice(0, i).concat([m]), [m].concat(p.slice(i))]; };
  const [low, high] = o.slit ? cutAt(sideUp) : [null, sideUp], up = (n, M = p => p) => low ? [['slit' + n, M(low)], ['side' + n, M(high)]] : [['side' + n, M(high)]], down = n => up(n, mir).reverse();
  const flap = o.slant ? lapped(fr.nk.at(-1)[1], fr.hole, o.slant, o.flapEnd) : null, slant = flap && flap.slant;
  if (o.open) {
    const cf = fr.nk.at(-1), holes = o.buttons ? buttons(D, o, x0, hem, o.wrap ? yw - .008 : cf[1] - (o.collar ? .06 : .018) * o.tall, o.wrap || !o.collar ? 0 : 1, ribH) : null, band = o.band ? cm(o.band) : 0, knit = band && (x => away(fr.nk, x[0], x[1]) < band);
    for (const s of [1, -1]) {
      const M = s > 0 ? p => p : mir, n = s > 0 ? 'FrontL' : 'FrontR';
      const e = [['hem', M(hemLine(xh))], ...up('', M), ['hole', M(fr.hole)], ['shoulder', M(fr.sh)], ['neck', M(fr.nk)], ...(!o.wrap && x0 ? [['ext', M([cf, [x0, cf[1]]])]] : []), ['centre', M([o.wrap ? cf : [x0, cf[1]], [xh, hem]])]];
      D.panel(n, s > 0 ? e : e.reverse(), s > 0 ? over : place(1), stT(kF), { label: s > 0 ? 'Front left' : 'Front right', lift: s > 0 ? lift : null, lap: (lapW || o.lapel) && ((x, y) => s * x < lapAt(y) + .04 || o.lapel ? s > 0 ? 4 : 2 : 0),
        ...(band && { firm: (x, y) => s * x < x0 + band || knit([x, y]) ? 12 : 1 }), ...(holes && { placket: s, firm: (x, y) => band && (s * x < -x0 + .004 || knit([x, y])) ? 16 : s * x < -x0 + .004 ? 5 : 1, fix: h => rows(holes, hem + .02, cf[1] - .02, h).map(y => [0, y]) }) });
    }
  } else if (flap) {
    // two pieces: the front, whose free edge runs from the neck to the right armhole, and the one it lies over, sewn in at the right shoulder. They meet at both ends of that edge and nowhere between
    const deep = (x, y) => away(flap.line.map(([a, b]) => [-a, b]), x, y), near = (x, y) => x < .03 && y > flap.end[1] - .02 ? smooth(.09, .03, deep(x, y)) : 0, lift = (x, y) => .006 * near(x, y);
    D.panel('Front', [['hem', [[-hemHalf, hem], [hemHalf, hem]]], ...up('L'), ['holeL', fr.hole], ['shoulderL', fr.sh], ['neckL', fr.nk], ['flap', flap.line], ['holeR', flap.low], ...down('R')], (x, y, g) => place(1)(x, y, g + lift(x, y)), stT(kF), { label: 'Front', lift, lap: (x, y) => near(x, y) > .1 ? 4 : 0, firm: (x, y) => x < .01 && y > flap.end[1] - .02 && deep(x, y) < .016 ? 6 : 1 });
    D.panel('FrontUnder', [['neckR', mir(fr.nk)], ['shoulderR', mir(fr.sh)], ['holeR', flap.high], ['under', rev(flap.under)]], place(1), stT(kF), { label: 'Under the flap', lap: () => 2 });
    for (const q of flap.snaps) D.pin('Front', q, 'FrontUnder', q); // hidden press studs behind the hem; between them the edge is free
  } else D.panel('Front', [['hem', [[-hemHalf, hem], [hemHalf, hem]]], ...up('L'), ['holeL', fr.hole], ['shoulderL', fr.sh], ['neckL', fr.nk], ['neckR', mir(fr.nk)], ['shoulderR', mir(fr.sh)], ['holeR', mir(fr.hole)], ...down('R')], place(1), stT(kF));
  D.panel('Back', [['hem', tail ? mir(hemLine(0)).concat(hemLine(0).slice(1)) : [[-hemHalf, hem], [hemHalf, hem]]], ...up('L'), ['holeL', bk.hole], ['shoulderL', bk.sh], ['neckL', bk.nk], ['neckR', mir(bk.nk)], ['shoulderR', mir(bk.sh)], ['holeR', mir(bk.hole)], ...down('R')], place(-1), stT(kB), { lap: o.lapel && ((x, y) => y > ys ? 8 : 0) });
  const fe = (e, s) => o.open ? `Front${s}.${e}` : flap && s === 'R' && e !== 'side' ? `FrontUnder.${e}R` : `Front.${e}${s}`;
  for (const s of ['L', 'R']) { D.sew(fe('side', s), 'Back.side' + s); D.sew(fe('shoulder', s), 'Back.shoulder' + s); }

  if (ribH) {
    const rw = F.circ(ribY - ribH / 2) * (o.open ? 1 : .97) / 4 + .004 + (o.band ? cm(o.ease) * .1 : 0), x0 = o.open ? -lapW : -rw, lo = ribY - ribH, mid = lo + ribH / 2;
    const at = (f, l) => (x, y, g) => F.wrap(y, f > 0 ? x / rw * .25 : .5 - x / rw * .25, rw * 4, gap + g + (l ? l(x) : 0));
    for (const [n, f, s] of o.open ? [['RibL', 1, 1], ['RibR', 1, -1], ['RibB', -1, 1]] : [['RibF', 1, 1], ['RibB', -1, 1]]) {
      const M = s > 0 ? p => p : mir, a = f > 0 ? x0 : -rw, e = [['low', M([[a, lo], [rw, lo]])], ['side', M([[rw, lo], [rw, ribY]])], ['top', M([[rw, ribY], [a, ribY]])], ['centre', M([[a, ribY], [a, lo]])]];
      const top = o.buttons && n === 'RibL' && lift; // the left front laps over the right here too
      D.panel(n, s > 0 ? e : e.reverse(), at(f, top), (x, y) => [x / rw, (y - lo) / ribH], { rib: true, label: 'Ribbed hem', ...(o.buttons && f > 0 && { lift: top || null, lap: x => s * x < lapW + .04 ? s > 0 ? 4 : 2 : 0, fix: () => [[0, mid]] }) });
    }
    if (o.buttons) fasten(D, (o.undone || 0) < D.marks.filter(b => b.kind === 'hole' && b.panel === 'FrontL').length + 1, ['RibL', [0, mid]], ['RibR', [0, mid]], cm(o.button ?? .57));
    if (o.open) { D.sew('RibL.side', 'RibB.side'); D.sew('RibR.side', '-RibB.centre'); D.sew('FrontL.hem', '-RibL.top'); D.sew('FrontR.hem', '-RibR.top'); }
    else { D.sew('RibF.side', 'RibB.side'); D.sew('RibF.centre', 'RibB.centre'); D.sew('Front.hem', '-RibF.top'); }
    D.sew('Back.hem', '-RibB.top');
  }
  if (o.sleeve > 0) sleeve(D, F, o, { fe, frontHole: polyLen(fr.hole), backHole: polyLen(bk.hole), yS, ys, xs, split: flap && polyLen(flap.low) / polyLen(fr.hole) });
  const neckLen = { front: polyLen(fr.nk), back: polyLen(bk.nk) };
  if (o.lapel) lapel(D, o, fe, fr, bk, { over, lift, right: place(1), back: place(-1) });
  else if (o.edging) edging(D, o, fe, fr, bk, { over, lift, right: place(1), back: place(-1) });
  if (o.hood) hood(D, F, o, fe, neckLen);
  else if (o.collar) collar(D, F, o, fe, neckLen, { neckX, yN, frontDepth });
  if (o.frogs) for (const t of [.5, .9]) frog(D, slant, t);
  return { hem, hemHalf, slant };
}

/** A polyline cut in two, l along it. */
function splitAt(p, l) { let i = 1, acc = 0, d; for (; i < p.length - 1 && acc + (d = polyLen([p[i - 1], p[i]])) < l; i++) acc += d; const m = mix(p[i - 1], p[i], clamp((l - acc) / polyLen([p[i - 1], p[i]]), 0, 1)).slice(0, 2); return [[...p.slice(0, i), m], [m, ...p.slice(i)]]; }
/** The slanted opening as cloth: line = the free edge from the neck to where it meets the armhole, high and low = the armhole above and below that point, under = the hidden edge of the piece beneath, up to 5 cm further in, snaps = where the two are held together. */
function lapped(y, hole, k, share) {
  const n = 48, inside = p => { const i = hole.findIndex(q => q[1] >= p[1]); if (i < 1) return true; const a = hole[i - 1], b = hole[i]; return -p[0] < lerp(a[0], b[0], (p[1] - a[1]) / (b[1] - a[1] || 1)) - .0004; }; let low, high, line, w, d;
  for (;; share += .05) { // share: how far up the armhole it ends; higher on a loose dress, whose armhole bows in across a lower line
    [low, high] = splitAt(hole, share * polyLen(hole)); w = high[0][0]; d = y - high[0][1]; line = Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [-w * t, y - d * t * (k + (1 - k) * t * t)]; });
    if (share > .6 || line.every((p, i) => i === n || inside(p))) break;
  }
  const mir = p => p.map(([a, b]) => [-a, b]).reverse(), end = line[n];
  const inward = (i, q) => { const a = line[i - 1], b = line[i + 1], m = Math.hypot(b[0] - a[0], b[1] - a[1]); return [line[i][0] - (b[1] - a[1]) / m * q, line[i][1] + (b[0] - a[0]) / m * q]; };
  const under = line.map((p, i) => !i || i === n ? p : inward(i, .05 * Math.sin(PI * i / n) ** .6));
  return { slant: [y, w, d, k], line, under, high: mir(high), low: mir(low), end, snaps: [.03, .14, .26, .38, .5, .62, .74, .86].map(t => inward(Math.max(1, Math.round(n * t)), t < .1 ? .002 : .012)) };
}

/** Buttons down a front, evenly spaced from y1 down, and the holes they go through. The lowest is left well above the hem. Returns their heights. */
function buttons(D, o, x0, hem, y1, first, ribH) {
  const step = cm(o.step ?? 8.8) * o.tall, low = hem + (ribH ? step - ribH / 2 : .1 * o.tall), // with a ribbed hem one more button sits on the ribbing
    n = Math.max(1, Math.round((y1 - low) / step)), at = Array.from({ length: n + 1 }, (_, i) => lerp(y1, Math.max(low, y1 - step * n), i / n));
  at.forEach((y, i) => fasten(D, i + first >= (o.undone || 0), ['FrontL', [0, y]], ['FrontR', [0, y]], cm(o.button ?? .57)));
  return at;
}
/** A knotted cloth button and its loop, straight across a qipao's slanted opening, a share t of the way from the neck to the armhole. The curve is the one slant() in shaders.js draws. */
function frog(D, [y, w, d, k], t) { D.button('Front', -w * t, y - d * t * (k + (1 - k) * t * t), .021, 'frog', Math.atan2(d * (k + 3 * (1 - k) * t * t), w)); }
/** One button. Done up it shows on the upper cloth and holds the two together; undone it stays on the lower. */
function fasten(D, shut, up, lo, r, turn = 0) { D.button(...[up[0], ...up[1]], r, 'hole', turn); if (shut) { D.button(up[0], ...up[1], r, 'shirt'); D.pin(up[0], up[1], lo[0], lo[1]); } else D.button(lo[0], ...lo[1], r, 'shirt'); }
/** The given heights with more between them, about h apart. */
function rows(at, lo, hi, h) {
  const a = [hi, ...at.filter(y => y < hi - .3 * h && y > lo + .3 * h), lo], out = a.slice(1, -1); for (let i = 1; i < a.length; i++) { const k = Math.round((a[i - 1] - a[i]) / h); for (let j = 1; j < k; j++) out.push(lerp(a[i - 1], a[i], j / k)); } return out;
}

/** Straight band sewn along both front edges and round the back of the neck, as on a kimono. */
function edging(D, o, fe, fr, bk, P) {
  const w = cm(o.edging), lf = polyLen(fr.nk), lb = polyLen(bk.nk), H = lf + lb, mir = p => [-p[0], p[1]];
  const place = (u, v, g) => {
    const a = Math.abs(u), s = u < 0 ? -1 : 1; g += .003;
    if (a <= lb) { const [q] = along(bk.nk, lb - a), p = P.back(q[0] * s, q[1], g); return [p[0] * (1 - v * .8), p[1] + v * .9, p[2] + v * .25]; }
    const [q, d] = along(fr.nk, a - lb), p = [q[0] + d[1] * v, q[1] - d[0] * v]; return s > 0 ? P.over(...p, g) : P.right(...mir(p), g);
  };
  D.panel('Edging', [['fR', [[-H, 0], [-lb, 0]]], ['bR', [[-lb, 0], [0, 0]]], ['bL', [[0, 0], [lb, 0]]], ['fL', [[lb, 0], [H, 0]]], ['endL', [[H, 0], [H, w]]], ['top', [[H, w], [-H, w]]], ['endR', [[-H, w], [-H, 0]]]], place, (u, v) => [u / H, v / w], { stiff: 3, trim: 1, label: 'Neck band', lift: u => .003 + (u > lb ? P.lift(along(fr.nk, u - lb)[0][0]) : 0), lap: o.wrap && (u => Math.abs(u) > lb + .03 ? u > 0 ? 4 : 2 : 0) });
  D.sew('Edging.bL', '-Back.neckL'); D.sew('Edging.bR', '-Back.neckR'); D.sew('Edging.fL', fe('neck', 'L')); D.sew('Edging.fR', fe('neck', 'R'));
}

/** Distance from a point, mirrored to the left side, to a polyline. */
const away = (p, x, y) => { let d = 9; for (const q of p) d = Math.min(d, Math.hypot(Math.abs(x) - q[0], y - q[1])); return d; };

/** Turned-back collar: copies of the cloth beside the neck edge, folded over on it, so they lie without strain. It counts as on top from 5 mm off the fold: later, and the first rows of the fine mesh push it open. */
function lapel(D, o, fe, fr, bk, P) {
  const W = cm(o.lapel), lf = polyLen(fr.nk), lb = polyLen(bk.nk), wS = W * .82, sh = p => { const d = sub([...p.sh[0], 0], [...p.sh[1], 0]), l = Math.hypot(d[0], d[1]); return [p.sh[1][0] + d[0] / l * wS, p.sh[1][1] + d[1] / l * wS]; };
  const out = (t, k) => { const [q, d] = along(fr.nk, lf * (1 - t)); return [q[0] - d[1] * W * k, q[1] + d[0] * W * k]; }, run = (a, b, f) => Array.from({ length: 13 }, (_, i) => { const t = lerp(a, b, i / 12); return out(t, f(t)); });
  // outer edge from the bottom of the lapel up: a shawl in one sweep, or lapel, notch and collar
  const outer = o.shawl ? [run(0, 1, t => Math.sin(Math.min(1, t * 1.5) * PI / 2) * lerp(1, .82, t))] : [run(0, .62, t => (t / .62) ** .85 * 1.15), [out(.62, 1.15), out(.655, .5)], [out(.655, .5), out(.7, .95)], run(.7, 1, t => lerp(.95, .82, (t - .7) / .3))];
  outer.at(-1)[outer.at(-1).length - 1] = sh(fr); outer[0][0] = fr.nk.at(-1); const lift = f => (x, y, g) => f(x, y, g + .0065);
  for (const s of [1, -1]) {
    const M = s > 0 ? p => p : p => p.map(([x, y]) => [-x, y]).reverse(), e = [...outer.map((p, i) => ['out' + i, M(p)]), ['sh', M([sh(fr), fr.nk[0]])], ['neck', M(fr.nk)]], y0 = fr.nk.at(-1)[1], y1 = fr.nk[0][1];
    D.panel(s > 0 ? 'LapelL' : 'LapelR', s > 0 ? e : e.reverse(), lift(s > 0 ? P.over : P.right), (x, y) => [x / W, (y - y0) / (y1 - y0)], { stiff: 3, tex: o.band && ((x, y) => [away(fr.nk, x, y), y]), label: s > 0 ? 'Left lapel' : 'Right lapel', lift: x => .0065 + (s > 0 ? P.lift(x) : 0), lap: (x, y) => (s > 0 ? 4 : 2) + (away(fr.nk, x, y) > .005 ? 1 : 0) });
    D.sew('Lapel' + (s > 0 ? 'L' : 'R') + '.neck', fe('neck', s > 0 ? 'L' : 'R'), 'fold');
  }
  const b = sh(bk), low = bk.nk.at(-1)[1] - W * .95, half = curve([0, low], [b[0] * .6, low + .004], [b[0] + .004, lerp(low, b[1], .5)], b), m = p => p.map(([x, y]) => [-x, y]).reverse();
  D.panel('LapelB', [['outL', half], ['shL', [b, bk.nk[0]]], ['neckL', bk.nk], ['neckR', m(bk.nk)], ['shR', m([b, bk.nk[0]])], ['outR', m(half)]], lift(P.back), (x, y) => [x / b[0], (y - low) / (bk.nk[0][1] - low)], { stiff: 3, tex: o.band && ((x, y) => [away(bk.nk, x, y), y]), label: 'Back collar', lift: () => .0065, lap: (x, y) => away(bk.nk, x, y) > .005 ? 9 : 8 });
  D.sew('LapelB.neckL', 'Back.neckL', 'fold'); D.sew('LapelB.neckR', 'Back.neckR', 'fold'); D.sew('LapelB.shL', 'LapelL.sh'); D.sew('LapelB.shR', 'LapelR.sh');
}

function sleeve(D, F, o, h) {
  const L0 = cm(o.sleeve), ribL = o.rib ? .055 : cm(o.cuff || 0), need = h.frontHole + h.backHole;
  const { capH, hw, over, bell: cap } = sleeveCap(F, o, h.xs, h.yS - h.ys, need), L = Math.max(L0 - ribL - capH - over, .02);
  const dEnd = capH + L + over, cuffR = F.armRadius(Math.min(dEnd, F.armLen + .012 - ribL / 2));
  const dCuff = ribL ? Math.min(dEnd, F.armLen + .012 - ribL) : dEnd, pack = (dCuff - capH - over) / L; // a sleeve longer than the arm piles up above its cuff
  const hemW = Math.max(cuffR * PI + cm(o.sleeveEase ?? 6) / 2 + cm(o.sleeveFlare || 0) / 2, .05);
  const hx = Math.min(hemW, o.sleeveFlare ? 9 : hw), w = y => y >= 0 ? hw : lerp(hw, hx, smooth(0, 1, -y / L) * .35 + (-y / L) * .65);
  for (const s of ['L', 'R']) {
    const sg = s === 'L' ? 1 : -1, n = 'Sleeve' + s;
    const place = (x, y, g) => {
      const d = y < 0 && pack < 1 ? capH + over - y * pack : capH + over - y, W = w(y), r = Math.max(F.armRadius(d) + o.gap * .8, W / PI) + g, t = PI * x / W;
      const wave = o.sleeveFlare > 30 ? 1 + .12 * Math.cos(t * 5) * smooth(0, 1, -y / L) : 1;
      return F.arm(d, t, r * wave, sg);
    };
    const mid = cap.length >> 1, sidePts = k => { const p = []; for (let i = 0; i <= 8; i++) p.push([k * w(-L * i / 8), -L * i / 8]); return p; };
    // gathered at the top of the armhole and into the cuff
    const head = o.puff > 1.05 ? Math.min(1.2, (o.puff - 1) * 2.2) : 0, tight = ribL && !o.rib ? hx / (cuffR * PI + .011) - 1 : 0, end = tight > .25 ? Math.min(1.4, tight) : 0, short = clamp(.45 / (L + capH), 1, 1.7);
    const gather = (head || end) && ((x, y) => { const c = Math.min(1, Math.abs(x) / hw); return [x + sg, Math.max(0, capH * .5 * (1 + Math.cos(PI * c)) - y) * short, end ? (y + L) * short : 9, lerp(end, head * (1 - smooth(.35, .85, c)), smooth(-L, capH * .7, y))]; });
    // split the cap where front and back armholes meet the shoulder seam
    const total = polyLen(cap), cut = total * h.frontHole / need; let acc = 0, ci = mid;
    for (let i = 1; i < cap.length; i++) { acc += Math.hypot(cap[i][0] - cap[i - 1][0], cap[i][1] - cap[i - 1][1]); if (acc >= cut) { ci = i; break; } }
    D.panel(n, [['hem', [[-hx, -L], [hx, -L]]], ['under1', sidePts(1).reverse()], ['front', cap.slice(0, ci + 1)], ['back', cap.slice(ci)], ['under2', sidePts(-1)]], place,
      (x, y) => [x / w(y), y > 0 ? 1 + y / capH : 1 + y / L], { label: s === 'L' ? 'Left sleeve' : 'Right sleeve', gather });
    D.sew(n + '.under1', '-' + n + '.under2');
    if (h.split && sg < 0) { // the lower part of this armhole belongs to the flap, the upper part to the piece under it
      const P = D.panels.at(-1), i = P.edges.findIndex(e => e.name === 'front'), [a, b] = splitAt(P.edges[i].pts, h.split * polyLen(P.edges[i].pts)); P.edges.splice(i, 1, { name: 'front1', pts: a, n: 0 }, { name: 'front2', pts: b, n: 0 });
      D.sew('Front.holeR', '-' + n + '.front1'); D.sew(h.fe('hole', s), '-' + n + '.front2');
    } else D.sew(h.fe('hole', s), (sg > 0 ? '' : '-') + n + '.front'); // right-hand edges run the other way
    D.sew('Back.hole' + s, (sg > 0 ? '-' : '') + n + '.back');
    if (ribL) {
      const rw = cuffR * PI + (o.rib ? .004 : .011), rh = ribL;
      if (o.buttons) { // opens at the back of the wrist, a little to the outside
        const k = .6, x1 = rw * k, P = D.panels.at(-1), i = P.edges.findIndex(e => e.name === 'hem'); P.edges.splice(i, 1, { name: 'hem1', pts: [[-hx, -L], [-hx * k, -L]], n: 0 }, { name: 'hem2', pts: [[-hx * k, -L], [hx, -L]], n: 0 });
        D.panel('Cuff' + s, [['hem', [[-rw, -rh], [rw, -rh]]], ['a', [[rw, -rh], [rw, 0]]], ['top1', [[rw, 0], [x1, 0]]], ['top2', [[x1, 0], [-rw, 0]]], ['b', [[-rw, 0], [-rw, -rh]]]],
          (x, y, g) => F.arm(dCuff - y, PI * (x / rw + 1 - k), Math.max(cuffR + o.gap, rw / PI) + g, sg), (x, y) => [x / rw, y / rh], { label: s === 'L' ? 'Left cuff' : 'Right cuff', stiff: 3, narrow: 1 });
        D.sew('Cuff' + s + '.a', '-Cuff' + s + '.b'); D.sew(n + '.hem1', '-Cuff' + s + '.top1'); D.sew(n + '.hem2', '-Cuff' + s + '.top2');
        D.button('Cuff' + s, -rw + .011, -rh / 2, .0052, 'hole', PI / 2); D.button('Cuff' + s, -rw + .011, -rh / 2, .0052, 'shirt'); continue;
      }
      D.panel('Cuff' + s, [['hem', [[-rw, -rh], [rw, -rh]]], ['a', [[rw, -rh], [rw, 0]]], ['top', [[rw, 0], [-rw, 0]]], ['b', [[-rw, 0], [-rw, -rh]]]],
        (x, y, g) => F.arm(dCuff - y, PI * x / rw, Math.max(cuffR + o.gap, rw / PI) + g, sg), (x, y) => [x / rw, y / rh], { label: s === 'L' ? 'Left cuff' : 'Right cuff', rib: !!o.rib, stiff: o.rib ? 1 : 3 });
      D.sew('Cuff' + s + '.a', '-Cuff' + s + '.b'); D.sew(n + '.hem', '-Cuff' + s + '.top');
    }
  }
}

function hood(D, F, o, fe, nl) {
  const b = F.body, H = b.joint('head'), R = (b.height - H[1]) * .56;
  const cy = H[1] + (b.height - H[1]) * .52, cz = H[2] + .02, W = R * .82 + .022;
  const nb = F.neck, base = F.hps, top = cy + R * 1.12 + .03, back = cz - R * 1.02 - .035, front = cz + R * .82, neckLen = nl.front + nl.back;
  // z across, y up; the lower edge matches the neckline
  const zb = nb[2] - .075, zf = zb + neckLen * .93, lowF = base - cm(o.neck ?? 8) * .55;
  for (const s of ['L', 'R']) {
    const sg = s === 'L' ? 1 : -1;
    const seam = curve([zb, base + .012], [back, cy - R * .35], [back + .012, cy + R * .5], [lerp(back, front, .38), top], [front, top - .012]);
    const face = curve([front, top - .012], [front + .012, cy], [lerp(front, zf, .7), base + .045], [zf, lowF]);
    const low = curve([zf, lowF], [lerp(zf, zb, .45), lerp(lowF, base, .42) - .004], [zb, base + .012]);
    D.panel('Hood' + s, [['seam', seam.slice().reverse()], ['neck', low.slice().reverse()], ['face', face.slice().reverse()]].map(([n, p]) => [n, p]), (z, y, g) => {
      const edge = Math.min(1, Math.min(...seam.map(q => Math.hypot(q[0] - z, q[1] - y))) / (W * .9)), low = smooth(cy - R * .6, base, y);
      const side = Math.sqrt(1 - (1 - edge) ** 2) * lerp(W, F.neckR + .035, low);
      return [sg * (side + g), y, clamp(z, back, front + .03) + (z > cz ? g : -g) * (1 - edge)];
    }, (z, y) => [(z - back) / (front - back), (y - lowF) / (top - lowF)], { label: s === 'L' ? 'Hood left' : 'Hood right' });
    const P = D.panels.at(-1), f = nl.front / neckLen, nk = P.edges.find(e => e.name === 'neck');
    // back part of the lower edge joins the back neck, the rest the front
    const pts = nk.pts, tot = polyLen(pts); let acc = 0, i = 1; for (; i < pts.length - 1; i++) { acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (acc > tot * (1 - f)) break; }
    P.edges.splice(P.edges.indexOf(nk), 1, { name: 'neckB', pts: pts.slice(0, i + 1), n: 0 }, { name: 'neckF', pts: pts.slice(i), n: 0 });
    D.sew('Back.neck' + s, (s === 'L' ? '-' : '') + 'Hood' + s + '.neckB');
    D.sew(fe('neck', s), (s === 'L' ? '' : '-') + 'Hood' + s + '.neckF');
  }
  D.sew('HoodL.seam', 'HoodR.seam');
}

/** A straight strip bent into an arc so that its upper edge is the share k shorter: how a standing collar leans in to the neck. H = its height. */
function arc(H, k) {
  const R = H / k, to = ([x, y]) => [Math.sin(x / R) * (R - y), R - Math.cos(x / R) * (R - y)], from = (x, y) => { const q = R - y; return [Math.atan2(x, q) * R, R - Math.hypot(x, q)]; };
  const line = p => p.flatMap((b, i) => { if (!i) return [to(b)]; const a = p[i - 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .008)); return Array.from({ length: n }, (_, j) => to(mix(a, b, (j + 1) / n))); });
  return { to, from, line };
}

/** One strip round the neck: a standing band, or a band that folds over into a collar. */
function collar(D, F, o, fe, nl, g) {
  const ov = cm(o.cross || (o.buttons && !o.wrap ? o.overlap : 0)), len = nl.front * 2 + nl.back * 2, hs = cm(o.collar === 'shirt' ? 3 : o.stand ?? 4), hf = o.collar === 'shirt' ? cm(o.fall ?? 5.5) : 0, H = hs + hf, h2 = len / 2;
  const rise = x => ov ? .007 * smooth(h2 - .06, h2 - .02, x) : 0;
  const wd = y => 1 - (hf ? .02 : o.slant ? .004 : .012) * Math.min(y, hs) / hs;
  const P = (x, y, e) => {
    // follow the neckline: front centre at x = +-h2, back centre at 0
    const u = Math.abs(x) / wd(y), s = Math.sign(x) || 1, b = nl.back; let X, Y, Z;
    const zB = F.neck[2] - .058, zS = F.top(g.neckX)[1], zF = F.loop(F.m.underarm).front - .012;
    if (u < b) { const t = u / b, a = t * PI / 2; X = g.neckX * Math.sin(a); Z = lerp(zB, zS, 1 - Math.cos(a)); Y = lerp(g.yN - cm(o.neckBack ?? 2), g.yN, 1 - Math.cos(a)); }
    else { const t = clamp((u - b) / nl.front, 0, 1), a = t * PI / 2; X = g.neckX * Math.cos(a); Z = lerp(zS, zF, Math.sin(a) ** 1.2 * (g.frontDepth > .05 ? 1 : .75)); Y = lerp(g.yN, g.yN - g.frontDepth, 1 - Math.cos(a)); if (u > h2) X = h2 - u; }
    e += rise(x); const up = Math.min(y, hs), dn = Math.max(0, y - hs), n = norm([X, 0, Z - F.neck[2] - .01]), out = e + o.gap * .4 + (dn ? .009 + dn * .42 : 0);
    return [s * X + s * n[0] * out, Y + up - dn * .9 + .002, Z + n[2] * out];
  };
  const e = o.closed && !hf, bend = o.lean && !hf && arc(H, o.lean), un = f => bend ? (x, y, g) => f(...bend.from(x, y), g) : f, shape = e => bend ? e.map(([n, p]) => [n, bend.line(p)]) : e;
  const nk = [...(ov ? [['extR', [[-h2 - ov, 0], [-h2, 0]]]] : []), ['neckR', [[-h2, 0], [-nl.back, 0]]], ['backR', [[-nl.back, 0], [0, 0]]], ['backL', [[0, 0], [nl.back, 0]]], ['neckL', [[nl.back, 0], [h2, 0]]], ...(ov ? [['extL', [[h2, 0], [h2 + ov, 0]]]] : [])], top = hf ? hs : H, wt = h2 * wd(top), st = (x, y) => [x / h2, y / H], hook = o.slant && !ov && [wd(top * o.hook) * h2, top * o.hook], tip = hook && curve(hook, [lerp(hook[0], wt, .6) - .001, top * (.56 + .44 * o.hook)], [wt - .004, top * .95], [wt - .01, top]), tab = o.cross ? [[h2 + ov, 0], [h2 + ov, top * .62], ...Array.from({ length: 6 }, (_, i) => { const a = (i + 1) / 6 * PI / 2, q = top * .38; return [h2 + ov - q * (1 - Math.cos(a)), top - q * (1 - Math.sin(a))]; })] : [[h2 + ov, 0], [h2 + ov, top * .55], [h2 + ov * .7, top * .95], [wt, top]], topL = o.cross ? tab.at(-1)[0] : wt;
  D.panel('Collar', shape([...nk, ...(hook ? [['endL', [[h2, 0], hook]], ['tipL', tip], ['top', [tip.at(-1), [-tip.at(-1)[0], top]]], ['tipR', tip.map(([x, y]) => [-x, y]).reverse()], ['endR', [[-hook[0], hook[1]], [-h2, 0]]]] : [['endL', ov ? tab : [[h2, 0], [wt, top]]], ['top', [[topL, top], [-topL, top]]], ['endR', ov ? tab.map(([x, y]) => [-x, y]).reverse() : [[-wt, top], [-h2, 0]]]])]), un(P), un(st), { stiff: 4,
    ...(ov && { lift: un(rise), narrow: 1, lap: un(x => Math.abs(x) > h2 - .05 ? x > 0 ? 4 : 2 : 0) }) });
  if (o.cross) for (const y of [.004, top * .3]) D.pin('Collar', bend.to([h2 + ov - .004, y]), 'Collar', bend.to([-h2 + ov - .004, y])); // hooked: the left end covers the right
  else if (ov) { fasten(D, !o.undone, ['Collar', [h2, top * .5]], ['Collar', [-h2, top * .5]], .0052, Math.PI / 2); D.sew('Collar.extL', 'FrontL.ext'); D.sew('Collar.extR', 'FrontR.ext'); }
  if (hf) {
    const ang = 1.5, r0 = wt * 2 / ang, half = ang / 2, pt = (l, t) => [Math.sin(t * half) * (r0 + l), hs + r0 - Math.cos(t * half) * (r0 + l)];
    const pol = (x, y) => { const q = hs + r0 - y; return [Math.hypot(x, q) - r0, Math.atan2(x, q) / half]; }, row = (l, a, b) => Array.from({ length: 25 }, (_, i) => pt(l, lerp(a, b, i / 24)));
    D.panel('CollarFall', [['top', row(0, -1, 1)], ['endL', [pt(0, 1), pt(hf + .012, 1.03)]], ['edge', row(hf, 1.03, -1.03).map((p, i, a) => i && i < a.length - 1 ? p : pt(hf + .012, i ? -1.03 : 1.03))], ['endR', [pt(hf + .012, -1.03), pt(0, -1)]]],
      (x, y, g) => { const [l, t] = pol(x, y); return P(t * wt, hs + Math.max(l, 0), g); }, (x, y) => { const [l, t] = pol(x, y); return [t, 1 + l / hf]; }, { stiff: 5, label: 'Collar fall', narrow: 1 });
    D.sew('Collar.top', '-CollarFall.top', 'fold');
  }
  D.sew('Collar.backL', '-Back.neckL'); D.sew('Collar.backR', '-Back.neckR');
  D.sew('Collar.neckL', fe('neck', 'L')); D.sew('Collar.neckR', fe('neck', 'R'));
  if (o.frogs) D.button('Collar', h2 - .0015, top * .14, .017, 'frog', Math.PI / 2);
  if (e || hook) D.sew('Collar.endL', '-Collar.endR'); // a qipao's collar is hooked shut below its rounded corners
}

/** Skirt cut as sectors of a ring: total angle 0 is a tube, 2 pi a full circle. */
function skirt(D, F, o, y0, circ, pre = 'Skirt') {
  const L = cm(o.length), A = Math.max(o.turn * 2 * PI, .02), fuller = o.fuller ?? o.gather, n = o.turn > 1.05 ? 4 : 2, r0 = circ / A, half = A / n / 2, waves = o.waves ?? Math.round(clamp(6 + o.turn * 6, 6, 14));
  const C = l => circ + A * l, sin = o.slope ?? Math.min(o.turn, .5) * .9, from = o.from || 0, snugC = o.body || circ, reach = f => L * (o.hemAt ? o.hemAt(f) : 1), fr = (a, k) => k / n + a / half * .5 / n;
  for (let k = 0; k < n; k++) {
    const c = k / n, name = pre + (n === 2 ? ['Front', 'Back'][k] : ['Front', 'Left', 'Back', 'Right'][k]);
    const P = (r, a) => [Math.sin(a) * r, -Math.cos(a) * r + r0];
    const pol = (x, y) => { const q = r0 - y, r = Math.hypot(x, q); return [r - r0, Math.atan2(x, q)]; };
    const place = (x, y, g) => {
      const [l, a] = pol(x, y), f = c + a / half * .5 / n, far = l + from; let Y = y0 - far * Math.sqrt(1 - sin * sin), spill = 0; if (Y < .014) { spill = .014 - Y; Y = .014; }
      const base = F.loop(Math.max(Y, F.m.hips.y - .02)), minL = Math.max(base.len, y0 - Y > .25 ? F.m.hips.c + .02 : 0), R0 = minL / (2 * PI);
      const R = Math.max(o.gap + g + Math.max(0, (F.m.hips.c / (2 * PI) + .01 - R0) * smooth(0, .2, far)), far * sin * (o.gather ? smooth(0, .16, far) : 1) - (R0 - snugC / (2 * PI)) * .6 + o.gap + g) + spill, ex = C(l) / (2 * PI * (R0 + R));
      const amp = ex > 1 ? (R0 + R) / waves * Math.sqrt(2 * (ex * ex - 1)) : 0;
      const [X, Z] = base.at(f, R + Math.min(amp, .12) * (1 + Math.cos(f * 2 * PI * waves)));
      return [X, Y, Z];
    };
    const arc = (r, a, b) => { const p = [], N = Math.max(2, Math.ceil(Math.abs(b - a) * r / .02)); for (let i = 0; i <= N; i++) p.push(P(r, lerp(a, b, i / N))); return p; };
    const hem = o.hemAt ? Array.from({ length: 121 }, (_, i) => { const a = lerp(-half, half, i / 120); return P(r0 + reach(fr(a, k)), a); }) : arc(r0 + L, -half, half);
    D.panel(name, [['hem', hem], ['b', [hem.at(-1), P(r0, half)]], ['waist', arc(r0, half, -half)], ['a', [P(r0, -half), hem[0]]]], place,
      (x, y) => { const [l, a] = pol(x, y); return [a / half, 1 - l / L]; }, { label: 'Skirt ' + name.slice(pre.length).toLowerCase(), gather: fuller > 1.05 && ((x, y) => { const [l, a] = pol(x, y); return [(k * 2 * half + a) * r0, Math.max(0, l), 9, fuller - 1]; }) });
  }
  const N = D.panels.slice(-n).map(p => p.name);
  for (let k = 0; k < n; k++) D.sew(N[k] + '.b', '-' + N[(k + 1) % n] + '.a');
  return N;
}

/** Gathered tiers, each fuller than the one it hangs from. */
function tiers(D, F, o, y0, circ) {
  const K = o.tiers, l = o.length / K; let C = circ * o.gather, first;
  for (let k = 0; k < K; k++) {
    const N = skirt(D, F, { gap: o.gap, length: l, turn: .1, slope: o.slope ?? .34, from: cm(l) * k, body: circ, waves: 12 + k * 5, fuller: o.gather }, y0, C, 'Tier' + (k + 1)); if (k) for (const f of ['Front', 'Back']) D.sew(`Tier${k}${f}.hem`, `-Tier${k + 1}${f}.waist`); else first = N; C = (C + .1 * 2 * PI * cm(l)) * o.gather;
  }
  return first;
}
/** How far the hem hangs at each point round the body (0 front, .25 left, .5 back), as a share of the length. */
const HEMS = {
  train: o => f => 1 + (o.train / 100) * Math.max(0, -Math.cos(f * 2 * PI)) ** 1.6, dip: o => f => 1 - (o.dip / 100) * (1 + Math.cos(f * 2 * PI)) / 2,
  points: o => f => { const a = (f * 2 * PI + PI / 4) % (PI / 2), m = Math.min(1.42, 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)))); return 1 + (m - 1) * o.points / 100 * 1.5; },
  ragged: o => f => { const u = (((f % 1) + 1) % 1) * 26, i = Math.floor(u), r = k => { const q = Math.sin((k % 26) * 91.7 + 4) * 437.5; return q - Math.floor(q); }; return 1 - (o.ragged / 100) * lerp(r(i), r(i + 1), u - i); },
};
const hemAt = o => { const k = Object.keys(HEMS).find(k => o[k]); return k && HEMS[k](o); };

/**
 * One pleat of each kind, seen from the hem. parts: the faces between folds, as shares of its cloth. out: whether each
 * face starts at the outer (1) or the inner (0) level. open: width left at the hem, as a share of the cloth. repeat: prints per pleat.
 */
const FOLDS = {
  knife: { parts: [2, 1], out: [0, 1], open: .8, repeat: 1 }, // a broad face and the return under it
  box: { parts: [3, 1, 2, 1], out: [1, 1, 0, 0], open: .8, repeat: 2 }, // a raised panel with a sunken one beside it
  inverted: { parts: [4, 2, 1, 2], out: [1, 1, 0, 0], open: .62, repeat: 2 }, // broad panels whose edges nearly meet over a deep fold
  accordion: { parts: [1, 1], out: [0, 1], open: .62, repeat: .5 }, // even zigzag that stands on its edges
};

/**
 * Pressed pleats: a strip that widens towards the hem, folded into the faces of
 * its kind. The fold lines are mesh edges and keep their angle.
 */
function pleated(D, F, o, y0, circ) {
  const L = cm(o.length), n = o.pleats, W0 = circ * 1.1, W1 = circ * o.fullness, A = Math.max((W1 - W0) / L, .02), r0 = W0 / A, half = A / 4;
  const { parts, out, open, repeat } = FOLDS[o.fold], m = parts.length, unit = parts.reduce((s, p) => s + p), part = parts.map(p => p / unit), at = part.map((_, j) => part.slice(0, j).reduce((s, p) => s + p, 0)), slant = part.map((_, j) => out[j] !== out[(j + 1) % m]);
  const face = t => { let j = m - 1; while (j && t < at[j]) j--; return j; };
  const P = (r, a) => [Math.sin(a) * r, -Math.cos(a) * r + r0], pol = (x, y) => { const q = r0 - y; return [Math.hypot(x, q) - r0, Math.atan2(x, q)]; };
  const cut = l => {
    const w = (W0 + A * l) / n, sp = w * lerp(circ / W0, open, smooth(0, .2, l)), wide = d => part.map((p, j) => slant[j] ? Math.sqrt(p * p * w * w - d * d) : p * w), g = d => wide(d).reduce((s, x) => s + x);
    let a = 0, b = w * Math.min(...part.filter((_, j) => slant[j])); for (let i = 0; i < 24; i++) { const c = (a + b) / 2; g(c) > sp ? a = c : b = c; }
    const tilt = j => slant[j] ? Math.asin(Math.min(1, a / part[j] / w)) : 0; // every fold of a pleat has the same angle
    return { sp: g(a), d: a, wide: wide(a), fold: PI - tilt(0) - tilt(1) };
  };
  const c = Math.max(1, Math.round(W1 / n / unit / D.h)), cols = c * unit * n / 2, rows = Math.max(3, Math.round(L / D.h));
  for (let k = 0; k < 2; k++) {
    const pos = a => (a / half + 1 + 2 * k) * n / 4;
    const place = (x, y, g) => {
      const [l, a] = pol(x, y), s = pos(a), i = Math.floor(s + 1e-6), t = Math.max(0, s - i), { sp, d, wide } = cut(Math.max(l, 0));
      const j = face(t), e = (t - at[j]) / part[j], h = d * lerp(out[j], out[(j + 1) % m], e); let u = e * wide[j]; for (let q = 0; q < j; q++) u += wide[q];
      let R = 0, Y = y0 - l; const B = F.loop(Math.max(Y, F.m.hips.y - .02)), R0 = B.len / (2 * PI);
      R = Math.max(o.gap + g, sp * n / (2 * PI) - R0 + g);
      const [X, Z] = B.at((i + u / sp) / n - .25, R + h); return [X, Y + l * .02, Z];
    };
    const row = (r, dir) => Array.from({ length: cols + 1 }, (_, i) => P(r, lerp(-half, half, dir > 0 ? i / cols : 1 - i / cols)));
    D.panel(['SkirtFront', 'SkirtBack'][k], [['hem', row(r0 + L, 1)], ['b', [P(r0 + L, half), P(r0, half)]], ['waist', row(r0, -1)], ['a', [P(r0, -half), P(r0 + L, -half)]]], place, (x, y) => { const [l, a] = pol(x, y); return [a / half, 1 - l / L]; }, {
      label: k ? 'Skirt back' : 'Skirt front',
      tex: (x, y) => { const [l, a] = pol(x, y); return [pos(a) * PLEAT * repeat, -l]; },
      grid() { const q = []; for (let j = 1; j < rows; j++) for (let i = 1; i < cols; i++) q.push(P(r0 + L * (1 - j / rows), lerp(-half, half, i / cols))); return q; },
      stiff: 14, pleat: {
        line(x, y) { const s = pos(pol(x, y)[1]) + 1e-3, i = Math.floor(s), j = at.findIndex(q => Math.abs(s - i - q - 1e-3) < 2e-3); return j < 0 ? -1 : i * m + j; },
        facet(x, y) { const s = pos(pol(x, y)[1]), i = Math.floor(s); return i * m + face(s - i); },
        fold: (x, y) => cut(Math.max(pol(x, y)[0], 0)).fold,
      },
    });
    const E = D.panels.at(-1).edges; E[0].exact = E[2].exact = cols; E[1].exact = E[3].exact = rows;
  }
  D.sew('SkirtFront.b', '-SkirtBack.a', 'join'); D.sew('SkirtBack.b', '-SkirtFront.a', 'join');
  return ['SkirtFront', 'SkirtBack'];
}
/** Prints repeat once per knife pleat of this width, so checks line up with the folds. */
export const PLEAT = .09;

/** Waistband: a smooth stiff strip over the top edge, closed with a button. */
function band(D, F, o, y) {
  const H = cm(o.band); if (!H) return;
  const C = Math.max(F.circ(y), F.circ(y + H)) + .02, w = C / 2, fly = o.riseAt !== undefined, at = fly ? -.022 / C : .25, y0 = y - .006; // trousers close in the middle, above the front seam; skirts at the side
  D.panel('Band', [['low', [[-w, 0], [w, 0]]], ['b', [[w, 0], [w, H]]], ['top', [[w, H], [-w, H]]], ['a', [[-w, H], [-w, 0]]]],
    (x, v, g) => { const L = F.loop(y0 + v), [X, Z] = L.at(x / C + .5 + at, Math.max(.003, (C - L.len) / (2 * PI) * .5) + .005 + g); return [X, y0 + v, Z]; }, (x, v) => [x / w, v / H], { stiff: 4, trim: 1, label: 'Waistband' });
  D.sew('Band.b', '-Band.a', 'join');
  if (!o.tight && !o.cuff && !o.ties) D.button('Band', -w + .022, H / 2, .009); // not on elastic waists, nor on hakama, which tie
}

function trousers(D, F, o) {
  const { m } = F, yw = waistAt(o, m.waist.y, m.hips.y), yh = Math.max(m.hips.y, m.crotch + .055), yc = m.crotch - .008 - cm(o.dropCrotch || 0);
  const T = o.tight || 1, pad = o.tight ? 0 : .008, e = cm(o.ease), hw = (F.circ(yh) * T + e) / 4, full = o.drawn = Math.max(0, e - .09) * .85, ww = (F.circ(yw) + .008 + full) / 4, thigh = F.thigh * T + e * .55 + pad * 1.5, ext = Math.max(thigh - hw * 2, .07);
  const rest = !o.cuff && cm(o.hem) < .42 ? .045 : 0, y0 = rest ? Math.max(yw - cm(o.length), rest - .13) : Math.max(yw - cm(o.length), .012), lc = y => (F.leg(y)?.len ?? .22) * T + pad, cuffAt = rest || Math.max(y0, cm(o.cuff || 0) + .068), piled = y0 < cuffAt, close = (o.close || 0) * clamp((.42 - cm(o.hem)) / .06, 0, 1); // narrow legs that are too long pile up on the foot; close: how far a narrow leg follows the knee and calf instead of running straight to the hem
  for (const [bk, f] of [['Front', 1], ['Back', -1]]) {
    const ex = ext * (f > 0 ? .32 : .68), xc = (hw - ex) / 2, wT = hw + ex, kneeY = F.body.joint('lowerleg01.L')[1];
    // crease line runs straight down from xc
    const wid = y => {
      if (y >= yc) return wT;
      const need = lc(y) / 2 * (f > 0 ? .97 : 1.03), t = (yc - y) / Math.max(yc - y0, .1), hemW = cm(o.hem) / 2;
      const straight = lerp(wT, Math.max(hemW, lc(Math.max(y0, .1)) / 2), o.flareFrom === 'knee' ? (y > kneeY ? smooth(0, 1, (yc - y) / (yc - kneeY)) * .0 : smooth(0, 1, (kneeY - y) / (kneeY - y0))) : t);
      const slim = o.flareFrom === 'knee' ? lerp(need + e * .18, straight, smooth(kneeY + .06, y0, y)) : lerp(straight, Math.min(straight, need + e * .3), close * smooth(yc, yc - .08, y) * smooth(y0, y0 + .12, y));
      return Math.max(slim, need);
    };
    const xo = y => xc + wid(y) / 2, xi = y => xc - wid(y) / 2;
    // above the hip the side follows the body, or what is spare there stands out in a point; very full trousers are gathered into the band
    const top = y => y > yh ? lerp(F.circ(y) * T + e, F.circ(y) + .008 + full, smooth(yh, yw, y)) / 4 : lerp(xo(yc), hw, smooth(yc, yh, y));
    for (const s of ['L', 'R']) {
      const sg = s === 'L' ? 1 : -1, M = sg > 0 ? p => p : p => p.map(([x, y]) => [-x, y]);
      const place = (px, y, g) => {
        const x = px * sg, G = o.gap + g;
        const legAt = () => {
          const Y = Math.min(y, yc), y1 = piled && y < yc ? lerp(cuffAt, yc, (y - y0) / (yc - y0)) : y, L = F.leg(Math.min(y1, yc)), u = clamp((x - xi(Y)) / wid(Y), 0, 1), c = wid(Y) * 2, r = Math.max(G, (c - L.len) / (2 * PI) + g), a = -PI / 2 + PI * u;
          const R = L.radius(f > 0 ? a : PI - a) + r; return [L.cx + Math.sin(a) * R, y1, L.cz + f * Math.cos(a) * R];
        };
        const hipAt = () => { const w = top(y), c = w * 4, fr = x / w * .25, L = F.loop(y), r = G + Math.max(0, (c - L.len) / (2 * PI)), [X, Z] = L.at(f > 0 ? fr : .5 - fr, r); return [X, y, Z]; };
        const k = smooth(yc - .005, yc + .07, y); let p = k <= 0 ? legAt() : k >= 1 ? hipAt() : mix(legAt(), hipAt(), k);
        return [p[0] * sg, p[1], p[2]];
      };
      const crotch = curve([-ex, yc], [-ex * .45, yc + .012], [-.002, yc + (f > 0 ? .055 : .07)], [0, yc + .11]).concat([[0, yw]]);
      const N = 10, seg = (fn, a, b) => Array.from({ length: N + 1 }, (_, i) => { const y = lerp(a, b, i / N); return [fn(y), y]; });
      const out = seg(xo, y0, yc).concat(seg(top, yc, yw).slice(1)), inn = seg(xi, yc, y0);
      inn[0] = [-ex, yc];
      D.panel(bk + s, [['hem', M([[xi(y0), y0], [xo(y0), y0]])], ['side', M(out)], ['waist', M([[ww, yw], [0, yw]])], ['centre', M(crotch.slice().reverse())], ['in', M(inn)]], place,
        (x, y) => [y > yc ? (x *= sg, x < 0 ? (x + ex) / wT * 2 - 1 : lerp(ex / wT * 2 - 1, 1, x / top(y))) : (x * sg - xi(y)) / wid(y) * 2 - 1, y > yc ? 1 + (y - yc) / (yw - yc) : (y - y0) / (yc - y0)], { label: `${bk} ${s === 'L' ? 'left' : 'right'}` });
    }
    D.sew(bk + 'L.centre', bk + 'R.centre');
  }
  for (const s of ['L', 'R']) { D.sew('Front' + s + '.side', 'Back' + s + '.side'); D.sew('Front' + s + '.in', 'Back' + s + '.in'); }
  if (o.cuff) for (const s of ['L', 'R']) {
    const sg = s === 'L' ? 1 : -1, H = cm(o.cuff), yk = cuffAt, C = lc(yk) + .004, n = 'LegCuff' + s;
    D.panel(n, [['low', [[0, 0], [C, 0]]], ['b', [[C, 0], [C, H]]], ['topB', [[C, H], [C / 2, H]]], ['topF', [[C / 2, H], [0, H]]], ['a', [[0, H], [0, 0]]]], (x, v, g) => { const L = F.leg(yk - H + v), a = -PI / 2 + x / C * 2 * PI, r = L.radius(a) + o.gap + g; return [sg * (L.cx + Math.sin(a) * r), yk - H + v, L.cz + Math.cos(a) * r]; }, (x, v) => [x / C, v / H], { rib: true, label: s === 'L' ? 'Left ankle cuff' : 'Right ankle cuff' });
    D.sew(n + '.b', '-' + n + '.a'); D.sew('Front' + s + '.hem', '-' + n + '.topF'); D.sew('Back' + s + '.hem', n + '.topB');
  }
  return ['FrontL.waist', 'FrontR.waist', 'BackL.waist', 'BackR.waist'];
}

/** Cloak or cape: a ring sector hung from the neck. */
function cloak(D, F, o) {
  const L = cm(o.length), A = o.turn * 2 * PI, back = !!o.behind, r0 = back ? Math.max(.16, .34 / A) : Math.max((F.m.neck.c + .05) / A, .05), half = A / 2;
  const c = F.neck, slope = back ? 1.25 : .75, base = F.hps + .012, waves = back ? 5 : 9;
  const P = (r, a) => [Math.sin(a) * r, -Math.cos(a) * r + r0], pol = (x, y) => { const q = r0 - y; return [Math.hypot(x, q) - r0, Math.atan2(x, q)]; };
  const place = (x, y, g) => {
    const [l, a] = pol(x, y);
    if (back) {
      const u = a / half, X0 = u * F.S[0] * .98, [ty, tz] = F.top(X0), over = smooth(0, .05, l), Y = Math.min(ty + .012, F.hps + .01) - Math.max(0, l - .035) * .985;
      const bz = F.loop(clamp(Y, F.m.crotch, F.m.underarm)).back - .03, w = 1 + l * (A / .34 * .34 - .1) * .55, dz = .02 * l * 6 * Math.cos(u * PI * waves);
      return [X0 * Math.min(w, 2.1), Y + g, lerp(tz + .01, bz - l * .16 + dz, over) - g];
    }
    const f = PI + a / half * PI * .94, circ = A * (r0 + l), R = F.neckR + .02 + l * Math.cos(slope), Y = base - .015 * (1 + Math.cos(f)) - l * Math.sin(slope);
    const ex = circ / (2 * PI * R * .94), amp = ex > 1 ? R / waves * Math.sqrt(2 * (ex * ex - 1)) : 0, q = R + g + Math.min(amp, .1) * (1 + Math.cos(a / half * PI * waves));
    return [Math.sin(f) * q, Y + g + .03 * smooth(0, .12, l), c[2] - .005 + Math.cos(f) * q];
  };
  const arc = (r, a, b) => { const p = [], N = Math.max(2, Math.ceil(Math.abs(b - a) * r / .02)); for (let i = 0; i <= N; i++) p.push(P(r, lerp(a, b, i / N))); return p; };
  const H = hemAt(o), hem = H ? Array.from({ length: 121 }, (_, i) => { const a = lerp(-half, half, i / 120); return P(r0 + L * H(i / 121), a); }) : arc(r0 + L, -half, half);
  D.panel('Cape', [['hem', hem], ['b', [hem.at(-1), P(r0, half)]], ['neck', arc(r0, half, -half)], ['a', [P(r0, -half), hem[0]]]], place, (x, y) => { const [l, a] = pol(x, y); return [a / half, 1 - l / L]; });
}

function belt(D, F, o) {
  const y = o.level ?? F.m.waist.y + cm(o.at || 0), H = cm(o.width), C = F.circ(y) + cm(o.ease), w = C / 2;
  D.panel('Belt', [['low', [[-w, -H / 2], [w, -H / 2]]], ['b', [[w, -H / 2], [w, H / 2]]], ['top', [[w, H / 2], [-w, H / 2]]], ['a', [[-w, H / 2], [-w, -H / 2]]]],
    (x, v, g) => F.wrap(y + v, x / C, C, o.gap + g), (x, v) => [x / w, v / H], { stiff: 3 });
  D.sew('Belt.b', '-Belt.a');
}

const R = (key, label, min, max, step, unit = 'cm') => ({ key, label, min, max, step, unit });
const FITS = R('ease', 'Ease', 0, 50, 1), UNDONE = R('undone', 'Buttons undone', 0, 16, 1, '');
const KNOBS = R('undone', 'Buttons undone', 0, 8, 1, ''), KNITTED = { open: true, buttons: true, undone: 0, overlap: 1.5, rib: true, band: 3, button: .9 }; // cardigans: a ribbed band, band cm wide, runs along every free edge of the fronts; ribs: cm from one rib to the next
const BUTTONED = { undone: 0, open: true, buttons: true, overlap: 1.7 };

/**
 * slot: which picker it lives in. layer: inner garments have lower numbers.
 * params: the sliders; def: their starting values and fixed cutting choices.
 */
export const GARMENTS = {
  tee: { name: 'T-shirt', slot: 'top', layer: 2, fabric: 'jersey', params: [R('length', 'Length', 40, 95, 1), FITS, R('sleeve', 'Sleeve', 8, 62, 1), R('neck', 'Neckline', 5, 20, 1)],
    def: { length: 60, ease: 12, sleeve: 20, neck: 9, neckWide: 3.2, sleeveEase: 7, shoulder: .5, cap: .95 } },
  tank: { name: 'Tank', slot: 'top', layer: 2, fabric: 'jersey', params: [R('length', 'Length', 34, 90, 1), FITS, R('neck', 'Neckline', 8, 24, 1)],
    def: { length: 58, ease: 3, sleeve: 0, neck: 15, neckBack: 9, neckWide: 4.2, shoulder: -3, shape: .8, drop: 3 } },
  shirt: { name: 'Button-up shirt', slot: 'top', layer: 2, fabric: 'cotton', params: [R('length', 'Length', 45, 100, 1), FITS, UNDONE, R('sleeve', 'Sleeve', 14, 64, 1), R('fall', 'Collar', 4, 9, .5)],
    def: { ...BUTTONED, length: 65, ease: 20, sleeve: 59, cuff: 6, neck: 7, neckWide: .4, neckBack: 1.2, sleeveEase: 6, shoulder: 1, collar: 'shirt', fall: 5.5, tail: 6, undone: 1, pockets: 1 } },
  flannel: { name: 'Flannel shirt', slot: 'top', layer: 2, fabric: 'flannel', params: [R('length', 'Length', 50, 100, 1), FITS, UNDONE, R('sleeve', 'Sleeve', 14, 66, 1), R('fall', 'Collar', 4, 9, .5)],
    def: { ...BUTTONED, length: 68, ease: 28, sleeve: 60, cuff: 6.5, neck: 7.5, neckWide: .8, neckBack: 1.2, sleeveEase: 10, shoulder: 2.5, collar: 'shirt', fall: 6, tail: 7, undone: 2, pockets: 2 } },
  fitted: { name: 'Fitted shirt', slot: 'top', layer: 2, fabric: 'cotton', params: [R('length', 'Length', 45, 85, 1), R('ease', 'Ease', 2, 24, 1), UNDONE, R('sleeve', 'Sleeve', 14, 64, 1), R('fall', 'Collar', 4, 9, .5)],
    def: { ...BUTTONED, length: 60, ease: 6, shape: .9, sleeve: 58, cuff: 7, neck: 7, neckWide: .4, neckBack: 1.2, sleeveEase: 4, shoulder: 0, cap: .85, collar: 'shirt', fall: 6, tail: 5, undone: 2 } },
  camp: { name: 'Camp shirt', slot: 'top', layer: 2, fabric: 'linen', params: [R('length', 'Length', 45, 90, 1), FITS, UNDONE, R('sleeve', 'Sleeve', 10, 40, 1), R('lapel', 'Collar width', 4, 9, .5)],
    def: { ...BUTTONED, overlap: 0, wrap: 1.7, wrapAt: 17, lapel: 6, length: 59, ease: 24, sleeve: 23, neckWide: 1, neckBack: -1.6, neckFall: 1, sleeveEase: 14, shoulder: 2, pockets: 1 } },
  grandad: { name: 'Band-collar shirt', slot: 'top', layer: 2, fabric: 'linen', params: [R('length', 'Length', 45, 105, 1), FITS, UNDONE, R('sleeve', 'Sleeve', 14, 64, 1), R('stand', 'Collar', 2, 5, .5)],
    def: { ...BUTTONED, length: 68, ease: 24, sleeve: 59, cuff: 5, neck: 7, neckWide: .6, neckBack: 1.2, sleeveEase: 9, shoulder: 1.5, collar: 'band', stand: 3, tail: 7, undone: 2 } },
  shirtdress: { name: 'Shirt dress', slot: 'top', layer: 2, fabric: 'cotton', dress: true, params: [R('length', 'Length', 75, 135, 1), FITS, UNDONE, R('flare', 'Flare', 0, 100, 5), R('sleeve', 'Sleeve', 10, 64, 1)],
    def: { ...BUTTONED, length: 104, ease: 12, shape: .8, flare: 40, sleeve: 26, neck: 7, neckWide: .5, neckBack: 1.2, sleeveEase: 9, shoulder: .5, collar: 'shirt', fall: 5.5, tail: 6, undone: 2 } },
  sweater: { name: 'Sweater', slot: 'top', layer: 2, fabric: 'wool', params: [R('length', 'Length', 40, 95, 1), FITS, R('sleeve', 'Sleeve', 20, 66, 1), R('stand', 'Neck height', 2, 16, 1)],
    def: { length: 58, ease: 20, sleeve: 61, hemRib: 6, blouse: 5, neck: 5.5, neckWide: .8, neckBack: 1, sleeveEase: 14, shoulder: 2, rib: true, collar: 'band', stand: 4, closed: true } },
  hoodie: { name: 'Hoodie', slot: 'top', layer: 2, fabric: 'fleece', params: [R('length', 'Length', 45, 95, 1), FITS, R('sleeve', 'Sleeve', 20, 66, 1)],
    def: { length: 61, ease: 24, sleeve: 62, hemRib: 6.5, blouse: 6, neck: 8, neckWide: 2, neckBack: 1.5, sleeveEase: 15, shoulder: 2.5, rib: true, hood: true } },
  blouse: { name: 'Poet blouse', slot: 'top', layer: 2, fabric: 'cotton', params: [R('length', 'Length', 45, 95, 1), FITS, R('sleeveFlare', 'Sleeve width', 0, 60, 2), R('puff', 'Gathered head', 1.02, 1.7, .04, 'x')],
    def: { length: 66, ease: 24, sleeve: 60, sleeveFlare: 30, puff: 1.35, cuff: 6, neck: 13, neckWide: 1.6, neckBack: 1, shoulder: -.5, vneck: true } },
  gi: { name: 'Wrap jacket', slot: 'top', layer: 2, loose: 1, fabric: 'denim', params: [R('length', 'Length', 50, 95, 1), FITS, R('sleeve', 'Sleeve', 8, 66, 1), R('sleeveFlare', 'Sleeve width', 0, 50, 2)],
    def: { length: 74, ease: 24, sleeve: 48, sleeveEase: 14, sleeveFlare: 6, neckWide: 1.4, neckBack: 1, shoulder: 3, open: true, wrap: 13, edging: 4, slit: 14 } },
  slip: { name: 'Slip dress', slot: 'top', layer: 2, fabric: 'silk', dress: true, params: [R('length', 'Length', 70, 145, 1), FITS, R('flare', 'Flare', 0, 160, 2), R('neck', 'Neckline', 10, 26, 1)],
    def: { length: 104, ease: 3, flare: 46, sleeve: 0, neck: 17, neckBack: 16, neckWide: 4.4, shoulder: -4.4, shape: .75, vneck: true } },
  dress: { name: 'Circle dress', slot: 'top', layer: 2, fabric: 'cotton', dress: true, params: [R('skirt', 'Skirt', 25, 115, 1), R('turn', 'Fullness', .2, 1.5, .05, 'circle'), R('sleeve', 'Sleeve', 0, 60, 1), R('neck', 'Neckline', 6, 20, 1)],
    def: { ease: 3, shape: 1, waistSeam: true, skirt: 58, turn: .85, sleeve: 14, neck: 11, neckWide: 1.6, sleeveEase: 6, shoulder: -.5, square: true } },
  empire: { name: 'Empire gown', slot: 'top', layer: 2, fabric: 'cotton', dress: true, params: [R('skirt', 'Skirt', 60, 125, 1), R('gather', 'Gathers', 1, 2.4, .1, 'x'), R('sleeve', 'Sleeve', 8, 60, 1), R('neck', 'Neckline', 8, 20, 1)],
    def: { ease: 3, shape: 1, waistSeam: true, rise: 11, skirt: 111, turn: .16, gather: 1.6, sleeve: 12, puff: 1.4, cuff: 2, neck: 14, neckWide: 4, neckBack: 6, sleeveEase: 6, shoulder: -1.5, square: true } },
  gown: { name: 'Gown with train', slot: 'top', layer: 2, fabric: 'taffeta', dress: true, params: [R('skirt', 'Skirt', 80, 108, 1), R('turn', 'Fullness', .3, 1.2, .05, 'circle'), R('train', 'Train', 0, 90, 5, '%'), R('neck', 'Neckline', 8, 22, 1)],
    def: { ease: 1, shape: 1, waistSeam: true, skirt: 98, turn: .9, gather: 1.7, train: 55, sleeve: 0, neck: 13, neckBack: 12, neckWide: 3.6, shoulder: -2.2, drop: 4, square: true } },
  tiered: { name: 'Smock dress', slot: 'top', layer: 2, fabric: 'cotton', dress: true, params: [R('skirt', 'Skirt', 30, 110, 1), R('gather', 'Gathers', 1.1, 2.4, .1, 'x'), R('sleeve', 'Sleeve', 0, 60, 1)],
    def: { ease: 12, shape: .4, waistSeam: true, rise: 10, skirt: 72, turn: .12, gather: 1.7, sleeve: 26, puff: 1.4, cuff: 3, sleeveFlare: 10, neck: 8, neckWide: 1.8, neckBack: 2, shoulder: -.5 } },
  mermaid: { name: 'Mermaid gown', slot: 'top', layer: 2, fabric: 'taffeta', dress: true, params: [FITS, R('rise', 'Flare height', -58, -20, 1), R('skirt', 'Flare length', 20, 70, 1), R('turn', 'Fullness', .3, 1.5, .05, 'circle')],
    def: { ease: 3, shape: 1, taper: .1, waistSeam: true, rise: -44, skirt: 58, turn: .7, sleeve: 0, neck: 14, neckBack: 16, neckWide: 4.4, shoulder: -4.2, vneck: true } },
  qipao: { name: 'Qipao', slot: 'top', layer: 2, fabric: 'brocade', dress: true, params: [R('length', 'Length', 75, 136, 1), FITS, R('slit', 'Side slit', 0, 70, 1), R('sleeve', 'Sleeve', 8, 60, 1), R('stand', 'Collar', 2.5, 7, .5)],
    def: { length: 112, ease: 6, shape: 1, taper: .13, tail: 1.5, slit: 32, sleeve: 11, sleeveEase: 4, neck: 6, neckWide: 0, neckBack: 1, shoulder: -.5, collar: 'band', stand: 5.5, slant: .6, flapEnd: .25, hook: .5, frogs: true, piping: 3.5 } },
  // references: qipaos made in Hong Kong in the 1950s and 60s (V&A, collections.vam.ac.uk/item/O86142 and O1287393), and a 1986 press photo of the school uniform
  schoolqipao: { name: 'School qipao', slot: 'top', layer: 2, fabric: 'cotton', dress: true, params: [R('length', 'Length', 75, 125, 1), FITS, R('slit', 'Side slit', 0, 40, 1), R('sleeve', 'Sleeve', 8, 60, 1), R('stand', 'Collar', 2.5, 6, .5)],
    def: { length: 94, ease: 14, shape: .45, taper: .05, slit: 14, sleeve: 21, sleeveEase: 7, neck: 8.8, neckWide: -.7, neckBack: .4, neckLow: 1.4, neckFall: 1, shoulder: 0, collar: 'band', stand: 4, slant: .25, flapEnd: .45, cross: .5, lean: .18, pressed: true } },
  wrapdress: { name: 'Wrap dress', slot: 'top', layer: 2, fabric: 'jersey', dress: true, params: [R('length', 'Length', 80, 140, 1), FITS, R('flare', 'Flare', 0, 160, 5), R('sleeve', 'Sleeve', 8, 66, 1)],
    def: { length: 108, ease: 5, shape: 1, flare: 60, sleeve: 40, sleeveEase: 6, neckWide: 2.2, neckBack: 1.5, shoulder: 0, open: true, across: .85, wrap: 15 } },
  robe: { name: 'Robe', slot: 'top', layer: 2, fabric: 'linen', dress: true, params: [R('length', 'Length', 80, 150, 1), FITS, R('sleeve', 'Sleeve', 25, 70, 1), R('sleeveFlare', 'Sleeve width', 0, 90, 2)],
    def: { length: 128, ease: 26, flare: 50, sleeve: 58, sleeveFlare: 56, sleeveEase: 8, neckWide: 1.5, neckBack: 1, shoulder: 3, open: true, across: .9, wrap: 18 } },
  kimono: { name: 'Kimono', slot: 'top', layer: 2, fabric: 'brocade', dress: true, params: [R('length', 'Length', 90, 140, 1), FITS, R('sleeve', 'Sleeve', 30, 64, 1), R('sleeveFlare', 'Sleeve depth', 10, 110, 5)],
    def: { length: 132, ease: 16, shape: .6, sleeve: 50, sleeveFlare: 60, sleeveEase: 8, neckWide: 1.8, neckBack: 2.5, shoulder: 5, open: true, across: .9, wrap: 20, edging: 5.5 } },
  hanfu: { name: 'Hanfu robe', slot: 'top', layer: 2, fabric: 'silk', dress: true, params: [R('length', 'Length', 90, 142, 1), FITS, R('sleeveFlare', 'Sleeve depth', 20, 140, 5), R('flare', 'Flare', 0, 160, 5)],
    def: { length: 134, ease: 18, shape: .5, flare: 70, sleeve: 66, sleeveFlare: 95, sleeveEase: 8, neckWide: 1.6, neckBack: 1.5, shoulder: 3, open: true, across: .9, wrap: 20, edging: 5 } },
  kurta: { name: 'Kurta', slot: 'top', layer: 2, loose: 1, fabric: 'linen', params: [R('length', 'Length', 70, 130, 1), FITS, R('slit', 'Side slit', 0, 60, 1), R('sleeve', 'Sleeve', 8, 66, 1)],
    def: { length: 96, ease: 16, shape: .5, flare: 8, slit: 34, sleeve: 54, sleeveEase: 9, neck: 7, neckWide: .5, neckBack: 1, shoulder: 1, collar: 'band', stand: 3 } },
  chiton: { name: 'Chiton', slot: 'top', layer: 2, block: 'flat', fabric: 'linen', dress: true, params: [R('length', 'Length', 80, 140, 1), R('width', 'Half width', 35, 80, 1), R('pin', 'Pinned out to', 10, 40, 1)],
    def: { length: 134, width: 56, pin: 21, neck: 13, neckBack: 5, neckWide: 9.5, arm: 30, sides: true } },
  kaftan: { name: 'Kaftan', slot: 'top', layer: 2, block: 'flat', fabric: 'silk', dress: true, params: [R('length', 'Length', 80, 140, 1), R('width', 'Half width', 40, 80, 1), R('flare', 'Flare', 0, 40, 1)],
    def: { length: 132, width: 62, neck: 17, neckBack: 1.5, neckWide: 7.5, arm: 34, sides: true, flare: 0 } },

  trousers: { name: 'Trousers', slot: 'bottom', layer: 1, fabric: 'cotton', params: [R('length', 'Length', 30, 110, 1), R('ease', 'Ease', 0, 30, 1), R('hem', 'Hem', 18, 70, 1), R('riseAt', 'Rise', .2, 1, .05, '')],
    def: { length: 100, ease: 9, hem: 36, riseAt: .85, band: 3.8 } },
  jeans: { name: 'Slim jeans', slot: 'bottom', layer: 1, fabric: 'denim', params: [R('length', 'Length', 40, 110, 1), R('ease', 'Ease', 0, 16, 1), R('hem', 'Hem', 18, 60, 1), R('riseAt', 'Rise', .2, 1, .05, '')],
    def: { length: 95, ease: 3, hem: 31, close: .8, riseAt: .6, band: 3.8 } },
  wide: { name: 'Wide-leg', slot: 'bottom', layer: 1, fabric: 'linen', params: [R('length', 'Length', 40, 112, 1), R('ease', 'Ease', 4, 40, 1), R('hem', 'Hem', 40, 130, 1)],
    def: { length: 103, ease: 5, hem: 78, riseAt: 1, band: 3.8 } },
  shorts: { name: 'Shorts', slot: 'bottom', layer: 1, fabric: 'cotton', params: [R('length', 'Length', 26, 60, 1), R('ease', 'Ease', 2, 30, 1), R('hem', 'Hem', 48, 90, 1)],
    def: { length: 40, ease: 5, hem: 64, riseAt: .85, band: 3.8 } },
  leggings: { name: 'Leggings', slot: 'bottom', layer: 1, fabric: 'lycra', params: [R('length', 'Length', 30, 108, 1), R('riseAt', 'Rise', .2, 1, .05, '')], def: { length: 95, ease: 0, tight: .93, hem: 16, riseAt: .95, band: 4 } },
  joggers: { name: 'Joggers', slot: 'bottom', layer: 1, fabric: 'fleece', params: [R('length', 'Length', 60, 106, 1), R('ease', 'Ease', 4, 30, 1), R('hem', 'Leg width', 26, 60, 1)], def: { length: 95, ease: 14, hem: 40, cuff: 6, riseAt: .8, band: 5 } },
  harem: { name: 'Harem trousers', slot: 'bottom', layer: 1, fabric: 'cotton', params: [R('length', 'Length', 60, 108, 1), R('ease', 'Ease', 14, 50, 1), R('hem', 'Leg width', 40, 90, 1), R('dropCrotch', 'Crotch drop', 0, 30, 1)], def: { length: 101, ease: 34, hem: 66, cuff: 5, dropCrotch: 14, riseAt: .9, band: 5 } },
  bell: { name: 'Bell-bottoms', slot: 'bottom', layer: 1, fabric: 'denim', params: [R('length', 'Length', 80, 110, 1), R('ease', 'Ease', 0, 14, 1), R('hem', 'Hem', 40, 100, 1)], def: { length: 104, ease: 3, hem: 66, flareFrom: 'knee', riseAt: .7, band: 3.8 } },
  hakama: { name: 'Hakama', slot: 'bottom', layer: 1, fabric: 'wool', params: [R('length', 'Length', 70, 110, 1), R('ease', 'Ease', 14, 50, 1), R('hem', 'Leg width', 90, 190, 5)], def: { length: 97, ease: 30, hem: 140, riseAt: 1, band: 7, ties: true } },
  circle: { name: 'Circle skirt', slot: 'bottom', layer: 1, fabric: 'cotton', params: [R('length', 'Length', 25, 100, 1), R('turn', 'Fullness', .1, 1.75, .05, 'circle')], def: { length: 55, turn: 1, band: 3 } },
  pencil: { name: 'Pencil skirt', slot: 'bottom', layer: 1, fabric: 'wool', params: [R('length', 'Length', 35, 95, 1), R('ease', 'Ease', 1, 16, 1), R('flare', 'Flare', -6, 60, 1)], def: { length: 60, ease: 4, flare: 0, band: 3 } },
  pleats: { name: 'Pleated skirt', slot: 'bottom', layer: 1, fabric: 'wool', params: [R('length', 'Length', 28, 90, 1), R('pleats', 'Pleats', 12, 36, 2, ''), R('fullness', 'Fullness', 1.6, 4, .1, 'x')], def: { length: 44, fold: 'knife', pleats: 20, fullness: 3.2, band: 4.5 } },
  boxpleats: { name: 'Box pleat skirt', slot: 'bottom', layer: 1, fabric: 'wool', params: [R('length', 'Length', 28, 90, 1), R('pleats', 'Pleats', 8, 20, 2, ''), R('fullness', 'Fullness', 1.6, 4, .1, 'x')], def: { length: 46, fold: 'box', pleats: 12, fullness: 3, band: 4.5 } },
  invpleats: { name: 'Inverted pleat skirt', slot: 'bottom', layer: 1, fabric: 'wool', params: [R('length', 'Length', 28, 90, 1), R('pleats', 'Pleats', 6, 16, 2, ''), R('fullness', 'Fullness', 1.6, 4, .1, 'x')], def: { length: 50, fold: 'inverted', pleats: 10, fullness: 3, band: 4.5 } },
  accordion: { name: 'Accordion skirt', slot: 'bottom', layer: 1, fabric: 'silk', params: [R('length', 'Length', 28, 90, 1), R('pleats', 'Pleats', 24, 60, 2, ''), R('fullness', 'Fullness', 1.6, 4, .1, 'x')], def: { length: 64, fold: 'accordion', pleats: 44, fullness: 3.2, band: 3.5 } },
  gathered: { name: 'Gathered skirt', slot: 'bottom', layer: 1, fabric: 'cotton', params: [R('length', 'Length', 28, 100, 1), R('gather', 'Gathers', 1.2, 3, .1, 'x'), R('turn', 'Flare', .05, .6, .05, 'circle')], def: { length: 64, turn: .1, slope: .3, gather: 2.1, band: 3.5 } },
  tiers: { name: 'Tiered skirt', slot: 'bottom', layer: 1, fabric: 'cotton', params: [R('length', 'Length', 40, 102, 1), R('tiers', 'Tiers', 2, 5, 1, ''), R('gather', 'Gathers', 1.1, 1.9, .05, 'x')], def: { length: 92, tiers: 3, gather: 1.4, band: 3 } },
  points: { name: 'Handkerchief skirt', slot: 'bottom', layer: 1, fabric: 'silk', params: [R('length', 'Length', 30, 75, 1), R('turn', 'Fullness', .5, 1.5, .05, 'circle'), R('points', 'Points', 20, 100, 5, '%')], def: { length: 50, turn: 1, points: 80, band: 3 } },
  hilow: { name: 'High-low skirt', slot: 'bottom', layer: 1, fabric: 'satin', params: [R('length', 'Length', 50, 100, 1), R('turn', 'Fullness', .4, 1.5, .05, 'circle'), R('dip', 'Shorter in front', 10, 60, 5, '%')], def: { length: 90, turn: .9, dip: 45, band: 3 } },

  coat: { name: 'Long coat', slot: 'over', layer: 4, fabric: 'melton', params: [R('length', 'Length', 60, 140, 1), FITS, R('sleeve', 'Sleeve', 30, 66, 1), R('flare', 'Flare', 0, 120, 2)],
    def: { length: 98, ease: 28, flare: 36, sleeve: 57, sleeveEase: 16, neck: 9, neckWide: 2.2, neckBack: 1, shoulder: 2, open: true, collar: 'shirt', fall: 7.5 } },
  jacket: { name: 'Jacket', slot: 'over', layer: 4, fabric: 'leather', params: [R('length', 'Length', 42, 80, 1), FITS, R('sleeve', 'Sleeve', 30, 66, 1)],
    def: { length: 50, ease: 16, shape: .5, hemRib: 4, blouse: 1, sleeve: 56, sleeveEase: 8, cap: .9, neck: 7, neckWide: 1.5, neckBack: 1, shoulder: 1.5, open: true, collar: 'band', stand: 4.5 } },
  blazer: { name: 'Blazer', slot: 'over', layer: 4, fabric: 'wool', params: [R('length', 'Length', 55, 95, 1), FITS, R('sleeve', 'Sleeve', 40, 64, 1), R('lapel', 'Lapel width', 4, 11, .5)],
    def: { length: 62, ease: 15, shape: .9, sleeve: 57, sleeveEase: 9, cap: .95, neckWide: 1.6, neckBack: -1.6, neckFall: 2, shoulder: 1.5, open: true, wrap: 2.5, wrapAt: 0, lapel: 7.5 } },
  waistcoat: { name: 'Waistcoat', slot: 'over', layer: 4, fabric: 'wool', params: [R('length', 'Length', 48, 75, 1), FITS],
    def: { length: 57, ease: 12, shape: .9, sleeve: 0, drop: 5, neckFall: 2, neckWide: 1.4, neckBack: 1, shoulder: -2.6, open: true, wrap: 2, wrapAt: 7, neck: 20 } },
  labcoat: { name: 'Lab coat', slot: 'over', layer: 4, fabric: 'cotton', params: [R('length', 'Length', 70, 125, 1), FITS, R('sleeve', 'Sleeve', 30, 64, 1), R('lapel', 'Lapel width', 4, 10, .5)],
    def: { length: 98, ease: 24, shape: .3, flare: 12, sleeve: 57, sleeveEase: 13, neckWide: 1.6, neckBack: -1.6, neckFall: 2, shoulder: 1.5, open: true, wrap: 3.5, wrapAt: 4, lapel: 7 } },
  puffer: { name: 'Puffer jacket', slot: 'over', layer: 4, fabric: 'nylon', params: [R('length', 'Length', 45, 110, 1), FITS, R('sleeve', 'Sleeve', 0, 64, 1), R('pitch', 'Channel height', 4, 16, .5), R('loft', 'Filling', .4, 3.5, .1)],
    def: { length: 58, ease: 24, sleeve: 59, hemRib: 5, blouse: 4, sleeveEase: 17, rib: true, neck: 6, neckWide: 1.6, neckBack: 1, shoulder: 2, open: true, collar: 'band', stand: 7, pitch: 8.5, loft: 1.9 } },
  cardigan: { name: 'Classic cardigan', slot: 'over', layer: 4, fabric: 'fineknit', params: [R('length', 'Length', 48, 90, 1), FITS, KNOBS, R('sleeve', 'Sleeve', 30, 66, 1), R('neck', 'Neckline', 12, 34, 1)],
    def: { ...KNITTED, length: 62, ease: 16, sleeve: 58, sleeveEase: 9, hemRib: 6, blouse: 2, neck: 22, vneck: true, neckWide: 1.6, neckBack: 1, shoulder: 1.5 } },
  cropknit: { name: 'Cropped cardigan', slot: 'over', layer: 4, fabric: 'fineknit', params: [R('length', 'Length', 38, 60, 1), R('ease', 'Ease', 2, 30, 1), KNOBS, R('sleeve', 'Sleeve', 14, 66, 1), R('neck', 'Neckline', 6, 18, 1)],
    def: { ...KNITTED, length: 44, ease: 6, shape: .5, sleeve: 57, sleeveEase: 5, cap: .85, hemRib: 5, blouse: 1, neck: 8, neckWide: 1.6, neckBack: 1, shoulder: 0, overlap: 1.2, band: 2.4, step: 6.2, button: .75, ribs: .55 } },
  cableknit: { name: 'Cable-knit cardigan', slot: 'over', layer: 4, fabric: 'cableknit', params: [R('length', 'Length', 50, 95, 1), FITS, KNOBS, R('sleeve', 'Sleeve', 30, 66, 1), R('neck', 'Neckline', 12, 34, 1)],
    def: { ...KNITTED, length: 66, ease: 30, sleeve: 59, sleeveEase: 17, hemRib: 7, blouse: 3, neck: 19, vneck: true, neckWide: 2, neckBack: 1, shoulder: 4, overlap: 2, band: 4, step: 11, button: 1.25, ribs: .9 } },
  longknit: { name: 'Long open cardigan', slot: 'over', layer: 4, fabric: 'fineknit', params: [R('length', 'Length', 70, 130, 1), FITS, R('flare', 'Flare', 0, 80, 5), R('sleeve', 'Sleeve', 30, 66, 1)],
    def: { ...KNITTED, buttons: false, overlap: 0, length: 104, ease: 22, flare: 14, sleeve: 59, sleeveEase: 13, neck: 42, vneck: true, neckWide: 2.2, neckBack: 1, shoulder: 3, band: 4.5, ribs: .75, pockets: 2 } },
  shawlknit: { name: 'Shawl-collar cardigan', slot: 'over', layer: 4, fabric: 'chunkyknit', params: [R('length', 'Length', 52, 95, 1), FITS, KNOBS, R('sleeve', 'Sleeve', 30, 66, 1), R('lapel', 'Collar width', 5, 12, .5)],
    def: { ...KNITTED, overlap: 0, wrap: 2, wrapAt: 6, lapel: 8.5, shawl: 1, length: 68, ease: 26, sleeve: 59, sleeveEase: 15, hemRib: 7, blouse: 2, neckWide: 1.8, neckBack: -1.6, neckFall: 2.5, shoulder: 3, band: 4, step: 10, button: 1.25, ribs: .8 } },
  trench: { name: 'Trench coat', slot: 'over', layer: 4, fabric: 'denim', params: [R('length', 'Length', 80, 130, 1), FITS, R('flare', 'Flare', 0, 100, 5), R('lapel', 'Lapel width', 5, 12, .5)],
    def: { length: 108, ease: 26, shape: .4, flare: 40, sleeve: 58, sleeveEase: 15, neckWide: 1.8, neckBack: -1.6, shoulder: 2.5, open: true, wrap: 9, wrapAt: 6, lapel: 9 } },
  gownrobe: { name: 'Dressing gown', slot: 'over', layer: 4, fabric: 'fleece', params: [R('length', 'Length', 70, 135, 1), FITS, R('sleeve', 'Sleeve', 30, 64, 1), R('lapel', 'Collar width', 5, 13, .5)],
    def: { length: 114, ease: 28, shape: .3, flare: 14, sleeve: 54, sleeveEase: 18, neckWide: 1.8, neckBack: -1.6, neckFall: 2, shoulder: 4, open: true, wrap: 13, lapel: 8.5, shawl: 1 } },
  haori: { name: 'Haori', slot: 'over', layer: 4, fabric: 'brocade', params: [R('length', 'Length', 55, 120, 1), FITS, R('sleeveFlare', 'Sleeve depth', 10, 90, 5)],
    def: { length: 84, ease: 28, sleeve: 50, sleeveFlare: 50, sleeveEase: 12, neck: 30, vneck: true, neckWide: 2, neckBack: 1.5, shoulder: 5, open: true, edging: 4 } },
  poncho: { name: 'Poncho', slot: 'over', layer: 4, block: 'flat', fabric: 'wool', params: [R('length', 'Length', 40, 120, 1), R('width', 'Half width', 40, 90, 1), R('point', 'Pointed hem', 0, 40, 1)],
    def: { length: 72, width: 64, neck: 11, neckBack: 1, neckWide: 9.5, point: 0 } },
  tabard: { name: 'Tabard', slot: 'over', layer: 4, block: 'flat', fabric: 'linen', params: [R('length', 'Length', 50, 125, 1), R('width', 'Half width', 14, 40, 1), R('flare', 'Flare', 0, 30, 1)],
    def: { length: 100, width: 21, neck: 9, neckBack: 1, neckWide: 8.5, flare: 6 } },
  cape: { name: 'Cape', slot: 'over', layer: 4, fabric: 'satin', params: [R('length', 'Length', 40, 150, 1), R('turn', 'Fullness', .15, .6, .05, 'circle')], def: { length: 122, turn: .35, behind: true } },
  cloak: { name: 'Cloak', slot: 'over', cloak: 1, layer: 4, fabric: 'wool', params: [R('length', 'Length', 40, 140, 1), R('turn', 'Fullness', .4, 1, .05, 'circle')], def: { length: 100, turn: .7 } },
  tatters: { name: 'Torn cloak', slot: 'over', cloak: 1, layer: 4, fabric: 'linen', params: [R('length', 'Length', 50, 140, 1), R('turn', 'Fullness', .4, 1, .05, 'circle'), R('ragged', 'Tearing', 5, 50, 5, '%')], def: { length: 108, turn: .7, ragged: 30 } },

  belt: { name: 'Belt', slot: 'waist', layer: 3, fabric: 'leather', params: [R('width', 'Width', 2, 12, .5), R('ease', 'Looseness', -4, 8, .5)], def: { width: 4, ease: 1.5 } },
  sash: { name: 'Wide sash', slot: 'waist', layer: 3, fabric: 'satin', params: [R('width', 'Width', 6, 24, 1), R('ease', 'Looseness', -4, 8, .5)], def: { width: 15, ease: 1, at: 2 } },
  apron: { name: 'Apron', slot: 'waist', layer: 3, block: 'apron', fabric: 'cotton', params: [R('length', 'Length', 25, 85, 1), R('flare', 'Flare', 0, 24, 1)], def: { length: 50, flare: 7 } },

  scarf: { name: 'Scarf', slot: 'neck', layer: 5, block: 'scarf', fabric: 'wool', params: [R('length', 'Length', 140, 260, 5), R('width', 'Width', 12, 40, 1)], def: { length: 190, width: 22 } },
};

/** Where the cloth of trousers meets their waistband, for a waist and hips at these heights. */
const waistAt = (o, waist, hips) => lerp(hips + .09, waist, o.riseAt ?? .75) - cm(o.band || 0) * .5;
/** Height of the top edge of a skirt's or trousers' waistband. */
export function waistline(type, params, F) {
  const o = { ...GARMENTS[type].def, ...params }, y = F.m.waist.y;
  return (o.riseAt === undefined ? y : waistAt(o, y, F.m.hips.y)) + cm(o.band || 0);
}

/**
 * Cuts one garment. Returns the mesh plus what the solver should hold on to.
 * tuckAt: height at which a tucked-in top ends, gathered under the waistband.
 * beltAt: height of the waistband a belt runs over.
 */
export function cut(type, params, F, h, gap, tuckAt, beltAt) {
  const G = GARMENTS[type], o = { ...G.def, ...params, gap }, z = sizing(F);
  if (tuckAt) o.tuckY = tuckAt - .024; if (beltAt) o.level = beltAt;
  const D = new Draft(h), { m } = F, rise = cm(o.rise || 0);
  if (o.rise < 0) o.rise = -z.drop(-o.rise, MODEL.waist, m.waist.y); // a seam below the waist, as on a mermaid gown
  if (o.skirt) o.skirt = z.drop(o.skirt, MODEL.waist + rise, m.waist.y + cm(o.rise || 0));
  else if (type === 'scarf') o.length *= z.torso;
  else if (o.length) o.length = o.riseAt !== undefined ? z.drop(o.length, waistAt(o, MODEL.waist, MODEL.hips), waistAt(o, m.waist.y, m.hips.y)) : G.slot === 'bottom' || type === 'apron' ? z.drop(o.length, MODEL.waist, m.waist.y) : z.drop(o.length, MODEL.marks[5], F.hps);
  if (o.slit) o.slit *= z.leg; if (o.sleeve) o.sleeve *= z.arm; o.tall = z.torso;
  if (G.block) { if (o.neckWide) o.neckWide *= z.wide; } else { o.neck ??= 8; o.neckBack ??= 2; } for (const k of ['neck', 'neckBack']) if (o[k]) o[k] = z.neck(o[k]); // necklines follow the neck, and deep ones the chest too
  let hold = [], holdK = 'waist', tied, slant;
  if (G.block) { const b = { flat, scarf, apron }[G.block](D, F, o); hold = b.hold; holdK = b.kind; tied = b.tied; }
  else if (G.slot === 'waist') { belt(D, F, o); hold = ['Belt.top', 'Belt.low']; holdK = 'belt'; }
  else if (type === 'cape') { cloak(D, F, o); hold = ['Cape.neck']; holdK = 'cape'; }
  else if (G.cloak) { cloak(D, F, o); hold = ['Cape.neck']; holdK = 'neck'; }
  else if (G.slot === 'bottom') {
    if (o.tiers) hold = tiers(D, F, o, m.waist.y, m.waist.c + .012).map(n => n + '.waist');
    else if (o.turn) hold = skirt(D, F, { ...o, body: m.waist.c, hemAt: hemAt(o) }, m.waist.y, (m.waist.c + .012) * (o.gather || 1)).map(n => n + '.waist');
    else if (type === 'pencil') {
      // a sheath: two shaped panels, waist to hem
      const yw = m.waist.y, y0 = yw - cm(o.length), e = cm(o.ease) / 4, hip = y => F.circ(clamp(y, m.hips.y, yw)) / 4 + e * smooth(yw, yw - .08, y) + .003;
      const half = y => hip(y) + cm(o.flare) / 4 * smooth(m.hips.y, y0, y);
      const sd = Array.from({ length: 13 }, (_, i) => { const y = lerp(y0, yw, i / 12); return [half(y), y]; }), mir = sd.map(([x, y]) => [-x, y]).reverse();
      for (const [n, f] of [['SkirtFront', 1], ['SkirtBack', -1]])
        D.panel(n, [['hem', [[-half(y0), y0], [half(y0), y0]]], ['b', sd], ['waist', [[half(yw), yw], [-half(yw), yw]]], ['a', mir]], (x, y, g) => F.wrap(y, f > 0 ? x / half(y) * .25 : .5 - x / half(y) * .25, half(y) * 4, gap + g), (x, y) => [x / half(y), (y - y0) / (yw - y0)], { label: f > 0 ? 'Skirt front' : 'Skirt back' });
      D.sew('SkirtFront.b', 'SkirtBack.b'); D.sew('SkirtFront.a', 'SkirtBack.a');
      hold = ['SkirtFront.waist', 'SkirtBack.waist'];
    } else if (o.fold) hold = pleated(D, F, o, m.waist.y, m.waist.c + .012).map(n => n + '.waist');
    else hold = trousers(D, F, o);
    band(D, F, o, waistline(type, params, F) - cm(o.band || 0));
  } else {
    const B = bodice(D, F, o); slant = B.slant;
    if (o.waistSeam) {
      const N = skirt(D, F, { ...o, length: o.skirt - (F.m.waist.y + cm(o.rise || 0) - B.hem) * 100, body: B.hemHalf * 4, hemAt: hemAt(o) }, B.hem, B.hemHalf * 4 * (o.gather || 1));
      joinWaist(D, N, B);
    }
  }
  const M = D.build();
  F.eject(M, gap);
  if (o.open && !(o.buttons && o.collar)) { hold = ['Back.neckL', 'Back.neckR']; holdK = 'strap'; }
  if (!o.sleeve && !G.block && (G.slot === 'top' || G.slot === 'over' && !G.cloak && type !== 'cape')) { hold = ['Back.shoulderL', 'Back.shoulderR']; holdK = 'strap'; }
  // tops hang from the points where neck and shoulder seams meet
  const hps = G.slot === 'top' && o.sleeve && !G.block ? ['L', 'R'].flatMap(s => { const a = M.edgeIds['Back.shoulder' + s], b = M.edgeIds['Back.neck' + s], c = b.includes(a[0]) ? a : a.slice().reverse(); return c.slice(0, 2); }) : [];
  if (M.panels.some(p => p.lap)) { M.lap = new Uint8Array(M.n); M.part.forEach((p, i) => { const f = M.panels[M.panelOf[i]].lap; if (f) M.lap[p] = Math.max(M.lap[p], f(M.uv[i * 2], M.uv[i * 2 + 1])); }); }
  if (o.buttons) M.shirt = { count: M.marks.filter(b => b.kind === 'hole' && /^(FrontL|Collar|RibL)$/.test(M.panels[b.panel].name)).length, placket: cm(o.wrap || o.overlap), pocket: o.pockets ? [.088, yPocket(F, o), .056, .125, o.pockets] : null };
  if (o.rib && o.band) M.knit = { band: cm(o.band), rib: cm(o.ribs ?? .65), pocket: o.pockets ? [.105, F.m.hips.y + .1, .07, .15, 2] : null };
  if (slant) M.slant = slant; if (o.piping) M.piping = o.piping; if (o.pressed) M.pressed = true;
  if (o.loft) M.quilt = { pitch: cm(o.pitch), loft: cm(o.loft) };
  M.type = type; M.tube = o.riseAt !== undefined; M.creases = (uv, panel) => creases(M, F, o, uv, panel);
  M.hold = [...new Set(hold.flatMap(e => M.edgeIds[e]))]; const bi = M.panels.findIndex(p => p.name === 'Band'), bandIds = bi < 0 ? [] : [...new Set(M.part.filter((_, i) => M.panelOf[i] === bi))]; M.holdKind = holdK;
  if (G.block === 'flat') M.hold = M.hold.filter(i => Math.abs(M.x[i * 3]) < F.hpsX + .06); // sewn shoulders rest there, the rest is free
  if (tied) M.part.forEach((p, i) => { if (tied(M.panels[M.panelOf[i]].name, M.uv[i * 2], M.uv[i * 2 + 1])) M.hold.push(p); });
  // gathers are drawn up small under the waistband
  if ((o.gather || o.drawn) && G.slot === 'bottom') M.hold.forEach((i, k) => { const y = M.x[i * 3 + 1], L = F.loop(y), X = M.x[i * 3] - L.cx, Z = M.x[i * 3 + 2] - L.cz, r = Math.hypot(X, Z), R = L.radius(Math.atan2(X, Z)) + gap + (k & 1) * .004; M.x[i * 3] = L.cx + X / r * R; M.x[i * 3 + 2] = L.cz + Z / r * R; });
  // the edge that bears the garment's weight
  M.carry = hold.length ? M.hold.slice() : ['shoulderL', 'shoulderR', 'neckL', 'neckR'].flatMap(e => M.edgeIds['Back.' + e]);
  if (o.tuckY) for (const p of ['Front', 'FrontL', 'FrontR', 'Back']) for (const i of M.edgeIds[p + '.hem'] || []) {
    const L = F.loop(o.tuckY), X = M.x[i * 3] - L.cx, Z = M.x[i * 3 + 2] - L.cz, r = Math.hypot(X, Z), R = L.radius(Math.atan2(X, Z)) + .002;
    M.x[i * 3] = L.cx + X / r * R; M.x[i * 3 + 1] = o.tuckY; M.x[i * 3 + 2] = L.cz + Z / r * R; M.hold.push(i);
  }
  // a wrapped front is tied where it crosses the waist
  if (o.wrap && !o.buttons) for (const n of ['FrontL.centre', 'FrontR.centre']) { const e = M.edgeIds[n]; const i = e.reduce((a, b) => M.x[a * 3 + 1] > M.x[b * 3 + 1] ? a : b) * 3, L = F.loop(M.x[i + 1]), X = M.x[i] - L.cx, Z = M.x[i + 2] - L.cz, r = Math.hypot(X, Z), q = Math.min(1, lerp(L.radius(Math.atan2(X, Z)) + gap + (n === 'FrontL.centre' ? .01 : 0), r, .25) / r); M.x[i] = L.cx + X * q; M.x[i + 2] = L.cz + Z * q; M.hold.push(i / 3); }
  // a fitted dress has a firm waist that stays put on the body, or a heavy skirt drags the bodice round in a turn
  if (G.dress && o.shape >= .7 && o.ease <= 6 && !o.open) { const y = m.waist.y + Math.max(0, cm(o.rise || 0)); M.stay = o.waistSeam && !(o.rise < 0) ? [...new Set(['Front', 'Back'].flatMap(p => ['hem', 'hem1', 'hem2', 'hem3'].flatMap(e => M.edgeIds[p + '.' + e] || [])))] : Array.from({ length: M.n }, (_, i) => i).filter(i => Math.abs(M.x[i * 3 + 1] - y) < h * .5); }
  // a strap is held on the skin at its middle only: held at both ends its seam stretches as the arms come down, and the corner by the neck stands up
  const seat = holdK === 'strap' && !o.sleeve; if (seat) { const sh = ['L', 'R'].flatMap(s => M.edgeIds['Back.shoulder' + s]); hps.push(...['L', 'R'].map(s => { const e = M.edgeIds['Back.shoulder' + s], X = i => Math.abs(M.x[i * 3]), c = (X(e[0]) + X(e.at(-1))) / 2 + .002; return e.reduce((a, b) => Math.abs(X(b) - c) < Math.abs(X(a) - c) ? b : a); })); M.hold = M.hold.filter(i => !sh.includes(i)); } // a waistcoat keeps the ties of its fronts
  // held on the ridge of the shoulder: where the flat pieces were laid out is up to 4 cm in front of it
  for (const i of hps) { const [y, z] = F.top(Math.abs(M.x[i * 3])); M.x[i * 3 + 1] = y + .004; M.x[i * 3 + 2] = z; }
  M.mantle = !!G.cloak || type === 'cape' || G.block === 'flat' && G.slot === 'over';
  M.neck = new Set(Object.entries(M.edgeIds).flatMap(([e, ids]) => /^(Front|Back)[LR]?\.neck[LR]?$/.test(e) ? ids : []));
  M.tucked = o.tuckY; M.hold.push(...bandIds, ...hps); M.flush = hps.length || !o.open || o.collar || o.lapel ? hps : M.hold.slice(); if (hps.length) M.holdKind = 'strap';
  return M;
}

/** Top edge of a chest pocket. */
const yPocket = (F, o) => F.m.underarm - .012;

/** Splits the bodice hem to match however many gores the skirt has, then sews the waist. */
function joinWaist(D, N, B) {
  const w = B.hemHalf, y = B.hem, f = D.panels.find(p => p.name === 'Front'), b = D.panels.find(p => p.name === 'Back');
  if (N.length === 2) { D.sew('Front.hem', '-' + N[0] + '.waist'); D.sew('Back.hem', N[1] + '.waist'); return; }
  for (const p of [f, b]) {
    const i = p.edges.findIndex(e => e.name === 'hem');
    p.edges.splice(i, 1, { name: 'hem1', pts: [[-w, y], [-w / 2, y]], n: 0 }, { name: 'hem2', pts: [[-w / 2, y], [w / 2, y]], n: 0 }, { name: 'hem3', pts: [[w / 2, y], [w, y]], n: 0 });
  }
  for (const k of [1, 3]) {
    const P = D.panels.find(p => p.name === N[k]), i = P.edges.findIndex(e => e.name === 'waist'), pts = P.edges[i].pts, c = pts.length >> 1;
    if (!(pts.length & 1)) pts.splice(c, 0, [(pts[c - 1][0] + pts[c][0]) / 2, (pts[c - 1][1] + pts[c][1]) / 2]);
    P.edges.splice(i, 1, { name: 'waist2', pts: pts.slice(0, c + 1), n: 0 }, { name: 'waist1', pts: pts.slice(c), n: 0 });
  }
  D.sew('Front.hem2', '-' + N[0] + '.waist'); D.sew('Back.hem2', N[2] + '.waist');
  D.sew('Front.hem3', '-' + N[1] + '.waist1'); D.sew('Back.hem3', N[1] + '.waist2');
  D.sew('Front.hem1', '-' + N[3] + '.waist2'); D.sew('Back.hem1', N[3] + '.waist1');
}
