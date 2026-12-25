import { Body } from './body.js?v=3e29f2eea4';
import { Rig, JOINTS, ANCHOR, blend, clonePose } from './pose.js?v=3e29f2eea4';
import { MOTIONS } from './poses.js?v=3e29f2eea4';
import { Fit, GARMENTS, cut, waistline } from './garments.js?v=3e29f2eea4';
import { transfer } from './pattern.js?v=3e29f2eea4';
import { Cloth } from './cloth.js?v=3e29f2eea4';
import { Surface } from './surface.js?v=3e29f2eea4';
import { FABRICS } from './fabrics.js?v=3e29f2eea4';
import { Shoe } from './shoes.js?v=3e29f2eea4';
import { smooth, lerp, clamp } from './math.js?v=3e29f2eea4';

const CLEAR = .012; // metres kept free between a hand and the body, for the cloth between them
const DETAIL = 21000, DT = 1 / 60, BUDGET = { draft: 3200, normal: 4000, fine: 12500 };
const BIND = { q: {}, offset: [0, 0, 0], curlL: .15, curlR: .15 };

/** Body, wardrobe and solver behind one small interface; runs in a worker or in a test. */
export class Engine {
  constructor(meta, buf) {
    this.body = new Body(meta, buf); this.cloth = new Cloth(this.body);
    this.shape = {}; this.quality = 'normal'; this.items = []; this.surfaces = []; this.from = clonePose(BIND); this.pose = clonePose(BIND); this.target = null; this.motion = null;
    this.scale = 1; this.span = 1; this.twice = false; this.t = 0; this.quiet = 0; this.frozen = false; this.version = 0; this.ticks = 0;
  }

  setShape(s) { this.shape = s; this.body.shape(s); this.rig ? this.rig.refresh() : this.rig = new Rig(this.body); this.fit = new Fit(this.body); this.sk = this.ride = null; this.lace(); }

  /** Shoes lift the doll and give the cloth something thicker than a foot to land on. */
  setShoes(type) { this.shoeType = type; this.lace(); if (this.want) this.ground(this.want); if (this.phase !== 'live') return; if (this.want && !this.motion) this.go(this.want); this.wake(); }
  lace() { const t = this.shoeType; this.shoes = t && this.rig ? ['L', 'R'].map(s => new Shoe(this.body, s, t)) : null; this.cloth.shod(this.shoes); if (this.lastM) this.cloth.stride(this.lastM, true); }

  /** First call: everything at once, already in the wanted pose. */
  configure({ shape, items, tuck, quality, pose, motion, wind, detail, shoes }) {
    this.detail = detail; this.shoeType = shoes; this.setShape(shape); if (wind) this.setWind(wind.w, wind.gust);
    this.pose = clonePose(BIND); this.want = this.ground(this.hands(clonePose(pose))); this.motion = motion ? MOTIONS[motion] : null; this.mt = 0;
    this.dress(items, tuck, quality);
  }

  /** items: [{type, params, fabric, mat}], tuck: tops go under the waistband. */
  dress(items, tuck, quality = this.quality) {
    this.items = items; this.tuck = tuck; this.quality = quality;
    this.pose = clonePose(BIND); this.place(this.pose, true);
    this.cutAll(); const C = this.cloth;
    C.load(this.list).bind(this.body.rest, this.body.restNrm);
    this.stages = [...new Set(this.list.map(g => g.layer))].sort((a, b) => a - b); this.stage = -1; this.stageT = 0;
    this.phase = 'dress'; this.nextStage(); this.wake(); this.version++;
  }

  /** The garment's fabric with the user's own adjustments on top. */
  stuff(it) { return { ...FABRICS[it.fabric || GARMENTS[it.type].fabric], ...it.mat }; }

  cutAll() {
    this.fineCut = this.fineSurf = this.live = null; this.refining = this.refined = this.hidden = false;
    const low = this.tuck && this.items.find(it => GARMENTS[it.type].slot === 'bottom'), belt = low && waistline(low.type, low.params || {}, this.fit), over = low && belt - (low.params?.band ?? GARMENTS[low.type].def.band ?? 0) / 200;
    const make = this.make = h => this.items.map(it => { const G = GARMENTS[it.type], layer = G.layer, hh = G.slot === 'waist' && !G.block ? Math.min(h, .013) : h; return { type: it.type, fabric: this.stuff(it), layer, h: hh, mesh: cut(it.type, it.params || {}, this.fit, hh, .004 + layer * .0035, G.slot === 'top' && !G.dress && !G.loose && belt, it.type === 'belt' && over) }; });
    // coarse cut first, to learn how much cloth there is, then size the mesh to the budget
    if (!this.items.length) { this.list = []; this.surfaces = []; return; }
    const probe = make(.045), n = probe.reduce((s, g) => s + g.mesh.n, 0);
    this.h = clamp(.045 * Math.sqrt(n * .86 / (BUDGET[this.quality] * this.scale)), .0125, .027 / Math.sqrt(this.scale));
    this.list = make(this.h); this.surfaces = this.list.map(g => new Surface(g.mesh)); this.creased();
  }

  /** New sizes or fabrics on the same garments: keeps the current drape. */
  alter(items) {
    const old = this.list, C = this.cloth;
    if (this.phase === 'dress' || old.length !== items.length || items.some((it, i) => it.type !== old[i].type)) return this.dress(items, this.tuck);
    const sizes = JSON.stringify(items.map(i => i.params)) !== JSON.stringify(this.items.map(i => i.params)) || this.recut;
    this.items = items; this.recut = false;
    const x = C.x, v = C.v;
    if (sizes) this.cutAll(); else this.list = old.map((g, i) => ({ ...g, fabric: this.stuff(items[i]) }));
    for (let i = 0; i < old.length; i++) {
      const o = old[i], a = o.at * 3, b = (o.at + o.mesh.n) * 3, g = this.list[i];
      if (g.mesh === o.mesh) { g.x = x.slice(a, b); g.v = v.slice(a, b); continue; }
      const t = transfer(o.mesh, x.subarray(a, b), v.subarray(a, b), g.mesh); if (!t) return this.dress(items, this.tuck);
      g.x = t.x; g.v = t.v;
    }
    this.reload();
  }
  /** Cuts the same clothes from fewer, larger pieces when a frame takes longer than it lasts. Returns false when it cannot help. */
  lighten(ms) {
    if (this.phase !== 'live' || this.target || this.morph || this.refining || this.refined || !this.list.length || this.scale < .5 || this.cloth.grabs?.size) return false;
    this.scale = Math.max(.45, this.scale * clamp(13 / ms, .55, .85)); this.recut = true; this.alter(this.items); return true;
  }
  creased() { this.list.forEach((g, i) => { g.fabric = this.stuff(this.items[i]); this.surfaces[i].crease = g.fabric.crease || 0; }); }
  reload() { this.creased(); this.cloth.load(this.list).bind(this.body.rest, this.body.restNrm); this.wake(); this.version++; }

  /** Swaps the live mesh for one several times finer, or back, without losing the drape. */
  remesh(fine) {
    const C = this.cloth, old = this.list, x = C.x, v = C.v, h = this.h;
    if (fine) { this.live = { list: old, surfaces: this.surfaces, h, x: x.slice(), version: this.version }; this.h = clamp(h * Math.sqrt(C.n / DETAIL), .0075, h); this.list = this.fineCut ||= this.make(this.h); this.surfaces = this.fineSurf ||= this.list.map(g => new Surface(g.mesh)); }
    else { this.list = this.live.list; this.surfaces = this.live.surfaces; this.h = this.live.h; }
    const back = this.hidden && this.live.version; // nobody saw the fine cloth, so the cloth on screen goes on from where it was
    if (back) this.list.forEach(g => { g.x = this.live.x.slice(g.at * 3, (g.at + g.mesh.n) * 3); g.v = new Float64Array(g.mesh.n * 3); });
    else old.forEach((o, i) => { const a = o.at * 3, b = (o.at + o.mesh.n) * 3, t = transfer(o.mesh, x.subarray(a, b), v.subarray(a, b), this.list[i].mesh, true); this.list[i].x = t.x; this.list[i].v = t.v.fill(0); });
    this.refined = this.refining = false; this.reload(); if (back) this.version = back; this.hidden = fine; this.refining = fine; this.fineT = 0;
  }

  /** Reshapes the doll in place, then lets the clothes be re-cut round it. */
  reshape(s) {
    this.morph = { a: { ...(this.morph?.now || this.shape) }, b: s, t: 0 }; this.wake();
  }

  nextStage() {
    const L = this.stages[++this.stage]; this.stageT = 0;
    if (L === undefined) return false;
    const C = this.cloth; for (const g of this.list) if (g.layer === L && this.stage) C.clear(g, y => { const l = this.fit.loop(y); return [l.cx, l.cz]; });
    C.wear(g => g.layer <= L); return true;
  }

  place(P, snap) {
    const b = this.body; b.skin(this.lastM = this.rig.solve(P), b.pos, b.nrm); if (this.cloth.grabs) for (const g of this.cloth.grabs.values()) if (g.local) g.to = this.frame(g.local);
    this.cloth.moveBody(b.pos, b.nrm, snap); this.cloth.stride(this.lastM, snap);
    this.bodyVersion = (this.bodyVersion || 0) + 1;
  }

  /** Stands the pose on the floor (or the stool) unless it is airborne. */
  /** Brings the feet named in P.plant to one level: the longer leg bends, or a kneeling doll's foot reaches down. */
  plant(P, tmp, tn) {
    const b = this.body, F = this.cloth.foot, side = i => b.rest[i * 3] > 0 ? 'L' : 'R';
    for (let k = 0; k < 4; k++) {
      if (P.flex) this.rig.flex(P); const M = this.rig.solve(P), low = { L: 9, R: 9, body: 9 }; b.skin(M, tmp, tn);
      for (let i = 0; i < b.meta.bodyVerts; i++) { const y = tmp[i * 3 + 1], w = F[i] ? side(i) : 'body'; if (y < low[w]) low[w] = y; }
      if (this.shoes) for (const [j, s] of this.shoes.entries()) low['LR'[j]] = s.lowest(M);
      const floor = P.plant.length > 1 ? Math.max(low.L, low.R) : Math.min(low.body, low[P.plant === 'L' ? 'R' : 'L']); let off = 0;
      for (const s of P.plant) { const d = floor - low[s]; off = Math.max(off, Math.abs(d)); if (Math.abs(d) > 4e-4) this.rig.shift(P, 'leg', s, [0, d, 0]); }
      if (off < 4e-4) break;
    }
  }
  /** Hands rest on the body instead of sinking into it, with room for cloth in between, whatever the figure's build. */
  hands(P) {
    const b = this.body, N = b.meta.bodyVerts, tmp = this._tp ||= new Float32Array(b.n * 3), tn = this._tn ||= new Float32Array(b.n * 3);
    const L = this.palms ||= (() => { const L = { L: [], R: [], trunk: [] }; for (let i = 0; i < N; i++) { const n = b.meta.bones[b.a.skinIndex[i * 4]]; if (/^(finger|wrist)/.test(n)) { if (i % 3 === 0) L[n.slice(-1)].push(i); } else if (/leg|root|spine|pelvis/.test(n)) L.trunk.push(i); } return L; })();
    for (let r = 0; r < 24; r++) {
      let any = 0; b.skin(this.rig.solve(P), tmp, tn);
      for (const s of ['L', 'R']) {
        const H = L[s], c = [0, 0, 0]; for (const i of H) for (let k = 0; k < 3; k++) c[k] += tmp[i * 3 + k] / H.length;
        const near = L.trunk.filter(i => (tmp[i * 3] - c[0]) ** 2 + (tmp[i * 3 + 1] - c[1]) ** 2 + (tmp[i * 3 + 2] - c[2]) ** 2 < .04); if (!near.length) continue;
        let worst = 0; const D = [0, 0, 0];
        for (const i of H) {
          const x = tmp[i * 3], y = tmp[i * 3 + 1], z = tmp[i * 3 + 2]; let q = .01, j = -1; for (const v of near) { const o = v * 3, d = (x - tmp[o]) ** 2 + (y - tmp[o + 1]) ** 2 + (z - tmp[o + 2]) ** 2; if (d < q) { q = d; j = o; } } if (j < 0) continue;
          const h = CLEAR - (x - tmp[j]) * tn[j] - (y - tmp[j + 1]) * tn[j + 1] - (z - tmp[j + 2]) * tn[j + 2]; if (h <= 0) continue; worst = Math.max(worst, h); for (let k = 0; k < 3; k++) D[k] += tn[j + k] * h;
        }
        if (worst < .001) continue; any = 1; const l = Math.hypot(...D) || 1, m = Math.min(worst * .8, .03) / l; this.rig.shift(P, 'arm', s, D.map(d => d * m));
      }
      if (!any) break;
    }
    return P;
  }
  ground(P) { // the doll stands on its lowest point
    const b = this.body, tmp = this._tp ||= new Float32Array(b.n * 3), tn = this._tn ||= new Float32Array(b.n * 3), y0 = P.offset[1];
    P.offset[1] = 0; if (P.plant) this.plant(P, tmp, tn); if (P.flex) this.rig.flex(P); const M = this.rig.solve(P), F = this.cloth.foot; b.skin(M, tmp, tn); let lo = 9;
    for (let i = 0; i < b.meta.bodyVerts; i++) if (tmp[i * 3 + 1] < lo && !(this.shoes && F[i])) lo = tmp[i * 3 + 1];
    if (this.shoes) for (const s of this.shoes) lo = Math.min(lo, s.lowest(M));
    P.offset[1] = -lo + (P.free ? P.lift ??= Math.max(y0, 0) : 0);
    if (P.stool) { let s = 9; for (let i = 0; i < b.meta.bodyVerts; i++) if (b.a.skinIndex[i * 4] < 2 && tmp[i * 3 + 1] < s) s = tmp[i * 3 + 1]; this.rig.solve(P, M); this.stool = { x: M[3], z: M[11] - .03, y: s + P.offset[1] + .004, r: .17 }; } else this.stool = null;
    return P;
  }

  /** live: the pose is being dragged, so follow it instead of easing into it. */
  setPose(P, live) {
    this.motion = null; P = clonePose(P); this.ground(this.hands(P));
    this.want = P; if (this.phase === 'dress') return; if (live) { this.target = P; this.chase = true; this.wake(); } else this.go(P);
  }
  go(P, time) {
    this.chase = false;
    this.from = clonePose(this.pose); this.target = P; this.k = 0; this.cloth.stool = null;
    this.dur = time || clamp(this.apart(this.from, P) * 1.5, .05, 2.2); this.wake(); // no hand or foot may move faster than cloth contacts can follow
  }
  /** A frame of the motion. Gaits ride on a smoothed height, so the body glides over its steps instead of jerking to each contact. */
  step(t) {
    const m = this.motion, P = m.pose(this.rig, t); if (!m.beat) return this.ground(P);
    const N = 24, k = m.name + this.shoeType; if (this.ride?.k !== k) { let y = Array.from({ length: N }, (_, i) => this.ground(m.pose(this.rig, i / N * m.beat)).offset[1]); y = y.map((_, i) => Math.max(y[(i + N - 1) % N], y[i], y[(i + 1) % N])); for (let r = 0; r < 5; r++) y = y.map((q, i) => q / 2 + (y[(i + N - 1) % N] + y[(i + 1) % N]) / 4); this.ride = { k, y }; }
    const q = t / m.beat * N, i = Math.floor(q), { y } = this.ride; this.rig.flex(P); P.offset[1] = lerp(y[i % N], y[(i + 1) % N], q - i) + (m.bounce || 0) * Math.max(0, Math.cos((t / m.beat * 2 - .86) * 2 * Math.PI)); this.stool = null; return P;
  }
  /** Furthest any joint has to travel between two poses, in metres. */
  apart(a, b) { const A = this.rig.solve(a).slice(), B = this.rig.solve(b); let d = 0; for (let i = 0; i < this.body.nb; i++) d = Math.max(d, Math.hypot(A[i * 12 + 3] - B[i * 12 + 3], A[i * 12 + 7] - B[i * 12 + 7], A[i * 12 + 11] - B[i * 12 + 11])); return d; }
  setMotion(name) { this.motion = name ? MOTIONS[name] : null; this.mt = 0; this.want = this.want || this.ground(clonePose(BIND)); if (this.motion && this.phase !== 'dress') { this.stool = this.cloth.stool = null; this.go(this.step(0)); } this.wake(); }
  /** Losses inside the cloth; in wind the air itself does the damping. */
  drag() { return Math.hypot(...this.cloth.wind) ? .35 : 1.5; }
  setWind(w, gust) { this.cloth.wind = w; this.cloth.gust = gust ?? .5; this.wake(); }
  wake() { if (this.refining) return this.remesh(false); this.quiet = 0; this.cloth.damping = this.drag(); this.since = 0; }

  get idle() { return this.refined || this.quiet > 25 && (!this.detail || this.refined || !this.list.length); }

  jointPositions(M = this.lastM) {
    const o = {}; if (!M) return o; const { bi } = this.body;
    for (const j of JOINTS) { const i = bi[ANCHOR[j]] * 12; o[j] = [M[i + 3], M[i + 7], M[i + 11]]; } return o;
  }

  /** Foot matrices and how far the toes are raised, for drawing shoes. */
  feet(M = this.lastM) { const { bi } = this.body; return M && ['L', 'R'].map(s => { const f = bi['foot.' + s]; return { M: Array.from(M.subarray(f * 12, f * 12 + 12)), b: Shoe.raise(M, f, bi['toes.' + s]) }; }); }

  /** Head matrix, for carrying a hat. */
  head(M = this.lastM) { const h = this.body.bi.head * 12; return M && Array.from(M.subarray(h, h + 12)); }

  /** Pull handles live in the pelvis's frame, so they travel with the doll. */
  frame(p, inv) { const M = this.lastM, t = [M[3], M[7], M[11]]; return inv ? [0, 1, 2].map(k => M[k] * (p[0] - t[0]) + M[k + 4] * (p[1] - t[1]) + M[k + 8] * (p[2] - t[2])) : [0, 1, 2].map(k => M[k * 4] * p[0] + M[k * 4 + 1] * p[1] + M[k * 4 + 2] * p[2] + t[k]); }
  grab({ id, garment, at }) {
    this.wake(); const C = this.cloth, g = this.list[garment]; if (!g) return; let b = 1e9, c = -1;
    for (let i = g.at; i < g.at + g.mesh.n; i++) { if (!C.w[i]) continue; const d = (C.x[i * 3] - at[0]) ** 2 + (C.x[i * 3 + 1] - at[1]) ** 2 + (C.x[i * 3 + 2] - at[2]) ** 2; if (d < b) { b = d; c = i; } }
    if (c < 0) return; C.grab(id, c, Math.max(.035, this.h * 1.6)); C.grabs.get(id).local = this.frame(at, true);
  }
  pull({ id, to }) { this.wake(); const g = this.cloth.grabs?.get(id); if (g) { g.local = this.frame(to, true); g.to = to; } }
  drop(id) { id === undefined ? this.cloth.grabs?.clear() : this.cloth.grabs?.delete(id); this.wake(); }
  grabPoints() { const C = this.cloth, o = []; if (C.grabs) for (const [id, g] of C.grabs) { const c = g.c * 3; o.push([id, C.x[c], C.x[c + 1], C.x[c + 2]]); } return o; }

  shake() { const C = this.cloth; this.wake(); for (let i = 0; i < C.n * 3; i++) if (C.w[i / 3 | 0]) C.v[i] += (Math.random() - .5) * 1.1; }

  /**
   * One 60 Hz frame, or with twice set two frames' worth in one (span) when nothing moves too fast for it: as many substeps,
   * but contacts, body and surface only once. Returns false when nothing is moving any more.
   */
  tick() {
    const C = this.cloth; this.span = 1; if (this.frozen || this.idle) return false; if (this.refined) return false; this.ticks++; let parts = 1, span = this.span = this.twice && this.phase === 'live' && !this.target && !this.morph && !this.refining && !C.grabs?.size && (this.motion ? !this.motion.quick : Math.hypot(...C.wind)) ? 2 : 1;
    if (this.morph) {
      const m = this.morph; m.t = Math.min(1, m.t + 1 / 22); const s = {}; for (const k of ['sex', 'weight', 'muscle', 'legs', 'head']) s[k] = lerp(m.a[k] ?? (k === 'legs' || k === 'head' ? 1 : 0), m.b[k] ?? (k === 'legs' || k === 'head' ? 1 : 0), smooth(0, 1, m.t));
      m.now = s; this.body.shape(s); this.rig.refresh(); this.ground(this.pose); this.place(this.pose);
      if (m.t >= 1) { this.morph = null; this.setShape(m.b); if (this.want && this.phase !== 'dress') this.ground(this.want); this.recut = true; this.alter(this.items); }
    } else if (this.phase === 'dress') {
      this.stageT++; C.damping = this.stageT < 10 ? 60 : 6; C.reach = this.stageT < 10 ? .0018 : .003;
      if (this.stageT > (this.list.length ? 30 : 2) && !this.nextStage()) { this.phase = 'live'; C.reach = 0; C.wear(() => true); C.damping = this.drag(); if (this.motion) { this.mt = 0; this.go(this.step(0)); } else if (this.want) this.go(this.want); }
    } else if (this.target && this.chase) {
      const d = this.apart(this.pose, this.target), k = Math.min(1, 1.3 * DT / Math.max(d, 1e-6), .35 + .02 / Math.max(d, .02)); this.pose = blend(this.pose, this.target, k); this.place(this.pose); if (k >= 1 || d < 5e-4) { this.target = null; this.chase = false; } this.since = 0;
    } else if (this.target) {
      this.k = Math.min(1, this.k + DT / this.dur); this.pose = blend(this.from, this.target, smooth(0, 1, this.k)); this.place(this.pose);
      if (this.k > .55 && this.stool && !C.stool) C.stool = this.stool;
      if (this.k >= 1) { this.pose = clonePose(this.target); this.target = null; }
      this.since = 0;
    } else if (this.motion) {
      // a hand may cross 7.5 cm between two looks at its contacts, 5 cm when silk or chiffon could slip past it; a faster one, as in a quick twirl, gets the frame in parts
      const airy = this.list.some(g => g.fabric.density < .1); let dt = DT * (this.pace || 1) * span, next = this.step(this.mt + dt), far = this.apart(this.pose, next); if (span > 1 && far > (airy ? .05 : .1)) { span = this.span = 1; dt /= 2; next = this.step(this.mt + dt); far = this.apart(this.pose, next); }
      parts = span < 2 && far > (airy ? .05 : .075) ? clamp(Math.ceil(far / .045), 2, 3) : 1;
      for (let i = 1; i <= parts; i++) { this.mt += dt / parts; this.place(this.pose = parts > 1 ? this.step(this.mt) : next); if (i < parts) C.step(DT / parts, Math.ceil(8 / parts) + 1); } this.since = 0;
    }
    this.since++;
    C.threads = this.refining ? 20 : 80; // the hidden stage has only 1.4 s: at 80 the small folds are held back before they form
    if (this.refining) { C.damping = 7; C.cool = 1 - smooth(50, 85, this.fineT); C.step(DT, 26); if (++this.fineT > 85) { this.refined = true; this.hidden = false; } return true; }
    const calm = !this.motion && !Math.hypot(...C.wind) && this.phase === 'live' && !this.target;
    C.cool = calm ? Math.min(1 - smooth(80, 170, this.since), 1 - smooth(0, 25, this.quiet)) : 1; if (calm) C.damping = lerp(1.5, 9, smooth(50, 170, this.since));
    parts > 1 ? C.step(DT / parts, Math.ceil(8 / parts) + 1) : C.step(DT * span, (this.quality === 'fine' ? 12 : 8) * span, span);
    if (this.quiet > 25 && this.detail && !this.refined && this.list.length && calm) { this.remesh(true); return true; }
    if (calm && (C.speed < .012 && this.since > 40 || this.since > 260 || !C.n)) this.quiet++; else if (this.quiet && !calm) this.quiet = 0;
    return true;
  }

  /**
   * What is drawn: the last three frames, weighted 1 2 1, for skin and cloth alike. A point that jumps back and forth
   * from frame to frame stands still, and the picture runs one frame behind. x, body and M hold the result.
   */
  steadied() {
    const C = this.cloth, b = this.body, T = this.trail; if (T && T.v === this.version && T.at === this.ticks) return T;
    const now = { x: C.x.slice(), pos: b.pos.slice(), nrm: b.nrm.slice(), M: this.lastM?.slice() }, fresh = !T || T.v !== this.version;
    const P = T ? T.list : [now, now], [p, q] = P, mix = (k, F) => { const A = p[k], B = q[k], D = now[k], o = new F(D.length); for (let i = 0; i < o.length; i++) o[i] = (A[i] + 2 * B[i] + D[i]) / 4; return o; };
    const x = fresh || p.x.length !== now.x.length || q.x.length !== now.x.length ? now.x : mix('x', Float64Array);
    // new cloth has no past, so the body skips to the same moment
    return this.trail = { v: this.version, at: this.ticks, list: fresh ? [now, now] : [q, now], x, pos: x === now.x ? now.pos : mix('pos', Float32Array), nrm: x === now.x ? now.nrm : mix('nrm', Float32Array), M: x === now.x ? now.M : q.M };
  }

  render() {
    const seen = this.steadied(); let n = 0; for (const s of this.surfaces) { s.at = n; n += s.count; }
    if (!this.out || this.out.n !== n) this.out = { n, pos: new Float32Array(n * 3), nrm: new Float32Array(n * 3), str: new Float32Array(n) };
    const C = this.cloth, r = C.ease(.15), st = this.cloth.n ? this.cloth.strain(this.sk && this.sk.length === this.cloth.n ? this.sk : this.sk = new Float32Array(this.cloth.n)) : null;
    const cover = this.cloth.n ? this.cloth.covered() : null, sunk = this.cloth.n ? this.cloth.tucked() : null, skin = this.cloth.n ? this.cloth.beneath(seen.pos, seen.nrm) : null;
    const feet = this.shoes && this.feet(seen.M)?.map((f, i) => ({ S: this.shoes[i], ...f }));
    this.surfaces.forEach((s, i) => s.update(seen.x, this.list[i].at, st, cover, sunk, this.out.pos, this.out.nrm, this.out.str, s.at, r, skin, feet)); C.drawn = C.frames;
    this.out.body = seen; return this.out;
  }
  worn(i) { return this.phase !== 'dress' || this.list[i].layer <= this.stages[Math.min(this.stage, this.stages.length - 1)]; }
}
