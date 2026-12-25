import { lerp, clamp, smooth, rng, add, sub, mul, norm, cross } from './math.js?v=f5d1905af4';
import { hull, normals } from './body.js?v=f5d1905af4';

/** Lengths in metres. crisp: width of a crease; wear: creasing that stays when the shoe is flat. */
export const SHOES = {
  run: { name: 'Running shoes', sole: .025, flare: .005, toe: .043, heelUp: .016, collar: [.088, .064, .092], tongue: .026, spring: .012, bevel: .008, crisp: .003, fold: .0036, wear: .012, rows: 5, arch: 0,
    skin: { c1: '#e8ebef', c2: '#2f5fd0', c3: '#ffffff', c4: '#23262e', lace: '#f7f8fa', lining: '#3b4254' } },
  walk: { name: 'Walking shoes', sole: .021, flare: .002, toe: .042, heelUp: .003, collar: [.078, .06, .086], tongue: .018, spring: .007, bevel: .002, crisp: .0024, fold: .0044, wear: .03, rows: 4, arch: .009, leather: true,
    skin: { c1: '#8a5a36', c2: '#6d4427', c3: '#e9ddc6', c4: '#5b4330', lace: '#e6d5b4', lining: '#c9a779' } },
};
export const PART = { upper: 0, lining: 1, midsole: 2, outsole: 3, lace: 4 };

const bez = (a, b, c, d, t) => { const s = 1 - t, x = s * s * s, y = 3 * s * s * t, z = 3 * s * t * t, w = t * t * t; return [0, 1, 2].map(k => a[k] * x + b[k] * y + c[k] * z + d[k] * w); };

/**
 * One shoe, lofted round the foot of the resting body. The sole bends in an arc
 * under the ball of the foot; the upper there has less room than leather, so what
 * is left over goes into creases, as deep as the lost length asks for.
 */
export class Shoe {
  constructor(body, side, type) {
    const S = this.S = SHOES[type], m = this.m = side === 'L' ? 1 : -1, { rest, a, meta } = body, F = this.foot = body.joint('foot.' + side), J = this.ball = body.joint('toes.' + side), V = [], own = new RegExp(`^(foot|toes|lowerleg02)\\.${side}$`), mine = meta.bones.map(b => own.test(b));
    this.fi = body.bi['foot.' + side]; this.ti = body.bi['toes.' + side];
    for (let v = 0; v < meta.bodyVerts; v++) if (mine[a.skinIndex[v * 4]] && rest[v * 3 + 1] < .14) V.push([rest[v * 3], rest[v * 3 + 1], rest[v * 3 + 2]]);
    const low = V.filter(p => p[1] < .06), z0 = Math.min(...low.map(p => p[2])), z1 = Math.max(...low.map(p => p[2])), L = z1 - z0; this.L = L;
    // hinge runs obliquely across the ball: its outer end lies further back
    const k = .26 * m, gl = Math.hypot(k, 1), g = this.g = [k / gl, 0, 1 / gl], ax = this.ax = [g[2], 0, -g[0]], w = this.w = .03; this.yn = .012;
    const sig = p => (p[0] - J[0]) * g[0] + (p[2] - J[2]) * g[2];

    // plan outline: the foot's own, with room at the toes and a narrower waist
    let O = hull(low.map(p => [p[0], p[2] + Math.max(0, p[2] - J[2]) * .22]));
    const dense = (P, n) => { const s = [0]; for (let i = 0; i < P.length; i++) { const q = P[(i + 1) % P.length]; s.push(s[i] + Math.hypot(q[0] - P[i][0], q[1] - P[i][1])); } const out = []; for (let i = 0, j = 0; i < n; i++) { const t = i / n * s.at(-1); while (s[j + 1] < t) j++; const q = P[(j + 1) % P.length], f = (t - s[j]) / (s[j + 1] - s[j] || 1); out.push([lerp(P[j][0], q[0], f), lerp(P[j][1], q[1], f)]); } return out; };
    const N0 = 480; O = dense(O, N0); for (let r = 0; r < 160; r++) O = O.map((p, i) => { const a = O[(i + N0 - 1) % N0], b = O[(i + 1) % N0]; return [p[0] * .5 + (a[0] + b[0]) * .25, p[1] * .5 + (a[1] + b[1]) * .25]; });
    if (O.reduce((s, p, i) => { const q = O[(i + 1) % N0]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) * m < 0) O.reverse(); // heel, outer side, toe, inner side: the same order on both feet
    const cen = z => { let lo = 9, hi = -9; for (const p of low) if (Math.abs(p[2] - z) < .012) { lo = Math.min(lo, p[0]); hi = Math.max(hi, p[0]); } return (lo + hi) / 2; }, cx = [0, .2, .4, .6, .8, 1].map(t => cen(z0 + L * clamp(t, .05, .93))), mid = this.mid = z => { const t = clamp((z - z0) / L, 0, .9999) * 5, i = Math.floor(t); return lerp(cx[i], cx[i + 1], t - i); };
    O = O.map((p, i) => { const a = O[(i + N0 - 1) % N0], b = O[(i + 1) % N0], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [(b[1] - a[1]) / l * m, -(b[0] - a[0]) / l * m], t = (p[1] - z0) / L, out = (p[0] - mid(p[1])) * m, waist = Math.exp(-(((t - .43) / .13) ** 2)) * (out > 0 ? .003 : .007), q = .0065 - waist; return [p[0] + n[0] * q, p[1] + n[1] * q, n[0], n[1]]; });
    const h = O.reduce((b, p, i) => p[1] < O[b][1] ? i : b, 0); O = O.slice(h).concat(O.slice(0, h)); const te = O.reduce((b, p, i) => p[1] > O[b][1] ? i : b, 0);

    // columns: closer together where the shoe bends; f runs 0 at the heel to 1 at the toe on either side
    const cols = 168, wt = O.map(p => 1 + 2 * Math.exp(-((sig([p[0], 0, p[1]]) / .032) ** 2)) + .6 * smooth(.09, .2, p[1] - z0)), tot = wt.reduce((s, x) => s + x, 0), C = []; { let acc = 0, i = 0; for (let c = 0; c < cols; c++) { const t = c / cols * tot; while (acc + wt[i] < t) acc += wt[i++]; const u = i + (t - acc) / wt[i], j = Math.floor(u) % N0, q = O[(j + 1) % N0], e = u - Math.floor(u), p = O[j].map((x, k) => lerp(x, q[k], e)); C.push({ p, f: u <= te ? u / te : (N0 - u) / (N0 - te), s: u <= te ? 1 : -1 }); } }
    this.toeCol = C.reduce((b, c, i) => c.f > C[b].f ? i : b, 0);

    // opening round the ankle, highest at the heel tab and the tongue
    const ring = y => { const q = V.filter(p => Math.abs(p[1] - y) < .013 && p[2] < z0 + L * .55), x = q.map(p => p[0]), z = q.map(p => p[2]); return [(Math.min(...x) + Math.max(...x)) / 2, (Math.max(...x) - Math.min(...x)) / 2, Math.min(...z), Math.max(...z)]; };
    const [hc, , hz] = ring(S.collar[0] - .01), [ac, aw] = ring(S.collar[1] + .012), [, , , fz] = ring(S.collar[2] + .004);
    const top = (f, s) => { const A = Math.PI * f, y = f < .5 ? lerp(S.collar[0], S.collar[1], smooth(.04, .42, f)) : lerp(S.collar[1], S.collar[2], smooth(.52, .9, f)), tab = S.tongue * smooth(.9, .955, f), Z0 = hz - .005, Z1 = fz + .007, zc = (Z0 + Z1) / 2; return [ac + (hc - ac) * smooth(.3, 0, f) + m * s * Math.sin(A) ** lerp(1, .5, smooth(.5, .8, f)) * (aw + .005) * (1 - .12 * smooth(.6, .95, f)), y + tab, zc - Math.cos(A) * (Z1 - Z0) / 2 + tab * .25]; };
    const y1 = f => S.heelUp * smooth(.55, .1, f) + .004 + .005 * smooth(.8, 1, f), rows = 78, lin = 7;
    const pos = [], uv = [], tex = [], edge = [], part = [], idx = [];
    const put = (p, P, f, v) => { pos.push(...p); uv.push((p[0] - mid(p[2])) * m, p[2] - z0); tex.push(f, v); edge.push(p[1], sig(p)); part.push(P); return pos.length / 3 - 1; };
    const skin = (rows, cols, at, wrap, flip) => { for (let j = 0; j < rows; j++) for (let i = 0; i < (wrap ? cols : cols - 1); i++) { const a = at + j * cols + i, b = at + j * cols + (i + 1) % cols, c = a + cols, d = b + cols; (flip ? m > 0 : m < 0) ? idx.push(a, b, d, a, d, c) : idx.push(a, d, b, a, c, d); } };
    const curves = C.map(({ p, f, s }) => {
      const P0 = [p[0], y1(f) - .003, p[1]], P3 = top(f, s), n = [p[2], 0, p[3]], t = smooth(.6, .88, f), b = smooth(.3, .05, f), hi = y => [0, y, 0];
      const P1 = add(add(P0, hi(lerp(lerp(.026, .032, b), S.toe, t))), mul(n, lerp(lerp(.002, .008, b), .001, t))), o = norm([P3[0] - ac, 0, (P3[2] - F[2]) * .6]);
      const P2 = add(P3, [lerp(o[0] * .009, 0, t), lerp(lerp(-.026, -.03, b), -.046 - S.tongue * .8, t), lerp(lerp(o[2] * .004, -.001, b), .064, t)]); return [P0, P1, P2, P3];
    });
    this.rows = rows; this.cols = cols;
    for (let j = 0; j <= rows; j++) { const t = j / rows, v = t + .07 * Math.sin(2 * Math.PI * t) * -1; for (let i = 0; i < cols; i++) put(bez(...curves[i], v), PART.upper, C[i].f * C[i].s, v); }
    skin(rows, cols, 0, true); let at = pos.length / 3;
    // padded edge rolls over into the lining
    for (let j = 0; j <= lin; j++) for (let i = 0; i < cols; i++) { const [, , , P3] = curves[i], q = norm([ac - P3[0], 0, (hz + fz) / 2 - P3[2]]), a = Math.min(1, j / 4) * Math.PI, d = Math.max(0, j - 4) / 3, r = .0035; put(add(P3, [q[0] * (r - r * Math.cos(a)), r * Math.sin(a) - d * .035, q[2] * (r - r * Math.cos(a))]), PART.lining, C[i].f * C[i].s, 1 + j / lin); }
    skin(lin, cols, at, true); at = pos.length / 3;
    // sole: side wall, then the tread in to the centre line
    const bot = (z, x) => { const t = (z - z0) / L, s = sig([x, 0, z]); return -S.sole + S.spring * Math.max(0, s / (z1 - J[2])) ** 2 + S.bevel * smooth(.13, -.04, t) ** 2 + S.arch * smooth(.3, .345, t) * smooth(.62, .5, t); };
    const wall = 13, tread = 9, ribs = q => { let r = 0; for (let i = -2; i < 3; i++) r = Math.max(r, smooth(.0016, .0005, Math.abs(q - i * .0105 + .003))); return r; };
    for (let j = 0; j <= wall; j++) { const t = j / wall; for (let i = 0; i < cols; i++) { const { p, f, s } = C[i], yt = y1(f), yb = bot(p[1], p[0]), bulge = .0025 + S.flare * Math.sin(Math.min(1, t * 1.15) * Math.PI * .62) - .003 * smooth(.86, 1, t) - .003 * smooth(.1, 0, t), y = lerp(yt, yb, t), r = ribs(sig([p[0], 0, p[1]])) * smooth(.55, 1, t); put([p[0] + p[2] * (bulge - r * .0022), y + r * .001, p[1] + p[3] * (bulge - r * .0022)], t > .8 ? PART.outsole : PART.midsole, f * s, t); } }
    skin(wall, cols, at, true, true); at = pos.length / 3; const nb = this.sole = [];
    for (let j = 0; j <= tread; j++) for (let i = 0; i < cols; i++) { const { p, f, s } = C[i], t = j / tread, e = [p[0] + p[2] * (S.flare * .55), p[1] + p[3] * (S.flare * .55)], z = lerp(e[1], clamp(e[1], z0 + .03, z1 - .02), t), x = lerp(e[0], mid(z), t); const q = [x, bot(z, x) + ribs(sig([x, 0, z])) * .003, z]; put(q, PART.outsole, f * s, 1 + t); if (j < 2 && i % 6 === 0) nb.push(q); }
    skin(tread, cols, at, true, true); this.laces(put, idx, pos);

    const n = this.n = pos.length / 3; this.rest = Float32Array.from(pos); this.index = Uint32Array.from(idx); this.uv = Float32Array.from(uv); this.tex = Float32Array.from(tex); this.edge = Float32Array.from(edge); this.part = Float32Array.from(part); this.trim = new Float32Array(n);
    for (let j = 0; j <= rows; j++) for (const d of [-1, 1]) { let l = 0, q = this.toeCol; for (let i = 1; i <= cols / 2; i++) { const r = (this.toeCol + d * i + cols) % cols, a = (j * cols + q) * 3, b = (j * cols + r) * 3; l += Math.hypot(pos[a] - pos[b], pos[a + 1] - pos[b + 1], pos[a + 2] - pos[b + 2]); this.trim[j * cols + r] = l * Math.sign(C[r].s); q = r; } }
    this.rn = normals(this.rest, this.index, new Float32Array(n * 3)); this.pos = new Float32Array(n * 3); this.nrm = new Float32Array(n * 3);
    this.crease(n); this.bend(0);
  }

  /** Point on the upper at a sideways distance from the centre line, in row j. */
  on(lat, v, up = 0) {
    const { cols, rows, toeCol } = this, j = clamp(v, 0, 1) * rows, j0 = Math.min(rows - 1, Math.floor(j)), fj = j - j0, P = this._p, at = (i, r) => { const k = (r * cols + (i + cols) % cols) * 3; return [P[k], P[k + 1], P[k + 2]]; };
    const pt = i => { const a = at(i, j0), b = at(i, j0 + 1); return a.map((x, k) => lerp(x, b[k], fj)); }, dir = lat < 0 ? -1 : 1; let left = Math.abs(lat), i = toeCol, p = pt(i);
    for (let g = 0; g < 80; g++) { const q = pt(i + dir), l = Math.hypot(...sub(q, p)); if (l >= left) { p = p.map((x, k) => lerp(x, q[k], left / l)); break; } left -= l; p = q; i += dir; }
    const n = norm(cross(sub(pt(i + 1), pt(i - 1)), sub(at(i, Math.min(rows, j0 + 2)), at(i, Math.max(0, j0 - 1))))); return add(p, mul(n, -up * this.m));
  }
  laces(put, idx, pos) {
    this._p = pos; const { S } = this, tube = (P, r, flat = .55) => {
      const n = P.length, K = 8, at = pos.length / 3; for (let i = 0; i < n; i++) { const t = norm(sub(P[Math.min(n - 1, i + 1)].p, P[Math.max(0, i - 1)].p)), u = norm(sub(P[i].n, mul(t, P[i].n[0] * t[0] + P[i].n[1] * t[1] + P[i].n[2] * t[2]))), b = cross(t, u), e = Math.min(1, Math.min(i, n - 1 - i) + .35); for (let k = 0; k < K; k++) { const a = k / K * 2 * Math.PI; put(add(P[i].p, add(mul(u, Math.sin(a) * r * flat * e), mul(b, Math.cos(a) * r * e))), PART.lace, i / n, k / K); } }
      for (let i = 0; i < n - 1; i++) for (let k = 0; k < K; k++) { const a = at + i * K + k, b = at + i * K + (k + 1) % K; idx.push(a, b + K, b, a, a + K, b + K); }
    };
    const pt = (lat, v, up) => { const p = this.on(lat, v, up), q = this.on(lat, v, up + .004); return { p, n: norm(sub(q, p)) }; }, V = i => lerp(.665, .925, i / (S.rows - 1)), wd = i => lerp(.0135, .017, i / (S.rows - 1));
    this.eye = [];
    for (let i = 0; i < S.rows; i++) for (const s of [-1, 1]) {
      this.eye.push([wd(i) * s, V(i)]); const a = [wd(i) * s, V(i)], b = i < S.rows - 1 ? [-wd(i + 1) * s, V(i + 1)] : [0, V(i) + .012], P = []; // criss-cross, one strand riding over the other
      for (let k = 0; k <= 14; k++) { const t = k / 14; P.push(pt(lerp(a[0], b[0], t), lerp(a[1], b[1], t), .0012 + .0012 * Math.sin(t * Math.PI) + (s > 0 ? .0016 * Math.exp(-(((t - .5) / .16) ** 2)) : 0) - .003 * (Math.exp(-t * 14) + (i < S.rows - 1 ? Math.exp(-(1 - t) * 14) : 0)))); } tube(P, .0026);
    }
    const v0 = V(S.rows - 1) + .012; { const P = []; for (let k = 0; k <= 8; k++) P.push(pt(lerp(-.0045, .0045, k / 8), v0, .0045)); tube(P, .0042, .8); }
    for (const s of [-1, 1]) {
      const A = [], B = []; for (let k = 0; k <= 26; k++) { const t = k / 26 * 2 * Math.PI; A.push(pt(s * (.003 + .031 * (1 - Math.cos(t)) / 2), v0 - .012 - .05 * (1 - Math.cos(t)) / 2 + .04 * Math.sin(t), .0045 + .006 * Math.sin(t / 2) + .0016 * Math.cos(t))); } tube(A, .0024);
      for (let k = 0; k <= 16; k++) { const t = k / 16; B.push(pt(s * (.002 + .02 * t + .006 * Math.sin(t * 5)), v0 - .19 * t * (s > 0 ? 1 : .82), .0042 - .001 * t)); } tube(B, .0023);
    }
    this._p = null;
  }

  /** Where the upper folds: a few creases right across, short ones between them. */
  crease(n) {
    const { rest, edge, uv, part, S, w } = this, R = rng(this.m > 0 ? 7 : 23), pat = this.pat = new Float32Array(n), give = this.give = new Float32Array(n), lines = [];
    const main = 3; for (let i = 0; i < main; i++) lines.push({ s: lerp(-.013, .021, i / (main - 1)) + (R() - .5) * .005, d: .85 + R() * .4, bow: .005 + R() * .004, slant: (R() - .5) * .14, a: -.05, b: .05 });
    for (let i = 0; i < 6; i++) { const c = (i % 2 ? 1 : -1) * (.012 + R() * .026); lines.push({ s: lerp(-.02, .028, (i + .3 + R() * .4) / 6), d: .2 + R() * .25, bow: .004 + R() * .006, slant: (R() - .5) * .35, a: c - .009 - R() * .014, b: c + .009 + R() * .014 }); }
    for (let i = 0; i < n; i++) {
      if (part[i] === PART.midsole || part[i] === PART.outsole) continue; const s = edge[i * 2 + 1], y = rest[i * 3 + 1], lat = uv[i * 2] + (y - .03) * Math.sign(uv[i * 2]) * -.5;
      give[i] = Math.max(0, y - this.yn) / (2 * w) * smooth(-w - .016, -w + .012, s) * smooth(w + .012, w - .012, s); if (part[i] !== PART.upper || !give[i]) continue; let v = 0;
      for (const c of lines) { const t = s - c.s + c.bow * (lat / .045) ** 2 * 2 - c.slant * lat - .0012 * Math.sin(lat * 260 + c.s * 900), cr = S.crisp * (1 + (lat / .034) ** 4), k = c.d * smooth(.062, .04, Math.abs(lat)) * smooth(c.a - .006, c.a + .006, lat) * smooth(c.b + .006, c.b - .006, lat); v += k * (-1.35 * Math.exp(-Math.abs(t) / cr) + .55 * Math.exp(-(((Math.abs(t) - cr * 2.3) / (cr * 1.25)) ** 2))); }
      pat[i] = clamp(v, -1.8, 1.1);
    }
  }

  /** Rest space to bent space; b: how far the toes are raised, in radians. */
  curve(p, b, out, o) {
    const { ball: J, g, ax, w, yn } = this, dx = p[0] - J[0], dz = p[2] - J[2], s = dx * g[0] + dz * g[2], t = dx * ax[0] + dz * ax[2], h = p[1] - yn; let c = s, y = 0, f = 0;
    if (Math.abs(b) > 1e-4 && s > -w) { const r = 2 * w / b; if (s < w) { f = (s + w) / r; c = -w + r * Math.sin(f); y = r * (1 - Math.cos(f)); } else { f = b; const S = Math.sin(b), C = Math.cos(b); c = -w + r * S + (s - w) * C; y = r * (1 - C) + (s - w) * S; } }
    const S = Math.sin(f), C = Math.cos(f); c -= h * S; y += h * C; out[o] = J[0] + g[0] * c + ax[0] * t; out[o + 1] = yn + y; out[o + 2] = J[2] + g[2] * c + ax[2] * t; return f;
  }
  bend(b) {
    const { rest, rn, n, pat, give, S, g } = this, q = this.bent ||= new Float32Array(n * 3), p = [0, 0, 0]; this.b = b;
    for (let i = 0; i < n; i++) {
      const o = i * 3; p[0] = rest[o]; p[1] = rest[o + 1]; p[2] = rest[o + 2]; const f = this.curve(p, b, q, o), k = give[i]; if (!k || !pat[i]) continue;
      const c = clamp(k * Math.max(b, 0) + S.wear * Math.min(1, k * 3), 0, .62), a = pat[i] * S.fold * Math.sqrt(c / (1 - c)) * 1.25, C = Math.cos(f), s = Math.sin(f), nx = rn[o], ny = rn[o + 1], nz = rn[o + 2], u = nx * g[0] + nz * g[2], v = u * C - ny * s, y = u * s + ny * C;
      q[o] += (nx + g[0] * (v - u)) * a; q[o + 1] += y * a; q[o + 2] += (nz + g[2] * (v - u)) * a;
    }
    this.bn = normals(q, this.index, this.bn || new Float32Array(n * 3));
  }

  /** Raise of the toes against the foot, read off the bone matrices. */
  static raise(M, foot, toe) { const a = foot * 12, b = toe * 12, d = k => M[a + k] * M[b + 2] + M[a + 4 + k] * M[b + 6] + M[a + 8 + k] * M[b + 10]; return clamp(Math.atan2(d(1), d(2)), -.25, 1.15); }

  /** M: foot matrix (3x4, rotation and joint position), b: raise of the toes. */
  pose(M, b) {
    if (Math.abs(b - this.b) > 1e-4) this.bend(b); const { n, bent: q, bn, pos, nrm, foot: F } = this;
    for (let i = 0; i < n * 3; i += 3) { const x = q[i] - F[0], y = q[i + 1] - F[1], z = q[i + 2] - F[2], a = bn[i], c = bn[i + 1], d = bn[i + 2]; pos[i] = M[0] * x + M[1] * y + M[2] * z + M[3]; pos[i + 1] = M[4] * x + M[5] * y + M[6] * z + M[7]; pos[i + 2] = M[8] * x + M[9] * y + M[10] * z + M[11]; nrm[i] = M[0] * a + M[1] * c + M[2] * d; nrm[i + 1] = M[4] * a + M[5] * c + M[6] * d; nrm[i + 2] = M[8] * a + M[9] * c + M[10] * d; }
  }

  /** Distance to the outside of the flat shoe on a grid, for cloth to land on: negative inside. The lining is left out, so the shoe counts as filled by the foot. */
  hull() {
    const { rest, rn, part, cols, rows, n } = this, c = .007, out = .05, P = [], first = (rows + 1) * cols;
    for (let i = 0; i < n; i++) if (part[i] !== PART.lining || i < first + cols * 4) P.push(i); // of the lining, only the padded edge rolling over
    const o = [0, 1, 2].map(k => P.reduce((b, i) => Math.min(b, rest[i * 3 + k]), 9) - out), N = o.map((x, k) => Math.ceil((P.reduce((b, i) => Math.max(b, rest[i * 3 + k]), -9) + out - x) / c) + 1), [A, B, C] = N, id = new Int32Array(A * B * C).fill(-1), D = new Float32Array(A * B * C).fill(9);
    const see = (x, y, z, i) => { const k = x + A * (y + B * z), d = Math.hypot(o[0] + x * c - rest[i * 3], o[1] + y * c - rest[i * 3 + 1], o[2] + z * c - rest[i * 3 + 2]); if (d < D[k]) { D[k] = d; id[k] = i; } };
    for (const i of P) { const g = [0, 1, 2].map(k => Math.floor((rest[i * 3 + k] - o[k]) / c)); for (let k = 0; k < 8; k++) see(g[0] + (k & 1), g[1] + (k >> 1 & 1), g[2] + (k >> 2), i); }
    // each node asks its neighbours which point they are nearest to, twice from either end
    for (let pass = 0; pass < 4; pass++) { const f = pass % 2 ? -1 : 1; for (let k = 0, m = id.length; k < m; k++) { const q = f > 0 ? k : m - 1 - k, x = q % A, y = (q / A | 0) % B, z = q / (A * B) | 0; for (let dz = -1; dz < 2; dz++) for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) { const X = x + dx, Y = y + dy, Z = z + dz; if (X < 0 || Y < 0 || Z < 0 || X >= A || Y >= B || Z >= C) continue; const i = id[X + A * (Y + B * Z)]; if (i >= 0 && i !== id[q]) see(x, y, z, i); } } }
    for (let q = 0; q < D.length; q++) { const i = id[q] * 3, x = q % A, y = (q / A | 0) % B, z = q / (A * B) | 0; if ((o[0] + x * c - rest[i]) * rn[i] + (o[1] + y * c - rest[i + 1]) * rn[i + 1] + (o[2] + z * c - rest[i + 2]) * rn[i + 2] < 0) D[q] *= -1; }
    this.field = { o, c, N, D };
  }

  /** Point p in the foot's own space, toes raised by b: distance to the shoe, with the way out in n and the nearest point of the flat shoe in at. False when far off. */
  near(p, b, n, at) {
    if (!this.field) this.hull(); const { ball: J, g, ax, w, yn, field: { o, c, N, D } } = this, dx = p[0] - J[0], dz = p[2] - J[2], u = dx * g[0] + dz * g[2], t = dx * ax[0] + dz * ax[2], y = p[1] - yn; let s = u, h = y, f = 0;
    if (Math.abs(b) > 1e-4) { // curve() backwards
      const r = 2 * w / b, k = Math.sign(b); f = Math.atan2((u + w) * k, (r - y) * k); f = b > 0 ? clamp(f, 0, b) : clamp(f, b, 0);
      if (f === b) { const S = Math.sin(b), C = Math.cos(b), q = u + w - r * S, v = y - r * (1 - C); s = w + q * C + v * S; h = v * C - q * S; } else if (f) { s = f * r - w; h = r - k * Math.hypot(u + w, r - y); }
    }
    const X = J[0] + g[0] * s + ax[0] * t, Y = yn + h, Z = J[2] + g[2] * s + ax[2] * t, a = (X - o[0]) / c, d = (Y - o[1]) / c, e = (Z - o[2]) / c; if (a < 0 || d < 0 || e < 0 || a >= N[0] - 1 || d >= N[1] - 1 || e >= N[2] - 1) return false;
    const i = Math.floor(a), j = Math.floor(d), k = Math.floor(e), x = a - i, v = d - j, z = e - k, q = i + N[0] * (j + N[1] * k), A = N[0], B = N[0] * N[1], d0 = D[q], d1 = D[q + 1], d2 = D[q + A], d3 = D[q + A + 1], d4 = D[q + B], d5 = D[q + B + 1], d6 = D[q + B + A], d7 = D[q + B + A + 1];
    const l0 = lerp(d0, d1, x), l1 = lerp(d2, d3, x), l2 = lerp(d4, d5, x), l3 = lerp(d6, d7, x), m0 = lerp(l0, l1, v), m1 = lerp(l2, l3, v), G = [lerp(lerp(d1 - d0, d3 - d2, v), lerp(d5 - d4, d7 - d6, v), z), lerp(l1 - l0, l3 - l2, z), m1 - m0], l = Math.hypot(...G) || 1, dist = lerp(m0, m1, z);
    G[0] /= l; G[1] /= l; G[2] /= l; at[0] = X - G[0] * dist; at[1] = Y - G[1] * dist; at[2] = Z - G[2] * dist;
    const gs = G[0] * g[0] + G[2] * g[2], gt = G[0] * ax[0] + G[2] * ax[2], S = Math.sin(f), C = Math.cos(f), us = gs * C - G[1] * S; n[0] = g[0] * us + ax[0] * gt; n[1] = gs * S + G[1] * C; n[2] = g[2] * us + ax[2] * gt; this.gap = dist; return true;
  }

  /** Height of the lowest point of the tread for a set of bone matrices. */
  lowest(M) { const b = Shoe.raise(M, this.fi, this.ti), o = this.fi * 12, F = this.foot, q = [0, 0, 0]; let lo = 9; for (const p of this.sole) { this.curve(p, b, q, 0); lo = Math.min(lo, M[o + 4] * (q[0] - F[0]) + M[o + 5] * (q[1] - F[1]) + M[o + 6] * (q[2] - F[2]) + M[o + 7]); } return lo; }
}
