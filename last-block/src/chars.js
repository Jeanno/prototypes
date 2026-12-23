// Every character is drawn from shared instanced body parts, posed on the CPU with two-bone IK.
// Body space: +z forward, y up, the right hand on -x. Hands follow the weapon, not the other way round.
import * as THREE from 'three';
import { textures } from './tex.js';
import { Kit } from './kit.js';
import { patch } from './cut.js';
import { modelOf, wornMesh, ITEMS } from './items.js';

const MAX = 100, TEAM = 4, UP = new THREE.Vector3(0, 1, 0), H = Math.PI / 2;
const v = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _q = Q(), _q2 = Q(), _e = new THREE.Euler(), _d = v(), _p = v(), _s = v(), _k = v(), _c = new THREE.Color();
const hip = v(), neck = v(), A = v(), T = v(), J = v(), pole = v(), sh = v(), head = v(), twist = Q(), wp = v(), wq = Q(), lp = v();
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
const W = 0xffffff;

// ---------- geometry: white where the instance colour should show ----------
const K = f => { const k = new Kit(); f(k); return k.build(); };
const headGeo = z => K(k => {
  k.loft([{ y: -0.138, x: 0.035, z: 0.035, oz: 0.05 }, { y: -0.12, x: 0.055, z: 0.06, oz: 0.036 }, { y: -0.075, x: 0.075, z: 0.092, oz: 0.014 }, { y: -0.02, x: 0.088, z: 0.106, oz: 0.004 }, { y: 0.04, x: 0.096, z: 0.115, oz: -0.004 }, { y: 0.095, x: 0.085, z: 0.103, oz: -0.008 }, { y: 0.13, x: 0.052, z: 0.064, oz: -0.012 }, { y: 0.144, x: 0.006, z: 0.008, oz: -0.012 }], W, 'poly', { seg: 22 });
  k.loft([{ y: -0.034, x: 0.017, z: 0.02 }, { y: -0.02, x: 0.0165, z: 0.022 }, { y: 0.01, x: 0.01, z: 0.012, oz: -0.003 }, { y: 0.03, x: 0.007, z: 0.006, oz: -0.008 }], W, 'poly', { at: [0, 0, 0.113], seg: 10 });
  for (const s of [-1, 1]) { k.sph(s * 0.036, 0.012, 0.094, 0.0215, z ? 0x3a2420 : 0x9a7a70, 'poly', { s: [1.15, 0.8, 0.7], n: 10, m: 8 }); k.box(s * 0.037, 0.035, 0.104, 0.05, 0.014, 0.02, z ? 0xb8a8a0 : W, 'poly', { r: [0.2, s * 0.35, -s * (z ? 0.25 : 0.05)], b: 0.006 }); k.sph(s * 0.05, -0.022, z ? 0.08 : 0.07, 0.024, z ? 0xc0b0a8 : W, 'poly', { s: [1, 0.8, 0.7], n: 9, m: 7 }); k.loft([{ y: -0.03, x: 0.006, z: 0.008 }, { y: 0, x: 0.011, z: 0.018 }, { y: 0.03, x: 0.008, z: 0.02 }, { y: 0.036, x: 0.003, z: 0.006 }], W, 'poly', { at: [s * 0.095, 0, -0.005], r: [0, s * 0.3, -s * 0.15], seg: 9 }); }
  if (z) { k.sph(0, -0.077, 0.083, 0.03, 0x200808, 'poly', { s: [1.1, 0.75, 0.75], n: 12, m: 8 }); for (let i = -2; i <= 2; i++) k.box(i * 0.0105, -0.064 - Math.abs(i) * 0.001, 0.103 - Math.abs(i) * 0.003, 0.0075, 0.011, 0.006, 0xc8b890, 'poly', { b: 0.001 }); k.box(0, -0.1, 0.093, 0.05, 0.014, 0.018, 0xc09a90, 'poly'); k.sph(0.05, -0.06, 0.066, 0.02, 0x5a1c18, 'poly', { s: [1, 1.3, 0.6], n: 8, m: 6 }); }
  else { k.box(0, -0.064, 0.107, 0.044, 0.007, 0.012, 0xb07868, 'poly'); k.box(0, -0.073, 0.105, 0.038, 0.009, 0.012, 0xc08878, 'poly'); for (const s of [-1, 1]) { k.sph(s * 0.036, 0.012, 0.104, 0.0105, 0xe8e4dc, 'gloss', { n: 9, m: 7 }); k.sph(s * 0.036, 0.012, 0.1115, 0.0055, 0x2a1a10, 'gloss', { n: 8, m: 6 }); } k.loft([{ y: -0.137, x: 0.034, z: 0.036, oz: 0.054 }, { y: -0.115, x: 0.06, z: 0.064, oz: 0.036 }, { y: -0.088, x: 0.0755, z: 0.09, oz: 0.02 }], 0x6a5a50, 'poly', { seg: 20, cap: false }); }
});
const HAIR = [ // short, long, bun, messy
  k => { k.loft([{ y: -0.02, x: 0.098, z: 0.085, oz: -0.035 }, { y: 0.05, x: 0.106, z: 0.115, oz: -0.012 }, { y: 0.105, x: 0.096, z: 0.115, oz: -0.004 }, { y: 0.145, x: 0.06, z: 0.075, oz: -0.004 }, { y: 0.16, x: 0.008, z: 0.01 }], W, 'poly', { seg: 20 }); for (let i = 0; i < 7; i++) k.sph(-0.06 + i * 0.02, 0.1 + (i % 2) * 0.012, 0.088, 0.024, 0xd8d0c8, 'poly', { n: 7, m: 6 }); },
  k => { k.loft([{ y: 0.03, x: 0.105, z: 0.1, oz: -0.02 }, { y: 0.1, x: 0.099, z: 0.117, oz: -0.005 }, { y: 0.145, x: 0.06, z: 0.075 }, { y: 0.158, x: 0.008, z: 0.01 }], W, 'poly', { seg: 20 }); k.loft([{ y: -0.26, x: 0.07, z: 0.02, oz: -0.1 }, { y: -0.14, x: 0.1, z: 0.05, oz: -0.085 }, { y: 0.0, x: 0.112, z: 0.075, oz: -0.05 }, { y: 0.09, x: 0.098, z: 0.09, oz: -0.03 }], W, 'poly', { seg: 18 }); for (const s of [-1, 1]) k.loft([{ y: -0.2, x: 0.012, z: 0.02 }, { y: -0.06, x: 0.018, z: 0.03 }, { y: 0.08, x: 0.022, z: 0.03, ox: -s * 0.015 }], 0xe0d8d0, 'poly', { at: [s * 0.1, 0, 0.03], seg: 8 }); },
  k => { HAIR[0](k); k.sph(0, 0.09, -0.13, 0.05, W, 'poly', { n: 12, m: 9 }); },
  k => { HAIR[0](k); for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 0.03 + (i % 5) * 0.018; k.cyl(Math.sin(a) * r, 0.13 - r * 0.35, Math.cos(a) * r - 0.01, 0.022, 0.002, 0.07, i % 2 ? W : 0xc8c0b8, 'poly', { r: [Math.cos(a) * 0.9, 0, -Math.sin(a) * 0.9], n: 6 }); } },
];
const TOR = [{ y: -0.03, x: 0.166, z: 0.112, c: 0.55 }, { y: 0.0, x: 0.168, z: 0.114, c: 0.85 }, { y: 0.09, x: 0.156, z: 0.106 }, { y: 0.16, x: 0.158, z: 0.107, c: 0.88 }, { y: 0.24, x: 0.174, z: 0.115 }, { y: 0.33, x: 0.193, z: 0.123, oz: 0.004 }, { y: 0.41, x: 0.2, z: 0.114 }, { y: 0.47, x: 0.17, z: 0.098, oz: -0.004 }, { y: 0.51, x: 0.11, z: 0.08, oz: -0.004 }, { y: 0.532, x: 0.066, z: 0.068, c: 0.7 }];
const torso = K(k => { k.loft(TOR.map(r => ({ p: 2.5, ...r })), W, 'poly', { seg: 22 }); k.box(0, 0.25, 0.116, 0.028, 0.44, 0.012, 0xd8d8d8, 'poly', { r: [-0.02, 0, 0], b: 0.004 }); for (let i = 0; i < 5; i++) k.cyl(0, 0.07 + i * 0.085, 0.125, 0.006, 0.006, 0.006, 0x8a8a8a, 'poly', { ax: 'z', n: 8 }); k.box(0.09, 0.33, 0.112, 0.075, 0.08, 0.014, 0xd0d0d0, 'poly', { r: [0, 0.3, 0], b: 0.004 }); for (const s of [-1, 1]) k.box(s * 0.045, 0.5, 0.065, 0.065, 0.035, 0.02, 0xe0e0e0, 'poly', { r: [-0.5, s * 0.5, s * 0.5], b: 0.006 }); });
const jacketG = K(k => { k.loft(TOR.map((r, i) => ({ p: 2.5, ...r, y: i ? r.y + 0.006 : -0.13, x: r.x * 1.13 + 0.006, z: r.z * 1.14 + 0.006, c: i === 1 ? 0.75 : 1 })), W, 'poly', { seg: 22, cap: false, from: 0.42, to: Math.PI * 2 - 0.42 }); for (const s of [-1, 1]) { k.box(s * 0.075, 0.42, 0.115, 0.05, 0.15, 0.014, 0xd0d0d0, 'poly', { r: [-0.25, s * 0.35, s * 0.25], b: 0.005 }); k.box(s * 0.12, 0.03, 0.12, 0.09, 0.05, 0.012, 0xc0c0c0, 'poly', { r: [0, s * 0.45, 0], b: 0.004 }); } });
const pelvis = K(k => { k.loft([{ y: -0.13, x: 0.13, z: 0.09, c: 0.8 }, { y: -0.06, x: 0.16, z: 0.112 }, { y: 0.0, x: 0.163, z: 0.11 }, { y: 0.045, x: 0.158, z: 0.107 }], W, 'poly', { seg: 20 }); k.cyl(0, 0.025, 0, 0.164, 0.163, 0.04, 0x3a2a20, 'poly', { s: [1, 1, 0.68], n: 22 }); k.box(0, 0.025, 0.113, 0.05, 0.038, 0.012, 0xd8c890, 'poly'); for (const s of [-1, 1]) k.box(s * 0.09, -0.05, -0.1, 0.09, 0.09, 0.014, 0xc8c8c8, 'poly', { b: 0.004 }); });
const neckG = K(k => k.loft([{ y: 0.48, x: 0.062, z: 0.066, oz: -0.004 }, { y: 0.53, x: 0.052, z: 0.056 }, { y: 0.62, x: 0.05, z: 0.055, oz: 0.004 }], W, 'poly', { seg: 14 }));
const limb = (r, o = {}) => K(k => k.loft(r.map(([y, x, c]) => ({ y, x, z: x * (o.z || 1), c: c ?? 1 })), W, 'poly', { seg: 14, sub: 2 })); // y .5 is the root of the limb
const upperG = limb([[-0.55, 0.02], [-0.5, 0.044], [-0.3, 0.05, 0.86], [-0.05, 0.053], [0.15, 0.056, 0.9], [0.36, 0.062], [0.5, 0.062], [0.62, 0.045], [0.68, 0.01]]), foreG = limb([[-0.55, 0.018], [-0.5, 0.033], [-0.42, 0.034, 0.7], [-0.36, 0.034], [-0.05, 0.042], [0.25, 0.048], [0.48, 0.046, 0.88], [0.56, 0.03]]);
const thighG = limb([[-0.55, 0.035], [-0.5, 0.062, 0.86], [-0.3, 0.068], [-0.1, 0.076, 0.92], [0.15, 0.085], [0.35, 0.093, 0.94], [0.5, 0.092], [0.58, 0.06]]), shinG = limb([[-0.52, 0.055, 0.7], [-0.48, 0.06], [-0.38, 0.054, 0.88], [-0.15, 0.058], [0.15, 0.066], [0.36, 0.063, 0.88], [0.5, 0.064], [0.57, 0.035]]);
const shoeG = K(k => { k.box(0, -0.038, 0.012, 0.098, 0.028, 0.285, 0x5a5a5a, 'poly', { b: 0.012 }); k.loft([{ y: -0.03, x: 0.044, z: 0.13, oz: 0.012, p: 2.8 }, { y: 0.0, x: 0.045, z: 0.125, oz: 0.008, p: 2.6 }, { y: 0.03, x: 0.042, z: 0.09, oz: -0.018 }, { y: 0.06, x: 0.044, z: 0.055, oz: -0.05 }, { y: 0.1, x: 0.047, z: 0.055, oz: -0.052 }], W, 'poly', { seg: 16 }); k.sph(0, -0.008, 0.095, 0.046, 0xc8c8c8, 'poly', { s: [0.98, 0.72, 1], n: 12, m: 8 }); for (let i = 0; i < 4; i++) k.box(0, 0.028 + i * 0.014, 0.052 - i * 0.022, 0.05, 0.006, 0.01, 0xd8d0b8, 'poly', { r: [-0.6, 0, 0], b: 0.002 }); });
const hand = (s, grip) => K(k => {
  if (grip) { k.box(0, -0.01, -0.012, 0.05, 0.085, 0.045, W, 'poly', { b: 0.015 }); for (let i = 0; i < 4; i++) { k.box(s * 0.012, 0.024 - i * 0.021, 0.024, 0.052, 0.019, 0.026, W, 'poly', { b: 0.008 }); k.box(-s * 0.02, 0.024 - i * 0.021, 0.008, 0.02, 0.019, 0.04, 0xe8e8e8, 'poly', { b: 0.007 }); } k.box(s * 0.018, 0.04, 0.012, 0.02, 0.022, 0.06, W, 'poly', { b: 0.008 }); k.cyl(0, -0.02, -0.05, 0.03, 0.028, 0.05, 0xd8d8d8, 'poly', { ax: 'z', n: 12 }); }
  else { k.box(0, 0, 0, 0.068, 0.078, 0.028, W, 'poly', { b: 0.012 }); for (let i = 0; i < 4; i++) { const x = (i - 1.5) * 0.0175, l = [0.035, 0.041, 0.039, 0.03][i]; k.box(x, 0.036 + l / 2, 0.003, 0.0145, l, 0.017, W, 'poly', { b: 0.006, r: [0.15, 0, -x * 4] }); k.box(x * 1.25, 0.036 + l * 1.35, 0.013, 0.013, l * 0.85, 0.015, 0xd8d0c8, 'poly', { b: 0.006, r: [0.7, 0, -x * 4] }); } k.box(s * 0.042, 0.01, 0.01, 0.018, 0.055, 0.02, W, 'poly', { b: 0.007, r: [0.3, 0, -s * 0.6] }); }
});

export class Characters {
  constructor(scene) {
    this.scene = scene; const g = textures.gore(), P = (geo, mat, n = 1, o = {}) => { const m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = !o.eye; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; if (!o.fixed) m.setColorAt(0, _c.set(W)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; };
    const M = (o, side) => patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: side || THREE.FrontSide, ...o }), { solid: false, byPos: true, veil: false }), gore = M({ ...g, roughness: 0.9 }), goreD = M({ ...g, roughness: 0.9 }, THREE.DoubleSide), clean = M({ roughness: 0.82 }), cleanD = M({ roughness: 0.7 }, THREE.DoubleSide), eye = new THREE.MeshBasicMaterial();
    const set = (mat, matD, n, z) => { const o = { torso: P(torso, mat, n), jacket: P(jacketG, matD, n), pelvis: P(pelvis, mat, n), neck: P(neckG, mat, n), head: P(headGeo(z), mat, n), upper: P(upperG, mat, 2 * n), fore: P(foreG, mat, 2 * n), thigh: P(thighG, mat, 2 * n), shin: P(shinG, mat, 2 * n), shoe: P(shoeG, clean, 2 * n), hand0: P(hand(1, 0), mat, n), hand1: P(hand(-1, 0), mat, n), fist0: P(hand(1, 1), mat, n), fist1: P(hand(-1, 1), mat, n) }; HAIR.forEach((h, i) => { o['hair' + i] = P(K(h), clean, n); }); return o; };
    this.z = set(gore, goreD, MAX, true); this.p = set(clean, cleanD, TEAM, false); this.z.belly = P(new THREE.SphereGeometry(1, 18, 14).scale(0.19, 0.2, 0.17), M({ ...g, roughness: 0.7, vertexColors: false }), MAX); this.z.eye = P(new THREE.SphereGeometry(0.0125, 7, 6), eye, 2 * MAX, { eye: 1 });
    for (const [k, id] of [['helm', 'helmet'], ['armor', 'vest']]) { const m = modelOf(id).parts[0]; this.z[k] = P(m.geo, m.mat, MAX, { fixed: 1 }); }
    this.all = [...Object.values(this.z), ...Object.values(this.p)]; this.gear = {};
    this.strings = Array.from({ length: TEAM }, () => { const l = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)), new THREE.LineBasicMaterial({ color: 0xd8d0b8 })); l.frustumCulled = false; scene.add(l); return l; });
  }
  begin() { for (const m of this.all) m.count = 0; for (const k in this.gear) this.gear[k].visible = false; for (const l of this.strings) l.visible = false; }
  end() { for (const m of this.all) { m.visible = m.count > 0; if (!m.count) continue; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } }
  add(part, local, col, flash) { const m = this.S[part]; if (m.count >= m.instanceMatrix.count) return; _m.multiplyMatrices(_r, local); m.setMatrixAt(m.count, _m); if (m.instanceColor) { _c.copy(col); if (flash > 0) { _c.r += flash * 0.8; _c.g += flash * 0.4; _c.b += flash * 0.4; } m.setColorAt(m.count, _c); } m.count++; }
  seg(part, a, b, col, fl, w = 1) { _d.subVectors(b, a); const l = _d.length() || 1e-3; _d.divideScalar(l); _q.setFromUnitVectors(UP, _d.negate()); _p.addVectors(a, b).multiplyScalar(0.5); this.add(part, _k2.compose(_p, _q, _s.set(w, l, w)), col, fl); }
  at(part, p, q, s, col, fl) { this.add(part, _k2.compose(p, q, typeof s === 'number' ? _s.setScalar(s) : s), col, fl); }
  joint(a, t, l1, l2, pl) { // elbow / knee position; clamps t to reach
    _d.subVectors(t, a); let d = _d.length() || 1e-3; _d.divideScalar(d); const mx = (l1 + l2) * 0.995; if (d > mx) { d = mx; t.copy(a).addScaledVector(_d, d); }
    d = Math.max(d, Math.abs(l1 - l2) + 0.02); const c = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - c * c));
    _k.copy(pl).addScaledVector(_d, -pl.dot(_d)).normalize(); return J.copy(a).addScaledVector(_d, c).addScaledVector(_k, h);
  }
  // A full item model carried by the player: hand = weapon frame, else fixed to the body.
  wear(id, p, q, s = 1, slot = id) { const key = this.who + slot; let g = this.gear[key]; if (!g) { g = this.gear[key] = wornMesh(id); g.matrixAutoUpdate = false; this.scene.add(g); } g.visible = true; g.matrix.multiplyMatrices(_r, _k2.compose(p, q, _s.setScalar(s))); g.matrixWorldNeedsUpdate = true; return g; }
  draw(e, time) {
    const o = e.look, S = e.scale, dead = e.dead ? Math.min(1, e.deadT / 0.5) : 0, k = Math.max(ease(dead), e.down > 0 ? ease(clamp(Math.min((1.6 - e.down) * 5, e.down * 1.6), 0, 1)) : 0), fl = Math.max(0, e.flash || 0) * 1.5, F = o.fat || 1, z = !e.player, sit = e.sit; this.S = z ? this.z : this.p; this.who = (e.id ?? 'me') + ':';
    _e.set(0, e.yaw, 0, 'YXZ'); if (k) { _e.x = -H * k * e.fall; _e.z = k * (o.seed - 0.5) * 0.5; } if (sit) _e.z = sit.roll || 0; _q.setFromEuler(_e);
    _r.compose(_p.set(e.x, e.y + k * 0.13 * S - (z ? Math.max(0, (e.deadT || 0) - 11) * 0.25 : 0), e.z), _q, _s.set(S * o.wide, S, S * o.wide));
    const sp = sit ? 0 : Math.min(e.vis || 0, 7) * (1 - k), cr = e.crouch || 0, st = Math.min(0.42, sp * 0.105) / S, ph = e.phase, lurch = z ? Math.sin(ph) * 0.05 : 0, br = Math.sin(time * 1.9 + o.seed * 9) * 0.004;
    const c = Math.cos(e.yaw), s = Math.sin(e.yaw), mx = e.mx * c - e.mz * s, mz = e.mx * s + e.mz * c; // movement in body space
    hip.set(lurch, 0.93 - Math.abs(Math.cos(ph)) * st * 0.09 - (z ? 0.03 : 0.02) - cr * 0.34, -cr * 0.12); if (sit) hip.set(0, sit.y + 0.09, sit.z);
    const sw = e.sw > 0 ? 1 - e.sw : -1, swing = sw >= 0 ? ease(clamp((sw - 0.22) / 0.4, 0, 1)) : 0, wind = sw >= 0 ? (sw < 0.22 ? sw / 0.22 : Math.max(0, 1 - (sw - 0.62) / 0.38)) : 0;
    const lean = sit ? 0.3 : (z ? o.lean + sp * 0.035 : mz * sp * 0.02 + 0.05 + cr * 0.55 + (sw >= 0 ? swing * wind * 0.2 : 0)) * (1 - k); neck.set(hip.x - lurch * 0.4 + (z ? o.tilt * 0.12 : mx * sp * 0.01), hip.y + 0.53 - (1 - Math.cos(lean)) * 0.5, hip.z + Math.sin(lean) * 0.55);
    const tw = z ? Math.sin(ph) * 0.14 + (e.atk > 0 ? Math.sin((1 - e.atk) * Math.PI) * 0.35 * (o.seed > 0.5 ? 1 : -1) : 0) : sw >= 0 && !e.stab ? mix(-0.55, 0.6, swing) * wind : e.hold === 'bow' ? -0.75 * (0.4 + 0.6 * (e.draw || 0)) : e.hold === 'long' ? -0.3 : 0; twist.setFromAxisAngle(UP, tw);
    _d.subVectors(neck, hip).normalize(); _q2.setFromUnitVectors(UP, _d).multiply(twist); const body = _q2.clone(), at = (y, zz = 0) => v2.set(0, y, zz).applyQuaternion(body).add(hip);
    this.at('pelvis', at(-0.01), body, _k3.set(F, 1, F), o.pants, fl); this.at('torso', at(br), body, _k3.set((F + 1) / 2, 1, (F + 1) / 2 * (1 + br * 4)), o.shirt, fl); this.at('neck', at(0), body, 1, o.skin, fl);
    if (F > 1.2) this.at('belly', at(0.14, 0.05), body, _k3.set(F, F * 0.85, F * 1.05), o.shirt, fl); if (o.jacket) this.at('jacket', at(0), body, _k3.set((F + 1) / 2, 1, (F + 1) / 2), o.jacket, fl); if (o.riot) this.at('armor', at(0.24), body, _k3.set(1.02, 1.05, 1.02), W, 0);
    // head
    head.copy(at(0.69, 0.015)); _e.set((z ? -lean * 0.6 + 0.1 : -cr * 0.35) + k * 0.4, z ? Math.sin(time * 0.9 + o.seed * 9) * 0.25 : -tw * 0.85, z ? o.tilt : 0); const hq = _q.setFromEuler(_e).clone().multiply(twist), onHead = (x, y, w) => _p3.set(x, y, w).applyQuaternion(hq).add(head);
    if (!e.headless) {
      this.at('head', head, hq, 1.04, o.skin, fl); const g = e.gear || {}, covered = o.riot || g.head && g.head !== 'headlamp'; if (o.hair && !covered) this.at('hair' + (o.style || 0), onHead(0, 0.002, -0.002), hq, 1.04, o.hair, fl); if (z && o.riot) this.at('helm', onHead(0, 0.025, 0), hq, 1, W, 0);
      if (z && !e.dead) for (const x of [-0.0375, 0.0375]) this.at('eye', onHead(x, 0.013, 0.114), hq, 1, o.eye, 0);
      if (!z) { if (g.head) this.wear(g.head, onHead(0, g.head === 'headlamp' ? 0.055 : g.head === 'motohelmet' ? 0.012 : 0.03, 0.002), hq, g.head === 'motohelmet' ? 1.06 : 1); if (g.face) this.wear(g.face, onHead(0, -0.15, 0.05), hq, 0.95); }
    }
    if (!z && e.gear) { const g = e.gear; if (g.body && ITEMS[g.body]) { if (g.body === 'vest') this.wear('vest', at(0.24), body, 1.03); else if (g.body === 'lifejacket') this.wear('lifejacket', at(0.02, 0.03), body); else this.at('jacket', at(0), body, 1.02, LEATHER, fl); } if (g.back) this.wear(g.back, at(0.04, -0.23), body, 0.95); }
    // legs
    for (const i of [0, 1]) {
      const sd = i ? 1 : -1, p = ph + i * Math.PI, limp = z && i || e.limp && i ? 0.65 : 1, f = Math.cos(p) * st * limp, lift = Math.max(0, -Math.sin(p)) * (z ? 0.1 : 0.19) * Math.min(1, sp / 1.5) * limp;
      A.set(sd * 0.095 * F + hip.x, hip.y - 0.04, hip.z); if (sit) { T.set(sd * (sit.feet?.[0] ?? 0.17), sit.feet?.[1] ?? 0.34, sit.feet?.[2] ?? 0.02); if (sit.pedal !== undefined) { T.y += Math.sin(sit.pedal + i * Math.PI) * 0.15; T.z += Math.cos(sit.pedal + i * Math.PI) * 0.15; } } else T.set(sd * (0.115 + k * 0.1 + cr * 0.05) * F + mx * f, 0.09 + lift + k * 0.03, mz * f + (z ? 0 : (sd > 0 ? -0.08 - cr * 0.1 : 0.1 + cr * 0.12) * (1 - Math.min(1, sp))) + k * (i ? 0.16 : 0)); pole.set(sd * (0.12 + cr * 0.4), 0, 1); this.joint(A, T, 0.42, 0.42, pole);
      this.seg('thigh', A, J, o.pants, fl, F); this.seg('shin', J, T, o.pants, fl); _q.setFromAxisAngle(_k3.set(1, 0, 0), lift * 2.2); this.at('shoe', _p3.set(T.x, T.y - 0.035, T.z + 0.05), _q, 1, o.shoe, fl);
    }
    // what the player holds decides where the hands go
    const hold = z || sit ? null : e.hold || 'none', drop = cr * 0.3; let two = false;
    if (!z && !sit) {
      const r = e.recoil || 0, rl = e.reload > 0 ? Math.sin(e.reload * Math.PI) : 0, run = clamp((sp - 5) / 1.5, 0, 1) * (e.aiming ? 0 : 1); _e.set(0, 0, 0, 'YXZ');
      if (hold === 'pistol') { wp.set(-0.03, 1.36 - rl * 0.1 - run * 0.16, 0.5 - r * 0.06 - run * 0.14); _e.set(-r * 0.3 + run * 0.7 + rl * 0.2, 0, rl * 0.5); two = !e.light; lp.set(0.028 + rl * 0.08, -0.045 - rl * 0.1, -0.004); }
      else if (hold === 'long') { wp.set(-0.105 + run * 0.06, 1.3 - run * 0.12, 0.23 - r * 0.05); _e.set(-r * 0.07 + run * 0.45 + rl * 0.25, run * 0.75 + rl * 0.15, rl * 0.45); two = true; lp.set(0, 0.03, e.sup || 0.28).multiplyScalar(1 - rl * 0.55); lp.y -= rl * 0.13; }
      else if (hold === 'bow') { wp.set(0.06, 1.36, 0.56); _e.set(0, 0, -0.22); }
      else if (hold === 'one' || hold === 'two') {
        const b = hold === 'two'; two = b; lp.set(0, 0, -0.13);
        if (sw >= 0 && e.stab) { const t = Math.sin(clamp(sw / 0.7, 0, 1) * Math.PI); wp.set(-0.16 + t * 0.08, 1.2 + t * 0.08, 0.2 + t * 0.42); _e.set(0.05, 0.12 * t, 0); }
        else if (sw >= 0 && e.over) { const a = mix(-2.35, 0.75, swing); wp.set(-0.08, 1.24 - Math.sin(a) * 0.36 * wind, 0.16 + Math.cos(a) * 0.32); _e.set(mix(-0.9, a, wind), 0, 0); }
        else if (sw >= 0) { const dir = e.back ? -1 : 1, a = mix(-1.75, 1.25, swing) * dir; wp.set(Math.sin(a) * 0.4, 1.24 - swing * 0.14, 0.12 + Math.cos(a) * 0.36); wp.lerp(_k3.set(-0.22, 1.08, 0.28), 1 - wind); _e.set(mix(-0.9, -0.05 + swing * 0.25, wind), a * wind * 1.05, dir * 0.4 * wind); }
        else if (e.block) { wp.set(-0.24, 1.36, 0.36); _e.set(-0.25, 1.25, 0); lp.set(0, 0, b ? 0.36 : 0.3); two = true; }
        else { wp.set(b ? -0.12 : -0.25, 1.06 + Math.sin(ph * 2) * sp * 0.003, b ? 0.26 : 0.27); _e.set(b ? -1.0 : -0.75, b ? -0.35 : -0.1, 0); }
      } else { const t = e.thr > 0 ? 1 - e.thr : -1; wp.set(-0.24, 1.1, 0.3); if (t >= 0) { const a = mix(-2.4, 0.6, ease(t)); wp.set(-0.17, 1.4 - Math.sin(a) * 0.25, 0.05 + Math.cos(a) * 0.4); } }
      if (e.shove > 0) { const t = Math.sin(e.shove * Math.PI) * 0.24; wp.z += t; } if (e.use > 0) { wp.set(-0.1, 1.2 + Math.sin(time * 9) * 0.02, 0.26); two = true; lp.set(0.12, 0.0, 0.02); }
      wp.y -= drop; wp.z += cr * 0.1; wq.setFromEuler(_e);
    }
    const atk = e.atk > 0 ? Math.sin((1 - e.atk) * Math.PI) : 0;
    for (const i of [0, 1]) {
      const sd = i ? 1 : -1; let grip = false; sh.copy(v2.set(sd * 0.2 * (F + 1) / 2, 0.445, 0).applyQuaternion(body).add(hip));
      if (z) { const w = Math.sin(time * 1.7 + i * 2 + o.seed * 20) * 0.05; T.set(sd * (0.17 + w), neck.y - 0.42 + o.reach[i] * 0.3 + w + atk * 0.3 * (1 - 2 * (e.atk < 0.5 ? 1 : 0)), neck.z + 0.3 + o.reach[i] * 0.2 + atk * 0.1); if (!e.alert) T.set(sd * 0.27, 0.86 + w * 0.5, 0.08 + Math.cos(ph + i * Math.PI) * 0.09); if (o.scream && e.scream > 0) T.set(sd * 0.55, 1.35, -0.05); pole.set(sd * 0.7, -0.8, -0.2); }
      else if (sit) { T.set(sd * (sit.hands?.[0] ?? 0.32), sit.hands?.[1] ?? 1.03, sit.hands?.[2] ?? 0.24); grip = true; pole.set(sd * 0.8, -0.6, 0); if (sit.gun && !i) { wp.set(-0.12, 1.36, 0.42); T.copy(wp); wq.identity(); } }
      else { pole.set(sd * 0.6, -1, 0); const right = !i; if (hold === 'bow') { grip = true; if (right) { T.set(0, 0, -0.14 - (e.draw || 0) * 0.42).applyQuaternion(wq).add(wp); pole.set(-1, 0.1, -0.4); } else T.copy(wp); } else if (right) { T.copy(wp); grip = hold !== 'none' || e.use > 0; if (hold === 'none') T.set(-0.27, 0.9 - drop, 0.08 + Math.cos(ph) * st * 0.6); } else if (two) { T.copy(lp).applyQuaternion(wq).add(wp); grip = true; } else if (e.light) { T.set(0.17, 1.2 - drop, 0.38); grip = true; } else T.set(0.26, (hold === 'none' ? 0.9 : 1.02) - drop, 0.14 - Math.cos(ph) * st * 0.6 + (hold === 'none' ? 0 : 0.08)); if (e.shove > 0 && !right) { T.set(0.12, 1.32 - drop, 0.36 + Math.sin(e.shove * Math.PI) * 0.26); grip = false; } }
      if (k) T.lerp(_p3.set(sd * (0.5 + o.reach[i] * 0.15), 1.45 + (i ? 0.35 : -0.2), 0.05), k);
      const want = !z && i === (hold === 'bow' ? 1 : 0) ? _p4.copy(T) : null; this.joint(sh, T, 0.3, 0.28, pole); if (want) wp.add(T).sub(want); // the weapon goes where the hand can really reach
      this.seg('upper', sh, J, o.sleeve ? o.jacket || o.shirt : o.skin, fl, (F + 1) / 2); this.seg('fore', J, T, o.long ? o.jacket || o.shirt : o.skin, fl);
      _d.subVectors(T, J).normalize(); if (grip) this.at('fist' + i, T, wq, 1, o.glove && (!e.gear || e.gear.hands) ? o.glove : o.skin, fl); else { _q.setFromUnitVectors(UP, _d); this.at('hand' + i, _p3.copy(T).addScaledVector(_d, 0.03), _q, 1, o.glove && (!e.gear || e.gear.hands) ? o.glove : o.skin, fl); }
      if (!z && i && e.light && !two && !sit && hold !== 'bow' && !k) this.wear(e.light, _p3.copy(T).add(_k3.set(0, e.light === 'oillamp' ? -0.3 : 0.01, 0.05)), ID, 1, 'L' + e.light);
    }
    if (!z && e.item && !k && (!sit || sit.gun)) { this.wear(e.item, wp, wq, 1); e.wm ??= new THREE.Matrix4(); e.wm.multiplyMatrices(_r, _k2.compose(wp, wq, _s.setScalar(1)));
      if (hold === 'bow') { const l = this.strings.find(l => !l.visible) || this.strings[0], a = l.geometry.attributes.position, d = -0.115 - (e.draw || 0) * 0.42; [[0, 0.73, -0.11], [0, 0, d], [0, -0.73, -0.11]].forEach((q, i) => { _p.set(...q).applyMatrix4(e.wm); a.setXYZ(i, _p.x, _p.y, _p.z); }); a.needsUpdate = true; l.visible = true; if (e.nocked) { _p3.set(0.005, 0.03, d + 0.36).applyQuaternion(wq).add(wp); this.wear('arrow1', _p3, wq); } }
      if (e.nocked && e.item === 'crossbow') { _p3.set(0, 0.066, 0.2).applyQuaternion(wq).add(wp); this.wear('bolt1', _p3, wq); } }
  }
}
const _k2 = new THREE.Matrix4(), _k3 = v(), _p3 = v(), _p4 = v(), v2 = v(), ID = Q();

const col = h => new THREE.Color(h), any = a => a[Math.floor(Math.random() * a.length)];
const SH = [0x4d5a66, 0x7a4a3c, 0x5f6b4c, 0x8a8478, 0x3b4654, 0x6b3a44, 0x9a8a5e, 0x2f3d38, 0xa8a090, 0x54708a].map(col), JK = [0x2a2c30, 0x3a2a20, 0x35443a, 0x4a4238, 0x26344a, 0x6a2a24].map(col), PT = [0x2c3440, 0x3d3a34, 0x4a4438, 0x23262b, 0x5a5648].map(col), SK = [0x8a9a7a, 0x9aa08a, 0x7d8c78, 0xa39a86, 0x6f7f70].map(col), HR = [0x1a1512, 0x3a2a1c, 0x5a5048, 0x12100f, 0x8a7a60].map(col);
const BLACK = col(0x15140f), LEATHER = col(0x3a2016);
export function zombieLook(type) {
  const l = { seed: Math.random(), shirt: any(SH), pants: any(PT), skin: any(SK), hair: Math.random() < 0.85 ? any(HR) : null, style: Math.floor(Math.random() * 4), jacket: Math.random() < 0.38 ? any(JK) : null, shoe: any([BLACK, col(0x4a3526), col(0x8a8a86)]), eye: new THREE.Color(5, 2.2, 0.5), lean: 0.12 + Math.random() * 0.22, tilt: (Math.random() - 0.5) * 0.7, reach: [0.4 + Math.random() * 0.6, 0.3 + Math.random() * 0.7], sleeve: Math.random() < 0.88, long: Math.random() < 0.4, wide: 0.94 + Math.random() * 0.14, fat: 1 }; if (l.jacket) l.sleeve = l.long = true;
  if (type === 'runner') Object.assign(l, { lean: 0.5, wide: 0.88, eye: new THREE.Color(8, 0.5, 0.2), shirt: col(0x7a2a22), jacket: null });
  if (type === 'brute') Object.assign(l, { fat: 1.35, wide: 1.12, skin: col(0x8f7a70), eye: new THREE.Color(8, 1, 0.2), shirt: col(0x3a3f45), hair: null, jacket: null });
  if (type === 'bloater') Object.assign(l, { fat: 1.65, skin: col(0x8fae4a), shirt: col(0x7f9a45), eye: new THREE.Color(2, 7, 0.8), hair: null, jacket: null });
  if (type === 'riot') Object.assign(l, { riot: true, shirt: col(0x1c222a), pants: col(0x1a1e24), jacket: null, sleeve: true, long: true, glove: BLACK, shoe: BLACK, wide: 1.06 });
  if (type === 'screamer') Object.assign(l, { scream: true, wide: 0.84, skin: col(0xc8c4b4), hair: col(0x100e0d), style: 1, shirt: col(0xb8b4a8), eye: new THREE.Color(6, 6, 7), jacket: null });
  return l;
}
export const playerLook = { seed: 0.5, shirt: col(0x74886f), pants: col(0x5a6674), skin: col(0xc99a78), hair: col(0x2a1c14), style: 3, shoe: col(0x4a3422), sleeve: true, long: true, glove: BLACK, wide: 1, fat: 1, reach: [0, 0], tilt: 0, lean: 0 };
// Teammates get their own jacket and trousers.
export const mateLook = i => ({ ...playerLook, ...[{}, { shirt: col(0xb0673c), pants: col(0x3f4650), style: 1 }, { shirt: col(0x4c7496), pants: col(0x6b5a48), style: 2 }, { shirt: col(0xb79a45), pants: col(0x43503f), style: 0 }][i % 4] });
