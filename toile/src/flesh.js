import { normals } from './body.js?v=aaa662b8d8';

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
    this.body = body; this.grid = new Grid(.03); this.pos = new Float32Array(body.pos.length); this.nrm = new Float32Array(body.pos.length); this.shut = new Uint8Array(N); this.list = new Uint32Array(N); this.filled = 0;
  }

  /** Marks skin pressed against other skin across a crease. */
  creases(p, n) {
    const { N, limb, shut, grid: G, start, ring } = this; G.build(p, N); shut.fill(0); const { start: S, items, c } = G; let any = 0;
    for (let i = 0; i < N; i++) {
      const l = limb[i]; if (!l) continue; const X = p[i * 3], Y = p[i * 3 + 1], Z = p[i * 3 + 2], a = n[i * 3], b = n[i * 3 + 1], d = n[i * 3 + 2];
      const ix = Math.floor(X / c - .5), iy = Math.floor(Y / c - .5), iz = Math.floor(Z / c - .5);
      for (let k = 0; k < 8 && !shut[i]; k++) {
        const h = G.key(ix + (k & 1), iy + (k >> 1 & 1), iz + (k >> 2));
        for (let e = S[h], z = S[h + 1]; e < z; e++) {
          const v = items[e], m = limb[v]; if (!m || m !== l && m !== 1 && l !== 1 || m !== l && (m | l) & 6) continue; // not between two legs, nor arm and side: cloth belongs there
          const j = v * 3; if (a * n[j] + b * n[j + 1] + d * n[j + 2] > -.3) continue; const dx = X - p[j], dy = Y - p[j + 1], dz = Z - p[j + 2]; if (dx * dx + dy * dy + dz * dz > .0009) continue;
          if (dx * n[j] + dy * n[j + 1] + dz * n[j + 2] < .009 && dx * a + dy * b + dz * d < .004) { shut[i] = 1; any++; break; }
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
