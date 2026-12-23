// What people wear, fitted to each body: where a bag or a helmet sits, and straps and belts laid taut over the clothes.
import * as THREE from 'three';
import { N, PELVIS, CHEST, HEAD, CLAV, ARM } from './anim.js';
import { modelOf, ITEMS } from './items.js';

const Q = 2.2, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t, ramp = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }; // bodies store positions as (p - (0, 1, 0)) / 2.2
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = v => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const joint = (b, i) => [b.bind[i * 7], b.bind[i * 7 + 1], b.bind[i * 7 + 2]];

// ---------- the clothes round the trunk at rest, in metres ----------
function trunk(b) {
  if (b.trunk) return b.trunk; const { position: p, aJ, aW } = b.attr, n = p.count, P = new Float32Array(n * 3), J = new Uint8Array(n * 4), W = new Float32Array(n * 4), own = new Uint8Array(n), I = b.index.array, T = [];
  for (let i = 0; i < n; i++) { P[i * 3] = p.getX(i) * Q; P[i * 3 + 1] = p.getY(i) * Q + 1; P[i * 3 + 2] = p.getZ(i) * Q; J.set([aJ.getX(i), aJ.getY(i), aJ.getZ(i), aJ.getW(i)], i * 4); W.set([aW.getX(i), aW.getY(i), aW.getZ(i), aW.getW(i)], i * 4); let s = 0, arm = 0; for (let k = 0; k < 4; k++) { const j = J[i * 4 + k], w = W[i * 4 + k]; if (j <= CHEST || CLAV.includes(j)) s += w; else if (ARM.includes(j)) arm += w; } own[i] = s + arm > 0.6 && arm < 0.75 ? 1 : 0; }
  for (let t = 0; t < I.length; t += 3) if (own[I[t]] && own[I[t + 1]] && own[I[t + 2]]) T.push(I[t], I[t + 1], I[t + 2]); return b.trunk = { P, J, W, T };
}
// The first of it that a ray from o along d meets: how far, and there.
function hit(s, o, d, far) {
  const { P, T } = s; let best = null; for (let t = 0; t < T.length; t += 3) {
    const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2], e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2], px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-12) continue;
    const k = 1 / det, tx = o[0] - P[a], ty = o[1] - P[a + 1], tz = o[2] - P[a + 2], u = (tx * px + ty * py + tz * pz) * k; if (u < 0 || u > 1) continue; const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) * k; if (v < 0 || u + v > 1) continue; const l = (e2x * qx + e2y * qy + e2z * qz) * k; if (l > 0 && l < far) { far = l; best = { l, t, u, v }; }
  } return best;
}
function weights(s, h) { const w = new Float32Array(N); [1 - h.u - h.v, h.u, h.v].forEach((k, c) => { const i = s.T[h.t + c] * 4; for (let n = 0; n < 4; n++) if (s.J[i + n] < N) w[s.J[i + n]] += s.W[i + n] * k; }); return w; }
const chain = (pts, u) => { const n = pts.length - 1, x = clamp(u, 0, 1) * n, i = Math.min(n - 1, Math.floor(x)), t = x - i, p = k => pts[clamp(k, 0, n)], [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)]; return b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t)); };

// A line pulled taut over the clothes. guides: [a point outside, the point inside it looks for]. from, to: where it is tied; without them it is a ring.
function lace(b, guides, from, to, n = 44) {
  const s = trunk(b), ring = !from, O = guides.map(g => g[0]), I = guides.map(g => g[1]), R = []; if (ring) { O.push(O[0]); I.push(I[0]); }
  for (let i = 0; i < n; i++) { const u = i / (ring ? n : n - 1), o = chain(O, u), q = chain(I, u), d = unit(sub(q, o)), L = Math.hypot(...sub(q, o)), h = hit(s, o, d, L); R.push({ q, out: d.map(v => -v), r: h ? L - h.l : 0.02, w: h ? weights(s, h) : null }); }
  const at = i => add(R[i].q, R[i].out, R[i].r); for (let k = 0; k < 160; k++) for (let i = 0; i < n; i++) { const a = i ? at(i - 1) : ring ? at(n - 1) : from, c = i < n - 1 ? at(i + 1) : ring ? at(0) : to, T = unit(sub(c, a)), o = R[i].out, m = add(o, T, -dot(o, T)), e = dot(o, m); if (e < 0.02) continue; const h = Math.min(dot(sub(a, R[i].q), m) / e, 0.5); if (h > R[i].r) R[i].r = h; }
  for (let i = 0; i < n; i++) if (!R[i].w) { let k = 1; while (k < n && !(R[(i + k) % n].w || R[(i - k + n) % n].w)) k++; R[i].w = (R[(i + k) % n].w || R[(i - k + n) % n].w || new Float32Array(N).fill(0).fill(1, CHEST, CHEST + 1)).slice(); }
  let rows = R.map((r, i) => ({ p: at(i), n: r.out, w: r.w })); const chest = () => new Float32Array(N).fill(1, CHEST, CHEST + 1); if (!ring) { const free = (a, c, k) => [1, 2, 3].map(j => ({ p: a.p.map((v, i) => mix(v, c[i], j / 3)), n: a.n, w: chest(), free: 1 })).slice(0, k); rows = [...free(rows[0], from, 3).reverse(), ...rows, ...free(rows.at(-1), to, 3)]; }
  for (let k = 0; k < 4; k++) rows = rows.map((r, i) => { const a = rows[i - 1] || (ring ? rows.at(-1) : r), c = rows[i + 1] || (ring ? rows[0] : r); return { ...r, w: r.free ? r.w : r.w.map((v, j) => (a.w[j] + 2 * v + c.w[j]) / 4), n: unit(add(add(a.n, r.n, 2), c.n)) }; });
  return { rows, ring, s };
}
// That line as a strap: width and thickness along it, lying on what is under its edges. Colours by how far across and along.
function strap(l, width, thick, tone) {
  const { rows, ring, s } = l, n = rows.length, X = [-1, -0.55, 0, 0.55, 1], p = [], c = [], J = [], W = [], I = []; const H = rows.map((r, i) => { const a = rows[i - 1] || (ring ? rows[n - 1] : r), d = rows[i + 1] || (ring ? rows[0] : r), T = r.T = unit(sub(d.p, a.p)); r.N = unit(sub(r.n, T.map(v => v * dot(r.n, T)))); r.B = cross(T, r.N); const w = width(i / (n - 1)) / 2; return X.map(x => { if (r.free) return 0; const h = hit(s, add(add(r.p, r.B, x * w), r.N, 0.07), r.N.map(v => -v), 0.1), y = h ? 0.07 - h.l : -0.03; return y > 0 ? Math.min(y, 0.02) : Math.max(y * 0.5, -0.008); }); });
  rows.forEach((r, i) => {
    const u = i / (n - 1), w = width(u) / 2, th = thick(u), hs = X.map((_, k) => { const a = H[i - 1] || (ring ? H[n - 1] : H[i]), d = H[i + 1] || (ring ? H[0] : H[i]); return Math.max(H[i][k], (a[k] + H[i][k] + d[k]) / 3); }); const put = (x, y, k) => { const v = add(add(r.p, r.B, x * w), r.N, y); p.push(v[0] / Q, (v[1] - 1) / Q, v[2] / Q); c.push(...tone(u, x).map(q => q * k)); const o = [...r.w].map((q, j) => [q, j]).sort((a, b) => b[0] - a[0]).slice(0, 4), t = o.reduce((a, b) => a + b[0], 0) || 1; J.push(...o.map(q => q[1])); W.push(...o.map(q => q[0] / t)); };
    put(-1, hs[0] - 0.004, 0.5); X.forEach((x, k) => put(x, hs[k] + th * (Math.abs(x) === 1 ? 0.7 : 1) + 0.002, Math.abs(x) === 1 ? 0.72 : 1)); put(1, hs[4] - 0.004, 0.5);
  });
  const m = X.length + 2, turns = ring ? n : n - 1; for (let i = 0; i < turns; i++) for (let k = 0; k < m - 1; k++) { const a = i * m + k, d = (i + 1) % n * m + k; I.push(a, d, a + 1, a + 1, d, d + 1); }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(I); g.computeVertexNormals(); return { p, n: [...g.attributes.normal.array], c, J, W, I };
}
function merge(parts) {
  const o = { p: [], n: [], c: [], J: [], W: [], I: [] }; for (const q of parts) { const at = o.p.length / 3; for (const k of ['p', 'n', 'c', 'J', 'W']) for (const v of q[k]) o[k].push(v); for (const i of q.I) o.I.push(i + at); }
  return { attr: { position: new THREE.Float32BufferAttribute(o.p, 3), normal: new THREE.Float32BufferAttribute(o.n, 3), color: new THREE.Float32BufferAttribute(o.c, 3), aJ: new THREE.Float32BufferAttribute(o.J, 4), aW: new THREE.Float32BufferAttribute(o.W, 4) }, index: new THREE.Uint16BufferAttribute(o.I, 1) };
}

// ---------- where things sit ----------
// How a bag lies against the back, and a belt round the waist: a place and a size at rest, on one bone.
export function seat(b, id) {
  const all = b.seats ??= {}; if (all[id]) return all[id]; const s = trunk(b), m = modelOf(id), S = joint(b, ARM[0]), k = b.hip / 0.895, back = m.hooks && !/bumbag|toolbelt/.test(id);
  if (back) { // the plane that touches the back at the shoulder blades and at the small of it
    const y0 = S[1] - 0.055 * k, out = (lo, hi) => { let z = 9, y = 0; for (let i = 0; i <= 5; i++) for (const x of [-0.09, -0.05, 0.05, 0.09]) { const Y = mix(lo, hi, i / 5), h = hit(s, [x, Y, -0.6], [0, 0, 1], 0.6); if (h && h.l - 0.6 < z) { z = h.l - 0.6; y = Y; } } return [y, z]; }, a = out(y0 - 0.1, y0 + 0.03), c = out(y0 - 0.33, y0 - 0.22), t = clamp(Math.atan2(c[1] - a[1], a[0] - c[0]), -0.12, 0.2);
    const z = Math.min(a[1] + (y0 - a[0]) * -Math.tan(t), c[1] + (y0 - c[0]) * -Math.tan(t)) + 0.012; return all[id] = { bone: CHEST, p: [0, y0, z], q: [Math.sin(-t / 2), 0, 0, Math.cos(t / 2)], s: [1, 1, 1], tilt: -t };
  }
  const y = joint(b, PELVIS)[1] + 0.085 * k, f = hit(s, [0, y, 0.6], [0, 0, -1], 0.9), r = hit(s, [0, y, -0.6], [0, 0, 1], 0.9), z1 = f ? 0.6 - f.l : 0.12, z0 = r ? r.l - 0.6 : -0.12, zc = (z0 + z1) / 2, w = [1, -1].map(d => { const h = hit(s, [d * 0.5, y, zc], [-d, 0, 0], 0.5); return h ? 0.5 - h.l : 0.17; }), W = (w[0] + w[1]) / 2;
  return all[id] = { bone: PELVIS, p: [0, y, z1 + 0.004], q: [0, 0, 0, 1], s: id === 'toolbelt' ? [(W + 0.008) / 0.17, 1, ((z1 - z0) / 2 + 0.006) / 0.125] : [1, 1, 1], tilt: 0, zc, half: [W, (z1 - z0) / 2] };
}
const lin = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
// The straps of a bag on this body, or null.
export function straps(b, id) {
  const m = modelOf(id), h = m.hooks; if (!h) return null; const at = seat(b, id), S = joint(b, ARM[0]), k = b.hip / 0.895, xs = S[0] / 0.21, y = S[1], col = lin(m.strap ?? 0x17191c), web = lin(0x121417), c = Math.cos(at.tilt), n = Math.sin(at.tilt), hook = ([x, Y, z], d) => [x * d, at.p[1] + Y * c - z * n, at.p[2] + Y * n + z * c], G = l => l.map(([a, q]) => [[a[0] * xs, y + a[1] * k, a[2]], [q[0] * xs, y + q[1] * k, q[2]]]);
  if (id === 'toolbelt' || id === 'bumbag') {
    const [w, d] = at.half, P = a => [[Math.sin(a) * 0.5, at.p[1], at.zc + Math.cos(a) * 0.5], [Math.sin(a) * 0.02, at.p[1], at.zc + Math.cos(a) * 0.02]];
    if (id === 'toolbelt') return merge([strap(lace(b, Array.from({ length: 24 }, (_, i) => P(i / 24 * 2 * Math.PI)), null, null, 64), () => 0.046, () => 0.005, () => col)]);
    const L = hook(h[0], 1), R = hook(h[0], -1), a0 = Math.atan2(w * 0.95, d * 0.55); return merge([strap(lace(b, Array.from({ length: 20 }, (_, i) => P(mix(a0, 2 * Math.PI - a0, i / 19))), L, R, 54), () => 0.03, () => 0.003, () => web)]);
  }
  if (h.length > 1) return merge([1, -1].map(d => strap(lace(b, G([[[d * 0.075, 0.12, -0.3], [d * 0.085, -0.07, -0.03]], [[d * 0.1, 0.24, -0.16], [d * 0.1, -0.08, -0.03]], [[d * 0.118, 0.28, 0], [d * 0.115, -0.09, -0.02]], [[d * 0.125, 0.2, 0.2], [d * 0.12, -0.1, -0.01]], [[d * 0.128, 0.02, 0.32], [d * 0.122, -0.12, 0]], [[d * 0.14, -0.12, 0.32], [d * 0.13, -0.17, 0]], [[d * 0.24, -0.22, 0.24], [d * 0.1, -0.24, 0]], [[d * 0.32, -0.29, 0.06], [d * 0.08, -0.29, 0]], [[d * 0.3, -0.33, -0.1], [d * 0.08, -0.33, -0.01]]]), hook(h[0], d), hook(h[1], d)), u => mix(0.054, 0.024, ramp(0.55, 0.68, u)) * mix(0.9, 1, xs), u => mix(0.01, 0.003, ramp(0.58, 0.68, u)), u => u > 0.63 ? web : col)));
  const flat = id === 'rwbbag', end = flat ? [-0.12 * xs, at.p[1] - 0.12, at.p[2] + 0.02] : hook(h[0], -1); // one strap over the left shoulder and under the right arm
  return merge([strap(lace(b, G([[[0.085, 0.14, -0.3], [0.09, -0.07, -0.03]], [[0.1, 0.26, -0.14], [0.1, -0.09, -0.03]], [[0.108, 0.3, 0.02], [0.1, -0.1, -0.02]], [[0.1, 0.16, 0.26], [0.09, -0.1, 0]], ...(flat ? [[[0.06, -0.06, 0.34], [0.05, -0.12, 0]], [[-0.02, -0.17, 0.34], [-0.015, -0.18, 0]], [[-0.11, -0.25, 0.3], [-0.06, -0.24, 0]], [[-0.26, -0.31, 0.2], [-0.08, -0.29, 0]], [[-0.33, -0.34, 0.02], [-0.08, -0.32, -0.01]], [[-0.3, -0.35, -0.12], [-0.08, -0.33, -0.02]]] : [[[0.06, -0.04, 0.34], [0.05, -0.1, 0]], [[-0.02, -0.13, 0.34], [-0.015, -0.14, 0]], [[-0.12, -0.2, 0.3], [-0.06, -0.19, 0]], [[-0.27, -0.23, 0.18], [-0.08, -0.215, 0]], [[-0.33, -0.21, 0.02], [-0.08, -0.2, -0.01]], [[-0.3, -0.16, -0.12], [-0.08, -0.155, -0.02]]])]), hook(h[0], 1), end, 52), () => flat ? 0.03 : 0.045, () => flat ? 0.003 : 0.005, () => col)]);
}
// The rest: helmets, masks, vests. A place, a size and the bone that carries it.
export function fitted(b, id) {
  const all = b.fits ??= {}; if (all[id]) return all[id]; const m = modelOf(id), h = skull(b), at = (bone, p, s, more) => all[id] = { bone, p, q: [0, 0, 0, 1], s: typeof s === 'number' ? [s, s, s] : s, ...more }; const [x, z] = h.half;
  if (m.worn && ITEMS[id].slot !== 'body') return at(HEAD, h.p, h.s);
  if (id === 'helmet' || id === 'hardhat') return at(HEAD, [0, h.brow, h.p[2]], [(x + 0.019) / 0.128, (h.top - h.brow + 0.014) / (id === 'helmet' ? 0.148 : 0.135), (z + 0.02) / 0.15]);
  if (id === 'motohelmet') return at(HEAD, h.p, [(x + 0.034) / 0.142, 0.95, (z + 0.034) / 0.162]);
  if (id === 'headlamp') return at(HEAD, [0, h.brow + 0.034, h.p[2]], [(x + 0.007) / 0.09, 1, (z + 0.008) / 0.11]);
  if (id === 'gasmask') return at(HEAD, [0, h.p[1] - 0.16, h.p[2] + 0.03], [1.12, 0.92, 1.05]);
  const c = chest(b); if (id === 'lifejacket' && !m.worn) return at(CHEST, [0, c.y - 0.36, c.z], [(c.x + 0.03) / 0.2, 1, (c.d + 0.04) / 0.14]);
  return at(CHEST, m.worn ? [0, c.y - 0.17, c.z] : [0, c.y - 0.2, c.z], m.worn ? [c.x / 0.18, 1, c.d / 0.13] : [(c.x + 0.022) / 0.2, 1, (c.d + 0.022) / 0.135]);
}
// Half the width and depth of the chest in its clothes, its middle, and the top of the shoulders.
function chest(b) {
  if (b.chest) return b.chest; const s = trunk(b), S = joint(b, ARM[0]), z0 = joint(b, CHEST)[2]; let f = -9, r = 9, x = 0; for (let i = 0; i <= 4; i++) { const y = S[1] - 0.06 - i * 0.055; for (const X of [-0.08, 0, 0.08]) { const a = hit(s, [X, y, 0.6], [0, 0, -1], 0.7), c = hit(s, [X, y, -0.6], [0, 0, 1], 0.7); if (a) f = Math.max(f, 0.6 - a.l); if (c) r = Math.min(r, c.l - 0.6); } if (i > 2) for (const d of [-1, 1]) { const h = hit(s, [d * 0.5, y, z0], [-d, 0, 0], 0.5); if (h) x = Math.max(x, 0.5 - h.l); } } return b.chest = { x, d: (f - r) / 2, z: (f + r) / 2, y: S[1] + 0.03 };
}
// Things on the head: the middle of the head at rest and how much bigger or smaller than 0.155 x 0.195 x 0.23 it is.
export function skull(b) { if (b.skull) return b.skull; const [, , , , , y = b.bind[36] + 0.09, z = 0.09] = b.box || [], m = y > 1.65; return b.skull = { p: [0, y + 0.008, z - 0.073], s: m ? [1.07, 1.05, 1.07] : [1.02, 1.02, 1.01], brow: y + 0.03, half: m ? [0.083, 0.106] : [0.079, 0.099], top: y + 0.127 }; }
