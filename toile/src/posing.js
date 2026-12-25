import { qmul, qinv, qrot, qpow, euler, qaxis, norm, orth, cross, dot, len, sub, add, mul, clamp, qid } from './math.js?v=2623d9f640';
import { clonePose } from './pose.js?v=2623d9f640';

/** Draggable joints: what to call them and which turn sliders they get. */
export const GRIPS = {
  head: ['Head', 'head'], chest: ['Chest', 'chest'], pelvis: ['Hips', 'pelvis'],
  handL: ['Left hand', 'handL'], handR: ['Right hand', 'handR'], foreL: ['Left elbow', 'armL'], foreR: ['Right elbow', 'armR'],
  footL: ['Left foot', 'footL'], footR: ['Right foot', 'footR'], shinL: ['Left knee', 'thighL'], shinR: ['Right knee', 'thighR'],
};
const between = (a, b) => { const c = cross(a, b), l = len(c); return l < 1e-6 ? qid() : qaxis(mul(c, 1 / l), Math.atan2(l, dot(a, b))); };

/** Direct posing: drag a joint, and the limb behind it follows. */
export class Posing {
  constructor(rig) { this.rig = rig; }
  begin(P) { this.P0 = clonePose(P); this.M = this.rig.solve(this.P0).slice(); this.Q = this.rig.q.slice(); }
  at(bone, M = this.M) { const o = this.rig.body.bi[bone] * 12; return [M[o + 3], M[o + 7], M[o + 11]]; }
  spin(bone) { return this.Q[this.rig.body.bi[bone]]; }

  /** Bends one arm or leg so its end reaches T; pole: which way elbow or knee points. */
  reach(P, s, kind, T, pole) {
    const arm = kind === 'arm', [r, m, e] = (arm ? ['upperarm01', 'lowerarm01', 'wrist'] : ['upperleg01', 'lowerleg01', 'foot']).map(b => `${b}.${s}`), M = this.rig.solve(P).slice(), Q = this.rig.q.slice(), bi = this.rig.body.bi;
    const S = this.at(r, M), E = this.at(m, M), W = this.at(e, M), a = len(sub(E, S)), b = len(sub(W, E)), v = sub(T, S), d = clamp(len(v), Math.abs(a - b) + .02, (a + b) * .9995), u = norm(v);
    let n = pole || sub(E, S); n = sub(n, mul(u, dot(n, u))); if (len(n) < .004) { n = qrot(Q[bi[r]], [0, 0, arm ? -1 : 1]); n = sub(n, mul(u, dot(n, u))); } n = norm(n);
    const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x)), K = add(add(S, mul(u, x)), mul(n, h)), end = add(S, mul(u, d)), par = qinv(Q[arm ? bi['clavicle.' + s] : bi.root]), foot = Q[bi['foot.' + s]];
    const [up, lo] = this.rig.limb(s, arm ? 'arm' : 'leg', qrot(par, sub(K, S)), qrot(par, sub(end, K))); P.q[(arm ? 'arm' : 'thigh') + s] = up; P.q[(arm ? 'fore' : 'shin') + s] = lo;
    if (!arm) { this.rig.solve(P); P.q['foot' + s] = qmul(qinv(this.rig.q[bi['lowerleg02.' + s]]), foot); } // the sole keeps its angle to the floor
    return P;
  }

  /** New pose with the grip at T, starting from the pose given to begin(). */
  move(grip, T) {
    const P = clonePose(this.P0), s = grip.at(-1), kind = grip.slice(0, -1), bi = this.rig.body.bi; P.flex = true;
    if (kind === 'hand') return this.reach(P, s, 'arm', T); if (kind === 'foot') return this.reach(P, s, 'leg', T);
    if (kind === 'fore' || kind === 'shin') { const arm = kind === 'fore', S = this.at((arm ? 'upperarm01.' : 'upperleg01.') + s); return this.reach(P, s, arm ? 'arm' : 'leg', this.at((arm ? 'wrist.' : 'foot.') + s), sub(T, S)); }
    if (grip === 'pelvis') { const d = sub(T, this.at('root')), f = ['L', 'R'].map(k => this.at('foot.' + k)); P.offset = add(P.offset, d); this.reach(P, 'L', 'leg', f[0]); return this.reach(P, 'R', 'leg', f[1]); }
    // head and chest turn towards the pointer
    const head = grip === 'head', base = this.at(head ? 'neck01' : 'spine05'), tip = this.at(head ? 'head' : 'neck01'), top = head ? add(tip, mul(norm(sub(tip, base)), .1)) : tip, par = this.spin(head ? 'spine01' : 'root'), r = between(norm(sub(top, base)), norm(sub(T, base))), local = qmul(qmul(qinv(par), r), par);
    if (head) { P.q.neck = qmul(qpow(local, .5), P.q.neck || qid()); P.q.head = qmul(qpow(local, .5), P.q.head || qid()); } else { P.q.waist = qmul(qpow(local, .55), P.q.waist || qid()); P.q.chest = qmul(qpow(local, .45), P.q.chest || qid()); }
    return P;
  }

  /** Turns a joint by [bend, turn, tilt] degrees on top of the pose given to begin(). */
  turn(key, [x, y, z]) {
    const P = clonePose(this.P0), s = key.at(-1), m = s === 'R' ? -1 : 1, q = P.q[key] || qid();
    if (key.startsWith('hand')) P.q[key] = qmul(this.rig.handTurn(s, [x, y, z]), q); else P.q[key] = qmul(q, euler(x, y * (/[LR]$/.test(key) ? m : 1), z * (/[LR]$/.test(key) ? m : 1)));
    if (key.startsWith('foot')) P.flex = true; return P;
  }
  mirror(P) {
    const o = clonePose(P), f = q => q && [q[0], -q[1], -q[2], q[3]]; for (const k in P.q) { const m = /[LR]$/.test(k) ? k.slice(0, -1) + (k.endsWith('L') ? 'R' : 'L') : k; o.q[m] = f(P.q[k]); }
    o.offset = [-P.offset[0], P.offset[1], P.offset[2]]; o.curlL = P.curlR; o.curlR = P.curlL; return o;
  }
}
