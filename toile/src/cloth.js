import { smooth, clamp } from './math.js';
import { normals } from './body.js';

const MAXPUSH = .007, SKIN = .0032;

/** Uniform spatial hash over a point set. */
class Grid {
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
  }
}

/**
 * XPBD cloth with small substeps. All garments share one particle system;
 * layers decide who lies on top of whom.
 */
export class Cloth {
  constructor(body) {
    this.body = body; this.bodyGrid = new Grid(.032); this.grid = new Grid(.02);
    this.b0 = body.pos.slice(); this.b1 = body.pos.slice(); this.bn = body.nrm.slice();
    this.gravity = 9.81; this.wind = [0, 0, 0]; this.gust = .5; this.time = 0; this.drag = 1.2; this.stool = null;
    this.garments = []; this.n = 0;
    this.bodyDirty = true;
    this.pad = Float32Array.from({ length: body.n }, (_, i) => { const b = body.meta.bones[body.a.skinIndex[i * 4]]; return b.startsWith('finger') ? .011 : b.startsWith('wrist') ? .005 : 0; }); this.pad0 = this.pad.slice();
    this.foot = Uint8Array.from({ length: body.n }, (_, i) => /^(foot|toes)/.test(body.meta.bones[body.a.skinIndex[i * 4]]) ? 1 : 0);
    // which limb each patch of skin belongs to, as a bit: torso and head 1, arms 2 and 4, legs 8 and 16
    this.limb = Uint8Array.from({ length: body.n }, (_, i) => { const b = body.meta.bones[body.a.skinIndex[i * 4]], r = b.endsWith('.R'); return /^(upperarm|lowerarm|wrist|finger)/.test(b) ? r ? 4 : 2 : /leg|foot|toes/.test(b) ? r ? 16 : 8 : 1; });
    this.off = Uint8Array.from({ length: body.n }, (_, i) => i >= body.meta.bodyVerts ? 1 : 0);
  }

  /** garments: [{mesh, fabric, layer, x?, v?}] with x as starting positions (default: the cut's). */
  load(list) {
    this.garments = list; if (this.grabs?.size) this.regrab = [...this.grabs]; let n = 0, nt = 0;
    for (const g of list) { g.at = n; n += g.mesh.n; nt += g.mesh.tri.length; }
    this.n = n;
    const F = (k, l) => this[k] = new Float64Array(l);
    F('x', n * 3); F('p', n * 3); F('v', n * 3); F('w', n); F('area', n); F('acc', n * 3);
    this.nrm = new Float32Array(n * 3); this.gid = new Uint8Array(n); this.layer = new Uint8Array(n); this.th = new Float64Array(n); this.mu = new Float64Array(n); this.rad = new Float64Array(n);
    this.tri = new Uint32Array(nt); let to = 0;
    const eI = [], eL = [], eC = [], eQ = [], bI = [], bK = [], bC = [];
    list.forEach((g, gi) => {
      const { mesh: m, fabric: f } = g, o = g.at, uv = m.uv, T = m.rtri, P = m.part;
      this.x.set(g.x || m.x, o * 3); if (g.v) this.v.set(g.v, o * 3);
      for (let t = 0; t < T.length; t++) this.tri[to + t] = m.tri[t] + o;
      g.triAt = to; to += T.length;
      const E = new Map(), mass = new Float64Array(m.n);
      const L = (a, b) => Math.hypot(uv[a * 2] - uv[b * 2], uv[a * 2 + 1] - uv[b * 2 + 1]);
      for (let t = 0; t < T.length; t += 3) {
        const v = [T[t], T[t + 1], T[t + 2]], ar = Math.abs((uv[v[1] * 2] - uv[v[0] * 2]) * (uv[v[2] * 2 + 1] - uv[v[0] * 2 + 1]) - (uv[v[1] * 2 + 1] - uv[v[0] * 2 + 1]) * (uv[v[2] * 2] - uv[v[0] * 2])) / 2;
        for (let k = 0; k < 3; k++) {
          mass[P[v[k]]] += ar / 3;
          const a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3], pa = P[a], pb = P[b], key = pa < pb ? pa * 65536 + pb : pb * 65536 + pa;
          (E.get(key) || E.set(key, []).get(key)).push([a, b, c, ar]);
        }
      }
      for (let i = 0; i < m.n; i++) { this.area[o + i] = mass[i]; this.w[o + i] = 1 / Math.max(mass[i] * f.density, 1e-7); this.gid[o + i] = gi; this.layer[o + i] = g.layer; this.th[o + i] = f.thick; this.mu[o + i] = f.mu; this.rad[o + i] = g.h * .75; } // wide enough that a point cannot slip through a triangle
      const cot = (a, b, c) => { // angle at a in triangle abc, from flat lengths
        const x = L(a, b), y = L(a, c), z = L(b, c), d = (x * x + y * y - z * z) / (2 * x * y); return d / Math.sqrt(Math.max(1 - d * d, 1e-4)); };
      // folds finer than the mesh can carry turn into noise, so very limp cloth is stiffened a little until the mesh is fine enough
      const bend = Math.max(f.bend, Math.min(f.bend * 4, 9.8 * f.density * (1.15 * g.h) ** 3));
      for (const s of E.values()) {
        const [a, b, c, A0] = s[0], pn = m.panels[m.panelOf[a]];
        let l = L(a, b); if (s[1]) l = (l + L(s[1][0], s[1][1])) / 2;
        const dx = (uv[a * 2] - uv[b * 2]) / L(a, b), dy = (uv[a * 2 + 1] - uv[b * 2 + 1]) / L(a, b), sh = 4 * dx * dx * dy * dy;
        const k = f.stretch * (1 - sh) + (pn.pleat ? f.stretch * .5 : f.shear) * sh; // pressed faces do not skew
        eI.push(o + P[a], o + P[b]); eL.push(l); eC.push(1 / (pn.rib ? Math.min(k, 300) : k)); eQ.push(1);
        if (!s[1]) continue;
        const [, , d, A1] = s[1], seam = m.panelOf[a] !== m.panelOf[s[1][0]] || P[a] !== P[s[1][1]] || Math.abs(L(a, b) - L(s[1][0], s[1][1])) > 1e-6;
        const roll = m.free.size && m.free.has(P[a] < P[b] ? P[a] * 65536 + P[b] : P[b] * 65536 + P[a]); // collars are pressed over
        if (pn.pleat || roll) {
          const ln = q => roll ? 0 : pn.pleat.line(uv[q * 2], uv[q * 2 + 1]), f = ln(a);
          if (f >= 0 && f === ln(b)) { // a pressed crease: hold the two flanks at their angle
            const [e0, e1] = P[s[1][0]] === P[a] ? [s[1][0], s[1][1]] : [s[1][1], s[1][0]], th = roll ? .45 : pn.pleat.fold(uv[a * 2], uv[a * 2 + 1]);
            const co = (p, q, r) => { const l = L(p, q), x = ((uv[r * 2] - uv[p * 2]) * (uv[q * 2] - uv[p * 2]) + (uv[r * 2 + 1] - uv[p * 2 + 1]) * (uv[q * 2 + 1] - uv[p * 2 + 1])) / l; return [x, Math.sqrt(Math.max(L(p, r) ** 2 - x * x, 0))]; };
            const [t1, h1] = co(a, b, c), [t2, h2] = co(e0, e1, d);
            eI.push(o + P[c], o + P[d]); eL.push(Math.sqrt(h1 * h1 + h2 * h2 - 2 * h1 * h2 * Math.cos(th) + (t1 - t2) ** 2)); eC.push(1 / 250); eQ.push(.05);
            continue;
          }
        }
        // orient the second triangle's edge like the first
        const [e0, e1] = P[s[1][0]] === P[a] ? [s[1][0], s[1][1]] : [s[1][1], s[1][0]];
        const c1 = cot(a, b, c), c2 = cot(e0, e1, d), c3 = cot(b, a, c), c4 = cot(e1, e0, d);
        const stiff = (pn.stiff || 1) * (seam ? 1.6 : 1) * (m.dH[a] < .025 && m.dH[b] < .025 ? 1.8 : 1);
        bI.push(o + P[a], o + P[b], o + P[c], o + P[d]); bK.push(c3 + c4, c1 + c2, -c1 - c3, -c2 - c4); bC.push((A0 + A1) / (3 * bend * .4 * stiff));
      }
    });
    // pressed fold lines behave like thin rods, tied across each face so it stays flat; the cloth between them is free to give
    for (const g of list) if (g.mesh.panels.some(p => p.pleat)) {
      const m = g.mesh, L = new Map(), add = (a, b, l, c) => { const p = g.at + m.part[a.i], q = g.at + m.part[b.i]; if (p === q || l < 1e-4) return; eI.push(p, q); eL.push(l); eC.push(1 / c); eQ.push(1 / 40); };
      m.part.forEach((_, i) => { const pn = m.panels[m.panelOf[i]]; if (!pn.pleat) return; const k = pn.pleat.line(m.uv[i * 2], m.uv[i * 2 + 1]); if (k >= 0) (L.get(k) || L.set(k, []).get(k)).push({ i, l: -m.tex[i * 2 + 1], w: m.panelOf[i] }); });
      for (const [k, a] of L) {
        a.sort((x, y) => x.l - y.l || x.w - y.w); const f = a.filter(q => q.w === a[0].w); for (let j = 0; j < f.length; j++) for (const d of [1, 2, 4]) if (f[j + d]) add(f[j], f[j + d], f[j + d].l - f[j].l, 1500);
        const o = L.get(k + 1); if (o) for (const q of a) { const r = o.find(z => z.w === q.w && Math.abs(z.l - q.l) < 1e-3); if (r) add(q, r, Math.hypot(m.uv[q.i * 2] - m.uv[r.i * 2], m.uv[q.i * 2 + 1] - m.uv[r.i * 2 + 1]), 900); }
      }
    }
    this.eI = Uint32Array.from(eI); this.eL = Float64Array.from(eL); this.eC = Float64Array.from(eC); this.eQ = Float64Array.from(eQ);
    this.bI = Uint32Array.from(bI); this.bK = Float64Array.from(bK); this.bC = Float64Array.from(bC);
    // vertex -> triangles
    const c = this.vtS = new Uint32Array(n + 1); for (const v of this.tri) c[v + 1]++;
    for (let i = 0; i < n; i++) c[i + 1] += c[i];
    this.vt = new Uint32Array(nt); const at = c.slice(); for (let i = 0; i < nt; i++) this.vt[at[this.tri[i]]++] = i - i % 3;
    // body contact, cloth pair and layer contact storage
    this.near = new Int32Array(n).fill(-1); this.hasC = new Uint8Array(n); this.home = new Uint8Array(n); this.cin = new Uint8Array(n); this.own = new Int32Array(n).fill(-1); this.ownT = new Int32Array(n).fill(-1); this.clip = new Float32Array(n); this.tang = new Uint8Array(n);
    this.loft = new Float32Array(n); for (const g of list) if (g.mesh.quilt) this.loft.fill(g.mesh.quilt.loft * .8, g.at, g.at + g.mesh.n);
    this.lap = new Uint8Array(n); this.lapped = false; for (const g of list) if (g.mesh.lap) { this.lap.set(g.mesh.lap, g.at); this.lapped = true; }
    for (const g of list) g.mesh.part.forEach((p, i) => { const k = g.mesh.panels[g.mesh.panelOf[i]].name, r = k.endsWith('R'); this.home[g.at + p] |= /^(Sleeve|Cuff)/.test(k) ? r ? 4 : 2 : g.mesh.tube && k !== 'Band' ? r ? 17 : 9 : 1; });
    this.edges(); this.cpad = new Float32Array(n); this.cp = new Float64Array(n * 9);
    this.pairs = new Int32Array(n * 24); this.pairR = new Float32Array(n * 12); this.pairN = new Float32Array(n * 36); this.grid.c = Math.max(.02, ...list.map(g => g.h * .75 + .009)); this.nPairs = 0;
    this.lay = new Int32Array(n * 8); this.layF = new Float64Array(n * 14); this.nLay = 0;
    this.holds = null; this.w0 = this.idle = null; this.still = 0; this.frames = 0;
    const short = new Float32Array(n).fill(9); for (let k = 0; k < eL.length; k++) { const a = eI[k * 2], b = eI[k * 2 + 1]; short[a] = Math.min(short[a], eL[k]); short[b] = Math.min(short[b], eL[k]); }
    for (let i = 0; i < n; i++) this.rad[i] = Math.min(this.rad[i], short[i] * 1.05); // pleats are narrow at the waist
    this.gap = new Map();
    for (const g of list) {
      const X = g.mesh.x, N = g.mesh.n, r = g.h * .75, G = this.grid; G.build(X, N); const c = G.c, { start, items } = G;
      for (let i = 0; i < N; i++) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) {
        const k = G.key(Math.floor(X[i * 3] / c) + a, Math.floor(X[i * 3 + 1] / c) + b, Math.floor(X[i * 3 + 2] / c) + d);
        for (let e = start[k], z = start[k + 1]; e < z; e++) { const j = items[e]; if (j <= i) continue; const q = Math.hypot(X[i * 3] - X[j * 3], X[i * 3 + 1] - X[j * 3 + 1], X[i * 3 + 2] - X[j * 3 + 2]); if (q < r) this.gap.set((g.at + i) * 65536 + g.at + j, q * .85); }
      }
    }
    for (let k = 0; k < eL.length; k++) { const a = Math.min(eI[k * 2], eI[k * 2 + 1]), b = Math.max(eI[k * 2], eI[k * 2 + 1]), q = a * 65536 + b, l = eL[k] * .9; if (l < this.rad[a]) this.gap.set(q, Math.min(this.gap.get(q) ?? l, l)); }
    this.tether();
    // handles survive a re-cut: take hold again at the same spot
    if (this.regrab) { this.grabs.clear(); for (const [id, g] of this.regrab) { let b = 1e9, c = -1; for (let i = 0; i < n; i++) { const d = (this.x[i * 3] - g.at[0]) ** 2 + (this.x[i * 3 + 1] - g.at[1]) ** 2 + (this.x[i * 3 + 2] - g.at[2]) ** 2; if (d < b) { b = d; c = i; } } if (b < .01) { this.grab(id, c, .035); Object.assign(this.grabs.get(id), { to: g.to, local: g.local }); } } this.regrab = null; }
    return this;
  }

  /**
   * Long-range tethers: no particle may end up further from the edge that carries
   * its garment than the cloth between them allows. One pass of local constraints
   * cannot pass a whole skirt's weight through a narrow waist or strap.
   */
  tether() {
    const { n, eI, eL } = this, S = new Uint32Array(n + 1), N = new Uint32Array(eI.length), W = new Float64Array(eI.length);
    for (const v of eI) S[v + 1]++; for (let i = 0; i < n; i++) S[i + 1] += S[i];
    const at = S.slice(); for (let k = 0; k < eL.length; k++) { const a = eI[k * 2], b = eI[k * 2 + 1]; N[at[a]] = b; W[at[a]++] = eL[k]; N[at[b]] = a; W[at[b]++] = eL[k]; }
    const d = new Float64Array(n).fill(1e9), src = this.tS = new Int32Array(n).fill(-1), heap = [];
    const push = (i, x) => { let k = heap.length; heap.push([x, i]); while (k && heap[k][0] < heap[k - 1 >> 1][0]) { const p = k - 1 >> 1;[heap[k], heap[p]] = [heap[p], heap[k]]; k = p; } };
    const pop = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let k = 0; for (;;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= heap[k][0]) break;[heap[k], heap[c]] = [heap[c], heap[k]]; k = c; } } return r; };
    for (const g of this.garments) for (const i of g.mesh.carry) { const p = g.at + i; d[p] = 0; src[p] = p; push(p, 0); }
    while (heap.length) { const [x, i] = pop(); if (x > d[i]) continue; for (let e = S[i]; e < S[i + 1]; e++) { const j = N[e], y = x + W[e]; if (y < d[j] - 1e-9) { d[j] = y; src[j] = src[i]; push(j, y); } } }
    this.tL = d; for (let i = 0; i < n; i++) if (src[i] === i) src[i] = -1;
  }

  /** Takes hold of the cloth round particle c. Targets follow later calls to pull(). */
  grab(id, c, r) {
    const { x, n, gid } = this, P = []; for (let i = 0; i < n; i++) { if (gid[i] !== gid[c] || !this.w[i]) continue; const d = Math.hypot(x[i * 3] - x[c * 3], x[i * 3 + 1] - x[c * 3 + 1], x[i * 3 + 2] - x[c * 3 + 2]); if (d < r) P.push({ i, k: 1 - .75 * d / r, o: [x[i * 3] - x[c * 3], x[i * 3 + 1] - x[c * 3 + 1], x[i * 3 + 2] - x[c * 3 + 2]] }); }
    (this.grabs ||= new Map()).set(id, { P, c, to: [x[c * 3], x[c * 3 + 1], x[c * 3 + 2]], at: [x[c * 3], x[c * 3 + 1], x[c * 3 + 2]] });
  }

  /** Holds back garments that are not on yet: they keep their place and touch nothing. */
  wear(on) {
    this.idle = new Uint8Array(this.n);
    this.w0 ||= this.w.slice();
    for (const g of this.garments) for (let i = g.at, e = g.at + g.mesh.n; i < e; i++) { const y = on(g); this.idle[i] = y ? 0 : 1; this.w[i] = y ? this.w0[i] : 0; }
    for (const h of this.holds || []) this.w[h.p] = 0;
  }

  /** Pushes a garment's start out past whatever is already worn underneath it. */
  clear(g, axis) {
    const { x } = this, A = 48, H = .025, R = new Map(), key = (a, h) => ((a % A) + A) % A + h * A;
    const polar = i => { const y = x[i * 3 + 1], [cx, cz] = axis(y), dx = x[i * 3] - cx, dz = x[i * 3 + 2] - cz; return [Math.atan2(dx, dz) / (2 * Math.PI) * A, Math.floor(y / H), Math.hypot(dx, dz), cx, cz, dx, dz]; };
    const limb = m => m.part.reduce((s, p, i) => (/^(Sleeve|Cuff|Hood|Collar)/.test(m.panels[m.panelOf[i]].name) && s.add(p), s), new Set());
    for (const o of this.garments) {
      if (o === g || o.layer >= g.layer) continue; const skip = limb(o.mesh);
      for (let i = 0; i < o.mesh.n; i++) { if (skip.has(i)) continue; const [a, h, r] = polar(o.at + i), f = Math.floor(a); for (const k of [key(f, h), key(f + 1, h)]) if (!(R.get(k) > r)) R.set(k, r); }
    }
    if (!R.size) return; const skip = limb(g.mesh), need = new Map(), list = [];
    for (let i = 0; i < g.mesh.n; i++) {
      if (skip.has(i)) continue; const p = g.at + i, [a, h, r, cx, cz, dx, dz] = polar(p), f = Math.floor(a); let m = 0;
      for (let j = -1; j < 3; j++) for (let k = -1; k < 2; k++) m = Math.max(m, R.get(key(f + j, h + k)) || 0);
      if (m > .6 || r < .02) continue; list.push([p, h, dx / r, dz / r]); if (m) need.set(h, Math.max(need.get(h) || 0, m + .006 - r));
    }
    // whole rings move out together, so pleats and folds keep their shape
    const at = h => need.get(h) || 0; for (const [p, h, x0, z0] of list) { const d = Math.max(at(h), (at(h - 1) + at(h + 1)) / 2); x[p * 3] += x0 * d; x[p * 3 + 2] += z0 * d; }
  }

  /** Ties waistbands, belts and neck edges to the skin under them. b1, bn: the resting body the cloth was cut on; at: cut positions. */
  bind(b1, bn) {
    const H = [], { body } = this;
    for (const g of this.garments) for (const i of g.mesh.hold) {
      const p = g.at + i, q = g.mesh.x.slice(i * 3, i * 3 + 3);
      let best = 9, bv = 0;
      for (let v = 0; v < body.meta.bodyVerts; v++) { if ((g.mesh.holdKind === 'waist' || g.mesh.holdKind === 'belt') && (body.region[v] === 1 || body.region[v] === 2)) continue; const d = (b1[v * 3] - q[0]) ** 2 + (b1[v * 3 + 1] - q[1]) ** 2 + (b1[v * 3 + 2] - q[2]) ** 2; if (d < best) { best = d; bv = v; } }
      const r = this.closest(q[0], q[1], q[2], bv, b1), n = [0, 1, 2].map(k => bn[r.a * 3 + k] * r.u + bn[r.b * 3 + k] * r.v + bn[r.c * 3 + k] * r.w);
      const off = (q[0] - r.x) * n[0] + (q[1] - r.y) * n[1] + (q[2] - r.z) * n[2];
      H.push({ p, a: r.a, b: r.b, c: r.c, u: r.u, v: r.v, w: r.w, off: Math.max(off, SKIN + this.th[p]) });
      this.w[p] = 0;
    }
    this.holds = H; this.cinch(b1);
    // round the arms a coat always runs outside what is worn under it, which it presses close
    this.snug = new Float32Array(this.n).fill(9); this.lift = new Float32Array(this.n); const sleeved = g => g.mesh.panels.some(p => p.name.startsWith('Sleeve')), y0 = body.measure().underarm;
    for (const g of this.garments) { const o = this.garments.find(o => o !== g && o.layer !== g.layer && sleeved(o)); if (o && sleeved(g)) for (let i = 0; i < g.mesh.n; i++) if (this.home[g.at + i] & 6 || Math.abs(g.mesh.x[i * 3]) > .1 && g.mesh.x[i * 3 + 1] > y0 - .16) if (o.layer > g.layer) this.snug[g.at + i] = .01; else this.lift[g.at + i] = .011; }
    return this;
  }

  /** Whatever a belt or sash runs over is pressed flat against the body, however full it was cut. */
  cinch(b1) {
    const { cin, near, body } = this, N = body.meta.bodyVerts; this.lid = new Float32Array(N);
    const tuck = this.garments.find(g => g.mesh.tucked);
    for (const g of this.garments) {
      const wb = tuck && g !== tuck && g.mesh.panels.findIndex(p => p.name === 'Band'); if (g.mesh.holdKind !== 'belt' && !(wb >= 0)) continue; let lo = 9, hi = -9, off = 0, c = 0; const over = new Set(g.mesh.hold.filter(i => g.mesh.holdKind === 'belt' || g.mesh.part.some((p, k) => p === i && g.mesh.panelOf[k] === wb)));
      for (const i of over) { lo = Math.min(lo, g.mesh.x[i * 3 + 1]); hi = Math.max(hi, g.mesh.x[i * 3 + 1]); }
      for (const h of this.holds) if (over.has(h.p - g.at)) { off += h.off; c++; } off /= c; const e = g.mesh.holdKind === 'belt' ? clamp((.064 - hi + lo) / 2, 0, .016) : 0; lo -= e; hi += e || .009; // a narrow belt still has to catch two rows of cloth
      for (let v = 0; v < N; v++) if (this.limb[v] === 1 && b1[v * 3 + 1] > lo - .012 && b1[v * 3 + 1] < hi + .012) this.lid[v] = off - g.fabric.thick / 2 - .0012;
      for (const o of this.garments) if (wb >= 0 ? o === tuck : o.layer < g.layer) for (let i = 0; i < o.mesh.n; i++) {
        const y = o.mesh.x[i * 3 + 1], p = o.at + i; if (y < lo + .004 || y > hi - .002 || this.home[p] & 6) continue; cin[p] = 1;
        let d = 9; for (let v = 0; v < N; v++) { if (!this.lid[v]) continue; const q = (b1[v * 3] - o.mesh.x[i * 3]) ** 2 + (b1[v * 3 + 1] - y) ** 2 + (b1[v * 3 + 2] - o.mesh.x[i * 3 + 2]) ** 2; if (q < d) { d = q; near[p] = v; } }
      }
    }
  }
  closest(x, y, z, v, B) {
    const { tris, vtStart, vt } = this.body, o = this._c ||= {}; let best = 1e9;
    for (let e = vtStart[v]; e < vtStart[v + 1]; e++) {
      const t = vt[e] * 3, d = triPoint(x, y, z, B, tris[t], tris[t + 1], tris[t + 2]);
      if (d < best) { best = d; o.a = tris[t]; o.b = tris[t + 1]; o.c = tris[t + 2]; o.u = R.u; o.v = R.v; o.w = R.w; o.x = R.x; o.y = R.y; o.z = R.z; }
    }
    o.d = best; return o;
  }

  /** Shoes are thicker than the feet in them. */
  shod(on) { const { pad, pad0, foot, body } = this; for (let i = 0; i < body.n; i++) pad[i] = pad0[i] + (on && foot[i] ? .011 * smooth(.1, .075, body.rest[i * 3 + 1]) : 0); }

  /** New body pose for the coming frame. */
  moveBody(pos, nrm) { this.b0.set(this.b1); this.b1.set(pos); this.bn.set(nrm); this.bodyDirty = true; this.moving = true; this.still = 0; }

  /** Skin pressed against other skin (armpit, groin, bent knee) leaves no room for cloth: only cloth that belongs to that limb still feels it. */
  squeeze(part = 1) {
    const { b1, bn, body, bodyGrid: G } = this, N = body.meta.bodyVerts, { start, items, c } = G, { off, limb } = this, reg = body.region, S = this._sq = (this._sq || 0) + 1;
    for (let i = S % part; i < N; i += part) {
      if (reg[i] === 5) continue;
      const X = b1[i * 3], Y = b1[i * 3 + 1], Z = b1[i * 3 + 2], a = bn[i * 3], b = bn[i * 3 + 1], d = bn[i * 3 + 2]; let hit = 0;
      const qx = X + a * .012, qy = Y + b * .012, qz = Z + d * .012, ix = Math.floor(qx / c - .5), iy = Math.floor(qy / c - .5), iz = Math.floor(qz / c - .5);
      for (let k = 0; k < 8 && hit !== 1; k++) {
        const h = G.key(ix + (k & 1), iy + (k >> 1 & 1), iz + (k >> 2));
        for (let e = start[h], z = start[h + 1]; e < z; e++) {
          const j = items[e] * 3; if (a * bn[j] + b * bn[j + 1] + d * bn[j + 2] > -.35) continue;
          const dx = X - b1[j], dy = Y - b1[j + 1], dz = Z - b1[j + 2]; if (dx * dx + dy * dy + dz * dz > .0009) continue;
          if (dx * bn[j] + dy * bn[j + 1] + dz * bn[j + 2] < .014 && dx * a + dy * b + dz * d < .004) { hit = limb[items[e]] === limb[i] ? 2 : 1; if (hit === 1) break; }
        }
      }
      off[i] = hit;
    }
  }

  collide() {
    const { n, x, near, hasC, cp, b0, b1, bn, body, bodyGrid: G } = this;
    if (this.bodyDirty) { G.build(b0, body.meta.bodyVerts); this.squeeze(this.moving ? 3 : 1); this.bodyDirty = this.moving; }
    const { off, home, limb, cin, lid, clip, snug, lift } = this;
    const c = G.c, { start, items } = G, size = G.size;
    const { vtStart, vt, tris } = body;
    for (let i = 0; i < n; i++) {
      hasC[i] = 0; if (!this.w[i]) continue; const hm = home[i];
      const X = x[i * 3], Y = x[i * 3 + 1], Z = x[i * 3 + 2], ix = Math.floor(X / c), iy = Math.floor(Y / c), iz = Math.floor(Z / c);
      let best = c * c * 1.2, bv = near[i];
      if (bv >= 0 && (i + this.frames) % 4) {
        best = (b0[bv * 3] - X) ** 2 + (b0[bv * 3 + 1] - Y) ** 2 + (b0[bv * 3 + 2] - Z) ** 2; let from = -1;
        while (from !== bv) { from = bv; for (let e = vtStart[from], z = vtStart[from + 1]; e < z; e++) for (let k = 0, t = vt[e] * 3; k < 3; k++) { const v = tris[t + k]; if (off[v] && !(hm & limb[v])) continue; const d = (b0[v * 3] - X) ** 2 + (b0[v * 3 + 1] - Y) ** 2 + (b0[v * 3 + 2] - Z) ** 2; if (d < best) { best = d; bv = v; } } }
        if (best > .006 || off[bv] && !(hm & limb[bv])) bv = -1;
      } else { bv = -1; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) {
        const k = G.key(ix + a, iy + b, iz + d);
        for (let e = start[k], z = start[k + 1]; e < z; e++) { const v = items[e]; if (off[v] && !(hm & limb[v])) continue; const dx = b0[v * 3] - X, dy = b0[v * 3 + 1] - Y, dz = b0[v * 3 + 2] - Z, q = dx * dx + dy * dy + dz * dz; if (q < best) { best = q; bv = v; } }
      } }
      if (bv < 0) {
        // deep inside or far away: walk from the last known vertex
        bv = near[i]; if (bv < 0) continue;
        let q = (b0[bv * 3] - X) ** 2 + (b0[bv * 3 + 1] - Y) ** 2 + (b0[bv * 3 + 2] - Z) ** 2, go = true;
        while (go) { go = false; for (let e = vtStart[bv], z = vtStart[bv + 1]; e < z && !go; e++) for (let k = 0; k < 3; k++) { const v = tris[vt[e] * 3 + k], d = (b0[v * 3] - X) ** 2 + (b0[v * 3 + 1] - Y) ** 2 + (b0[v * 3 + 2] - Z) ** 2; if (d < q - 1e-12) { q = d; bv = v; go = true; break; } } }
        if (q > (cin[i] ? .04 : .006)) { near[i] = -1; continue; }
      }
      near[i] = bv; if (off[bv] && !(hm & limb[bv])) continue;
      const r = this.closest(X, Y, Z, bv, b0), o = i * 9, { a, b, c: cc, u, v, w } = r;
      let nx = bn[a * 3] * u + bn[b * 3] * v + bn[cc * 3] * w, ny = bn[a * 3 + 1] * u + bn[b * 3 + 1] * v + bn[cc * 3 + 1] * w, nz = bn[a * 3 + 2] * u + bn[b * 3 + 2] * v + bn[cc * 3 + 2] * w;
      const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      cp[o] = r.x; cp[o + 1] = r.y; cp[o + 2] = r.z; cp[o + 3] = nx * l; cp[o + 4] = ny * l; cp[o + 5] = nz * l;
      cp[o + 6] = b1[a * 3] * u + b1[b * 3] * v + b1[cc * 3] * w - r.x; cp[o + 7] = b1[a * 3 + 1] * u + b1[b * 3 + 1] * v + b1[cc * 3 + 1] * w - r.y; cp[o + 8] = b1[a * 3 + 2] * u + b1[b * 3 + 2] * v + b1[cc * 3 + 2] * w - r.z;
      hasC[i] = 1; this.cpad[i] = this.pad[a] + lift[i]; clip[i] = cin[i] && lid[a] ? lid[a] : snug[i];
    }
  }

  /** Nearest skin on the limb this bit of cloth was cut for. */
  under(i) {
    const { own, ownT, limb, home, x, b1, body: { vtStart, vt, tris, meta } } = this; if (ownT[i] === this.frames) return own[i]; ownT[i] = this.frames;
    const m = home[i] & 30 || 1, X = x[i * 3], Y = x[i * 3 + 1], Z = x[i * 3 + 2], D = v => (b1[v * 3] - X) ** 2 + (b1[v * 3 + 1] - Y) ** 2 + (b1[v * 3 + 2] - Z) ** 2; let v = own[i], d = 1e9;
    if (v < 0) { for (let k = i % 7; k < meta.bodyVerts; k += 7) if (limb[k] & m) { const q = D(k); if (q < d) { d = q; v = k; } } } else d = D(v);
    for (let from = -1; from !== v;) { from = v; for (let e = vtStart[from]; e < vtStart[from + 1]; e++) for (let k = 0; k < 3; k++) { const u = tris[vt[e] * 3 + k]; if (!(limb[u] & m)) continue; const q = D(u); if (q < d - 1e-12) { d = q; v = u; } } }
    return own[i] = v;
  }

  /** Self-contact pairs within a garment and ordered contacts between layers. */
  pairUp() {
    const { n, x, gid, limb, hasC, layer, lap, rad, nrm, gap, home, near, off, cin, bn, pairs, pairR, pairN, grid: G, vtS, vt, tri, w } = this, shut = i => near[i] >= 0 && off[near[i]] === 1; G.build(x, n, this.idle);
    const tucked = this.garments.some(g => g.mesh.tucked), c = G.c, { start, items } = G, idle = this.idle; let np = 0, nl = 0; const maxP = this.pairs.length / 2, multi = this.garments.length > 1 || this.lapped;
    for (let i = 0; i < n; i++) {
      const X = x[i * 3], Y = x[i * 3 + 1], Z = x[i * 3 + 2], ix = Math.floor(X / c), iy = Math.floor(Y / c), iz = Math.floor(Z / c), g = gid[i], r = rad[i] + .009; if (idle && idle[i]) continue;
      let dn = 4e-4, jn = -1, up = 4e-4, ju = -1;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) {
        const k = G.key(ix + a, iy + b, iz + d);
        for (let e = start[k], z = start[k + 1]; e < z; e++) {
          const j = items[e]; if (j === i) continue;
          const dx = x[j * 3] - X, dy = x[j * 3 + 1] - Y, dz = x[j * 3 + 2] - Z, q = dx * dx + dy * dy + dz * dz;
          const own = gid[j] === g, over = own && lap[i] && lap[j] && lap[i] >> 3 === lap[j] >> 3 ? lap[i] - lap[j] : 0; // wrapped fronts and turned collars have a side that goes on top
          if (own && !over) {
            if (j <= i || cin[i] && cin[j] || !(w[i] || w[j]) || np >= maxP) continue;
            // a sleeve and the side of the bodice, or two trouser legs: the skin under each says which way is apart, even once they have crossed
            const cut = (home[i] ^ home[j]) & 30 && !(home[i] & home[j] & 30); // and one cloth folded into the crease between belly and thigh, by the skin each side lies on
            if (q < 4e-4 && (cut || hasC[i] && hasC[j] && limb[near[i]] !== limb[near[j]])) {
              const s = (cut ? this.under(i) : near[i]) * 3, t = (cut ? this.under(j) : near[j]) * 3; let a = bn[t] - bn[s], b = bn[t + 1] - bn[s + 1], c = bn[t + 2] - bn[s + 2]; const l = Math.sqrt(a * a + b * b + c * c);
              if (l > 1.1) {
                a /= l; b /= l; c /= l; const h = -(dx * a + dy * b + dz * c), m = gap.get(i * 65536 + j) ?? rad[i];
                if (q - h * h < .8 * m * m && h < m + .006) { pairN[np * 3] = a; pairN[np * 3 + 1] = b; pairN[np * 3 + 2] = c; pairs[np * 2] = i; pairs[np * 2 + 1] = j; pairR[np++] = m; } if (h < m) continue;
              }
            }
            if (q < r * r) { pairN[np * 3] = 9; pairs[np * 2] = i; pairs[np * 2 + 1] = j; pairR[np++] = gap.get(i * 65536 + j) ?? rad[i]; }
          }
          else if (!own && !(home[i] & home[j]) && (shut(i) || shut(j))) continue; else if (own ? over > 0 : layer[j] < layer[i]) { if (q < dn) { dn = q; jn = j; } } else if (q < up) { up = q; ju = j; }
        }
      }
      if (!multi) continue;
      for (const [j, s] of [[jn, 1], [ju, -1]]) {
        if (j < 0) continue;
        let best = 1e9, t0 = 0, u = 0, v = 0, ww = 0;
        for (let e = vtS[j]; e < vtS[j + 1]; e++) { const t = vt[e], d = triPoint(X, Y, Z, x, tri[t], tri[t + 1], tri[t + 2]); if (d < best) { best = d; t0 = t; u = R.u; v = R.v; ww = R.w; } }
        const A = tri[t0], B = tri[t0 + 1], C = tri[t0 + 2];
        let nx = nrm[A * 3] * u + nrm[B * 3] * v + nrm[C * 3] * ww, ny = nrm[A * 3 + 1] * u + nrm[B * 3 + 1] * v + nrm[C * 3 + 1] * ww, nz = nrm[A * 3 + 2] * u + nrm[B * 3 + 2] * v + nrm[C * 3 + 2] * ww;
        const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); nx *= l; ny *= l; nz *= l;
        if (tucked && (cin[i] || cin[A])) continue; // it runs down inside the waistband
        const px = x[A * 3] * u + x[B * 3] * v + x[C * 3] * ww, py = x[A * 3 + 1] * u + x[B * 3 + 1] * v + x[C * 3 + 1] * ww, pz = x[A * 3 + 2] * u + x[B * 3 + 2] * v + x[C * 3 + 2] * ww;
        const d = s * ((X - px) * nx + (Y - py) * ny + (Z - pz) * nz), agree = nrm[i * 3] * nx + nrm[i * 3 + 1] * ny + nrm[i * 3 + 2] * nz;
        const up = this.loft[s > 0 ? A : i]; if (d > .012 + up || d < -.02 || agree < (s < 0 ? .3 : d < 0 ? -.1 : -1) || s < 0 && d < -.012) continue;
        // skip contacts that would pull past an open edge
        const side = Math.sqrt(Math.max(0, best - d * d)); if (side > .006) continue;
        const o = nl * 4, f = nl * 7; if ((nl + 1) * 4 > this.lay.length) break;
        this.lay[o] = i; this.lay[o + 1] = A; this.lay[o + 2] = B; this.lay[o + 3] = C;
        this.layF[f] = nx * s; this.layF[f + 1] = ny * s; this.layF[f + 2] = nz * s; this.layF[f + 3] = u; this.layF[f + 4] = v; this.layF[f + 5] = ww; this.layF[f + 6] = (this.th[i] + this.th[A]) * .5 + .0022 + up; nl++;
      }
    }
    this.nPairs = np; this.nLay = nl;
  }

  /** Real mesh edges with the corners facing them, and a flag for particles that are neighbours in the cloth. */
  edges() {
    const { tri, n } = this, M = new Map(), E = [];
    for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = tri[t + k], b = tri[t + (k + 1) % 3], c = tri[t + (k + 2) % 3], q = a < b ? a * n + b : b * n + a, i = M.get(q); if (i === undefined) { M.set(q, E.length); E.push(a, b, c, c); } else E[i + 3] = c; }
    this.mE = Uint32Array.from(E); this.xI = new Uint32Array(5 * 4096); this.xF = new Float64Array(8 * 4096); this.nX = 0;
    const S = new Uint32Array(n + 1); for (let i = 0; i < E.length; i += 4) { S[E[i] + 1]++; S[E[i + 1] + 1]++; } for (let i = 0; i < n; i++) S[i + 1] += S[i];
    const N = new Uint32Array(S[n]), at = S.slice(); for (let i = 0; i < E.length; i += 4) { N[at[E[i]]++] = E[i + 1]; N[at[E[i + 1]]++] = E[i]; } this.ringS = S; this.ring = N;
  }

  /**
   * Finds edges that pierce triangles of the same garment, and the direction that
   * shortens each crossing (intersection contour minimisation, Volino 2006). It needs
   * no memory of which side was which, so it also undoes tangles it did not see form.
   */
  crossings() {
    const { n, x, tri, vtS, vt, mE, pairs, nPairs, ringS, ring, xI, xF, tang, near, off } = this, wedged = i => near[i] >= 0 && off[near[i]] === 1; tang.fill(0); this.nX = 0; const mark = this._mk ||= new Int32Array(0), M = mark.length === n ? mark : this._mk = new Int32Array(n).fill(-1);
    // distant pairs only: neighbours in the cloth cannot cross
    const cnt = this._cn?.length === n + 1 ? this._cn.fill(0) : this._cn = new Uint32Array(n + 1), far = this._far ||= []; let nf = 0; M.fill(-1);
    for (let k = 0, last = -1; k < nPairs; k++) {
      const i = pairs[k * 2], j = pairs[k * 2 + 1];
      if (i !== last) { last = i; M[i] = i; for (let e = ringS[i]; e < ringS[i + 1]; e++) { const a = ring[e]; M[a] = i; for (let f = ringS[a]; f < ringS[a + 1]; f++) M[ring[f]] = i; } }
      if (M[j] === i) continue; far[nf++] = i; far[nf++] = j; cnt[i + 1]++; cnt[j + 1]++;
    }
    if (!nf) return; for (let i = 0; i < n; i++) cnt[i + 1] += cnt[i];
    const L = this._fl?.length >= nf ? this._fl : this._fl = new Uint32Array(nf * 2), at = cnt.slice(); for (let k = 0; k < nf; k += 2) { const i = far[k], j = far[k + 1]; L[at[i]++] = j; L[at[j]++] = i; }
    const seen = this._sn?.length === tri.length / 3 ? this._sn : this._sn = new Int32Array(tri.length / 3); seen.fill(-1); let nx = 0;
    for (let e = 0; e < mE.length; e += 4) {
      const p = mE[e], q = mE[e + 1]; if (cnt[p] === cnt[p + 1] && cnt[q] === cnt[q + 1] || wedged(p) || wedged(q)) continue; // nothing can come free inside an armpit
      const P = p * 3, Q = q * 3, px = x[P], py = x[P + 1], pz = x[P + 2], dx = x[Q] - px, dy = x[Q + 1] - py, dz = x[Q + 2] - pz;
      for (let side = 0; side < 2; side++) for (let g = cnt[side ? q : p], ge = cnt[(side ? q : p) + 1]; g < ge; g++) for (let f = vtS[L[g]], fe = vtS[L[g] + 1]; f < fe; f++) {
        const t = vt[f]; if (seen[t / 3] === e) continue; seen[t / 3] = e; const a = tri[t], b = tri[t + 1], c = tri[t + 2]; if (a === p || a === q || b === p || b === q || c === p || c === q) continue;
        const A = a * 3, B = b * 3, C = c * 3, ux = x[B] - x[A], uy = x[B + 1] - x[A + 1], uz = x[B + 2] - x[A + 2], vx = x[C] - x[A], vy = x[C + 1] - x[A + 1], vz = x[C + 2] - x[A + 2];
        const hx = dy * vz - dz * vy, hy = dz * vx - dx * vz, hz = dx * vy - dy * vx, det = ux * hx + uy * hy + uz * hz; if (det < 1e-14 && det > -1e-14) continue;
        const F = 1 / det, sx = px - x[A], sy = py - x[A + 1], sz = pz - x[A + 2], u = F * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) continue;
        const kx = sy * uz - sz * uy, ky = sz * ux - sx * uz, kz = sx * uy - sy * ux, v = F * (dx * kx + dy * ky + dz * kz); if (v < 0 || u + v > 1) continue; const s = F * (vx * kx + vy * ky + vz * kz); if (s < 0 || s > 1) continue;
        // direction, summed over the one or two triangles that hang on the edge
        let Nx = uy * vz - uz * vy, Ny = uz * vx - ux * vz, Nz = ux * vy - uy * vx, l = 1 / (Math.sqrt(Nx * Nx + Ny * Ny + Nz * Nz) || 1); Nx *= l; Ny *= l; Nz *= l;
        const EN = dx * Nx + dy * Ny + dz * Nz; let Gx = 0, Gy = 0, Gz = 0;
        for (let o = 2; o < 4; o++) {
          if (o === 3 && mE[e + 3] === mE[e + 2]) break; const O = mE[e + o] * 3, ox = x[O] - px, oy = x[O + 1] - py, oz = x[O + 2] - pz, mx = dy * oz - dz * oy, my = dz * ox - dx * oz, mz = dx * oy - dy * ox;
          let rx = my * Nz - mz * Ny, ry = mz * Nx - mx * Nz, rz = mx * Ny - my * Nx; const rl = Math.sqrt(rx * rx + ry * ry + rz * rz); if (rl < 1e-12) continue;
          const inward = (rx * (ox - dx * s) + ry * (oy - dy * s) + rz * (oz - dz * s)), along = inward < 0 ? -1 / rl : 1 / rl; rx *= along; ry *= along; rz *= along;
          const k = 2 * (dx * rx + dy * ry + dz * rz) / (Math.abs(EN) < 1e-6 ? 1e-6 : EN); Gx += rx - k * Nx; Gy += ry - k * Ny; Gz += rz - k * Nz;
        }
        l = Math.sqrt(Gx * Gx + Gy * Gy + Gz * Gz); if (l < 1e-9 || nx >= 4096) continue; l = 1 / Math.sqrt(l * l + .09);
        xI[nx * 5] = p; xI[nx * 5 + 1] = q; xI[nx * 5 + 2] = a; xI[nx * 5 + 3] = b; xI[nx * 5 + 4] = c; const o = nx * 8; xF[o] = 1 - s; xF[o + 1] = s; xF[o + 2] = -(1 - u - v); xF[o + 3] = -u; xF[o + 4] = -v; xF[o + 5] = Gx * l; xF[o + 6] = Gy * l; xF[o + 7] = Gz * l; nx++;
      }
    }
    this.nX = nx; const hits = this._ht?.length === n ? this._ht.fill(0) : this._ht = new Uint16Array(n); for (let k = 0; k < nx * 5; k++) hits[xI[k]]++;
    for (let k = 0; k < nx; k++) { let m = 1; for (let c = 0; c < 5; c++) { m = Math.max(m, hits[xI[k * 5 + c]]); tang[xI[k * 5 + c]] = 1; } for (let c = 5; c < 8; c++) xF[k * 8 + c] /= m; } // a corner in many crossings moves no further than one in a single crossing
  }

  air() {
    const { n, v, nrm, area, w, acc, x, wind, time } = this, W = Math.hypot(...wind);
    for (let i = 0; i < n; i++) {
      if (!w[i]) continue; const o = i * 3; let a = wind[0], b = wind[1], c = wind[2];
      if (W) { const s = 1 + this.gust * (Math.sin(time * 2.3 + x[o] * 3 + x[o + 2] * 2) * .5 + Math.sin(time * 5.1 + x[o + 1] * 6 + x[o] * 5) * .35 + Math.sin(time * .9) * .4); a *= s; b *= s; c *= s; b += W * this.gust * .25 * Math.sin(time * 3.7 + x[o + 2] * 7); }
      a -= v[o]; b -= v[o + 1]; c -= v[o + 2];
      const d = a * nrm[o] + b * nrm[o + 1] + c * nrm[o + 2], f = Math.min(this.drag * Math.abs(d) * area[i] * w[i], 25) * d;
      acc[o] = nrm[o] * f; acc[o + 1] = nrm[o + 1] * f; acc[o + 2] = nrm[o + 2] * f;
    }
  }

  refreshNormals() { normals(this.x, this.tri, this.nrm); }

  step(dt, sub) {
    if (!this.n) return;
    const { n, x, p, v, w, eI, eL, eC, eQ, bI, bK, bC, hasC, clip, cp, cpad, th, mu, acc } = this;
    this.time += dt; this.refreshNormals(); this.collide(); if (!(this.frames & 1) || this.moving || this.speed > .2) this.pairUp(); if (this.frames % 3 === 0) this.crossings(); this.air();
    const h = dt / sub, ih2 = 1 / (h * h), ib2 = ih2 / 2, ne = eL.length, nb = bC.length, { pairs, pairR, pairN, lay, layF, nPairs, nLay, rad, tS, tL } = this, slack = 1.0, squash = 20;
    const damp = Math.exp(-(this.damping ?? 1.5) * h), H = this.holds || [], { b0, b1, bn } = this, st = this.stool, vmax = (this.reach || .0055) / h; // slower than the contact search can see in one frame
    const g = this.gravity * h;
    if (this.grabs) for (const g of this.grabs.values()) { const d = Math.hypot(g.to[0] - g.at[0], g.to[1] - g.at[1], g.to[2] - g.at[2]), k = d > .02 ? .02 / d : 1; for (let a = 0; a < 3; a++) g.at[a] += (g.to[a] - g.at[a]) * k; }
    for (let s = 0; s < sub; s++) {
      const f1 = (s + 1) / sub, f0 = s / sub;
      for (let i = 0; i < n; i++) {
        const o = i * 3; if (!w[i]) { p[o] = x[o]; p[o + 1] = x[o + 1]; p[o + 2] = x[o + 2]; continue; }
        let a = (v[o] + acc[o] * h) * damp, b = (v[o + 1] + acc[o + 1] * h - g) * damp, c = (v[o + 2] + acc[o + 2] * h) * damp;
        const m = a * a + b * b + c * c; if (m > vmax * vmax) { const k = vmax / Math.sqrt(m); a *= k; b *= k; c *= k; }
        p[o] = x[o]; p[o + 1] = x[o + 1]; p[o + 2] = x[o + 2];
        x[o] += a * h; x[o + 1] += b * h; x[o + 2] += c * h;
      }
      for (let k = 0; k < H.length; k++) {
        const q = H[k], o = q.p * 3, A = q.a * 3, B = q.b * 3, C = q.c * 3; p[o] = x[o]; p[o + 1] = x[o + 1]; p[o + 2] = x[o + 2];
        for (let j = 0; j < 3; j++) { const s0 = b0[A + j] * q.u + b0[B + j] * q.v + b0[C + j] * q.w, s1 = b1[A + j] * q.u + b1[B + j] * q.v + b1[C + j] * q.w; x[o + j] = s0 + (s1 - s0) * f1 + (bn[A + j] * q.u + bn[B + j] * q.v + bn[C + j] * q.w) * q.off; }
      }
      // bending first, stretch last so lengths win; bending is soft enough to solve every other substep
      if (s & 1) for (let k = 0; k < nb; k++) {
        const q = k * 4, a = bI[q] * 3, b = bI[q + 1] * 3, c = bI[q + 2] * 3, d = bI[q + 3] * 3, k0 = bK[q], k1 = bK[q + 1], k2 = bK[q + 2], k3 = bK[q + 3];
        const w0 = w[bI[q]] * k0, w1 = w[bI[q + 1]] * k1, w2 = w[bI[q + 2]] * k2, w3 = w[bI[q + 3]] * k3, t = 1 / (w0 * k0 + w1 * k1 + w2 * k2 + w3 * k3 + bC[k] * ib2 + 1e-9);
        const ex = (x[a] * k0 + x[b] * k1 + x[c] * k2 + x[d] * k3) * t, ey = (x[a + 1] * k0 + x[b + 1] * k1 + x[c + 1] * k2 + x[d + 1] * k3) * t, ez = (x[a + 2] * k0 + x[b + 2] * k1 + x[c + 2] * k2 + x[d + 2] * k3) * t;
        x[a] -= ex * w0; x[a + 1] -= ey * w0; x[a + 2] -= ez * w0; x[b] -= ex * w1; x[b + 1] -= ey * w1; x[b + 2] -= ez * w1;
        x[c] -= ex * w2; x[c + 1] -= ey * w2; x[c + 2] -= ez * w2; x[d] -= ex * w3; x[d + 1] -= ey * w3; x[d + 2] -= ez * w3;
      }
      for (let k = 0; k < ne; k++) {
        const i = eI[k * 2], j = eI[k * 2 + 1], a = i * 3, b = j * 3, wi = w[i], wj = w[j], W = wi + wj; if (!W) continue;
        const dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
        // cloth buckles rather than resisting compression, so squash is far softer
        const e = l - eL[k], al = (e < 0 ? eC[k] * squash * eQ[k] : eC[k]) * ih2, m = -e / (l * (W + al));
        x[a] += dx * m * wi; x[a + 1] += dy * m * wi; x[a + 2] += dz * m * wi; x[b] -= dx * m * wj; x[b + 1] -= dy * m * wj; x[b + 2] -= dz * m * wj;
      }
      if (s & 1) for (let i = 0; i < n; i++) {
        const j = tS[i]; if (j < 0 || !w[i]) continue; const a = i * 3, b = j * 3, dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], q = dx * dx + dy * dy + dz * dz, L = tL[i] * slack;
        if (q > L * L) { const l = Math.sqrt(q), m = .6 * (l - L) / l; x[a] += dx * m; x[a + 1] += dy * m; x[a + 2] += dz * m; }
      }
      if (this.grabs) for (const g of this.grabs.values()) for (const q of g.P) { const a = q.i * 3, k = .22 * q.k; for (let c = 0; c < 3; c++) x[a + c] += (g.at[c] + q.o[c] * .85 - x[a + c]) * k; }
      for (let k = 0; k < nPairs; k++) {
        const i = pairs[k * 2], j = pairs[k * 2 + 1]; const a = i * 3, b = j * 3, dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2], r = pairR[k], N = k * 3;
        if (pairN[N] < 2) {
          const A = pairN[N], B = pairN[N + 1], C = pairN[N + 2], d = r * .7 - dx * A - dy * B - dz * C, W = w[i] + w[j]; if (d <= 0 || !W) continue; const m = Math.min(d * .5, MAXPUSH * .5) / W, mi = m * w[i], mj = m * w[j];
          x[a] += A * mi; x[a + 1] += B * mi; x[a + 2] += C * mi; x[b] -= A * mj; x[b + 1] -= B * mj; x[b + 2] -= C * mj; continue;
        }
        const q = dx * dx + dy * dy + dz * dz;
        if (q >= r * r) continue; const l = Math.sqrt(q) || 1e-9, m = .5 * (r - l) / (l * (w[i] + w[j]));
        x[a] += dx * m * w[i]; x[a + 1] += dy * m * w[i]; x[a + 2] += dz * m * w[i]; x[b] -= dx * m * w[j]; x[b + 1] -= dy * m * w[j]; x[b + 2] -= dz * m * w[j];
      }
      for (let k = 0; k < this.nX; k++) { // crossed cloth slides along the crossing until it comes free
        const { xI, xF } = this, o = k * 5, f = k * 8; let S = 1e-9; for (let c = 0; c < 5; c++) S += w[xI[o + c]] * (xF[f + c] * xF[f + c] + .05);
        const m = 5e-4 / S; for (let c = 0; c < 5; c++) { const i = xI[o + c], q = w[i] * xF[f + c] * m; if (!q) continue; x[i * 3] += xF[f + 5] * q; x[i * 3 + 1] += xF[f + 6] * q; x[i * 3 + 2] += xF[f + 7] * q; }
      }
      for (let k = 0; k < nLay; k++) {
        const o = k * 4, f = k * 7, i = lay[o], A = lay[o + 1], B = lay[o + 2], C = lay[o + 3], a = i * 3, b = A * 3, c = B * 3, d = C * 3, nx = layF[f], ny = layF[f + 1], nz = layF[f + 2], u = layF[f + 3], t = layF[f + 4], r = layF[f + 5];
        const q = (x[a] - x[b] * u - x[c] * t - x[d] * r) * nx + (x[a + 1] - x[b + 1] * u - x[c + 1] * t - x[d + 1] * r) * ny + (x[a + 2] - x[b + 2] * u - x[c + 2] * t - x[d + 2] * r) * nz - layF[f + 6];
        if (q >= 0) continue;
        const wi = w[i], wa = w[A] * u, wb = w[B] * t, wc = w[C] * r, S = wi + wa * u + wb * t + wc * r + (w[A] + w[B] + w[C]) * .05; if (!S) continue; // the last term keeps pinned corners from dividing by ~0
        const m = -Math.max(q, -MAXPUSH) / S;
        x[a] += nx * m * wi; x[a + 1] += ny * m * wi; x[a + 2] += nz * m * wi;
        x[b] -= nx * m * wa; x[b + 1] -= ny * m * wa; x[b + 2] -= nz * m * wa; x[c] -= nx * m * wb; x[c + 1] -= ny * m * wb; x[c + 2] -= nz * m * wb; x[d] -= nx * m * wc; x[d + 1] -= ny * m * wc; x[d + 2] -= nz * m * wc;
        // friction between layers
        if (!wi) continue;
        let tx = (x[a] - p[a]) - (x[b] - p[b]) * u - (x[c] - p[c]) * t - (x[d] - p[d]) * r, ty = (x[a + 1] - p[a + 1]) - (x[b + 1] - p[b + 1]) * u - (x[c + 1] - p[c + 1]) * t - (x[d + 1] - p[d + 1]) * r, tz = (x[a + 2] - p[a + 2]) - (x[b + 2] - p[b + 2]) * u - (x[c + 2] - p[c + 2]) * t - (x[d + 2] - p[d + 2]) * r;
        const nn = tx * nx + ty * ny + tz * nz; tx -= nn * nx; ty -= nn * ny; tz -= nn * nz;
        const T = Math.sqrt(tx * tx + ty * ty + tz * tz); if (T < 1e-9) continue;
        const z = Math.min(1, mu[i] * Math.min(-q, MAXPUSH) / T) / S;
        x[a] -= tx * z * wi; x[a + 1] -= ty * z * wi; x[a + 2] -= tz * z * wi; x[b] += tx * z * wa; x[b + 1] += ty * z * wa; x[b + 2] += tz * z * wa; x[c] += tx * z * wb; x[c + 1] += ty * z * wb; x[c + 2] += tz * z * wb; x[d] += tx * z * wc; x[d + 1] += ty * z * wc; x[d + 2] += tz * z * wc;
      }
      for (let i = 0; i < n; i++) {
        if (!w[i]) continue; const o = i * 3, T = th[i] * .5 + SKIN;
        if (hasC[i]) {
          const q = i * 9, nx = cp[q + 3], ny = cp[q + 4], nz = cp[q + 5];
          let d = (x[o] - cp[q] - cp[q + 6] * f1) * nx + (x[o + 1] - cp[q + 1] - cp[q + 7] * f1) * ny + (x[o + 2] - cp[q + 2] - cp[q + 8] * f1) * nz - T - cpad[i];
          if (d + T > clip[i]) { const m = Math.min(d + T - clip[i], MAXPUSH); x[o] -= nx * m; x[o + 1] -= ny * m; x[o + 2] -= nz * m; d -= m; }
          if (d < 0) {
            d = Math.max(d, -MAXPUSH); x[o] -= nx * d; x[o + 1] -= ny * d; x[o + 2] -= nz * d;
            const e = f1 - f0; let tx = x[o] - p[o] - cp[q + 6] * e, ty = x[o + 1] - p[o + 1] - cp[q + 7] * e, tz = x[o + 2] - p[o + 2] - cp[q + 8] * e; const m = tx * nx + ty * ny + tz * nz; tx -= m * nx; ty -= m * ny; tz -= m * nz;
            const L = Math.sqrt(tx * tx + ty * ty + tz * tz); if (L > 1e-9) { const k = Math.min(1, -mu[i] * d / L); x[o] -= tx * k; x[o + 1] -= ty * k; x[o + 2] -= tz * k; }
          }
        }
        if (st && x[o + 1] < st.y + T) {
          const dx = x[o] - st.x, dz = x[o + 2] - st.z, r = Math.sqrt(dx * dx + dz * dz), top = st.y + T - x[o + 1], out = st.r + T - r;
          if (out > 0) { if (top < out) { x[o + 1] += Math.min(top, MAXPUSH); x[o] = p[o] + (x[o] - p[o]) * .5; x[o + 2] = p[o + 2] + (x[o + 2] - p[o + 2]) * .5; } else { const k = Math.min(out, MAXPUSH) / (r || 1); x[o] += dx * k; x[o + 2] += dz * k; } }
        }
        if (x[o + 1] < T) { const d = T - x[o + 1]; x[o + 1] = T; const tx = x[o] - p[o], tz = x[o + 2] - p[o + 2], L = Math.hypot(tx, tz); if (L > 1e-9) { const k = Math.min(1, .5 * d / L); x[o] -= tx * k; x[o + 2] -= tz * k; } }
      }
      const ih = 1 / h; for (let i = 0; i < n; i++) { const o = i * 3; v[o] = (x[o] - p[o]) * ih; v[o + 1] = (x[o + 1] - p[o + 1]) * ih; v[o + 2] = (x[o + 2] - p[o + 2]) * ih; }
    }
    if (this.moving) { this.b0.set(this.b1); this.moving = false; this.bodyDirty = true; }
    let e = 0; for (let i = 0; i < n * 3; i++) e += v[i] * v[i];
    this.speed = Math.sqrt(e / n); this.frames++;
  }

  /** Mean and 99th percentile stretch, and the share of particles inside the body. */
  stats() {
    const s = []; for (let k = 0; k < this.eL.length; k++) { const a = this.eI[k * 2] * 3, b = this.eI[k * 2 + 1] * 3; s.push(Math.hypot(this.x[a] - this.x[b], this.x[a + 1] - this.x[b + 1], this.x[a + 2] - this.x[b + 2]) / this.eL[k] - 1); }
    s.sort((a, b) => a - b); this.bodyDirty = true; this.collide(); let inn = 0, deep = 0;
    for (let i = 0; i < this.n; i++) if (this.hasC[i]) { const q = i * 9, d = (this.x[i * 3] - this.cp[q]) * this.cp[q + 3] + (this.x[i * 3 + 1] - this.cp[q + 1]) * this.cp[q + 4] + (this.x[i * 3 + 2] - this.cp[q + 2]) * this.cp[q + 5]; if (d < 0) inn++; deep = Math.min(deep, d); }
    return { mean: s.reduce((a, b) => a + b, 0) / s.length, p50: s[s.length >> 1], p99: s[s.length * .99 | 0], max: s.at(-1), inside: inn / this.n, deep, speed: this.speed };
  }

  /** How far each particle is hidden under another garment, 0 to 1, easing in and out. */
  covered() {
    const { n, lay, nLay, layer } = this, c = this._cov?.length === n ? this._cov : this._cov = new Float32Array(n), hit = this._hit?.length === n ? this._hit.fill(0) : this._hit = new Uint8Array(n);
    for (let k = 0; k < nLay; k++) { const i = lay[k * 4], a = lay[k * 4 + 1]; if (layer[i] < layer[a]) hit[i] = 1; else if (layer[a] < layer[i]) hit[a] = hit[lay[k * 4 + 2]] = hit[lay[k * 4 + 3]] = 1; }
    const t = this.frames < 2 ? 1 : .12; for (let i = 0; i < n; i++) c[i] += (hit[i] - c[i]) * t; return c;
  }

  /** Per-particle tension for the strain view. */
  strain(out = new Float32Array(this.n)) {
    const c = this._sc ||= new Float32Array(this.n); if (c.length !== this.n) return (this._sc = null, this.strain(out)); out.fill(0); c.fill(0);
    const { eI, eL, eC, x } = this;
    for (let k = 0; k < eL.length; k++) { const i = eI[k * 2], j = eI[k * 2 + 1], a = i * 3, b = j * 3, s = (Math.hypot(x[a] - x[b], x[a + 1] - x[b + 1], x[a + 2] - x[b + 2]) / eL[k] - 1) / Math.sqrt(eC[k] * 100); out[i] += s; out[j] += s; c[i]++; c[j]++; }
    for (let i = 0; i < this.n; i++) out[i] /= c[i] || 1; return out;
  }
}

const R = { u: 0, v: 0, w: 0, x: 0, y: 0, z: 0 };
/** Closest point on a triangle (Ericson); squared distance, barycentrics in R. */
function triPoint(px, py, pz, B, i, j, k) {
  i *= 3; j *= 3; k *= 3;
  const ax = B[i], ay = B[i + 1], az = B[i + 2], abx = B[j] - ax, aby = B[j + 1] - ay, abz = B[j + 2] - az, acx = B[k] - ax, acy = B[k + 1] - ay, acz = B[k + 2] - az;
  const apx = px - ax, apy = py - ay, apz = pz - az, d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz; let v = 0, w = 0;
  if (!(d1 <= 0 && d2 <= 0)) {
    const bpx = px - B[j], bpy = py - B[j + 1], bpz = pz - B[j + 2], d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) v = 1;
    else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3);
      else {
        const cpx = px - B[k], cpy = py - B[k + 1], cpz = pz - B[k + 2], d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
        if (d6 >= 0 && d5 <= d6) w = 1;
        else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6);
          else { const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / (d4 - d3 + d5 - d6); v = 1 - w; } else { const q = 1 / (va + vb + vc); v = vb * q; w = vc * q; } }
        }
      }
    }
  }
  R.u = 1 - v - w; R.v = v; R.w = w; R.x = ax + abx * v + acx * w; R.y = ay + aby * v + acy * w; R.z = az + abz * v + acz * w;
  return (px - R.x) ** 2 + (py - R.y) ** 2 + (pz - R.z) ** 2;
}
