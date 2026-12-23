// Soft things: bags, padding, cloth. Shapes are distance fields f(x, y, z), negative inside, turned into meshes;
// webbing, zips and piping are laid on their surface.
import * as THREE from 'three';
import { Kit, FIN, DET, LAT, lin, curve, mx, nrm } from './kit.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Smooth noise, -1 to 1, one lump per unit, repeats every 16.
export function noise(x, y, z) {
  const a = Math.floor(x), b = Math.floor(y), c = Math.floor(z); let u = x - a, v = y - b, w = z - c; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); w *= w * (3 - 2 * w);
  const i = a & 15, I = a + 1 & 15, j = (b & 15) << 4, J = (b + 1 & 15) << 4, k = (c & 15) << 8, L = (c + 1 & 15) << 8;
  return mx(mx(mx(LAT[i | j | k], LAT[I | j | k], u), mx(LAT[i | J | k], LAT[I | J | k], u), v), mx(mx(LAT[i | j | L], LAT[I | j | L], u), mx(LAT[i | J | L], LAT[I | J | L], u), v), w);
}
// Cloth under pressure: round bulges with sharp valleys between them, about -0.5 to 0.6.
export const crease = (x, y, z) => { const a = noise(x, y, z), b = noise(x * 2.13 + 5, y * 2.13 + 3, z * 2.13); return Math.sqrt(a * a + 0.003) * 1.35 + Math.sqrt(b * b + 0.01) * 0.5 - 0.55; };
export const meet = (a, b, r) => { const p = a + r, q = b + r; return (p > 0 && q > 0 ? Math.sqrt(p * p + q * q) : Math.max(p, q)) - r; }; // inside both, the edge rounded by r
export const join = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }; // either, with a soft crease of width k
// Stuffed shape with a flat back at z = 0. w, d: half width and depth over y; y: bottom and top; r: radii of the corners at the bottom and top, and of the front and back edges; puff: how far the front bulges.
export const stuffed = ({ w, d, y: [y0, y1], r: [rb, rt, rf, rk], puff = 0, soft = 0.07 }) => { const W = curve(w), D = curve(d), c = (y0 + y1) / 2, h = (y1 - y0) / 2; return (x, y, z) => { const o = meet(Math.abs(x) - W(y), Math.abs(y - c) - h, y > c ? rt : rb), q = Math.max(0, Math.min(1, -o / soft)); return meet(meet(o, z - D(y) - puff * q * (2 - q), rf), -z, rk); }; };
// Round bar from a to b.
export const bar = ([ax, ay, az], [bx, by, bz], r) => { const dx = bx - ax, dy = by - ay, dz = bz - az, l = dx * dx + dy * dy + dz * dz; return (x, y, z) => { const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / l)); return Math.hypot(x - ax - dx * t, y - ay - dy * t, z - az - dz * t) - r; }; };

// Shape along z: rows of [z, y, half width, half height]; p: 2 is an ellipse, higher is squarer; r: rounding of the ends.
export const along = (rows, { p = 2.5, r = 0.004 } = {}) => { const c = i => curve(rows.map(q => [q[0], q[i]])), Y = c(1), X = c(2), H = c(3), z0 = Math.min(...rows.map(q => q[0])), z1 = Math.max(...rows.map(q => q[0])); return (x, y, z) => { const t = clamp(z, z0, z1), a = X(t), b = H(t); return meet(((Math.abs(x / a) ** p + Math.abs((y - Y(t)) / b) ** p) ** (1 / p) - 1) * Math.min(a, b), Math.abs(z - (z0 + z1) / 2) - (z1 - z0) / 2, r); }; };
// f turned about the x axis: its z axis points a radians below the horizon, its origin sits at (y, z).
export const lean = (f, y0, z0, a) => { const c = Math.cos(a), s = Math.sin(a); return (x, y, z) => f(x, (y - y0) * c + (z - z0) * s, (z - z0) * c - (y - y0) * s); };

const slope = (f, x, y, z, e = 0.0025) => { const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e), g = 1 / (4 * e); return [(a - b - c + d) * g, (-a - b + c + d) * g, (-a + b - c + d) * g]; };
export const onto = (f, p, n = 3) => { while (n--) { const g = slope(f, p[0], p[1], p[2]), d = f(p[0], p[1], p[2]) / Math.max(0.25, g[0] * g[0] + g[1] * g[1] + g[2] * g[2]); p[0] -= g[0] * d; p[1] -= g[1] * d; p[2] -= g[2] * d; } return nrm(slope(f, p[0], p[1], p[2])); }; // moves p to the surface, returns the normal
const AX = (sy, sz) => [[1, sy, sz], [sy, sz, 1], [sz, 1, sy]];
// The surface of f as a mesh with cells of size h. rough: a cheaper field close to f that finds the cells.
export function blob(f, lo, hi, h, rough = f) {
  const [nx, ny, nz] = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / h) + 1), G = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1), sy = nx, sz = nx * ny, v = [], t = [], C = [0, 1, sy, sy + 1, sz, sz + 1, sz + sy, sz + sy + 1], ax = AX(sy, sz);
  for (let k = 0, q = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) G[q++] = rough(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = i + j * sy + k * sz; let m = 0; for (let c = 0; c < 8; c++) if (G[o + C[c]] < 0) m |= 1 << c; if (m === 0 || m === 255) continue;
    let x = 0, y = 0, z = 0, n = 0; for (let c = 0; c < 8; c++) for (let b = 1; b < 8; b <<= 1) { if (c & b) continue; const A = G[o + C[c]], B = G[o + C[c | b]]; if (A < 0 === B < 0) continue; const s = A / (A - B); x += (c & 1) + (b === 1 ? s : 0); y += (c >> 1 & 1) + (b === 2 ? s : 0); z += (c >> 2) + (b === 4 ? s : 0); n++; }
    const p = [lo[0] + (i + x / n) * h, lo[1] + (j + y / n) * h, lo[2] + (k + z / n) * h], N = onto(f, p, 2); id[o] = v.push([p[0], p[1], p[2], N[0], N[1], N[2], p[0], p[1]]) - 1;
  }
  const far = (p, r) => (p[0] - r[0]) ** 2 + (p[1] - r[1]) ** 2 + (p[2] - r[2]) ** 2, quad = (a, b, c, d) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (far(v[a], v[c]) < far(v[b], v[d])) t.push(a, b, c, a, c, d); else t.push(a, b, d, b, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = i + j * sy + k * sz, s = G[o] < 0; for (const [a, b, c] of ax) { if (G[o + a] < 0 === s) continue; if (s) quad(id[o - b - c], id[o - c], id[o], id[o - b]); else quad(id[o - b], id[o], id[o - c], id[o - b - c]); }
  }
  return { v, t };
}
// A line through pts laid on the surface of f, as [{ p, n }]. taut: pulled tight, so it spans hollows.
export function lay(f, pts, { step = 0.012, taut = 0, closed = false } = {}) {
  const c = new THREE.CatmullRomCurve3(pts.map(p => V(...p)), closed, 'centripetal'), m = Math.max(3, Math.ceil(c.getLength() / step)), P = c.getSpacedPoints(m).map(q => { const p = q.toArray(); return { n: onto(f, p, 4), p }; });
  for (let k = 0; k < taut; k++) for (let i = 1; i < m; i++) { const a = P[i - 1].p, b = P[i + 1].p, o = P[i]; for (let q = 0; q < 3; q++) o.p[q] = o.p[q] * 0.2 + (a[q] + b[q]) * 0.4; if (f(...o.p) < 0) o.n = onto(f, o.p, 2); }
  for (let k = 0; k < 3; k++) { const N = P.map(o => o.n); P.forEach((o, i) => { const a = N[i ? i - 1 : closed ? m - 1 : 0], b = N[i], e = N[i < m ? i + 1 : closed ? 1 : m]; o.n = nrm([0, 1, 2].map(q => a[q] + 2 * b[q] + e[q])); }); } return P;
}
// The same for a line in the air; face: which way its flat side looks, all along it or at a few places on it.
export function hang(pts, face, { step = 0.012 } = {}) { const c = new THREE.CatmullRomCurve3(pts.map(p => V(...p)), false, 'centripetal'), m = Math.max(3, Math.ceil(c.getLength() / step)), F = Array.isArray(face[0]) ? face : [face, face]; return c.getSpacedPoints(m).map((p, i) => { const u = i / m * (F.length - 1), k = Math.min(F.length - 2, Math.floor(u)); return { p: p.toArray(), n: nrm([0, 1, 2].map(q => mx(F[k][q], F[k + 1][q], u - k))) }; }); }

const frames = path => path.map(({ p, n }, i) => { const a = path[Math.max(0, i - 1)].p, b = path[Math.min(path.length - 1, i + 1)].p, T = nrm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), B = nrm([n[1] * T[2] - n[2] * T[1], n[2] * T[0] - n[0] * T[2], n[0] * T[1] - n[1] * T[0]]); return { p, B, N: [T[1] * B[2] - T[2] * B[1], T[2] * B[0] - T[0] * B[2], T[0] * B[1] - T[1] * B[0]] }; });
Object.assign(Kit.prototype, {
  // Sweeps rings of [across, up, normal across, normal up] along a line.
  sweep(path, ring, col, fin, { rough } = {}) {
    const c = typeof col === 'number' ? lin(col) : col, f = FIN[fin], F = frames(path), m = F.length, s = this.p.length / 3, n = ring(0, 0).length, q = V(), rot = new THREE.Matrix3().getNormalMatrix(this.T);
    F.forEach(({ p, B, N }, i) => { for (const [x, y, nx, ny] of ring(i / (m - 1), i)) { q.set(p[0] + B[0] * x + N[0] * y, p[1] + B[1] * x + N[1] * y, p[2] + B[2] * x + N[2] * y).applyMatrix4(this.T); this.p.push(q.x, q.y, q.z); q.set(B[0] * nx + N[0] * ny, B[1] * nx + N[1] * ny, B[2] * nx + N[2] * ny).applyMatrix3(rot).normalize(); this.n.push(q.x, q.y, q.z); this.u.push(x, i / m); this.c.push(...c); this.m.push(rough ?? f[0], f[1], f[2] ?? 0, this.det ? DET[fin] ?? 0 : 0); } });
    for (let i = 0; i < m - 1; i++) for (let j = 0; j < n - 1; j++) { const a = s + i * n + j, b = a + 1, d = a + n; this.i.push(a, d, b, b, d, d + 1); } return this;
  },
  // Webbing along a line: w wide, t thick. tuck: the ends dive under the surface. back: also has an underside.
  band(path, w, t, col, fin = 'web', { lift = 0.0004, tuck = false, back = false, rough } = {}) {
    const m = path.length - 1; return this.sweep(path, (u, i) => { const W = (typeof w === 'function' ? w(u) : w) / 2, y = lift - (tuck && (i === 0 || i === m) ? t * 1.6 : 0), r = [[-W, y, -1, 0], [-W, y + t * 0.6, -1, 0.35], [-W * 0.88, y + t, -0.3, 1], [W * 0.88, y + t, 0.3, 1], [W, y + t * 0.6, 1, 0.35], [W, y, 1, 0]]; if (back) r.push([W * 0.9, y, 0, -1], [-W * 0.9, y, 0, -1]); return r; }, col, fin, { rough });
  },
  // Cord or piping of radius r along a line.
  cord(path, r, col, fin = 'web', { n = 6, lift = 0, rough } = {}) { return this.sweep(path, u => { const R = typeof r === 'function' ? r(u) : r; return Array.from({ length: n + 1 }, (_, j) => { const a = j / n * Math.PI * 2, x = Math.sin(a), y = Math.cos(a); return [x * R, y * R + lift, x, y]; }); }, col, fin, { rough }); },
  // Another kit, moved by a matrix.
  put(k, M = new THREE.Matrix4()) { const o = this.p.length / 3, T = this.T.clone().multiply(M), R = new THREE.Matrix3().getNormalMatrix(T), v = V(), flip = T.determinant() < 0; for (let i = 0; i < k.p.length; i += 3) { v.fromArray(k.p, i).applyMatrix4(T); this.p.push(v.x, v.y, v.z); v.fromArray(k.n, i).applyMatrix3(R).normalize(); this.n.push(v.x, v.y, v.z); } for (const q of ['u', 'c', 'm']) for (const x of k[q]) this[q].push(x); for (let i = 0; i < k.i.length; i += 3) this.i.push(o + k.i[i], o + k.i[i + (flip ? 2 : 1)], o + k.i[i + (flip ? 1 : 2)]); return this; },
});

// ---------- helpers for models ----------
export const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s));
// Cloth that has been used: uneven colour, dusty towards the bottom.
export const dye = (hex, { dust = 0.3, y0 = -0.36, y1 = -0.05 } = {}) => { const c = lin(hex), d = lin(0x857a6c); return v => { const n = 1 + 0.14 * noise(v[0] * 13, v[1] * 13, v[2] * 13 + 3), k = dust * clamp((y1 - v[1]) / (y1 - y0), 0, 1) ** 2 * clamp(0.75 + 0.9 * noise(v[0] * 21, v[1] * 21, v[2] * 21), 0, 1); return [mx(c[0] * n, d[0], k), mx(c[1] * n, d[1], k), mx(c[2] * n, d[2], k)]; }; };
export const add = (k, m, tone, fin = 'nylon', o = {}) => k.mesh(m, 0, fin, { sides: [1], tone: typeof tone === 'number' ? dye(tone) : tone, ...o });
// Runs f with the kit's axes at a place along a line: x across it, y away from the surface, z along it.
export const at = (k, path, u, f) => { const i = clamp(Math.round(u * (path.length - 1)), 1, path.length - 2), { p, n } = path[i], a = path[i - 1].p, b = path[i + 1].p, T = nrm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), B = nrm([n[1] * T[2] - n[2] * T[1], n[2] * T[0] - n[0] * T[2], n[0] * T[1] - n[1] * T[0]]), N = nrm([T[1] * B[2] - T[2] * B[1], T[2] * B[0] - T[0] * B[2], T[0] * B[1] - T[1] * B[0]]), old = k.T; k.T = old.clone().multiply(new THREE.Matrix4().makeBasis(new THREE.Vector3(...B), new THREE.Vector3(...N), new THREE.Vector3(...T)).setPosition(...p)); f(k); k.T = old; };
