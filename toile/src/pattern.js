import { lerp, clamp, rng, sub } from './math.js?v=4ea5ca5747';

const d2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Smooth curve through points (Catmull-Rom), densely sampled. */
export function curve(...p) {
  if (p.length < 3) return p;
  const out = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(i - 1, 0)], b = p[i], c = p[i + 1], d = p[Math.min(i + 2, p.length - 1)];
    for (let k = 0; k < 12; k++) {
      const t = k / 12, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3)));
    }
  }
  out.push(p.at(-1));
  return out;
}
export const polyLen = p => { let s = 0; for (let i = 1; i < p.length; i++) s += d2(p[i - 1], p[i]); return s; };
function resample(p, n) {
  const L = polyLen(p), out = [p[0]]; let i = 1, acc = 0;
  for (let k = 1; k < n; k++) {
    const want = L * k / n;
    while (i < p.length - 1 && acc + d2(p[i - 1], p[i]) < want) { acc += d2(p[i - 1], p[i]); i++; }
    const t = (want - acc) / (d2(p[i - 1], p[i]) || 1);
    out.push([lerp(p[i - 1][0], p[i][0], t), lerp(p[i - 1][1], p[i][1], t)]);
  }
  out.push(p.at(-1));
  return out;
}
/** The outline of a panel, for asking how near a point is and whether it lies inside. Runs of segments share a box, so most are passed over unseen. */
export class Border {
  /** kinds: what each segment is, 'hem', 'join' or a kind of seam; low: which belong to the bottom hem. */
  constructor(poly, kinds, low) {
    const N = this.N = poly.length, S = this.S = new Float64Array(N * 5), K = this.K = new Uint8Array(N), B = this.B = new Float64Array(Math.ceil(N / RUN) * 4);
    for (let j = 0; j < N; j++) {
      const [x, y] = poly[j], [u, v] = poly[(j + 1) % N], ex = u - x, ey = v - y, o = (j / RUN | 0) * 4; S.set([x, y, ex, ey, 1 / (ex * ex + ey * ey || 1)], j * 5); K[j] = Border.ANY | (kinds[j] === 'join' ? 0 : kinds[j] === 'hem' ? Border.HEM : Border.SEAM) | (low?.[j] ? Border.LOW : 0);
      if (j % RUN === 0) { B[o] = B[o + 2] = x; B[o + 1] = B[o + 3] = y; } B[o] = Math.min(B[o], x, u); B[o + 1] = Math.min(B[o + 1], y, v); B[o + 2] = Math.max(B[o + 2], x, u); B[o + 3] = Math.max(B[o + 3], y, v);
    }
  }
  /** Distance to the nearest segment of these kinds, or cap if none is nearer than that. */
  away(x, y, kinds, cap) {
    const { S, K, B, N } = this; let best = cap * cap;
    for (let j = 0, b = 0; j < N; j += RUN, b += 4) {
      const gx = x < B[b] ? B[b] - x : x > B[b + 2] ? x - B[b + 2] : 0, gy = y < B[b + 1] ? B[b + 1] - y : y > B[b + 3] ? y - B[b + 3] : 0; if (gx * gx + gy * gy >= best) continue;
      for (let k = j, z = Math.min(N, j + RUN); k < z; k++) { if (!(K[k] & kinds)) continue; const o = k * 5, px = x - S[o], py = y - S[o + 1], ex = S[o + 2], ey = S[o + 3]; let t = (px * ex + py * ey) * S[o + 4]; t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = px - ex * t, dy = py - ey * t, d = dx * dx + dy * dy; if (d < best) best = d; }
    }
    return Math.sqrt(best);
  }
  holds(x, y) {
    const { S, B, N } = this; let c = false;
    for (let j = 0, b = 0; j < N; j += RUN, b += 4) { if (y < B[b + 1] || y > B[b + 3] || x > B[b + 2]) continue; for (let k = j, z = Math.min(N, j + RUN); k < z; k++) { const n = (k + 1) % N * 5, yj = S[k * 5 + 1], yi = S[n + 1]; if (yi > y !== yj > y && x < (S[k * 5] - S[n]) * (y - yi) / (yj - yi) + S[n]) c = !c; } }
    return c;
  }
}
const RUN = 12; Object.assign(Border, { SEAM: 1, HEM: 2, LOW: 4, ANY: 8 });

/** Sweep Bowyer-Watson. */
function delaunay(P) {
  const n = P.length, o = P.map((_, i) => i).sort((a, b) => P[a][0] - P[b][0]);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [x, y] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const D = Math.max(x1 - x0, y1 - y0) || 1, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const Q = P.concat([[mx - 30 * D, my - D], [mx, my + 30 * D], [mx + 30 * D, my - D]]);
  const circ = (i, j, k) => {
    const [ax, ay] = Q[i], bx = Q[j][0] - ax, by = Q[j][1] - ay, cx = Q[k][0] - ax, cy = Q[k][1] - ay, d = 2 * (bx * cy - by * cx);
    const b = bx * bx + by * by, c = cx * cx + cy * cy, ux = (cy * b - by * c) / d, uy = (bx * c - cx * b) / d;
    return { i, j, k, x: ax + ux, y: ay + uy, r: ux * ux + uy * uy };
  };
  let open = [circ(n, n + 1, n + 2)]; const done = [], from = [], to = [];
  for (const v of o) {
    const [x, y] = Q[v], keep = []; let m = 0;
    for (const t of open) {
      const dx = x - t.x, dy = y - t.y;
      if (dx > 0 && dx * dx > t.r) { done.push(t); continue; }
      if (dx * dx + dy * dy - t.r > 1e-14) { keep.push(t); continue; }
      for (let s = 0; s < 3; s++) { // an edge two of these triangles share falls away
        const a = s === 0 ? t.i : s === 1 ? t.j : t.k, b = s === 0 ? t.j : s === 1 ? t.k : t.i; let e = 0; while (e < m && !(from[e] === b && to[e] === a || from[e] === a && to[e] === b)) e++;
        if (e < m) from[e] = to[e] = -1; else { from[m] = a; to[m++] = b; }
      }
    }
    for (let e = 0; e < m; e++) if (from[e] >= 0) { const t = circ(from[e], to[e], v); if (isFinite(t.r)) keep.push(t); }
    open = keep;
  }
  return done.concat(open).filter(t => t.i < n && t.j < n && t.k < n).map(t => [t.i, t.j, t.k]);
}

/**
 * A garment under construction: flat panels, the seams that join them and
 * where each panel starts out on the body.
 *
 * panel(name, edges, place, st)
 *   edges  [[edge name, polyline], ...] closed, in order
 *   place  (x, y, g) => [X, Y, Z], g = extra distance off the body
 *   st     (x, y) => normalised coordinates, used to carry a drape over to a resized panel
 */
export class Draft {
  constructor(h) { this.h = h; this.panels = []; this.seams = []; this.marks = []; this.pins = []; }
  panel(name, edges, place, st, opt = {}) {
    this.panels.push({ name, edges: edges.map(([n, p]) => ({ name: n, pts: p, n: 0 })), place, st: st || ((x, y) => [x, y]), ...opt });
  }
  /** Buttons and other fittings: r = radius in metres, at panel coordinates x, y. */
  button(panel, x, y, r = .006, kind = 'button', turn = 0) { this.marks.push({ panel, x, y, r, kind, turn }); }
  /** Holds a point of one panel on top of a point of another, as a closed button does. */
  pin(over, a, under, b) { this.pins.push([[over, ...a], [under, ...b]]); }
  edge(ref) { const [p, e] = ref.split('.'); const P = this.panels.find(q => q.name === p), E = P?.edges.find(q => q.name === e); if (!E) throw Error('no edge ' + ref); return E; }
  /** Edges are matched start to start; prefix the second with '-' to reverse it. */
  sew(a, b, kind = 'seam') {
    const rev = b[0] === '-'; if (rev) b = b.slice(1);
    this.seams.push({ a: this.edge(a), b: this.edge(b), rev, kind });
  }

  build() {
    const { h } = this, rand = rng(7);
    for (const p of this.panels) for (const e of p.edges) { e.n = e.exact || Math.max(1, Math.round(polyLen(e.pts) / Math.min(h, p.fine || h))); e.kind = 'hem'; }
    for (let k = 0; k < 4; k++) for (const s of this.seams) s.a.n = s.b.n = Math.max(s.a.n, s.b.n);
    for (const s of this.seams) s.a.kind = s.b.kind = s.kind;

    const uv = [], tex = [], st = [], start = [], tri = [], dS = [], dH = [], dL = [], panelOf = [];
    this.panels.forEach((p, pi) => {
      const base = uv.length, poly = [], kinds = [];
      for (const e of p.edges) {
        e.first = base + poly.length;
        const r = resample(e.pts, e.n);
        for (let i = 0; i < e.n; i++) { poly.push(r[i]); kinds.push(e.kind); }
      }
      const N = poly.length, low = p.edges.flatMap(e => Array(e.n).fill(e.name === 'hem' && e.kind === 'hem')), h = Math.min(this.h, p.fine || 9), rim = new Border(poly, kinds, low);
      p.edges.forEach((e, i) => { e.ids = Array.from({ length: e.n + 1 }, (_, k) => base + (e.first - base + k) % N); });
      const pts = poly.slice();
      if (p.grid) for (const q of p.grid(h)) pts.push(q);
      else {
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const [x, y] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        const dy = h * .866, cols = Math.ceil((x1 - x0) / 2 / h) + 1, cx = (x0 + x1) / 2;
        let row = 0; const fix = p.fix ? p.fix(h) : []; pts.push(...fix); // points the mesh has to have
        for (let y = y0 + dy * .8; y < y1; y += dy, row++) for (let i = -cols; i <= cols; i++) {
          const q = [cx + (i + (row & 1) / 2) * h + (rand() - .5) * h * .16, y + (rand() - .5) * h * .16];
          if (!rim.holds(q[0], q[1]) || fix.some(f => d2(f, q) < .62 * h)) continue;
          if (rim.away(q[0], q[1], Border.ANY, .6 * h) > .55 * h) pts.push(q);
        }
      }
      // Hair-thin offsets keep straight boundaries from producing sliver triangles.
      const J = pts.map(([x, y]) => [x + (rand() - .5) * 1e-6, y + (rand() - .5) * 1e-6]);
      let sign = 0; const T = [];
      for (const [a, b, c] of delaunay(J)) {
        const A = pts[a], B = pts[b], C = pts[c], ar = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
        if (Math.abs(ar) < h * h * .02) continue;
        if (!rim.holds((A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3)) continue;
        T.push(ar > 0 ? [a, b, c] : [a, c, b]);
      }
      const at = pts.map(q => p.place(q[0], q[1], 0)), out = pts.map(q => p.place(q[0], q[1], .01));
      for (const [a, b, c] of T) {
        const u = sub(at[b], at[a]), v = sub(at[c], at[a]);
        sign += (u[1] * v[2] - u[2] * v[1]) * (out[a][0] - at[a][0]) + (u[2] * v[0] - u[0] * v[2]) * (out[a][1] - at[a][1]) + (u[0] * v[1] - u[1] * v[0]) * (out[a][2] - at[a][2]);
      }
      for (const [a, b, c] of T) sign >= 0 ? tri.push(base + a, base + b, base + c) : tri.push(base + a, base + c, base + b);
      pts.forEach((q, i) => {
        uv.push(q); tex.push(p.tex ? p.tex(q[0], q[1]) : q); st.push(p.st(q[0], q[1])); start.push(at[i]); dS.push(rim.away(q[0], q[1], Border.SEAM, .05)); dH.push(rim.away(q[0], q[1], Border.HEM, .05)); dL.push(rim.away(q[0], q[1], Border.LOW, .12)); panelOf.push(pi);
      });
      p.outline = poly; p.kinds = kinds; p.rim = rim; p.count = uv.length - base; p.base = base;
    });

    // weld seams
    const par = uv.map((_, i) => i), find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    for (const s of this.seams) for (let i = 0; i <= s.a.n; i++) {
      const a = find(s.a.ids[i]), b = find(s.b.ids[s.rev ? s.b.n - i : i]);
      if (a !== b) par[Math.max(a, b)] = Math.min(a, b);
    }
    const id = new Int32Array(uv.length).fill(-1), part = new Uint32Array(uv.length); let n = 0;
    for (let i = 0; i < uv.length; i++) { const r = find(i); if (id[r] < 0) id[r] = n++; part[i] = id[r]; }
    const x = new Float32Array(n * 3), cnt = new Float32Array(n);
    for (let i = 0; i < uv.length; i++) { const p = part[i]; cnt[p]++; for (let k = 0; k < 3; k++) x[p * 3 + k] += start[i][k]; }
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) x[i * 3 + k] /= cnt[i];

    const spot = ([name, X, Y]) => { // the three particles round a point of a panel, and their shares
      const k = this.panels.findIndex(p => p.name === name); let best = -1e9, out;
      for (let t = 0; t < tri.length; t += 3) { if (panelOf[tri[t]] !== k) continue; const [a, b, c] = [uv[tri[t]], uv[tri[t + 1]], uv[tri[t + 2]]], x1 = b[0] - a[0], y1 = b[1] - a[1], x2 = c[0] - a[0], y2 = c[1] - a[1], d = x1 * y2 - x2 * y1, u = ((X - a[0]) * y2 - x2 * (Y - a[1])) / d, v = (x1 * (Y - a[1]) - (X - a[0]) * y1) / d, m = Math.min(u, v, 1 - u - v); if (m > best) { best = m; out = { i: [part[tri[t]], part[tri[t + 1]], part[tri[t + 2]]], w: [1 - u - v, u, v] }; } }
      return out;
    };
    const free = new Set(); // hinges with no bending stiffness: collar rolls
    for (const s of this.seams) if (s.kind === 'fold') for (let i = 0; i < s.a.n; i++) { const a = part[s.a.ids[i]], b = part[s.a.ids[i + 1]]; free.add(a < b ? a * 65536 + b : b * 65536 + a); }
    const edgeIds = {};
    for (const p of this.panels) for (const e of p.edges) edgeIds[p.name + '.' + e.name] = e.ids.map(i => part[i]);
    return {
      n, x, part, uv: Float32Array.from(uv.flat()), tex: Float32Array.from(tex.flat()), st: Float32Array.from(st.flat()), marks: this.marks.map(m => ({ ...m, panel: this.panels.findIndex(p => p.name === m.panel) })), panelOf: Uint8Array.from(panelOf),
      rtri: Uint32Array.from(tri), tri: Uint32Array.from(tri, i => part[i]), dS: Float32Array.from(dS), dH: Float32Array.from(dH), dL: Float32Array.from(dL), // to the nearest seam, the nearest edge and the bottom hem
      pins: this.pins.map(p => p.map(spot)), edgeIds, free, panels: this.panels.map(p => ({ name: p.name, label: p.label, rib: p.rib, stiff: p.stiff, firm: p.firm, trim: p.trim, pleat: p.pleat, gather: p.gather, lift: p.lift, lap: p.lap, narrow: p.narrow, placket: p.placket, base: p.base, count: p.count, outline: p.outline, kinds: p.kinds, rim: p.rim, edges: p.edges.map(e => ({ name: e.name, kind: e.kind, len: polyLen(e.pts), pts: e.pts })) })),
    };
  }
}

/** Carries positions x (3 per particle) and velocities from one drape of a garment to a re-cut one, or, with same, to another mesh of the very same pattern. */
export function transfer(from, x, v, to, same) {
  const X = new Float32Array(to.n * 3), V = new Float32Array(to.n * 3), cnt = new Float32Array(to.n);
  const byName = Object.fromEntries(from.panels.map((p, i) => [p.name, i]));
  const G = 24, bins = from.panels.map(() => null), tb = from.panels.map(() => []);
  for (let t = 0; t < from.rtri.length; t += 3) tb[from.panelOf[from.rtri[t]]].push(t);
  const S = same ? from.uv : from.st, Z = same ? to.uv : to.st;
  const prep = p => {
    let a = [1e9, 1e9], b = [-1e9, -1e9];
    const P = from.panels[p];
    for (let i = P.base; i < P.base + P.count; i++) for (let k = 0; k < 2; k++) { a[k] = Math.min(a[k], S[i * 2 + k]); b[k] = Math.max(b[k], S[i * 2 + k]); }
    const cell = Array.from({ length: G * G }, () => []), w = [0, 1].map(k => (b[k] - a[k]) / G || 1);
    const ix = (v, k) => clamp(Math.floor((v - a[k]) / w[k]), 0, G - 1);
    for (const t of tb[p]) {
      const c = [0, 1, 2].map(k => from.rtri[t + k] * 2), r = [0, 1].map(k => [ix(Math.min(...c.map(i => S[i + k])), k), ix(Math.max(...c.map(i => S[i + k])), k)]);
      for (let i = r[0][0]; i <= r[0][1]; i++) for (let j = r[1][0]; j <= r[1][1]; j++) cell[j * G + i].push(t);
    }
    return bins[p] = { cell, ix };
  };
  for (let i = 0; i < to.part.length; i++) {
    const p = byName[to.panels[to.panelOf[i]].name];
    if (p === undefined) return null;
    const { cell, ix } = bins[p] || prep(p), s = Z[i * 2], t = Z[i * 2 + 1];
    let best = -1e9, bt = -1, bw = null;
    const gi = ix(s, 0), gj = ix(t, 1);
    for (let r = 0; r < G && (bt < 0 || r < 2 && best < (same ? 0 : -.02)); r++)
      for (let a = Math.max(0, gi - r); a <= Math.min(G - 1, gi + r); a++) for (let b = Math.max(0, gj - r); b <= Math.min(G - 1, gj + r); b++) {
        if (Math.max(Math.abs(a - gi), Math.abs(b - gj)) !== r) continue;
        for (const tr of cell[b * G + a]) {
          const A = from.rtri[tr] * 2, B = from.rtri[tr + 1] * 2, C = from.rtri[tr + 2] * 2;
          const x1 = S[B] - S[A], y1 = S[B + 1] - S[A + 1], x2 = S[C] - S[A], y2 = S[C + 1] - S[A + 1], d = x1 * y2 - x2 * y1;
          if (Math.abs(d) < 1e-12) continue;
          const px = s - S[A], py = t - S[A + 1], u = (px * y2 - x2 * py) / d, w = (x1 * py - px * y1) / d, m = Math.min(u, w, 1 - u - w);
          if (same && m < 0) { // just off the edge: the nearest point of the cloth, never a guess beyond it
            for (const [p, q, k] of [[A, B, 0], [B, C, 1], [C, A, 2]]) { const ex = S[q] - S[p], ey = S[q + 1] - S[p + 1], f = clamp(((s - S[p]) * ex + (t - S[p + 1]) * ey) / (ex * ex + ey * ey || 1), 0, 1), D = -Math.hypot(s - S[p] - ex * f, t - S[p + 1] - ey * f); if (D > best) { best = D; bt = tr; bw = [0, 0, 0]; bw[k] = 1 - f; bw[(k + 1) % 3] = f; } }
          } else if (m > best) { best = m; bt = tr; bw = [1 - u - w, u, w]; }
        }
      }
    if (bt < 0) return null;
    // keep extrapolation past the old hem gentle
    bw = bw.map(w => clamp(w, -1.5, 2.5)); const sum = bw[0] + bw[1] + bw[2]; bw = bw.map(w => w / sum);
    const q = to.part[i]; cnt[q]++;
    for (let k = 0; k < 3; k++) { const a = from.part[from.rtri[bt + k]] * 3; for (let c = 0; c < 3; c++) { X[q * 3 + c] += x[a + c] * bw[k]; V[q * 3 + c] += v[a + c] * bw[k]; } }
  }
  for (let i = 0; i < to.n; i++) for (let c = 0; c < 3; c++) { X[i * 3 + c] /= cnt[i]; V[i * 3 + c] /= cnt[i]; }
  return { x: X, v: V };
}
