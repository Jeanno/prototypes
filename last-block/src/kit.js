// Modelling kit: merges bevelled boxes, lathes, extrusions and lofts into one geometry.
// Attribute pm = roughness, metalness, emission, and a number the material gives a meaning: vehicles.js what the vertex responds to, items the surface detail (DET).
import * as THREE from 'three';
import { patch } from './cut.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), cc = new Map();
export const lin = hex => { let c = cc.get(hex); if (!c) { const q = new THREE.Color(hex); cc.set(hex, c = [q.r, q.g, q.b]); } return c; };
export const FIN = { gun: [0.38, 0.75], blued: [0.42, 0.45], mould: [0.6, 0], burl: [0.42, 0], steel: [0.32, 0.9], chrome: [0.14, 1], iron: [0.6, 0.6], poly: [0.62, 0], rub: [0.92, 0], wood: [0.58, 0], cloth: [0.95, 0], nylon: [0.7, 0], web: [0.82, 0], hide: [0.52, 0], tarp: [0.44, 0], glass: [0.08, 0.1], paint: [0.3, 0.25], paper: [0.85, 0], gloss: [0.22, 0], food: [0.75, 0], glow: [0.6, 0, 2.5] };
export const DET = { cloth: 1, nylon: 1, web: 1, hide: 2, wood: 3, gun: 4, blued: 4, steel: 4, iron: 4, poly: 5, rub: 5, tarp: 6 }; // which layer of the detail texture a finish gets in the item material

// Box with softened edges for the vertex cost of a plain one: 24 vertices whose normals blend across the bevel.
export function chamfer(sx, sy, sz, b = 0.02) {
  const h = [sx / 2, sy / 2, sz / 2]; b = Math.min(b, h[0] * 0.8, h[1] * 0.8, h[2] * 0.8); const p = [], n = [], u = [], ix = [], id = {};
  for (let c = 0; c < 8; c++) { const s = [c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1]; for (let a = 0; a < 3; a++) { const q = [0, 1, 2].map(k => s[k] * (k === a ? h[k] : h[k] - b)); id[c * 3 + a] = p.length / 3; p.push(...q); const m = [0.0, 0, 0]; m[a] = s[a]; n.push(...m); u.push(a === 0 ? q[2] : q[0], a === 1 ? q[2] : q[1]); } }
  const tri = (i, j, k) => { const A = V().fromArray(p, i * 3), B = V().fromArray(p, j * 3), C = V().fromArray(p, k * 3), N = B.clone().sub(A).cross(C.clone().sub(A)); if (N.dot(A.add(B).add(C)) < 0) ix.push(i, k, j); else ix.push(i, j, k); };
  const quad = (a, b, c, d) => { tri(a, b, c); tri(b, d, c); }, bit = [1, 2, 4];
  for (let a = 0; a < 3; a++) { const [x, y] = [0, 1, 2].filter(k => k !== a); for (const s of [0, bit[a]]) quad(...[0, bit[x], bit[y], bit[x] | bit[y]].map(c => id[(c | s) * 3 + a])); for (const s of [0, bit[x]]) for (const t of [0, bit[y]]) quad(id[(s | t) * 3 + x], id[(s | t | bit[a]) * 3 + x], id[(s | t) * 3 + y], id[(s | t | bit[a]) * 3 + y]); }
  for (let c = 0; c < 8; c++) tri(id[c * 3], id[c * 3 + 1], id[c * 3 + 2]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); return g;
}
// Skin over cross sections. Ring: { y, x, z, ox, oz, p (squareness, 2 = ellipse), c (colour multiplier) }. Rings are splined together.
export function loft(rings, { seg = 18, sub = 3, cap = true, from = 0, to = Math.PI * 2 } = {}) {
  const K = ['y', 'x', 'z', 'ox', 'oz', 'p'], R = rings.map(r => ({ ox: 0, oz: 0, p: 2.3, c: [1, 1, 1], ...r, c: r.c === undefined ? [1, 1, 1] : typeof r.c === 'number' ? [r.c, r.c, r.c] : r.c })), rows = [];
  for (let i = 0; i < R.length - 1; i++) for (let s = 0; s < sub; s++) { const t = s / sub, [a, b, c, d] = [R[Math.max(0, i - 1)], R[i], R[i + 1], R[Math.min(R.length - 1, i + 2)]], o = {}; for (const k of K) { const lo = Math.min(b[k], c[k]), hi = Math.max(b[k], c[k]), v = 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3), e = (hi - lo) * 0.15; o[k] = Math.max(lo - e, Math.min(hi + e, v)); } o.c = t < 0.5 ? b.c : c.c; rows.push(o); }
  rows.push(R[R.length - 1]); const p = [], c = [], u = [], ix = [], w = seg + 1, full = to - from > 6.28;
  rows.forEach((r, j) => { for (let i = 0; i <= seg; i++) { const a = from + (to - from) * i / seg, s = Math.sin(a), k = Math.cos(a), q = 2 / r.p; p.push(r.ox + Math.sign(s) * Math.abs(s) ** q * r.x, r.y, r.oz + Math.sign(k) * Math.abs(k) ** q * r.z); c.push(...r.c); u.push(i / seg, j / (rows.length - 1)); } });
  const up = rows[rows.length - 1].y > rows[0].y; for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < seg; i++) { const a = j * w + i, b = a + 1, e = a + w, f = e + 1; if (up) ix.push(a, b, e, b, f, e); else ix.push(a, e, b, b, e, f); }
  if (cap && full) for (const j of [0, rows.length - 1]) { const o = p.length / 3, r = rows[j]; p.push(r.ox, r.y, r.oz); c.push(...r.c); u.push(0.5, 0.5); for (let i = 0; i < seg; i++) (j === 0) === up ? ix.push(o, j * w + i + 1, j * w + i) : ix.push(o, j * w + i, j * w + i + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); g.computeVertexNormals();
  if (full) { const N = g.attributes.normal; for (let j = 0; j < rows.length; j++) { const a = j * w, b = a + seg, v = V(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); } }
  return g;
}
export class Kit {
  constructor(det = false) { this.p = []; this.n = []; this.u = []; this.c = []; this.m = []; this.i = []; this.T = new THREE.Matrix4(); this.det = det; }
  geo(g, col = 0xffffff, fin = 'poly', { at = [0, 0, 0], r = [0, 0, 0], s = 1, rough, metal, glow, on = 0 } = {}) {
    const m = this.T.clone().multiply(new THREE.Matrix4().compose(V(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r, 'YXZ')), typeof s === 'number' ? V(s, s, s) : V(...s))), nm = new THREE.Matrix3().getNormalMatrix(m), P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color, o = this.p.length / 3, c = typeof col === 'number' ? lin(col) : col, f = FIN[fin], v = V();
    for (let k = 0; k < P.count; k++) { v.fromBufferAttribute(P, k).applyMatrix4(m); this.p.push(v.x, v.y, v.z); v.fromBufferAttribute(N, k).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z); this.u.push(U ? U.getX(k) : 0, U ? U.getY(k) : 0); this.c.push(c[0] * (C ? C.getX(k) : 1), c[1] * (C ? C.getY(k) : 1), c[2] * (C ? C.getZ(k) : 1)); this.m.push(rough ?? f[0], metal ?? f[1], glow ?? f[2] ?? 0, on || (this.det ? DET[fin] ?? 0 : 0)); }
    const flip = m.determinant() < 0, ix = g.index ? g.index.array : Array.from({ length: P.count }, (_, k) => k); for (let k = 0; k < ix.length; k += 3) this.i.push(o + ix[k], o + ix[k + (flip ? 2 : 1)], o + ix[k + (flip ? 1 : 2)]); return this;
  }
  box(x, y, z, sx, sy, sz, col, fin, o = {}) { return this.geo(chamfer(sx, sy, sz, o.b ?? Math.min(sx, sy, sz) * 0.18), col, fin, { ...o, at: [x, y, z] }); }
  // Cylinder along an axis: 'y' up, 'z' forward, 'x' sideways.
  cyl(x, y, z, r0, r1, h, col, fin, o = {}) { const a = o.ax || 'y', g = new THREE.CylinderGeometry(r1, r0, h, o.n || 14, 1, !!o.open); if (a === 'z') g.rotateX(Math.PI / 2); if (a === 'x') g.rotateZ(-Math.PI / 2); return this.geo(g, col, fin, { ...o, at: [x, y, z] }); }
  sph(x, y, z, r, col, fin, o = {}) { return this.geo(new THREE.SphereGeometry(r, o.n || 14, o.m || 10), col, fin, { ...o, at: [x, y, z] }); }
  tor(x, y, z, r, t, col, fin, o = {}) { return this.geo(new THREE.TorusGeometry(r, t, o.m || 8, o.n || 20, o.arc || 6.2832), col, fin, { ...o, at: [x, y, z] }); }
  // Turned profile [[radius, height], ...] around y.
  lathe(x, y, z, pts, col, fin, o = {}) { const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(Math.max(p[0], 1e-4), p[1])), o.n || 18); return this.geo(g, col, fin, { ...o, at: [x, y, z] }); }
  // Side silhouette [[z, y], ...] with thickness t across x. Points with a third value are curve control points.
  ext(pts, t, col, fin, o = {}) {
    const s = new THREE.Shape(), b = o.b ?? Math.min(0.008, t * 0.25); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) if (pts[i][2]) { s.quadraticCurveTo(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]); i++; } else s.lineTo(pts[i][0], pts[i][1]);
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(1e-3, t - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b * 0.8, bevelOffset: -b * 0.8, bevelSegments: 2, curveSegments: o.cs || 8 }).translate(0, 0, -t / 2 + b).rotateY(-Math.PI / 2); return this.geo(g, col, fin, o);
  }
  pipe(pts, r, col, fin, o = {}) { return this.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p)), !!o.closed), o.len || 18, r, o.n || 8, !!o.closed), col, fin, o); }
  loft(rings, col, fin, o = {}) { return this.geo(loft(rings, o), col, fin, o); }
  build() {
    const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.u, 2], ['color', this.c, 3], ['pm', this.m, 4]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(this.i); g.computeBoundingBox(); g.computeBoundingSphere(); return g;
  }
}
// Rounds off the shading where faces meet at less than about 40 degrees, and shares equal vertices.
Kit.prototype.smooth = function (cos = 0.76) {
  const { p: P, n: N, u: U, c: C, m: M, i: I } = this, m = P.length / 3, size = 2 << Math.ceil(Math.log2(m + 1)), head = new Int32Array(size).fill(-1), chain = new Int32Array(m), first = new Int32Array(m), peer = new Int32Array(m).fill(-1), last = new Int32Array(m), K = new Int32Array(m * 3), q = new Float32Array(N), to = new Int32Array(m), o = { p: [], n: [], u: [], c: [], m: [] };
  for (let v = 0; v < m; v++) { const x = K[v * 3] = Math.round(P[v * 3] * 2e4), y = K[v * 3 + 1] = Math.round(P[v * 3 + 1] * 2e4), z = K[v * 3 + 2] = Math.round(P[v * 3 + 2] * 2e4), h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 7 & size - 1; let f = head[h]; while (f >= 0 && (K[f * 3] !== x || K[f * 3 + 1] !== y || K[f * 3 + 2] !== z)) f = chain[f]; if (f < 0) { chain[v] = head[h]; head[h] = f = v; } else peer[last[f]] = v; first[v] = f; last[f] = v; }
  for (let f = 0; f < m; f++) if (first[f] === f && peer[f] >= 0) for (let v = f; v >= 0; v = peer[v]) { const a = v * 3; let x = 0, y = 0, z = 0; for (let w = f; w >= 0; w = peer[w]) { const b = w * 3; if (N[a] * N[b] + N[a + 1] * N[b + 1] + N[a + 2] * N[b + 2] > cos) { x += N[b]; y += N[b + 1]; z += N[b + 2]; } } const l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); q[a] = x * l; q[a + 1] = y * l; q[a + 2] = z * l; }
  for (let v = 0; v < m; v++) { const a = v * 3; let w = first[v]; for (; w !== v; w = peer[w]) { const b = w * 3; if (Math.abs(q[a] - q[b]) + Math.abs(q[a + 1] - q[b + 1]) + Math.abs(q[a + 2] - q[b + 2]) < 0.02 && Math.abs(C[a] - C[b]) + Math.abs(C[a + 1] - C[b + 1]) < 0.006 && M[v * 4] === M[w * 4]) break; } if (w !== v) { to[v] = to[w]; continue; } to[v] = o.p.length / 3; o.p.push(P[a], P[a + 1], P[a + 2]); o.n.push(q[a], q[a + 1], q[a + 2]); o.u.push(U[v * 2], U[v * 2 + 1]); o.c.push(C[a], C[a + 1], C[a + 2]); o.m.push(M[v * 4], M[v * 4 + 1], M[v * 4 + 2], M[v * 4 + 3]); }
  Object.assign(this, o); this.i = I.map(i => to[i]); return this;
};
// Darkens whatever other parts hem in: rays through a grid of the cells that hold something.
const RAYS = Array.from({ length: 22 }, (_, i) => { const y = 1 - (i + 0.5) / 11, r = Math.sqrt(1 - y * y); return [Math.cos(i * 2.39996) * r, y, Math.sin(i * 2.39996) * r]; });
Kit.prototype.shade = function (k = 0.75, { cell, far = 6 } = {}) {
  const { p: P, n: N, c: C, i: I } = this, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i++) { const a = i % 3; if (P[i] < lo[a]) lo[a] = P[i]; if (P[i] > hi[a]) hi[a] = P[i]; }
  const h = cell || Math.max(0.0015, Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 56), [dx, dy, dz] = [0, 1, 2].map(a => Math.floor((hi[a] - lo[a]) / h) + 1), G = new Uint8Array(dx * dy * dz);
  for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], n = Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)) / h * 1.3) || 1; for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, w = j / n; G[((P[a] + ux * u + vx * w - lo[0]) / h | 0) + dx * (((P[a + 1] + uy * u + vy * w - lo[1]) / h | 0) + dy * ((P[a + 2] + uz * u + vz * w - lo[2]) / h | 0))] = 1; } }
  for (let i = 0; i < P.length; i += 3) {
    const nx = N[i], ny = N[i + 1], nz = N[i + 2], x = (P[i] - lo[0]) / h + nx * 1.4, y = (P[i + 1] - lo[1]) / h + ny * 1.4, z = (P[i + 2] - lo[2]) / h + nz * 1.4; let s = 0, w = 0;
    for (let r = 0; r < 22; r++) { const a = RAYS[r][0], b = RAYS[r][1], c = RAYS[r][2], q = a * nx + b * ny + c * nz; if (q < 0.15) continue; w += q; for (let e = 0; e < far; e++) { const X = x + a * e, Y = y + b * e, Z = z + c * e; if (X < 0 || Y < 0 || Z < 0 || X >= dx || Y >= dy || Z >= dz) break; if (G[(X | 0) + dx * ((Y | 0) + dy * (Z | 0))]) { s += q * (1 - e / far); break; } } }
    const o = 1 - k * Math.min(1, s / w * 1.35); C[i] *= o; C[i + 1] *= o; C[i + 2] *= o;
  } return this;
};
// Surface detail as layers of one texture: slope in r and g, colour in b, roughness in a (0.5 = as it is). Layers: creased cloth, leather, wood grain along z, scratched metal, moulded plastic, crumpled woven plastic.
export const LAT = new Float32Array(4096); for (let i = 0, s = 11; i < 4096; i++) { s = s * 16807 % 2147483647; LAT[i] = s / 1073741823.5 - 1; }
export const mx = (a, b, t) => a + (b - a) * t;
const tile = (x, y, n, m, s) => { x *= n; y *= m; const a = Math.floor(x), b = Math.floor(y), h = (i, j) => LAT[(i + n) % n * 57 + (j + m) % m * 131 + s * 977 & 4095]; let u = x - a, v = y - b; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); return mx(mx(h(a, b), h(a + 1, b), u), mx(h(a, b + 1), h(a + 1, b + 1), u), v); }; // smooth noise that repeats, n by m lumps
const bend = (v, e) => Math.sqrt(v * v + e); // bulges with valleys between them; a small e makes them sharp
const LAYER = [ // [height, colour, roughness] at x, y in 0..1, and how steep
  [(x, y) => { const u = x + 0.05 * tile(x, y, 4, 4, 1), v = y + 0.05 * tile(x, y, 4, 4, 2), h = bend(tile(u, v, 4, 5, 3), 0.01) + 0.3 * bend(tile(u, v, 10, 11, 4), 0.012) + 0.05 * tile(x, y, 37, 37, 5); return [h, 1 + 0.12 * (h - 0.5) + 0.05 * tile(x, y, 61, 61, 6), 1 - 0.1 * (h - 0.5)]; }, 0.034],
  [(x, y) => { const u = x + 0.02 * tile(x, y, 9, 9, 1), v = y + 0.02 * tile(x, y, 9, 9, 2), h = 0.35 * bend(tile(u, v, 26, 26, 3), 0.02) + 0.8 * bend(tile(u, v, 6, 6, 4), 0.003); return [h, 0.9 + 0.22 * h + 0.12 * tile(x, y, 3, 3, 5), 1.16 - 0.3 * h]; }, 0.013],
  [(x, y) => { const g = y + 0.03 * tile(x, y, 2, 3, 1), h = 0.5 * tile(x, g, 2, 44, 2) + 0.35 * tile(x, g, 5, 96, 3) + 0.4 * tile(x, g, 1, 11, 4); return [h, 1 + 0.2 * h, 1 - 0.18 * h]; }, 0.007],
  [(x, y) => { const h = 0.5 * tile(x, y, 7, 7, 1) + 0.4 * tile(x, y, 19, 19, 2), s = Math.max(0, tile(x + y * 0.6, y - x * 0.2, 3, 64, 3) - 0.72) * 3 + Math.max(0, tile(y * 0.9 + x * 0.3, x, 4, 64, 4) - 0.8) * 4; return [0.07 * h - s * 0.05, 1 + 0.16 * h + s * 0.7, 1 + 0.35 * h - s * 0.3]; }, 0.012],
  [(x, y) => { const h = 0.6 * tile(x, y, 6, 6, 1) + 0.4 * tile(x, y, 23, 23, 2); return [0.2 * h + 0.35 * tile(x, y, 58, 58, 3), 1 + 0.08 * h, 1 + 0.2 * h]; }, 0.012],
  [(x, y) => { const u = x + 0.04 * tile(x, y, 5, 5, 1), v = y + 0.04 * tile(x, y, 5, 5, 2), h = Math.abs(tile(u, v, 4, 4, 3)) + 0.5 * Math.abs(tile(u, v, 9, 9, 4)) + 0.1 * Math.abs(tile(u, v, 21, 21, 5)); return [h, 1 + 0.12 * (h - 0.6), 1 - 0.22 * (h - 0.6)]; }, 0.024],
];
let detail; const detailTex = () => detail ??= (() => {
  const S = 128, D = new Uint8Array(S * S * 4 * LAYER.length), c8 = v => Math.max(0, Math.min(255, Math.round(v * 127.5))); LAYER.forEach(([f, k], l) => { const a = Array.from({ length: S * S }, (_, i) => f(i % S / S, (i / S | 0) / S)); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const o = (l * S * S + y * S + x) * 4, h = (i, j) => a[(j + S) % S * S + (i + S) % S][0]; D[o] = c8(1 + (h(x + 1, y) - h(x - 1, y)) * S / 2 * k); D[o + 1] = c8(1 + (h(x, y + 1) - h(x, y - 1)) * S / 2 * k); D[o + 2] = c8(a[y * S + x][1]); D[o + 3] = c8(a[y * S + x][2]); } });
  const t = new THREE.DataArrayTexture(D, S, S, LAYER.length); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
})();
// The material of everything built with new Kit(true).
export function kitMat({ cutaway = true, veil = true } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true }); if (cutaway) patch(m, { solid: false, byPos: true, veil }); const prev = m.onBeforeCompile;
  m.onBeforeCompile = s => {
    if (cutaway) prev(s); s.uniforms.uDet = { value: detailTex() };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 pm; varying vec4 vPM; varying vec3 vKp, vKn; flat varying mat3 vKm;')
      .replace('#include <color_vertex>', `#include <color_vertex>
        vPM = pm; vKp = position; vKn = normal; vKm = normalMatrix;
        #ifdef USE_INSTANCING
        vKm = normalMatrix * mat3(instanceMatrix);
        #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vPM; varying vec3 vKp, vKn; flat varying mat3 vKm; uniform mediump sampler2DArray uDet; const float KS[7] = float[](1., 3.1, 8., 6.5, 5., 8., 3.3);')
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = vPM.x; vec3 dn = vec3(0.);
        if (vPM.w > .5) { float l = floor(vPM.w - .5), s = KS[int(vPM.w + .5)]; vec3 a = vKn * vKn; a *= a; a /= a.x + a.y + a.z;
          vec4 X = texture(uDet, vec3(vKp.zy * s, l)), Y = texture(uDet, vec3(vKp.zx * s + .37, l)), Z = texture(uDet, vec3(vKp.xy * s + .71, l)), t = (X * a.x + Y * a.y + Z * a.z) * 2.;
          dn = vec3(0., X.g - .5, X.r - .5) * a.x + vec3(Y.g - .5, 0., Y.r - .5) * a.y + vec3(Z.r - .5, Z.g - .5, 0.) * a.z; dn = vKm * dn * 2.; diffuseColor.rgb *= t.b; roughnessFactor = clamp(roughnessFactor * t.a, .05, 1.); }`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPM.y;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(normal - (dn - normal * dot(normal, dn)) * faceDirection);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vPM.z;');
  };
  m.customProgramCacheKey = () => 'kit' + cutaway + veil; return m;
}

// ---------- curved bodywork ----------
// Smooth curve through [[t, v], ...] that never overshoots its points.
export function curve(pts) {
  if (typeof pts === 'function') return pts; if (typeof pts === 'number') return () => pts;
  const a = [...pts].sort((p, q) => p[0] - q[0]), n = a.length, h = [], d = [], m = []; if (n < 2) return () => a[0][1];
  for (let i = 0; i < n - 1; i++) { h.push(Math.max(1e-7, a[i + 1][0] - a[i][0])); d.push((a[i + 1][1] - a[i][1]) / h[i]); }
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 3 * (h[i - 1] + h[i]) / ((2 * h[i] + h[i - 1]) / d[i - 1] + (h[i] + 2 * h[i - 1]) / d[i]));
  return t => { if (t <= a[0][0]) return a[0][1]; if (t >= a[n - 1][0]) return a[n - 1][1]; let i = 0; while (t > a[i + 1][0]) i++; const k = (t - a[i][0]) / h[i], k2 = k * k, k3 = k2 * k; return a[i][1] * (2 * k3 - 3 * k2 + 1) + h[i] * m[i] * (k3 - 2 * k2 + k) + a[i + 1][1] * (3 * k2 - 2 * k3) + h[i] * m[i + 1] * (k3 - k2); };
}
export const nrm = v => { const l = Math.hypot(v[0], v[1], v[2] || 0) || 1; return v.map(x => x / l); };
// Shell over a stack of outlines seen from above, bottom to top; only the x >= 0 half, the rest is its mirror. Outline:
// { zf, zr: front and rear end, w: half width over z, y: height over z, cf / cr: corner size [x, z], bf / br: bow of the ends, k: corner squareness, n: rows up to the next outline, sharp }
// Meshes are { v: [[x, y, z, nx, ny, nz, u, y], ...], t: [i, j, k, ...] } with u = length around the reference outline from the front middle.
export class Skin {
  constructor(loops, { nf = 5, nc = 7, side = [0, 1], ref = 0, bend } = {}) {
    const L = loops.map(o => ({ cf: [0.2, 0.2], cr: [0.2, 0.2], bf: 0, br: 0, k: 0.56, n: 1, ...o, w: curve(o.w), y: curve(o.y) })), ns = side.length;
    const end = (o, s) => { const z0 = s > 0 ? o.zf : o.zr, b = s > 0 ? o.bf : o.br, [dx, dz] = s > 0 ? o.cf : o.cr, zc = z0 - s * (b + dz), wc = o.w(zc), xc = Math.max(0, wc - dx), out = []; for (let i = 0; i < nf; i++) out.push([xc * i / nf, z0 - s * b * (i / nf) ** 2]);
      const T0 = nrm([1, xc > 1e-4 ? -2 * s * b / xc : 0]), T1 = nrm([(o.w(zc - s * 0.03) - wc) / 0.03, -s]), A = [xc, z0 - s * b], D = [wc, zc], B = [A[0] + T0[0] * dx * o.k, A[1] + T0[1] * dx * o.k], E = [D[0] - T1[0] * dz * o.k, D[1] - T1[1] * dz * o.k];
      for (let i = 0; i < nc; i++) { const t = i / nc, u = 1 - t; out.push([0, 1].map(q => u * u * u * A[q] + 3 * u * u * t * B[q] + 3 * u * t * t * E[q] + t * t * t * D[q])); } return [out, zc]; };
    const ring = o => { const [f, za] = end(o, 1), [r, zb] = end(o, -1), p = [...f, ...side.map(t => { const z = za + (zb - za) * t; return [o.w(z), z]; }), ...r.reverse()]; return p.map(([x, z]) => [x, o.y(z, x), z]); };
    const R = L.map(ring), nCol = R[0].length, rows = [], at = []; this.cols = nCol; this.zone = { f: [0, nf + nc], s: [nf + nc, nf + nc + ns - 1], r: [nf + nc + ns - 1, nCol - 1] };
    const segs = []; let s0 = 0; for (let i = 1; i < L.length; i++) if (L[i].sharp || i === L.length - 1) { segs.push([s0, i]); s0 = i; }
    this.seg = []; for (const [a, b] of segs) {
      const start = rows.length; for (let i = a; i < b; i++) { if (i > a || a === 0) at[i] = rows.length; else at[i] = rows.length; for (let j = 0; j < L[i].n; j++) rows.push({ i, t: j / L[i].n, p: [] }); } rows.push({ i: b - 1, t: 1, p: [] }); if (b === L.length - 1) at[b] = rows.length - 1;
      for (let c = 0; c < nCol; c++) { const T = [0]; for (let i = a + 1; i <= b; i++) T.push(T[T.length - 1] + 1e-5 + Math.hypot(...[0, 1, 2].map(q => R[i][c][q] - R[i - 1][c][q]))); const f = [0, 1, 2].map(q => curve(T.map((t, i) => [t, R[a + i][c][q]]))); for (let r = start; r < rows.length; r++) { const w = rows[r], k = w.i - a, t = T[k] + (T[k + 1] - T[k]) * w.t; w.p.push(f.map(g => g(t))); } }
      this.seg.push([start, rows.length - 1]);
    }
    this.rows = rows; this.at = at; if (bend) for (const w of rows) w.p.forEach((p, c) => bend(p, w.i + w.t, c));
    const rf = R[ref]; this.ref = []; let u = 0; rf.forEach((p, i) => { if (i) u += Math.hypot(p[0] - rf[i - 1][0], p[2] - rf[i - 1][2]); this.ref.push([p[0], p[2], u]); }); this.len = u;
    for (const [a, b] of this.seg) for (let r = a; r <= b; r++) { const w = rows[r]; w.n = w.p.map((p, c) => { const g = (q, k) => k < 0 || k >= nCol ? [-q[k < 0 ? 1 : nCol - 2][0], q[k < 0 ? 1 : nCol - 2][1], q[k < 0 ? 1 : nCol - 2][2]] : q[k], l = g(w.p, c - 1), m = g(w.p, c + 1), d = rows[Math.max(a, r - 1)].p[c], e = rows[Math.min(b, r + 1)].p[c], U = [m[0] - l[0], m[1] - l[1], m[2] - l[2]], E = [e[0] - d[0], e[1] - d[1], e[2] - d[2]], N = [U[1] * E[2] - U[2] * E[1], U[2] * E[0] - U[0] * E[2], U[0] * E[1] - U[1] * E[0]]; return Math.hypot(...N) < 1e-9 ? null : nrm(N); }); }
    for (const w of rows) w.n = w.n.map((n, c) => n || w.n[c - 1] || w.n[c + 1] || [0, 1, 0]);
  }
  // distance around the reference outline, from the front middle to the point nearest to (x, z)
  u(x, z) { let b = 1e9, o = 0; const R = this.ref; for (let i = 1; i < R.length; i++) { const [ax, az, au] = R[i - 1], [bx, bz, bu] = R[i], dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)), e = (ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2; if (e < b) { b = e; o = au + (bu - au) * t; } } return o; }
  // part of the shell between outlines a and b, and columns c0 to c1
  part(a, b, c0 = 0, c1 = this.cols - 1) {
    const m = { v: [], t: [] }; for (const [s, e] of this.seg) { const r0 = Math.max(s, this.at[a]), r1 = Math.min(e, this.at[b]); if (r1 <= r0) continue; const o = m.v.length, w = c1 - c0 + 1; for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const p = this.rows[r].p[c], n = this.rows[r].n[c]; m.v.push([...p, ...n, this.u(p[0], p[2]), p[1]]); }
      for (let r = 0; r < r1 - r0; r++) for (let c = 0; c < w - 1; c++) { const i = o + r * w + c, q = [i, i + 1, i + w, i + w + 1]; const A = m.v[q[0]], B = m.v[q[3]], C = m.v[q[1]], D = m.v[q[2]]; if ((A[0] - B[0]) ** 2 + (A[1] - B[1]) ** 2 + (A[2] - B[2]) ** 2 < (C[0] - D[0]) ** 2 + (C[1] - D[1]) ** 2 + (C[2] - D[2]) ** 2) m.t.push(q[0], q[1], q[3], q[0], q[3], q[2]); else m.t.push(q[0], q[1], q[2], q[1], q[3], q[2]); } }
    return m;
  }
}
// Cuts a mesh along f(vertex) = 0. Returns [inside (f < 0), outside, edge segments [[a, b], ...]].
export function split(m, f) {
  const n = m.v.length, d = m.v.map(f), I = { v: [], t: [] }, O = { v: [], t: [] }, mi = new Map(), cut = new Map(), edge = [];
  const put = (M, k, p) => { const q = M === I ? k : -1 - k; let i = mi.get(q); if (i === undefined) mi.set(q, i = M.v.push(p) - 1); return i; }, old = (M, i) => put(M, i * 2, m.v[i]);
  const mix = (a, b, t) => { const o = a.map((x, i) => x + (b[i] - x) * t), l = Math.hypot(o[3], o[4], o[5]) || 1; o[3] /= l; o[4] /= l; o[5] /= l; return o; };
  const mid = (i, j) => { const a = Math.min(i, j), b = Math.max(i, j), k = a * n + b; let c = cut.get(k); if (!c) { let lo = 0, hi = 1, dl = d[a], dh = d[b], t = dl / (dl - dh), p = mix(m.v[a], m.v[b], t); for (let s = 0; s < 3; s++) { const e = f(p); if (Math.abs(e) < 2e-4) break; if (e < 0 === dl < 0) { lo = t; dl = e; } else { hi = t; dh = e; } t = lo + (hi - lo) * Math.max(0.05, Math.min(0.95, dl / (dl - dh))); p = mix(m.v[a], m.v[b], t); } c = { p, k: cut.size * 2 + 1 }; cut.set(k, c); } return c; };
  for (let q = 0; q < m.t.length; q += 3) {
    const t = [m.t[q], m.t[q + 1], m.t[q + 2]], s = t.map(i => d[i] < 0), c = +s[0] + +s[1] + +s[2]; if (c === 0 || c === 3) { const M = c ? I : O; M.t.push(...t.map(i => old(M, i))); continue; }
    const l = s.findIndex(x => x === (c === 1)), a = t[l], b = t[(l + 1) % 3], e = t[(l + 2) % 3], P = mid(a, b), Q = mid(a, e), A = c === 1 ? I : O, B = c === 1 ? O : I; A.t.push(old(A, a), put(A, P.k, P.p), put(A, Q.k, Q.p)); B.t.push(put(B, P.k, P.p), old(B, b), old(B, e), put(B, P.k, P.p), old(B, e), put(B, Q.k, Q.p)); edge.push(c === 1 ? [P.p, Q.p] : [Q.p, P.p]);
  }
  return [I, O, edge];
}
// Signed distances in a plane, negative inside.
export const sd = {
  circ: (x, y, r) => (a, b) => Math.hypot(a - x, b - y) - r,
  box: (x, y, hx, hy, r = 0) => (a, b) => { const p = Math.abs(a - x) - hx + r, q = Math.abs(b - y) - hy + r; return Math.hypot(Math.max(p, 0), Math.max(q, 0)) + Math.min(Math.max(p, q), 0) - r; },
  // closed polygon with corners rounded by r
  poly: (pts, r = 0) => {
    let P = pts, area = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; area += a[0] * b[1] - b[0] * a[1]; } if (area < 0) P = [...P].reverse();
    if (r) { const E = P.map((a, i) => { const b = P[(i + 1) % P.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; return [a[0] + n[0] * r, a[1] + n[1] * r, b[0] - a[0], b[1] - a[1]]; }); P = E.map((e, i) => { const p = E[(i + E.length - 1) % E.length], x = p[2] * e[3] - p[3] * e[2]; if (Math.abs(x) < 1e-9) return [e[0], e[1]]; const t = ((e[0] - p[0]) * e[3] - (e[1] - p[1]) * e[2]) / x; return [p[0] + p[2] * t, p[1] + p[3] * t]; }); }
    const n = P.length; return (x, y) => { let d = 1e9, s = 1; for (let i = 0, j = n - 1; i < n; j = i++) { const a = P[i], b = P[j], ex = b[0] - a[0], ey = b[1] - a[1], wx = x - a[0], wy = y - a[1], t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1e-9))); d = Math.min(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2); const c = y >= a[1], e = y < b[1], g = ex * wy > ey * wx; if (c && e && g || !c && !e && !g) s = -s; } return s * Math.sqrt(d) - r; };
  },
  and: (...f) => (x, y) => Math.max(...f.map(g => g(x, y))), or: (...f) => (x, y) => Math.min(...f.map(g => g(x, y))), not: f => (x, y) => -f(x, y),
};
// Adds a mesh and its mirror image. uv(vertex, side) and tone(vertex, side) replace the texture coordinates and the colour; push moves it along its normals.
Kit.prototype.mesh = function (m, col = 0xffffff, fin = 'poly', { on = 0, rough, metal, glow, push = 0, sides = [1, -1], uv, tone } = {}) {
  const c = typeof col === 'number' ? lin(col) : col, f = FIN[fin]; for (const s of sides) { const o = this.p.length / 3; for (const v of m.v) { this.p.push(s * (v[0] + v[3] * push), v[1] + v[4] * push, v[2] + v[5] * push); this.n.push(s * v[3], v[4], v[5]); this.u.push(...(uv ? uv(v, s) : [v[6], v[7]])); this.c.push(...(tone ? tone(v, s) : c)); this.m.push(rough ?? f[0], metal ?? f[1], glow ?? f[2] ?? 0, on || (this.det ? DET[fin] ?? 0 : 0)); } for (let i = 0; i < m.t.length; i += 3) if (s > 0) this.i.push(o + m.t[i], o + m.t[i + 1], o + m.t[i + 2]); else this.i.push(o + m.t[i], o + m.t[i + 2], o + m.t[i + 1]); } return this;
};
// Band from cut edges towards off(vertex): the return of a panel around a hole.
export function flange(edge, off) {
  const m = { v: [], t: [] }; for (const [a, b] of edge) { const A = off(a), B = off(b), p = [a, b, B, A], u = [0, 1, 2].map(i => b[i] - a[i]), w = [0, 1, 2].map(i => A[i] - a[i]), n = nrm([u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]), o = m.v.length; for (const q of p) m.v.push([q[0], q[1], q[2], ...n, a[6], a[7]]); m.t.push(o, o + 1, o + 2, o, o + 2, o + 3); } return m;
}
// Rounded block: e = 1 is an ellipsoid, towards 0 a box. sx, sy, sz are half sizes.
Kit.prototype.pod = function (x, y, z, sx, sy, sz, col, fin, o = {}) {
  const e = o.e ?? 0.45, n = o.n || 16, m = o.m || 10, w = (a, q) => Math.sign(a) * Math.abs(a) ** q, p = [], N = [], u = [], ix = [];
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const f = (j / m - 0.5) * Math.PI, a = i / n * Math.PI * 2, cf = Math.cos(f), sf = Math.sin(f), ca = Math.cos(a), sa = Math.sin(a); p.push(sx * w(cf, e) * w(ca, e), sy * w(sf, e), sz * w(cf, e) * w(sa, e)); const v = V(w(cf, 2 - e) * w(ca, 2 - e) / sx, w(sf, 2 - e) / sy, w(cf, 2 - e) * w(sa, 2 - e) / sz).normalize(); N.push(v.x, v.y, v.z); u.push(i / n, j / m); }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); return this.geo(g, col, fin, { ...o, at: [x, y, z] });
};
