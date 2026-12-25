import { normals } from './body.js?v=bb9dacf9c7';

/** Hash grid over points. */
export class Grid {
  constructor(cell) { this.c = cell; this.size = 1 << 15; this.start = new Int32Array(this.size + 1); this.items = new Int32Array(0); this.keys = new Int32Array(0); }
  key(i, j, k) { return ((i * 92837111) ^ (j * 689287499) ^ (k * 283923481)) & (this.size - 1); }
  build(x, n, skip) {
    if (this.items.length < n) { this.items = new Int32Array(n); this.keys = new Int32Array(n); }
    const { start, items, keys, c } = this; start.fill(0);
    for (let i = 0; i < n; i++) {
      if (skip && skip[i]) { keys[i] = -1; continue; }
      const k = keys[i] = this.key(Math.floor(x[i * 3] / c), Math.floor(x[i * 3 + 1] / c), Math.floor(x[i * 3 + 2] / c)); start[k]++;
    }
    let s = 0; for (let i = 0; i <= this.size; i++) { s += i < this.size ? start[i] : 0; start[i] = s; }
    for (let i = 0; i < n; i++) if (keys[i] >= 0) items[--start[keys[i]]] = i;
    this.count = s;
  }
  /** The points in cell order, so a search reads memory front to back. */
  sort(x) {
    const { items, count } = this; if (!(this.at?.length >= count * 3)) this.at = new Float32Array(items.length * 3); const { at } = this;
    for (let e = 0; e < count; e++) { const o = e * 3, i = items[e] * 3; at[o] = x[i]; at[o + 1] = x[i + 1]; at[o + 2] = x[i + 2]; } return at;
  }
  /** Which runs of points lie in a cell and the 26 round it, looked up once for all points in the cell: where in runs their number stands, with start and end of each behind it. */
  fresh(n) { this.who ||= new Int32Array(this.size * 4); this.who.fill(-1); this.used = 0; if (!(this.runs?.length >= n * 55)) this.runs = new Int32Array(n * 55); }
  around(ix, iy, iz) {
    const { who, runs, start } = this, w = this.key(ix, iy, iz) * 4; if (who[w + 3] >= 0 && who[w] === ix && who[w + 1] === iy && who[w + 2] === iz) return who[w + 3];
    if (this.used + 55 > runs.length) this.used = 0, who.fill(-1);
    const at = this.used; let m = at + 1; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) { const k = this.key(ix + a, iy + b, iz + d), s = start[k], z = start[k + 1]; if (s < z) { runs[m++] = s; runs[m++] = z; } }
    runs[at] = (m - at - 1) / 2; this.used = m; who[w] = ix; who[w + 1] = iy; who[w + 2] = iz; return who[w + 3] = at;
  }
  /** sort() with a normal behind each point, and the bounds of both for each cell. */
  pack(x, m) {
    const { items, count } = this; if (!(this.six?.length >= count * 6)) this.six = new Float32Array(items.length * 6); const { six } = this;
    for (let e = 0; e < count; e++) { const o = e * 6, i = items[e] * 3; six[o] = x[i]; six[o + 1] = x[i + 1]; six[o + 2] = x[i + 2]; six[o + 3] = m[i]; six[o + 4] = m[i + 1]; six[o + 5] = m[i + 2]; }
    this.box = this.bounds(six, 6, this.box); return six;
  }
  /** Lowest and highest of each number in every cell, stored at the cell's first point: a search skips cells that cannot hold what it wants. */
  bounds(A, s, B) {
    const { items, keys, start, count } = this, w = s * 2; if (!(B?.length >= count * w)) B = new Float32Array(items.length * w);
    for (let e = 0; e < count;) {
      const o = e * w, z = start[keys[items[e]] + 1]; for (let c = 0; c < s; c++) B[o + c] = B[o + s + c] = A[e * s + c];
      for (e++; e < z; e++) for (let c = 0; c < s; c++) { const q = A[e * s + c]; if (q < B[o + c]) B[o + c] = q; else if (q > B[o + s + c]) B[o + s + c] = q; }
    } return B;
  }
  /** Whether a cell may hold a point within r (squared) of X Y Z whose normal turns against a b d by more than t. */
  faces(e, X, Y, Z, r, a, b, d, t) {
    const B = this.box, o = e * 12; if (a * B[a > 0 ? o + 3 : o + 9] + b * B[b > 0 ? o + 4 : o + 10] + d * B[d > 0 ? o + 5 : o + 11] > t) return false;
    const x = X < B[o] ? B[o] - X : X > B[o + 6] ? X - B[o + 6] : 0, y = Y < B[o + 1] ? B[o + 1] - Y : Y > B[o + 7] ? Y - B[o + 7] : 0, z = Z < B[o + 2] ? B[o + 2] - Z : Z > B[o + 8] ? Z - B[o + 8] : 0; return x * x + y * y + z * z <= r;
  }
}

/** Finds the nearest of a fixed set of points, up to 14 cm away. */
export class Near {
  constructor(x, ids) {
    this.x = x; const lo = this.lo = [9, 9, 9], hi = [-9, -9, -9]; for (const i of ids) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], x[i * 3 + k]); hi[k] = Math.max(hi[k], x[i * 3 + k]); }
    const n = this.n = hi.map((h, k) => Math.max(1, Math.floor((h - lo[k]) / WIDE) + 1)), cell = i => { let c = 0; for (let k = 0; k < 3; k++) c = c * n[k] + Math.floor((x[i * 3 + k] - lo[k]) / WIDE); return c; };
    const S = this.start = new Uint32Array(n[0] * n[1] * n[2] + 1); for (const i of ids) S[cell(i) + 1]++; for (let c = 1; c < S.length; c++) S[c] += S[c - 1]; const at = S.slice(), L = this.items = new Uint32Array(ids.length); for (const i of ids) L[at[cell(i)]++] = i;
  }
  nearest(X, Y, Z) {
    const { x, lo, n: [A, B, C], start: S, items: L } = this, a = Math.floor((X - lo[0]) / WIDE), b = Math.floor((Y - lo[1]) / WIDE), c = Math.floor((Z - lo[2]) / WIDE); let best = .02, v = -1;
    for (let r = 0; r < 2 || ((r - 1) * WIDE) ** 2 < best; r++) for (let i = Math.max(0, a - r); i <= Math.min(A - 1, a + r); i++) for (let j = Math.max(0, b - r); j <= Math.min(B - 1, b + r); j++) for (let k = c - r, inner = Math.abs(i - a) < r && Math.abs(j - b) < r; k <= c + r; k += inner ? 2 * r : 1) {
      if (k < 0 || k >= C) continue; const o = (i * B + j) * C + k; for (let e = S[o], z = S[o + 1]; e < z; e++) { const q = L[e], dx = x[q * 3] - X, dy = x[q * 3 + 1] - Y, dz = x[q * 3 + 2] - Z, d = dx * dx + dy * dy + dz * dz; if (d < best) { best = d; v = q; } }
    }
    return v;
  }
}
const WIDE = .05;

/** Distances for pairs of points i < j < 65536; -1 for pairs it does not hold. A Map here cost a tenth of each frame. */
export class Pairs {
  constructor() { this.n = 0; this.size(1 << 12); }
  size(n) { const { K, V } = this; this.mask = n - 1; this.K = new Uint32Array(n); this.V = new Float64Array(n); this.n = 0; if (K) for (let e = 0; e < K.length; e++) if (K[e]) this.put(K[e], V[e]); }
  put(k, v) { const { K, mask } = this; let e = Math.imul(k, 2654435769) >>> 12 & mask; while (K[e] && K[e] !== k) e = e + 1 & mask; if (!K[e]) { K[e] = k; this.n++; } this.V[e] = v; if (this.n * 4 > mask) this.size((mask + 1) * 2); }
  set(i, j, v) { this.put(i * 65536 + j, v); }
  get(i, j) { const { K, mask } = this, k = (i << 16 | j) >>> 0; let e = Math.imul(k, 2654435769) >>> 12 & mask; while (K[e]) { if (K[e] === k) return this.V[e]; e = e + 1 & mask; } return -1; }
}

const SWEEPS = 36;

/**
 * The body as cloth feels it. Where a bent hip, knee or elbow presses skin against skin the skin
 * folds into a slot several centimetres deep; cloth drawn in there is swallowed and tangles. The
 * closed part of each slot is spanned by a taut membrane instead.
 */
export class Flesh {
  constructor(body) {
    const N = this.N = body.meta.bodyVerts, { tris } = body, name = i => body.meta.bones[body.a.skinIndex[i * 4]], near = Array.from({ length: N }, () => new Set());
    for (let t = 0; t < tris.length; t += 3) for (let k = 0; k < 3; k++) { const a = tris[t + k], b = tris[t + (k + 1) % 3]; if (a < N && b < N) { near[a].add(b); near[b].add(a); } }
    const ring = []; this.start = new Uint32Array(N + 1); near.forEach((s, i) => { ring.push(...s); this.start[i + 1] = ring.length; }); this.ring = Uint32Array.from(ring);
    // 1 torso, 2 and 4 arms, 8 and 16 legs, 0 never fills
    this.limb = Uint8Array.from({ length: N }, (_, i) => { const b = name(i), r = b.endsWith('.R'); return near[i].size < 3 || /^(wrist|finger|foot|toes|head|jaw|eye|neck|clavicle|shoulder)/.test(b) ? 0 : /^(upperarm|lowerarm)/.test(b) ? r ? 4 : 2 : /leg/.test(b) ? r ? 16 : 8 : 1; });
    this.stiff = this.limb.map(l => l ? 0 : 1);
    this.body = body; this.grid = new Grid(.03); this.pos = new Float32Array(body.pos.length); this.nrm = new Float32Array(body.pos.length); this.shut = new Uint8Array(N); this.list = new Uint32Array(N); this.filled = 0;
  }

  /** Marks skin pressed against other skin across a crease. */
  creases(p, n) {
    const { N, limb, shut, grid: G, start, ring } = this; G.build(p, N, this.stiff); const six = G.pack(p, n); shut.fill(0); const { start: S, items, c } = G; let any = 0;
    for (let i = 0; i < N; i++) {
      const l = limb[i]; if (!l) continue; const X = p[i * 3], Y = p[i * 3 + 1], Z = p[i * 3 + 2], a = n[i * 3], b = n[i * 3 + 1], d = n[i * 3 + 2];
      const ix = Math.floor(X / c - .5), iy = Math.floor(Y / c - .5), iz = Math.floor(Z / c - .5);
      for (let k = 0; k < 8 && !shut[i]; k++) {
        const h = G.key(ix + (k & 1), iy + (k >> 1 & 1), iz + (k >> 2));
        if (S[h] === S[h + 1] || !G.faces(S[h], X, Y, Z, .0009, a, b, d, -.3)) continue;
        for (let e = S[h], z = S[h + 1]; e < z; e++) {
          const o = e * 6; if (a * six[o + 3] + b * six[o + 4] + d * six[o + 5] > -.3) continue; const ex = X - six[o], ey = Y - six[o + 1], ez = Z - six[o + 2]; if (ex * ex + ey * ey + ez * ez > .0009) continue;
          const v = items[e], m = limb[v]; if (!m || m !== l && m !== 1 && l !== 1 || m !== l && (m | l) & 6) continue; // not between two legs, nor arm and side: cloth belongs there
          if (ex * six[o + 3] + ey * six[o + 4] + ez * six[o + 5] < .009 && ex * a + ey * b + ez * d < .004) { shut[i] = 1; any++; break; }
        }
      }
    }
    if (any) for (let r = 0; r < 4; r++) for (let i = 0; i < N; i++) { if (shut[i] || !limb[i]) continue; let q = 0; for (let e = start[i]; e < start[i + 1]; e++) q += shut[ring[e]] ? 1 : 0; if (q >= (start[i + 1] - start[i]) * .5) shut[i] = 2; }
    return any;
  }

  run(pos, nrm) {
    const { N, shut, list, start, ring, pos: s } = this; s.set(pos); let L = 0;
    if (this.creases(pos, nrm)) for (let i = 0; i < N; i++) if (shut[i]) list[L++] = i;
    this.filled = L; if (!L) { this.nrm.set(nrm); return this; }
    for (let k = 0; k < SWEEPS; k++) for (let c = 0; c < L; c++) {
      const q = list[k & 1 ? L - 1 - c : c], i = q * 3, a = start[q], b = start[q + 1], f = 1 / (b - a); let x = 0, y = 0, z = 0;
      for (let r = a; r < b; r++) { const j = ring[r] * 3; x += s[j]; y += s[j + 1]; z += s[j + 2]; }
      s[i] += (x * f - s[i]) * 1.6; s[i + 1] += (y * f - s[i + 1]) * 1.6; s[i + 2] += (z * f - s[i + 2]) * 1.6;
    }
    normals(s, this.body.tris, this.nrm); return this;
  }
}
