import { smooth, clamp } from './math.js?v=bd3ebeaf39';
import { normals } from './body.js?v=bd3ebeaf39';
import { Flesh, Grid, Pairs } from './flesh.js?v=bd3ebeaf39';
import { Wind } from './wind.js?v=bd3ebeaf39';

const MAXPUSH = .007, SKIN = .0032, PLAY = .008;
/** The stool: thickness of the seat, and how far its edge is rounded. */
const SEAT = .035, ROUND = .012;
const AIR = .04; // the layer of air that moves with cloth, kg/m²: sheers float down, wool drops
const TIGHT = 1.1; // radians left open between the two sides of the sharpest fold one edge can carry
const LEAN = .1; // cloth lying on skin gives way this much when something lies on top of it

const TAPE = .97; // an open neckline is finished with a band a little shorter than the edge, or it gapes
/**
 * XPBD cloth with small substeps. All garments share one particle system;
 * layers decide who lies on top of whom.
 */
export class Cloth {
  constructor(body) {
    this.fold2 = .012 ** 2;
    this.body = body; this.flesh = new Flesh(body); this.bodyGrid = new Grid(.032); this.grid = new Grid(.02);
    this.b0 = body.pos.slice(); this.b1 = body.pos.slice(); this.bn = body.nrm.slice();
    this.gravity = 9.81; this.wind = [0, 0, 0]; this.gust = .5; this.time = 0; this.breeze = new Wind(); this.stool = null;
    this.garments = []; this.n = 0;
    this.bodyDirty = true;
    this.pad = Float32Array.from({ length: body.n }, (_, i) => { const b = body.meta.bones[body.a.skinIndex[i * 4]]; return b.startsWith('finger') ? .011 : b.startsWith('wrist') ? .005 : 0; }); this.pad0 = this.pad.slice();
    this.foot = Uint8Array.from({ length: body.n }, (_, i) => /^(foot|toes)/.test(body.meta.bones[body.a.skinIndex[i * 4]]) ? 1 : 0);
    // which limb each patch of skin belongs to, as a bit: torso and head 1, arms 2 and 4, legs 8 and 16
    this.limb = Uint8Array.from({ length: body.n }, (_, i) => { const b = body.meta.bones[body.a.skinIndex[i * 4]], r = b.endsWith('.R'); return /^(upperarm|lowerarm|wrist|finger)/.test(b) ? r ? 4 : 2 : /leg|foot|toes/.test(b) ? r ? 16 : 8 : 1; });
    this.shin = this.limb.map((l, i) => /^(lowerleg|foot|toes)/.test(body.meta.bones[body.a.skinIndex[i * 4]]) ? l : 0);
    this.hand = Uint8Array.from({ length: body.n }, (_, i) => /^(lowerarm|wrist|finger)/.test(body.meta.bones[body.a.skinIndex[i * 4]]) ? 1 : 0);
    this.off = Uint8Array.from({ length: body.n }, (_, i) => i >= body.meta.bodyVerts ? 1 : 0);
  }

  /** garments: [{mesh, fabric, layer, x?, v?}] with x as starting positions (default: the cut's). */
  load(list) {
    this.grow = null;
    this.garments = list; if (this.grabs?.size) this.regrab = [...this.grabs]; let n = 0, nt = 0;
    for (const g of list) { g.at = n; n += g.mesh.n; nt += g.mesh.tri.length; }
    this.n = n;
    const F = (k, l) => this[k] = new Float64Array(l);
    F('x', n * 3); F('p', n * 3); F('v', n * 3); F('w', n); F('area', n); F('acc', n * 3);
    this.nrm = new Float32Array(n * 3); this.gid = new Uint8Array(n); this.layer = new Uint8Array(n); this.th = new Float64Array(n); this.mu = new Float64Array(n); this.rad = new Float64Array(n); this.fall = new Float32Array(n); this.prop = new Float32Array(n).fill(1);
    this.tri = new Uint32Array(nt); let to = 0;
    const eI = [], eL = [], eC = [], eQ = [], bI = [], bK = [], bC = [], bR = [];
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
      for (let i = 0; i < m.n; i++) { this.area[o + i] = mass[i]; this.w[o + i] = 1 / Math.max(mass[i] * (f.density + AIR), 1e-7); this.fall[o + i] = f.density / (f.density + AIR); this.gid[o + i] = gi; this.layer[o + i] = g.layer; this.th[o + i] = f.thick; this.mu[o + i] = f.mu; this.rad[o + i] = g.h * .75; } // wide enough that a point cannot slip through a triangle
      const foot = (p, q, r) => { const l = L(p, q), x = ((uv[r * 2] - uv[p * 2]) * (uv[q * 2] - uv[p * 2]) + (uv[r * 2 + 1] - uv[p * 2 + 1]) * (uv[q * 2 + 1] - uv[p * 2 + 1])) / l; return [x, Math.sqrt(Math.max(L(p, r) ** 2 - x * x, 0))]; };
      const across = (a, b, c, e0, e1, d, th) => { const [t1, h1] = foot(a, b, c), [t2, h2] = foot(e0, e1, d); return Math.sqrt(h1 * h1 + h2 * h2 - 2 * h1 * h2 * Math.cos(th) + (t1 - t2) ** 2); }; // from corner to corner over a shared edge, opened to th
      const cot = (a, b, c) => { // angle at a in triangle abc, from flat lengths
        const x = L(a, b), y = L(a, c), z = L(b, c), d = (x * x + y * y - z * z) / (2 * x * y); return d / Math.sqrt(Math.max(1 - d * d, 1e-4)); };
      // folds finer than the mesh can carry turn into noise, so very limp cloth is stiffened a little until the mesh is fine enough
      const bend = Math.max(f.bend, Math.min(f.bend * 4, 9.8 * f.density * (1.15 * g.h) ** 3));
      for (const s of E.values()) {
        const [a, b, c, A0] = s[0], pn = m.panels[m.panelOf[a]];
        let l = L(a, b); if (s[1]) l = (l + L(s[1][0], s[1][1])) / 2;
        const dx = (uv[a * 2] - uv[b * 2]) / L(a, b), dy = (uv[a * 2 + 1] - uv[b * 2 + 1]) / L(a, b), sh = 4 * dx * dx * dy * dy;
        const k = f.stretch * (1 - sh) + (pn.pleat ? f.stretch * .5 : f.shear) * sh; // pressed faces do not skew
        if (!s[1] && m.neck?.has(P[a]) && m.neck.has(P[b])) l *= TAPE;
        eI.push(o + P[a], o + P[b]); eL.push(l); eC.push(1 / (pn.rib ? Math.min(k, 300) : k)); eQ.push(1);
        if (!s[1]) continue;
        const [, , d, A1] = s[1], seam = m.panelOf[a] !== m.panelOf[s[1][0]] || P[a] !== P[s[1][1]] || Math.abs(L(a, b) - L(s[1][0], s[1][1])) > 1e-6;
        const roll = m.free.size && m.free.has(P[a] < P[b] ? P[a] * 65536 + P[b] : P[b] * 65536 + P[a]); // collars are pressed over
        if (pn.pleat || roll) {
          const ln = q => roll ? 0 : pn.pleat.line(uv[q * 2], uv[q * 2 + 1]), f = ln(a);
          if (f >= 0 && f === ln(b)) { // a pressed crease: hold the two flanks at their angle
            const [e0, e1] = P[s[1][0]] === P[a] ? [s[1][0], s[1][1]] : [s[1][1], s[1][0]], th = roll ? .45 : pn.pleat.fold(uv[a * 2], uv[a * 2 + 1]);
            eI.push(o + P[c], o + P[d]); eL.push(across(a, b, c, e0, e1, d, th)); eC.push(1 / 250); eQ.push(.05);
            continue;
          }
        }
        // orient the second triangle's edge like the first
        const [e0, e1] = P[s[1][0]] === P[a] ? [s[1][0], s[1][1]] : [s[1][1], s[1][0]];
        const c1 = cot(a, b, c), c2 = cot(e0, e1, d), c3 = cot(b, a, c), c4 = cot(e1, e0, d);
        // collars, cuffs and button bands are interfaced: they stay stiff in soft cloth
        const own = (pn.stiff || 1) * (pn.firm ? pn.firm((uv[a * 2] + uv[b * 2]) / 2, (uv[a * 2 + 1] + uv[b * 2 + 1]) / 2) : 1), stiff = own * (seam ? 1.6 : 1) * (m.dH[a] < .025 && m.dH[b] < .025 ? 1.8 : 1);
        bI.push(o + P[a], o + P[b], o + P[c], o + P[d]); bK.push(c3 + c4, c1 + c2, -c1 - c3, -c2 - c4); bC.push((A0 + A1) / (3 * (own > 1 ? Math.max(bend, 9e-6) : bend) * .4 * stiff)); bR.push(across(a, b, c, e0, e1, d, TIGHT));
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
    this.pins = list.flatMap(g => (g.mesh.pins || []).map(([a, b]) => ({ i: [...a.i, ...b.i].map(i => i + g.at), k: [...a.w, ...b.w.map(w => -w)], gap: g.fabric.thick + .0022 }))); // buttons that are done up
    this.eI = Uint32Array.from(eI); this.eL = Float64Array.from(eL); this.eC = Float64Array.from(eC); this.eQ = Float64Array.from(eQ);
    this.bI = Uint32Array.from(bI); this.bK = Float64Array.from(bK); this.bC = Float64Array.from(bC); this.bR = Float64Array.from(bR);
    // vertex -> triangles
    const c = this.vtS = new Uint32Array(n + 1); for (const v of this.tri) c[v + 1]++;
    for (let i = 0; i < n; i++) c[i + 1] += c[i];
    this.vt = new Uint32Array(nt); const at = c.slice(); for (let i = 0; i < nt; i++) this.vt[at[this.tri[i]]++] = i - i % 3;
    // body contact, cloth pair and layer contact storage
    this.near = new Int32Array(n).fill(-1); this.hasC = new Uint8Array(n); this.onV = new Uint32Array(n * 3); this.onW = new Float32Array(n * 2); this.home = new Uint8Array(n); this.cin = new Uint8Array(n); this.own = new Int32Array(n).fill(-1); this.ownT = new Int32Array(n).fill(-1); this.clip = new Float32Array(n); this.tang = new Uint8Array(n);
    this.loft = new Float32Array(n); for (const g of list) if (g.mesh.quilt) this.loft.fill(g.mesh.quilt.loft * .8, g.at, g.at + g.mesh.n);
    this.lap = new Uint8Array(n); this.lapped = false; for (const g of list) if (g.mesh.lap) { this.lap.set(g.mesh.lap, g.at); this.lapped = true; }
    for (const g of list) g.mesh.part.forEach((p, i) => { const k = g.mesh.panels[g.mesh.panelOf[i]].name, r = k.endsWith('R'); this.home[g.at + p] |= /^(Sleeve|Cuff)/.test(k) ? r ? 4 : 2 : g.mesh.tube && k !== 'Band' ? r ? 17 : 9 : 1; });
    this.meets = this.home.slice(); for (const g of list) if (g.mesh.mantle) for (let i = g.at; i < g.at + g.mesh.n; i++) this.meets[i] |= 6; // a sleeve and the body of another garment pass each other, but what hangs over the arms rests on every sleeve
    this.edges(); this.cpad = new Float32Array(n); this.cp = new Float64Array(n * 9);
    this.pairs = new Int32Array(n * 24); this.pairR = new Float32Array(n * 12); this.pairN = new Float32Array(n * 36); this.size = Math.max(...list.map(g => g.h)); this.grid.c = Math.max(.02, ...list.map(g => g.h * .75 + .009)); this.breeze.load(this); this.nPairs = 0; this.cand = new Int32Array(n * 24); this.close = new Uint32Array(n * 24); this.cnt = new Uint32Array(n + 1); this.was = new Float64Array(n * 3); this.zone = new Int32Array(n);
    this.lay = new Int32Array(n * 16); this.layF = new Float64Array(n * 28); this.nLay = 0; this.face = new Int32Array(n * 2).fill(-1); this.faceS = new Int8Array(n * 2); this.knot = new Uint8Array(n);
    this.holds = null; this.w0 = this.idle = null; this.still = 0; this.frames = 0; this._sd = this._so = this._sunk = null; this.drawn = -1;
    const short = new Float32Array(n).fill(9); for (let k = 0; k < eL.length; k++) { const a = eI[k * 2], b = eI[k * 2 + 1]; short[a] = Math.min(short[a], eL[k]); short[b] = Math.min(short[b], eL[k]); }
    for (let i = 0; i < n; i++) this.rad[i] = Math.min(this.rad[i], short[i] * 1.05); // pleats are narrow at the waist
    this.gap = new Pairs(); this.byS = new Uint32Array(n + 1); this.by = new Uint32Array(1 << 16);
    for (const g of list) {
      const X = g.mesh.x, N = g.mesh.n, r = g.h * .75, G = this.grid; G.build(X, N); const c = G.c, { start, items } = G;
      for (let i = 0; i < N; i++) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) {
        const k = G.key(Math.floor(X[i * 3] / c) + a, Math.floor(X[i * 3 + 1] / c) + b, Math.floor(X[i * 3 + 2] / c) + d);
        for (let e = start[k], z = start[k + 1]; e < z; e++) { const j = items[e]; if (j <= i) continue; const q = Math.hypot(X[i * 3] - X[j * 3], X[i * 3 + 1] - X[j * 3 + 1], X[i * 3 + 2] - X[j * 3 + 2]); if (q < r) this.gap.set(g.at + i, g.at + j, q * .85); }
      }
    }
    for (let k = 0; k < eL.length; k++) { const a = Math.min(eI[k * 2], eI[k * 2 + 1]), b = Math.max(eI[k * 2], eI[k * 2 + 1]), l = eL[k] * .9; if (l < this.rad[a]) { const q = this.gap.get(a, b); this.gap.set(a, b, q < 0 ? l : Math.min(q, l)); } }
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
    const S = this.stays = [], firm = this.firm = new Float32Array(this.n).fill(MAXPUSH);
    for (const g of this.garments) { const under = this.garments.reduce((a, q) => q.layer < g.layer && q.mesh.flush?.length ? a + q.fabric.thick + .003 : a, 0); g.over = g.mesh.holdKind === 'strap' && this.garments.some(q => q.layer < g.layer && q.mesh.panels.some(p => p.name === 'CollarFall')); const room = g.over ? .012 : 0; /* a coat's neck goes round the collar of a shirt */ for (const [k, i] of [...g.mesh.hold, ...g.mesh.stay || []].entries()) {
      const p = g.at + i, q = g.mesh.x.slice(i * 3, i * 3 + 3);
      let best = 9, bv = 0;
      for (let v = 0; v < body.meta.bodyVerts; v++) { if ((g.mesh.holdKind === 'waist' || g.mesh.holdKind === 'belt') && (body.region[v] === 1 || body.region[v] === 2)) continue; const d = (b1[v * 3] - q[0]) ** 2 + (b1[v * 3 + 1] - q[1]) ** 2 + (b1[v * 3 + 2] - q[2]) ** 2; if (d < best) { best = d; bv = v; } }
      const r = this.closest(q[0], q[1], q[2], bv, b1), n = [0, 1, 2].map(k => bn[r.a * 3 + k] * r.u + bn[r.b * 3 + k] * r.v + bn[r.c * 3 + k] * r.w);
      const off = (q[0] - r.x) * n[0] + (q[1] - r.y) * n[1] + (q[2] - r.z) * n[2];
      const tie = { p, a: r.a, b: r.b, c: r.c, u: r.u, v: r.v, w: r.w, off: g.mesh.flush?.includes(i) ? SKIN + this.th[p] + .001 + under : Math.max(off, SKIN + this.th[p]) + room };
      if (k < g.mesh.hold.length) { H.push(tie); this.w[p] = 0; } else S.push(tie);
    } }
    // a heavy skirt pulls the bodice in harder than MAXPUSH, a little deeper with each turn
    const low = body.measure().waist.y - .15; for (const g of this.garments) if (g.mesh.stay) for (let i = 0; i < g.mesh.n; i++) if (g.mesh.x[i * 3 + 1] > low && !(this.home[g.at + i] & 6)) firm[g.at + i] = .05;
    this.holds = H; this.cinch(b1);
    // cloth sewn into a band turns sharply at the seam and cannot come free of it, so crossings there are not looked for
    const { ringS, ring } = this, B = this.bound = new Uint8Array(this.n), grow = () => { const o = B.slice(); for (let i = 0; i < this.n; i++) if (o[i]) for (let e = ringS[i]; e < ringS[i + 1]; e++) B[ring[e]] = 1; };
    for (const h of H) B[h.p] = 1; grow(); for (let i = 0; i < this.n; i++) if (this.cin[i]) B[i] = 1; grow();
    // round the arms a coat always runs outside what is worn under it, which it presses close
    this.snug = new Float32Array(this.n).fill(9); this.lift = new Float32Array(this.n); const sleeved = g => g.mesh.panels.some(p => p.name.startsWith('Sleeve')), y0 = body.measure().underarm;
    for (const g of this.garments) { const o = this.garments.find(o => o !== g && o.layer !== g.layer && sleeved(o)); if (o && sleeved(g)) for (let i = 0; i < g.mesh.n; i++) if (this.home[g.at + i] & 6 || Math.abs(g.mesh.x[i * 3]) > .1 && g.mesh.x[i * 3 + 1] > y0 - .16) if (o.layer > g.layer) this.snug[g.at + i] = .01; else this.lift[g.at + i] = .011; }
    return this;
  }

  /** Whatever a belt or sash runs over is pressed flat against the body, however full it was cut. */
  cinch(b1) {
    const { cin, near, body } = this, N = body.meta.bodyVerts; this.lid = new Float32Array(N); this.girt = new Uint8Array(this.n); this.core = new Float32Array(N).fill(-.1); this.brim = this.core.slice(); this.sunk = new Float32Array(this.n); const belt = this.garments.find(g => g.mesh.holdKind === 'belt');
    if (belt) for (const g of this.garments) if (g.layer < belt.layer) for (let i = 0; i < g.mesh.n; i++) if (!(this.home[g.at + i] & 6)) this.girt[g.at + i] = 1;
    const tuck = this.garments.find(g => g.mesh.tucked);
    for (const g of this.garments) {
      const wb = tuck && g !== tuck && g.mesh.panels.findIndex(p => p.name === 'Band'); if (g.mesh.holdKind !== 'belt' && !(wb >= 0)) continue; let lo = 9, hi = -9, off = 0, c = 0; const over = new Set(g.mesh.hold.filter(i => g.mesh.holdKind === 'belt' || g.mesh.part.some((p, k) => p === i && g.mesh.panelOf[k] === wb)));
      for (const i of over) { lo = Math.min(lo, g.mesh.x[i * 3 + 1]); hi = Math.max(hi, g.mesh.x[i * 3 + 1]); }
      for (const h of this.holds) if (over.has(h.p - g.at)) { off += h.off; c++; } off /= c;
      for (let v = 0; v < N; v++) if (this.limb[v] === 1) { const y = b1[v * 3 + 1], d = g.mesh.holdKind === 'belt' ? this.core[v] = Math.max(-.1, Math.min(y - lo, hi - y)) : hi - y; this.brim[v] = Math.max(this.brim[v], d); } // how far inside the edge of a belt, or below the top of a waistband
      const y0 = lo, y1 = hi, e = g.mesh.holdKind === 'belt' ? clamp((.064 - hi + lo) / 2, 0, .016) : 0; lo -= e; hi += e || .009; // a narrow belt still has to catch two rows of cloth
      for (let v = 0; v < N; v++) if (this.limb[v] === 1 && b1[v * 3 + 1] > lo - .012 && b1[v * 3 + 1] < hi + .012) this.lid[v] = off - g.fabric.thick / 2 - .0012;
      for (const o of this.garments) if (wb >= 0 ? o === tuck : o.layer < g.layer) for (let i = 0; i < o.mesh.n; i++) {
        const y = o.mesh.x[i * 3 + 1], p = o.at + i; if (y < lo + .004 || y > hi - .002 || this.home[p] & 6) continue; cin[p] = !e || y > y0 && y < y1 ? 2 : 1; this.sunk[p] = y > y0 && y < y1 || !e && y < y1 ? 1 : 0;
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
  shod(shoes) {
    const { pad, pad0, foot, body } = this, { rest, restNrm: N } = body, E = this.shoeRoom ||= new Float32Array(body.n); E.fill(0); pad.set(pad0);
    for (const S of shoes || []) {
      const L = []; for (let v = 0; v < body.meta.bodyVerts; v++) if (rest[v * 3] * S.m > 0 && rest[v * 3 + 1] < .17 && (foot[v] || /^lowerleg/.test(body.meta.bones[body.a.skinIndex[v * 4]]))) L.push(v);
      const ids = Uint32Array.from({ length: Math.ceil(S.n / 3) }, (_, k) => k * 9).sort((a, b) => S.rest[a + 2] - S.rest[b + 2]), R = new Float32Array(ids.length * 3); ids.forEach((k, i) => R.set(S.rest.subarray(k, k + 3), i * 3)); // from heel to toe, so each bit of skin looks at the 8 cm of shoe round it
      const z0 = R[2], first = new Uint32Array(64); for (let i = 0, c = 0; c < 64; c++) { while (i < ids.length && R[i * 3 + 2] < z0 + c * .01) i++; first[c] = i; }
      for (const v of L) {
        const x = rest[v * 3], y = rest[v * 3 + 1], z = rest[v * 3 + 2], a = N[v * 3], b = N[v * 3 + 1], c = N[v * 3 + 2]; let m = E[v];
        for (let i = first[clamp(Math.floor((z - .041 - z0) * 100), 0, 63)] * 3; i < R.length; i += 3) { const dz = R[i + 2] - z; if (dz > .041) break; const dx = R[i] - x, dy = R[i + 1] - y, d = dx * a + dy * b + dz * c; if (d <= m) continue; const q = dx * dx + dy * dy + dz * dz; if (q <= .0016 && q - d * d < 1e-4) m = d; }
        E[v] = m;
      }
      for (const v of L) pad[v] = Math.min(.03, E[v] + (E[v] ? .002 : 0));
    }
  }

  /** New body pose for the coming frame. */
  moveBody(pos, nrm, snap) {
    const f = this.flesh.run(pos, nrm); this.b0.set(snap ? f.pos : this.b1); this.b1.set(f.pos); this.bn.set(f.nrm); this.bodyDirty = true; if (!snap) { this.moving = true; this.still = 0; }
  }

  /**
   * The doll has changed shape under its clothes, and moveBody() has just been given the new skin; old: the skin before.
   * Every point goes the way the skin round it went, and threads grow or shrink with the doll, so the drape stays as it is.
   */
  carry(old) {
    const { n, x, cp, hasC, home, limb, b1, body, eI, eL, bI, bR, tS, tL } = this; if (!n) return;
    const M = this.spots ||= (() => { const seen = new Set(), L = []; for (let i = 0; i < body.meta.bodyVerts; i++) { const k = [0, 1, 2].map(c => Math.floor(body.rest[i * 3 + c] / .045)).join() + limb[i]; if (!seen.has(k)) { seen.add(k); L.push(i); } } return L; })(), W = M.length, S = new Float64Array(W * 6), side = Uint8Array.from(M, i => limb[i]);
    let far = 0; M.forEach((v, k) => { for (let c = 0; c < 3; c++) { S[k * 6 + c] = old[v * 3 + c]; far = Math.max(far, Math.abs(S[k * 6 + 3 + c] = b1[v * 3 + c] - old[v * 3 + c])); } }); if (far < 1e-6) return;
    const D = new Float64Array(n * 3), ratio = (i, j) => { const a = i * 3, b = j * 3, X = x[a] - x[b], Y = x[a + 1] - x[b + 1], Z = x[a + 2] - x[b + 2], l = X * X + Y * Y + Z * Z; return l > 1e-10 ? Math.sqrt(((X + D[a] - D[b]) ** 2 + (Y + D[a + 1] - D[b + 1]) ** 2 + (Z + D[a + 2] - D[b + 2]) ** 2) / l) : 1; };
    for (let i = 0; i < n; i++) {
      const o = i * 3, X = x[o], Y = x[o + 1], Z = x[o + 2], h = home[i], m = h & 6 ? h & 6 | 1 : h & 24 ? h & 24 | 1 : 25; let w = 0, a = 0, b = 0, c = 0; // a sleeve goes with its arm, a skirt with both legs
      for (let k = 0, e = 0; k < W; k++, e += 6) { if (!(side[k] & m)) continue; const dx = S[e] - X, dy = S[e + 1] - Y, dz = S[e + 2] - Z, q = 1 / (dx * dx + dy * dy + dz * dz + 9e-4), f = q * q; w += f; a += f * S[e + 3]; b += f * S[e + 4]; c += f * S[e + 5]; }
      D[o] = a / w; D[o + 1] = b / w; D[o + 2] = c / w;
    }
    const more = this.grow?.list.map(l => l[1]), scale = (L, g, k, r) => { L[k] *= r; if (more) more[g][k] *= r; };
    for (let k = 0; k < eL.length; k++) scale(eL, 0, k, ratio(eI[k * 2], eI[k * 2 + 1])); for (let k = 0; k < bR.length; k++) scale(bR, 1, k, ratio(bI[k * 4 + 2], bI[k * 4 + 3])); for (let i = 0; i < n; i++) if (tS[i] >= 0) scale(tL, 2, i, ratio(i, tS[i]));
    for (let i = 0; i < n * 3; i++) x[i] += D[i]; for (let i = 0; i < n; i++) if (hasC[i]) for (let c = 0; c < 3; c++) { cp[i * 9 + c] += D[i * 3 + c]; cp[i * 9 + 6 + c] = 0; }
  }

  /** New cloth, cut for the new doll, starts at the size the carried cloth has now and takes its own over half a second: pulled small at once, deep folds would go through each other. */
  easeIn() {
    const { x, eI, eL, bI, bR, tS, tL } = this, far = (i, j) => Math.hypot(x[i * 3] - x[j * 3], x[i * 3 + 1] - x[j * 3 + 1], x[i * 3 + 2] - x[j * 3 + 2]);
    this.grow = { t: 1, list: [[eL, eL.map((l, k) => clamp(far(eI[k * 2], eI[k * 2 + 1]), l * .75, l * 1.35) - l)], [bR, bR.map((l, k) => Math.min(0, far(bI[k * 4 + 2], bI[k * 4 + 3]) - l))], [tL, tL.map((l, i) => tS[i] < 0 ? 0 : Math.max(0, far(i, tS[i]) - l))]] }; this.grown(1);
  }
  grown(t) { const { grow } = this, d = t - (grow.at ?? 0); grow.at = t; for (const [L, D] of grow.list) for (let k = 0; k < L.length; k++) L[k] += D[k] * d; if (!t) this.grow = null; }

  /** Skin pressed against other skin (armpit, groin, bent knee) leaves no room for cloth: only cloth that belongs to that limb still feels it. */
  thin() {
    // fingers and toes are a third of all skin points: one in each few millimetres answers for its neighbours in squeeze()
    const { body } = this, stand = Uint32Array.from({ length: body.n }, (_, i) => i), digits = [], kin = new Map(), R = body.rest, Q = body.restNrm;
    for (let i = 0; i < body.meta.bodyVerts; i++) {
      const b = body.meta.bones[body.a.skinIndex[i * 4]]; if (!/^(finger|toes)/.test(b)) continue; const L = kin.get(b) || kin.set(b, []).get(b), o = i * 3;
      const s = L.find(j => (R[o] - R[j * 3]) ** 2 + (R[o + 1] - R[j * 3 + 1]) ** 2 + (R[o + 2] - R[j * 3 + 2]) ** 2 < 6.4e-5 && Q[o] * Q[j * 3] + Q[o + 1] * Q[j * 3 + 1] + Q[o + 2] * Q[j * 3 + 2] > .6);
      if (s === undefined) L.push(i); else { stand[i] = s; digits.push(i); }
    }
    return { stand, digits };
  }
  squeeze(part = 1) {
    const { b1, bn, body, bodyGrid: G } = this, N = body.meta.bodyVerts, { start, items, c } = G, { off, limb } = this, { stand, digits } = this.pads ||= this.thin(), reg = body.region, S = this._sq = (this._sq || 0) + 1, six = G.pack(b1, bn);
    for (let i = S % part; i < N; i += part) {
      if (reg[i] === 5 || stand[i] !== i) continue;
      const X = b1[i * 3], Y = b1[i * 3 + 1], Z = b1[i * 3 + 2], a = bn[i * 3], b = bn[i * 3 + 1], d = bn[i * 3 + 2]; let hit = 0;
      const qx = X + a * .012, qy = Y + b * .012, qz = Z + d * .012, ix = Math.floor(qx / c - .5), iy = Math.floor(qy / c - .5), iz = Math.floor(qz / c - .5);
      for (let k = 0; k < 8 && !(hit & 1); k++) { // 1 against an arm, 2 against itself, 3 thigh against belly
        const h = G.key(ix + (k & 1), iy + (k >> 1 & 1), iz + (k >> 2));
        if (start[h] === start[h + 1] || !G.faces(start[h], X, Y, Z, .0009, a, b, d, -.35)) continue;
        for (let e = start[h], z = start[h + 1]; e < z; e++) {
          const j = e * 6; if (a * six[j + 3] + b * six[j + 4] + d * six[j + 5] > -.35) continue;
          const dx = X - six[j], dy = Y - six[j + 1], dz = Z - six[j + 2]; if (dx * dx + dy * dy + dz * dz > .0009) continue;
          if (dx * six[j + 3] + dy * six[j + 4] + dz * six[j + 5] < .014 && dx * a + dy * b + dz * d < .004) { const l = limb[items[e]]; hit = l === limb[i] ? 2 : (l | limb[i]) & 6 ? 1 : 3; if (hit & 1) break; }
        }
      }
      off[i] = hit;
    }
    for (let e = 0; e < digits.length; e++) off[digits[e]] = off[stand[digits[e]]];
  }

  collide() {
    const { n, x, near, hasC, cp, b0, b1, bn, body, bodyGrid: G, onV, onW } = this;
    if (this.bodyDirty) { G.build(b0, body.meta.bodyVerts); this.cells = G.bounds(G.sort(b0), 3, this.cells); this.squeeze(this.moving ? 3 * (this.paired || 1) : 1); this.bodyDirty = this.moving; }
    const { gid, nrm, palm, off, home, limb, hand, shin, cin, girt, core, brim, sunk, lid, clip, snug, lift } = this;
    const c = G.c, { start, items, at } = G, B = this.cells, { start: rS, ring: rV } = this.flesh;
    const { vtStart, vt, tris } = body;
    for (let i = 0; i < n; i++) {
      const had = hasC[i]; hasC[i] = 0; if (girt[i] > 1 && this.frames % 3 === 0) girt[i]--; if (!this.w[i]) continue; const hm = home[i], no = (hm & 24) === 8 ? 16 : (hm & 24) === 16 ? 8 : 0; // a trouser leg does not feel the other shin and foot, which would drag its cuff along when they pass
      const X = x[i * 3], Y = x[i * 3 + 1], Z = x[i * 3 + 2], ix = Math.floor(X / c), iy = Math.floor(Y / c), iz = Math.floor(Z / c);
      let best = c * c * 1.2, bv = near[i];
      if (bv >= 0) {
        best = (b0[bv * 3] - X) ** 2 + (b0[bv * 3 + 1] - Y) ** 2 + (b0[bv * 3 + 2] - Z) ** 2; let from = -1;
        while (from !== bv) { from = bv; for (let e = rS[from], z = rS[from + 1]; e < z; e++) { const v = rV[e]; if (shin[v] & no || off[v] && !(hm & limb[v])) continue; const d = (b0[v * 3] - X) ** 2 + (b0[v * 3 + 1] - Y) ** 2 + (b0[v * 3 + 2] - Z) ** 2; if (d < best) { best = d; bv = v; } } }
        if (best > .006 || shin[bv] & no || off[bv] && !(hm & limb[bv])) { bv = -1; best = c * c * 1.2; }
      }
      if (bv < 0 || (i + this.frames) % 4 === 0) { // another part of the body takes over only when it is clearly nearer, or cloth in a crease would be thrown between the two
        if (bv >= 0 && had && (X - cp[i * 9] - cp[i * 9 + 6]) * cp[i * 9 + 3] + (Y - cp[i * 9 + 1] - cp[i * 9 + 7]) * cp[i * 9 + 4] + (Z - cp[i * 9 + 2] - cp[i * 9 + 8]) * cp[i * 9 + 5] < .009) best *= .5; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) {
        const k = G.key(ix + a, iy + b, iz + d);
        const s = start[k], y = start[k + 1]; if (s === y) continue; const o = s * 6, gx = X < B[o] ? B[o] - X : X > B[o + 3] ? X - B[o + 3] : 0, gy = Y < B[o + 1] ? B[o + 1] - Y : Y > B[o + 4] ? Y - B[o + 4] : 0, gz = Z < B[o + 2] ? B[o + 2] - Z : Z > B[o + 5] ? Z - B[o + 5] : 0; if (gx * gx + gy * gy + gz * gz >= best) continue;
        for (let e = s; e < y; e++) { const dx = at[e * 3] - X, dy = at[e * 3 + 1] - Y, dz = at[e * 3 + 2] - Z, q = dx * dx + dy * dy + dz * dz; if (q >= best) continue; const v = items[e]; if (shin[v] & no || off[v] && !(hm & limb[v])) continue; best = q; bv = v; }
      } }
      if (bv < 0) {
        // deep inside or far away: walk from the last known vertex
        bv = near[i]; if (bv < 0) continue;
        let q = (b0[bv * 3] - X) ** 2 + (b0[bv * 3 + 1] - Y) ** 2 + (b0[bv * 3 + 2] - Z) ** 2, go = true;
        while (go) { go = false; for (let e = vtStart[bv], z = vtStart[bv + 1]; e < z && !go; e++) for (let k = 0; k < 3; k++) { const v = tris[vt[e] * 3 + k], d = (b0[v * 3] - X) ** 2 + (b0[v * 3 + 1] - Y) ** 2 + (b0[v * 3 + 2] - Z) ** 2; if (d < q - 1e-12) { q = d; bv = v; go = true; break; } } }
        if (q > (cin[i] ? .04 : .006)) { near[i] = -1; continue; }
      }
      near[i] = bv; if (shin[bv] & no || off[bv] && !(hm & limb[bv])) continue;
      const r = this.closest(X, Y, Z, bv, b0), o = i * 9, { a, b, c: cc, u, v, w } = r;
      let nx = bn[a * 3] * u + bn[b * 3] * v + bn[cc * 3] * w, ny = bn[a * 3 + 1] * u + bn[b * 3 + 1] * v + bn[cc * 3 + 1] * w, nz = bn[a * 3 + 2] * u + bn[b * 3 + 2] * v + bn[cc * 3 + 2] * w;
      const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      nx *= l; ny *= l; nz *= l; let px = r.x, py = r.y, pz = r.z;
      if (hand[a] && palm && !(hm & 6)) { const s = palm[gid[i] * 2 + (limb[a] >> 2)]; if (s && s * (nx * nrm[i * 3] + ny * nrm[i * 3 + 1] + nz * nrm[i * 3 + 2]) > .3) continue; } // the far side of a finger would pull it through: digits() sends it back
      if (had && nx * cp[o + 3] + ny * cp[o + 4] + nz * cp[o + 5] > -.2) { // the skin under a point turns gradually, or cloth near a knee or an elbow would be thrown back and forth
        const A = .4, m = 1 - A; px = px * A + (cp[o] + cp[o + 6]) * m; py = py * A + (cp[o + 1] + cp[o + 7]) * m; pz = pz * A + (cp[o + 2] + cp[o + 8]) * m; nx = nx * A + cp[o + 3] * m; ny = ny * A + cp[o + 4] * m; nz = nz * A + cp[o + 5] * m; const g = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); nx *= g; ny *= g; nz *= g;
      }
      cp[o] = px; cp[o + 1] = py; cp[o + 2] = pz; cp[o + 3] = nx; cp[o + 4] = ny; cp[o + 5] = nz;
      cp[o + 6] = b1[a * 3] * u + b1[b * 3] * v + b1[cc * 3] * w - r.x; cp[o + 7] = b1[a * 3 + 1] * u + b1[b * 3 + 1] * v + b1[cc * 3 + 1] * w - r.y; cp[o + 8] = b1[a * 3 + 2] * u + b1[b * 3 + 2] * v + b1[cc * 3 + 2] * w - r.z;
      const g3 = i * 3, g2 = i * 2; onV[g3] = a; onV[g3 + 1] = b; onV[g3 + 2] = cc; onW[g2] = u; onW[g2 + 1] = v;
      hasC[i] = 1; this.cpad[i] = this.pad[a] * u + this.pad[b] * v + this.pad[cc] * w + lift[i]; const held = lid[a] && (cin[i] || girt[i] && core[a] * u + core[b] * v + core[cc] * w > .002 && (X - px) * nx + (Y - py) * ny + (Z - pz) * nz < lid[a] + .016); clip[i] = held ? lid[a] : snug[i]; sunk[i] = held ? smooth(-.002, .005, brim[a] * u + brim[b] * v + brim[cc] * w) : 0; if (held && !cin[i]) girt[i] = Math.min(8, girt[i] + 1); // what slides in at the edge of a belt goes under it
    }
  }

  /** Whether cloth lies close enough to its own limb for the skin there to say which way it faces. A deep sleeve hangs below the hand, where the nearest skin is a fingertip pointing at the floor. */
  lies(i) { const v = this.under(i) * 3, { x, b1 } = this; return (x[i * 3] - b1[v]) ** 2 + (x[i * 3 + 1] - b1[v + 1]) ** 2 + (x[i * 3 + 2] - b1[v + 2]) ** 2 < .0064; }
  /** Nearest skin on the limb this bit of cloth was cut for. */
  under(i) {
    const { own, ownT, limb, home, x, b1, body: { vtStart, vt, tris, meta } } = this; if (ownT[i] === this.frames) return own[i]; ownT[i] = this.frames;
    const m = home[i] & 30 || 1, X = x[i * 3], Y = x[i * 3 + 1], Z = x[i * 3 + 2], D = v => (b1[v * 3] - X) ** 2 + (b1[v * 3 + 1] - Y) ** 2 + (b1[v * 3 + 2] - Z) ** 2; let v = own[i], d = 1e9;
    if (v < 0) { for (let k = i % 7; k < meta.bodyVerts; k += 7) if (limb[k] & m) { const q = D(k); if (q < d) { d = q; v = k; } } } else d = D(v);
    for (let from = -1; from !== v;) { from = v; for (let e = vtStart[from]; e < vtStart[from + 1]; e++) for (let k = 0; k < 3; k++) { const u = tris[vt[e] * 3 + k]; if (!(limb[u] & m)) continue; const q = D(u); if (q < d - 1e-12) { d = q; v = u; } } }
    return own[i] = v;
  }

  /**
   * Fingers against triangles. A finger is 16 mm thick and the points of a wide skirt lie 32 mm apart, so skin against points
   * lets it through between them. Each finger remembers which side of a garment it is on, and can change it only round an edge.
   */
  digits(from, to) {
    const { body, limb, b0, b1, bn, x, nrm, tri, vt, vtS, gid, home, off, garments } = this, F = this._rim === tri ? this.tips : this.tips = this.knuckles(), ng = garments.length; this.nTip = 0;
    if (this._rim !== tri) { // points on an open edge, and what each finger knows, start anew with the cloth
      this._rim = tri; const E = new Map(), R = this.rimmed = new Uint8Array(this.n), N = this.n; for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = tri[t + k], b = tri[t + (k + 1) % 3], e = a < b ? a * N + b : b * N + a; E.set(e, (E.get(e) || 0) + 1); } for (const [e, k] of E) if (k === 1) R[e % N] = R[Math.floor(e / N)] = 1;
      this.sideOf = new Int8Array(F.length * ng); this.gone = new Uint8Array(ng * 2); this.tipI = new Uint32Array(F.length * ng * 3); this.tipF = new Float64Array(F.length * ng * 13);
    }
    const palm = this._rim === tri && this.palm?.length === ng * 2 ? this.palm : this.palm = new Int8Array(ng * 2), { rimmed, sideOf, tipI, tipF, grid: G } = this, { items, at } = G, c = G.c, far = c * 1.3, D = new Float64Array(ng), T = new Int32Array(ng), W = new Float64Array(ng * 3), P = [0, 0, 0], Q = [0, 0, 0];
    for (let f = 0; f < F.length; f++) {
      const { v, r } = F[f]; let shut = 0; P.fill(0); Q.fill(0); for (const i of v) { shut += off[i] ? 1 : 0; for (let k = 0; k < 3; k++) { P[k] += b0[i * 3 + k]; Q[k] += b1[i * 3 + k]; } } for (let k = 0; k < 3; k++) { P[k] /= v.length; Q[k] /= v.length; }
      const m = (from + to) / 2, X = P[0] + (Q[0] - P[0]) * m, Y = P[1] + (Q[1] - P[1]) * m, Z = P[2] + (Q[2] - P[2]) * m, K = G.around(Math.floor(X / c), Math.floor(Y / c), Math.floor(Z / c)), { runs } = G; D.fill(far * far); T.fill(-1); this.seen = (this.seen || 0) + 1; const mark = this._tm?.length === tri.length / 3 ? this._tm : this._tm = new Int32Array(tri.length / 3);
      for (let q = K + 1, l = K + 1 + runs[K] * 2; q < l; q += 2) for (let e = runs[q]; e < runs[q + 1]; e++) {
        const j = items[e]; if (home[j] & 6) continue; const g = gid[j];
        for (let h = vtS[j]; h < vtS[j + 1]; h++) { const t = vt[h]; if (mark[t / 3] === this.seen) continue; mark[t / 3] = this.seen; const d = triPoint(X, Y, Z, x, tri[t], tri[t + 1], tri[t + 2]); if (d < D[g] && this.faced(t, P, Q, from, sideOf[f * ng + g] % 2 || palm[g * 2 + F[f].h])) { D[g] = d; T[g] = t; W[g * 3] = R.u; W[g * 3 + 1] = R.v; W[g * 3 + 2] = R.w; } }
      }
      for (let g = 0; g < ng; g++) {
        const S = f * ng + g, t = T[g]; if (t < 0) { if (sideOf[S] !== 2) sideOf[S] = 0; continue; }
        const A = tri[t], B = tri[t + 1], C = tri[t + 2], u = W[g * 3], w = W[g * 3 + 1], z = W[g * 3 + 2], a = A * 3, b = B * 3, d = C * 3; if (rimmed[A] * u + rimmed[B] * w + rimmed[C] * z > .98) { sideOf[S] = 2; continue; }
        let nx = nrm[a] * u + nrm[b] * w + nrm[d] * z, ny = nrm[a + 1] * u + nrm[b + 1] * w + nrm[d + 1] * z, nz = nrm[a + 2] * u + nrm[b + 2] * w + nrm[d + 2] * z; const h = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); nx *= h; ny *= h; nz *= h;
        const px = x[a] * u + x[b] * w + x[d] * z, py = x[a + 1] * u + x[b + 1] * w + x[d + 1] * z, pz = x[a + 2] * u + x[b + 2] * w + x[d + 2] * z, on = (P[0] + (Q[0] - P[0]) * from - px) * nx + (P[1] + (Q[1] - P[1]) * from - py) * ny + (P[2] + (Q[2] - P[2]) * from - pz) * nz;
        let s = sideOf[S]; if (!s || s === 2) s = sideOf[S] = !s && palm[g * 2 + F[f].h] || (on > 0 ? 1 : -1); // one that comes into view may be past the cloth already: the hand knows better, unless it went round an edge
         if (shut === v.length) continue; const o = this.nTip * 3, q = this.nTip++ * 13;
        tipI[o] = A; tipI[o + 1] = B; tipI[o + 2] = C; tipF[q] = u; tipF[q + 1] = w; tipF[q + 2] = z; tipF[q + 3] = -nx * s; tipF[q + 4] = -ny * s; tipF[q + 5] = -nz * s; for (let k = 0; k < 3; k++) { tipF[q + 6 + k] = P[k]; tipF[q + 9 + k] = Q[k] - P[k]; } tipF[q + 12] = r + SKIN + this.th[A] * .5;
      }
    }
    for (let g = 0; g < ng; g++) for (let h = 0; h < 2; h++) { let k = 0, m = 0; const o = g * 2 + h; for (let f = 0; f < F.length; f++) if (F[f].h === h) { const s = sideOf[f * ng + g]; if (s) m++; if (s < 2) k += s; } if (k || m) palm[o] = Math.sign(k), this.gone[o] = 0; else if (this.gone[o]++ > 90) palm[o] = this.gone[o] = 0; }
  }
  /** Whether a finger can have come to this triangle from its own side. Past the first layer of a fold the second is nearest, seen from inside: holding on to that one would draw the fold over the hand. */
  faced(t, P, Q, from, side) {
    if (!side) return true; const { tri, x, v, nrm } = this, { u, v: w, w: z } = R, a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3; let on = 0, go = 0;
    for (let k = 0; k < 3; k++) { const m = (nrm[a + k] * u + nrm[b + k] * w + nrm[c + k] * z) * side, d = Q[k] - P[k]; on += (P[k] + d * from - x[a + k] * u - x[b + k] * w - x[c + k] * z) * m; go += (d / this.pace - v[a + k] * u - v[b + k] * w - v[c + k] * z) * m; }
    return on > 0 || go < .05;
  }
  /** Spots along the middle of each finger and arm and across the palm, each as the ring of skin round it. */
  knuckles() {
    const { body } = this, L = new Map(), out = []; for (let i = 0; i < body.meta.bodyVerts; i++) { const b = body.meta.bones[body.a.skinIndex[i * 4]]; if (/^(finger|wrist|lowerarm)/.test(b)) L.has(b) ? L.get(b).push(i) : L.set(b, [i]); }
    const R = body.rest, mid = V => [0, 1, 2].map(c => V.reduce((s, i) => s + R[i * 3 + c], 0) / V.length);
    const cut = (V, m) => { const o = mid(V), far = V.reduce((a, i) => { const d = Math.hypot(R[i * 3] - o[0], R[i * 3 + 1] - o[1], R[i * 3 + 2] - o[2]); return d > a[0] ? [d, i] : a; }, [0, 0])[1] * 3, d = [0, 1, 2].map(c => R[far + c] - o[c]), S = V.map(i => [i, d[0] * R[i * 3] + d[1] * R[i * 3 + 1] + d[2] * R[i * 3 + 2]]).sort((a, b) => a[1] - b[1]); return Array.from({ length: m }, (_, k) => S.slice(Math.floor(k * S.length / m), Math.floor((k + 1) * S.length / m)).map(e => e[0])).filter(v => v.length > 2); };
    for (const [b, V] of L) if (b.startsWith('finger')) for (const v of cut(V, 2)) out.push({ v, r: .0085, h: b.endsWith('R') ? 1 : 0 });
    for (const s of ['L', 'R']) for (const v of cut([...L].filter(e => e[0].startsWith('lowerarm') && e[0].endsWith(s)).flatMap(e => e[1]), 9)) { const o = mid(v); out.push({ v, h: s === 'R' ? 1 : 0, r: .9 * v.reduce((a, i) => a + Math.hypot(R[i * 3] - o[0], R[i * 3 + 1] - o[1], R[i * 3 + 2] - o[2]), 0) / v.length }); }
    for (const s of ['L', 'R']) for (let f = 2; f < 6; f++) { const a = L.get(`finger${f}-1.${s}`), w = L.get(`wrist.${s}`); if (a && w) { const o = mid(a), near = w.slice().sort((i, j) => Math.hypot(R[i * 3] - o[0], R[i * 3 + 1] - o[1], R[i * 3 + 2] - o[2]) - Math.hypot(R[j * 3] - o[0], R[j * 3 + 1] - o[1], R[j * 3 + 2] - o[2])).slice(0, 10); out.push({ v: near, r: .009, h: s === 'R' ? 1 : 0 }); } }
    return out;
  }

  /** Self-contact pairs within a garment and ordered contacts between layers. list: also what scan() needs, which looks only at the end of a step. */
  pairUp(list = true, from = 0, to = 1) {
    const { twoS, two, n, x, gid, limb, hasC, layer, lap, rad, nrm, gap, home, meets, near, off, cin, bound, bn, pairs, pairR, pairN, grid: G, vtS, vt, tri, w } = this; G.build(x, n, this.idle); const at = G.sort(x); G.fresh(n);
    const tucked = this.garments.some(g => g.mesh.tucked), c = G.c, { start, items } = G, idle = this.idle, { ringS, ring, face, knot } = this, M = this._mr?.length === n ? this._mr.fill(-1) : this._mr = new Int32Array(n).fill(-1); let np = 0, nl = 0, nc = 0; const { cand, cnt } = this, maxC = cand.length - 2; cnt.fill(0); const maxP = this.pairs.length / 2, multi = this.garments.length > 1 || this.lapped;
    const H = this.size, reach = (H + .0025) ** 2, tight = (H * .9) ** 2, far = Math.min(c, H * .75 + .0085), far2 = far * far;
    for (let i = 0; i < n; i++) {
      const X = x[i * 3], Y = x[i * 3 + 1], Z = x[i * 3 + 2], ix = Math.floor(X / c), iy = Math.floor(Y / c), iz = Math.floor(Z / c), g = gid[i], r = rad[i] + .0085; if (idle && idle[i]) continue;
      let dn = far2, jn = -1, up = far2, ju = -1, df = this.fold2, jf = -1; const still = knot[i] > 30;
      M[i] = i; for (let e = twoS[i], z = twoS[i + 1]; e < z; e++) M[two[e]] = i;
      for (let s = i * 2; s < i * 2 + 2; s++) if (face[s] >= 0) this.follow(i, s, M, still);
      const K = G.around(ix, iy, iz), { runs } = G;
      for (let f = K + 1, l = K + 1 + runs[K] * 2; f < l; f += 2) {
        for (let e = runs[f], z = runs[f + 1]; e < z; e++) {
          const dx = at[e * 3] - X, dy = at[e * 3 + 1] - Y, dz = at[e * 3 + 2] - Z, q = dx * dx + dy * dy + dz * dz; if (q > far2) continue; const j = items[e]; if (j === i) continue;
          if (list && j > i && q < reach && nc < maxC && !(bound[i] && bound[j]) && (gid[j] === g || meets[i] & meets[j]) && (M[j] !== i || q < tight)) { cand[nc++] = i; cand[nc++] = j; cnt[i + 1]++; cnt[j + 1]++; }
          const own = gid[j] === g, over = own && lap[i] && lap[j] && lap[i] >> 3 === lap[j] >> 3 ? lap[i] - lap[j] : 0; // wrapped fronts and turned collars have a side that goes on top
          if (own && !over) {
            if (q < df && M[j] !== i && M[j] !== i + n && !still && !(cin[i] && cin[j])) { df = q; jf = j; }
            if (j <= i || cin[i] && cin[j] || !(w[i] || w[j]) || np >= maxP) continue;
            // a sleeve and the side of the bodice, or two trouser legs: the skin under each says which way is apart, even once they have crossed
            const cut = (home[i] ^ home[j]) & 30 && !(home[i] & home[j] & 30) && (home[i] & home[j] & 1 || home[i] & 24 && home[j] & 24 || this.lies(i) && this.lies(j)); // and one cloth folded into the crease between belly and thigh, by the skin each side lies on
            if (q < 4e-4 && (cut || hasC[i] && hasC[j] && limb[near[i]] !== limb[near[j]])) {
              const s = (cut ? this.under(i) : near[i]) * 3, t = (cut ? this.under(j) : near[j]) * 3; let a = bn[t] - bn[s], b = bn[t + 1] - bn[s + 1], c = bn[t + 2] - bn[s + 2]; const l = Math.sqrt(a * a + b * b + c * c);
              if (l > 1.1) {
                a /= l; b /= l; c /= l; const h = -(dx * a + dy * b + dz * c), g0 = gap.get(i, j), m = g0 < 0 ? rad[i] : g0;
                if (q - h * h < .8 * m * m && h < m + .006) { pairN[np * 3] = a; pairN[np * 3 + 1] = b; pairN[np * 3 + 2] = c; pairs[np * 2] = i; pairs[np * 2 + 1] = j; pairR[np++] = m; } if (h < m) continue;
              }
            }
            if (q < r * r) { pairN[np * 3] = 9; pairs[np * 2] = i; pairs[np * 2 + 1] = j; const g0 = gap.get(i, j); pairR[np++] = g0 < 0 ? rad[i] : Math.min(g0, rad[i]); }
          }
          else if (!own && !(meets[i] & meets[j])) continue; else if (own ? over > 0 : layer[j] < layer[i]) { if (q < dn) { dn = q; jn = j; } } else if (q < up) { up = q; ju = j; }
        }
      }
      if (jf >= 0) { const s = face[i * 2] < 0 ? i * 2 : face[i * 2 + 1] < 0 ? i * 2 + 1 : -1; if (s >= 0) this.meet(i, jf, s); }
      for (let s = i * 2; s < i * 2 + 2; s++) if (face[s] >= 0) nl = this.press(i, s, nl);
      if (!multi) continue;
      for (let s = 1; s > -2; s -= 2) {
        const j = s > 0 ? jn : ju; if (j < 0) continue;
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
    this.nPairs = np; this.nLay = nl; if (this.feel) this.digits(from, to); else { this.nTip = 0; this.palm = this._rim = null; } if (!list) return;
    for (let i = 0; i < n; i++) cnt[i + 1] += cnt[i]; const A = this._ca?.length === n + 1 ? this._ca : this._ca = new Uint32Array(n + 1), L = this.close; A.set(cnt);
    for (let k = 0; k < nc; k += 2) { const i = cand[k], j = cand[k + 1]; L[A[i]++] = j; L[A[j]++] = i; }
    // the triangles round those neighbours, each once: what scan() tests every edge at the point against
    const { byS, vtS: vS, vt: vT } = this, nt = tri.length / 3, seen = this._bs?.length === nt ? this._bs.fill(-1) : this._bs = new Int32Array(nt).fill(-1); let by = this.by, m = 0;
    for (let i = 0; i < n; i++) {
      byS[i] = m; if (cnt[i] === cnt[i + 1]) continue; for (let e = vS[i]; e < vS[i + 1]; e++) seen[vT[e] / 3] = i;
      for (let g = cnt[i], z = cnt[i + 1]; g < z; g++) { const j = L[g]; if (m + 64 > by.length) { const b = new Uint32Array(by.length * 2); b.set(by); this.by = by = b; } for (let f = vS[j], y = vS[j + 1]; f < y; f++) { const T = vT[f] / 3; if (seen[T] !== i) { seen[T] = i; by[m++] = T; } } }
    }
    byS[n] = m;
  }

  /**
   * Cloth folded onto itself. Each particle remembers up to two sheets facing it and which side of each it came
   * from, so a fold pressed hard cannot slip through. follow() slides to the closest corner, meet() starts a contact.
   */
  follow(i, s, M, still) {
    const { x, ringS, ring, face } = this, X = x[i * 3], Y = x[i * 3 + 1], Z = x[i * 3 + 2], D = v => (x[v * 3] - X) ** 2 + (x[v * 3 + 1] - Y) ** 2 + (x[v * 3 + 2] - Z) ** 2;
    let j = face[s], d = D(j); if (still || M[j] === i) { face[s] = -1; return; }
    for (let from = -1; from !== j;) { from = j; for (let e = ringS[from]; e < ringS[from + 1]; e++) { const v = ring[e]; if (M[v] === i) continue; const q = D(v); if (q < d) { d = q; j = v; } } }
    if (d > this.fold2 * 2 || s & 1 && face[s - 1] === j) { face[s] = -1; return; }
    face[s] = j; const m = i + this.n; M[j] = m; for (let e = ringS[j]; e < ringS[j + 1]; e++) { const a = ring[e]; if (M[a] !== i) M[a] = m; for (let f = ringS[a]; f < ringS[a + 1]; f++) if (M[ring[f]] !== i) M[ring[f]] = m; }
  }
  /** Closest triangle around corner j: distance, weights in R, facing in F. */
  facing(i, j) {
    const { x, nrm, vtS, vt, tri } = this, X = x[i * 3], Y = x[i * 3 + 1], Z = x[i * 3 + 2]; let best = 1e9, t0 = 0, u = 0, v = 0, w = 0;
    for (let e = vtS[j]; e < vtS[j + 1]; e++) { const t = vt[e], d = triPoint(X, Y, Z, x, tri[t], tri[t + 1], tri[t + 2]); if (d < best) { best = d; t0 = t; u = R.u; v = R.v; w = R.w; } }
    const a = F.a = tri[t0], b = F.b = tri[t0 + 1], c = F.c = tri[t0 + 2], A = a * 3, B = b * 3, C = c * 3; F.u = u; F.v = v; F.w = w;
    let nx = nrm[A] * u + nrm[B] * v + nrm[C] * w, ny = nrm[A + 1] * u + nrm[B + 1] * v + nrm[C + 1] * w, nz = nrm[A + 2] * u + nrm[B + 2] * v + nrm[C + 2] * w; const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    F.x = nx *= l; F.y = ny *= l; F.z = nz *= l; F.d = (X - x[A] * u - x[B] * v - x[C] * w) * nx + (Y - x[A + 1] * u - x[B + 1] * v - x[C + 1] * w) * ny + (Z - x[A + 2] * u - x[B + 2] * v - x[C + 2] * w) * nz; F.side = Math.sqrt(Math.max(0, best - F.d * F.d));
    return F;
  }
  meet(i, j, s) { if (this.tang[i] || this.tang[j]) return; const f = this.facing(i, j); if (f.side > .003 || Math.abs(f.d) < 2e-4) return; this.face[s] = j; this.faceS[s] = f.d > 0 ? 1 : -1; }
  press(i, s, nl) {
    const { face, faceS, lay, layF, th, gap, tang, knot } = this, j = face[s], f = this.facing(i, j), k = faceS[s], d = f.d * k; if (d < -.012) { face[s] = -1; return nl; }
    const g0 = i < j ? gap.get(i, j) : gap.get(j, i), T = Math.min((th[i] + th[f.a]) * .5 + .0012, g0 < 0 ? 1 : g0); if (f.side > .004 || d > T + .009 || (nl + 1) * 4 > lay.length) return nl;
    const o = nl * 4, q = nl * 7; lay[o] = i; lay[o + 1] = f.a; lay[o + 2] = f.b; lay[o + 3] = f.c; layF[q] = f.x * k; layF[q + 1] = f.y * k; layF[q + 2] = f.z * k; layF[q + 3] = f.u; layF[q + 4] = f.v; layF[q + 5] = f.w; layF[q + 6] = T; return nl + 1;
  }

  /** Real mesh edges with the corners facing them, and a flag for particles that are neighbours in the cloth. */
  edges() {
    const { tri, n } = this, M = new Map(), E = [];
    for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = tri[t + k], b = tri[t + (k + 1) % 3], c = tri[t + (k + 2) % 3], q = a < b ? a * n + b : b * n + a, i = M.get(q); if (i === undefined) { M.set(q, E.length); E.push(a, b, c, c); } else E[i + 3] = c; }
    this.mE = Uint32Array.from(E); this.xI = new Uint32Array(5 * 4096); this.xF = new Float64Array(8 * 4096); this.nX = 0; this.hitI = new Uint32Array(2 * 4096); this.hitF = new Float64Array(3 * 4096); this.nHit = 0;
    const S = new Uint32Array(n + 1); for (let i = 0; i < E.length; i += 4) { S[E[i] + 1]++; S[E[i + 1] + 1]++; } for (let i = 0; i < n; i++) S[i + 1] += S[i];
    const N = new Uint32Array(S[n]), at = S.slice(); for (let i = 0; i < E.length; i += 4) { N[at[E[i]]++] = E[i + 1]; N[at[E[i + 1]]++] = E[i]; } this.ringS = S; this.ring = N;
    const T = [], seen = new Int32Array(n).fill(-1); this.twoS = new Uint32Array(n + 1); // neighbours, and neighbours of neighbours
    for (let i = 0; i < n; i++) { seen[i] = i; const add = v => { if (seen[v] !== i) { seen[v] = i; T.push(v); } }; for (let e = S[i]; e < S[i + 1]; e++) { add(N[e]); for (let f = S[N[e]]; f < S[N[e] + 1]; f++) add(N[f]); } this.twoS[i + 1] = T.length; } this.two = Uint32Array.from(T);
  }

  /** Lists edges that pierce triangles: edge, triangle, where along the edge and in the triangle. */
  scan(moved) {
    const { x, tri, mE, cnt, close: L, near, off, hitI, hitF, byS, by } = this, wedged = i => near[i] >= 0 && off[near[i]] === 1; // nothing can come free inside an armpit
    const nt = tri.length / 3, seen = this._sn?.length === nt ? this._sn : this._sn = new Int32Array(nt), pl = this._pl?.length === nt * 4 ? this._pl : this._pl = new Float64Array(nt * 4); seen.fill(-1); let nx = 0; const hot = this._hot?.length === this.n ? this._hot : this._hot = new Uint8Array(this.n);
    if (moved) { // look again only where something was put back
      const { ringS, ring } = this, warm = i => { for (let g = cnt[i]; g < cnt[i + 1]; g++) hot[L[g]] = 1; }; hot.fill(0);
      for (let i = 0; i < this.n; i++) if (moved[i]) { hot[i] = 1; warm(i); for (let e = ringS[i]; e < ringS[i + 1]; e++) warm(ring[e]); }
      for (let k = 0; k < this.nHit; k++) { const e = hitI[k * 2]; if (hot[mE[e]] || hot[mE[e + 1]]) continue; hitI[nx * 2] = e; hitI[nx * 2 + 1] = hitI[k * 2 + 1]; for (let c = 0; c < 3; c++) hitF[nx * 3 + c] = hitF[k * 3 + c]; nx++; }
    }
    for (let t = 0; t < nt; t++) {
      const a = tri[t * 3], b = tri[t * 3 + 1], c = tri[t * 3 + 2]; if (moved && !(moved[a] || moved[b] || moved[c]) || cnt[a] === cnt[a + 1] && cnt[b] === cnt[b + 1] && cnt[c] === cnt[c + 1]) continue;
      const A = a * 3, B = b * 3, C = c * 3, ax = x[A], ay = x[A + 1], az = x[A + 2], ux = x[B] - ax, uy = x[B + 1] - ay, uz = x[B + 2] - az, vx = x[C] - ax, vy = x[C + 1] - ay, vz = x[C + 2] - az, X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx, o = t * 4;
      pl[o] = X; pl[o + 1] = Y; pl[o + 2] = Z; pl[o + 3] = X * ax + Y * ay + Z * az;
    }
    for (let e = 0; e < mE.length; e += 4) {
      const p = mE[e], q = mE[e + 1]; if (moved && !hot[p] && !hot[q] || cnt[p] === cnt[p + 1] && cnt[q] === cnt[q + 1] || wedged(p) || wedged(q)) continue;
      const P = p * 3, Q = q * 3, px = x[P], py = x[P + 1], pz = x[P + 2], qx = x[Q], qy = x[Q + 1], qz = x[Q + 2], dx = qx - px, dy = qy - py, dz = qz - pz;
      for (let side = 0; side < 2; side++) for (let f = byS[side ? q : p], fe = byS[(side ? q : p) + 1]; f < fe; f++) {
        const T = by[f], o = T * 4, X = pl[o], Y = pl[o + 1], Z = pl[o + 2], W = pl[o + 3]; if ((X * px + Y * py + Z * pz > W) === (X * qx + Y * qy + Z * qz > W) || seen[T] === e) continue; seen[T] = e; const t = T * 3;
        const a = tri[t], b = tri[t + 1], c = tri[t + 2]; if (a === p || a === q || b === p || b === q || c === p || c === q) continue;
        const A = a * 3, B = b * 3, C = c * 3, ux = x[B] - x[A], uy = x[B + 1] - x[A + 1], uz = x[B + 2] - x[A + 2], vx = x[C] - x[A], vy = x[C + 1] - x[A + 1], vz = x[C + 2] - x[A + 2];
        const hx = dy * vz - dz * vy, hy = dz * vx - dx * vz, hz = dx * vy - dy * vx, det = ux * hx + uy * hy + uz * hz; if (det < 1e-14 && det > -1e-14) continue;
        const F = 1 / det, sx = px - x[A], sy = py - x[A + 1], sz = pz - x[A + 2], u = F * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) continue;
        const kx = sy * uz - sz * uy, ky = sz * ux - sx * uz, kz = sx * uy - sy * ux, v = F * (dx * kx + dy * ky + dz * kz); if (v < 0 || u + v > 1) continue; const s = F * (vx * kx + vy * ky + vz * kz); if (s < 0 || s > 1) continue;
        if (nx >= 4096) return this.nHit = nx; hitI[nx * 2] = e; hitI[nx * 2 + 1] = t; hitF[nx * 3] = s; hitF[nx * 3 + 1] = u; hitF[nx * 3 + 2] = v; nx++;
      }
    }
    return this.nHit = nx;
  }

  /**
   * Sends each new crossing back out the way it came in, judged from where the pieces were when the frame began:
   * through the face, or past the side of the triangle it slipped over. Crossings that were there already are left alone.
   */
  part(N, moved) {
    const { n, x, v, w, was, prop, mE, tri, hitI, hitF } = this, D = this._pd?.length === n * 7 ? this._pd.fill(0) : this._pd = new Float64Array(n * 7), I = [0, 0, 0, 0, 0], W = [0, 0, 0, 0, 0]; let done = 0;
    for (let k = 0; k < N; k++) {
      const e = hitI[k * 2], t = hitI[k * 2 + 1], p = mE[e] * 3, q = mE[e + 1] * 3, a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3; let s = hitF[k * 3], u = hitF[k * 3 + 1], r = hitF[k * 3 + 2];
      // the triangle as it was, and on which side of it the edge's ends were
      const ax = was[a], ay = was[a + 1], az = was[a + 2], ux = was[b] - ax, uy = was[b + 1] - ay, uz = was[b + 2] - az, vx = was[c] - ax, vy = was[c + 1] - ay, vz = was[c + 2] - az, nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const P = (was[p] - ax) * nx + (was[p + 1] - ay) * ny + (was[p + 2] - az) * nz, Q = (was[q] - ax) * nx + (was[q + 1] - ay) * ny + (was[q + 2] - az) * nz;
      const Ux = x[b] - x[a], Uy = x[b + 1] - x[a + 1], Uz = x[b + 2] - x[a + 2], Vx = x[c] - x[a], Vy = x[c + 1] - x[a + 1], Vz = x[c + 2] - x[a + 2]; let X = Uy * Vz - Uz * Vy, Y = Uz * Vx - Ux * Vz, Z = Ux * Vy - Uy * Vx, l = 1 / (Math.sqrt(X * X + Y * Y + Z * Z) || 1), d; X *= l; Y *= l; Z *= l;
      if (P > 0 === Q > 0) {
        const g = P > 0 ? 1 : -1, hp = ((x[p] - x[a]) * X + (x[p + 1] - x[a + 1]) * Y + (x[p + 2] - x[a + 2]) * Z) * g, hq = ((x[q] - x[a]) * X + (x[q + 1] - x[a + 1]) * Y + (x[q + 2] - x[a + 2]) * Z) * g; X *= g; Y *= g; Z *= g; s = hp < hq ? .25 * s : 1 - .25 * (1 - s); d = -Math.min(hp, hq);
      } else {
        const f = P / (P - Q), hx = was[p] + (was[q] - was[p]) * f - ax, hy = was[p + 1] + (was[q + 1] - was[p + 1]) * f - ay, hz = was[p + 2] + (was[q + 2] - was[p + 2]) * f - az, N2 = 1 / (nx * nx + ny * ny + nz * nz || 1);
        const B = ((hy * vz - hz * vy) * nx + (hz * vx - hx * vz) * ny + (hx * vy - hy * vx) * nz) * N2, C = ((uy * hz - uz * hy) * nx + (uz * hx - ux * hz) * ny + (ux * hy - uy * hx) * nz) * N2, A = 1 - B - C, m = Math.min(A, B, C); if (m >= 0) continue; // it crossed before
        const o = m === A ? [b, c, a, 1 - u - r] : m === B ? [c, a, b, u] : [a, b, c, r], [g, h, far, bar] = o, ex = x[h] - x[g], ey = x[h + 1] - x[g + 1], ez = x[h + 2] - x[g + 2]; let kx = ey * Z - ez * Y, ky = ez * X - ex * Z, kz = ex * Y - ey * X; l = 1 / (Math.sqrt(kx * kx + ky * ky + kz * kz) || 1); kx *= l; ky *= l; kz *= l;
        let z = (x[far] - x[g]) * kx + (x[far + 1] - x[g + 1]) * ky + (x[far + 2] - x[g + 2]) * kz; if (z > 0) { kx = -kx; ky = -ky; kz = -kz; } else z = -z; X = kx; Y = ky; Z = kz; d = bar * z;
      }
      d = Math.min(d + 6e-4, .006); I[0] = p; I[1] = q; I[2] = a; I[3] = b; I[4] = c; W[0] = 1 - s; W[1] = s; W[2] = u + r - 1; W[3] = -u; W[4] = -r; let S = 1e-9, V = 0; for (let j = 0; j < 5; j++) { const i = I[j]; S += w[i / 3] * prop[i / 3] * W[j] * W[j]; V += W[j] * (v[i] * X + v[i + 1] * Y + v[i + 2] * Z); }
      d /= S; V = Math.min(0, V) / S; done++;
      for (let j = 0; j < 5; j++) { const i = I[j], m = w[i / 3] * prop[i / 3] * W[j], o = i / 3 * 7; if (!m) continue; D[o] += d * m * X; D[o + 1] += d * m * Y; D[o + 2] += d * m * Z; D[o + 3] -= V * m * X; D[o + 4] -= V * m * Y; D[o + 5] -= V * m * Z; D[o + 6]++; }
    }
    if (done) for (let i = 0; i < n; i++) { const o = i * 7, m = D[o + 6]; moved[i] = m ? 1 : 0; if (!m) continue; const f = Math.min(1, 1.3 / m); for (let c = 0; c < 3; c++) { x[i * 3 + c] += D[o + c] * f; v[i * 3 + c] += D[o + 3 + c] * f; } }
    return done;
  }

  /**
   * No move may carry cloth through cloth. New crossings are parted; where that is not enough the move is taken back and
   * the pieces about to cross travel together for this frame (impact zones, Provot 1997, Bridson 2002).
   */
  guard(dt) {
    const { n, x, v, w, was, zone, mE, tri, hitI } = this, M = this.nHit, old = this._kn?.length === n ? this._kn.fill(0) : this._kn = new Uint8Array(n); for (let k = 0; k < M; k++) { const e = hitI[k * 2], t = hitI[k * 2 + 1]; old[mE[e]] = old[mE[e + 1]] = old[tri[t]] = old[tri[t + 1]] = old[tri[t + 2]] = 1; }
    let N = this.scan(); if (!N) return;
    const root = i => { while (zone[i] !== i) i = zone[i] = zone[zone[i]]; return i; }; for (let i = 0; i < n; i++) zone[i] = i;
    const S = this._zs?.length === n * 11 ? this._zs : this._zs = new Float64Array(n * 11), up = this._zu?.length === n ? this._zu.fill(0) : this._zu = new Int32Array(n), moved = this._mv?.length === n ? this._mv : this._mv = new Uint8Array(n);
    const fresh = (e, t) => !(old[mE[e]] || old[mE[e + 1]] || old[tri[t]] || old[tri[t + 1]] || old[tri[t + 2]]);
    for (let r = 0; r < 5 && N && this.part(N, moved); r++) N = this.scan(moved);
    for (let r = 0; r < 6 && N; r++) {
      for (let k = 0; k < N; k++) { const e = hitI[k * 2], t = hitI[k * 2 + 1], a = root(mE[e]); if (!fresh(e, t)) continue; zone[root(mE[e + 1])] = a; for (let c = 0; c < 3; c++) zone[root(tri[t + c])] = a; }
      // a knot that was there before is left to work itself free: only cloth that has just been crossed is put back
      S.fill(0); up.fill(0); for (let k = 0; k < N; k++) { const e = hitI[k * 2], t = hitI[k * 2 + 1]; if (fresh(e, t)) up[root(mE[e])]++; }
      let any = false;
      for (let i = 0; i < n; i++) { const q = root(i), z = q * 11, o = i * 3, a = was[o], b = was[o + 2]; if (up[q] <= 0) continue; any = true; S[z] += 1; for (let c = 0; c < 3; c++) { S[z + 1 + c] += x[o + c] - was[o + c]; S[z + 4 + c] += v[o + c]; } S[z + 7] += a; S[z + 8] += b; S[z + 9] += a * x[o] + b * x[o + 2]; S[z + 10] += b * x[o] - a * x[o + 2]; }
      if (!any) break; moved.fill(0);
      // the patch goes back as it was, carried along and round as far as it has moved as a whole: in a twirl a patch right round the waist shifts by nothing yet turns
      for (let i = 0; i < n; i++) { if (zone[i] !== i || S[i * 11] < 2) continue; const z = i * 11, m = S[z], a = S[z + 7] / m, b = S[z + 8] / m, c = a + S[z + 1] / m, d = b + S[z + 3] / m; S[z + 7] = a; S[z + 8] = b; S[z + 9] = Math.atan2(S[z + 10] - m * (b * c - a * d), S[z + 9] - m * (a * c + b * d)); }
      for (let i = 0; i < n; i++) {
        const z = root(i) * 11, o = i * 3, m = S[z]; if (m < 2 || !w[i]) continue; moved[i] = 1;
        const t = S[z + 9], C = Math.cos(t), D = Math.sin(t), a = was[o] - S[z + 7], b = was[o + 2] - S[z + 8], e = a * C + b * D, f = b * C - a * D;
        x[o] = S[z + 7] + S[z + 1] / m + e; x[o + 1] = was[o + 1] + S[z + 2] / m; x[o + 2] = S[z + 8] + S[z + 3] / m + f;
        v[o] = S[z + 4] / m + f * t / dt; v[o + 1] = S[z + 5] / m; v[o + 2] = S[z + 6] / m - e * t / dt;
      }
      N = this.scan(moved); if (!N) break;
    }
  }

  /**
   * For cloth already crossed, the direction that shortens each crossing (intersection contour minimisation,
   * Volino 2006). It needs no memory of which side was which, so it also undoes tangles it did not see form.
   */
  crossings() {
    const { n, x, tri, mE, xI, xF, tang, knot, gid, hitI, hitF, nHit } = this; tang.fill(0); this.nX = 0; if (!nHit) { knot.fill(0); return; } let nx = 0;
    for (let k = 0; k < nHit; k++) {
      const e = hitI[k * 2], t = hitI[k * 2 + 1], p = mE[e], q = mE[e + 1], a = tri[t], b = tri[t + 1], c = tri[t + 2], s = hitF[k * 3], u = hitF[k * 3 + 1], v = hitF[k * 3 + 2]; tang[p] = tang[q] = tang[a] = tang[b] = tang[c] = 1; if (gid[p] !== gid[a]) continue;
      const P = p * 3, Q = q * 3, px = x[P], py = x[P + 1], pz = x[P + 2], dx = x[Q] - px, dy = x[Q + 1] - py, dz = x[Q + 2] - pz, A = a * 3, B = b * 3, C = c * 3, ux = x[B] - x[A], uy = x[B + 1] - x[A + 1], uz = x[B + 2] - x[A + 2], vx = x[C] - x[A], vy = x[C + 1] - x[A + 1], vz = x[C + 2] - x[A + 2];
      // direction, summed over the one or two triangles that hang on the edge
      let Nx = uy * vz - uz * vy, Ny = uz * vx - ux * vz, Nz = ux * vy - uy * vx, l = 1 / (Math.sqrt(Nx * Nx + Ny * Ny + Nz * Nz) || 1); Nx *= l; Ny *= l; Nz *= l;
      const EN = dx * Nx + dy * Ny + dz * Nz; let Gx = 0, Gy = 0, Gz = 0;
      for (let o = 2; o < 4; o++) {
        if (o === 3 && mE[e + 3] === mE[e + 2]) break; const O = mE[e + o] * 3, ox = x[O] - px, oy = x[O + 1] - py, oz = x[O + 2] - pz, mx = dy * oz - dz * oy, my = dz * ox - dx * oz, mz = dx * oy - dy * ox;
        let rx = my * Nz - mz * Ny, ry = mz * Nx - mx * Nz, rz = mx * Ny - my * Nx; const rl = Math.sqrt(rx * rx + ry * ry + rz * rz); if (rl < 1e-12) continue;
        const inward = (rx * (ox - dx * s) + ry * (oy - dy * s) + rz * (oz - dz * s)), along = inward < 0 ? -1 / rl : 1 / rl; rx *= along; ry *= along; rz *= along;
        const k = 2 * (dx * rx + dy * ry + dz * rz) / (Math.abs(EN) < 1e-6 ? 1e-6 : EN); Gx += rx - k * Nx; Gy += ry - k * Ny; Gz += rz - k * Nz;
      }
      l = Math.sqrt(Gx * Gx + Gy * Gy + Gz * Gz); if (l < 1e-9) continue; l = 1 / Math.sqrt(l * l + .09);
      xI[nx * 5] = p; xI[nx * 5 + 1] = q; xI[nx * 5 + 2] = a; xI[nx * 5 + 3] = b; xI[nx * 5 + 4] = c; const o = nx * 8; xF[o] = 1 - s; xF[o + 1] = s; xF[o + 2] = -(1 - u - v); xF[o + 3] = -u; xF[o + 4] = -v; xF[o + 5] = Gx * l; xF[o + 6] = Gy * l; xF[o + 7] = Gz * l; nx++;
    }
    this.nX = nx; const hits = this._ht?.length === n ? this._ht.fill(0) : this._ht = new Uint16Array(n); for (let k = 0; k < nx * 5; k++) hits[xI[k]]++;
    for (let k = 0; k < nx; k++) { let m = 1; for (let c = 0; c < 5; c++) m = Math.max(m, hits[xI[k * 5 + c]]); for (let c = 5; c < 8; c++) xF[k * 8 + c] /= m; } // a corner in many crossings moves no further than one in a single crossing
    for (let i = 0; i < n; i++) knot[i] = tang[i] ? Math.min(60, knot[i] + 1) : Math.max(0, knot[i] - 2);
  }

  refreshNormals() { normals(this.x, this.tri, this.nrm); }

  /** halves = 2: a long step. Where the skin lies is worked out once; touching cloth, which can move further, is looked for again in the second half. */
  step(dt, sub, halves = 1) { for (let k = 0; k < halves; k++) { const w = this.steps(dt / halves, sub / halves, k, halves); while (!w.next().done); } }
  /** A long step as two in full, for cloth at a hand: in the two halves of one it folds over the fingers. The doll is posed only for the end; halfway its skin is taken to be halfway. */
  pair(dt, sub) {
    const { b0, b1 } = this; if (!this.moving) { this.step(dt, sub); this.step(dt, sub); return; }
    const end = this._end?.length === b1.length ? this._end : this._end = b1.slice(); end.set(b1); for (let i = 0; i < b1.length; i++) b1[i] = (b0[i] + end[i]) / 2;
    this.paired = 2; this.step(dt, sub); b1.set(end); this.moving = this.bodyDirty = true; this.step(dt, sub); this.paired = 1;
  }
  /** How fast the clothes turn as a whole round the doll: the air between them goes round too, so neither it, nor losses inside the cloth, nor the speed limit hold that turn back. */
  turning() {
    const { x, v, n, b1, body } = this, N = body.meta.bodyVerts, A = this.axis ||= [0, 0]; let X = 0, Z = 0, m = 0, L = 0, I = 1e-9; for (let i = 0; i < N; i += 16) { X += b1[i * 3]; Z += b1[i * 3 + 2]; m++; } A[0] = X / m; A[1] = Z / m;
    for (let i = 0; i < n; i++) { const a = x[i * 3] - A[0], c = x[i * 3 + 2] - A[1]; L += v[i * 3] * c - v[i * 3 + 2] * a; I += a * a + c * c; }
    this.spin = this.damping > 2 ? 0 : L / I;
  }
  /** The same with places to stop, for the detailed stage: a step there takes so long that a change made meanwhile would have to wait. */
  *steps(dt, sub, k0 = 0, m0 = 1) {
    if (!this.n) return; if (this.grow) this.grown(Math.max(0, (this.grow.t -= dt * 2.4)));
    const { n, x, p, v, w, fall, prop, eI, eL, eC, eQ, bI, bK, bC, bR, hasC, clip, cp, cpad, th, mu, acc, nrm } = this;
    this.time += dt; this.pace = dt * m0; this.refreshNormals(); if (!k0) this.collide(); yield; if (!(this.frames & 1) || k0 || this.moving || this.speed > .2) this.pairUp(k0 === m0 - 1, k0 / m0, (k0 + 1) / m0); if (!k0) this.was.set(x); this.turning(); this.breeze.blow(this, dt); yield;
    const h = dt / sub, ih2 = 1 / (h * h), ne = eL.length, nb = bC.length, { pairs, pairR, pairN, lay, layF, nPairs, nLay, rad, tS, tL } = this, slack = 1, squash = 20;
    const damp = Math.exp(-(this.damping ?? 1.5) * h), H = this.holds || [], S = this.stays || [], firm = this.firm, { b0, b1, bn } = this, st = this.stool, vmax = this.reach ? this.reach / h : .055 / dt; // slower than the contact search can see in one frame
    const g = this.gravity * h, { spin, axis } = this;
    const tri = this.tri, rim = st ? this._rimT?.length === tri.length / 3 ? this._rimT : this._rimT = new Uint32Array(tri.length / 3) : null; let rimN = 0; // triangles by the edge of the seat
    if (st) for (let t = 0; t < tri.length; t += 3) for (let c = 0; c < 3; c++) { const o = tri[t + c] * 3; if (Math.abs(x[o + 1] - st.y) < .06 && Math.abs(Math.hypot(x[o] - st.x, x[o + 2] - st.z) - st.r) < .06) { rim[rimN++] = t; break; } }
    if (this.grabs) for (const g of this.grabs.values()) { const d = Math.hypot(g.to[0] - g.at[0], g.to[1] - g.at[1], g.to[2] - g.at[2]), k = d > .02 ? .02 / d : 1; for (let a = 0; a < 3; a++) g.at[a] += (g.to[a] - g.at[a]) * k; }
    for (let s = 0; s < sub; s++) {
      if (s % 5 === 4) yield; const f1 = (k0 + (s + 1) / sub) / m0, f0 = (k0 + s / sub) / m0;
      for (let i = 0; i < n; i++) {
        const o = i * 3; if (!w[i]) { p[o] = x[o]; p[o + 1] = x[o + 1]; p[o + 2] = x[o + 2]; continue; }
        const sx = spin * (x[o + 2] - axis[1]), sz = -spin * (x[o] - axis[0]); let a = (v[o] - sx + acc[o] * h) * damp, b = (v[o + 1] + acc[o + 1] * h - g * fall[i]) * damp, c = (v[o + 2] - sz + acc[o + 2] * h) * damp;
        const m = a * a + b * b + c * c; if (m > vmax * vmax) { const q = i * 9 + 6, top = vmax + (hasC[i] ? Math.hypot(cp[q], cp[q + 1], cp[q + 2]) / (dt * m0) : 0), k = Math.min(1, top / Math.sqrt(m)); a *= k; b *= k; c *= k; } // on top of the speed of the skin beside it
        p[o] = x[o]; p[o + 1] = x[o + 1]; p[o + 2] = x[o + 2];
        x[o] += (a + sx) * h; x[o + 1] += b * h; x[o + 2] += (c + sz) * h;
      }
      for (let k = 0; k < H.length; k++) {
        const q = H[k], o = q.p * 3, A = q.a * 3, B = q.b * 3, C = q.c * 3; p[o] = x[o]; p[o + 1] = x[o + 1]; p[o + 2] = x[o + 2];
        for (let j = 0; j < 3; j++) { const s0 = b0[A + j] * q.u + b0[B + j] * q.v + b0[C + j] * q.w, s1 = b1[A + j] * q.u + b1[B + j] * q.v + b1[C + j] * q.w; x[o + j] = s0 + (s1 - s0) * f1 + (bn[A + j] * q.u + bn[B + j] * q.v + bn[C + j] * q.w) * q.off; }
      }
      // bending first, stretch last so lengths win
      for (let k = 0; k < nb; k++) {
        const q = k * 4, a = bI[q] * 3, b = bI[q + 1] * 3, c = bI[q + 2] * 3, d = bI[q + 3] * 3, k0 = bK[q], k1 = bK[q + 1], k2 = bK[q + 2], k3 = bK[q + 3];
        const w0 = w[bI[q]] * k0, w1 = w[bI[q + 1]] * k1, w2 = w[bI[q + 2]] * k2, w3 = w[bI[q + 3]] * k3, t = 1 / (w0 * k0 + w1 * k1 + w2 * k2 + w3 * k3 + bC[k] * ih2 + 1e-9);
        const ex = (x[a] * k0 + x[b] * k1 + x[c] * k2 + x[d] * k3) * t, ey = (x[a + 1] * k0 + x[b + 1] * k1 + x[c + 1] * k2 + x[d + 1] * k3) * t, ez = (x[a + 2] * k0 + x[b + 2] * k1 + x[c + 2] * k2 + x[d + 2] * k3) * t;
        x[a] -= ex * w0; x[a + 1] -= ey * w0; x[a + 2] -= ez * w0; x[b] -= ex * w1; x[b + 1] -= ey * w1; x[b + 2] -= ez * w1;
        x[c] -= ex * w2; x[c + 1] -= ey * w2; x[c + 2] -= ez * w2; x[d] -= ex * w3; x[d + 1] -= ey * w3; x[d + 2] -= ez * w3;
        const dx = x[c] - x[d], dy = x[c + 1] - x[d + 1], dz = x[c + 2] - x[d + 2], l = dx * dx + dy * dy + dz * dz, R = bR[k]; if (l >= R * R) continue; // a fold cannot turn right back within one edge
        const wc = w[bI[q + 2]], wd = w[bI[q + 3]], L = Math.sqrt(l) || 1e-9, m = .5 * (R - L) / (L * (wc + wd || 1)); x[c] += dx * m * wc; x[c + 1] += dy * m * wc; x[c + 2] += dz * m * wc; x[d] -= dx * m * wd; x[d + 1] -= dy * m * wd; x[d + 2] -= dz * m * wd;
      }
      for (let k = 0; k < ne; k++) {
        const i = eI[k * 2], j = eI[k * 2 + 1], a = i * 3, b = j * 3, wi = w[i], wj = w[j], W = wi + wj; if (!W) continue;
        const dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
        // cloth buckles rather than resisting compression, so squash is far softer
        const e = l - eL[k], al = (e < 0 ? eC[k] * squash * eQ[k] : eC[k]) * ih2, m = -e / (l * (W + al));
        x[a] += dx * m * wi; x[a + 1] += dy * m * wi; x[a + 2] += dz * m * wi; x[b] -= dx * m * wj; x[b + 1] -= dy * m * wj; x[b + 2] -= dz * m * wj;
      }
      for (let i = 0; i < n; i++) {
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
        const wi = w[i] * prop[i], wa = w[A] * prop[A] * u, wb = w[B] * prop[B] * t, wc = w[C] * prop[C] * r, S = wi + wa * u + wb * t + wc * r + (w[A] + w[B] + w[C]) * .05 * prop[A]; if (!S) continue; // the last term keeps pinned corners from dividing by ~0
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
      for (let r = 0; r < 3; r++) for (const { i, k, gap } of this.pins) { // a button keeps the two fronts one cloth apart at one point; after the tethers and the stretch, which would pull it open again
        let S = 0, ex = 0, ey = 0, ez = 0, nx = 0, ny = 0, nz = 0; for (let c = 0; c < 6; c++) { const o = i[c] * 3, m = k[c]; S += w[i[c]] * m * m; ex += x[o] * m; ey += x[o + 1] * m; ez += x[o + 2] * m; if (c > 2) { nx -= nrm[o] * m; ny -= nrm[o + 1] * m; nz -= nrm[o + 2] * m; } }
        if (!S) continue; const l = gap / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); ex = (ex - nx * l) / S; ey = (ey - ny * l) / S; ez = (ez - nz * l) / S; const far = MAXPUSH / Math.max(MAXPUSH, S * Math.sqrt(ex * ex + ey * ey + ez * ez));
        for (let c = 0; c < 6; c++) { const o = i[c] * 3, m = w[i[c]] * k[c] * far; x[o] -= ex * m; x[o + 1] -= ey * m; x[o + 2] -= ez * m; }
      }
      for (let k = 0; k < this.nTip; k++) {
        const { tipI, tipF: F } = this, q = k * 13, a = tipI[k * 3] * 3, b = tipI[k * 3 + 1] * 3, c = tipI[k * 3 + 2] * 3, u = F[q], t = F[q + 1], r = F[q + 2], nx = F[q + 3], ny = F[q + 4], nz = F[q + 5];
        const d = F[q + 12] - (x[a] * u + x[b] * t + x[c] * r - F[q + 6] - F[q + 9] * f1) * nx - (x[a + 1] * u + x[b + 1] * t + x[c + 1] * r - F[q + 7] - F[q + 10] * f1) * ny - (x[a + 2] * u + x[b + 2] * t + x[c + 2] * r - F[q + 8] - F[q + 11] * f1) * nz; if (d <= 0) continue;
        const wa = w[a / 3] * u, wb = w[b / 3] * t, wc = w[c / 3] * r, S = wa * u + wb * t + wc * r; if (!S) continue; const m = Math.min(d, MAXPUSH + Math.max(0, F[q + 9] * nx + F[q + 10] * ny + F[q + 11] * nz) / (sub * m0)) / S;
        x[a] += nx * m * wa; x[a + 1] += ny * m * wa; x[a + 2] += nz * m * wa; x[b] += nx * m * wb; x[b + 1] += ny * m * wb; x[b + 2] += nz * m * wb; x[c] += nx * m * wc; x[c + 1] += ny * m * wc; x[c + 2] += nz * m * wc;
      }
      // a fitted waist hangs, rises and stands off as it likes, but slides round the body no more than PLAY; after the stretch, which would drag it on
      for (const q of S) {
        if (!w[q.p]) continue; const o = q.p * 3, A = q.a * 3, B = q.b * 3, C = q.c * 3, on = j => b0[A + j] * q.u + b0[B + j] * q.v + b0[C + j] * q.w, to = j => b1[A + j] * q.u + b1[B + j] * q.v + b1[C + j] * q.w;
        const nx = bn[A] * q.u + bn[B] * q.v + bn[C] * q.w, nz = bn[A + 2] * q.u + bn[B + 2] * q.v + bn[C + 2] * q.w, l = Math.hypot(nx, nz) || 1, tx = nz / l, tz = -nx / l, s0 = on(0), s2 = on(2);
        const d = (x[o] - s0 - (to(0) - s0) * f1) * tx + (x[o + 2] - s2 - (to(2) - s2) * f1) * tz, e = d > PLAY ? d - PLAY : d < -PLAY ? d + PLAY : 0; x[o] -= e * tx; x[o + 2] -= e * tz;
      }
      for (let i = 0; i < n; i++) {
        if (!w[i]) continue; const o = i * 3, T = th[i] * .5 + SKIN; prop[i] = 1;
        if (hasC[i]) {
          const q = i * 9, nx = cp[q + 3], ny = cp[q + 4], nz = cp[q + 5];
          let d = (x[o] - cp[q] - cp[q + 6] * f1) * nx + (x[o + 1] - cp[q + 1] - cp[q + 7] * f1) * ny + (x[o + 2] - cp[q + 2] - cp[q + 8] * f1) * nz - T - cpad[i];
          if (d + T > clip[i]) { const m = Math.min(d + T - clip[i], MAXPUSH); x[o] -= nx * m; x[o + 1] -= ny * m; x[o + 2] -= nz * m; d -= m; }
          if (d < 0) { // pushed out at most MAXPUSH a substep, on top of the way the skin itself comes
            prop[i] = LEAN; d = Math.max(d, -firm[i] - Math.max(0, cp[q + 6] * nx + cp[q + 7] * ny + cp[q + 8] * nz) / (sub * m0)); x[o] -= nx * d; x[o + 1] -= ny * d; x[o + 2] -= nz * d;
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
      // points alone would let the triangles between them cut across the edge of the seat, so the middles of triangles and of their sides are kept out as well
      if (st) for (let k = 0; k < rimN; k++) for (let e = 0; e < 4; e++) {
        const t = rim[k], i = tri[t], j = tri[t + 1], l = tri[t + 2], a = i * 3, b = j * 3, c = l * 3, A = e === 3 ? 1 / 3 : e === 1 ? 0 : .5, B = e === 3 ? 1 / 3 : e === 2 ? 0 : .5, D = 1 - A - B;
        const dx = x[a] * A + x[b] * B + x[c] * D - st.x, dy = x[a + 1] * A + x[b + 1] * B + x[c + 1] * D - st.y, dz = x[a + 2] * A + x[b + 2] * B + x[c + 2] * D - st.z, T = th[i] * .5 + SKIN; if (dy > T || dy < -SEAT) continue;
        const r = Math.sqrt(dx * dx + dz * dz), q = r - st.r; if (q > T || q < -.06) continue; const P = q + ROUND, Q = dy + ROUND; let nr = 0, ny = 0, d; // out over the rounded edge
        if (P > 0 && Q > 0) { const L = Math.hypot(P, Q); d = T + ROUND - L; nr = P / L; ny = Q / L; } else if (q > dy) { d = T - q; nr = 1; } else { d = T - dy; ny = 1; }
        const W = A * A * w[i] + B * B * w[j] + D * D * w[l]; if (d <= 0 || !W) continue; const m = Math.min(d, MAXPUSH) / W, X = dx / r * nr * m, Y = ny * m, Z = dz / r * nr * m;
        x[a] += X * A * w[i]; x[a + 1] += Y * A * w[i]; x[a + 2] += Z * A * w[i]; x[b] += X * B * w[j]; x[b + 1] += Y * B * w[j]; x[b + 2] += Z * B * w[j]; x[c] += X * D * w[l]; x[c + 1] += Y * D * w[l]; x[c + 2] += Z * D * w[l];
      }
      const ih = 1 / h; for (let i = 0; i < n; i++) { const o = i * 3; v[o] = (x[o] - p[o]) * ih; v[o + 1] = (x[o + 1] - p[o + 1]) * ih; v[o + 2] = (x[o + 2] - p[o + 2]) * ih; }
      const kd = 1 - Math.exp(-(this.threads ?? 80) * h); // threads resist moving against each other: ripples die out, the swing of the whole cloth stays
      for (let k = 0; k < ne; k++) {
        const i = eI[k * 2], j = eI[k * 2 + 1], a = i * 3, b = j * 3, wi = w[i], wj = w[j], W = wi + wj; if (!W) continue; const m = kd / W, dx = (v[b] - v[a]) * m, dy = (v[b + 1] - v[a + 1]) * m, dz = (v[b + 2] - v[a + 2]) * m;
        v[a] += dx * wi; v[a + 1] += dy * wi; v[a + 2] += dz * wi; v[b] -= dx * wj; v[b + 1] -= dy * wj; v[b + 2] -= dz * wj;
      }
    }
    if (k0 < m0 - 1) return;
    this.steady(); yield;
    this.guard(dt * m0); yield; this.crossings();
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

  /** Which way, and how far of the full depth, each particle is drawn in under a belt or waistband: always towards the skin, however it is folded. */
  tucked() {
    const { n, cin, girt, sunk, hasC, cp, nrm } = this, s = this._sunk ||= new Float32Array(n * 3), r = this.ease(.25); // eased, so an edge of cloth never flickers in and out of a waistband
    for (let i = 0; i < n; i++) { const f = cin[i] ? sunk[i] : girt[i] > 1 ? (girt[i] - 1) / 7 : 0, o = i * 3, q = i * 9 + 3; if (!f && Math.abs(s[o]) + Math.abs(s[o + 1]) + Math.abs(s[o + 2]) < .01) { s[o] = s[o + 1] = s[o + 2] = 0; continue; } for (let c = 0; c < 3; c++) s[o + c] -= (s[o + c] + f * (hasC[i] ? cp[q + c] : nrm[o + c])) * r; }
    return s;
  }

  /** The skin under each particle that touches the body, as the picture shows it: place and normal, or a normal of 0. */
  beneath(pos, nrm) {
    const { n, hasC, onV, onW } = this, S = this._ben?.length === n * 6 ? this._ben : this._ben = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const o = i * 6; if (!hasC[i]) { S[o + 3] = S[o + 4] = S[o + 5] = 0; continue; }
      const a = onV[i * 3] * 3, b = onV[i * 3 + 1] * 3, c = onV[i * 3 + 2] * 3, u = onW[i * 2], v = onW[i * 2 + 1], w = 1 - u - v; let l = 0;
      for (let k = 0; k < 3; k++) { S[o + k] = pos[a + k] * u + pos[b + k] * v + pos[c + k] * w; const m = S[o + 3 + k] = nrm[a + k] * u + nrm[b + k] * v + nrm[c + k] * w; l += m * m; }
      l = 1 / (Math.sqrt(l) || 1); S[o + 3] *= l; S[o + 4] *= l; S[o + 5] *= l;
    }
    return S;
  }

  /** Share of the way a drawn value moves towards its new one: all of it the first time, none when nothing has moved since. */
  ease(t) { return this.drawn < 0 ? 1 : this.drawn === this.frames ? 0 : t; }

  /** How far each particle is hidden under another garment, 0 to 1, easing in and out. */
  covered() {
    const { n, lay, nLay, layer } = this, c = this._cov?.length === n ? this._cov : this._cov = new Float32Array(n), hit = this._hit?.length === n ? this._hit.fill(0) : this._hit = new Uint8Array(n);
    for (let k = 0; k < nLay; k++) { const i = lay[k * 4], a = lay[k * 4 + 1]; if (layer[i] < layer[a]) hit[i] = 1; else if (layer[a] < layer[i]) hit[a] = hit[lay[k * 4 + 2]] = hit[lay[k * 4 + 3]] = 1; }
    const t = this.ease(.12); for (let i = 0; i < n; i++) c[i] += (hit[i] - c[i]) * t; return c;
  }

  /** Cloth never swings back and forth from one frame to the next: a point that turns round every frame is caught between two contacts, so it takes ever smaller steps until it settles. */
  steady() {
    const { n, x, v, w, was, hasC, cp, cool = 1 } = this, D = this._sd ||= new Float64Array(n * 3), O = this._so ||= new Float32Array(n).fill(1);
    for (let i = 0; i < n; i++) {
      if (!w[i]) continue; const o = i * 3, q = i * 9, h = hasC[i], bx = h ? cp[q + 6] : 0, by = h ? cp[q + 7] : 0, bz = h ? cp[q + 8] : 0, a = x[o] - was[o] - bx, b = x[o + 1] - was[o + 1] - by, c = x[o + 2] - was[o + 2] - bz;
      const t = a * D[o] + b * D[o + 1] + c * D[o + 2], f = Math.min(cool, O[i] = t < 0 ? Math.max(.03, O[i] * .6) : Math.min(1, O[i] * 1.12)); D[o] = a; D[o + 1] = b; D[o + 2] = c;
      if (f < 1) { const g = 1 - f; x[o] -= a * g; x[o + 1] -= b * g; x[o + 2] -= c * g; v[o] *= f; v[o + 1] *= f; v[o + 2] *= f; }
    }
  }

  /** Per-particle tension for the strain view. */
  strain(out = new Float32Array(this.n)) {
    const c = this._sc ||= new Float32Array(this.n); if (c.length !== this.n) return (this._sc = null, this.strain(out)); out.fill(0); c.fill(0);
    const { eI, eL, eC, x } = this;
    for (let k = 0; k < eL.length; k++) { const i = eI[k * 2], j = eI[k * 2 + 1], a = i * 3, b = j * 3, s = (Math.sqrt((x[a] - x[b]) ** 2 + (x[a + 1] - x[b + 1]) ** 2 + (x[a + 2] - x[b + 2]) ** 2) / eL[k] - 1) / Math.sqrt(eC[k] * 100); out[i] += s; out[j] += s; c[i]++; c[j]++; }
    for (let i = 0; i < this.n; i++) out[i] /= c[i] || 1; return out;
  }
}

export const R = { u: 0, v: 0, w: 0, x: 0, y: 0, z: 0 };
const F = { a: 0, b: 0, c: 0, u: 0, v: 0, w: 0, x: 0, y: 0, z: 0, d: 0, side: 0 };
/** Closest point on a triangle (Ericson); squared distance, barycentrics in R. */
export function triPoint(px, py, pz, B, i, j, k) {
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
