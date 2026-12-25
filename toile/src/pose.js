import { qid, qaxis, qnorm, qmul, qinv, qrot, qpow, slerp, euler, swingTwist, qframe, orth, norm, cross, dot, len, sub, add, mul, mix, clamp, smooth, lerp } from './math.js?v=85b4f3ad2e';

export const JOINTS = ['pelvis', 'waist', 'chest', 'neck', 'head',
  ...['L', 'R'].flatMap(s => ['clav', 'arm', 'fore', 'hand', 'thigh', 'shin', 'foot', 'toe'].map(j => j + s))];

/** The joint each handle sits on. */
export const ANCHOR = { pelvis: 'root', waist: 'spine04', chest: 'spine02', neck: 'neck01', head: 'head',
  ...Object.fromEntries(['L', 'R'].flatMap(s => [['clav', 'clavicle'], ['arm', 'upperarm01'], ['fore', 'lowerarm01'], ['hand', 'wrist'],
    ['thigh', 'upperleg01'], ['shin', 'lowerleg01'], ['foot', 'foot'], ['toe', 'toes']].map(([j, b]) => [j + s, `${b}.${s}`]))) };

export class Rig {
  constructor(body) { this.body = body; this.refresh(); }

  refresh() {
    this.part = Math.max(0, -this.body.spread - .01) / .5; // narrower shoulders bring the hands nearer the hips: hanging arms open by this slope
    const J = n => this.body.joint(n), dir = (a, b) => norm(sub(J(b), J(a)));
    this.ax = {};
    for (const s of ['L', 'R']) {
      const a = dir(`upperarm01.${s}`, `lowerarm01.${s}`), b = dir(`lowerarm01.${s}`, `wrist.${s}`);
      const t = dir(`upperleg01.${s}`, `lowerleg01.${s}`), k = dir(`lowerleg01.${s}`, `foot.${s}`);
      const palm = norm(cross(sub(J(`finger2-1.${s}`), J(`wrist.${s}`)), sub(J(`finger5-1.${s}`), J(`wrist.${s}`))));
      this.ax[s] = { arm: a, fore: b, elbow: norm(cross(a, b)), thigh: t, shin: k, knee: orth([1, 0, 0], norm(add(t, k))), palm: s === 'L' ? mul(palm, -1) : palm };
    }
  }

  /**
   * Fingers for a grip from 0 (open) to 1 (fist). The body is modelled with fingers spread, so
   * they gather towards the middle one, and the outer ones close further, as in a resting hand.
   */
  hand(s, grip, L) {
    const J = (f, k) => this.body.joint(`finger${f}-${k}.${s}`), dir = f => norm(sub(J(f, 2), J(f, 1))), { palm, fore } = this.ax[s];
    const mid = dir(3), along = orth(mid, palm), thumbward = mul(cross(along, palm), s === 'L' ? -1 : 1), fist = smooth(.45, .9, grip), close = smooth(.02, .3, grip); grip **= 1.7;
    for (let f = 2; f <= 5; f++) {
      const d = dir(f), flat = orth(d, palm), away = Math.asin(clamp(dot(cross(flat, along), palm), -1, 1)), bend = norm(cross(d, palm)), more = lerp([.78, .95, 1.12, 1.28][f - 2], 1, fist);
      L(`finger${f}-1.${s}`, qmul(qaxis(palm, away * lerp(.45, .88, close)), qaxis(bend, more * lerp(.05, 1.3, grip))));
      L(`finger${f}-2.${s}`, qaxis(bend, more * lerp(.08, 1.75, grip))); L(`finger${f}-3.${s}`, qaxis(bend, more * lerp(.05, .95, grip)));
    }
    // the thumb lies beside the index finger, and folds over the fingers in a fist
    const d = dir(1), rest = norm(add(mul(along, .8), add(mul(palm, lerp(.36, .72, fist)), mul(thumbward, lerp(lerp(.7, .4, close), .1, fist))))), n = norm(cross(d, rest)), turn = Math.acos(clamp(dot(d, rest), -1, 1)), fold = norm(cross(d, add(mul(along, 1 - fist * .6), mul(thumbward, -.25 - fist))));
    L(`finger1-1.${s}`, qaxis(n, turn * lerp(.35, .9, close))); L(`finger1-2.${s}`, qaxis(fold, lerp(.05, .55, grip))); L(`finger1-3.${s}`, qaxis(fold, lerp(.08, .9, grip)));
  }

  /** Two hinged segments aimed along a and b, in the parent joint's frame. */
  limb(s, kind, a, b) {
    const x = this.ax[s], [a0, b0, n0] = kind === 'arm' ? [x.arm, x.fore, x.elbow] : [x.thigh, x.shin, x.knee];
    a = norm(a); b = norm(b);
    let n = cross(a, b);
    const straight = qframe(a0, orth(cross(a0, a), a0), a, orth(cross(a0, a), a));
    const rest = len(cross(a0, a)) > 1e-4 ? qrot(straight, n0) : n0;
    const bend = len(n);
    n = bend < .02 ? orth(rest, a) : norm(n);
    if (bend < .25 && dot(n, rest) > 0) n = orth(mix(rest, n, smooth(.02, .25, bend)), a);
    const up = qframe(a0, orth(n0, a0), a, orth(n, a)), lo = qframe(b0, orth(n0, b0), b, orth(n, b));
    return [up, qmul(qinv(up), lo)];
  }

  /** Bone matrices (row-major 3x4: rotation, joint position) for a pose. */
  solve(P, M = new Float32Array(this.body.nb * 12)) {
    const { bones, parents } = this.body.meta, q = [], j = this.body.joints, local = {};
    const L = (b, r) => { local[b] = r; }, g = k => P.q[k] || qid();
    L('root', g('pelvis'));
    const w = qpow(g('waist'), 1 / 3), c = qpow(g('chest'), 1 / 2), n = qpow(g('neck'), 1 / 3);
    L('spine05', w); L('spine04', w); L('spine03', w); L('spine02', c); L('spine01', c);
    L('neck01', n); L('neck02', n); L('neck03', n); L('head', g('head'));
    for (const s of ['L', 'R']) {
      const ax = this.ax[s];
      let [sw, tw] = swingTwist(g('arm' + s), ax.arm);
      L('clavicle.' + s, g('clav' + s));
      L('upperarm01.' + s, qmul(sw, qpow(tw, .35))); L('upperarm02.' + s, qpow(tw, .65));
      L('lowerarm01.' + s, g('fore' + s));
      const h = g('hand' + s); [, tw] = swingTwist(h, ax.fore);
      const half = qpow(tw, .6);
      L('lowerarm02.' + s, half); L('wrist.' + s, qmul(qinv(half), h));
      [sw, tw] = swingTwist(g('thigh' + s), ax.thigh);
      L('upperleg01.' + s, qmul(sw, qpow(tw, .4))); L('upperleg02.' + s, qpow(tw, .6));
      L('lowerleg01.' + s, g('shin' + s)); L('foot.' + s, g('foot' + s)); L('toes.' + s, g('toe' + s));
      this.hand(s, P['curl' + s] ?? .25, L);
    }
    for (let i = 0; i < bones.length; i++) {
      const p = parents[i], r = local[bones[i]] || qid(), o = i * 12;
      let x, y, z;
      if (p < 0) { q[i] = r; const off = P.offset || [0, 0, 0]; x = j[0] + off[0]; y = j[1] + off[1]; z = j[2] + off[2]; }
      else {
        q[i] = qmul(q[p], r);
        const d = qrot(q[p], [j[i * 3] - j[p * 3], j[i * 3 + 1] - j[p * 3 + 1], j[i * 3 + 2] - j[p * 3 + 2]]), k = p * 12;
        x = M[k + 3] + d[0]; y = M[k + 7] + d[1]; z = M[k + 11] + d[2];
      }
      const [a, b, c2, d2] = q[i];
      M[o] = 1 - 2 * (b * b + c2 * c2); M[o + 1] = 2 * (a * b - c2 * d2); M[o + 2] = 2 * (a * c2 + b * d2); M[o + 3] = x;
      M[o + 4] = 2 * (a * b + c2 * d2); M[o + 5] = 1 - 2 * (a * a + c2 * c2); M[o + 6] = 2 * (b * c2 - a * d2); M[o + 7] = y;
      M[o + 8] = 2 * (a * c2 - b * d2); M[o + 9] = 2 * (b * c2 + a * d2); M[o + 10] = 1 - 2 * (a * a + b * b); M[o + 11] = z;
    }
    this.q = q;
    return M;
  }

  /**
   * Expands an authored pose. Limb directions are in the torso's (arms) or
   * pelvis's (legs) frame: +x is outwards, +y up, +z forward. With p.level the legs
   * are aimed in the doll's own frame instead, however the pelvis tips or turns.
   */
  build(p) {
    const q = {}, e = a => a ? euler(...a) : qid(), hip = p.level ? qinv(e(p.pelvis)) : qid();
    for (const k of ['pelvis', 'waist', 'chest', 'neck', 'head']) q[k] = e(p[k]);
    for (const [s, m] of [['L', 1], ['R', -1]]) {
      const flip = d => [d[0] * m, d[1], d[2]], arm = p['arm' + s] || p.arm, leg = p['leg' + s] || p.leg;
      if (arm) {
        const open = d => { d = norm(d); return norm([d[0] + this.part * smooth(-.3, -.8, d[1]), d[1], d[2]]); }, up = open(arm[0]), lift = smooth(-.35, .95, up[1]);
        q['clav' + s] = euler(0, m * -10 * clamp(up[2], -1, 1) * (1 - lift), m * 24 * lift);
        const inv = qinv(q['clav' + s]);
        [q['arm' + s], q['fore' + s]] = this.limb(s, 'arm', qrot(inv, flip(up)), qrot(inv, flip(open(arm[1]))));
      }
      if (leg) [q['thigh' + s], q['shin' + s]] = this.limb(s, 'leg', qrot(hip, flip(leg[0])), qrot(hip, flip(leg[1])));
      q['hand' + s] = this.handTurn(s, p['hand' + s] || p.hand || [0, 0, 0]);
      const f = p['foot' + s] || p.foot || [0, 0, 0];
      q['foot' + s] = euler(f[0], m * f[1], m * f[2]);
      q['toe' + s] = euler((p['toe' + s] ?? 0), 0, 0);
    }
    return { q, offset: p.offset?.slice() || [0, 0, 0], curlL: p.curlL ?? p.curl ?? .3, curlR: p.curlR ?? p.curl ?? .3, free: !!p.free, stool: p.stool || 0, plant: p.plant || '', flex: true };
  }

  /** Moves one ankle or wrist by d, in metres, by bending or straightening that limb; the foot or hand keeps its angle. */
  shift(P, limb, s, d) {
    const M = this.solve(P), Q = this.q, { bi, meta } = this.body, at = n => { const i = bi[n + '.' + s] * 12; return [M[i + 3], M[i + 7], M[i + 11]]; };
    const [j0, j1, j2, k0, k1, k2, back] = limb === 'leg' ? ['upperleg01', 'lowerleg01', 'foot', 'thigh', 'shin', 'foot', .002] : ['upperarm01', 'lowerarm01', 'wrist', 'arm', 'fore', 'hand', -.002];
    const H = at(j0), K = at(j1), A = at(j2), a = len(sub(K, H)), b = len(sub(A, K)), to = add(A, d), u = norm(sub(to, H)), D = clamp(len(sub(to, H)), Math.abs(a - b) + .01, (a + b) * .9995);
    const hip = Q[meta.parents[bi[j0 + '.' + s]]], out = orth(add(sub(K, H), qrot(hip, [0, 0, back])), u), x = (a * a - b * b + D * D) / (2 * D), knee = add(H, add(mul(u, x), mul(out, Math.sqrt(Math.max(0, a * a - x * x))))), end = add(H, mul(u, D));
    const arc = (p, q) => { p = norm(p); q = norm(q); return qnorm([...cross(p, q), 1 + dot(p, q)]); };
    const r1 = arc(sub(K, H), sub(knee, H)), r2 = arc(qrot(r1, sub(A, K)), sub(end, knee)), up = qmul(hip, P.q[k0 + s]), low = qmul(up, P.q[k1 + s]), tip = qmul(low, P.q[k2 + s]), T = qmul(r1, up), S = qmul(r2, qmul(r1, low));
    P.q[k0 + s] = qmul(qinv(hip), T); P.q[k1 + s] = qmul(qinv(T), S); P.q[k2 + s] = qmul(qinv(S), tip);
  }

  /** Toes stay flat on the floor while the heel comes up. */
  flex(P) {
    const M = this.solve(P), { bi } = this.body, y = s => M[bi['toes.' + s] * 12 + 7], lo = Math.min(y('L'), y('R'));
    for (const s of ['L', 'R']) { const f = M[bi['foot.' + s] * 12 + 6], heel = Math.asin(clamp(-f, -1, 1)) / Math.PI * 180; P.q['toe' + s] = euler(-clamp(heel, 0, 48) * smooth(.09, .01, y(s) - lo) - 4 * smooth(.02, .1, y(s) - lo), 0, 0); }
    return P;
  }

  /** [flex towards palm, turn about the forearm, tilt to thumb side], degrees. */
  handTurn(s, [flex, turn, tilt]) {
    const x = this.ax[s], m = s === 'L' ? 1 : -1, side = orth(cross(x.fore, x.palm), x.fore), D = Math.PI / 180;
    return qmul(qaxis(x.fore, m * turn * D), qmul(qaxis(side, flex * D), qaxis(x.palm, m * tilt * D)));
  }
}


export function blend(A, B, t) {
  const q = {};
  for (const k of JOINTS) q[k] = slerp(A.q[k] || qid(), B.q[k] || qid(), t);
  return { q, offset: mix(A.offset, B.offset, t), curlL: lerp(A.curlL, B.curlL, t), curlR: lerp(A.curlR, B.curlR, t), free: B.free, stool: B.stool, flex: false };
}
export const clonePose = P => JSON.parse(JSON.stringify(P));
