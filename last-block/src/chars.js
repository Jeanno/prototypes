// People, alive and dead: which clips play, where the feet stand, what the hands hold, what is worn.
// Body space: +z forward, y up, the right hand on -x. A turn by a about y takes +z towards +x.
import * as THREE from 'three';
import { bodies, load, Crowd } from './skin.js';
import * as A from './anim.js';
import { wornMesh, ITEMS } from './items.js';
import { ground, H } from './world.js';
import { CAST, HORDE, CLIPS, MIRRORED } from './cast.js';
import { seat, straps, fitted, skull } from './outfit.js';
import { Characters as Old, zombieLook as oldLook } from './oldzombies.js';

const { N, S: LEN, PELVIS, SPINE, CHEST, NECK, HEAD, CLAV, ARM, FORE, HAND, THIGH, CALF, FOOT, TOE, PARENT, clips, mul, rot } = A, PI = Math.PI;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t), ramp = (a, b, x) => ease(clamp((x - a) / (b - a), 0, 1)), wrap = a => a - Math.round(a / (2 * PI)) * 2 * PI, damp = (r, dt) => 1 - Math.exp(-r * dt);
const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const V3 = () => new Float32Array(3), Q4 = () => new Float32Array(4);

// ---------- the cast ----------
export const SURVIVORS = CAST.map(({ name, note }) => ({ name, note })), TOPS = [], BOTTOMS = [];
export const survivorLook = (i = 0) => { const c = CAST[((i | 0) % CAST.length + CAST.length) % CAST.length]; load(c.body); return Object.assign(Object.create(c), { seed: 0.5, wide: 1, fat: 1 }); };
export const mateLook = i => survivorLook(i);
const SIZE = { runner: [0.92, 1], brute: [1.12, 1.35], bloater: [1, 1.65], riot: [1.06, 1], screamer: [0.88, 1] }; // what the hit tests go by; the bodies have their own build
const OLD = !HORDE.walker; // the dead keep their old bodies until the new ones are ready
export function zombieLook(type) { if (OLD) return oldLook(type); const [wide, fat] = SIZE[type] || [1, 1]; return { type, seed: Math.random(), wide, fat }; }
const FIRST = [CAST[0].body, OLD ? CAST[0].body : HORDE.walker[0].body];
await Promise.all([A.loadClips(CLIPS), ...FIRST.map(load)]);
for (const k of MIRRORED) clips[k + '~'] = A.mirror(clips[k]);
export const playerLook = survivorLook(0), ready = Promise.allSettled([...new Set(Object.values(HORDE).flat().map(c => c.body))].map(load));

// ---------- rotations in flat arrays ----------
const qy = (o, a) => { o[0] = o[2] = 0; o[1] = Math.sin(a / 2); o[3] = Math.cos(a / 2); return o; };
const qa = (o, x, y, z, a) => { const s = Math.sin(a / 2); o[0] = x * s; o[1] = y * s; o[2] = z * s; o[3] = Math.cos(a / 2); return o; };
const qe = (o, x, y, z) => { const a = Math.cos(x / 2), b = Math.sin(x / 2), c = Math.cos(y / 2), d = Math.sin(y / 2), e = Math.cos(z / 2), f = Math.sin(z / 2); o[0] = b * c * e + a * d * f; o[1] = a * d * e - b * c * f; o[2] = a * c * f - b * d * e; o[3] = a * c * e + b * d * f; return o; }; // y, then x, then z
const conj = (o, a, j) => { o[0] = -a[j]; o[1] = -a[j + 1]; o[2] = -a[j + 2]; o[3] = a[j + 3]; return o; };
const nl = (o, i, a, j, b, k, t) => { const s = a[j] * b[k] + a[j + 1] * b[k + 1] + a[j + 2] * b[k + 2] + a[j + 3] * b[k + 3] < 0 ? -t : t, u = 1 - t, x = a[j] * u + b[k] * s, y = a[j + 1] * u + b[k + 1] * s, z = a[j + 2] * u + b[k + 2] * s, w = a[j + 3] * u + b[k + 3] * s, l = 1 / (Math.sqrt(x * x + y * y + z * z + w * w) || 1); o[i] = x * l; o[i + 1] = y * l; o[i + 2] = z * l; o[i + 3] = w * l; };
function basis(o, i, a, b, c, d, e, f, g, h, k) { // columns X = abc, Y = def, Z = ghk
  const t = a + e + k; let x, y, z, w; if (t > 0) { const s = Math.sqrt(t + 1) * 2; w = s / 4; x = (f - h) / s; y = (g - c) / s; z = (b - d) / s; } else if (a > e && a > k) { const s = Math.sqrt(1 + a - e - k) * 2; w = (f - h) / s; x = s / 4; y = (d + b) / s; z = (g + c) / s; } else if (e > k) { const s = Math.sqrt(1 + e - a - k) * 2; w = (g - c) / s; x = (d + b) / s; y = s / 4; z = (h + f) / s; } else { const s = Math.sqrt(1 + k - a - e) * 2; w = (b - d) / s; x = (g + c) / s; y = (h + f) / s; z = s / 4; }
  o[i] = x; o[i + 1] = y; o[i + 2] = z; o[i + 3] = w;
}
const len3 = v => Math.hypot(v[0], v[1], v[2]), unit = v => { const l = len3(v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, cross = (a, c) => [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]];
// A hand, by the side its thumb is on and the way its knuckles point.
const handed = (thumb, fwd) => { const f = unit(fwd), c = thumb[0] * f[0] + thumb[1] * f[1] + thumb[2] * f[2], t = unit(thumb.map((v, i) => v - f[i] * c)), q = Q4(); basis(q, 0, ...cross(t, f), ...t, ...f); return q; };

// ---------- one body: lengths and landmarks, from its bind pose ----------
function fit(b) {
  if (b.fit) return b.fit; const B = b.bind, p = i => [B[i * 7], B[i * 7 + 1], B[i * 7 + 2]], sub = (a, c) => a.map((v, i) => v - c[i]), d = (i, j) => len3(sub(p(i), p(j))), k = b.hip / 0.895;
  const into = (i, v) => { const o = V3(); rot(o, 0, conj(Q4(), B, i * 7 + 3), 0, ...v); return o; };
  const f = b.fit = { k, legs: [d(THIGH[0], CALF[0]), d(CALF[0], FOOT[0])], arms: [d(ARM[0], FORE[0]), d(FORE[0], HAND[0])], side: Math.abs(p(THIGH[0])[0]), ahead: into(CHEST, [0, 0, 1]) };
  f.arm = (f.arms[0] + f.arms[1]) / 0.55; f.heel = FOOT.map(i => into(i, [0, -p(i)[1], -0.055 * k])); f.ball = FOOT.map((i, j) => into(i, [p(TOE[j])[0] - p(i)[0], -p(i)[1], p(TOE[j])[2] - p(i)[2]]));
  if (b.n > N) f.hand = HAND.map((h, s) => { const at = N + s * 15, fwd = unit(sub(p(at + 6), p(h))), t = sub(p(at + 3), p(at + 12)), palm = unit(s ? cross(t, fwd) : cross(fwd, t)), thumb = s ? cross(fwd, palm) : cross(palm, fwd), l = d(at + 6, h), q = Q4(); mul(q, 0, conj(Q4(), B, h * 7 + 3), 0, handed(thumb, fwd), 0); return { k: conj(Q4(), q, 0), grip: into(h, fwd.map((v, i) => v * l * 0.95 + palm[i] * 0.032)) }; });
  return f;
}

// ---------- the skeleton of whoever is being drawn ----------
const rig = new A.Rig(), R = rig.r, P = rig.p, p0 = A.pose(), p1 = A.pose(), p2 = A.pose(), G = new Float32Array(N * 4), GP = new Float32Array(N * 3), M = new Float32Array(12);
const q0 = Q4(), q1 = Q4(), q2 = Q4(), q3 = Q4(), q4 = Q4(), v0 = V3(), v1 = V3(), v2 = V3(), wp = V3(), wq = Q4(), cp = V3(), cq = Q4(), hp = V3(), hq = Q4();
const UPPER = Array.from({ length: N }, (_, i) => i < 14 ? i ? 1 : 0.5 : 0), ARMS = UPPER.map((v, i) => i >= 6 ? v : 0), TRUNK = UPPER.map((v, i) => i ? v : 0), BLOW = UPPER.map((v, i) => i === 0 ? 0.3 : i < 6 ? 0.62 : v);
const joint = (b, i) => { const a = PARENT[i]; rot(v0, 0, R, a * 4, b.off[i * 3], b.off[i * 3 + 1], b.off[i * 3 + 2]); for (let n = 0; n < 3; n++) P[i * 3 + n] = P[a * 3 + n] + v0[n]; }; // puts a joint where its parent has it
function local(b, o) { for (let n = 0; n < 3; n++) o[n] = P[n] / b.hip; for (let n = 0; n < 4; n++) o[3 + n] = R[n]; for (let i = 1; i < N; i++) { conj(q4, R, PARENT[i] * 4); mul(o, 3 + i * 4, q4, 0, R, i * 4); } return o; }
// Two bones from their root towards t, bent towards k. The end comes to t, or as near as it can.
function reach(i, j, end, l1, l2, tx, ty, tz, kx, ky, kz) {
  const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let X = tx - x, Y = ty - y, Z = tz - z, d = Math.sqrt(X * X + Y * Y + Z * Z) || 1e-4; X /= d; Y /= d; Z /= d; d = clamp(d, Math.abs(l1 - l2) + 0.03, (l1 + l2) * 0.9985);
  let c = kx * X + ky * Y + kz * Z; kx -= X * c; ky -= Y * c; kz -= Z * c; c = 1 / (Math.sqrt(kx * kx + ky * ky + kz * kz) || 1e-4); kx *= c; ky *= c; kz *= c;
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)), zx = Y * kz - Z * ky, zy = Z * kx - X * kz, zz = X * ky - Y * kx;
  let ux = (X * a + kx * h) / l1, uy = (Y * a + ky * h) / l1, uz = (Z * a + kz * h) / l1; basis(R, i * 4, ux, uy, uz, zy * uz - zz * uy, zz * ux - zx * uz, zx * uy - zy * ux, zx, zy, zz); P[j * 3] = x + ux * l1; P[j * 3 + 1] = y + uy * l1; P[j * 3 + 2] = z + uz * l1;
  ux = (X * (d - a) - kx * h) / l2; uy = (Y * (d - a) - ky * h) / l2; uz = (Z * (d - a) - kz * h) / l2; basis(R, j * 4, ux, uy, uz, zy * uz - zz * uy, zz * ux - zx * uz, zx * uy - zy * ux, zx, zy, zz); P[end * 3] = x + X * d; P[end * 3 + 1] = y + Y * d; P[end * 3 + 2] = z + Z * d;
}

// ---------- the clips that play now and how much of each ----------
const cl = [], cw = []; let nc = 0;
const put = (c, w) => { if (w > 0.004 && c) { cl[nc] = c; cw[nc++] = w; } };
// where a speed lies in a set of gaits: 0 the first, 1 the second...
const place = (set, v, late = 1) => { let g = 0; for (let i = 0; i < set.length - 1; i++) { const a = set[i].speed * late, d = set[i + 1].speed * late - a; g += ramp(a + d * 0.3, a + d * 0.78, v); } return g; };
const gait = (set, g, w) => { const i = Math.min(set.length - 1, Math.floor(g)), t = g - i; put(set[i], w * (1 - t)); if (t > 0) put(set[i + 1], w * t); };
function play(o, s, time) { let w = 0; for (let i = 0; i < nc; i++) { const c = cl[i]; w += cw[i]; A.sample(c, c.len ? (s.cyc % c.cycles + s.ph) / c.cycles * c.n : time * 30 + s.seed * c.n, i ? p2 : o); if (i) A.blend(o, p2, cw[i] / w); } }
const keyed = (k, u) => { let i = 1; while (i < k.length - 1 && u > k[i][0]) i++; const a = k[i - 1], b = k[i]; return mix(a[1], b[1], clamp((u - a[0]) / (b[0] - a[0]), 0, 1)); };
// blows: the share of the swing that is over -> the frame of the clip. They land at 0.48.
const BLOWS = { stab: ['dagger-stab', [[0, 4], [0.28, 8], [0.48, 13.5], [0.7, 18], [1, 27]]], over: ['two-handed-overhead-slam', [[0, 7], [0.3, 15], [0.48, 25], [0.66, 30], [1, 39]]], two: ['two-handed-horizontal-swing', [[0, 3], [0.28, 10], [0.48, 17], [0.72, 26], [1, 34]]], one: ['sword-regular-a', [[0, 0], [0.26, 3.5], [0.48, 7.5], [0.75, 12], [1, 12]]], back: ['sword-regular-b', [[0, 1], [0.26, 7], [0.48, 11], [0.75, 16], [1, 16]]] };

export const states = new WeakMap(); // entity -> how it moves now
const probe = { x: 0, z: 0, level: 0 }, TREAD = [0, 0.03, -0.03, 0.06, -0.06, 0.09, -0.09, 0.12, -0.12, 0.15, -0.15];
const foot = () => ({ x: 0, z: 0, a: 0, y: 0, s: 0, on: true, at: 0, px: 0, pz: 0, pa: 0, step: 0, x0: 0, z0: 0, a0: 0, wx: 0, wz: 0, wa: 0, fly: 1, tip: 0, lh: 0.2, lb: 0.4, dx: 0, dz: 0, ox: 0, oz: 0, sx: 0, sz: 0, sy: 0, ly: 0, ld: 1, sr: 1, plan: false, tx: 0, ty: 0, tz: 0, q: Q4() });
const fresh = (e, time) => ({ t: time, x: e.x, z: e.z, vx: 0, vz: 0, v: 0, ax: 0, az: 0, lx: 0, lz: 0, ux: 0, uz: 0, ph: 0, cyc: 0, hy: e.yaw, back: false, turn: false, move: 0, cut: 2, f: [foot(), foot()], drop: 0, rise: 0, gear: 0, slope: 0, span: 1, y: e.y, up: 0, loose: 0, fired: -9, st: 0, limp: 0, jolt: 0, jv: 0, dodge: 0, seed: hash(e.nid ?? 7, 3), still: 0, act: 0, mode: -1, keep: A.pose(), from: A.pose(), et: 0, ed: 0, clip: null });
// What a foot at x, z stands on: a floor or the step of a staircase.
function floorAt(x, z, e, far = 0.75) { probe.x = x; probe.z = z; probe.level = e.level || 0; const g = ground(probe) / H, k = Math.floor(g + 1e-4), t = g - k, y = (t < 1e-3 ? k : k + Math.min(16, Math.floor(t * 16 - 1e-6) + 1) / 16) * H; return Math.abs(y - e.y) > far ? e.y : y; }

const GRIP = { gun: handed([0, 1, 0.15], [0, -0.12, 1]), gunL: handed([0.1, 0.9, 0.4], [-0.55, -0.1, 0.83]), foreL: handed([1, 0.25, 0], [-0.35, 0.3, 0.9]), bat: handed([0, 0, 1], [0, -1, 0]), bowL: handed([0, 1, 0], [0, 0, 1]), string: handed([0.15, 1, 0], [0.2, 0.05, 1]), item: handed([0, 1, 0], [0.3, 0, 1]), torch: handed([0, 0, 1], [-1, 0.15, 0]), lamp: handed([-1, 0, 0], [0, 0, 1]), barL: handed([-1, 0, 0], [0, -0.35, 1]), barR: handed([1, 0, 0], [0, -0.35, 1]), flatL: handed([-0.5, 1, 0], [0, 0.8, 0.6]) };
// thumb, index, middle, ring, little finger
const CURL = { rest: [0.2, 0.3, 0.4, 0.45, 0.5], fist: [0.7, 1.35, 1.45, 1.5, 1.5], gun: [0.55, 0.5, 1.4, 1.45, 1.5], fore: [0.35, 0.85, 0.9, 0.95, 1], flat: [0.05, 0.05, 0.05, 0.08, 0.1], hook: [0.5, 1, 1.05, 1.1, 1.2] };
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), box = new THREE.Box3(), stocks = {};
const stock = id => { if (stocks[id] === undefined) { const m = wornMesh(id); m.updateMatrixWorld(true); box.setFromObject(m); stocks[id] = clamp(-box.min.z, 0.18, 0.4); } return stocks[id]; };

export class Characters {
  constructor(scene) {
    this.scene = scene; this.people = new Crowd(scene, 52, 6); this.horde = new Crowd(scene, N, 112); if (OLD) this.old = new Old(scene); this.gear = {}; this.root = new THREE.Matrix4(); this.who = ''; this.fl = this.fr = CURL.rest;
    this.strings = Array.from({ length: 4 }, () => { const l = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)), new THREE.LineBasicMaterial({ color: 0xd8d0b8 })); l.frustumCulled = false; l.visible = false; scene.add(l); return l; });
  }
  get p() { return this.people; } // for the outline
  begin() { this.old?.begin(); this.people.begin(); this.horde.begin(); for (const k in this.gear) this.gear[k].visible = false; for (const l of this.strings) l.visible = false; }
  end() { this.old?.end(); this.people.end(); this.horde.end(); }
  // A full item model carried by this person; p and q in body space.
  wear(id, p, q, s = 1, slot = id, fit) { const key = this.who + slot; let g = this.gear[key]; if (!g) { g = this.gear[key] = wornMesh(id, fit); g.matrixAutoUpdate = false; this.scene.add(g); } g.visible = true; g.matrix.multiplyMatrices(this.root, _m.compose(_p.fromArray(p), _q.fromArray(q), typeof s === 'number' ? _s.setScalar(s) : _s.fromArray(s))); g.matrixWorldNeedsUpdate = true; return g; }

  draw(e, time) {
    if (this.old && !e.player) return this.old.draw(e, time); const L = e.look, z = !e.player; if (z) L.man ??= HORDE[L.type][Math.floor(hash(e.nid ?? Math.floor(L.seed * 1e6), 1) * HORDE[L.type].length)]; const man = z ? L.man : L; load(man.body).catch(() => {}); const was = states.get(e)?.body; if (!bodies.has(man.body) && !was && e.id === 'portrait') return;
    const b = bodies.get(man.body) || was || bodies.get(FIRST[z ? 1 : 0]), C = b.n > N ? this.people : this.horde, o = C.row(b); if (o < 0) return; const f = fit(b), size = e.scale * (man.tall || 1);
    let s = states.get(e); if (!s || time < s.t || time - s.t > 0.6 || Math.hypot(e.x - s.x, e.z - s.z) > 1.6) states.set(e, s = fresh(e, time)); const dt = Math.min(0.1, time - s.t); s.t = time; s.body = b;
    const mode = e.dead || e.down > 0 ? 2 : e.sit ? 1 : 0; if (mode !== s.mode) { if (s.mode >= 0) { s.from.set(s.keep); s.et = 0; s.ed = mode === 2 ? 0.13 : s.mode === 2 && !z ? 0.55 : 0.22; } s.mode = mode; s.cut = 2; s.move = 0; s.fell = null; }
    this.who = (e.id ?? 'me') + ':'; this.fl = this.fr = CURL.rest; let y = e.y, roll = 0; if (mode === 2) { this.fall(e, s, b, dt, time); if (z && e.deadT > 11) y -= (e.deadT - 11) * 0.25; } else if (mode === 1) { roll = e.sit.roll || 0; this.sit(e, s, b, f, size, time); } else this.walk(e, s, b, f, man, size, dt, time);
    if (s.ed > 0) { s.et += dt; if (s.et >= s.ed) s.ed = 0; else { local(b, p2); p1.set(s.from); A.blend(p1, p2, ease(s.et / s.ed)); rig.fk(b, p1); } } local(b, s.keep);
    const co = Math.cos(e.yaw) * size, si = Math.sin(e.yaw) * size, cr = Math.cos(roll), sr = Math.sin(roll); M[0] = co * cr; M[1] = -co * sr; M[2] = si; M[3] = e.x; M[4] = size * sr; M[5] = size * cr; M[6] = 0; M[7] = y; M[8] = -si * cr; M[9] = si * sr; M[10] = co; M[11] = e.z; this.root.set(M[0], M[1], M[2], M[3], M[4], M[5], M[6], M[7], M[8], M[9], M[10], M[11], 0, 0, 0, 1);
    if (!z && mode === 0) this.hold(e, s, b, f, dt, time); if (!z && mode === 1) this.steer(e, s, b, f, size); if (b.n > N) this.fingers(b);
    rig.write(b, C.d, o, M); const x = o + b.n * 12, d = C.d, tint = man.tint, eye = z && !e.dead ? man.eye : null;
    for (let i = 0; i < 16; i++) d[x + i] = 0; for (let i = 0; i < 3; i++) { d[x + i] = tint ? tint[i] : 1; if (eye) d[x + 4 + i] = eye[i]; } d[x + 3] = Math.max(0, (e.flash || 0) - (e.dead && s.fell ? s.fell.t * 0.5 : 0)) * (z ? 4 : 3); // nobody counts the flash down for the dead
    if (e.headless) { d[x + 7] = 1; const q = o + HEAD * 12, k = 0.12; for (let c = 0; c < 3; c++) { const w = M[c * 4] * P[HEAD * 3] + M[c * 4 + 1] * P[HEAD * 3 + 1] + M[c * 4 + 2] * P[HEAD * 3 + 2] + M[c * 4 + 3], t = q + c * 4; d[t] *= k; d[t + 1] *= k; d[t + 2] *= k; d[t + 3] = d[t + 3] * k + w * (1 - k); } }
    if (!z) this.dress(e, s, b, f, C, o, dt, mode, d, x);
  }

  // ---------- on its feet ----------
  walk(e, s, b, f, man, size, dt, time) {
    const z = !e.player, hip = b.hip * size, cr = clamp(e.crouch || 0, 0, 1), F = s.f, long = e.hold === 'long' || e.hold === 'bow', armed = !z && e.item && e.hold !== 'none' && e.hold !== 'item' && e.hold !== 'throw';
    // how it really moves, by where it was
    const dx = e.x - s.x, dz = e.z - s.z, ox = s.vx, oz = s.vz; s.x = e.x; s.z = e.z; if (dt > 1e-4) { const k = damp(z ? 9 : 22, dt), a = damp(14, dt); s.vx += (dx / dt - s.vx) * k; s.vz += (dz / dt - s.vz) * k; s.ax += ((s.vx - ox) / dt - s.ax) * a; s.az += ((s.vz - oz) / dt - s.az) * a; }
    const v = s.v = Math.hypot(s.vx, s.vz), V = v / hip, going = v > (s.move > 0.5 ? s.ax * s.vx + s.az * s.vz < -9 * v ? 1.6 : 0.22 : 0.35); const brake = s.move > 0.5 && s.ax * s.vx + s.az * s.vz < -9 * v; probe.x = e.x; probe.z = e.z; probe.level = e.level || 0; const air = e.y - ground(probe) > 0.35;
    if (!z) { if (e.recoil > 0.3 || e.draw > 0.02 || e.block) s.fired = time; const up = e.aiming || time - s.fired < 0.8; s.up += ((up ? 1 : 0) - s.up) * damp(up ? 26 : 7, dt); s.loose += ((v > 3 && !up && !(e.sw > 0 || e.shove > 0 || e.thr > 0 || e.use > 0 || e.reload > 0) ? 1 : 0) - s.loose) * damp(up ? 26 : 9, dt); }
    if (going && s.move < 0.05) { const l = (F[0].wx - e.x) * s.vx + (F[0].wz - e.z) * s.vz, r = (F[1].wx - e.x) * s.vx + (F[1].wz - e.z) * s.vz; s.ph = l < r ? 0.6 : 0.1; } // the foot that is behind goes first
    s.move = clamp(s.move + (going ? dt / 0.14 : -dt / 0.2), 0, 1); const w = ease(s.move);
    // The hips turn the way it goes, at most 50 degrees off the way it looks. Beyond that it walks backwards.
    const way = Math.atan2(s.vx, s.vz); let a = wrap(way - e.yaw); if (going && !z) { const was = s.back; if (!s.back && Math.abs(a) > 1.95) s.back = true; else if (s.back && Math.abs(a) < 1.25) s.back = false; if (was !== s.back) s.cut = Math.max(s.cut, 1); } if (s.back) a = wrap(a - PI);
    if (going) { const max = z ? 0.6 : long ? 0.7 : 0.85; s.hy += wrap(e.yaw + clamp(a, -max, max) - s.hy) * damp(z ? 8 : 13, dt); s.turn = false; }
    else { const face = e.yaw + s.st * 0.55, off = wrap(face - s.hy); if (Math.abs(off) > (z ? 0.5 : 0.75)) s.turn = true; if (s.turn) { s.hy += off * damp(9, dt); if (Math.abs(off) < 0.06) s.turn = false; } if (Math.abs(off) > 1.15) s.hy = face - Math.sign(off) * 1.15; }
    s.hy = wrap(s.hy); const res = w > 0 && v > 0.1 ? wrap(way - (s.back ? PI : 0) - s.hy) * w : 0;
    // ---- which clips
    s.limp += ((e.limp ? 1 : 0) - s.limp) * damp(6, dt); nc = 0; const aim = s.up; let down0 = 0, down1 = 0, soon0 = 0, soon1 = 0, swing = 0.45, k = 1, dph = 0; s.slope += ((v > 0.3 ? clamp((e.y - s.y) / (dt * v || 1), -1, 1) : 0) - s.slope) * damp(10, dt); s.y = e.y;
    if (w > 0) {
      const to = place(man.set, V, z ? 1 : 1 + 0.45 * Math.max(aim, cr)); s.gear += s.move > 0.3 ? clamp(to - s.gear, -dt / 0.2, dt / 0.2) : to - s.gear; gait(man.set, s.gear, 1 - s.limp); if (s.limp > 0.01) gait(man.hurt, Math.min(man.hurt.length - 1, s.gear), s.limp);
      let sum = 0, len = 0, speed = 0; for (let i = 0; i < nc; i++) { sum += cw[i]; len += cw[i] * cl[i].len; speed += cw[i] * cl[i].speed; } len /= sum; speed /= sum; k = clamp(Math.pow(V / speed, 0.55), 0.4, 1.3) * (1 - 0.12 * clamp((e.load || 0) - 0.4, 0, 0.8)) * (1 - 0.4 * Math.min(0.7, Math.abs(s.slope)));
      const steep = Math.abs(s.slope); if (v > 0.05) { s.span = len * k * hip; if (steep > 0.25) { s.span = mix(s.span, Math.max(1, Math.round(s.span * steep / 0.4)) * 0.4 / steep, ramp(0.25, 0.5, steep)); k = s.span / (len * hip); } dph = Math.max(0, (dx * s.vx + dz * s.vz) / v) / s.span; s.ph += s.back ? -dph : dph; while (s.ph >= 1) { s.ph--; s.cyc++; } while (s.ph < 0) { s.ph++; s.cyc += 419; } }
      play(p0, s, time); if (!z && cr > 0.01) { const c = clips['crouch-walk']; A.sample(c, (s.cyc % c.cycles + s.ph) / c.cycles * c.n, p2); A.blend(p0, p2, cr * 0.6, TRUNK); } swing = 0; for (let i = 0; i < nc; i++) { const c = cl[i], n = Math.floor((s.cyc % c.cycles + s.ph) / c.cycles * c.n) % c.n, u = cw[i] / sum; if (c.down) { const m = (n + (s.back ? c.n - 2 : 2)) % c.n; down0 += u * c.down[0][n]; down1 += u * c.down[1][n]; soon0 += u * c.down[0][m]; soon1 += u * c.down[1][m]; } swing += u * c.swing; }
    }
    if (w < 1) {
      nc = 0; if (z) put(clips[man.idle], 1); else { const c = cr * 0.55, g = !armed ? 0 : e.hold === 'bow' ? aim : (long ? 1 : 0.6) * mix(0.45, 1, aim); put(clips['crouch-idle'], c); put(clips[man.idle], (1 - c) * (1 - g)); put(clips[long ? 'rifle-idle' : 'pistol-idle'], (1 - c) * g); if (s.limp > 0.01) put(clips['idle-hurt'], s.limp * 0.7); }
      play(w > 0 ? p1 : p0, s, time); if (w > 0) A.blend(p0, p1, 1 - w);
    }
    if (z) this.act(e, s, man, dt, time); else this.strike(e, s);
    // ---- the clips as they are, facing their own way
    rig.fk(b, p0); G.set(R.subarray(0, N * 4)); GP.set(P.subarray(0, N * 3));
    // ---- lean: into the start, back at the stop, into the bend, on under a load
    const cy = Math.cos(e.yaw), sy = Math.sin(e.yaw), rel = wrap(s.hy - e.yaw), run = z ? 0 : ramp(4.6, 6.4, v), ld = clamp((e.load || 0) - 0.4, 0, 0.9), off = wrap(way - e.yaw), fwd = Math.cos(off) * w, side = Math.sin(off) * w;
    { const g = z ? 0.004 : 0.0115, tz = clamp((s.ax * sy + s.az * cy) * g, -0.17, 0.2), tx = clamp((s.ax * cy - s.az * sy) * g, -0.17, 0.17); for (let n = 0, h = dt / 2; n < 2; n++) { s.uz += ((tz - s.lz) * 210 - s.uz * 20) * h; s.lz += s.uz * h; s.ux += ((tx - s.lx) * 210 - s.ux * 20) * h; s.lx += s.ux * h; } }
    if (e.flash > 0.08 && !(s.flash > 0.08)) s.jv += (z ? 5.5 : 3.5) * (hash(time * 60 | 0, 5) < 0.5 ? 1 : 0.7); s.flash = e.flash || 0; for (let n = 0; n < 2; n++) { s.jv += (-s.jolt * 260 - s.jv * 17) * dt / 2; s.jolt = clamp(s.jolt + s.jv * dt / 2, -0.4, 0.4); }
    s.dodge += ((!z && v > 7.6 ? 1 : 0) - s.dodge) * damp(18, dt); const shove = e.shove > 0 ? Math.sin(e.shove * PI) : 0;
    const lz = s.lz + (z ? 0 : run * 0.13 * fwd + ld * 0.16 + s.dodge * 0.3 * fwd + cr * (0.05 + 0.24 * w) + (e.tired ? 0.1 : 0) + shove * 0.32 - (e.recoil || 0) * 0.03) - s.jolt, lx = s.lx + s.dodge * 0.3 * side, la = Math.hypot(lx, lz);
    if (la > 1e-4) { qa(q2, lz / la, 0, -lx / la, la); qa(q3, lz / la, 0, -lx / la, la * 0.35); } else { qy(q2, 0); qy(q3, 0); }
    // ---- hips
    const cr0 = Math.cos(rel), sr0 = Math.sin(rel); qy(q0, rel); mul(q0, 0, q3, 0, q0, 0); mul(R, 0, q0, 0, G, 0);
    P[0] = GP[0] * cr0 + GP[2] * sr0 + lx * 0.32 * f.k; P[2] = -GP[0] * sr0 + GP[2] * cr0 + lz * 0.32 * f.k - cr * 0.03; P[1] = GP[1] - (z ? 0 : cr * (0.035 + 0.2 * w) + ld * 0.03 + s.dodge * 0.14 + aim * 0.03 + s.act * 0.04) - Math.abs(s.lz) * 0.12;
    // ---- feet: where the clip has them, turned the way it goes. One that stands stays put on the ground.
    const c1 = Math.cos(res), s1 = Math.sin(res), ch = Math.cos(s.hy), sh = Math.sin(s.hy), wide = z ? 0 : (1 - w) * 0.02 + aim * 0.015, walks = w > 0.5, stairs = walks ? ramp(0.12, 0.4, Math.abs(s.slope)) : 0; let need = 0; s.rise += (clamp((F[0].y + F[1].y) / 2 - e.y, -0.06, 0.12) * stairs - s.rise) * damp(9, dt); P[1] += s.rise / size; s.still = v < 0.1 ? s.still + dt : 0;
    for (let j = 0; j < 2; j++) {
      const q = F[j], i = FOOT[j], sd = j ? -1 : 1, n = sd * f.side, h = GP[i * 3 + 1], ux = GP[i * 3] - n, uz = GP[i * 3 + 2] * mix(1, k, w), x = n + ux * c1 + uz * s1 + sd * wide, y = -ux * s1 + uz * c1, rx = e.x + (x * ch + y * sh) * size, rz = e.z + (-x * sh + y * ch) * size, ra = s.hy + res * 0.35;
      if (s.cut > 1) { q.x = q.z = q.a = q.step = q.s = 0; q.y = floorAt(rx, rz, e); q.on = false; } else if (s.cut) { q.x = q.wx - rx; q.z = q.wz - rz; q.a = wrap(q.wa - ra); }
      const put3 = () => { qy(q1, ra + q.a); mul(q3, 0, q1, 0, G, i * 4); for (let n = 0; n < 2; n++) { rot(v0, 0, q3, 0, f.heel[j][0], f.heel[j][1], f.heel[j][2]); rot(v1, 0, q3, 0, f.ball[j][0], f.ball[j][1], f.ball[j][2]); if (n || !stairs) break; const X = v1[0] - v0[0], Z = v1[2] - v0[2], l = Math.hypot(X, Z), t = Math.atan2(v1[1] - v0[1], l); qa(q4, Z / l, 0, -X / l, t * stairs * (t > 0 ? 0.9 : 0.35)); mul(q3, 0, q4, 0, q3, 0); } }; put3(); // on stairs the sole lands flat
      const at = v0[1] < v1[1] - 0.012 ? 0 : 1, low = Math.min(v0[1], v1[1]) + h, was = q.on, flag = (j ? down1 : down0) >= 0.5, soon = (j ? soon1 : soon0) >= 0.5; let on = !air && (!walks || (was ? (flag || soon && q.fly < 0.1) && low < 0.024 : (q.fly > swing * 0.4 || brake) && (flag && (soon || low < 0.02) || (soon || brake) && low < 0.012))); // it lands when it gets there
      if (q.step > 0) { on = false; q.step += dt / (z ? 0.34 : 0.23); if (q.step >= 1 || walks) { on = !walks && !air; q.step = 0; q.fly = 1; if (on) q.x = q.z = q.a = 0; } else { const t = 1 - ease(q.step); q.x = q.x0 * t; q.z = q.z0 * t; q.a = q.a0 * t; } put3(); }
      else if (on && was && s.cut < 2) { // hold the point it stands on, heel or ball
        const X = q.x, Z = q.z; q.a = clamp(wrap(q.pa - ra), -0.95, 0.95); put3(); const u = q.at ? v1 : v0; q.x = q.px - rx - u[0] * size; q.z = q.pz - rz - u[2] * size; if (dph > 1e-5) { q.dx = (q.x - X) / dph; q.dz = (q.z - Z) / dph; } const far = Math.hypot(q.x, q.z), m = (walks && !brake ? 0.34 : 0.5) * hip; if (far > m) { q.x *= m / far; q.z *= m / far; }
      } else if (!on) { // in the air: the lag it left with runs out, without a jump in place or speed. On stairs it aims for a whole step.
        let X = 0, Z = 0; if (was) { q.sx = q.wx; q.sz = q.wz; q.sy = q.y; } q.plan = false; if (walks && !air && q.fly < 2 && v > 0.1) { const l = Math.max(0, swing * q.sr - q.fly) * s.span, ux = s.vx / v, uz = s.vz / v, hx = e.x + ux * (l + q.lh), hz = e.z + uz * (l + q.lh), bx = Math.max(0.14, q.lb - q.lh), far = stairs ? 1.7 : 0.75, end = floorAt(hx + ux * bx, hz + uz * bx, e, far); if (stairs || end !== q.sy) { let g = 0; for (const t of TREAD) if (floorAt(hx + ux * (t - 0.02), hz + uz * (t - 0.02), e, far) === floorAt(hx + ux * (t + bx + 0.02), hz + uz * (t + bx + 0.02), e, far)) { g = t; break; } X = ux * g; Z = uz * g; q.plan = true; q.ly = floorAt(hx + ux * (g + bx * 0.6), hz + uz * (g + bx * 0.6), e, far); q.ld = Math.max(0.1, (hx - q.sx) * ux + (hz - q.sz) * uz + g + 0.05); } }
        const n = damp(12, dt); q.ox += (X - q.ox) * n; q.oz += (Z - q.oz) * n; if (walks) { if (was) { const c = 0.35 * hip / (Math.hypot(q.dx, q.dz) * swing * 0.75 || 1), m = Math.min(1, c) * swing * 0.75; q.x0 = q.x; q.z0 = q.z; q.a0 = q.a; q.dx *= m; q.dz *= m; q.ox = q.oz = 0; } const u = clamp((q.fly + dph) / (swing * 0.75), 0, 1), h0 = (1 + 2 * u) * (1 - u) * (1 - u), h1 = u * (1 - u) * (1 - u); q.x = q.x0 * h0 + q.dx * h1 + q.ox; q.z = q.z0 * h0 + q.dz * h1 + q.oz; q.a = q.a0 * h0; } else { const d = damp(11, dt); q.x -= q.x * d; q.z -= q.z * d; q.a -= q.a * d; } put3(); }
      if (!walks && on && !q.step && !F[1 - j].step) { const o = F[1 - j], err = Math.hypot(q.x, q.z) / size + Math.abs(q.a) * 0.14, other = Math.hypot(o.x, o.z) / size + Math.abs(o.a) * 0.14; if (err > (s.still > 0.25 ? 0.035 : 0.13) && err >= other - 1e-6) { q.step = 1e-3; q.x0 = q.x; q.z0 = q.z; q.a0 = q.a; } } // standing: a foot the hips have left behind takes a step, one at a time
      const u = at ? v1 : v0; if (on && !was && walks) { e.plants = (e.plants || 0) + 1; q.sr = clamp(q.fly / swing, 0.7, 1.4); q.lh = ((rx + q.x + v0[0] * size - e.x) * s.vx + (rz + q.z + v0[2] * size - e.z) * s.vz) / v; q.lb = ((rx + q.x + v1[0] * size - e.x) * s.vx + (rz + q.z + v1[2] * size - e.z) * s.vz) / v; } q.on = on; q.at = at; q.px = rx + q.x + u[0] * size; q.pz = rz + q.z + u[2] * size; q.pa = ra + q.a; q.wx = rx + q.x; q.wz = rz + q.z; q.wa = ra + q.a; q.fly = on ? 0 : q.fly + dph;
      let gy = air ? e.y : floorAt((q.px * 3 + q.wx) / 4, (q.pz * 3 + q.wz) / 4, e); if (!on && q.plan) { const p = clamp(((q.wx - q.sx) * s.vx + (q.wz - q.sz) * s.vz) / v / q.ld, 0, 1); gy = q.sy + (q.ly - q.sy) * clamp(p + (q.ly > q.sy ? 0.6 : mix(-0.5, 0.25, ramp(0.1, 0.35, h))) * p * (1 - p), 0, 1); } if (Math.abs(q.y - gy) > 0.9) q.y = gy; q.y += (gy - q.y) * damp(on ? 34 : q.plan ? 45 : 14, dt); // up and down stairs along a path from step to step
      q.s += ((on ? -low : Math.max((z ? 0.008 : 0.035) * (1 - (2 * clamp(q.fly / swing, 0, 1) - 1) ** 6) - low, 0)) - q.s) * damp(on ? 30 : 18, dt); const X = (q.wx - e.x) / size, Z = (q.wz - e.z) / size; q.tx = X * cy - Z * sy; q.tz = X * sy + Z * cy; q.ty = h + q.s + (q.step > 0 ? Math.sin(q.step * PI) * 0.055 : 0) + (q.y - e.y) / size; qy(q1, -e.yaw); mul(q.q, 0, q1, 0, q3, 0); { const top = P[1] - 0.45 * b.hip, m = q.ty - top; if (m > 0) q.ty = top + m / (1 + m * 7); } // never up to the hips
      const t = THIGH[j]; rot(v2, 0, R, 0, b.off[t * 3], b.off[t * 3 + 1], b.off[t * 3 + 2]); const gx = q.tx - P[0] - v2[0], gz = q.tz - P[2] - v2[2], full = (f.legs[0] + f.legs[1]) * 0.985, sure = on || q.step ? 1 : q.plan ? ramp(0.55, 1, q.fly / swing / q.sr) : 0; if (sure) need = Math.max(need, sure * (P[1] + v2[1] - q.ty - Math.sqrt(Math.max(0.09, full * full - gx * gx - gz * gz))));
    }
    s.cut = 0; s.drop += (clamp(need, 0, 0.28) - s.drop) * damp(need > s.drop ? 34 : 9, dt); P[1] -= s.drop; // legs too short for where the feet stand: the hips come down
    // ---- trunk: the three spine bones share the turn from the hips to the aim
    let turn = 0; if (!z) { rot(v0, 0, G, CHEST * 4, f.ahead[0], f.ahead[1], f.ahead[2]); turn = Math.atan2(v0[0], v0[2]); const t = e.sw > 0 || e.thr > 0 ? 0 : long ? (e.hold === 'bow' ? mix(-0.35, -1.15, aim) : mix(-0.3, -0.6, aim)) * (1 - 0.8 * s.loose) : e.hold === 'pistol' ? (e.light ? -0.38 : -0.1) * aim : 0; s.st += (t - s.st) * damp(12, dt); }
    const keep = z ? 1 : mix(armed ? mix(0.6, 0.12, aim) : 0.9, 1, Math.max(s.act, s.loose * 0.8)); qy(q1, s.st - turn * (1 - keep)); mul(q1, 0, q2, 0, q1, 0);
    for (let i = SPINE; i <= CHEST; i++) { joint(b, i); nl(q3, 0, q0, 0, q1, 0, i / 3); mul(R, i * 4, q3, 0, G, i * 4); }
    // ---- the head looks ahead whatever the chest does
    qa(q2, 1, 0, 0, z ? 0 : -cr * 0.4 - ld * 0.1 - run * 0.06); for (const i of [NECK, HEAD]) { joint(b, i); nl(q3, 0, q1, 0, q2, 0, (i === HEAD ? 0.92 : 0.5) * (z ? 0.5 : 1)); mul(R, i * 4, q3, 0, G, i * 4); }
    rig.fk(b, p0, CLAV[0], THIGH[0]);
    // ---- legs
    for (let j = 0; j < 2; j++) {
      const q = F[j], t = THIGH[j], c = CALF[j], i = FOOT[j]; joint(b, t); q3.set(q.q); let tx = q.tx, ty = q.ty, tz = q.tz;
      const full = (f.legs[0] + f.legs[1]) * 0.995; { // still too short: up on the ball of the foot
        const X = tx - P[t * 3], Y = ty - P[t * 3 + 1], Z = tz - P[t * 3 + 2], short = q.on ? Math.sqrt(X * X + Y * Y + Z * Z) - full : 0; q.tip = clamp(q.tip + (q.on ? clamp(short * 5, -0.12, 0.3) : -q.tip * damp(14, dt)), 0, 0.9);
        if (q.tip > 1e-3) { rot(v0, 0, q3, 0, f.ball[j][0], f.ball[j][1], f.ball[j][2]); const an = Math.atan2(v0[0], v0[2]); qa(q1, Math.cos(an), 0, -Math.sin(an), q.tip); mul(q3, 0, q1, 0, q3, 0); rot(v1, 0, q3, 0, f.ball[j][0], f.ball[j][1], f.ball[j][2]); tx += v0[0] - v1[0]; ty += v0[1] - v1[1]; tz += v0[2] - v1[2]; } }
      const kx = GP[c * 3] - (GP[t * 3] + GP[i * 3]) / 2, ky = GP[c * 3 + 1] - (GP[t * 3 + 1] + GP[i * 3 + 1]) / 2, kz = GP[c * 3 + 2] - (GP[t * 3 + 2] + GP[i * 3 + 2]) / 2 + 0.05, an = rel + res * 0.3 + q.a * 0.4, ca = Math.cos(an), sa = Math.sin(an);
      reach(t, c, i, f.legs[0], f.legs[1], tx, ty, tz, kx * ca + kz * sa, ky, -kx * sa + kz * ca); for (let n = 0; n < 4; n++) R[i * 4 + n] = q3[n]; rig.fk(b, p0, TOE[j], TOE[j] + 1);
    }
  }
  // ---------- blows and throws: the upper body plays a clip, the legs go on ----------
  strike(e, s) {
    s.act = 0; let c, fr, w = 0; if (e.sw > 0) { const u = 1 - e.sw, k = e.stab ? 'stab' : e.over ? 'over' : e.hold === 'two' ? 'two' : e.back ? 'back' : 'one', a = BLOWS[k]; c = clips[a[0]]; fr = keyed(a[1], u); w = ramp(0, 0.13, u) * ramp(1, 0.74, u); }
    else if (e.thr > 0) { const u = 1 - e.thr; c = clips.overhandthrow; fr = mix(6, 25, u); w = ramp(0, 0.18, u) * ramp(1, 0.72, u); }
    if (w > 0) { A.sample(c, fr, p2); A.blend(p0, p2, w, e.sw > 0 && !e.stab && !e.over && e.hold !== 'two' ? BLOW : UPPER); s.act = w; }
  }
  // ---------- the dead: arms out once they have seen somebody, blows, screams ----------
  act(e, s, man, dt, time) {
    s.alert = (s.alert || 0) + ((e.alert ? 1 : 0) - (s.alert || 0)) * damp(3, dt); if (man.arms && s.alert > 0.02) { A.sample(clips[man.arms], time * 30 * (0.8 + s.seed * 0.3) + s.seed * 90, p2); A.blend(p0, p2, s.alert * man.reach, ARMS); }
    if (e.atk > 0) { const t = 1 - e.atk; if (!s.hit || t < s.at) { s.hit = 1; s.flip = hash(time * 10 | 0, e.nid ?? 1) < 0.5; } s.at = t; s.hf = t < 0.6 ? mix(5, 19, t / 0.6) : mix(19, 30, (t - 0.6) / 0.4); s.hw = Math.min(1, (s.hw || 0) + dt / 0.09); } else if (s.hit) { s.hf += dt * 38; s.hw = clamp((50 - s.hf) / 18, 0, 1); if (s.hf >= 50) s.hit = 0; }
    if (s.hit && s.hw > 0) { A.sample(clips['zombie-scratch' + (s.flip ? '~' : '')], s.hf, p2); A.blend(p0, p2, ease(s.hw), UPPER); }
    if (e.scream > 0) { const t = 1 - e.scream / 1.4; A.sample(clips['zombie-yell'], mix(26, 84, t), p2); A.blend(p0, p2, ramp(0, 0.15, t) * ramp(1, 0.82, t), UPPER); }
  }
  // ---------- shot down, knocked over, getting up ----------
  fall(e, s, b, dt, time) {
    const z = !e.player; let d = s.fell; if (!d) { const r = hash((e.nid ?? 1) + (time * 10 | 0), 9), back = z ? (e.fall ?? 1) >= 0 : false; d = s.fell = { t: 0, back, name: (back ? 'death-c' : r < 0.5 ? 'death-a' : 'death-b') + (hash(e.nid ?? 1, 4) < 0.5 ? '~' : ''), flip: r < 0.5 ? '~' : '', lay: false, stay: false, was: !!e.dead }; }
    if (e.dead && !d.was) { d.was = true; d.stay = d.lay; if (!d.lay) { s.from.set(s.keep); s.et = 0; s.ed = 0.13; d.t = 0; } } d.t += dt; let c, fr, f0; // killed while down: it stays down
    if (e.dead && !d.stay) { c = clips[d.name]; f0 = d.name.startsWith('death-a') ? 72 : 3; fr = Math.min(c.n - 1, f0 + d.t * (f0 > 9 ? 48 : 40)); }
    else if (d.back) { const up = e.dead ? 9 : e.down; f0 = 0; if (up < 0.95) { c = clips.laytoidle; f0 = 46; fr = 4 + (0.95 - up) / 0.95 * 42; d.lay = false; } else { c = clips['hit-knockback' + d.flip]; fr = Math.min(12, 1 + d.t * 34); d.lay = fr > 6; } }
    else { const up = e.dead ? 9 : e.down; c = clips['death-a' + d.flip]; f0 = 84; if (up < 0.95) { fr = mix(114, 40, ease((0.95 - up) / 0.95)); f0 = 40; d.lay = false; } else { fr = Math.min(116, 84 + d.t * 88); d.lay = fr > 100; } }
    if (s.clip !== c) { if (s.clip && d.t > dt * 1.5) { s.from.set(s.keep); s.et = 0; s.ed = 0.2; } s.clip = c; } A.sample(c, fr, p0); p0[0] -= c.d[f0 * LEN]; p0[2] -= c.d[f0 * LEN + 2]; rig.fk(b, p0); s.x = e.x; s.z = e.z; s.vx = s.vz = 0; s.hy = e.yaw;
  }
  // ---------- on a seat ----------
  sit(e, s, b, f, size, time) {
    const g = e.sit; A.sample(clips.driving, time * 30, p0); p0[0] = 0; p0[1] = (g.y + 0.1) / b.hip / size; p0[2] = g.z / b.hip / size; rig.fk(b, p0, 0, SPINE); for (let i = SPINE; i <= CHEST; i++) { rig.fk(b, p0, i, i + 1); qa(q1, 1, 0, 0, 0.09); mul(R, i * 4, q1, 0, R, i * 4); } rig.fk(b, p0, NECK, THIGH[0]);
    for (let j = 0; j < 2; j++) { const sd = j ? -1 : 1, t = THIGH[j], i = FOOT[j]; let x = sd * (g.feet?.[0] ?? 0.17), y = (g.feet?.[1] ?? 0.34) + 0.02, z = g.feet?.[2] ?? 0.02; if (g.pedal !== undefined) { const a = g.pedal + j * PI; y += Math.sin(a) * 0.15; z += Math.cos(a) * 0.15; } joint(b, t); reach(t, CALF[j], i, f.legs[0], f.legs[1], x / size, y / size, z / size, sd * 0.25, 0.25, 1); qy(q1, sd * 0.1); mul(R, i * 4, q1, 0, b.bind, i * 7 + 3); rig.fk(b, p0, TOE[j], TOE[j] + 1); }
    s.x = e.x; s.z = e.z; s.vx = s.vz = 0; s.cut = 2; s.hy = e.yaw; s.move = 0;
  }

  // ---------- hands ----------
  // Where hand j has to be to hold the thing at wp, wq in this way, at x, y, z of that thing.
  grab(j, f, grip, x, y, z) { mul(hq, 0, wq, 0, grip, 0); mul(hq, 0, hq, 0, f.hand[j].k, 0); rot(v0, 0, wq, 0, x, y, z); const g = f.hand[j].grip; rot(v1, 0, hq, 0, g[0], g[1], g[2]); for (let n = 0; n < 3; n++) hp[n] = wp[n] + v0[n] - v1[n]; }
  // The arm that takes it there; w = 0 leaves the arm to the clip.
  arm(j, b, f, w, kx, ky, kz) {
    if (w <= 0) return; const a = ARM[j], c = FORE[j], h = HAND[j]; { const l = Math.hypot(kx, ky, kz); kx /= l; ky /= l; kz /= l; }
    if (w < 1) { const x = P[c * 3] - (P[a * 3] + P[h * 3]) / 2, y = P[c * 3 + 1] - (P[a * 3 + 1] + P[h * 3 + 1]) / 2, z = P[c * 3 + 2] - (P[a * 3 + 2] + P[h * 3 + 2]) / 2, l = 1 / (Math.hypot(x, y, z) || 1); kx = mix(x * l, kx, w); ky = mix(y * l, ky, w); kz = mix(z * l, kz, w); for (let n = 0; n < 3; n++) hp[n] = mix(P[h * 3 + n], hp[n], w); nl(hq, 0, R, h * 4, hq, 0, w); }
    reach(a, c, h, f.arms[0], f.arms[1], hp[0], hp[1], hp[2], kx, ky, kz); conj(q4, R, c * 4); mul(q3, 0, q4, 0, hq, 0); const t = wrap(2 * Math.atan2(q3[0], q3[3]) - 2 * Math.atan2(b.rest[h * 4], b.rest[h * 4 + 3])); qa(q3, 1, 0, 0, t * 0.5); mul(R, c * 4, R, c * 4, q3, 0); for (let n = 0; n < 4; n++) R[h * 4 + n] = hq[n]; // the forearm takes half of the hand's twist
  }
  // the thing in hand j as the clip moves that hand
  carried(j, f, grip) { const h = HAND[j] * 4; conj(q3, f.hand[j].k, 0); mul(cq, 0, R, h, q3, 0); conj(q3, grip, 0); mul(cq, 0, cq, 0, q3, 0); const g = f.hand[j].grip; rot(cp, 0, R, h, g[0], g[1], g[2]); for (let n = 0; n < 3; n++) cp[n] += P[HAND[j] * 3 + n]; }
  hold(e, s, b, f, dt, time) {
    if (!f.hand) return; const h = e.item ? e.hold : 'none', k = f.arm, a0 = ARM[0] * 3, a1 = ARM[1] * 3, cx = (P[a0] + P[a1]) / 2, cy = (P[a0 + 1] + P[a1 + 1]) / 2, cz = (P[a0 + 2] + P[a1 + 2]) / 2, up = s.up, loose = s.loose, act = s.act, r = e.recoil || 0, rl = e.reload > 0 ? 1 - e.reload : -1, tilt = rl >= 0 ? Math.min(ramp(0, 0.15, rl), ramp(1, 0.86, rl)) : 0, ph = s.ph * 2 * PI, bob = s.move * Math.min(1, s.v / 3), shove = e.shove > 0 ? Math.sin(e.shove * PI) : 0;
    const at = (x, y, z) => { wp[0] = cx + x * k; wp[1] = cy + y * k; wp[2] = cz + z * k; }; let main = 1, grip = GRIP.item, w = 1, lw = 0, lg = null, lx = 0, ly = 0, lz = 0, kl = [0.55, -1, -0.15], kr = [-0.6, -1, -0.2], fl = CURL.rest, fr = CURL.fist; const chest = Math.sin(ph) * 0.1 * bob * (1 - up);
    if (h === 'pistol') { grip = GRIP.gun; fr = CURL.gun; at(mix(-0.07, -0.02, up), mix(-0.2, -0.015, up) - tilt * 0.09, mix(0.38, 0.54, up) - r * 0.05 - tilt * 0.12); qe(wq, mix(0.4, 0, up) - r * 0.28 - tilt * 0.35, chest + tilt * 0.15, tilt * 0.55); w = 1 - loose; lw = e.light ? 0 : w; lg = GRIP.gunL; lx = 0.028; ly = -0.03; lz = 0.012; fl = CURL.fore; }
    else if (h === 'long') {
      const st = stock(e.item), port = loose * (1 - up); qe(wq, mix(0.42, 0, up) * (1 - port) - 0.55 * port - r * 0.07 - tilt * 0.25, mix(0.3, 0, up) * (1 - port) + 0.95 * port + chest + tilt * 0.2, tilt * 0.45 + port * 0.25); rot(v0, 0, wq, 0, 0, 0, st); const px = P[a1] + 0.06 * k, py = P[a1 + 1] - 0.035 * k, pz = P[a1 + 2] + 0.075 * k - r * 0.04; wp[0] = mix(px + v0[0], cx - 0.11 * k, port); wp[1] = mix(py + v0[1], cy - 0.27 * k, port) - tilt * 0.04; wp[2] = mix(pz + v0[2], cz + 0.25 * k, port);
      grip = GRIP.gun; fr = CURL.gun; lw = 1; lg = GRIP.foreL; ly = 0.018; lz = e.sup || 0.28; fl = CURL.fore; kr = [-0.75, -0.8, -0.35]; kl = [0.35, -1, 0.05];
    } else if (h === 'bow') { main = 0; grip = GRIP.bowL; fl = CURL.fist; at(mix(0.2, 0.03, up), mix(-0.36, 0.05, up), mix(0.3, 0.66, up)); qe(wq, mix(0.45, 0, up), mix(-0.35, 0, up), mix(-0.75, -0.12, up)); w = 1 - loose; kl = [0.6, -0.8, 0]; }
    else if (h === 'one' || h === 'two') {
      const two = h === 'two'; grip = GRIP.bat; at(two ? -0.1 : -0.2, two ? -0.35 : -0.33, two ? 0.29 : 0.3); qe(wq, two ? -1 : -0.85, (two ? -0.35 : -0.1) + chest, 0); w = (1 - act) * (two ? 1 : 1 - loose); lw = two ? 1 : 0; lg = GRIP.bat; lz = -0.12; if (two) fl = CURL.fist;
      if (e.block) { at(-0.2, 0, 0.38); qe(wq, -0.25, 1.25, 0); w = lw = 1; lz = two ? 0.36 : 0.26; fl = CURL.fore; lg = GRIP.flatL; }
    } else if (h !== 'none') { at(-0.17, -0.3, 0.32); qe(wq, 0, 0, 0); w = (1 - act) * (1 - loose); }
    if (h === 'none') { w = 0; fr = CURL.rest; }
    if (e.use > 0) { const t = Math.sin(time * 9) * 0.02; at(-0.05, -0.2 + t, 0.29); if (h !== 'pistol' && h !== 'long') qe(wq, 0, 0, 0); w = lw = 1; lg = GRIP.flatL; lx = 0.07; ly = 0.02 - t; lz = 0.02; fl = CURL.fore; if (h === 'none') { grip = GRIP.item; fr = CURL.fore; } }
    if (shove) { wp[2] += shove * 0.2; wp[1] += shove * 0.06; } if (e.stab && e.sw > 0) { const u = 1 - e.sw; s.jab = ramp(0.2, 0.48, u) * ramp(0.95, 0.6, u); } else s.jab = 0;
    // ---- the hand that has it, and the thing goes where that hand really gets
    if (h !== 'none' || w) { if (w < 1) { this.carried(main, f, grip); for (let n = 0; n < 3; n++) wp[n] = mix(cp[n], wp[n], w); nl(wq, 0, cq, 0, wq, 0, w); if (s.jab > 0) { wp[0] = mix(wp[0], cx - 0.04 * k, s.jab * 0.7); wp[1] = mix(wp[1], cy - 0.1 * k, s.jab * 0.6); wp[2] = mix(wp[2], cz + 0.6 * k, s.jab); w = Math.max(w, s.jab); } } this.grab(main, f, grip, 0, 0, 0); const x = hp[0], y = hp[1], z = hp[2], m = main ? kr : kl; this.arm(main, b, f, w > 0 ? 1 : 0, m[0], m[1], m[2]); if (w > 0) { const i = HAND[main] * 3; wp[0] += P[i] - x; wp[1] += P[i + 1] - y; wp[2] += P[i + 2] - z; } }
    // ---- the other one
    if (h === 'bow') { const d = -0.115 - (e.draw || 0) * 0.42, on = (e.nocked || e.draw > 0 ? 1 : 0) * w; s.nock = (s.nock || 0) + (on - (s.nock || 0)) * damp(16, dt); if (s.nock > 0.02) { this.grab(1, f, GRIP.string, 0.012, 0, d - 0.03); this.arm(1, b, f, Math.min(1, s.nock * 1.02), -1, 0.1, -0.5); fr = CURL.hook; } else fr = CURL.rest; }
    else {
      if (tilt > 0 && lw > 0) { const belt = Math.min(ramp(0.05, 0.24, rl), ramp(0.55, 0.38, rl)), mag = Math.min(ramp(0.36, 0.55, rl), ramp(0.96, 0.84, rl)); lx = mix(lx, 0.01, mag); ly = mix(ly, h === 'long' ? -0.1 : -0.09, mag) - Math.sin(clamp((rl - 0.6) / 0.14, 0, 1) * PI) * 0.03; lz = mix(lz, h === 'long' ? 0.1 : -0.005, mag); this.grab(0, f, lg, lx, ly, lz); if (belt > 0) { hp[0] = mix(hp[0], P[0] + 0.2 * k, belt); hp[1] = mix(hp[1], P[1] + 0.07, belt); hp[2] = mix(hp[2], P[2] + 0.1, belt); } this.arm(0, b, f, lw, kl[0], kl[1], kl[2]); }
      else if (lw > 0) { this.grab(0, f, lg, lx, ly, lz); this.arm(0, b, f, lw, kl[0], kl[1], kl[2]); }
      if (shove > 0 && !(h === 'long' || h === 'two')) { cp.set(wp); cq.set(wq); at(0.06, 0.02, 0.3 + shove * 0.32); qe(wq, 0, 0, 0); this.grab(0, f, GRIP.flatL, 0, 0, 0); this.arm(0, b, f, Math.min(1, shove * 2.5), 0.7, -0.8, 0); wp.set(cp); wq.set(cq); fl = CURL.flat; }
      else if (e.light && !lw) { cp.set(wp); cq.set(wq); const lamp = e.light === 'oillamp', p = h === 'pistol' ? up : 0; at(mix(0.17, 0.11, p), mix(-0.2, -0.07, p) - (lamp ? 0.05 : 0) + Math.sin(ph * 2) * 0.01 * bob, mix(0.35, 0.44, p)); qe(wq, lamp ? 0 : 0.06, chest * 0.5, 0); this.grab(0, f, lamp ? GRIP.lamp : GRIP.torch, 0, 0, 0); this.arm(0, b, f, 1, 0.55, -1, -0.1); fl = CURL.fist; this.wear(e.light, [wp[0], wp[1] - (lamp ? 0.36 : 0), wp[2]], wq, 1, 'L' + e.light); wp.set(cp); wq.set(cq); }
    }
    this.fl = fl; this.fr = fr; if (h === 'none' || e.thr > 0 && e.thr < 0.6 && s.act > 0) return; // thrown: nothing in the hand
    this.wear(e.item, wp, wq); e.wm ??= new THREE.Matrix4(); e.wm.multiplyMatrices(this.root, _m.compose(_p.fromArray(wp), _q.fromArray(wq), _s.setScalar(1)));
    if (h === 'bow') { const l = this.strings.find(l => !l.visible) || this.strings[0], a = l.geometry.attributes.position, d = -0.115 - (e.draw || 0) * 0.42; [[0, 0.73, -0.11], [0, 0, d], [0, -0.73, -0.11]].forEach((q, i) => { _p.set(...q).applyMatrix4(e.wm); a.setXYZ(i, _p.x, _p.y, _p.z); }); a.needsUpdate = true; l.visible = true; if (e.nocked) this.part('arrow1', 0.005, 0.03, d + 0.36); }
    if (e.nocked && e.item === 'crossbow') this.part('bolt1', 0, 0.066, 0.2);
  }
  part(id, x, y, z) { rot(v0, 0, wq, 0, x, y, z); for (let n = 0; n < 3; n++) v0[n] += wp[n]; this.wear(id, v0, wq); }
  // hands on the bars, or one on the gun
  steer(e, s, b, f, size) {
    if (!f.hand) return; const g = e.sit, bar = g.hands || [0.32, 1.03, 0.24]; for (let j = 0; j < 2; j++) { const sd = j ? -1 : 1; if (j && g.gun && e.item) { wp[0] = -0.1; wp[1] = 1.38 / size; wp[2] = 0.46; qe(wq, 0, 0, 0); this.grab(1, f, GRIP.gun, 0, 0, 0); this.arm(1, b, f, 1, -0.6, -1, -0.1); this.fr = CURL.gun; this.wear(e.item, wp, wq); e.wm ??= new THREE.Matrix4(); e.wm.multiplyMatrices(this.root, _m.compose(_p.fromArray(wp), _q.fromArray(wq), _s.setScalar(1))); continue; } wp[0] = sd * bar[0] / size; wp[1] = bar[1] / size; wp[2] = bar[2] / size; qe(wq, 0, 0, 0); this.grab(j, f, j ? GRIP.barR : GRIP.barL, 0, 0, 0); this.arm(j, b, f, 1, sd * 0.9, -0.5, -0.2); if (j) this.fr = CURL.fist; else this.fl = CURL.fist; }
  }
  fingers(b) {
    for (let i = N; i < b.n; i++) { const j = i - N, c = (j < 15 ? this.fl : this.fr)[Math.floor(j % 15 / 3)], n = j % 3; joint(b, i); mul(R, i * 4, R, PARENT[i] * 4, b.rest, i * 4); const a = c * (j % 15 < 3 ? 0.5 : n === 1 ? 1.1 : n ? 0.75 : 0.9); q3[0] = q3[1] = 0; q3[2] = Math.sin(a / 2); q3[3] = Math.cos(a / 2); mul(R, i * 4, R, i * 4, q3, 0); }
  }
  // ---------- what is worn ----------
  // A thing fixed to one bone goes where the bone takes it. sink: lower than its place, metres.
  onBone(b, id, f, slot, sink = 0, tip = 0) {
    const i = f.bone, B = b.bind; conj(q4, B, i * 7 + 3); mul(q3, 0, R, i * 4, q4, 0); rot(v0, 0, q3, 0, f.p[0] - B[i * 7], f.p[1] - B[i * 7 + 1] - sink, f.p[2] - B[i * 7 + 2]); for (let n = 0; n < 3; n++) v0[n] += P[i * 3 + n]; mul(q2, 0, q3, 0, f.q, 0); if (tip) { qa(q4, 1, 0, 0, tip); mul(q2, 0, q2, 0, q4, 0); } return this.wear(id, v0, q2, f.s, slot, true);
  }
  dress(e, s, b, f, C, o, dt, mode, d, x) {
    const g = e.gear; if (!g) return; const row = o / (C.w * 4), on = k => g[k] && ITEMS[g[k]] ? g[k] : null, head = on('head'), face = on('face'), body = on('body'), hands = on('hands'), back = on('back'), waist = on('waist');
    if (back || waist) { // bags lag behind the steps a little
      const h = e.y + P[CHEST * 3 + 1] * e.scale; if (dt > 1e-4 && s.bh !== undefined) { const v = clamp((h - s.bh) / dt, -3, 3), a = clamp((v - (s.bv || 0)) / dt, -60, 60); s.bv = v; for (let n = 0; n < 3; n++) { s.bu = (s.bu || 0) + (-(s.bo || 0) * 900 - (s.bu || 0) * 20 - a) * dt / 3; s.bo = clamp((s.bo || 0) + s.bu * dt / 3, -0.024, 0.02); } } s.bh = h; }
    for (const [id, k] of [[back, 1], [waist, 0.35]]) { if (!id) continue; this.onBone(b, id, seat(b, id), id, -(s.bo || 0) * k, (s.bo || 0) * k * 1.6); C.strap(b.id + '|' + id, () => straps(b, id), row); }
    if (body === 'jacket') { d[x + 8] = 1; d[x + 10] = b.bind[1] + 0.035 * f.k; d[x + 11] = b.bind[ARM[0] * 7 + 1]; } else if (body) this.onBone(b, body, fitted(b, body), body); if (hands) d[x + 9] = 1;
    if (!e.headless) { if (head) { this.onBone(b, head, fitted(b, head), head); if (head !== 'headlamp') d[x + 12] = head === 'motohelmet' ? skull(b).p[1] - 0.13 : skull(b).brow; } if (face) this.onBone(b, face, fitted(b, face), face); }
  }
}
