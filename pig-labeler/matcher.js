// Template matching: every labelled call is slid across every recording's spectrogram and scored by normalized cross-correlation.
let BANDS = 64, HOP_MS = 10;
const STRIDE = 1, SHIFTS = [-1, 0, 1], MIN_SCORE = 0.45;
let MAX_LEN = 80;

export class Matcher {
  constructor(specs, opt = {}) {
    BANDS = opt.bands ?? 64; HOP_MS = opt.hop ?? 10; MAX_LEN = Math.round(800 / HOP_MS);
    // specs: {rec: Uint8Array(frames × BANDS)}
    this.recs = Object.entries(specs).map(([rec, d]) => {
      const n = d.length / BANDS, e = new Float64Array(n + 1), q = new Float64Array(n + 1);
      for (let f = 0; f < n; f++) { let s = 0, ss = 0; for (let b = 0; b < BANDS; b++) { const v = d[f * BANDS + b]; s += v; ss += v * v; } e[f + 1] = e[f] + s; q[f + 1] = q[f] + ss; }
      return { rec, d, n, e, q };
    });
    this.byRec = Object.fromEntries(this.recs.map(r => [r.rec, r]));
    this.cache = new Map();
  }

  // Splits a labelled stretch into its calls: runs of frames well above the stretch's quiet parts.
  segment(rec, t0, t1) {
    const r = this.byRec[rec]; if (!r) return [];
    const a = Math.max(0, Math.floor(t0 / HOP_MS)), b = Math.min(r.n, Math.ceil(t1 / HOP_MS));
    if (b - a < 3) return [];
    const e = []; for (let f = a; f < b; f++) e.push(r.e[f + 1] - r.e[f]);
    const sorted = [...e].sort((x, y) => x - y), base = sorted[Math.floor(sorted.length * 0.1)], top = sorted[sorted.length - 1];
    const thr = base + (top - base) * 0.3, runs = [];
    let s = -1, gap = 0;
    for (let i = 0; i <= e.length; i++) {
      if (i < e.length && e[i] > thr) { if (s < 0) s = i; gap = 0; }
      else if (s >= 0 && (++gap > 4 || i === e.length)) { runs.push([s, i - gap + 1]); s = -1; gap = 0; }
    }
    const out = runs.filter(([x, y]) => y - x >= 40 / HOP_MS).map(([x, y]) => {
      x = Math.max(0, x - Math.round(20 / HOP_MS)); y = Math.min(e.length, y + Math.round(20 / HOP_MS));
      // Very short templates match almost anything, so short calls keep some of their surroundings.
      const minLen = Math.round(160 / HOP_MS);
      if (y - x < minLen) { const c = (x + y) >> 1; x = Math.max(0, c - (minLen >> 1)); y = Math.min(e.length, x + minLen); }
      if (y - x > MAX_LEN) { let pk = x; for (let i = x; i < y; i++) if (e[i] > e[pk]) pk = i; x = Math.max(x, pk - MAX_LEN / 2); y = x + MAX_LEN; }
      return [a + x, a + y];
    });
    return out.length ? out : [[a, Math.min(b, a + MAX_LEN)]];
  }

  // Scores of one template at every STRIDE-th frame of every recording.
  scores(rec, f0, f1) {
    const key = `${rec}:${f0}:${f1}`;
    if (this.cache.has(key)) return this.cache.get(key);
    const src = this.byRec[rec].d, T = f1 - f0;
    let tE = 0; for (let i = f0 * BANDS; i < f1 * BANDS; i++) tE += src[i];
    // Sparse template: whitened spectrograms are mostly zeros, so only lit cells are compared.
    const idx = [], val = []; let tn = 0;
    for (let i = 0; i < T; i++) for (let b = 0; b < BANDS; b++) { const v = src[(f0 + i) * BANDS + b]; if (v) { idx.push(i * BANDS + b); val.push(v); tn += v * v; } }
    tn = Math.sqrt(tn) || 1;
    // Per frequency shift, the template cells that stay in range, as offsets into the window.
    const vars = SHIFTS.map(sh => {
      const ks = idx.map((k, j) => j).filter(j => { const bb = idx[j] % BANDS + sh; return bb >= 0 && bb < BANDS; });
      return { I: Int32Array.from(ks, j => idx[j] + sh), V: Float32Array.from(ks, j => val[j] / tn) };
    });
    const out = {};
    for (const r of this.recs) {
      const P = Math.max(0, Math.ceil((r.n - T + 1) / STRIDE)), sc = new Float32Array(P), d = r.d, e = r.e, q = r.q, minE = Math.max(tE * 0.15, T * 4);
      for (let pi = 0; pi < P; pi++) {
        const p = pi * STRIDE;
        // Far quieter than the template, or silent: not worth scoring.
        if (e[p + T] - e[p] < minE) continue;
        const wn = Math.sqrt(q[p + T] - q[p]), base = p * BANDS;
        let best = 0;
        for (let v = 0; v < vars.length; v++) {
          const I = vars[v].I, V = vars[v].V; let dot = 0;
          for (let k = 0; k < I.length; k++) dot += d[base + I[k]] * V[k];
          if (dot > best) best = dot;
        }
        sc[pi] = best / wn;
      }
      out[r.rec] = sc;
    }
    this.cache.set(key, out);
    return out;
  }

  // labels/rejects: [{rec, t0, t1, type}]. Returns likely calls nobody has labelled yet, best first.
  // only: types to suggest; others still compete, so a spot that sounds more like an excluded type is skipped.
  suggest(labels, rejects, onProgress, only) {
    const tpl = this.templates(labels, rejects, onProgress, true);
    const types = [...new Set(tpl.filter(t => t.type[0] !== '!').map(t => t.type))];
    const cands = [];
    for (const r of this.recs) {
      const P = Math.max(...tpl.map(t => t.sc[r.rec].length), 0);
      for (let pi = 0; pi < P; pi++) {
        // Best positive template overall, and best counter-example for that type.
        let bt = null, bs = 0;
        for (const t of tpl) { if (t.type[0] === '!') continue; const v = t.sc[r.rec][pi] || 0; if (v > bs) { bs = v; bt = t; } }
        if (!bt || bs < MIN_SCORE) continue;
        let neg = 0; for (const t of tpl) if (t.type === '!' + bt.type) neg = Math.max(neg, t.sc[r.rec][pi] || 0);
        if (neg >= bs || (only && !only.includes(bt.type))) continue;
        cands.push({ rec: r.rec, t: pi * STRIDE * HOP_MS, dur: (bt.f1 - bt.f0) * HOP_MS, type: bt.type, score: bs, from: { rec: bt.rec, t0: bt.f0 * HOP_MS, t1: bt.f1 * HOP_MS } });
      }
    }
    cands.sort((a, b) => b.score - a.score);
    const taken = [...labels, ...rejects.map(j => ({ ...j, only: j.type }))], out = [];
    const overlaps = (c, x) => x.rec === c.rec && Math.min(c.t + c.dur, x.t1) - Math.max(c.t, x.t0) > c.dur * 0.3;
    for (const c of cands) {
      if (taken.some(x => (!x.only || x.only === c.type) && overlaps(c, x))) continue;
      if (out.some(o => o.rec === c.rec && Math.min(c.t + c.dur, o.t + o.dur) - Math.max(c.t, o.t) > 0)) continue;
      out.push(c);
      if (out.length >= 300) break;
    }
    return { list: out, templates: tpl.length, types };
  }

  // Templates for labels (and rejects, as '!type'), each with its scores everywhere. prune drops cached ones no longer used.
  templates(labels, rejects, onProgress, prune) {
    const tpl = [];
    for (const l of labels) for (const [f0, f1] of this.segment(l.rec, l.t0, l.t1)) tpl.push({ type: l.type, rec: l.rec, f0, f1 });
    for (const j of rejects) for (const [f0, f1] of this.segment(j.rec, j.t0, j.t1)) tpl.push({ type: '!' + j.type, rec: j.rec, f0, f1 });
    if (prune) { const live = new Set(tpl.map(t => `${t.rec}:${t.f0}:${t.f1}`)); for (const k of this.cache.keys()) if (!live.has(k)) this.cache.delete(k); }
    const todo = tpl.filter(t => !this.cache.has(`${t.rec}:${t.f0}:${t.f1}`)).length; let done = 0;
    tpl.forEach(t => { if (!this.cache.has(`${t.rec}:${t.f0}:${t.f1}`)) onProgress?.(done++, todo); t.sc = this.scores(t.rec, t.f0, t.f1); });
    return tpl;
  }

  // For each item {rec, t, dur}: [best match to any label, its type].
  nearest(labels, items, onProgress) {
    const tpl = this.templates(labels, [], onProgress, false);
    return items.map(it => {
      let bs = 0, bt = null;
      const a = Math.max(0, Math.floor((it.t - 200) / HOP_MS)), b = Math.ceil((it.t + it.dur) / HOP_MS);
      for (const t of tpl) { const sc = t.sc[it.rec]; if (!sc) continue; for (let p = a; p <= b && p < sc.length; p++) if (sc[p] > bs) { bs = sc[p]; bt = t.type; } }
      return [bs, bt];
    });
  }
}
