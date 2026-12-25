import { smooth } from './math.js?v=19c3399380';
import { Border } from './pattern.js?v=19c3399380';
import { triPoint, R as At } from './cloth.js?v=19c3399380';
const SINK = .008, PULL = 9, PUSH = 22, NEAR = .2; // how fast creases flatten under tension and deepen where cloth is pushed together
const CLEAR = .002, LIFT = .008, SHOD = .014, LACE = .005, LAP = .0015, OVER = .012, HEM = .01; // m off the skin, and the most a drawn point is moved for it; the same for cloth behind its waistband, and how far below the band it starts

/** Distance on the flat pattern from q to the nearest open edge (hem) or sewn seam of a panel, up to 50 mm. */
const away = (p, q, hem) => p.rim.away(q[0], q[1], hem ? Border.HEM : Border.SEAM, .05);

/**
 * Render surface for one garment: a single Loop subdivision of the simulated
 * mesh. Pressed creases stay sharp and panel coordinates stay apart at seams.
 */
export class Surface {
  constructor(m) { this.spot = [0, 0, 0]; this.way = [0, 0, 0];
    this.crease = 0;
    this.sink = m.tucked ? SINK * 1.6 : SINK;
    const { tri, rtri, part, n, uv: U } = m, E = new Map(), key = (a, b) => a < b ? a * 65536 + b : b * 65536 + a;
    let ne = 0; const ends = [], opp = [], hard = [];
    const pleat = m.panels.map(p => p.pleat), line = i => pleat[m.panelOf[i]] ? pleat[m.panelOf[i]].line(U[i * 2], U[i * 2 + 1]) : -1;
    const ln = pleat.some(Boolean) ? Int32Array.from(part, (_, i) => line(i)) : null, facet = new Int32Array(tri.length / 3);
    for (let t = 0; t < tri.length; t += 3) {
      const p = pleat[m.panelOf[rtri[t]]]; if (p) facet[t / 3] = p.facet((U[rtri[t] * 2] + U[rtri[t + 1] * 2] + U[rtri[t + 2] * 2]) / 3, (U[rtri[t] * 2 + 1] + U[rtri[t + 1] * 2 + 1] + U[rtri[t + 2] * 2 + 1]) / 3) + 1;
      for (let k = 0; k < 3; k++) {
        const a = tri[t + k], b = tri[t + (k + 1) % 3], c = tri[t + (k + 2) % 3], q = key(a, b); let e = E.get(q);
        if (e === undefined) { E.set(q, e = ne++); ends.push(a, b); opp.push(c, -1); hard.push(0); } else opp[e * 2 + 1] = c;
        if (ln && ln[rtri[t + k]] >= 0 && ln[rtri[t + k]] === ln[rtri[t + (k + 1) % 3]]) hard[e] = 1;
      }
    }
    this.n = n; this.ne = ne; this.ends = Uint32Array.from(ends); this.opp = Int32Array.from(opp); this.hard = Uint8Array.from(hard, (h, e) => h || opp[e * 2 + 1] < 0 ? 1 : 0);
    const S = this.rs = new Uint32Array(n + 1), bd = this.bd = new Int32Array(n * 2).fill(-1), cnt = new Uint8Array(n), soft = new Uint8Array(n);
    for (const v of ends) S[v + 1]++; for (let i = 0; i < n; i++) S[i + 1] += S[i];
    this.ring = new Uint32Array(ends.length); const at = S.slice();
    for (let e = 0; e < ne; e++) {
      const a = ends[e * 2], b = ends[e * 2 + 1]; this.ring[at[a]++] = b; this.ring[at[b]++] = a; if (hard[e]) soft[a] = soft[b] = 1;
      if (this.hard[e]) for (const [u, v] of [[a, b], [b, a]]) { if (cnt[u] < 2) bd[u * 2 + cnt[u]] = v; cnt[u]++; }
    }
    this.rule = Uint8Array.from(cnt, c => c < 2 ? 0 : c === 2 ? 1 : 2);
    // a sewn seam is smoothed along its own line only: pulled about by the uneven mesh on either side it would zigzag
    const first = new Map(), sew = this.sew = new Uint8Array(ne), sc = new Uint8Array(n), sb = new Int32Array(n * 2).fill(-1);
    for (let t = 0; t < rtri.length; t += 3) for (let k = 0; k < 3; k++) {
      const i = rtri[t + k], j = rtri[t + (k + 1) % 3], e = E.get(key(part[i], part[j])), p = m.panelOf[i], was = first.get(e); if (was === undefined) { first.set(e, i + j); continue; }
      if (was === i + j || hard[e] || pleat[p]) continue; const d = away(m.panels[p], [(U[i * 2] + U[j * 2]) / 2, (U[i * 2 + 1] + U[j * 2 + 1]) / 2], false); if (d < 1e-4) sew[e] = 1;
    }
    for (let e = 0; e < ne; e++) if (sew[e]) for (const [u, v] of [[ends[e * 2], ends[e * 2 + 1]], [ends[e * 2 + 1], ends[e * 2]]]) { if (sc[u] < 2) sb[u * 2 + sc[u]] = v; sc[u]++; }
    for (let i = 0; i < n; i++) if (!this.rule[i] && sc[i] === 2) { this.rule[i] = 1; bd[i * 2] = sb[i * 2]; bd[i * 2 + 1] = sb[i * 2 + 1]; }

    // pattern coordinates follow the same smoothing as the cloth, or straight stripes would ripple with the mesh
    const near = new Map(), over = new Map(), solo = new Int32Array(n).fill(-1), ck = (i, j) => i < j ? i * 131072 + j : j * 131072 + i, put = (M, k, v) => M.get(k)?.add(v) || M.set(k, new Set([v]));
    for (let t = 0; t < rtri.length; t += 3) for (let k = 0; k < 3; k++) { const i = rtri[t + k], j = rtri[t + (k + 1) % 3], o = rtri[t + (k + 2) % 3], p = part[i]; solo[p] = solo[p] === -1 || solo[p] === i ? i : -2; put(near, i, j); put(near, j, i); put(over, ck(i, j), o); }
    const flat = (A, i, j, c, w = 2) => {
      const a = A[i * w + c], b = A[j * w + c];
      if (i === j) { const s = part[i]; if (solo[s] < 0 || this.rule[s]) return a; const N = near.get(i), v = N.size, B = v === 3 ? .1875 : .375 / v; let q = 0; for (const x of N) q += A[x * w + c]; return a * (1 - v * B) + q * B; }
      const O = over.get(ck(i, j)); if (O.size < 2 || this.hard[E.get(key(part[i], part[j]))]) return (a + b) / 2; const [x, y] = O; return (a + b) * .375 + (A[x * w + c] + A[y * w + c]) * .125;
    };

    const src = [], uv = [], tex = [], dS = [], dH = [], hem = [], pn = [], grp = [], ids = new Map(), groups = new Map(), nt = tri.length;
    const R = this.index = new Uint32Array(nt * 4), T = this.tri = new Uint32Array(nt * 4), rim = [];
    const FN = facet.reduce((a, b) => Math.max(a, b), 0) + 2, vert = (i, j, f) => { // render vertex for corner i (or the middle of i-j) on facet f
      const s = i === j ? part[i] : n + E.get(key(part[i], part[j])), sharp = i === j ? soft[s] : hard[s - n], k = (i < j ? i * 131072 + j : j * 131072 + i) * FN + (sharp ? f + 1 : 0);
      let r = ids.get(k); if (r !== undefined) return r; ids.set(k, r = src.length); src.push(s);
      uv.push(flat(U, i, j, 0), flat(U, i, j, 1)); tex.push(flat(m.tex, i, j, 0), flat(m.tex, i, j, 1));
      { // measured where the point ended up: averages would leave seams and borders ragged
        const s0 = (m.dS[i] + m.dS[j]) / 2, h0 = (m.dH[i] + m.dH[j]) / 2, q = uv.slice(-2), P = m.panels[m.panelOf[i]]; dS.push(s0 < .05 ? away(P, q, false) : s0); dH.push(h0 < .05 ? away(P, q, true) : h0);
      } hem.push(flat(m.dL, i, j, 0, 1)); pn.push(m.panelOf[i]);
      const gk = s * FN + (sharp ? f + 1 : 0); let g = groups.get(gk); if (g === undefined) groups.set(gk, g = groups.size); grp.push(g); return r;
    };
    for (let t = 0, o = 0; t < nt; t += 3) {
      const f = facet[t / 3], [a, b, c] = [rtri[t], rtri[t + 1], rtri[t + 2]], A = vert(a, a, f), B = vert(b, b, f), C = vert(c, c, f), ab = vert(a, b, f), bc = vert(b, c, f), ca = vert(c, a, f);
      for (const v of [A, ab, ca, ab, B, bc, ca, bc, C, ab, bc, ca]) { R[o] = v; T[o++] = src[v]; }
      for (const [i, j, I, J, M] of [[a, b, A, B, ab], [b, c, B, C, bc], [c, a, C, A, ca]]) if (opp[E.get(key(part[i], part[j])) * 2 + 1] < 0) rim.push(I, M, M, J);
    }
    this.count = src.length; this.src = Uint32Array.from(src); this.group = Uint32Array.from(grp); this.turn = R.map(v => grp[v] * 3); this.NG = new Float32Array(groups.size * 3);
    this.uv = Float32Array.from(uv); this.tex = Float32Array.from(tex); this.hem = Float32Array.from(hem); this.panel = Uint8Array.from(pn); this.rim = Uint32Array.from(rim);
    this.edge = new Float32Array(src.length * 2); for (let i = 0; i < src.length; i++) { this.edge[i * 2] = dS[i]; this.edge[i * 2 + 1] = dH[i]; }
    // gathered seams: how far along a point lies, how far below one and above the next, and how much fuller than the seam the cloth is
    this.gather = m.panels.some(p => p.gather) ? new Float32Array(src.length * 4) : null;
    if (this.gather) for (let i = 0; i < src.length; i++) { const f = m.panels[pn[i]].gather; if (f) this.gather.set(f(uv[i * 2], uv[i * 2 + 1]), i * 4); }
    // quilted channels stand away from the cloth between their stitching lines
    if (m.quilt) {
      const { pitch, loft } = m.quilt, H = this.puff = new Float32Array(n + ne); this.PN = new Float32Array((n + ne) * 3);
      for (let i = 0; i < src.length; i++) {
        const x = uv[i * 2], y = uv[i * 2 + 1], P = m.panels[pn[i]]; if (P.rib) continue; const a = Math.abs(Math.sin(Math.PI * (y / pitch + (P.name.startsWith('Sleeve') ? .3 : 0)))), row = Math.floor(y / pitch);
        H[src[i]] = loft * Math.sqrt(a) * (.86 + .09 * Math.sin(x * 61 + row * 2.4) + .07 * Math.sin(x * 143 + row * 5.1 + 1)) * Math.min(1, .25 + Math.min(dS[i], dH[i]) / .016);
      }
    }
    if (m.creases) {
      const f = m.creases(this.uv, pn), W = this.wear = new Float32Array(n + ne), c = new Uint8Array(n + ne); this.PN ||= new Float32Array((n + ne) * 3);
      for (let i = 0; i < src.length; i++) { const e = Math.min(1, dH[i] / .045); W[src[i]] += f[i] * e * e * (3 - 2 * e); c[src[i]]++; } for (let i = 0; i < n + ne; i++) W[i] /= c[i] || 1;
    }
    this.P = new Float32Array((n + ne) * 3); this.X = new Float32Array(n + ne); this.V = new Float32Array(n + ne);
    this.marks = m.marks.map(k => this.locate(k)).filter(Boolean); this.lap = m.x ? this.lapped(m, src, pn) : null;
  }

  /** A waistband lies over the cloth sewn into it: for each drawn point of that cloth near the band's bottom edge, the spot of the band before it and how firmly it is tucked in. */
  lapped(m, src, pn) {
    const B = m.panels.findIndex(p => p.name === 'Band'); if (B < 0 || m.panels.length < 2) return null;
    const { n, ne, ends, tri } = this, X = new Float32Array((n + ne) * 3), own = new Uint8Array(n + ne), low = [], at = [], w = []; X.set(m.x);
    for (let e = 0; e < ne; e++) for (let k = 0; k < 3; k++) X[(n + e) * 3 + k] = (m.x[ends[e * 2] * 3 + k] + m.x[ends[e * 2 + 1] * 3 + k]) / 2;
    for (let i = 0; i < src.length; i++) own[src[i]] |= pn[i] === B ? 1 : 2;
    let y0 = 9; for (let i = 0; i < n + ne; i++) if (own[i] === 1) y0 = Math.min(y0, X[i * 3 + 1]);
    for (let t = 0; t < tri.length; t += 3) if (own[tri[t]] === 1 && own[tri[t + 1]] === 1 && own[tri[t + 2]] === 1 && Math.min(X[tri[t] * 3 + 1], X[tri[t + 1] * 3 + 1], X[tri[t + 2] * 3 + 1]) < y0 + .02) low.push(t);
    for (let i = 0; i < n + ne; i++) if (own[i] === 2 && X[i * 3 + 1] > y0 - HEM) {
      const x = X[i * 3], y = X[i * 3 + 1], z = X[i * 3 + 2]; let d = 9, a, b, c, u, v, q;
      for (const t of low) { const l = triPoint(x, y, z, X, tri[t], tri[t + 1], tri[t + 2]); if (l < d) { d = l; a = tri[t]; b = tri[t + 1]; c = tri[t + 2]; u = At.u; v = At.v; q = At.w; } }
      at.push(i, a, b, c); w.push(u, v, q, smooth(y0 - HEM, y0 - .002, y));
    }
    for (let i = 0; i < src.length; i++) if (own[src[i]] === 2 && X[src[i] * 3 + 1] > y0 - .045) this.edge[i * 2 + 1] = .05; // sewn in, so not hemmed there
    return at.length ? { at: Uint32Array.from(at), w: Float32Array.from(w) } : null;
  }

  locate(k) {
    const { index: R, uv, panel } = this; let best = -1e9, out = null;
    for (let t = 0; t < R.length; t += 3) {
      const a = R[t], b = R[t + 1], c = R[t + 2]; if (panel[a] !== k.panel) continue;
      const x1 = uv[b * 2] - uv[a * 2], y1 = uv[b * 2 + 1] - uv[a * 2 + 1], x2 = uv[c * 2] - uv[a * 2], y2 = uv[c * 2 + 1] - uv[a * 2 + 1], d = x1 * y2 - x2 * y1, px = k.x - uv[a * 2], py = k.y - uv[a * 2 + 1], u = (px * y2 - x2 * py) / d, v = (x1 * py - px * y1) / d, m = Math.min(u, v, 1 - u - v);
      if (m > best) { // up: weights that give the pattern's own upward direction, turned by k.turn
        const X = -Math.sin(k.turn || 0), Y = Math.cos(k.turn || 0), p = (X * y2 - x2 * Y) / d, q = (x1 * Y - X * y1) / d; best = m; out = { ...k, v: [a, b, c], w: [1 - u - v, u, v], up: [-p - q, p, q] }; if (m >= 0) break; }
    }
    return out;
  }

  /** x: solver positions, o: first particle. Writes render positions, normals and strain. */
  update(x, o, strain, cover, sunk, pos, nrm, str, at, ease = .15, skin = null, feet = null) {
    const { n, ne, ends, opp, hard, sew, rs, ring, bd, rule, P, X, V, src, count, tri, turn, group, NG, crease } = this, wear = crease ? this.wear : null;
    for (let i = 0; i < n; i++) {
      const a = (o + i) * 3, q = i * 3, r = rule[i];
      if (r === 2) { P[q] = x[a]; P[q + 1] = x[a + 1]; P[q + 2] = x[a + 2]; }
      else if (r === 1) { const b = (o + bd[i * 2]) * 3, c = (o + bd[i * 2 + 1]) * 3; for (let k = 0; k < 3; k++) P[q + k] = x[a + k] * .75 + (x[b + k] + x[c + k]) * .125; }
      else {
        const s = rs[i], e = rs[i + 1], v = e - s, B = v === 3 ? .1875 : .375 / v; let X0 = 0, Y0 = 0, Z0 = 0;
        for (let k = s; k < e; k++) { const j = (o + ring[k]) * 3; X0 += x[j]; Y0 += x[j + 1]; Z0 += x[j + 2]; }
        const w = 1 - v * B; P[q] = x[a] * w + X0 * B; P[q + 1] = x[a + 1] * w + Y0 * B; P[q + 2] = x[a + 2] * w + Z0 * B;
      }
      X[i] = strain ? strain[o + i] : 0; V[i] = cover ? cover[o + i] : 0;
    }
    for (let e = 0; e < ne; e++) {
      const a = (o + ends[e * 2]) * 3, b = (o + ends[e * 2 + 1]) * 3, q = (n + e) * 3;
      if (hard[e] || sew[e]) { P[q] = (x[a] + x[b]) * .5; P[q + 1] = (x[a + 1] + x[b + 1]) * .5; P[q + 2] = (x[a + 2] + x[b + 2]) * .5; }
      else { const c = (o + opp[e * 2]) * 3, f = (o + opp[e * 2 + 1]) * 3; P[q] = (x[a] + x[b]) * .375 + (x[c] + x[f]) * .125; P[q + 1] = (x[a + 1] + x[b + 1]) * .375 + (x[c + 1] + x[f + 1]) * .125; P[q + 2] = (x[a + 2] + x[b + 2]) * .375 + (x[c + 2] + x[f + 2]) * .125; }
      X[n + e] = (X[ends[e * 2]] + X[ends[e * 2 + 1]]) / 2; V[n + e] = Math.max(V[ends[e * 2]], V[ends[e * 2 + 1]]);
    }
    // a flat triangle cuts through round skin between its corners: drawn points are lifted clear of the curve
    if (skin) {
      for (let i = 0; i < n; i++) {
        const a = (o + i) * 6, q = i * 3, X0 = skin[a + 3], Y0 = skin[a + 4], Z0 = skin[a + 5]; if (!(X0 || Y0 || Z0) || V[i] > .01) continue;
        const d = CLEAR - (P[q] - skin[a]) * X0 - (P[q + 1] - skin[a + 1]) * Y0 - (P[q + 2] - skin[a + 2]) * Z0; if (d > 0) { const l = Math.min(d, LIFT); P[q] += X0 * l; P[q + 1] += Y0 * l; P[q + 2] += Z0 * l; }
      }
      for (let e = 0; e < ne; e++) {
        const a = (o + ends[e * 2]) * 6, b = (o + ends[e * 2 + 1]) * 6, q = (n + e) * 3; if (V[n + e] > .01) continue;
        const mx = skin[a + 3] + skin[b + 3], my = skin[a + 4] + skin[b + 4], mz = skin[a + 5] + skin[b + 5], l = Math.sqrt(mx * mx + my * my + mz * mz); if (l < 1.4) continue; // both on skin that faces much the same way
        const bulge = ((skin[b] - skin[a]) * (skin[b + 3] - skin[a + 3]) + (skin[b + 1] - skin[a + 1]) * (skin[b + 4] - skin[a + 4]) + (skin[b + 2] - skin[a + 2]) * (skin[b + 5] - skin[a + 5])) / 8;
        const d = CLEAR + Math.max(0, bulge) - ((P[q] - (skin[a] + skin[b]) / 2) * mx + (P[q + 1] - (skin[a + 1] + skin[b + 1]) / 2) * my + (P[q + 2] - (skin[a + 2] + skin[b + 2]) / 2) * mz) / l; if (d > 0) { const k = Math.min(d, LIFT) / l; P[q] += mx * k; P[q + 1] += my * k; P[q + 2] += mz * k; }
      }
    }
    // the same for a shoe
    for (const { S, M, b, home } of feet || []) for (let i = 0; i < n + ne; i++) {
      if ((home[o + (i < n ? i : ends[(i - n) * 2])] & 24) === (S.m > 0 ? 16 : 8)) continue; // the other trouser leg
      const q = i * 3, X0 = P[q] - M[3], Y0 = P[q + 1] - M[7], Z0 = P[q + 2] - M[11], F = S.foot; if (X0 * X0 + Y0 * Y0 + Z0 * Z0 > .06 || V[i] > .01) continue;
      this.spot[0] = M[0] * X0 + M[4] * Y0 + M[8] * Z0 + F[0]; this.spot[1] = M[1] * X0 + M[5] * Y0 + M[9] * Z0 + F[1]; this.spot[2] = M[2] * X0 + M[6] * Y0 + M[10] * Z0 + F[2];
      const N = this.way; if (!S.near(this.spot, b, N, this.spot) || S.gap > LACE || S.gap < -.03) continue; const l = Math.min(LACE - S.gap, SHOD), y = M[4] * N[0] + M[5] * N[1] + M[6] * N[2]; if (y < -.6) continue; // under the sole
      P[q] += (M[0] * N[0] + M[1] * N[1] + M[2] * N[2]) * l; P[q + 1] += y * l; P[q + 2] += (M[8] * N[0] + M[9] * N[1] + M[10] * N[2]) * l;
    }
    // what runs down inside a waistband or under a belt is drawn well below it
    let deep = null; if (sunk) for (let i = 0; i < n && !deep; i++) if (sunk[(o + i) * 3] || sunk[(o + i) * 3 + 1] || sunk[(o + i) * 3 + 2]) deep = this.K ||= new Uint8Array(n + ne);
    if (deep) {
      const f = this.sink; for (let i = 0; i < n; i++) { const a = (o + i) * 3, q = i * 3, x = sunk[a], y = sunk[a + 1], z = sunk[a + 2]; deep[i] = x || y || z ? 1 : 0; if (deep[i]) { P[q] += x * f; P[q + 1] += y * f; P[q + 2] += z * f; } }
      for (let e = 0; e < ne; e++) { const a = ends[e * 2], b = ends[e * 2 + 1], q = (n + e) * 3; deep[n + e] = deep[a] | deep[b]; if (deep[n + e]) for (let k = 0; k < 3; k++) P[q + k] += (sunk[(o + a) * 3 + k] + sunk[(o + b) * 3 + k]) * f * .5; }
    }
    if (this.puff || wear) {
      const { puff, PN } = this, PA = this.PA ||= new Float32Array(n + ne); PN.fill(0); PA.fill(0); let D = puff;
      if (wear) {
        const r = this.D ? ease : 1, A = this.D ||= new Float32Array(n + ne); this.R ||= new Float32Array(n + ne); D = this.R;
        for (let i = 0; i < n + ne; i++) { const s = X[i], t = (s > 0 ? Math.max(.3, 1 - s * PULL) : 1 + Math.min(1.1, -s * PUSH)) * (1 - .85 * V[i]); A[i] += (t - A[i]) * r; D[i] = wear[i] * crease * A[i] + (puff ? puff[i] : 0); }
      }
      if (deep) { const B = D; D = this.R ||= new Float32Array(n + ne); for (let i = 0; i < n + ne; i++) D[i] = deep[i] ? 0 : B[i]; }
      for (let t = 0; t < tri.length; t += 3) {
        const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, A = Math.sqrt(nx * nx + ny * ny + nz * nz);
        PN[a] += nx; PN[a + 1] += ny; PN[a + 2] += nz; PN[b] += nx; PN[b + 1] += ny; PN[b + 2] += nz; PN[c] += nx; PN[c + 1] += ny; PN[c + 2] += nz; PA[tri[t]] += A; PA[tri[t + 1]] += A; PA[tri[t + 2]] += A;
      }
      // no crease is drawn where the cloth itself folds sharply, nor on the two sides that lie close together there
      for (let i = 0; i < n + ne; i++) { const q = i * 3, L = Math.sqrt(PN[q] * PN[q] + PN[q + 1] * PN[q + 1] + PN[q + 2] * PN[q + 2]) || 1; PN[q] /= L; PN[q + 1] /= L; PN[q + 2] /= L; PA[i] = smooth(.86, .985, L / (PA[i] || 1)); }
      for (let r = 0; r < 2; r++) for (let k = 0; k < tri.length; k += 3) { const t = r ? tri.length - 3 - k : k, a = tri[t], b = tri[t + 1], c = tri[t + 2], m = Math.min(PA[a], PA[b], PA[c]) + NEAR; if (PA[a] > m) PA[a] = m; if (PA[b] > m) PA[b] = m; if (PA[c] > m) PA[c] = m; }
      for (let i = 0; i < n + ne; i++) { const q = i * 3, l = D[i] * PA[i]; P[q] += PN[q] * l; P[q + 1] += PN[q + 1] * l; P[q + 2] += PN[q + 2] * l; }
    }
    if (this.lap) for (let k = 0, { at: L, w } = this.lap; k < L.length; k += 4) {
      const i = L[k] * 3, a = L[k + 1] * 3, b = L[k + 2] * 3, c = L[k + 3] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1), u = w[k], v = w[k + 1], q = w[k + 2];
      const d = LAP + ((P[i] - P[a] * u - P[b] * v - P[c] * q) * nx + (P[i + 1] - P[a + 1] * u - P[b + 1] * v - P[c + 1] * q) * ny + (P[i + 2] - P[a + 2] * u - P[b + 2] * v - P[c + 2] * q) * nz) * l;
      if (d > 0) { const f = Math.min(d, OVER) * w[k + 3] * l; P[i] -= nx * f; P[i + 1] -= ny * f; P[i + 2] -= nz * f; }
    }
    NG.fill(0);
    for (let t = 0; t < tri.length; t += 3) {
      const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3, ax = P[a], ay = P[a + 1], az = P[a + 2], ux = P[b] - ax, uy = P[b + 1] - ay, uz = P[b + 2] - az, vx = P[c] - ax, vy = P[c + 1] - ay, vz = P[c + 2] - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const d = turn[t], e = turn[t + 1], f = turn[t + 2]; NG[d] += nx; NG[d + 1] += ny; NG[d + 2] += nz; NG[e] += nx; NG[e + 1] += ny; NG[e + 2] += nz; NG[f] += nx; NG[f + 1] += ny; NG[f + 2] += nz;
    }
    for (let i = 0; i < count; i++) {
      const r = (at + i) * 3, s = src[i] * 3, g = group[i] * 3, X0 = NG[g], Y0 = NG[g + 1], Z0 = NG[g + 2], l = 1 / (Math.sqrt(X0 * X0 + Y0 * Y0 + Z0 * Z0) || 1);
      pos[r] = P[s]; pos[r + 1] = P[s + 1]; pos[r + 2] = P[s + 2]; nrm[r] = X0 * l; nrm[r + 1] = Y0 * l; nrm[r + 2] = Z0 * l; str[at + i] = X[src[i]];
    }
  }
}
