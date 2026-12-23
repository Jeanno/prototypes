// Vehicles: bodywork, instanced drawing with suspension and damage, and driving physics. Bodies point along +z, their right side is -x.
import * as THREE from 'three';
import { Kit, Skin, split, flange, sd, curve } from './kit.js';

// top m/s, acc m/s², hp, fuel tank l, use l per second at speed, L = half length, W = half width, B = half wheelbase
export const TYPES = {
  sedan: { n: 'Sedan', top: 19, acc: 7.5, grip: 7, turn: 1.9, hp: 320, tank: 40, use: 0.16, L: 2.25, W: 0.92, B: 1.38, h: 1.45, trunk: 12, ram: 1 },
  taxi: { n: 'Taxi', top: 18, acc: 7, grip: 7, turn: 1.9, hp: 330, tank: 40, use: 0.15, L: 2.25, W: 0.92, B: 1.38, h: 1.45, trunk: 12, ram: 1 },
  police: { n: 'Police car', top: 23, acc: 10, grip: 8, turn: 2.1, hp: 420, tank: 50, use: 0.2, L: 2.25, W: 0.92, B: 1.38, h: 1.45, trunk: 12, ram: 1.2 },
  suv: { n: 'SUV', top: 18, acc: 7, grip: 7, turn: 1.7, hp: 480, tank: 60, use: 0.24, L: 2.3, W: 0.98, B: 1.4, h: 1.75, trunk: 18, ram: 1.4 },
  pickup: { n: 'Pickup truck', top: 18, acc: 7, grip: 6, turn: 1.6, hp: 500, tank: 65, use: 0.24, L: 2.6, W: 0.98, B: 1.62, h: 1.75, trunk: 24, ram: 1.5 },
  van: { n: 'Delivery van', top: 15, acc: 5, grip: 6, turn: 1.5, hp: 520, tank: 60, use: 0.22, L: 2.5, W: 1, B: 1.55, h: 2.2, trunk: 30, ram: 1.6 },
  ambulance: { n: 'Ambulance', top: 18, acc: 6, grip: 6, turn: 1.5, hp: 560, tank: 60, use: 0.24, L: 2.6, W: 1.02, B: 1.6, h: 2.5, trunk: 24, ram: 1.7 },
  minibus: { n: 'Minibus', top: 16, acc: 5, grip: 6, turn: 1.4, hp: 580, tank: 70, use: 0.24, L: 3.1, W: 1.03, B: 1.75, h: 2.5, trunk: 24, ram: 1.8 },
  motorbike: { n: 'Motorbike', top: 24, acc: 12, grip: 9, turn: 2.6, hp: 140, tank: 14, use: 0.07, L: 1.02, W: 0.34, B: 0.7, h: 1.1, trunk: 4, ram: 0.5, open: true, seat: [0, 0.82, -0.22] },
  scooter: { n: 'Scooter', top: 15, acc: 7, grip: 9, turn: 2.8, hp: 110, tank: 7, use: 0.03, L: 0.88, W: 0.32, B: 0.6, h: 1.1, trunk: 6, ram: 0.4, open: true, seat: [0, 0.8, -0.28] },
  bicycle: { n: 'Bicycle', top: 9.5, acc: 5, grip: 10, turn: 3, hp: 70, tank: 0, use: 0, L: 0.88, W: 0.25, B: 0.52, h: 1.05, trunk: 0, ram: 0.2, open: true, seat: [0, 0.95, -0.24], quiet: true },
};
const WR = { suv: 0.4, pickup: 0.42, van: 0.38, ambulance: 0.38, minibus: 0.38, motorbike: 0.32, scooter: 0.24, bicycle: 0.33 }, R0 = 0.36, H = Math.PI / 2;
const HK = new URLSearchParams(globalThis.location?.search).get('map') === 'mongkok', SIDE = HK ? -1 : 1; // side the driver sits on

// What a vertex answers to, in pm.w. +100 hood, +200 trunk lid, +300 driver.
const C = { paint: 1, head: 2, tail: 3, sirenA: 4, sirenB: 5, amber: 6, decal: 7, paint2: 8, back: 9, print: 10, tread: 11, vinyl: 13, sign: 14, inside: 15 };
const BLK = 0x101113, RUB = 0x0b0c0d, TRIM = 0x1b1d20, CHR = 0xc9ced2;

// ---------- tools for panels ----------
// Kit with fewer sides on everything round, for the middle distance.
class Coarse extends Kit {
  box(x, y, z, a, b, c, col, fin, o = {}) { return Math.max(a, b, c) < 0.02 ? this : Math.min(a, b, c) > 0.07 && !this.rough ? super.box(x, y, z, a, b, c, col, fin, o) : this.geo(new THREE.BoxGeometry(a, b, c), col, fin, { ...o, at: [x, y, z] }); }
  pod(x, y, z, a, b, c, col, fin, o = {}) { const s = Math.max(a, b, c); return s < 0.02 ? this : super.pod(x, y, z, a, b, c, col, fin, { ...o, n: s < 0.08 ? 6 : few(o.n || 16, 8), m: s < 0.08 ? 4 : few(o.m || 10, 4) }); }
  cyl(x, y, z, a, b, h, col, fin, o = {}) { return super.cyl(x, y, z, a, b, h, col, fin, { ...o, n: few(o.n || 14, a < 0.02 ? 4 : 6) }); }
  sph(x, y, z, r, col, fin, o = {}) { return super.sph(x, y, z, r, col, fin, { ...o, n: few(o.n || 14, 6), m: few(o.m || 10, 4) }); }
  tor(x, y, z, r, t, col, fin, o = {}) { return super.tor(x, y, z, r, t, col, fin, { ...o, n: few(o.n || 20, 10), m: few(o.m || 8, 4) }); }
  lathe(x, y, z, p, col, fin, o = {}) { return super.lathe(x, y, z, p, col, fin, { ...o, n: few(o.n || 18, 10) }); }
  pipe(p, r, col, fin, o = {}) { return super.pipe(p, r, col, fin, { ...o, n: few(o.n || 8, 4), len: few(o.len || 18, 5) }); }
  loft(r, col, fin, o = {}) { return super.loft(r, col, fin, { ...o, seg: few(o.seg || 18, 10), sub: few(o.sub || 3, 2) }); }
}
// Only what still shows from far away.
class Rough extends Coarse {
  constructor() { super(); this.rough = true; }
  box(x, y, z, a, b, c, col, fin, o = {}) { return a * b * c < 4.5e-4 ? this : super.box(x, y, z, a, b, c, col, fin, { ...o, b: 0 }); }
  pod(x, y, z, a, b, c, col, fin, o = {}) { return a * b * c < 8e-5 && !(o.on > 1 && o.on < 7 && a * b * c > 2e-5) ? this : super.pod(x, y, z, a, b, c, col, fin, { ...o, n: 8, m: 4 }); }
  cyl(x, y, z, a, b, h, col, fin, o = {}) { return a * a * h < 4e-4 ? this : super.cyl(x, y, z, a, b, h, col, fin, { ...o, n: 6 }); }
  pipe(p, r, col, fin, o = {}) { return r < 0.016 ? this : super.pipe(p, r, col, fin, { ...o, n: 4, len: Math.min(o.len || 8, 8) }); }
  sph() { return this; } tor() { return this; } lathe() { return this; }
}
const few = (n, least) => Math.min(n, Math.max(least, Math.round(n * 0.5)));
const mir = p => [...p, ...p.filter(q => q[0] > 1e-6).map(([x, y]) => [-x, y]).reverse()]; // outline symmetric about x = 0
const join = (...ms) => { const o = { v: [], t: [] }; for (const m of ms) { const n = o.v.length; for (const v of m.v) o.v.push(v); for (const i of m.t) o.t.push(i + n); } return o; };
const halves = (m, i, x) => split(m, v => v[i] - x); // [below, above] a coordinate
const E1 = new THREE.Vector3(), Q1 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const aim = (x, y, z) => { const e = new THREE.Euler().setFromQuaternion(Q1.setFromUnitVectors(UP, E1.set(x, y, z).normalize()), 'YXZ'); return [e.x, e.y, e.z]; }; // turns +y to a direction
// Finer triangles where near() holds, so that small shapes cut cleanly.
function refine(m, near, times = 1) {
  for (; times > 0; times--) { const o = { v: m.v.slice(), t: [] }, mid = new Map(), get = (a, b) => { const k = a < b ? a * 1e6 + b : b * 1e6 + a; let i = mid.get(k); if (i === undefined) { const p = m.v[a].map((x, q) => (x + m.v[b][q]) / 2), l = Math.hypot(p[3], p[4], p[5]) || 1; p[3] /= l; p[4] /= l; p[5] /= l; mid.set(k, i = o.v.push(p) - 1); } return i; };
    for (let i = 0; i < m.t.length; i += 3) { const [a, b, c] = [m.t[i], m.t[i + 1], m.t[i + 2]], A = m.v[a], B = m.v[b], D = m.v[c]; if (!near(A.map((x, q) => (x + B[q] + D[q]) / 3), Math.max(Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]), Math.hypot(D[0] - B[0], D[1] - B[1], D[2] - B[2]), Math.hypot(A[0] - D[0], A[1] - D[1], A[2] - D[2])))) { o.t.push(a, b, c); continue; } const x = get(a, b), y = get(b, c), z = get(c, a); o.t.push(a, x, z, x, b, y, z, y, c, x, y, z); }
    m = o; }
  return m;
}
const inward = g => { const a = g.index.array, n = g.attributes.normal.array; for (let i = 0; i < a.length; i += 3) [a[i], a[i + 1]] = [a[i + 1], a[i]]; for (let i = 0; i < n.length; i++) n[i] = -n[i]; return g; }; // a shape seen from inside
let tight = 1; // how small refine() may go, larger for the coarser versions
const cutOut = (m, f, times = 1, min = 0.045) => split(refine(m, (c, size) => size > min * tight && Math.abs(f(c)) < size * 0.55, times), f);
// Point of a mesh at coordinates (A, B) of its vertex entries i and j.
function on(m, i, j, A, B) {
  let best = null, bd = 1e9; const V = m.v; for (let t = 0; t < m.t.length && bd > 1e-6; t += 3) { const a = V[m.t[t]], b = V[m.t[t + 1]], c = V[m.t[t + 2]], d = (b[i] - a[i]) * (c[j] - a[j]) - (c[i] - a[i]) * (b[j] - a[j]); if (Math.abs(d) < 1e-9) continue; const q = ((A - a[i]) * (c[j] - a[j]) - (c[i] - a[i]) * (B - a[j])) / d, r = ((b[i] - a[i]) * (B - a[j]) - (A - a[i]) * (b[j] - a[j])) / d, o = Math.max(-q, -r, q + r - 1, 0) * Math.sqrt(Math.abs(d)); if (o < bd) { bd = o; best = a.map((x, k) => x * (1 - q - r) + b[k] * q + c[k] * r); } }
  if (best) { const l = Math.hypot(best[3], best[4], best[5]) || 1; best[3] /= l; best[4] /= l; best[5] /= l; } return best;
}
// Even shading for a gently domed panel: where it faces up, its normals follow slopes fitted to all of them (x: a x + b x³, z: cubic), so long triangles do not show.
function dome(m) {
  const fit = (f, i) => { const n = f(1).length, A = Array.from({ length: n }, () => new Array(n + 1).fill(0)); for (const v of m.v) if (v[4] > 0.93) { const r = f(v[i]), y = v[i + 3] / v[4]; for (let a = 0; a < n; a++) { for (let b = 0; b < n; b++) A[a][b] += r[a] * r[b]; A[a][n] += r[a] * y; } } for (let a = 0; a < n; a++) { A[a][a] += 1e-9; for (let b = 0; b < n; b++) if (b !== a) { const k = A[b][a] / A[a][a]; for (let c = a; c <= n; c++) A[b][c] -= k * A[a][c]; } } const w = A.map((r, a) => r[n] / r[a]); return x => f(x).reduce((s, q, a) => s + q * w[a], 0); };
  const X = fit(x => [x, x * x * x], 0), Z = fit(z => [1, z, z * z, z * z * z], 2); for (const v of m.v) { const t = Math.min(1, Math.max(0, (v[4] - 0.95) / 0.04)), k = t * t * (3 - 2 * t); if (!k) continue; const a = v[3] / v[4] + (X(v[0]) - v[3] / v[4]) * k, b = v[5] / v[4] + (Z(v[2]) - v[5] / v[4]) * k, l = Math.hypot(a, 1, b); v[3] = a / l; v[4] = 1 / l; v[5] = b / l; } return m;
}
const inset = d => v => [v[0] - v[3] * d, v[1] - v[4] * d, v[2] - v[5] * d], into = (x, y, z) => v => [v[0] + x, v[1] + y, v[2] + z];

// ---------- printed things: plates, livery, signs ----------
const TILE = {}, SHEET = 1024; let sheet = null;
function printSheet() {
  if (sheet) return sheet; const c = document.createElement('canvas'); c.width = c.height = SHEET; const x = c.getContext('2d'); let px = 0, py = 0, row = 0; const F = '"Helvetica Neue", Arial, "PingFang HK", "Noto Sans CJK TC", "Microsoft JhengHei", sans-serif';
  const tile = (id, w, h, draw) => { if (px + w > SHEET) { px = 0; py += row + 4; row = 0; } x.save(); x.beginPath(); x.rect(px, py, w, h); x.clip(); x.translate(px, py); draw(w, h); x.restore(); TILE[id] = [(px + 1) / SHEET, 1 - (py + h - 1) / SHEET, (px + w - 1) / SHEET, 1 - (py + 1) / SHEET]; px += w + 4; row = Math.max(row, h); };
  const say = (t, cx, cy, size, col, o = {}) => { x.font = `${o.w || 700} ${size}px ${o.f || F}`; x.textAlign = o.al || 'center'; x.textBaseline = 'middle'; if (o.fit) { const m = x.measureText(t).width; if (m > o.fit) { x.save(); x.translate(cx, cy); x.scale(o.fit / m, 1); x.fillStyle = col; x.fillText(t, 0, 0); x.restore(); return; } } x.fillStyle = col; x.fillText(t, cx, cy); };
  const fill = (col, a, b, w, h) => { x.fillStyle = col; x.fillRect(a, b, w, h); };
  // four plates below each other; the vertex shader picks one per vehicle
  const plates = (id, l, bg, fg, top) => tile(id, 256, 256, () => l.forEach((t, i) => { const y = i * 64; fill(bg, 0, y, 256, 64); x.strokeStyle = fg; x.lineWidth = 2; x.strokeRect(3, y + 3, 250, 58); if (top) { say(top, 128, y + 11, 11, '#b3261e'); say(t, 128, y + 38, 42, fg, { fit: 230 }); } else say(t, 128, y + 34, 50, fg, { fit: 236 }); }));
  if (HK) { plates('front', ['LB 2047', 'KT 8163', 'RX 552', 'NP 3390'], '#e9e9e4', '#111'); plates('rear', ['LB 2047', 'KT 8163', 'RX 552', 'NP 3390'], '#e2b51c', '#111'); } else { plates('front', ['LB4 27K', 'PC9 83T', 'JH0 61R', 'ND7 18W'], '#eceef0', '#1d3f86', 'Beautiful British Columbia'); TILE.rear = TILE.front; }
  tile('taxi', 256, 80, (w, h) => { fill('#fbf6e2', 0, 0, w, h); say('TAXI 的士', w / 2, h / 2 + 2, 52, '#b01712', { fit: 236 }); });
  tile('taxiside', 256, 64, () => { say('TAXI 的士', 128, 34, 46, '#f3efe6', { fit: 240 }); });
  tile('police', 512, 96, (w, h) => { if (HK) fill('#173a78', 0, 0, w, h); say(HK ? 'POLICE 警察' : 'POLICE', w / 2, 52, 86, HK ? '#f2f4f6' : '#12264e', { fit: 480, w: 800 }); });
  tile('policetop', 256, 128, w => { say('8', 60, 66, 110, '#12264e'); say('27', 160, 66, 110, '#12264e'); void w; });
  tile('amb', 512, 80, w => { say('AMBULANCE', w / 2, 44, 74, '#c4201a', { fit: 490, w: 800 }); });
  tile('ambcn', 256, 80, w => { say(HK ? '救護車' : 'EHS', w / 2, 44, 72, '#c4201a', { w: 800 }); });
  tile('ambrev', 512, 80, w => { x.translate(w, 0); x.scale(-1, 1); say('AMBULANCE', w / 2, 44, 74, '#c4201a', { fit: 490, w: 800 }); });
  tile('star', 128, 128, () => { x.translate(64, 64); for (let i = 0; i < 3; i++) { x.fillStyle = '#1d4fa3'; x.fillRect(-17, -58, 34, 116); x.rotate(Math.PI / 3); } x.fillStyle = '#fff'; x.fillRect(-2.5, -40, 5, 80); x.strokeStyle = '#fff'; x.lineWidth = 5; x.beginPath(); for (let i = 0; i <= 24; i++) x.lineTo(Math.sin(i / 24 * 9.4) * 13 * (1 - i / 40), -30 + i * 2.6); x.stroke(); });
  tile('dest', 512, 96, (w, h) => { fill('#0a0806', 0, 0, w, h); say(HK ? '旺角 Mong Kok' : 'METROTOWN', w / 2, h / 2 + 3, 62, '#ffae2e', { fit: 480 }); });
  tile('route', 128, 96, (w, h) => { fill('#0a0806', 0, 0, w, h); say('28M', w / 2, h / 2 + 3, 66, '#ffae2e', { fit: 116 }); });
  tile('bus', 256, 64, () => { say('16 座位 SEATS', 128, 34, 34, '#22492f', { fit: 240 }); });
  tile('cargo', 512, 192, () => { fill('#1f5f8f', 0, 0, 14, 192); say(HK ? '順安速遞' : 'HARBOURLINE', 270, 62, 92, '#1f5f8f', { fit: 470, w: 800 }); say(HK ? 'SHUN ON EXPRESS' : 'COURIER & FREIGHT', 270, 136, 46, '#d2671d', { fit: 470 }); });
  tile('check', 256, 64, (w, h) => { for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) fill((i + j) % 2 ? '#1a3f92' : '#e3c81e', i * 32, j * 32, 32, 32); void w; void h; });
  tile('chevron', 256, 128, (w, h) => { fill('#c01f17', 0, 0, w, h); x.fillStyle = '#dfe23a'; for (let i = -4; i < 6; i++) { x.beginPath(); x.moveTo(i * 64, h); x.lineTo(i * 64 + 32, h); x.lineTo(i * 64 + 32 + 74, 0); x.lineTo(i * 64 + 74, 0); x.fill(); } });
  tile('stickers', 128, 64, () => { fill('#2f63b8', 4, 6, 40, 52); say('27', 24, 32, 26, '#fff'); fill('#d8d9d4', 52, 10, 66, 40); say('P', 84, 31, 34, '#2b3d7a'); });
  sheet = new THREE.CanvasTexture(c); sheet.colorSpace = THREE.SRGBColorSpace; sheet.anisotropy = 8; return sheet;
}
const inTile = (id, a, b) => { const t = TILE[id]; return [t[0] + (t[2] - t[0]) * a, t[1] + (t[3] - t[1]) * b]; };

// ---------- cars ----------
// Shapes are given in metres for the x >= 0 half: outlines (see Skin) from the bottom edge up, windows as [x, y] or [z, y] corners, lamps as [distance around the body from its nose, y].
// lod: 2 close, 1 at the usual camera distance, 0 far away and for shadows (no inside, no glass kit g, small parts left out by Rough).
const CAR = {};
function car(k, g, s, lod) {
  const { L, W, B, h } = s, r = s.wr || R0, ra = r + (s.gap ?? 0.05), { sh, gb, re } = s, top = s.loops.length - 1, hi = lod > 0, best = lod > 1, ns = [16, 19, 34][lod], nf = [3, 3, 6][lod], nc = [4, 4, 7][lod], G = 0x222324; tight = best ? 1 : 2.2;
  const S = new Skin(best ? s.loops : s.loops.map(o => ({ ...o, n: Math.max(1, Math.round((o.n || 1) / (hi ? 2 : 2.5))) })), { nf, nc, side: Array.from({ length: ns }, (_, i) => i / (ns - 1)), ref: 2, bend: (p, t) => { if (t <= sh + 0.01 && p[0] > W * 0.6) for (const z of [B, -B]) p[0] += (s.flare ?? 0.014) * Math.exp(-(((Math.hypot(p[2] - z, p[1] - r) - ra) / 0.075) ** 2)); s.bend?.(p, t); } });
  const UL = s.len = S.len, U = s.U = z => S.u(W * 1.2, z), uS = v => [v[6] / UL, v[7] / (h * 1.06) * 0.5], uT = v => [(v[2] + L) / (2 * L), 0.53 + 0.46 * Math.min(1, v[0] / W)], P = { on: C.paint, uv: uS }, PT = { on: C.paint, uv: uT };
  const both = f => { for (const q of [1, -1]) f(q); }, mid = nf + nc + (ns >> 1), end = S.cols - 1;
  // -- lower body: wheel arches, lamps, openings
  let low = S.part(0, sh), e; const S0 = low; for (const z of [B, -B]) { [, low, e] = split(low, v => Math.hypot(v[2] - z, v[1] - r) - ra); k.mesh(flange(e, v => [v[0] - 0.035, v[1], v[2]]), 0xffffff, 'paint', { on: s.clad ? 0 : C.paint, uv: () => [0, 0.99], tone: s.clad ? () => [0.012, 0.013, 0.014] : undefined }); }
  const lamp = (m, o) => { // clear cover over a deep housing with round reflectors
    const f = sd.poly(o.p, o.r ?? 0.02), dp = o.d ?? 0.055; let [lens, rest, ed] = cutOut(m, v => f(v[6], v[7]), best ? 2 : 1, 0.035); if (!hi) { k.mesh(lens, 0x646d73, 'gloss', { on: C.head, glow: 0.8 }); return rest; }
    const [core, rim] = split(lens, v => f(v[6], v[7]) + 0.007); k.mesh(rim, RUB, 'gloss'); g.mesh(core, 0xffffff, 'glass', { on: 30, push: 0.002 }); k.mesh(flange(ed, inset(dp)), 0x3a4046, 'steel'); k.mesh(lens, o.back ?? 0x8b9398, 'steel', { push: -dp, rough: 0.28 });
    for (const [u, y, R, on_ = C.head] of o.bowls) { const p = on(m, 6, 7, u, y), n = new THREE.Vector3(p[3], p[4], p[5]).lerp(new THREE.Vector3(0, 0, Math.sign(p[2])), 0.6).normalize(); both(q => { const a = aim(n.x * q, n.y, n.z), c = [q * (p[0] - p[3] * dp), p[1] - p[4] * dp, p[2] - p[5] * dp]; k.lathe(...c, [[R * 1.05, 0], [R * 1.05, 0.036], [R, 0.04], [R * 0.75, 0.014], [R * 0.42, 0.004]], 0xd8dcde, 'chrome', { n: 20, r: a }); k.lathe(...c, [[R * 0.72, 0.012], [R * 0.3, 0.016], [0, 0.02]], on_ === C.head ? 0xfff0d6 : 0xe88a1c, 'glow', { n: 16, r: a, on: on_, glow: on_ === C.head ? 9 : 4 }); }); }
    if (o.strip) { const [a, b, y0, y1] = o.strip, w = [[6, a, -1], [6, b, 1], [7, y0, -1], [7, y1, 1]].reduce((q, [i, l, sg]) => split(q, v => sg * (v[i] - l))[0], core); k.mesh(w, 0x868f95, 'glow', { on: C.head, glow: 12, push: -dp * 0.45 }); } return rest;
  };
  const tail = (m, o) => { // ribbed coloured lens; parts: [colour, code, glow, u from, u to] measured from the middle of the tail
    const f = sd.poly(o.p.map(([u, y]) => [UL - u, y]), o.r ?? 0.02); let [lens, rest] = cutOut(m, v => f(v[6], v[7]), best ? 2 : 1); if (hi) { const [core, rim] = split(lens, v => f(v[6], v[7]) + 0.008); k.mesh(rim, RUB, 'gloss'); lens = core; }
    for (const [col, on_, glow, a, b, y0 = 0, y1 = 9] of o.parts) { const cut = [[6, UL - b, -1], [6, UL - a, 1], [7, y0, -1], [7, y1, 1]], out = []; let q = lens; for (const [i, l, sg] of cut) { const [x, y] = split(q, v => sg * (v[i] - l)); q = x; out.push(y); } lens = join(...out); k.mesh(q, col, 'gloss', { on: on_, glow, rough: 0.12, push: 0.006 }); }
    k.mesh(lens, 0x5a0a06, 'gloss', { on: C.tail, glow: 1.5, rough: 0.12, push: 0.004 }); return rest;
  };
  const well = (m, f, d, col = 0x08090a, fin = 'poly', times = 2) => { const [ins, rest, ed] = cutOut(m, v => f(v[6], v[7]), Math.min(times, Math.max(1, lod))); k.mesh(flange(ed, inset(d)), 0x0c0d0e, 'poly'); k.mesh(ins, col, fin, { push: -d }); return [rest, ins]; };
  const box = (m, a, b, y0, y1) => { const out = []; for (const [i, l, sg] of [[6, a, -1], [6, b, 1], [7, y0, -1], [7, y1, 1]]) { const [x, y] = split(m, v => sg * (v[i] - l)); m = x; out.push(y); } return [m, join(...out)]; };
  const label = (m, id, a, b, y0, y1) => { const [ins, rest] = box(m, a, b, y0, y1); k.mesh(ins, 0xffffff, 'paint', { on: C.decal, uv: uS, tone: (v, q) => { const t = (v[6] - a) / (b - a); return [...inTile(id, q > 0 ? t : 1 - t, (v[7] - y0) / (y1 - y0)), 0]; } }); return rest; };
  const band = (m, a, b, y0, y1, col) => { const [ins, rest] = box(m, a, b, y0, y1); k.mesh(ins, col, 'paint', { on: C.vinyl, uv: uS }); return rest; };
  const T = { k, g, s, S, S0, U, UL, uS, uT, P, PT, both, lamp, tail, well, box, label, band, hi, best, L, W, B, r, ra };
  if (s.skirt) { const f = curve(s.skirt), [a, b] = split(low, v => v[1] - f(v[6])); k.mesh(a, TRIM, 'poly'); low = b; }
  low = s.low(low, T); k.mesh(low, 0xffffff, 'paint', P); T.low = low;
  // -- deck: bonnet and boot lid can open
  let deck = T.lid = S.part(sh, gb); if (s.deck) deck = s.deck(deck, T);
  for (const [f, code] of [[s.hood, 100], [s.boot, 200]]) if (f) { const q = sd.poly(mir(f), 0.05), [ins, rest, ed] = cutOut(deck, v => q(v[0], v[2]), best ? 2 : hi ? 1 : 0); k.mesh(ins, 0xffffff, 'paint', { on: C.paint + code, uv: uT }); if (hi) k.mesh(flange(ed, v => [v[0], v[1] - 0.05, v[2]]), 0x15171a, 'poly'); deck = rest; }
  k.mesh(deck, 0xffffff, 'paint', PT);
  // -- cabin: glass with a black surround
  const pane = (m, f, list, { seal = 0.018, tint = 0xffffff } = {}) => { const fine = 0.07; let [hole, rest] = cutOut(m, v => f(v) - seal, hi ? 1 : 0, fine); if (hi) for (const [q, a, b] of list) { const [core, ring] = cutOut(hole, q, 1, fine); if (a === b) g.mesh(core, tint, 'glass', { on: a, push: -0.003 }); else { g.mesh(core, tint, 'glass', { on: a, sides: [1], push: -0.003 }); g.mesh(core, tint, 'glass', { on: b, sides: [-1], push: -0.003 }); } hole = ring; } k.mesh(hole, hi ? RUB : G, hi ? 'gloss' : 'glass', { rough: hi ? 0.4 : 0.1, push: -0.001 }); return rest; };
  let front = S.part(gb, re, 0, mid), back = S.part(gb, re, mid, end);
  if (s.ws) { const f = sd.poly(mir(s.ws), 0.05); front = pane(front, v => f(v[0], v[1]), [[v => f(v[0], v[1]), 1, 1]]); }
  if (s.rw) { const f = sd.poly(mir(s.rw), 0.05); back = pane(back, v => f(v[0], v[1]), [[v => f(v[0], v[1]), 2, 2]]); }
  let cab = join(front, back); if (s.dlo) { const f = sd.poly(s.dlo, 0.04), panes = s.panes.map((p, i) => { const q = sd.poly(p, 0.025); return [v => q(v[2], v[1]), 10 + i * 2, 11 + i * 2]; }); cab = pane(cab, v => f(v[2], v[1]), panes); }
  if (s.cab) cab = s.cab(cab, T); k.mesh(cab, 0xffffff, 'paint', P); let roof = dome(S.part(re, top)); if (s.roof) roof = s.roof(roof, T); k.mesh(roof, 0xffffff, 'paint', PT); T.cab = cab; T.roof = roof; T.deck = deck;
  // -- underside and wheel wells
  const ring = S.rows[0].p.map(q => [Math.abs(Math.abs(q[2]) - B) < ra + 0.06 ? Math.min(q[0], W - 0.27) : q[0], q[1], q[2]]), pan = { v: [], t: [] }; ring.forEach(q => pan.v.push([q[0], q[1] + 0.02, q[2], 0, 1, 0, 0, 0], [0, q[1] + 0.02, q[2], 0, 1, 0, 0, 0])); for (let i = 0; i < ring.length - 1; i++) pan.t.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); k.mesh(pan, 0x08090a, 'rub');
  for (const z of [B, -B]) both(q => { k.geo(inward(new THREE.CylinderGeometry(ra + 0.02, ra + 0.02, 0.4, [10, 14, 22][lod], 1, true, 0, Math.PI).rotateZ(H)), 0x070809, 'rub', { at: [q * (W - 0.25), r, z] }); k.geo(new THREE.CircleGeometry(ra + 0.02, [10, 12, 22][lod]).rotateY(q * H), 0x070809, 'rub', { at: [q * (W - 0.45), r, z] }); }); // facing like this they also keep the sun from shining through the arch
  if (best && s.hood) { // engine bay, seen when the hood is ajar
    const zs = s.hood.map(q => q[1]), a = Math.min(...zs) + 0.12, b = Math.max(...zs) - 0.16, y = z => on(T.lid, 0, 2, 0, z)[1], z = (a + b) / 2, t = y(z) - 0.15;
    k.box(0, y(a) - 0.24, a - 0.06, W * 1.4, 0.36, 0.03, 0x15171a, 'poly'); k.box(0, y(b) - 0.17, b, W * 1.1, 0.07, 0.08, 0x1c1f22, 'steel', { b: 0.01 }); k.box(0, t - 0.2, z, W * 1.3, 0.03, b - a, 0x0d0e0f, 'poly'); k.box(0.02, t - 0.07, z - 0.02, 0.56, 0.2, 0.4, 0x2a2d30, 'poly', { b: 0.04 }); k.box(0.02, t + 0.036, z - 0.02, 0.4, 0.02, 0.24, 0x3b3f43, 'steel', { b: 0.008 });
    k.box(-0.44, t - 0.06, z - 0.16, 0.19, 0.18, 0.26, 0x101214, 'poly', { b: 0.01 }); k.box(-0.44, t + 0.035, z - 0.16, 0.15, 0.015, 0.2, 0x7a1510, 'poly'); k.cyl(0.47, t - 0.04, z - 0.2, 0.07, 0.07, 0.16, 0xb9b8ae, 'poly', { n: 14 }); k.pipe([[0.24, t - 0.02, z + 0.14], [0.42, t + 0.01, z + 0.24], [0.4, t - 0.06, b - 0.05]], 0.035, 0x0c0d0e, 'rub', { n: 8, len: 10 }); k.pipe([[-0.2, t - 0.02, z + 0.18], [-0.3, t - 0.02, z + 0.3], [-0.24, t - 0.08, b - 0.05]], 0.024, 0x0c0d0e, 'rub', { n: 7, len: 8 });
  }
  s.trim?.(T);
}
const seat = (k, x, y, z, { w = 0.25, col = 0x24262a, tilt = -0.2, back = 0.3, head = true } = {}) => { k.pod(x, y, z, w, 0.075, 0.25, col, 'cloth', { e: 0.5, r: [-0.08, 0, 0] }); k.pod(x, y + back + 0.02, z - 0.27 - back * 0.12, w * 0.96, back, 0.075, col, 'cloth', { e: 0.5, r: [tilt, 0, 0] }); if (head) { k.pod(x, y + back * 2 + 0.1, z - 0.4 - back * 0.22, 0.125, 0.075, 0.045, col, 'cloth', { e: 0.6, r: [tilt * 0.6, 0, 0], n: 12, m: 8 }); for (const q of [-0.05, 0.05]) k.cyl(x + q, y + back * 2 + 0.03, z - 0.385 - back * 0.22, 0.007, 0.007, 0.1, 0x8a8f92, 'chrome', { n: 6 }); } };
const wheelAt = (k, x, y, z, tilt = 0.45, R = 0.185) => { k.tor(x, y, z, R, 0.016, 0x121315, 'poly', { r: [tilt, 0, 0], n: 24, m: 7 }); const c = Math.cos(tilt), sn = Math.sin(tilt); k.pod(x, y, z, 0.06, 0.05, 0.03, 0x17181b, 'poly', { r: [tilt, 0, 0], e: 0.6, n: 12, m: 8 }); for (const a of [0, Math.PI, -H]) k.box(x + Math.cos(a) * R * 0.55, y + Math.sin(a) * R * 0.55 * c, z + Math.sin(a) * R * 0.55 * sn, 0.035 + Math.abs(Math.cos(a)) * 0.1, 0.03 + Math.abs(Math.sin(a)) * 0.1, 0.016, 0x17181b, 'poly', { r: [tilt, 0, 0] }); k.cyl(x, y - 0.09 * sn, z + 0.09 * c + 0.03, 0.03, 0.03, 0.18, 0x121315, 'poly', { r: [H + tilt, 0, 0], n: 8 }); };
// marks what f builds as seen through glass only: a cheaper shader path without weathering
const inner = (k, f) => { if (k.rough) return; const i = k.m.length; f(); for (let j = i + 3; j < k.m.length; j += 4) if (k.m[j] === 0) k.m[j] = C.inside; };
// someone at the wheel, folded away by the shader while nobody drives. (x, y, z) the seat, (wy, wz) the wheel
function driver(k, x, y, z, wy, wz) {
  const on = C.inside + 300, top = 0x39424f, skin = 0xb98a69, hair = 0x20160f; k.pod(x, y + 0.33, z - 0.15, 0.185, 0.29, 0.125, top, 'cloth', { on, e: 0.75, r: [-0.16, 0, 0], n: 16 }); k.pod(x, y + 0.545, z - 0.19, 0.225, 0.075, 0.095, top, 'cloth', { on, e: 0.8, n: 16 }); k.pod(x, y + 0.79, z - 0.17, 0.077, 0.115, 0.095, skin, 'poly', { on, e: 0.95, n: 14, m: 10 }); k.pod(x, y + 0.835, z - 0.19, 0.086, 0.09, 0.1, hair, 'cloth', { on, e: 0.95, n: 14, m: 10 }); k.cyl(x, y + 0.65, z - 0.185, 0.05, 0.055, 0.12, skin, 'poly', { on, n: 10 });
  for (const q of [1, -1]) { k.pipe([[x + q * 0.205, y + 0.54, z - 0.18], [x + q * 0.265, (y + 0.4 + wy) / 2, (z - 0.12 + wz) / 2 - 0.06], [x + q * 0.165, wy + 0.03, wz - 0.03]], 0.044, top, 'cloth', { on, n: 8, len: 8 }); k.pod(x + q * 0.165, wy + 0.04, wz - 0.01, 0.036, 0.04, 0.045, skin, 'poly', { on, e: 0.8, n: 10, m: 7 }); k.pipe([[x + q * 0.085, y + 0.13, z - 0.1], [x + q * 0.11, y + 0.19, z + 0.36], [x + q * 0.1, y - 0.06, z + 0.62]], 0.072, 0x2b3038, 'cloth', { on, n: 8, len: 8 }); }
}
// dash, seats and floor for a saloon-like cabin: z of the front seats, height of the belt line
const cockpit = (T, o = {}) => inner(T.k, () => cabin(T, o));
function cabin({ k, W }, { z = -0.12, y = 0.46, dash = 0.72, dy = 0.86, rear = -0.95, col = 0x24262a, w = W - 0.24, dw = 0.37 }) {
  const back = rear ?? z - 0.35; k.box(0, y - 0.13, (dash + back) / 2 + 0.05, w * 2, 0.04, dash - back + 0.75, 0x141416, 'cloth', { b: 0.01 }); k.pod(0, dy, dash + 0.12, w + 0.03, 0.085, 0.27, 0x17181b, 'poly', { e: 0.35, n: 24 }); k.box(0, dy - 0.24, dash + 0.12, w * 2, 0.4, 0.16, 0x141517, 'poly'); k.pod(SIDE * dw, dy + 0.075, dash + 0.02, 0.17, 0.05, 0.13, 0x101113, 'poly', { e: 0.5 }); k.box(SIDE * dw, dy + 0.06, dash - 0.1, 0.24, 0.06, 0.01, 0x31506a, 'gloss', { r: [0.3, 0, 0] }); k.box(0, dy - 0.02, dash - 0.14, 0.24, 0.15, 0.03, 0x0b0c0e, 'gloss', { r: [0.15, 0, 0] });
  k.box(0, y - 0.01, (z + dash) / 2 - 0.1, 0.2, 0.2, dash - z + 0.3, 0x191a1d, 'poly', { b: 0.03 }); k.cyl(0, y + 0.14, z + 0.35, 0.012, 0.012, 0.12, 0x9aa0a4, 'chrome', { n: 8 }); k.sph(0, y + 0.21, z + 0.35, 0.024, 0x111214, 'poly', { n: 10, m: 8 }); wheelAt(k, SIDE * dw, dy + 0.045, dash - 0.24); for (const x of [-dw, dw]) seat(k, x, y, z, { col }); driver(k, SIDE * dw, y, z, dy + 0.045, dash - 0.24);
  if (rear != null && rear < z - 0.4) { k.pod(0, y, rear, w - 0.02, 0.09, 0.26, col, 'cloth', { e: 0.35, n: 24 }); k.pod(0, y + 0.3, rear - 0.29, w - 0.03, 0.29, 0.09, col, 'cloth', { e: 0.35, n: 24, r: [-0.25, 0, 0] }); for (const x of [-dw, dw]) k.pod(x, y + 0.64, rear - 0.36, 0.125, 0.07, 0.045, col, 'cloth', { e: 0.6, n: 12, m: 8 }); }
}
// Rounded piece fixed to the body side or end at distance u around it and height y, turned with the surface. size: half width, half height, half depth
const stick = (T, u, y, size, col, fin, o = {}) => { const p = on(T.S0, 6, 7, u, y), d = o.d ?? 0; for (const q of u === 0 || u === T.UL ? [1] : [1, -1]) { const r = [-Math.asin(p[4]), Math.atan2(p[3] * q, p[5]), 0]; T.k.pod(q * (p[0] + p[3] * d), p[1] + p[4] * d, p[2] + p[5] * d, ...size, col, fin, { e: 0.4, n: 12, m: 6, ...o, r }); } return p; };
const mirror = (T, z, y, { x = T.W + 0.045, s = [0.098, 0.064, 0.05], paint = true, base = 0.8 } = {}) => T.both(q => { T.k.pod(q * x, y, z, ...s, paint ? 0xffffff : TRIM, paint ? 'paint' : 'poly', { on: paint ? C.paint : 0, e: 0.55, n: 14, m: 10 }); T.k.pod(q * x, y, z - s[2] * 0.72, s[0] * 0.88, s[1] * 0.84, s[2] * 0.36, 0x9fb0ba, 'chrome', { e: 0.45, n: 12, m: 8, rough: 0.05 }); const w = x - s[0] * 0.6 - base; T.k.pod(q * (base + w / 2), y - s[1] * 0.62, z + 0.01, w / 2 + 0.01, 0.018, 0.034, TRIM, 'poly', { e: 0.5, n: 10, m: 6 }); });
// pull handle standing off the door skin at (z, y)
const handle = (T, z, y, { col = 0xffffff, fin = 'paint', on: code = C.paint, l = 0.1 } = {}) => { stick(T, T.U(z + 0.01), y - 0.004, [l * 0.62, 0.026, 0.004], 0x0b0c0d, 'poly', { e: 0.7 }); stick(T, T.U(z), y + 0.004, [l, 0.0135, 0.01], col, fin, { on: code, e: 0.5, d: 0.016 }); };
const wiper = (T, x0, x1, z0, y0, z1, y1) => { T.k.pipe([[x0, y0, z0], [(x0 + x1) / 2, (y0 + y1) / 2 + 0.018, (z0 + z1) / 2 + 0.01], [x1, y1, z1]], 0.007, 0x08090a, 'poly', { n: 5, len: 8 }); };
const plate = (T, id, y, d = 0.013) => { const f = id === 'front', o = on(T.S0, 6, 7, f ? 0 : T.UL, y), r = [-Math.asin(o[4]), f ? 0 : Math.PI, 0], at = q => [0, o[1] + o[4] * q, o[2] + o[5] * q]; const n = T.best ? 5 : 1; T.k.geo(new THREE.BoxGeometry(0.54, 0.135, 0.02, n), 0x15171a, 'poly', { at: at(d), r }); const g = new THREE.PlaneGeometry(0.52, 0.115, n), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, ...inTile(id, u.getX(i), 0.75 + u.getY(i) * 0.25)); T.k.geo(g, 0xffffff, 'paper', { at: at(d + 0.0112), r, on: C.print, rough: 0.5 }); };
const pipeTail = (T, x, y, z, R = 0.032) => { T.k.cyl(x, y, z, R, R, 0.16, 0x8f9498, 'chrome', { ax: 'z', n: 14, open: true }); T.k.cyl(x, y, z + 0.02, R * 0.9, R * 0.9, 0.1, 0x050505, 'rub', { ax: 'z', n: 12 }); };

CAR.sedan = {
  L: 2.25, W: 0.92, B: 1.38, h: 1.45, sh: 4, gb: 6, re: 8, hinge: [0.95, 1.1, 1.06, -1.7],
  loops: [
    { zf: 2.14, zr: -2.12, w: [[-2.2, 0.72], [-1.75, 0.85], [0, 0.868], [1.6, 0.86], [2.1, 0.74]], y: [[-2.2, 0.26], [-1.8, 0.21], [1.7, 0.18], [2.2, 0.2]], cf: [0.42, 0.32], cr: [0.32, 0.26], bf: 0.1, br: 0.05, n: 2 },
    { zf: 2.215, zr: -2.2, w: [[-2.2, 0.78], [-1.75, 0.885], [0, 0.905], [1.6, 0.895], [2.1, 0.78]], y: [[-2.2, 0.38], [-1.7, 0.34], [1.7, 0.31], [2.2, 0.33]], cf: [0.42, 0.33], cr: [0.32, 0.26], bf: 0.12, br: 0.06, n: 4 },
    { zf: 2.25, zr: -2.25, w: [[-2.2, 0.8], [-1.75, 0.898], [0, 0.92], [1.6, 0.905], [2.1, 0.79]], y: [[-2.2, 0.58], [0, 0.56], [1.6, 0.54], [2.2, 0.48]], cf: [0.42, 0.34], cr: [0.32, 0.26], bf: 0.12, br: 0.06, n: 4 },
    { zf: 2.205, zr: -2.225, w: [[-2.2, 0.79], [-1.75, 0.888], [0, 0.912], [1.6, 0.89], [2.1, 0.78]], y: [[-2.2, 0.83], [-1, 0.79], [0.9, 0.745], [1.7, 0.67], [2.2, 0.6]], cf: [0.42, 0.34], cr: [0.32, 0.26], bf: 0.12, br: 0.06, n: 3, sharp: true },
    { zf: 2.1, zr: -2.17, w: [[-2.2, 0.75], [-1.7, 0.835], [0, 0.868], [1.6, 0.84], [2.1, 0.74]], y: [[-2.2, 1.0], [-1.5, 0.965], [-0.5, 0.925], [0.9, 0.885], [1.6, 0.8], [2.1, 0.69]], cf: [0.42, 0.34], cr: [0.32, 0.24], bf: 0.12, br: 0.05, n: 3 },
    { zf: 1.72, zr: -2.04, w: [[-2.05, 0.68], [-1.6, 0.79], [0, 0.83], [1.2, 0.8], [1.7, 0.66]], y: [[-2.05, 1.045], [-1.4, 0.99], [0, 0.935], [0.9, 0.91], [1.4, 0.875], [1.72, 0.845]], cf: [0.38, 0.28], cr: [0.32, 0.22], bf: 0.08, br: 0.05, n: 4 },
    { zf: 1.14, zr: -1.68, w: [[-1.7, 0.66], [-1.2, 0.755], [0, 0.785], [0.9, 0.77], [1.1, 0.72]], y: [[-1.7, 1.07], [-1.2, 1.0], [0, 0.95], [0.8, 0.935], [1.14, 0.97]], cf: [0.34, 0.2], cr: [0.3, 0.2], bf: 0.07, br: 0.08, n: 4, sharp: true },
    { zf: 0.79, zr: -1.35, w: [[-1.4, 0.6], [-1, 0.68], [0, 0.708], [0.6, 0.69], [0.8, 0.65]], y: [[-1.4, 1.2], [0, 1.16], [0.8, 1.16]], cf: [0.31, 0.17], cr: [0.28, 0.18], bf: 0.07, br: 0.07, n: 4 },
    { zf: 0.37, zr: -0.98, w: [[-1, 0.52], [-0.6, 0.572], [0, 0.585], [0.3, 0.565]], y: [[-1, 1.362], [-0.3, 1.384], [0.36, 1.368]], cf: [0.26, 0.13], cr: [0.24, 0.14], bf: 0.06, br: 0.06, n: 3 },
    { zf: 0.2, zr: -0.82, w: 0.44, y: [[-0.85, 1.415], [-0.3, 1.436], [0.2, 1.418]], cf: [0.24, 0.14], cr: [0.24, 0.16], bf: 0.05, br: 0.05, n: 3 },
    { zf: -0.1, zr: -0.5, w: 0, y: 1.452, cf: [0, 0.2], cr: [0, 0.2], n: 1 },
  ],
  skirt: [[0, 0.3], [1, 0.27], [1.6, 0.27], [4, 0.27], [5.2, 0.3], [6, 0.34]],
  ws: [[0, 1.0], [0.67, 0.975], [0.715, 1.0], [0.55, 1.34], [0, 1.36]], rw: [[0, 1.105], [0.63, 1.085], [0.5, 1.335], [0, 1.345]],
  dlo: [[0.86, 0.965], [0.26, 1.338], [-0.1, 1.362], [-0.6, 1.355], [-0.98, 1.3], [-1.42, 1.05], [-1.36, 1.02], [-0.3, 0.98]],
  panes: [[[0.79, 0.978], [0.25, 1.322], [-0.22, 1.345], [-0.255, 0.988]], [[-0.335, 0.99], [-0.305, 1.345], [-0.62, 1.338], [-0.93, 1.27], [-1.0, 1.015]], [[-1.05, 1.022], [-0.995, 1.245], [-1.32, 1.055]]],
  hood: [[0, 1.21], [0.4, 1.17], [0.7, 0.98], [0.76, 1.02], [0.67, 1.7], [0.56, 2.05], [0, 2.17]], boot: [[0, -1.72], [0.58, -1.68], [0.62, -1.76], [0.6, -2.2], [0, -2.26]],
  low(m, T) {
    m = T.lamp(m, { p: [[0.45, 0.505], [0.5, 0.605], [0.74, 0.665], [1.03, 0.735], [1.1, 0.71], [0.92, 0.585], [0.66, 0.52]], bowls: [[0.585, 0.565, 0.043], [0.73, 0.6, 0.043]], strip: [0.48, 1.0, 0.5, 0.545] });
    m = T.tail(m, { p: [[0.4, 0.79], [0.38, 0.9], [0.72, 0.945], [1.06, 0.965], [1.04, 0.9], [0.8, 0.785]], parts: [[0x8a0f09, C.tail, 4, 0.55, 1.2], [0x8d8a84, C.back, 9, 0.36, 0.55, 0, 0.845], [0x8a4408, C.amber, 9, 0.36, 0.55, 0.845, 1]] });
    let g; [m, g] = T.well(m, sd.poly(mir([[0, 0.488], [0.4, 0.498], [0.45, 0.588], [0, 0.602]]), 0.03), 0.04); for (let y = 0.505; y < 0.6; y += 0.026) { const [b] = T.box(g, -1, 0.45, y, y + 0.009); T.k.mesh(b, CHR, 'chrome', { push: -0.012 }); }
    [m] = T.well(m, sd.poly(mir([[0, 0.335], [0.46, 0.335], [0.4, 0.425], [0, 0.43]]), 0.03), 0.05); [m] = T.well(m, sd.poly([[0.6, 0.335], [0.86, 0.35], [0.8, 0.44], [0.62, 0.41]], 0.02), 0.03, 0x0c0d0e); return m;
  },
  seams(U, UL) { const door = sd.poly([[U(0.9), 0.285], [U(0.95), 0.55], [U(0.87), 0.97], [U(0.87), 1.6], [U(-0.285), 1.6], [U(-0.285), 0.285]], 0.05), rear = sd.and(sd.poly([[U(-0.285), 0.285], [U(-0.285), 1.6], [U(-1.16), 1.6], [U(-1.16), 0.95], [U(-0.95), 0.285]], 0.03), sd.not(sd.circ(U(-1.38), 0.36, 0.475))); return { side: [door, rear, sd.or(sd.poly([[-1, -1], [U(1.76), -1], [U(1.76), 0.6], [0.92, 0.6], [0.6, 0.54], [0.48, 0.635], [-1, 0.64]], 0), sd.poly([[UL + 1, -1], [UL + 1, 0.735], [UL - 0.8, 0.735], [U(-1.74), 0.66], [U(-1.74), -1]], 0)), sd.or(sd.box(U(-1.62), 0.82, 0.075, 0.075, 0.03), sd.box(UL, 1.2, 0.5, 0.46, 0.03))] }; },
  trim(T) {
    const { k, both, UL } = T; cockpit(T, {}); mirror(T, 0.7, 0.995); handle(T, -0.17, 0.835); handle(T, -1.0, 0.865); wiper(T, -0.05, 0.62, 1.12, 0.985, 0.84, 1.0); wiper(T, -0.66, -0.02, 0.9, 0.985, 1.06, 1.03); plate(T, 'front', 0.38); plate(T, 'rear', 0.8, 0.02); stick(T, 0, 0.545, [0.05, 0.036, 0.008], CHR, 'chrome', { e: 0.9, n: 16, d: 0.01 }); pipeTail(T, 0.52, 0.28, -2.12);
    k.pod(0, 1.03, -1.36, 0.6, 0.015, 0.17, 0x1a1b1e, 'cloth', { e: 0.3 }); k.pod(0, 1.285, 0.36, 0.11, 0.032, 0.012, 0x15171a, 'poly', { e: 0.5 }); const fin = on(T.roof, 0, 2, 0, -0.78); k.pod(0, fin[1] + 0.02, -0.78, 0.016, 0.03, 0.06, 0xffffff, 'paint', { on: C.paint, e: 0.8, n: 10, m: 6 }); stick(T, 0.73, 0.385, [0.045, 0.03, 0.02], 0x8c9499, 'chrome', { d: 0.0 }); stick(T, UL - 0.62, 0.47, [0.12, 0.018, 0.008], 0x7a0d08, 'gloss'); stick(T, T.U(1.02) , 0.66, [0.03, 0.01, 0.004], 0xa8560c, 'gloss'); void both;
  },
};

// ---------- the other cars ----------
// Hong Kong's square saloon taxi
CAR.taxi = {
  L: 2.25, W: 0.92, B: 1.38, h: 1.45, sh: 4, gb: 6, re: 8, wheel: 'steel', flare: 0.008, hinge: [0.93, 1.05, 0.985, -1.5],
  loops: [
    { zf: 2.14, zr: -2.14, w: [[-2.2, 0.8], [-1.75, 0.86], [1.7, 0.855], [2.2, 0.79]], y: [[-2.2, 0.27], [-1.8, 0.23], [1.7, 0.21], [2.2, 0.24]], cf: [0.2, 0.16], cr: [0.2, 0.14], bf: 0.05, br: 0.03, n: 2 },
    { zf: 2.18, zr: -2.18, w: [[-2.2, 0.85], [-1.75, 0.9], [1.7, 0.895], [2.2, 0.83]], y: [[-2.2, 0.37], [2.2, 0.35]], cf: [0.2, 0.15], cr: [0.18, 0.13], bf: 0.05, br: 0.03, n: 4 },
    { zf: 2.19, zr: -2.19, w: [[-2.2, 0.865], [-1.75, 0.915], [0, 0.92], [1.7, 0.91], [2.2, 0.845]], y: [[-2.2, 0.6], [2.2, 0.57]], cf: [0.2, 0.15], cr: [0.17, 0.12], bf: 0.05, br: 0.03, n: 4 },
    { zf: 2.18, zr: -2.2, w: [[-2.2, 0.86], [-1.75, 0.91], [0, 0.915], [1.7, 0.9], [2.2, 0.835]], y: [[-2.2, 0.82], [0, 0.79], [2.2, 0.745]], cf: [0.18, 0.14], cr: [0.16, 0.11], bf: 0.05, br: 0.03, n: 3, sharp: true },
    { zf: 2.15, zr: -2.17, w: [[-2.2, 0.82], [-1.7, 0.865], [0, 0.875], [1.7, 0.855], [2.2, 0.8]], y: [[-2.2, 0.955], [-1, 0.925], [0.9, 0.9], [1.7, 0.86], [2.2, 0.815]], cf: [0.18, 0.14], cr: [0.15, 0.1], bf: 0.05, br: 0.03, n: 3 },
    { zf: 1.9, zr: -2.08, w: [[-2.1, 0.77], [-1.6, 0.82], [0, 0.835], [1.2, 0.82], [1.9, 0.72]], y: [[-2.1, 0.985], [0, 0.93], [0.9, 0.925], [1.9, 0.875]], cf: [0.22, 0.2], cr: [0.18, 0.12], bf: 0.05, br: 0.03, n: 4 },
    { zf: 1.02, zr: -1.52, w: [[-1.55, 0.7], [-1.2, 0.755], [0, 0.775], [0.8, 0.765], [1.05, 0.73]], y: [[-1.55, 1.0], [-1.2, 0.965], [0, 0.945], [1.02, 0.955]], cf: [0.24, 0.13], cr: [0.2, 0.12], bf: 0.05, br: 0.03, n: 4, sharp: true },
    { zf: 0.76, zr: -1.33, w: [[-1.35, 0.65], [0, 0.71], [0.76, 0.67]], y: 1.17, cf: [0.24, 0.12], cr: [0.2, 0.12], bf: 0.05, br: 0.03, n: 4 },
    { zf: 0.45, zr: -1.08, w: [[-1.1, 0.59], [-0.5, 0.625], [0.45, 0.6]], y: [[-1.1, 1.37], [-0.3, 1.385], [0.45, 1.37]], cf: [0.2, 0.1], cr: [0.18, 0.1], bf: 0.05, br: 0.03, n: 3 },
    { zf: 0.32, zr: -0.96, w: 0.5, y: [[-1, 1.418], [-0.3, 1.43], [0.32, 1.418]], cf: [0.18, 0.12], cr: [0.18, 0.12], bf: 0.04, br: 0.03, n: 3 },
    { zf: 0, zr: -0.6, w: 0, y: 1.442, cf: [0, 0.2], cr: [0, 0.2], n: 1 },
  ],
  ws: [[0, 0.985], [0.665, 0.975], [0.69, 1.0], [0.58, 1.345], [0, 1.36]], rw: [[0, 1.02], [0.64, 1.015], [0.55, 1.34], [0, 1.35]],
  dlo: [[0.82, 0.965], [0.38, 1.345], [-0.3, 1.36], [-1.02, 1.345], [-1.3, 0.985], [-0.3, 0.97]], panes: [[[0.74, 0.978], [0.36, 1.33], [-0.24, 1.345], [-0.265, 0.985]], [[-0.345, 0.985], [-0.33, 1.345], [-0.86, 1.335], [-0.93, 0.995]], [[-0.98, 0.998], [-0.91, 1.33], [-1.0, 1.325], [-1.23, 1.0]]],
  hood: [[0, 1.08], [0.72, 0.99], [0.76, 1.05], [0.72, 2.0], [0.66, 2.12], [0, 2.17]], boot: [[0, -1.56], [0.66, -1.54], [0.7, -1.62], [0.7, -2.1], [0, -2.2]],
  bend(q, t) { const a = Math.abs(q[2]), b = Math.max(0, Math.min(1, (a - 1.88) / 0.05)), y = q[1]; if (t < 3.2) { const f = Math.max(0, Math.min(1, (0.6 - y) / 0.02)) * Math.max(0, Math.min(1, (y - 0.33) / 0.02)); q[2] += Math.sign(q[2]) * 0.05 * f * b * Math.min(1, Math.max(0, (a - 1.88) / 0.2)); q[0] += 0.02 * f * b * Math.min(1, q[0] / 0.5); } },
  low(m, T) {
    const { UL, k } = T; let g; m = T.lamp(m, { p: [[0.5, 0.63], [0.5, 0.765], [0.86, 0.765], [0.86, 0.63]], r: 0.015, bowls: [[0.62, 0.698, 0.055], [0.77, 0.698, 0.05]] });
    let [a, rest] = T.box(m, 0.87, 1.03, 0.63, 0.765); k.mesh(a, 0x9a4a0a, 'gloss', { on: C.amber, glow: 8, rough: 0.15 }); m = rest; [m, g] = T.well(m, sd.poly(mir([[0, 0.635], [0.47, 0.635], [0.47, 0.765], [0, 0.77]]), 0.012), 0.035); for (let i = 0; i < 6; i++) { const [b] = T.box(g, -1, 0.47, 0.645 + i * 0.021, 0.653 + i * 0.021); k.mesh(b, CHR, 'chrome', { push: -0.008 }); }
    m = T.tail(m, { p: [[0.46, 0.68], [0.46, 0.87], [0.93, 0.87], [0.93, 0.68]], r: 0.012, parts: [[0x8a4408, C.amber, 9, 0.78, 1, 0, 1], [0x8d8a84, C.back, 9, 0.46, 0.58, 0, 0.77]] });
    for (const [y0, y1] of [[0.36, 0.585]]) for (const [a, b] of [[-1, 1.06], [UL - 1.06, UL + 1]]) { const [c, r2] = T.box(m, a, b, y0, y1); k.mesh(c, 0x1a1c1f, 'poly', { rough: 0.5 }); m = r2; } const [st, r3] = T.box(m, T.U(1.0), T.U(-0.98), 0.585, 0.625); k.mesh(st, 0x141517, 'poly'); m = r3; return T.label(m, 'taxiside', T.U(0.62), T.U(-0.02), 0.66, 0.775);
  },
  roof(m, T) { T.k.mesh(m, 0xaeb4b8, 'paint', { on: C.vinyl, uv: T.uT }); return { v: [], t: [] }; },
  seams(U, UL) { const door = sd.poly([[U(0.86), 0.27], [U(0.9), 0.55], [U(0.84), 0.97], [U(0.84), 1.6], [U(-0.3), 1.6], [U(-0.3), 0.27]], 0.03), rear = sd.and(sd.poly([[U(-0.3), 0.27], [U(-0.3), 1.6], [U(-1.1), 1.6], [U(-1.1), 0.95], [U(-0.98), 0.27]], 0.03), sd.not(sd.circ(U(-1.38), 0.36, 0.455))); return { side: [door, rear, sd.or(sd.box(0, 0, U(1.72), 0.6, 0), sd.box(UL, 0, UL - U(-1.72), 0.6, 0)), sd.or(sd.box(U(-1.64), 0.83, 0.07, 0.07, 0.02), sd.box(UL, 1.2, 0.72, 0.55, 0.03))] }; },
  trim(T) {
    const { k, UL } = T; cockpit(T, { col: 0x3a3d3a, dash: 0.62, rear: -0.92 }); mirror(T, 0.66, 1.0, { paint: false, x: 0.955 }); for (const z of [-0.18, -0.92]) handle(T, z, 0.835, { col: CHR, fin: 'chrome', on: 0 }); wiper(T, -0.05, 0.6, 1.02, 0.965, 0.88, 0.99); wiper(T, -0.62, -0.02, 0.9, 0.97, 0.98, 1.0); plate(T, 'front', 0.46); plate(T, 'rear', 0.75); pipeTail(T, 0.5, 0.29, -2.12, 0.026);
    k.pod(0, 1.505, -0.32, 0.27, 0.075, 0.075, 0xe9dfb8, 'gloss', { e: 0.35, on: C.head, glow: 0.7 }); k.box(0, 1.44, -0.32, 0.4, 0.05, 0.12, 0x1a1c1f, 'poly'); for (const s of [1, -1]) { const g = new THREE.PlaneGeometry(0.46, 0.115), u = g.attributes.uv; for (let i = 0; i < 4; i++) u.setXY(i, ...inTile('taxi', u.getX(i), u.getY(i))); k.geo(g, 0xffffff, 'paper', { at: [0, 1.505, -0.32 + s * 0.0765], r: [0, s > 0 ? 0 : Math.PI, 0], on: C.sign, rough: 0.4, glow: 0.9 }); }
    k.box(0, 0.965, 0.55, 0.12, 0.08, 0.02, 0x9a1812, 'gloss'); k.pod(0, 0.79, 2.165, 0.02, 0.028, 0.008, CHR, 'chrome', { e: 0.8 }); k.pod(0, 1.27, 0.46, 0.11, 0.03, 0.012, 0x15171a, 'poly', { e: 0.5 }); stick(T, UL, 0.6, [0.62, 0.012, 0.006], CHR, 'chrome', { d: 0.02 });
  },
};
CAR.police = {
  ...CAR.sedan, wheel: 'steel',
  low(m, T) { m = CAR.sedan.low(m, T); const { U, UL } = T, a = U(1.0), b = U(-0.98); if (HK) { m = T.band(m, U(1.7), UL - 1.0, 0.8, 0.83, 0xc22a1c); m = T.label(m, 'police', U(0.6), U(-0.62), 0.545, 0.735); m = T.band(m, U(1.0), UL - 1.0, 0.5, 0.8, 0x173a78); } else { m = T.label(m, 'police', U(0.62), U(-0.68), 0.49, 0.7); m = T.band(m, a, UL - 1.0, 0.755, 0.79, 0xc9a21c); m = T.band(m, a, UL - 1.0, 0.72, 0.755, 0xa81f18); m = T.band(m, a, UL - 1.0, 0.4, 0.45, 0x16305f); } void b; return m; },
  trim(T) {
    CAR.sedan.trim(T); const { k, both } = T; k.box(0, 1.475, -0.32, 1.16, 0.035, 0.2, 0x101113, 'poly'); k.pod(0, 1.535, -0.32, 0.61, 0.05, 0.13, 0x14161a, 'gloss', { e: 0.4, n: 24, m: 8 }); for (const [x, w, on_, col] of [[-0.45, 0.13, C.sirenA, 0xe01010], [-0.2, 0.09, C.sirenB, 0x1038e8], [0.2, 0.09, C.sirenA, 0xe01010], [0.45, 0.13, C.sirenB, 0x1038e8]]) k.pod(x, 1.537, -0.32, w, 0.052, 0.134, col, 'gloss', { e: 0.4, on: on_, glow: 9, rough: 0.12 });
    k.box(0, 0.6, 2.33, 0.6, 0.05, 0.05, BLK, 'gun'); both(q => { k.pipe([[q * 0.3, 0.28, 2.2], [q * 0.31, 0.45, 2.34], [q * 0.3, 0.72, 2.33], [q * 0.22, 0.79, 2.31], [0, 0.8, 2.31]], 0.024, BLK, 'gun'); k.pod(q * 0.86, 1.0, 0.86, 0.045, 0.05, 0.06, 0xb9bec2, 'chrome', { e: 0.8, n: 12, m: 8 }); k.pod(q * 0.3, 1.02, -1.25, 0.1, 0.03, 0.03, q > 0 ? 0x1038e8 : 0xe01010, 'gloss', { on: q > 0 ? C.sirenB : C.sirenA, glow: 7 }); });
  },
};
CAR.suv = {
  L: 2.3, W: 0.98, B: 1.4, h: 1.75, wr: 0.4, gap: 0.055, sh: 4, gb: 6, re: 8, flare: 0.022, clad: true, hinge: [1.08, 1.14, 1.6, -1.95],
  loops: [
    { zf: 2.16, zr: -2.16, w: [[-2.3, 0.78], [-1.8, 0.9], [0, 0.915], [1.6, 0.905], [2.2, 0.77]], y: [[-2.3, 0.4], [-1.85, 0.32], [1.75, 0.31], [2.3, 0.36]], cf: [0.38, 0.28], cr: [0.3, 0.22], bf: 0.08, br: 0.05, n: 2 },
    { zf: 2.26, zr: -2.26, w: [[-2.3, 0.84], [-1.8, 0.945], [0, 0.96], [1.6, 0.95], [2.2, 0.83]], y: [[-2.3, 0.5], [0, 0.45], [2.3, 0.48]], cf: [0.38, 0.28], cr: [0.28, 0.2], bf: 0.09, br: 0.05, n: 4 },
    { zf: 2.3, zr: -2.3, w: [[-2.3, 0.86], [-1.8, 0.965], [0, 0.98], [1.6, 0.965], [2.2, 0.85]], y: [[-2.3, 0.72], [0, 0.7], [2.3, 0.68]], cf: [0.38, 0.28], cr: [0.26, 0.2], bf: 0.09, br: 0.05, n: 4 },
    { zf: 2.27, zr: -2.27, w: [[-2.3, 0.85], [-1.8, 0.955], [0, 0.968], [1.6, 0.95], [2.2, 0.84]], y: [[-2.3, 0.94], [0, 0.93], [1.6, 0.89], [2.3, 0.84]], cf: [0.38, 0.27], cr: [0.24, 0.18], bf: 0.09, br: 0.05, n: 3, sharp: true },
    { zf: 2.18, zr: -2.23, w: [[-2.3, 0.82], [-1.8, 0.905], [0, 0.918], [1.6, 0.9], [2.2, 0.8]], y: [[-2.3, 1.12], [0, 1.07], [0.9, 1.05], [1.6, 1.02], [2.2, 0.945]], cf: [0.36, 0.26], cr: [0.22, 0.16], bf: 0.09, br: 0.05, n: 3 },
    { zf: 1.85, zr: -2.21, w: [[-2.3, 0.8], [-1.8, 0.88], [0, 0.885], [1.2, 0.87], [1.9, 0.72]], y: [[-2.3, 1.135], [0, 1.09], [0.9, 1.085], [1.85, 1.05]], cf: [0.36, 0.26], cr: [0.22, 0.16], bf: 0.08, br: 0.05, n: 4 },
    { zf: 1.2, zr: -2.19, w: [[-2.2, 0.77], [-1.8, 0.845], [0, 0.85], [0.9, 0.84], [1.2, 0.78]], y: [[-2.2, 1.15], [0, 1.11], [1.2, 1.135]], cf: [0.34, 0.2], cr: [0.22, 0.16], bf: 0.07, br: 0.05, n: 4, sharp: true },
    { zf: 0.9, zr: -2.12, w: [[-2.2, 0.71], [-1.8, 0.785], [0, 0.8], [0.9, 0.74]], y: 1.38, cf: [0.31, 0.18], cr: [0.22, 0.15], bf: 0.07, br: 0.05, n: 4 },
    { zf: 0.5, zr: -1.98, w: [[-2, 0.62], [-1.6, 0.685], [0, 0.7], [0.5, 0.67]], y: [[-2, 1.635], [-0.6, 1.665], [0.5, 1.635]], cf: [0.26, 0.13], cr: [0.2, 0.14], bf: 0.06, br: 0.05, n: 3 },
    { zf: 0.33, zr: -1.9, w: 0.57, y: [[-1.95, 1.69], [-0.6, 1.715], [0.33, 1.69]], cf: [0.24, 0.14], cr: [0.2, 0.14], bf: 0.05, br: 0.04, n: 3 },
    { zf: -0.1, zr: -1.6, w: 0, y: 1.735, cf: [0, 0.2], cr: [0, 0.2], n: 1 },
  ],
  skirt: [[0, 0.52], [1, 0.47], [1.6, 0.45], [4.4, 0.45], [5.2, 0.5], [6.4, 0.55]],
  ws: [[0, 1.17], [0.74, 1.145], [0.78, 1.17], [0.655, 1.605], [0, 1.625]], rw: [[0, 1.2], [0.7, 1.195], [0.6, 1.59], [0, 1.605]],
  dlo: [[0.94, 1.128], [0.4, 1.6], [0, 1.635], [-1.3, 1.625], [-1.83, 1.58], [-2.0, 1.2], [-1.94, 1.14], [0, 1.128]],
  panes: [[[0.86, 1.142], [0.385, 1.585], [-0.14, 1.612], [-0.16, 1.142]], [[-0.24, 1.142], [-0.225, 1.612], [-1.02, 1.605], [-1.07, 1.145]], [[-1.15, 1.15], [-1.1, 1.602], [-1.77, 1.562], [-1.92, 1.2], [-1.88, 1.155]]],
  hood: [[0, 1.27], [0.42, 1.23], [0.76, 1.04], [0.82, 1.1], [0.74, 1.8], [0.62, 2.1], [0, 2.25]],
  bend(q, t) { if (t > 8 && t < 9.4 && Math.abs(q[2] + 0.8) < 1.1) q[1] += 0.006; },
  low(m, T) {
    const { k, UL } = T; let g; m = T.lamp(m, { p: [[0.5, 0.79], [0.5, 0.905], [0.98, 0.955], [1.06, 0.93], [0.96, 0.83], [0.7, 0.785]], bowls: [[0.62, 0.845, 0.046], [0.78, 0.865, 0.046]], strip: [0.52, 0.98, 0.8, 0.815] });
    m = T.tail(m, { p: [[0.56, 0.86], [0.56, 1.0], [0.72, 1.07], [1.0, 1.085], [1.04, 1.03], [0.94, 0.86]], parts: [[0x8d8a84, C.back, 9, 0.5, 0.7, 0, 0.93], [0x8a4408, C.amber, 9, 0.5, 0.7, 0.93, 2], [0x8a0f09, C.tail, 4, 0.7, 2]] });
    [m, g] = T.well(m, sd.poly(mir([[0, 0.64], [0.4, 0.655], [0.475, 0.79], [0.46, 0.885], [0, 0.89]]), 0.04), 0.05); for (let y = 0.675; y < 0.88; y += 0.05) { const [b] = T.box(g, -1, 0.47, y, y + 0.02); k.mesh(b, 0x9aa0a4, 'chrome', { push: -0.014 }); }
    [m] = T.well(m, sd.poly([[0.62, 0.56], [0.88, 0.57], [0.84, 0.68], [0.64, 0.66]], 0.02), 0.03); return m;
  },
  seams(U, UL) { const door = sd.poly([[U(0.92), 0.46], [U(0.96), 0.7], [U(0.9), 1.12], [U(0.9), 1.9], [U(-0.2), 1.9], [U(-0.2), 0.46]], 0.05), rear = sd.and(sd.poly([[U(-0.2), 0.46], [U(-0.2), 1.9], [U(-1.13), 1.9], [U(-1.13), 1.05], [U(-1.0), 0.46]], 0.03), sd.not(sd.circ(U(-1.4), 0.4, 0.52))); return { side: [door, rear, sd.or(sd.poly([[-1, -1], [U(1.8), -1], [U(1.8), 0.76], [0.9, 0.79], [0.6, 0.77], [0.5, 0.915], [-1, 0.92]], 0), sd.poly([[UL + 1, -1], [UL + 1, 0.7], [UL - 0.75, 0.7], [U(-1.8), 0.8], [U(-1.8), -1]], 0)), sd.or(sd.box(U(-1.75), 0.93, 0.075, 0.075, 0.03), sd.box(UL, 1.25, 0.74, 0.55, 0.05))], top: [(x, z) => z > 0.45 || z < -1.9 ? 1 : Math.abs(x) - 0.56] }; },
  trim(T) {
    const { k, both, UL, U } = T; cockpit(T, { z: 0.0, y: 0.6, dash: 0.86, dy: 1.03, rear: -0.95, dw: 0.39, col: 0x3a342c }); mirror(T, 0.8, 1.17, { x: 1.03, s: [0.1, 0.08, 0.055], base: 0.86 }); handle(T, -0.08, 0.975); handle(T, -0.98, 0.99); wiper(T, -0.05, 0.66, 1.19, 1.15, 0.94, 1.17); wiper(T, -0.7, -0.02, 0.98, 1.15, 1.12, 1.19); plate(T, 'front', 0.575); plate(T, 'rear', 0.82, 0.016); stick(T, 0, 0.77, [0.065, 0.045, 0.01], CHR, 'chrome', { e: 0.9, n: 16, d: 0.012 }); pipeTail(T, 0.55, 0.36, -2.2);
    both(q => { k.pipe([[q * 0.61, 1.68, 0.2], [q * 0.62, 1.74, 0.08], [q * 0.625, 1.755, -0.8], [q * 0.61, 1.74, -1.7], [q * 0.6, 1.67, -1.82]], 0.016, 0xa0a5a8, 'chrome', { len: 24, n: 7 }); for (const z of [-0.4, -1.2]) k.pod(q * 0.622, 1.72, z, 0.014, 0.035, 0.05, BLK, 'poly', { n: 8, m: 6 }); }); for (const z of [-0.3, -1.2]) k.box(0, 1.755, z, 1.2, 0.022, 0.05, 0x24272a, 'poly', { b: 0.008 });
    k.box(0, 1.02, -1.78, 1.36, 0.03, 0.62, 0x1c1d20, 'cloth'); k.pod(0, 1.66, -1.98, 0.6, 0.014, 0.075, 0xffffff, 'paint', { on: C.paint, e: 0.35, n: 20, r: [0.12, 0, 0] }); stick(T, UL, 1.0, [0.3, 0.022, 0.012], CHR, 'chrome', { d: 0.012 }); stick(T, UL - 0.6, 0.6, [0.12, 0.018, 0.008], 0x7a0d08, 'gloss'); const w = on(T.cab, 0, 1, 0, 1.2); void w; k.pipe([[0.02, 1.2, -2.215], [0.2, 1.21, -2.2], [0.42, 1.24, -2.18]], 0.007, 0x08090a, 'poly', { n: 5, len: 6 }); void U;
  },
};
CAR.pickup = {
  L: 2.6, W: 0.98, B: 1.62, h: 1.75, wr: 0.42, gap: 0.06, sh: 4, gb: 6, re: 8, flare: 0.02, hinge: [1.12, 1.24, 1, -2.5],
  loops: [
    { zf: 2.44, zr: -2.5, w: [[-2.6, 0.86], [-1.9, 0.9], [0, 0.905], [1.9, 0.895], [2.5, 0.78]], y: [[-2.6, 0.48], [-2.1, 0.42], [2, 0.4], [2.6, 0.44]], cf: [0.3, 0.22], cr: [0.1, 0.08], bf: 0.07, br: 0.02, n: 2 },
    { zf: 2.55, zr: -2.56, w: [[-2.6, 0.91], [-1.9, 0.95], [0, 0.955], [1.9, 0.945], [2.5, 0.84]], y: [[-2.6, 0.56], [2.6, 0.54]], cf: [0.3, 0.22], cr: [0.1, 0.08], bf: 0.07, br: 0.02, n: 4 },
    { zf: 2.6, zr: -2.6, w: [[-2.6, 0.93], [-1.9, 0.975], [0, 0.98], [1.9, 0.965], [2.5, 0.86]], y: [[-2.6, 0.78], [2.6, 0.76]], cf: [0.3, 0.22], cr: [0.09, 0.07], bf: 0.07, br: 0.02, n: 4 },
    { zf: 2.58, zr: -2.6, w: [[-2.6, 0.925], [-1.9, 0.965], [0, 0.97], [1.9, 0.955], [2.5, 0.85]], y: [[-2.6, 1.0], [0, 0.99], [2.6, 0.94]], cf: [0.28, 0.2], cr: [0.09, 0.07], bf: 0.07, br: 0.02, n: 3, sharp: true },
    { zf: 2.5, zr: -2.6, w: [[-2.6, 0.9], [-1.9, 0.935], [0, 0.94], [1.9, 0.915], [2.5, 0.81]], y: [[-2.6, 1.11], [0, 1.1], [1.6, 1.09], [2.5, 1.05]], cf: [0.27, 0.2], cr: [0.08, 0.06], bf: 0.07, br: 0.02, n: 3 },
    { zf: 2.1, zr: -1.6, w: [[-1.6, 0.86], [0, 0.875], [1.4, 0.87], [2.1, 0.77]], y: [[-1.6, 1.115], [0, 1.115], [1.2, 1.135], [2.1, 1.12]], cf: [0.28, 0.2], cr: [0.12, 0.1], bf: 0.06, br: 0.02, n: 4 },
    { zf: 1.32, zr: -0.52, w: [[-0.5, 0.82], [0, 0.835], [1.1, 0.83], [1.3, 0.78]], y: [[-0.5, 1.12], [0.8, 1.125], [1.32, 1.17]], cf: [0.32, 0.18], cr: [0.12, 0.08], bf: 0.06, br: 0.02, n: 4, sharp: true },
    { zf: 1.02, zr: -0.49, w: [[-0.5, 0.765], [0, 0.785], [1, 0.74]], y: 1.4, cf: [0.3, 0.16], cr: [0.12, 0.08], bf: 0.06, br: 0.02, n: 4 },
    { zf: 0.66, zr: -0.42, w: [[-0.45, 0.675], [0, 0.69], [0.66, 0.67]], y: [[-0.45, 1.65], [0, 1.67], [0.66, 1.645]], cf: [0.24, 0.12], cr: [0.12, 0.08], bf: 0.05, br: 0.02, n: 3 },
    { zf: 0.5, zr: -0.34, w: 0.56, y: [[-0.4, 1.7], [0, 1.715], [0.5, 1.695]], cf: [0.22, 0.12], cr: [0.12, 0.08], bf: 0.04, br: 0.02, n: 3 },
    { zf: 0.25, zr: -0.15, w: 0, y: 1.735, cf: [0, 0.12], cr: [0, 0.12], n: 1 },
  ],
  ws: [[0, 1.21], [0.73, 1.185], [0.77, 1.205], [0.645, 1.615], [0, 1.635]], rw: [[0, 1.2], [0.66, 1.2], [0.6, 1.59], [0, 1.6]],
  dlo: [[1.06, 1.15], [0.56, 1.61], [0.1, 1.645], [-0.36, 1.635], [-0.42, 1.16], [0.3, 1.15]], panes: [[[0.98, 1.165], [0.55, 1.595], [0.1, 1.625], [-0.02, 1.625], [-0.02, 1.165]], [[-0.1, 1.17], [-0.1, 1.622], [-0.33, 1.615], [-0.375, 1.175]]],
  hood: [[0, 1.4], [0.42, 1.36], [0.78, 1.18], [0.84, 1.24], [0.8, 2.1], [0.7, 2.42], [0, 2.56]],
  deck(m, T) { // the open bed
    const { k } = T, f = sd.box(0, -1.56, 0.8, 0.96, 0.04), [, rest, ed] = cutOut(m, v => f(v[0], v[2]), 2, 0.06); k.mesh(flange(ed, v => [v[0], 0.7, v[2]]), 0xffffff, 'paint', { on: C.paint, uv: () => [0, 0.99] }); k.box(0, 0.69, -1.56, 1.6, 0.03, 1.92, 0x15171a, 'rub', { b: 0.004 }); if (T.hi) { for (let i = 0; i < 10; i++) k.box(-0.68 + i * 0.151, 0.712, -1.56, 0.055, 0.02, 1.88, 0x1c1e21, 'rub'); T.both(q => { k.box(q * 0.7, 0.86, -1.62, 0.2, 0.32, 0.86, 0xffffff, 'paint', { on: C.paint, b: 0.05 }); k.box(q * 0.87, 1.122, -1.56, 0.1, 0.02, 1.98, TRIM, 'poly', { b: 0.008 }); }); k.box(0, 1.122, -2.55, 1.66, 0.02, 0.08, TRIM, 'poly', { b: 0.008 }); } return rest;
  },
  low(m, T) {
    const { k } = T; let g; m = T.lamp(m, { p: [[0.56, 0.83], [0.56, 1.02], [0.86, 1.02], [1.0, 1.0], [1.0, 0.85], [0.8, 0.83]], r: 0.03, bowls: [[0.67, 0.925, 0.066], [0.83, 0.925, 0.05]], strip: [0.58, 0.96, 0.835, 0.85] });
    m = T.tail(m, { p: [[0.8, 0.74], [0.8, 1.05], [1.02, 1.05], [1.02, 0.74]], r: 0.02, parts: [[0x8d8a84, C.back, 9, 0.5, 2, 0.74, 0.82], [0x8a4408, C.amber, 9, 0.5, 2, 0.82, 0.88], [0x8a0f09, C.tail, 4, 0.5, 2, 0.88, 2]] });
    [m, g] = T.well(m, sd.poly(mir([[0, 0.72], [0.5, 0.725], [0.535, 0.76], [0.535, 0.99], [0.5, 1.02], [0, 1.03]]), 0.03), 0.06); for (const y of [0.79, 0.865, 0.94]) { const [b] = T.box(g, -1, 0.54, y, y + 0.028); k.mesh(b, 0xb0b5b8, 'chrome', { push: -0.012 }); } const [bar, r2] = T.box(m, -1, U1(T), 0.5, 0.68); k.mesh(bar, 0xaab0b4, 'chrome', { push: 0.018, rough: 0.2 }); m = r2; const [bar2, r3] = T.box(m, T.UL - 1.0, T.UL + 1, 0.5, 0.68); k.mesh(bar2, 0xaab0b4, 'chrome', { push: 0.016, rough: 0.2 }); return r3;
  },
  seams(U, UL) { return { side: [sd.poly([[U(1.12), 0.45], [U(1.14), 0.8], [U(1.08), 1.15], [U(1.08), 1.9], [U(-0.06), 1.9], [U(-0.06), 0.45]], 0.05), sd.poly([[U(-0.06), 0.45], [U(-0.06), 1.9], [U(-0.47), 1.9], [U(-0.47), 0.45]], 0.02), (u, y) => u - U(-0.56), sd.or(sd.box(U(-2.15), 0.97, 0.08, 0.08, 0.03), sd.box(UL, 1.0, 0.78, 0.29, 0.02))] }; },
  trim(T) {
    const { k, both, UL } = T; cockpit(T, { z: 0.2, y: 0.62, dash: 1.0, dy: 1.05, rear: null, dw: 0.39, col: 0x2c2f33 }); mirror(T, 0.92, 1.22, { x: 1.05, s: [0.095, 0.11, 0.055], base: 0.86, paint: false }); handle(T, 0.04, 1.02, { col: BLK, fin: 'poly', on: 0 }); wiper(T, -0.05, 0.66, 1.33, 1.185, 1.08, 1.205); wiper(T, -0.7, -0.02, 1.12, 1.185, 1.26, 1.22); plate(T, 'front', 0.59, 0.036); plate(T, 'rear', 0.59, 0.034); stick(T, 0, 0.88, [0.11, 0.045, 0.01], CHR, 'chrome', { e: 0.9, n: 16, d: 0.014 }); pipeTail(T, 0.6, 0.44, -2.5); k.pod(0, 1.72, -0.36, 0.2, 0.016, 0.02, 0x7a0d08, 'gloss', { on: C.tail, glow: 3 }); stick(T, UL, 0.98, [0.12, 0.03, 0.012], 0x16181a, 'poly', { d: 0.012 }); stick(T, 0.75, 0.6, [0.045, 0.03, 0.02], 0x8c9499, 'chrome', { d: 0.03 });
    k.pipe([[-0.78, 1.1, -0.66], [-0.76, 1.5, -0.66], [-0.66, 1.84, -0.62], [0, 1.87, -0.6], [0.66, 1.84, -0.62], [0.76, 1.5, -0.66], [0.78, 1.1, -0.66]], 0.032, BLK, 'gun', { len: 40, n: 9 }); both(q => k.pipe([[q * 0.77, 1.38, -0.66], [q * 0.8, 1.12, -1.3]], 0.026, BLK, 'gun', { len: 3 })); for (const x of [-0.45, -0.15, 0.15, 0.45]) { k.cyl(x, 1.955, -0.58, 0.075, 0.06, 0.07, BLK, 'poly', { ax: 'z', n: 18 }); k.cyl(x, 1.955, -0.54, 0.064, 0.064, 0.012, 0xc9ced2, 'chrome', { ax: 'z', n: 18, rough: 0.1 }); k.cyl(x, 1.955, -0.532, 0.03, 0.03, 0.01, 0xfff0d6, 'glow', { ax: 'z', n: 12, on: C.head, glow: 9 }); }
  },
};
const U1 = T => T.U(2.12);
// Forward-control vans: Lz half length, nose length, roof height
const vanLoops = ({ L, W, top, nose = 0.48, lean = 0.72, belt = 1.12, tuck = 0.12, tail = 0.1, sill = 0.3 }) => {
  const w = (d, k = 1) => [[-L, W - d - 0.05 * k], [-L + 0.5, W - d], [L - 1.1, W - d], [L - 0.35, W - d - 0.05 * k], [L, W - d - 0.13 * k]], y = (a, b) => [[-L, a], [L - 1.2, a], [L - 0.3, b]], F = [0.3, 0.24], R = [0.14, 0.1];
  return [
    { zf: L - 0.12, zr: -L + 0.08, w: w(0.075), y: [[-L, sill + 0.06], [-L + 0.5, sill], [L - 0.6, sill - 0.02], [L, sill + 0.02]], cf: F, cr: R, bf: 0.07, br: 0.02, n: 2 },
    { zf: L - 0.04, zr: -L + 0.02, w: w(0.02), y: y(sill + 0.12, sill + 0.13), cf: F, cr: R, bf: 0.07, br: 0.02, n: 4 },
    { zf: L, zr: -L, w: w(0), y: y(0.72, 0.68), cf: F, cr: R, bf: 0.07, br: 0.02, n: 4 },
    { zf: L - 0.03, zr: -L, w: w(0.004), y: y(0.96, 0.88), cf: F, cr: R, bf: 0.07, br: 0.02, n: 3 },
    { zf: L - 0.12, zr: -L + 0.005, w: w(0.012), y: y(belt - 0.03, belt - 0.12), cf: F, cr: R, bf: 0.07, br: 0.02, n: 2 },
    { zf: L - nose * 0.55, zr: -L + 0.01, w: w(0.024, 0.8), y: y(belt - 0.015, belt - 0.045), cf: F, cr: R, bf: 0.07, br: 0.02, n: 3 },
    { zf: L - nose, zr: -L + 0.015, w: w(0.034, 0.5), y: y(belt, belt + 0.01), cf: [0.3, 0.17], cr: R, bf: 0.07, br: 0.02, n: 3, sharp: true },
    { zf: L - nose - lean * 0.42, zr: -L + 0.03, w: w(0.034 + tuck * 0.32, 0.4), y: belt + (top - belt) * 0.42, cf: [0.28, 0.16], cr: R, bf: 0.07, br: 0.02, n: 3 },
    { zf: L - nose - lean, zr: -L + tail, w: w(0.034 + tuck, 0.3), y: top - 0.2, cf: [0.26, 0.15], cr: [0.16, 0.12], bf: 0.06, br: 0.02, n: 3 },
    { zf: L - nose - lean - 0.17, zr: -L + tail + 0.09, w: w(0.034 + tuck + 0.13, 0.3), y: top - 0.075, cf: [0.24, 0.15], cr: [0.16, 0.12], bf: 0.05, br: 0.02, n: 3 },
    { zf: L - nose - lean - 0.8, zr: -L + tail + 0.6, w: 0, y: top - 0.02, cf: [0, 0.3], cr: [0, 0.3], n: 1 },
  ];
};
const cabFloor = (T, z0, z1, y = 0.5) => T.k.box(0, y, (z0 + z1) / 2, (T.W - 0.1) * 2, 0.04, z1 - z0, 0x1b1c1e, 'rub', { b: 0.005, on: C.inside });
CAR.van = {
  L: 2.5, W: 1, B: 1.55, h: 2.2, wr: 0.38, gap: 0.05, sh: 4, gb: 6, re: 8, flare: 0.012, wheel: 'steel', loops: vanLoops({ L: 2.5, W: 1, top: 2.2 }), hinge: [1.1, 2, 2, -2.4],
  ws: [[0, 1.19], [0.79, 1.165], [0.83, 1.19], [0.735, 1.95], [0, 1.975]], rw: [[0.03, 1.24], [0.74, 1.24], [0.7, 1.86], [0.03, 1.88]],
  dlo: [[1.79, 1.17], [1.24, 1.9], [0.75, 1.93], [0.7, 1.19], [0.76, 1.155]], panes: [[[1.7, 1.185], [1.22, 1.875], [0.78, 1.9], [0.75, 1.18]]],
  low(m, T) {
    const { k, UL, U } = T; let g; m = T.lamp(m, { p: [[0.56, 0.72], [0.56, 0.9], [0.78, 0.94], [1.04, 0.955], [1.02, 0.8], [0.86, 0.72]], bowls: [[0.68, 0.815, 0.06], [0.84, 0.84, 0.05]] });
    m = T.tail(m, { p: [[0.86, 0.7], [0.86, 1.075], [1.04, 1.075], [1.04, 0.7]], r: 0.015, parts: [[0x8d8a84, C.back, 9, 0.5, 2, 0.7, 0.79], [0x8a4408, C.amber, 9, 0.5, 2, 0.79, 0.88], [0x8a0f09, C.tail, 4, 0.5, 2, 0.88, 2]] });
    [m, g] = T.well(m, sd.poly(mir([[0, 0.76], [0.44, 0.765], [0.47, 0.875], [0, 0.885]]), 0.02), 0.04); for (const y of [0.785, 0.825, 0.86]) { const [b] = T.box(g, -1, 0.46, y, y + 0.012); k.mesh(b, 0x9aa0a4, 'chrome', { push: -0.012 }); } [m] = T.well(m, sd.poly(mir([[0, 0.46], [0.55, 0.465], [0.5, 0.57], [0, 0.575]]), 0.03), 0.04); void g;
    for (const [a, b] of [[-1, U(2.02)], [UL - 1.0, UL + 1]]) { const [c, r] = split(m, v => Math.max(v[7] - 0.62, a - v[6], v[6] - b)); void c; void r; } const [lo, hi] = split(m, v => v[7] - 0.6), [fr, r1] = split(lo, v => v[6] - U(2.0)), [re, r2] = split(r1, v => UL - 1.02 - v[6]); for (const q of [fr, re]) k.mesh(q, 0x2a2d30, 'poly', { rough: 0.6 }); m = join(hi, r2);
    const [st, r3] = T.box(m, U(1.08), U(-1.06), 0.7, 0.765); k.mesh(st, 0x1a1c1f, 'poly', { rough: 0.6 }); return r3;
  },
  cab(m, T) { return T.label(m, 'cargo', T.U(0.42), T.U(-1.62), 1.24, 1.84); },
  seams(U, UL) { return { side: [sd.poly([[U(1.72), 0.36], [U(1.9), 0.85], [U(1.92), 1.12], [U(1.3), 2.02], [U(0.66), 2.02], [U(0.66), 0.36]], 0.04), sd.poly([[U(0.6), 0.42], [U(0.6), 1.99], [U(-0.72), 1.99], [U(-0.72), 0.42]], 0.04), sd.box(UL, 1.2, 0.83, 0.82, 0.03), sd.or(sd.box(UL, 1.2, 0.004, 0.8, 0), sd.box(U(-1.2), 1.02, 0.55, 0.004, 0))] }; },
  trim(T) {
    const { k, both, UL, U } = T; cockpit(T, { z: 1.12, y: 0.72, dash: 1.66, dy: 1.08, rear: null, dw: 0.44, col: 0x2a2c30, w: 0.86 }); cabFloor(T, -2.4, 1.1, 0.52); k.box(0, 1.2, 0.62, 1.7, 1.4, 0.03, 0x2a2c2f, 'poly'); mirror(T, 1.72, 1.3, { x: 1.1, s: [0.08, 0.13, 0.05], base: 0.92, paint: false }); handle(T, 0.78, 0.98, { col: BLK, fin: 'poly', on: 0 }); handle(T, 0.45, 0.98, { col: BLK, fin: 'poly', on: 0 }); wiper(T, -0.05, 0.72, 2.03, 1.165, 1.86, 1.2); wiper(T, -0.76, -0.02, 1.9, 1.165, 2.0, 1.22); plate(T, 'front', 0.53, 0.018); plate(T, 'rear', 0.72, 0.016); stick(T, 0, 0.94, [0.07, 0.04, 0.01], CHR, 'chrome', { e: 0.9, n: 16, d: 0.012 }); pipeTail(T, 0.6, 0.34, -2.44);
    stick(T, UL - 0.07, 1.02, [0.018, 0.09, 0.012], CHR, 'chrome', { d: 0.014 }); both(q => { for (const y of [0.8, 1.5, 1.95]) k.pod(q * 0.86, y, -2.47, 0.035, 0.05, 0.02, 0xffffff, 'paint', { on: C.paint, n: 10, m: 6 }); }); k.box(0, 2.0, -2.42, 0.5, 0.03, 0.03, 0x7a0d08, 'gloss', { on: C.tail, glow: 3 }); for (const z of [-1.7, -0.9, -0.1]) k.pod(0, 2.185, z, 0.72, 0.01, 0.05, 0xffffff, 'paint', { on: C.paint, e: 0.4, n: 18, m: 6 }); both(q => k.box(q * 0.45, 1.3, -1.5, 0.7, 0.9, 1.2, 0x5b4a34, 'cloth', { b: 0.03 })); void U;
  },
};
CAR.ambulance = {
  L: 2.6, W: 1.02, B: 1.6, h: 2.5, wr: 0.38, gap: 0.055, sh: 4, gb: 6, re: 8, flare: 0.012, wheel: 'steel', loops: vanLoops({ L: 2.6, W: 1.02, top: 2.42, nose: 0.62, lean: 0.86, tuck: 0.09, tail: 0.07 }), hinge: [1.1, 2, 2, -2.4],
  ws: [[0, 1.19], [0.8, 1.165], [0.84, 1.19], [0.77, 1.9], [0, 1.93]], rw: [[0.03, 1.36], [0.72, 1.36], [0.7, 1.86], [0.03, 1.88]],
  dlo: [[1.72, 1.17], [1.18, 1.86], [0.72, 1.89], [0.67, 1.19], [0.73, 1.155]], panes: [[[1.63, 1.185], [1.16, 1.835], [0.75, 1.86], [0.72, 1.18]]],
  low(m, T) {
    const { k, UL, U } = T; m = CAR.van.low(m, T); void k; m = T.band(m, U(1.02), UL - 0.98, 0.8, 0.845, 0xc9281c); const a = U(0.95), b = UL - 1.0, n = 14, w = (b - a) / n; for (let i = 0; i < n; i++) m = T.band(m, a + i * w, a + (i + 1) * w, 0.865, 1.0, i % 2 ? 0xc3201a : 0xd8d23a); return m;
  },
  cab(m, T) { const { U, UL } = T; m = T.label(m, 'amb', U(0.5), U(-1.42), 1.2, 1.44); m = T.label(m, 'star', U(0.06), U(-0.42), 1.55, 2.03); m = T.label(m, 'ambcn', U(-0.62), U(-1.5), 1.62, 1.9); void UL; return m; },
  seams: CAR.van.seams,
  trim(T) {
    CAR.van.trim(T); const { k, both } = T; k.box(0, 2.385, 0.86, 1.3, 0.04, 0.22, BLK, 'poly'); k.pod(0, 2.45, 0.86, 0.72, 0.058, 0.13, 0x15171b, 'gloss', { e: 0.4, n: 24, m: 8 }); for (const [x, c, col] of [[-0.52, C.sirenA, HK ? 0x1038e8 : 0xe01010], [-0.22, C.sirenB, 0xe01010], [0.22, C.sirenA, HK ? 0x1038e8 : 0xe01010], [0.52, C.sirenB, 0xe01010]]) k.pod(x, 2.452, 0.86, 0.13, 0.06, 0.134, col, 'gloss', { e: 0.4, on: c, glow: 9, rough: 0.12 });
    both(q => { k.pod(q * 0.72, 2.33, -2.38, 0.12, 0.05, 0.08, 0xe01010, 'gloss', { e: 0.4, on: q > 0 ? C.sirenA : C.sirenB, glow: 9, rough: 0.12 }); k.pod(q * 0.93, 2.12, -0.6, 0.02, 0.05, 0.13, 0xe01010, 'gloss', { e: 0.4, on: q > 0 ? C.sirenB : C.sirenA, glow: 8, rough: 0.12 }); k.pod(q * 0.92, 2.12, 0.1, 0.018, 0.04, 0.08, 0xc8cccc, 'gloss', { e: 0.4 }); }); k.box(0, 2.41, -0.9, 0.86, 0.07, 0.9, 0xd8dad6, 'poly', { b: 0.03 }); k.box(0, 2.45, -0.9, 0.6, 0.02, 0.6, 0x26282b, 'poly'); k.box(0, 0.44, -2.62, 1.3, 0.05, 0.16, 0x2a2d30, 'steel', { b: 0.01 });
  },
};
CAR.minibus = {
  L: 3.1, W: 1.03, B: 1.75, h: 2.5, wr: 0.38, gap: 0.05, sh: 4, gb: 6, re: 8, flare: 0.01, wheel: 'steel', loops: vanLoops({ L: 3.1, W: 1.03, top: 2.38, nose: 0.2, lean: 0.42, belt: 1.14, tuck: 0.07, tail: 0.09 }), hinge: [1.1, 2, 2, -2.4],
  ws: [[0, 1.2], [0.86, 1.185], [0.9, 1.21], [0.86, 1.88], [0, 1.9]], rw: [[0, 1.3], [0.78, 1.3], [0.74, 1.95], [0, 1.96]],
  dlo: [[2.72, 1.19], [2.42, 1.98], [2.36, 2.03], [-2.7, 2.03], [-2.86, 1.98], [-2.9, 1.24], [-2.84, 1.18]], panes: [[[2.63, 1.21], [2.37, 1.99], [1.86, 1.995], [1.86, 1.205]], ...[1.78, 0.88, -0.02, -0.92, -1.82].map((z, i) => [[z, 1.215], [z, 1.99], [z - (i === 4 ? 0.98 : 0.82), 1.99], [z - (i === 4 ? 1.02 : 0.82), 1.215]])],
  low(m, T) {
    const { k, UL, U } = T; let g; m = T.lamp(m, { p: [[0.62, 0.7], [0.62, 0.86], [1.0, 0.86], [1.0, 0.7]], r: 0.03, bowls: [[0.72, 0.78, 0.06], [0.88, 0.78, 0.055]] }); const [am, r0] = T.box(m, 1.02, 1.12, 0.71, 0.85); k.mesh(am, 0x9a4a0a, 'gloss', { on: C.amber, glow: 8, rough: 0.15 }); m = r0;
    m = T.tail(m, { p: [[0.82, 0.62], [0.82, 1.02], [0.97, 1.02], [0.97, 0.62]], r: 0.012, parts: [[0x8d8a84, C.back, 9, 0.5, 2, 0.62, 0.72], [0x8a4408, C.amber, 9, 0.5, 2, 0.72, 0.84], [0x8a0f09, C.tail, 4, 0.5, 2, 0.84, 2]] });
    [m, g] = T.well(m, sd.poly(mir([[0, 0.72], [0.48, 0.72], [0.48, 0.84], [0, 0.84]]), 0.02), 0.035); for (const y of [0.745, 0.775, 0.805]) { const [b] = T.box(g, -1, 0.47, y, y + 0.012); k.mesh(b, CHR, 'chrome', { push: -0.01 }); }
    const [lo, hi] = split(m, v => v[7] - 0.58), [fr, r1] = split(lo, v => v[6] - U(2.5)), [re, r2] = split(r1, v => UL - 1.0 - v[6]); for (const q of [fr, re]) k.mesh(q, 0x34373a, 'poly', { rough: 0.55 }); m = join(hi, r2); m = T.label(m, 'bus', U(0.6), U(-0.1), 0.86, 1.02);
    const [st, r3] = split(split(m, v => 0.62 - v[7])[0], v => v[7] - 0.8), below = split(m, v => 0.62 - v[7])[1]; k.mesh(st, 0xffffff, 'paint', { on: C.paint2, uv: T.uS }); return join(r3, below);
  },
  cab(m, T) { const [up, r] = split(m, v => 2.07 - v[1]); T.k.mesh(up, 0xffffff, 'paint', { on: C.paint2, uv: T.uS }); return r; },
  roof(m, T) { T.k.mesh(m, 0xffffff, 'paint', { on: C.paint2, uv: T.uT }); return { v: [], t: [] }; },
  seams(U, UL) { return { side: [sd.poly([[U(2.66), 0.4], [U(2.74), 1.17], [U(2.4), 2.1], [U(1.82), 2.1], [U(1.82), 0.4]], 0.03), sd.box(UL, 1.25, 0.78, 0.7, 0.04), sd.or(...[1.0, 0.1, -0.8].map(z => sd.box(U(z), 0.9, 0.004, 0.28, 0))), sd.or(sd.box(U(-2.45), 0.72, 0.28, 0.14, 0.02), sd.box(U(0.3), 0.5, 0.3, 0.09, 0.02))] }; },
  trim(T) {
    const { k, both } = T; cockpit(T, { z: 1.95, y: 0.82, dash: 2.5, dy: 1.1, rear: null, dw: 0.5, col: 0x35473c, w: 0.88 }); cabFloor(T, -2.95, 1.75, 0.62); inner(k, () => { for (let z = 1.1; z > -2.6; z -= 0.78) for (const [x, w] of [[-0.66, 0.2], [-0.23, 0.2], [0.62, 0.22]]) seat(k, x, 0.98, z, { w, col: 0x35473c, back: 0.32 }); }); both(q => { k.cyl(q * 0.34, 1.95, -0.6, 0.012, 0.012, 3.6, 0xc9a21c, 'gloss', { ax: 'z', n: 7 }); for (const z of [1.0, -0.6, -2.0]) k.cyl(q * 0.34, 1.4, z, 0.013, 0.013, 1.3, 0xc9a21c, 'gloss', { n: 7 }); });
    mirror(T, 2.9, 1.5, { x: 1.17, s: [0.09, 0.16, 0.045], base: 0.94, paint: false }); wiper(T, -0.05, 0.76, 2.92, 1.19, 2.76, 1.23); wiper(T, -0.8, -0.02, 2.82, 1.19, 2.9, 1.24); plate(T, 'front', 0.5, 0.018); plate(T, 'rear', 0.74, 0.016); pipeTail(T, 0.6, 0.36, -3.05); stick(T, 0, 0.95, [0.05, 0.05, 0.01], CHR, 'chrome', { e: 0.9, n: 14, d: 0.01 });
    const sign = (id, x, y, z, w, h, r = [0, 0, 0]) => { const g = new THREE.PlaneGeometry(w, h), u = g.attributes.uv; for (let i = 0; i < 4; i++) u.setXY(i, ...inTile(id, u.getX(i), u.getY(i))); k.geo(g, 0xffffff, 'paper', { at: [x, y, z], r, on: C.sign, rough: 0.3, glow: 2.4 }); }, f = on(T.cab, 0, 1, 0, 2.0); k.box(0, 2.13, f[2] - 0.05, 1.36, 0.24, 0.16, 0x0c0a08, 'gloss', { b: 0.03 }); sign('dest', 0.16, 2.13, f[2] + 0.032, 0.94, 0.18); sign('route', -0.45, 2.13, f[2] + 0.032, 0.24, 0.18);
    k.box(0, 2.43, -0.9, 1.0, 0.13, 1.15, 0xb9bcb6, 'poly', { b: 0.04 }); for (let i = 0; i < 6; i++) k.box(0, 2.5, -1.3 + i * 0.16, 0.8, 0.012, 0.05, 0x26282a, 'poly'); k.box(0, 2.41, 1.1, 0.6, 0.06, 0.5, 0xb9bcb6, 'poly', { b: 0.02 }); both(q => { k.pod(q * 0.62, 2.31, f[2] - 0.16, 0.035, 0.03, 0.05, 0xc8660f, 'gloss', { on: C.amber, glow: 8 }); k.pod(q * 0.72, 2.12, -3.02, 0.05, 0.025, 0.02, 0x7a0d08, 'gloss', { on: C.tail, glow: 3 }); });
  },
};

// ---------- two wheels ----------
// +400 turns with the handlebar, +500 with the crank, +600 follows a pedal. hinge: head stock y, z; crank y, z; rake.
const BIKE = {
  motorbike: { hinge: [0.86, 0.46, 0, 0], rake: 0.42, front: 0.71 }, scooter: { hinge: [0.86, 0.42, 0, 0], rake: 0.4, front: 0.64 }, bicycle: { hinge: [0.76, 0.34, 0.3, -0.06], rake: 0.3, front: 0.53 },
};
// Mudguard: a rolled strip round a wheel, from angle a0 to a1 (0 = forward, a quarter turn = up).
const guard = (k, y, z, r, w, a0, a1, on) => { const g = new THREE.LatheGeometry([[r - 0.022, -w], [r - 0.004, -w * 0.88], [r + 0.006, -w * 0.45], [r + 0.009, 0], [r + 0.006, w * 0.45], [r - 0.004, w * 0.88], [r - 0.022, w]].map(a => new THREE.Vector2(...a)), 26, a0, a1 - a0).rotateZ(H); k.geo(g, 0xffffff, 'paint', { on, at: [0, y, z] }); };
const PT = { on: C.paint }, ST = 400, both2 = f => { f(1); f(-1); };
const BUILD = {
  motorbike(k, g) {
    const pipe = (pts, r, col, fin, o) => k.pipe(pts, r, col, fin, { n: 9, len: 22, ...o });
    // tank, seat, tail
    k.loft([{ y: -0.3, x: 0.06, z: 0.05, oz: 0.02 }, { y: -0.22, x: 0.115, z: 0.095, oz: 0.01 }, { y: -0.08, x: 0.155, z: 0.125 }, { y: 0.08, x: 0.16, z: 0.13 }, { y: 0.2, x: 0.115, z: 0.105, oz: 0.012 }, { y: 0.26, x: 0.05, z: 0.045, oz: 0.03 }], 0xffffff, 'paint', { ...PT, at: [0, 0.83, 0.12], r: [H - 0.12, 0, 0], seg: 26, sub: 4 }); both2(s => k.pod(s * 0.145, 0.8, 0.13, 0.02, 0.05, 0.13, 0x121315, 'rub', { e: 0.6, r: [-0.1, s * 0.08, 0] })); k.cyl(0, 0.968, 0.16, 0.034, 0.034, 0.014, CHR, 'chrome', { n: 18, r: [0.1, 0, 0] });
    k.loft([{ y: -0.4, x: 0.09, z: 0.03, oz: -0.05 }, { y: -0.3, x: 0.125, z: 0.045, oz: -0.02 }, { y: -0.1, x: 0.125, z: 0.045, oz: 0.0 }, { y: 0.05, x: 0.14, z: 0.05, oz: 0.028 }, { y: 0.22, x: 0.1, z: 0.05, oz: 0.02 }, { y: 0.3, x: 0.06, z: 0.03, oz: 0.0 }], 0x17181a, 'cloth', { at: [0, 0.8, -0.34], r: [H, 0, 0], seg: 20, sub: 4, rough: 0.62 });
    k.loft([{ y: -0.32, x: 0.05, z: 0.03, oz: -0.05 }, { y: -0.2, x: 0.1, z: 0.05, oz: -0.02 }, { y: 0.1, x: 0.12, z: 0.06 }, { y: 0.26, x: 0.09, z: 0.05, oz: 0.02 }], 0xffffff, 'paint', { ...PT, at: [0, 0.74, -0.46], r: [H + 0.12, 0, 0], seg: 20, sub: 3 }); k.pod(0, 0.8, -0.79, 0.075, 0.03, 0.03, 0x7a0d08, 'gloss', { on: C.tail, glow: 4, rough: 0.12 }); both2(s => { k.pod(s * 0.155, 0.75, -0.72, 0.034, 0.02, 0.026, 0x9a4a0a, 'gloss', { on: C.amber, glow: 8 }); k.cyl(s * 0.1, 0.75, -0.72, 0.008, 0.008, 0.09, BLK, 'poly', { ax: 'x', n: 6 }); });
    pipe([[0, 0.76, -0.72], [0, 0.66, -0.88], [0, 0.55, -0.95]], 0.016, BLK, 'poly'); const pg = new THREE.PlaneGeometry(0.2, 0.09), u = pg.attributes.uv; for (let i = 0; i < 4; i++) u.setXY(i, ...inTile('rear', u.getX(i), 0.75 + u.getY(i) * 0.25)); k.geo(pg, 0xffffff, 'paper', { at: [0, 0.57, -0.972], r: [0.35, Math.PI, 0], on: C.print, rough: 0.5 }); k.box(0, 0.57, -0.962, 0.21, 0.1, 0.012, BLK, 'poly', { r: [-0.35, 0, 0] });
    // frame and engine
    both2(s => { pipe([[s * 0.03, 0.9, 0.42], [s * 0.1, 0.72, 0.3], [s * 0.13, 0.5, 0.26], [s * 0.12, 0.27, 0.16], [s * 0.12, 0.25, -0.14], [s * 0.12, 0.45, -0.24], [s * 0.1, 0.72, -0.26]], 0.018, 0x1a1c1e, 'gloss'); pipe([[s * 0.04, 0.88, 0.36], [s * 0.1, 0.77, 0], [s * 0.1, 0.73, -0.3], [s * 0.08, 0.74, -0.62]], 0.016, 0x1a1c1e, 'gloss'); k.box(s * 0.095, 0.37, -0.45, 0.035, 0.055, 0.56, 0x3a3e41, 'steel', { r: [0.09, 0, 0], b: 0.012 }); k.lathe(s * 0.135, 0.36, -0.6, [[0.016, 0], [0.016, 0.1], [0.026, 0.1], [0.026, 0.3], [0.015, 0.3], [0.015, 0.4]], 0x9aa0a4, 'chrome', { n: 12, r: [0.32, 0, 0] }); for (let i = 0; i < 6; i++) k.tor(s * 0.135, 0.47 + i * 0.033, -0.564 + i * 0.011, 0.026, 0.007, 0xb02a1a, 'gloss', { r: [H + 0.32, 0, 0], n: 12, m: 5 }); });
    k.pod(0, 0.37, -0.03, 0.15, 0.13, 0.2, 0x4d5256, 'steel', { e: 0.35, n: 20, rough: 0.4 }); both2(s => { k.cyl(s * 0.155, 0.38, -0.1, 0.098, 0.098, 0.03, 0x6d7276, 'steel', { ax: 'x', n: 24, rough: 0.3 }); k.cyl(s * 0.155, 0.35, 0.1, 0.07, 0.07, 0.03, 0x2a2d30, 'steel', { ax: 'x', n: 20 }); }); for (let i = 0; i < 9; i++) k.box(0, 0.5 + i * 0.022, 0.09 + i * 0.006, 0.27, 0.009, 0.2, i % 2 ? 0x55595d : 0x43474a, 'steel', { r: [-0.25, 0, 0], b: 0.003 }); k.pod(0, 0.71, 0.13, 0.12, 0.035, 0.085, 0x2a2d30, 'gloss', { e: 0.4, r: [-0.25, 0, 0] }); k.box(0, 0.56, 0.32, 0.26, 0.24, 0.035, 0x15171a, 'poly', { r: [-0.3, 0, 0] }); for (let i = 0; i < 7; i++) k.box(0, 0.47 + i * 0.03, 0.317 + i * 0.0092, 0.24, 0.005, 0.042, 0x3a3e41, 'steel', { r: [-0.3, 0, 0] });
    both2(s => { pipe([[s * 0.07, 0.58, 0.2], [s * 0.1, 0.5, 0.31], [s * 0.11, 0.32, 0.26], [s * 0.1, 0.22, 0.06], [0.1 + s * 0.02, 0.235, -0.2]], 0.021, 0xa9927a, 'chrome', { rough: 0.3 }); }); pipe([[0.12, 0.235, -0.18], [0.15, 0.27, -0.34], [0.17, 0.32, -0.42]], 0.026, 0xa9927a, 'chrome', { rough: 0.3 }); k.lathe(0.175, 0.315, -0.38, [[0.026, 0], [0.05, 0.04], [0.056, 0.1], [0.056, 0.4], [0.046, 0.45], [0.03, 0.46], [0.028, 0.42]], 0xb9bec2, 'chrome', { n: 18, r: [-H + 0.16, 0, 0], rough: 0.22 });
    both2(s => { k.cyl(s * 0.21, 0.31, -0.05, 0.015, 0.015, 0.12, RUB, 'rub', { ax: 'x', n: 8 }); k.cyl(s * 0.2, 0.4, -0.38, 0.012, 0.012, 0.09, RUB, 'rub', { ax: 'x', n: 8 }); }); pipe([[-0.11, 0.26, -0.02], [-0.19, 0.14, 0.02], [-0.25, 0.02, 0.05]], 0.012, BLK, 'gun'); k.pod(0, 0.52, -0.18, 0.11, 0.1, 0.09, 0x17191b, 'poly', { e: 0.4 }); k.pod(-0.07, 0.36, -0.42, 0.018, 0.045, 0.27, 0x17191b, 'poly', { e: 0.5 }); k.pod(0, 0.66, -0.62, 0.075, 0.012, 0.2, BLK, 'poly', { e: 0.5, r: [-0.45, 0, 0] });
    // everything that turns with the bars
    const S = { on: ST }, sp = (pts, r, col, fin) => pipe(pts, r, col, fin, S); both2(s => { sp([[s * 0.095, 0.33, 0.715], [s * 0.095, 0.62, 0.585]], 0.028, 0x8f9498, 'steel'); sp([[s * 0.095, 0.6, 0.594], [s * 0.095, 0.97, 0.43]], 0.02, CHR, 'chrome'); k.box(s * 0.095, 0.42, 0.62, 0.03, 0.11, 0.07, 0x22262a, 'steel', S); k.pod(s * 0.1, 0.32, 0.715, 0.022, 0.03, 0.03, 0x6d7276, 'steel', { ...S, e: 0.6, n: 10, m: 6 });
      sp([[0, 1.0, 0.43], [s * 0.1, 1.01, 0.43], [s * 0.22, 1.045, 0.4], [s * 0.38, 1.02, 0.29]], 0.0125, BLK, 'gun'); k.cyl(s * 0.33, 1.028, 0.325, 0.0185, 0.0185, 0.135, RUB, 'rub', { ...S, r: [0, s * 0.62, H - s * 0.09], n: 10 }); sp([[s * 0.24, 1.045, 0.41], [s * 0.3, 1.035, 0.4], [s * 0.4, 1.01, 0.345]], 0.006, 0x9aa0a4, 'chrome'); sp([[s * 0.2, 1.05, 0.41], [s * 0.25, 1.13, 0.39], [s * 0.31, 1.2, 0.375]], 0.006, BLK, 'gun'); k.pod(s * 0.325, 1.225, 0.375, 0.058, 0.036, 0.016, BLK, 'poly', { ...S, e: 0.7, n: 14, m: 8 }); k.pod(s * 0.325, 1.225, 0.362, 0.05, 0.03, 0.006, 0x9fb0ba, 'chrome', { ...S, e: 0.7, n: 14, m: 6 }); k.pod(s * 0.17, 0.88, 0.56, 0.034, 0.022, 0.026, 0x9a4a0a, 'gloss', { on: ST + C.amber, glow: 8 }); });
    for (const [y, z] of [[0.95, 0.44], [0.8, 0.51]]) k.pod(0, y, z, 0.125, 0.016, 0.045, 0x2a2d30, 'steel', { ...S, e: 0.4, r: [-0.4, 0, 0] }); k.lathe(0, 0.89, 0.6, [[0.03, -0.11], [0.075, -0.07], [0.1, 0], [0.104, 0.02], [0.098, 0.026]], 0x1b1d20, 'gloss', { ...S, n: 24, r: [H - 0.05, 0, 0] }); k.lathe(0, 0.89, 0.62, [[0.092, 0], [0.05, -0.035], [0, -0.05]], 0xd8dcde, 'chrome', { ...S, n: 22, r: [H - 0.05, 0, 0] }); k.lathe(0, 0.89, 0.618, [[0.05, -0.02], [0.03, -0.004], [0, 0]], 0xfff0d6, 'glow', { on: ST + C.head, glow: 9, n: 16, r: [H - 0.05, 0, 0] }); g.lathe(0, 0.89, 0.622, [[0.097, 0], [0.05, 0.018], [0, 0.024]], 0xffffff, 'glass', { on: ST + 30, n: 22, r: [H - 0.05, 0, 0] });
    both2(s => k.lathe(s * 0.05, 1.02, 0.5, [[0.038, 0], [0.043, 0.035], [0.038, 0.04], [0, 0.038]], 0x111315, 'gloss', { ...S, n: 18, r: [-0.6, 0, 0] })); guard(k, 0.32, 0.71, 0.356, 0.062, 0.55, 2.55, ST + C.paint);
  },
  scooter(k, g) {
    const pipe = (pts, r, col, fin, o) => k.pipe(pts, r, col, fin, { n: 8, len: 18, ...o }), S = { on: ST };
    // rear body, seat, floor, leg shield
    k.loft([{ y: -0.42, x: 0.05, z: 0.06, oz: -0.07 }, { y: -0.34, x: 0.12, z: 0.13, oz: -0.03 }, { y: -0.15, x: 0.175, z: 0.19 }, { y: 0.05, x: 0.18, z: 0.2 }, { y: 0.17, x: 0.15, z: 0.2, oz: -0.01 }, { y: 0.24, x: 0.11, z: 0.17, oz: -0.02 }], 0xffffff, 'paint', { ...PT, at: [0, 0.57, -0.38], r: [H, 0, 0], seg: 26, sub: 4 });
    k.loft([{ y: -0.4, x: 0.09, z: 0.035, oz: -0.03 }, { y: -0.28, x: 0.13, z: 0.05, oz: -0.01 }, { y: 0, x: 0.14, z: 0.05 }, { y: 0.18, x: 0.12, z: 0.045, oz: 0.01 }, { y: 0.27, x: 0.07, z: 0.03, oz: 0.025 }], 0x1a1b1d, 'cloth', { at: [0, 0.79, -0.33], r: [H, 0, 0], seg: 20, sub: 4, rough: 0.6 });
    k.pod(0, 0.3, 0.12, 0.17, 0.035, 0.3, 0xffffff, 'paint', { ...PT, e: 0.35, n: 20 }); k.pod(0, 0.332, 0.12, 0.145, 0.012, 0.25, 0x17181a, 'rub', { e: 0.35, n: 18 }); for (let i = 0; i < 5; i++) k.box(-0.1 + i * 0.05, 0.346, 0.12, 0.014, 0.008, 0.42, 0x0c0d0e, 'rub');
    k.loft([{ y: 0.3, x: 0.16, z: 0.03, oz: 0.0, p: 3 }, { y: 0.45, x: 0.205, z: 0.035, oz: 0.02, p: 3 }, { y: 0.65, x: 0.215, z: 0.045, oz: 0.0, p: 3 }, { y: 0.82, x: 0.16, z: 0.05, oz: -0.03, p: 2.6 }, { y: 0.93, x: 0.07, z: 0.05, oz: -0.055 }], 0xffffff, 'paint', { ...PT, at: [0, 0, 0.45], seg: 26, sub: 4 }); k.pod(0, 0.6, 0.4, 0.15, 0.2, 0.02, 0x1c1e21, 'poly', { e: 0.45, r: [0.08, 0, 0] }); k.box(0, 0.74, 0.375, 0.03, 0.05, 0.05, CHR, 'chrome');
    k.pod(0, 0.63, -0.79, 0.07, 0.04, 0.025, 0x7a0d08, 'gloss', { on: C.tail, glow: 4, rough: 0.12 }); both2(s => { k.pod(s * 0.13, 0.6, -0.74, 0.03, 0.022, 0.03, 0x9a4a0a, 'gloss', { on: C.amber, glow: 8 }); k.pod(s * 0.19, 0.72, 0.475, 0.022, 0.03, 0.022, 0x9a4a0a, 'gloss', { on: C.amber, glow: 8 }); k.pod(s * 0.178, 0.5, -0.36, 0.008, 0.008, 0.2, CHR, 'chrome', { e: 0.5 }); });
    // engine, exhaust, mudguard, rack with a delivery box
    k.pod(0.03, 0.29, -0.42, 0.11, 0.09, 0.17, 0x4d5256, 'steel', { e: 0.4, rough: 0.45 }); k.pod(0.1, 0.28, -0.52, 0.035, 0.075, 0.2, 0x2a2d30, 'poly', { e: 0.4 }); k.lathe(-0.15, 0.25, -0.42, [[0.02, 0], [0.045, 0.04], [0.05, 0.1], [0.05, 0.3], [0.03, 0.34], [0.018, 0.34]], 0x6d7276, 'steel', { n: 16, r: [-H + 0.1, 0, 0] }); pipe([[0, 0.52, -0.72], [0, 0.42, -0.86], [0, 0.33, -0.9]], 0.02, BLK, 'poly'); pipe([[-0.1, 0.26, 0], [-0.17, 0.12, 0.02], [-0.21, 0.015, 0.04]], 0.01, BLK, 'gun');
    const pg = new THREE.PlaneGeometry(0.19, 0.085), u = pg.attributes.uv; for (let i = 0; i < 4; i++) u.setXY(i, ...inTile('rear', u.getX(i), 0.75 + u.getY(i) * 0.25)); k.geo(pg, 0xffffff, 'paper', { at: [0, 0.46, -0.872], r: [0.2, Math.PI, 0], on: C.print, rough: 0.5 }); k.box(0, 0.46, -0.862, 0.2, 0.095, 0.01, BLK, 'poly', { r: [-0.2, 0, 0] });
    both2(s => pipe([[s * 0.11, 0.72, -0.58], [s * 0.12, 0.83, -0.66], [s * 0.12, 0.835, -0.88]], 0.009, 0x9aa0a4, 'chrome')); k.pod(0, 1.02, -0.72, 0.19, 0.18, 0.18, 0x9c1d16, 'gloss', { e: 0.22, n: 24, m: 12, rough: 0.35 }); k.pod(0, 1.13, -0.72, 0.196, 0.014, 0.186, 0x1a1b1d, 'poly', { e: 0.22, n: 24, m: 6 }); k.box(0, 1.06, -0.531, 0.06, 0.05, 0.012, CHR, 'chrome');
    // front: fork, fender, bars, headlight
    both2(s => { pipe([[s * 0.07, 0.24, 0.64], [s * 0.075, 0.4, 0.56], [s * 0.05, 0.56, 0.5]], 0.018, 0x8f9498, 'steel', S); k.pod(s * 0.09, 0.24, 0.64, 0.02, 0.03, 0.035, 0x5d6266, 'steel', { ...S, n: 10, m: 6 }); pipe([[0, 1.01, 0.36], [s * 0.12, 1.02, 0.37], [s * 0.36, 1.025, 0.33]], 0.012, BLK, 'gun', S); k.cyl(s * 0.31, 1.024, 0.338, 0.0185, 0.0185, 0.12, RUB, 'rub', { ...S, ax: 'x', n: 10 }); pipe([[s * 0.2, 1.03, 0.4], [s * 0.36, 1.02, 0.385]], 0.006, 0x9aa0a4, 'chrome', S); pipe([[s * 0.17, 1.04, 0.38], [s * 0.21, 1.15, 0.37], [s * 0.26, 1.21, 0.365]], 0.005, BLK, 'gun', S); k.pod(s * 0.275, 1.235, 0.365, 0.05, 0.034, 0.014, BLK, 'poly', { ...S, e: 0.75, n: 14, m: 8 }); k.pod(s * 0.275, 1.235, 0.353, 0.043, 0.028, 0.005, 0x9fb0ba, 'chrome', { ...S, e: 0.75, n: 14, m: 6 }); });
    k.pod(0, 1.02, 0.4, 0.155, 0.075, 0.085, 0xffffff, 'paint', { on: ST + C.paint, e: 0.6, n: 20 }); k.lathe(0, 1.015, 0.475, [[0.066, -0.02], [0.07, 0.006], [0.062, 0.012]], CHR, 'chrome', { ...S, n: 20, r: [H, 0, 0] }); k.lathe(0, 1.015, 0.485, [[0.06, 0], [0.03, 0.008], [0, 0.011]], 0xfff0d6, 'glow', { on: ST + C.head, glow: 8, n: 18, r: [H, 0, 0] }); g.lathe(0, 1.015, 0.487, [[0.064, 0], [0.035, 0.014], [0, 0.02]], 0xffffff, 'glass', { on: ST + 30, n: 18, r: [H, 0, 0] }); k.pod(0, 1.085, 0.375, 0.07, 0.012, 0.04, 0x15171a, 'gloss', { ...S, r: [-0.5, 0, 0] });
    guard(k, 0.24, 0.64, 0.272, 0.075, 0.62, 2.75, ST + C.paint); k.pod(0, 0.5, 0.62, 0.062, 0.03, 0.12, 0xffffff, 'paint', { on: ST + C.paint, e: 0.7, r: [0.12, 0, 0] });
  },
  bicycle(k) {
    const t = (a, b, r = 0.016, col = 0xffffff, fin = 'paint', o = {}) => { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]); k.cyl((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, r, r, d.length(), col, fin, { on: fin === 'paint' ? C.paint : 0, r: aim(d.x, d.y, d.z), n: 10, ...o }); }, pipe = (pts, r, col, fin, o) => k.pipe(pts, r, col, fin, { n: 7, len: 18, ...o }), S = { on: ST }, SP = { on: ST + C.paint }, bb = [0, 0.3, -0.06], sc = [0, 0.8, -0.2], h0 = [0, 0.68, 0.375], h1 = [0, 0.8, 0.335];
    t(bb, sc, 0.0165); t(bb, [0, 0.7, 0.365], 0.0185); t([0, 0.78, -0.193], [0, 0.785, 0.338], 0.0155); t(h0, h1, 0.021); k.cyl(0, 0.3, -0.06, 0.022, 0.022, 0.075, 0xffffff, 'paint', { ...PT, ax: 'x', n: 12 }); k.cyl(0, 0.3, -0.06, 0.012, 0.012, 0.14, 0x8a8f92, 'steel', { ax: 'x', n: 10 });
    both2(s => { t([s * 0.014, 0.77, -0.19], [s * 0.055, 0.34, -0.525], 0.0075); t([s * 0.02, 0.3, -0.075], [s * 0.055, 0.335, -0.525], 0.009); pipe([[s * 0.012, 0.7, 0.37], [s * 0.05, 0.665, 0.39], [s * 0.052, 0.5, 0.455], [s * 0.05, 0.33, 0.53]], 0.0105, 0xffffff, 'paint', SP); k.pod(s * 0.058, 0.33, -0.53, 0.01, 0.014, 0.014, 0x8a8f92, 'steel', { n: 8, m: 6 }); k.pod(s * 0.055, 0.33, 0.53, 0.01, 0.014, 0.014, 0x8a8f92, 'steel', { ...S, n: 8, m: 6 });
      pipe([[0, 0.955, 0.31], [s * 0.06, 0.965, 0.315], [s * 0.16, 1.045, 0.33], [s * 0.24, 1.075, 0.31], [s * 0.31, 1.07, 0.22]], 0.0115, CHR, 'chrome', S); k.cyl(s * 0.292, 1.072, 0.245, 0.016, 0.016, 0.115, RUB, 'rub', { ...S, r: [H, s * 0.62, 0], n: 10 }); pipe([[s * 0.21, 1.075, 0.34], [s * 0.25, 1.06, 0.33], [s * 0.3, 1.05, 0.255]], 0.005, 0x9aa0a4, 'chrome', S);
      pipe([[s * 0.06, 0.45, -0.72], [s * 0.05, 0.7, -0.67], [s * 0.012, 0.74, -0.24]], 0.005, 0x9aa0a4, 'steel'); });
    t([0, 0.79, 0.34], [0, 0.955, 0.3], 0.012, CHR, 'chrome', { on: ST }); k.pod(0, 0.955, 0.306, 0.02, 0.02, 0.026, BLK, 'gun', { ...S, n: 10, m: 6 }); t([0, 0.78, -0.193], [0, 0.915, -0.23], 0.0125, CHR, 'chrome'); k.cyl(0, 0.8, -0.2, 0.021, 0.021, 0.024, BLK, 'gun', { r: aim(0, 0.5, -0.14), n: 10 });
    k.loft([{ y: -0.13, x: 0.078, z: 0.028 }, { y: -0.07, x: 0.082, z: 0.032 }, { y: 0.03, x: 0.042, z: 0.028 }, { y: 0.13, x: 0.02, z: 0.018, oz: 0.004 }], 0x15120f, 'cloth', { at: [0, 0.945, -0.24], r: [H, 0, 0], seg: 18, sub: 4, rough: 0.55 }); both2(s => k.tor(s * 0.045, 0.905, -0.3, 0.02, 0.004, 0x8a8f92, 'chrome', { n: 12, m: 5 }));
    // mudguards, rack, basket, stand, lamp
    guard(k, 0.33, 0.53, 0.352, 0.03, 0.5, 2.75, ST + C.paint); guard(k, 0.33, -0.53, 0.352, 0.03, 0.75, 3.55, C.paint); for (const x of [-0.05, 0, 0.05]) t([x, 0.735, -0.32], [x, 0.735, -0.78], 0.0045, 0x9aa0a4, 'steel'); for (const z of [-0.36, -0.56, -0.76]) t([-0.055, 0.735, z], [0.055, 0.735, z], 0.0045, 0x9aa0a4, 'steel');
    const bk = [[-0.17, 0.12], [0.17, 0.12], [0.17, -0.12], [-0.17, -0.12]], ring = (y, q) => { for (let i = 0; i < 4; i++) { const a = bk[i], b = bk[(i + 1) % 4]; t([a[0] * q, y, 0.52 + a[1] * q], [b[0] * q, y, 0.52 + b[1] * q], 0.0035, 0x8d8f90, 'steel', { on: ST, n: 5 }); } }; for (const [y, q] of [[0.79, 0.82], [0.85, 0.88], [0.91, 0.94], [0.97, 1]]) ring(y, q); for (let i = 0; i < 4; i++) { const a = bk[i], b = bk[(i + 1) % 4], n = i % 2 ? 6 : 8; for (let j = 0; j < n; j++) { const x = a[0] + (b[0] - a[0]) * j / n, z = a[1] + (b[1] - a[1]) * j / n; t([x * 0.82, 0.79, 0.52 + z * 0.82], [x, 0.97, 0.52 + z], 0.0028, 0x8d8f90, 'steel', { on: ST, n: 4 }); } } for (let i = -3; i < 4; i++) t([i * 0.04, 0.79, 0.42], [i * 0.04, 0.79, 0.62], 0.0028, 0x8d8f90, 'steel', { on: ST, n: 4 });
    t([0.03, 0.3, -0.12], [0.1, 0.02, -0.2], 0.007, 0x6d7276, 'steel'); k.pod(0, 0.7, 0.42, 0.028, 0.028, 0.03, BLK, 'poly', { ...S, n: 12, m: 8 }); k.cyl(0, 0.7, 0.45, 0.023, 0.023, 0.006, 0xfff0d6, 'glow', { ax: 'z', n: 14, on: ST + C.head, glow: 7 }); k.pod(0, 0.705, -0.8, 0.03, 0.022, 0.012, 0x7a0d08, 'gloss', { on: C.tail, glow: 3 }); k.sph(-0.12, 1.035, 0.33, 0.02, CHR, 'chrome', { ...S, n: 10, m: 8 });
    // drive: ring, chain, sprocket, cranks, pedals
    const K = { on: 500 }; k.tor(0.042, 0.3, -0.06, 0.082, 0.006, 0x6d7276, 'steel', { ...K, r: [0, H, 0], n: 32, m: 5 }); for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; k.box(0.042, 0.3 + Math.cos(a) * 0.04, -0.06 + Math.sin(a) * 0.04, 0.006, 0.085, 0.014, 0x8a8f92, 'steel', { ...K, r: [a, 0, 0] }); } k.cyl(0.042, 0.33, -0.53, 0.04, 0.04, 0.012, 0x5d6266, 'steel', { ax: 'x', n: 20 }); t([0.042, 0.384, -0.06], [0.042, 0.37, -0.53], 0.0042, 0x3a3833, 'steel', { n: 5 }); t([0.042, 0.216, -0.06], [0.042, 0.29, -0.53], 0.0042, 0x3a3833, 'steel', { n: 5 }); k.pod(0.05, 0.36, -0.28, 0.008, 0.035, 0.24, 0x1a1c1e, 'poly', { e: 0.4, r: [-0.03, 0, 0] });
    both2(s => { k.box(s * 0.068, 0.3, -0.06 - s * 0.075, 0.013, 0.022, 0.17, 0x9aa0a4, 'steel', K); k.pod(s * 0.115, 0.3, -0.06 - s * 0.15, 0.045, 0.012, 0.032, 0x17181a, 'rub', { on: 600, e: 0.3, n: 10, m: 6 }); });
  },
};

// ---------- wheels ----------
// Axle along x, outer face towards +x.
function wheel(kind, lod = 2) {
  const hi = lod > 0, best = lod > 1, k = new (lod === 1 ? Coarse : Kit)(), X = [0, 0, -H], seg = hi ? 32 : 14;
  if (kind === 'alloy' || kind === 'steel' || kind === 'bare') {
    if (kind !== 'bare') { const g = best ? [[0.232, -0.088], [0.262, -0.1], [0.305, -0.108], [0.338, -0.1], [0.354, -0.084], [0.36, -0.064], [0.36, -0.036], [0.35, -0.033], [0.35, -0.026], [0.36, -0.023], [0.36, 0.023], [0.35, 0.026], [0.35, 0.033], [0.36, 0.036], [0.36, 0.064], [0.354, 0.084], [0.338, 0.1], [0.305, 0.108], [0.262, 0.1], [0.232, 0.088]] : hi ? [[0.232, -0.089], [0.3, -0.108], [0.345, -0.095], [0.36, -0.062], [0.36, 0.062], [0.345, 0.095], [0.3, 0.108], [0.232, 0.089]] : [[0.232, -0.09], [0.32, -0.105], [0.36, -0.06], [0.36, 0.06], [0.32, 0.105], [0.232, 0.09]]; k.lathe(0, 0, 0, g, 0x141516, 'rub', { n: seg, r: X, on: C.tread }); }
    const rim = kind === 'bare' ? 0x3a2a20 : kind === 'steel' ? 0x5b6064 : 0x9ea4a8; k.lathe(0, 0, 0, [[0.19, -0.08], [0.236, -0.09], [0.238, -0.08], [0.205, -0.05], [0.2, 0.04], [0.222, 0.07], [0.238, 0.082], [0.24, 0.092], [0.232, 0.095]], rim, 'steel', { n: hi ? 28 : 12, r: X }); if (!hi) { k.cyl(0.06, 0, 0, 0.215, 0.215, 0.01, 0x6d7276, 'steel', { ax: 'x', n: 12 }); return k.build(); }
    k.cyl(-0.02, 0, 0, 0.15, 0.15, 0.018, 0x5a5550, 'steel', { ax: 'x', n: 24, rough: 0.5 }); k.cyl(-0.05, 0, 0, 0.2, 0.2, 0.01, 0x08090a, 'poly', { ax: 'x', n: 16 });
    if (kind === 'alloy') { for (let i = 0; i < 5; i++) for (const d of [-0.16, 0.16]) { const a = i / 5 * Math.PI * 2 + d; k.box(0.066, Math.cos(a) * 0.13, Math.sin(a) * 0.13, 0.026, 0.185, 0.03, 0xaab0b4, 'steel', { r: [a, 0, -0.09], b: 0.008 }); } k.pod(0.062, 0, 0, 0.026, 0.066, 0.066, 0xaab0b4, 'steel', { e: 0.7, n: 16, m: 8 }); k.cyl(0.088, 0, 0, 0.026, 0.024, 0.008, 0x22262a, 'gloss', { ax: 'x', n: 14 }); if (best) for (let i = 0; i < 5; i++) { const a = (i + 0.5) / 5 * Math.PI * 2; k.cyl(0.078, Math.cos(a) * 0.046, Math.sin(a) * 0.046, 0.009, 0.009, 0.02, 0x2b2e31, 'steel', { ax: 'x', n: 6 }); } }
    else { k.lathe(0, 0, 0, [[0.21, 0.02], [0.185, 0.05], [0.15, 0.062], [0.115, 0.03], [0.09, 0.028], [0.07, 0.062], [0, 0.066]], rim, 'steel', { n: 28, r: X, rough: 0.45 }); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; k.pod(0.052, Math.cos(a) * 0.166, Math.sin(a) * 0.166, 0.012, 0.014, 0.024, 0x060606, 'rub', { r: [a, 0, 0], e: 0.8, n: 8, m: 6 }); } if (best) for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; k.cyl(0.066, Math.cos(a) * 0.082, Math.sin(a) * 0.082, 0.01, 0.01, 0.024, 0x8f9498, 'chrome', { ax: 'x', n: 6 }); } k.pod(0.07, 0, 0, 0.022, 0.044, 0.044, 0xb4b9bc, 'chrome', { e: 0.7, n: 14, m: 8 }); }
    return k.build();
  }
  const R = kind === 'bike' ? 0.33 : 0.32, t = kind === 'bike' ? 0.02 : 0.055; k.tor(0, 0, 0, R - t, t, 0x131415, 'rub', { r: [0, H, 0], n: hi ? 36 : 16, m: hi ? 10 : 6, on: C.tread }); k.tor(0, 0, 0, R - 2 * t, kind === 'bike' ? 0.009 : 0.014, 0xa0a5a8, 'chrome', { r: [0, H, 0], n: hi ? 32 : 14, m: 6 });
  k.cyl(0, 0, 0, 0.03, 0.03, kind === 'bike' ? 0.08 : 0.14, 0x8a8f92, 'steel', { ax: 'x' }); const n = kind === 'bike' ? (hi ? 24 : 8) : 5, l = R - 2 * t; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; if (kind === 'bike') k.cyl((i % 2 ? 1 : -1) * 0.014, Math.cos(a) * l / 2, Math.sin(a) * l / 2, 0.0022, 0.0022, l, 0xc0c4c8, 'chrome', { r: [a + (i % 4 < 2 ? 0.1 : -0.1), 0, 0], n: 4 }); else for (const d of [-0.12, 0.12]) k.box(0, Math.cos(a + d) * l * 0.55, Math.sin(a + d) * l * 0.55, 0.034, l * 0.94, 0.02, 0x2b2d30, 'gloss', { r: [a + d * 0.4, 0, 0] }); }
  if (kind === 'moto') for (const x of [-0.062, 0.062]) { k.cyl(x, 0, 0, 0.13, 0.13, 0.005, 0x9aa0a4, 'steel', { ax: 'x', n: 26 }); k.cyl(x * 1.06, 0, 0, 0.075, 0.075, 0.004, 0x1c1e20, 'poly', { ax: 'x', n: 18 }); } return k.build();
}

// ---------- materials ----------
// Per-vehicle data, one row each in a float texture: 0 paint + burnt, 1 headlights / brake / siren phase / seed, 2 damage / dirt / reverse / indicator,
// 3 bonnet and boot angles, handlebar, crank, 4 to 7 dents (x, y, z, depth), 8 second paint + driver on board.
const COLS = 9;
// Tiling noise in a volume: r 8 cells across, g and b the same with finer octaves, a 32 cells.
let noise = null; function noiseTexture() {
  if (noise) return noise; const n = 64, d = new Uint8Array(n * n * n * 4), add = (ch, cells, amp, seed) => {
    const c = cells, R = new Float32Array(c * c * c); let x = seed; for (let i = 0; i < R.length; i++) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; R[i] = (x >>> 8) / 16777216 * amp * 255; } const i0 = [], i1 = [], f = []; for (let i = 0; i < n; i++) { const t = i / n * c, a = Math.floor(t), u = t - a; i0.push(a); i1.push((a + 1) % c); f.push(u * u * (3 - 2 * u)); }
    for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) { const A = (i0[z] * c + i0[y]) * c, B = (i0[z] * c + i1[y]) * c, C_ = (i1[z] * c + i0[y]) * c, D = (i1[z] * c + i1[y]) * c, fy = f[y], fz = f[z], row = new Float32Array(c); for (let q = 0; q < c; q++) { const a = R[A + q] + (R[B + q] - R[A + q]) * fy, b = R[C_ + q] + (R[D + q] - R[C_ + q]) * fy; row[q] = a + (b - a) * fz; } let o = ((z * n + y) * n) * 4 + ch; for (let q = 0; q < n; q++, o += 4) d[o] += row[i0[q]] + (row[i1[q]] - row[i0[q]]) * f[q]; }
  };
  add(0, 8, 1, 11); add(1, 8, 0.55, 23); add(1, 16, 0.28, 37); add(1, 32, 0.17, 41); add(2, 8, 0.55, 59); add(2, 16, 0.28, 67); add(2, 32, 0.17, 71); add(3, 32, 1, 83);
  const t = noise = new THREE.Data3DTexture(d, n, n, n); t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
const NOISE = `uniform highp sampler3D uNoise; const mat3 RN = mat3(.36, .48, -.8, -.8, .6, 0., .48, .64, .6); float h1(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }`;
const VDECL = `attribute vec4 pm; attribute float row; uniform highp sampler2D uVeh; uniform vec4 uHinge; uniform float uRake;
vec4 veh(int i){ return texelFetch(uVeh, ivec2(i, int(row + .5)), 0); }
void turnX(inout vec3 p, inout vec3 n, vec2 c, float a){ float s = sin(a), k = cos(a); p.yz = c + vec2((p.y - c.x) * k - (p.z - c.y) * s, (p.y - c.x) * s + (p.z - c.y) * k); n.yz = vec2(n.y * k - n.z * s, n.y * s + n.z * k); }
float deform(inout vec3 p, inout vec3 n) { // hinged lids, the driver, dents
  float part = floor(pm.w / 100. + .001); vec4 hg = veh(3), dm = veh(2); if (part == 1.) turnX(p, n, uHinge.xy, -hg.x); else if (part == 2.) turnX(p, n, uHinge.zw, hg.y); else if (part == 3.) p = mix(vec3(0., .5, 0.), p, veh(8).w);
  else if (part == 4.) { vec3 o = vec3(0., uHinge.xy), ax = vec3(0., cos(uRake), -sin(uRake)), q = p - o; float s = sin(hg.z), k = cos(hg.z); p = o + q * k + cross(ax, q) * s + ax * dot(ax, q) * (1. - k); n = n * k + cross(ax, n) * s + ax * dot(ax, n) * (1. - k); }
  else if (part == 5.) turnX(p, n, uHinge.zw, -hg.w); else if (part == 6.) { float f = -sign(p.x) * .15; p.y += f * sin(hg.w); p.z += f * (cos(hg.w) - 1.); }
  float sum = 0.; if (dm.x > .01) { vec3 grad = vec3(0.), d = vec3(0.); for (int i = 4; i < 8; i++) { vec4 t = veh(i); if (t.w < .002) break; vec3 q = p - t.xyz, dir = abs(t.x) > abs(t.z) * .42 ? vec3(-sign(t.x), 0., 0.) : vec3(0., 0., -sign(t.z)); float a = t.w * exp(-dot(q, q) * 6.5) * (1. + .3 * sin(p.x * 21. + p.y * 9.) * sin(p.y * 25. - p.z * 19.)); d += dir * a; n -= -13. * q * a * dot(dir, n) / max(.35, 1. - 13. * a * dot(q, dir)); sum += a; } p += d; n = normalize(n); }
  return sum;
}`;
// kind: body, glass, or depth for shadows
function vehMat(kind, u) {
  const m = kind === 'depth' ? new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }) : new THREE.MeshStandardMaterial({ vertexColors: true });
  if (kind === 'depth') { m.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VDECL).replace('#include <begin_vertex>', 'vec3 transformed = position, nn = normal; deform(transformed, nn);'); }; m.customProgramCacheKey = () => 'veh-depth'; return m; }
  const glass = kind === 'glass'; // no cutaway (vehicles never stand in buildings), so hidden pixels cost nothing
   if (glass) { m.transparent = true; m.depthWrite = false; m.premultipliedAlpha = true; } else { m.side = THREE.DoubleSide; m.shadowSide = THREE.BackSide; }
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VDECL}\nvarying vec4 vPM, vPos, vTD; varying vec2 vNb; flat varying vec4 vA; flat varying vec3 vS; float hs(float a){ return fract(sin(a * 12.9898 + veh(1).w * 78.233) * 43758.5453); }`)
      .replace('#include <beginnormal_vertex>', `vec3 dP = position, objectNormal = normal; vPM = pm; vPos.xyz = position; vNb = normal.xy; vPos.w = deform(dP, objectNormal); vA = veh(0); vec2 vDec = vec2(0.); vec4 vE = veh(1), vC = veh(2); vS = vec3(vE.w, vC.xy);
        { float c = mod(pm.w + .5, 100.); ${glass ? 'float r = hs(floor(c)); vPM.w = floor(c); if (floor(c) != 30. && r < vC.x * .75 - .1 || veh(0).w > .5) vPM.w = -1.; else if (r < vC.x * 1.15 + .02) vPM.w = 100. + floor(c) + r;' : `if (c >= 7. && c < 8.) { vDec = color.rg; vColor = vec3(1.); } if (c >= 10. && c < 11.) vDec = uv - vec2(0., floor(hs(3.) * 3.99) * .0625); if (c >= 14. && c < 15.) vDec = uv;
        float ok = step(vC.x * .85, hs(sign(position.x) * 1.7 + sign(position.z) * 3.1 + 9.)) * step(vA.w, .5), g = 1.; if (c >= 2. && c < 3.) g = vE.x * ok; else if (c >= 3. && c < 4.) g = max(vE.x * .3, vE.y * 2.4) * ok; else if (c >= 4. && c < 5.) g = step(.5, fract(vE.z)) * step(.001, vE.z); else if (c >= 5. && c < 6.) g = step(fract(vE.z), .5) * step(.001, vE.z); else if (c >= 6. && c < 7.) g = vC.w * ok; else if (c >= 9. && c < 10.) g = vC.z * ok; else if (c >= 14. && c < 15.) g = vE.x; vPM.z *= g; if (c >= 8. && c < 9.) vA.rgb = veh(8).rgb;`} } vTD = vec4(uv, vDec);
        #ifdef USE_TANGENT
        vec3 objectTangent = vec3(tangent.xyz);
        #endif`)
      .replace('#include <begin_vertex>', 'vec3 transformed = dP;')
      .replace('#include <project_vertex>', `#include <project_vertex>\n ${glass ? 'if (vPM.w < 0.) gl_Position = vec4(2., 2., 2., 1.);' : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vPM, vPos, vTD; varying vec2 vNb; flat varying vec4 vA; flat varying vec3 vS;\n#define vL vPos.xyz\n#define vDn vPos.w\n#define vT vTD.xy\n#define vDec vTD.zw\nuniform sampler2D uSeam, uPrint; float coatK = 0., glowK = 0., rgh = 1., mtl = 0.; vec3 bump = vec3(0.);\n${NOISE}`)
      .replace('#include <color_fragment>', glass ? GLASS : PAINT)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rgh;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mtl;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * glowK;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(normal + bump);');
    if (glass) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = reflectedLight.directSpecular + reflectedLight.indirectSpecular + (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * diffuseColor.a;\n#include <opaque_fragment>').replace('#include <premultiplied_alpha_fragment>', '');
  };
  m.customProgramCacheKey = () => 'veh-' + kind; return m;
}
const PAINT = `
  int code = int(mod(vPM.w + .5, 100.)); vec3 base = vColor, dx = dFdx(vL), dy = dFdy(vL); rgh = vPM.x; mtl = vPM.y; glowK = vPM.z; float dmg = vS.y, dirt = vS.z, burnt = vA.w, lod = .5 * log2(max(dot(dx, dx), dot(dy, dy)) + 1e-12) + 6.; // mip level of the noise at 1 repeat per metre
  if (!gl_FrontFacing) { base = vL.y > .3 ? vec3(.03, .029, .028) : vec3(.006); rgh = .95; mtl = 0.; glowK = 0.; if (burnt > .5) base *= .5; }
  else if (code == 15) { base = mix(base, vec3(.11, .1, .085), dirt * .3 * max(vNb.y, 0.)); rgh = max(rgh, .5); if (burnt > .5) { base = mix(vec3(.016, .014, .013), vec3(.06, .032, .02), smoothstep(.35, .75, textureLod(uNoise, vL * .9 + vS.x * 9., lod).g)); rgh = .95; mtl = 0.; glowK = 0.; } } // inside
  else {
    vec3 ps = vL + vS.x * 37., pr = RN * ps; vec4 t1 = textureLod(uNoise, pr * .325, lod - 1.62), t2 = textureLod(uNoise, RN * pr, lod); float n1 = t1.r, n2 = t2.r, n3 = t2.a, low = smoothstep(.62, .16, vL.y), up = smoothstep(.45, .95, vNb.y);
    if (code == 1 || code == 7 || code == 8 || code == 13) {
      base = min(code == 13 ? vColor : vA.rgb, vec3(.62)); coatK = 1.; base *= .88 - .1 * n1 + .1 * up;
      if (code == 7) { vec4 d = texture2D(uPrint, vDec); base = mix(base, d.rgb, d.a * (1. - .35 * smoothstep(.55, .8, n2))); }
      vec4 sm = (texture2D(uSeam, vT) - .5) * .12, sw = fwidth(sm) + 1e-5, ln = (1. - smoothstep(vec4(.0025), .0025 + sw, abs(sm))) * min(vec4(1.), .0085 / sw), nr = smoothstep(vec4(.05), vec4(0.), abs(sm)); float gap = max(max(ln.x, ln.y), max(ln.z, ln.w)), near = max(max(nr.x, nr.y), max(nr.z, nr.w)), hurt = smoothstep(.02, .1, vDn), sc = hurt * smoothstep(.5, .75, n2);
      if (lod < .3) sc += smoothstep(.86 - dmg * .12, .93, textureLod(uNoise, vec3(ps.z * .27, ps.y * 11., ps.x * .19), lod + 3.4).r) * smoothstep(.45, .7, n1 + dmg * .25 - .1) * (1. - up); sc = min(sc, 1.);
      base = mix(base, vec3(.32, .32, .33), sc * .55); coatK *= 1. - sc;
      float th = .8 - .13 * low - .1 * near - .1 * smoothstep(.6, 1., dirt) - .14 * hurt - .05 * dmg, rust = smoothstep(th, th + .1, n2 * .52 + n1 * .3 + n3 * .18); base = mix(base, mix(vec3(.1, .037, .014), vec3(.035, .016, .009), n3), rust * .92); rgh = mix(rgh, .9, rust); mtl *= 1. - rust; coatK *= 1. - rust;
      base *= 1. - .94 * gap; coatK *= 1. - gap; bump += (vec3(t1.a, t1.g, t1.b) - .5) * .009;
    } else if (code == 10 || code == 14) base = texture2D(uPrint, vDec).rgb;
    else if (code == 11) { float a = vT.x * 72., q = abs(fract(a + sign(vL.x) * abs(vT.y - .5) * 5.) - .5); base *= 1. - .75 * smoothstep(.16, .05, q) * step(.17, abs(vT.y - .5)); }
    if (vDn > .004) bump += (textureLod(uNoise, vL * 1.9, 0.).rgb - .5) * min(vDn * 9., .75);
    float run = up > .98 ? 0. : textureLod(uNoise, vec3(ps.x, ps.y * .13, ps.z) * 1.7, lod + .7).r, dust = dirt * clamp(up * (.08 + .5 * smoothstep(.12, .88, n1 * .62 + n2 * .38) + .24 * n3) + (1. - up) * smoothstep(.5, .85, run) * .3, 0., 1.), mud = dirt * clamp(low * (.35 + .8 * n1) + low * low * .3, 0., 1.) * .9; if (code > 1 && code < 7 || code == 9 || code == 11) { dust *= .4; mud *= code == 11 ? .3 : .5; }
    base = mix(base, vec3(.14, .125, .105), dust * .72); base = mix(base, vec3(.055, .046, .037), mud); rgh = mix(rgh, .92, max(dust * .85, mud)); coatK *= (1. - dust * .8) * (1. - mud); mtl *= 1. - max(dust * .6, mud);
    if (burnt > .01) { // soot round the openings, broad rust, ash on what faces up
      vec4 t0 = textureLod(uNoise, pr * .13 + .4, lod - 2.9); float up = smoothstep(.25, .9, vNb.y), a = t0.r * .6 + n1 * .4, fine = n2 * .55 + n3 * .45, ru = smoothstep(.3, .68, a * .7 + fine * .3), ash = smoothstep(.42, .75, t0.g * .62 + fine * .38) * (.2 + .8 * up);
      vec3 b = mix(vec3(.019, .017, .016), mix(vec3(.082, .036, .018), vec3(.05, .025, .015), fine), ru); b = mix(b, vec3(.105, .098, .09), ash * .62); b *= mix(1., .5, smoothstep(.7, 1.05, vL.y) * (1. - up)) * (.8 + .4 * n3);
      base = mix(base, b, burnt); rgh = mix(rgh, .95, burnt); mtl *= 1. - burnt; coatK *= 1. - burnt; glowK *= 1. - burnt; }
  }
  rgh = mix(rgh, .1, coatK); mtl *= 1. - .7 * coatK; diffuseColor.rgb = base;`; // the clear coat is the glossy layer: one lobe instead of two
const GLASS = `
  vec3 V0 = normalize(vViewPosition), N0 = normalize(vNormal); float fr = pow(1. - abs(dot(V0, N0)), 3.), n1 = texture(uNoise, (vL + vS.x * 37.) * .39).r, n3 = texture(uNoise, (vL + vS.x * 37.) * .85 + .3).a, up = smoothstep(.2, .9, vNb.y), dirt = vS.z * (.05 + .3 * n1 * n1 + .1 * n3) * (.45 + .55 * up) + vS.z * .3 * smoothstep(.35, 0., abs(vL.y - .95)) * n1;
  rgh = mix(.04, .75, dirt); mtl = 0.; diffuseColor.rgb = mix(vec3(.006, .011, .011), vec3(.16, .145, .12), clamp(dirt * 1.6, 0., 1.)); float al = clamp(vColor.r * .3 + fr * .45 + dirt * .55, 0., .95); if (vPM.w > 29. && vPM.w < 31.) al = .08 + fr * .3 + dirt * .3;
  if (vPM.w > 99.) { // cracked: laminated ends star, tempered sides craze into crumbs
    bool sd_ = abs(vNb.x) > .75; vec2 p = sd_ ? vL.zy : vL.xy; float sd = fract(vPM.w * 7.31), k = 0., blow = 0.;
    if (sd_) { vec2 q = p * 52. + (textureLod(uNoise, vL * 1.1, 0.).rg - .5) * 1.4, i = floor(q), f = fract(q); float a = 9., b = 9.; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 g = vec2(x, y), t = g + vec2(h1(vec3(i + g, sd * 90.)), h1(vec3(i + g, sd * 50. + 7.))) - f; float d = dot(t, t); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
      float e = sqrt(b) - sqrt(a), w = fwidth(e); k = (1. - smoothstep(.02, .06 + w, e)) * .5 * min(1., .25 / max(w, .01)) + .12 + .12 * h1(vec3(i, sd)); float hole = textureLod(uNoise, vec3(p * .62, sd * 5.), 0.).r; if (hole > .7) discard; k += .3 * smoothstep(.62, .7, hole); }
    else { p.x += sd * 9.; vec2 c = vec2(sd * 9. + (sd - .5) * .7, 1.18); float r = length(p - c), an = atan(p.y - c.y, p.x - c.x) + (textureLod(uNoise, vL * .9, 0.).r - .5) * .25; for (int o = 0; o < 2; o++) { vec2 q = vec2(an * (o == 0 ? 3.2 : 6.4), log(r + .02) * (o == 0 ? 1.7 : 3.6)), i = floor(q), f = fract(q); float a = 9., b = 9.; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 g = vec2(x, y), t = g + vec2(h1(vec3(i + g, sd * 90.)), h1(vec3(i + g, sd * 50. + 7.))) - f; float d = dot(t, t); if (d < a) { b = a; a = d; } else if (d < b) b = d; } float e = sqrt(b) - sqrt(a), w = fwidth(e) + .006; k = max(k, (1. - smoothstep(0., w * 1.4, e)) * min(1., .05 / w + .35) * (o == 0 ? 1. : smoothstep(.45, .1, r)) * smoothstep(1.2, .3, r)); }
      blow = smoothstep(.09, .02, r); k = max(k, blow * .8); }
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.5, .55, .55), k); al = max(al, k * .7); rgh = mix(rgh, .6, k); }
  diffuseColor.a = al;`;

// ---------- driving ----------
const GRAV = 9.81, lim = (x, a, b) => Math.max(a, Math.min(b, x)), ramp = (a, b, x) => { x = lim((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const lockOf = T => T.open ? 0.42 : 0.6, inertia = T => (T.L * T.L + T.W * T.W) / 3; // steering lock in radians; yaw inertia per unit of mass
// One axle, z ahead of the middle, its wheels turned by d. Engine or brakes act along the wheels, grip across them, together no more than the load allows. b: speed ahead f, to the left l, turning right w.
function axle(b, z, d, load, pull, brake, locked, mu, k2, h) {
  const cs = Math.cos(d), sn = Math.sin(d), side = b.l - z * b.w, roll = b.f * cs - side * sn, slip = side * cs + b.f * sn, most = mu * load * h; let along, across;
  if (locked) { const q = Math.hypot(roll, slip) + 1e-6, j = Math.min(most * 0.64, q * 0.5); along = -roll / q * j; across = -slip / q * j; b.slide = Math.max(b.slide, q * 0.6); }
  else {
    along = lim(pull * h - Math.sign(roll) * Math.min(Math.abs(roll) * 0.5, brake * h), -most, most); const x = Math.abs(slip) / (0.12 * (Math.abs(roll) + 0.6)), bite = x < 1 ? x * (1.5 - 0.5 * x * x) : 0.84 + 0.16 / x; // slip angle, best at 7 degrees
    across = -Math.sign(slip) * Math.min(bite * Math.sqrt(Math.max(0.08 * most * most, most * most - 0.9 * along * along)), Math.abs(slip) / (1 + z * z / k2)); b.slide = Math.max(b.slide, Math.abs(slip));
  }
  const dl = across * cs - along * sn; b.l += dl; b.f += across * sn + along * cs; b.w -= z * dl / k2;
}
function drive(v, inp, h, live) {
  const T = v.T, s = Math.sin(v.ry), c = Math.cos(v.ry), k2 = inertia(T), lock = lockOf(T), b = { f: v.vx * s + v.vz * c, l: v.vx * c - v.vz * s, w: v.w, slide: 0 }, f0 = b.f, sp = Math.abs(f0);
  const fit = 0.55 + 0.45 * Math.min(1, v.hp / (T.hp * 0.5)), mu = (0.75 + T.grip * 0.065) * (v.loosen > 0 ? 0.38 : 1), left = v.dead || v.shoved || T.open && !v.driven, hand = left || inp.brake; // left: nobody at the wheel, parking brake on
  let pull = 0, brake = inp.gas ? 0.25 : 1.6 + sp * 0.12, d = v.steer * lock; v.turn ??= 0; v.ax ??= 0; v.back ??= 0;
  if (inp.gas > 0) { if (f0 < -0.3) brake = 11; else if (live) pull = T.acc * fit * Math.max(0, 1 - f0 / (T.top * fit)) * inp.gas; } else if (inp.gas < 0) { if (f0 > 0.4) brake = 12.5 - 4.5 * Math.abs(v.turn); else if (live || !T.tank) pull = T.acc * 0.6 * Math.max(0, 1 + f0 / 5.5) * inp.gas; }
  if (!left) { // the driver steers for a turn rate the tyres can hold, and into a slide
    v.turn += (inp.steer - v.turn) * (1 - Math.exp(-9 * h)); const most = 0.95 * mu * GRAV / Math.max(1, sp), full = sp * Math.tan(lock) / (2 * T.B), k = ramp(0.8, 3.5, f0), slip = lim(v.turn * 0.1 * Math.min(1, full / most) + (v.turn * Math.min(full, most * (!hand ? 1 : T.open ? 1.1 : 1.9)) - b.w) * 0.35, -0.17, 0.17);
    d = lim(v.turn * lock * (1 - k) + (slip - Math.atan2(b.l - T.B * b.w, Math.max(1, sp))) * k, -lock, lock); v.steer = d / lock;
  }
  const lean = lim(v.ax * T.h * 0.18 / T.B, -3.1, 3.1), front = GRAV / 2 - lean, rear = GRAV / 2 + lean, share = T.open ? 1 : 0.62; // weight moves back under power, forward under brakes
  axle(b, T.B, d, front, pull * (1 - share), brake * front / GRAV + (hand && !left ? T.open ? 4 : 2 : 0), v.dead, mu, k2, h); axle(b, -T.B, 0, rear, pull * share, brake * rear / GRAV, hand, mu * 1.06, k2, h);
  b.w *= Math.exp(-0.4 * h); v.ax += ((b.f - f0) / h - v.ax) * (1 - Math.exp(-12 * h)); v.vx = s * b.f + c * b.l; v.vz = c * b.f - s * b.l; v.w = b.w; v.slide = Math.max(v.slide, Math.min(6, b.slide * 1.3)); const turn = b.f * h / (WR[v.type] || R0); v.spin += turn; if (hand) v.back -= turn;
}
// Two bodies seen from above: [push from b to a, depth, middle of the contact], or null when apart.
function overlap(a, b) {
  const sa = Math.sin(a.ry), ca = Math.cos(a.ry), sb = Math.sin(b.ry), cb = Math.cos(b.ry), dx = a.x - b.x, dz = a.z - b.z; let best = 1e9, nx = 0, nz = 0, px = 0, pz = 0, n = 0;
  for (const [x, z] of [[sa, ca], [ca, -sa], [sb, cb], [cb, -sb]]) { const d = dx * x + dz * z, o = a.T.L * Math.abs(sa * x + ca * z) + a.T.W * Math.abs(ca * x - sa * z) + b.T.L * Math.abs(sb * x + cb * z) + b.T.W * Math.abs(cb * x - sb * z) - Math.abs(d); if (o <= 0) return null; if (o < best - 1e-4) { best = o; const g = d < 0 ? -1 : 1; nx = x * g; nz = z * g; } }
  for (const [p, s, c, q, t, k] of [[a, sa, ca, b, sb, cb], [b, sb, cb, a, sa, ca]]) for (const i of [-1, 1]) for (const j of [-1, 1]) { const x = p.x + s * p.T.L * i + c * p.T.W * j, z = p.z + c * p.T.L * i - s * p.T.W * j, u = x - q.x, w = z - q.z; if (Math.abs(u * t + w * k) < q.T.L + 0.02 && Math.abs(u * k - w * t) < q.T.W + 0.02) { px += x; pz += z; n++; } }
  return [nx, nz, best, n ? px / n : (a.x + b.x) / 2, n ? pz / n : (a.z + b.z) / 2];
}
// How fast v closes in on o (or on a wall) at a contact with arms r and q from their middles.
const meet = (v, o, rx, rz, qx, qz) => [v.vx - v.w * rz - (o ? o.vx - o.w * qz : 0), v.vz + v.w * rx - (o ? o.vz + o.w * qx : 0)];
// Trades momentum along the push n, with some scraping friction. move: o may be changed as well.
function bounce(v, o, move, nx, nz, rx, rz, qx = 0, qz = 0) {
  const [ux, uz] = meet(v, o, rx, rz, qx, qz), un = ux * nx + uz * nz; if (un >= 0) return 0; const im = 1 / v.T.ram, ii = im / inertia(v.T), om = o ? 1 / (o.T.ram * (o.dead ? 0.8 : 1)) : 0, oi = o ? om / inertia(o.T) : 0, ut = uz * nx - ux * nz;
  const rn = rx * nz - rz * nx, qn = qx * nz - qz * nx, rt = rx * nx + rz * nz, qt = qx * nx + qz * nz, j = -(1 + (un > -0.6 ? 0 : 0.1 + 0.25 * Math.exp(un / 3))) * un / (im + om + rn * rn * ii + qn * qn * oi), t = lim(-ut / (im + om + rt * rt * ii + qt * qt * oi), -0.35 * j, 0.35 * j), jx = nx * j - nz * t, jz = nz * j + nx * t;
  v.vx += jx * im; v.vz += jz * im; v.w = lim(v.w + (rx * jz - rz * jx) * ii, -6, 6); if (move) { o.vx -= jx * om; o.vz -= jz * om; o.w = lim(o.w - (qx * jz - qz * jx) * oi, -6, 6); } return -un;
}
// How vehicles move and what they touch; Fleet adds the looks.
class Motion {
  // One physics step of a moving vehicle. inp: gas -1..1, steer -1..1, brake (the handbrake); env.collide(e, r, v) pushes a circle out of walls and vehicles.
  step(v, inp, dt, env) {
    const T = v.T, n = Math.max(1, Math.ceil(Math.max(dt / 0.0105, Math.hypot(v.vx, v.vz) * dt / 0.25))), h = dt / n, live = v.on && !v.dead && (v.fuel > 0 || !T.tank); v.impact = v.slide = 0; v.loosen = Math.max(0, (v.loosen || 0) - dt); if (v.driven) v.shoved = false; else if (v.loosen > 0) v.shoved = true;
    v.press = v.driven && inp.gas ? v.press || 0 : 0; let held = false; for (let i = 0; i < n; i++) { drive(v, inp, h, live); v.x += v.vx * h; v.z += v.vz * h; v.ry -= v.w * h; this.walls(v, env); held = this.cars(v, env, inp) || held; } v.press = held ? Math.min(0.4, v.press + dt) : Math.max(0, v.press - dt * 0.6);
    const f = v.vx * Math.sin(v.ry) + v.vz * Math.cos(v.ry); v.sp = f; v.here = true; v.brake = inp.gas < 0 && f > 0.5 || inp.brake; if (T.tank && live) v.fuel = Math.max(0, v.fuel - T.use * (0.12 + Math.abs(inp.gas) * Math.abs(f) / T.top) * dt); return v.impact;
  }
  walls(v, env) { // circles along the body
    const T = v.T, R = Math.min(T.W, 0.95), m = T.L > 2.7 ? 5 : 3, near = this.near; this.near = [];
    for (let j = 0; j < m; j++) { const o = (j / (m - 1) * 2 - 1) * (T.L - R), s = Math.sin(v.ry) * o, c = Math.cos(v.ry) * o, e = { x: v.x + s, z: v.z + c, level: 0 }, x = e.x, z = e.z; env.collide(e, R, v); const px = e.x - x, pz = e.z - z, d = Math.hypot(px, pz); if (d < 1e-4) continue; v.x += px; v.z += pz; v.impact = Math.max(v.impact, bounce(v, null, false, px / d, pz / d, s - px / d * R, c - pz / d * R)); }
    this.near = near;
  }
  cars(v, env, inp) { // body against body; true while leaning on one under power
    const near = this.near; let held = false;
    for (const o of near) {
      if (o === v || Math.hypot(o.x - v.x, o.z - v.z) > v.T.L + o.T.L + 0.8) continue; const t = overlap(v, o); if (!t) continue; const [nx, nz, depth, px, pz] = t, rx = px - v.x, rz = pz - v.z, qx = px - o.x, qz = pz - o.z, [ux, uz] = meet(v, o, rx, rz, qx, qz), un = -(ux * nx + uz * nz); let move = false;
      if (inp.gas && -(nx * Math.sin(v.ry) + nz * Math.cos(v.ry)) * inp.gas > 0.5) held = true; const ask = v.press > 0.15 && held ? Math.max(un, 1.1) : un;
      if (ask > 1) { // env.collide frees, claims and damages the other vehicle: it gets to see just this one, met at the closing speed. Its velocities come from bounce().
        const e = { x: px + nx * 0.2, z: pz + nz * 0.2, level: 0 }, hit = this.hits(o, e.x, e.z, 0.35); if (hit) { const a = [o.vx, o.vz, o.w], b = [v.vx, v.vz], g = -ask / Math.hypot(hit[0], hit[1]); v.vx = hit[0] * g; v.vz = hit[1] * g; this.near = [o]; env.collide(e, 0.35, v); this.near = near; move = o.vx !== a[0] || o.vz !== a[1]; [o.vx, o.vz, o.w] = a; [v.vx, v.vz] = b; }
      } else move = o.driver == null && !o.cells && Math.hypot(o.vx, o.vz) > 0.12;
      const other = o.driver != null && !move, mo = o.T.ram * (o.dead ? 0.8 : 1), k = move || other ? mo / (v.T.ram + mo) : 1; bounce(v, move || other ? o : null, move, nx, nz, rx, rz, qx, qz); // someone else's car answers on their side
      if (move && ask > un) { const a = 0.45 + o.vx * nx + o.vz * nz; if (a > 0) { o.vx -= nx * a; o.vz -= nz * a; } } // breaks loose
      if (un > 0) v.impact = Math.max(v.impact, un * Math.min(1, k * 2)); v.x += nx * depth * k; v.z += nz * depth * k; if (move) { o.x -= nx * depth * (1 - k); o.z -= nz * depth * (1 - k); }
    }
    return held;
  }
  hits(v, x, z, r = 0) { // is a point within r of the body? returns the push out, or null
    const dx = x - v.x, dz = z - v.z, s = Math.sin(v.ry), c = Math.cos(v.ry), f = dx * s + dz * c, l = dx * c - dz * s, a = v.T.L + r - Math.abs(f), b = v.T.W + r - Math.abs(l); if (a <= 0 || b <= 0) return null;
    return b < a ? [c * Math.sign(l || 1) * b, -s * Math.sign(l || 1) * b, f, l] : [s * Math.sign(f || 1) * a, c * Math.sign(f || 1) * a, f, l];
  }
  push(e, r, skip) { for (const v of this.near) { if (v === skip || Math.abs(v.x - e.x) > 4 || Math.abs(v.z - e.z) > 4) continue; const h = this.hits(v, e.x, e.z, r); if (h) { e.x += h[0]; e.z += h[1]; } } }
  ray(o, d, max) { let best = null, bt = max; for (const v of this.near) { const s = Math.sin(v.ry), c = Math.cos(v.ry), ox = o.x - v.x, oz = o.z - v.z, O = [ox * c - oz * s, o.y - 0.25, ox * s + oz * c], D = [d.x * c - d.z * s, d.y, d.x * s + d.z * c], E = [[-v.T.W, v.T.W], [0, v.T.h - 0.3], [-v.T.L, v.T.L]]; let a = 0, b = bt; for (let i = 0; i < 3; i++) { if (Math.abs(D[i]) < 1e-7) { if (O[i] < E[i][0] || O[i] > E[i][1]) b = -1; continue; } let p = (E[i][0] - O[i]) / D[i], q = (E[i][1] - O[i]) / D[i]; if (p > q) [p, q] = [q, p]; a = Math.max(a, p); b = Math.min(b, q); } if (a <= b && a > 0 && a < bt) { bt = a; best = v; } } return [bt, best]; }
}

// ---------- the fleet ----------
export const COLORS = [0x7a1f1a, 0x24405c, 0x9a9da0, 0x1c1e21, 0x8a7a4c, 0x3c5645, 0xc4c2ba, 0x5a3a2a, 0x2f6a78, 0xb06a28].map(c => new THREE.Color(c));
// Distance to the nearest panel gaps of a type, 6 cm to either side: body sides in the lower half, seen from above in the upper half.
function seamTexture(s, UL) {
  const w = 512, hh = 128, d = new Uint8Array(w * hh * 2 * 4).fill(255), U = s.U, { side, top } = s.seams(U, UL), put = (o, list, a, b) => { for (let i = 0; i < 4; i++) { const f = list[i]; if (f) d[o + i] = Math.max(0, Math.min(255, (f(a, b) / 0.12 + 0.5) * 255)); } };
  const hood = s.hood && sd.poly(mir(s.hood), 0.05), boot = s.boot && sd.poly(mir(s.boot), 0.05), tops = [hood, boot, ...(top || [])];
  for (let j = 0; j < hh; j++) for (let i = 0; i < w; i++) { put((j * w + i) * 4, side, (i + 0.5) / w * UL, (j + 0.5) / hh * s.h * 1.06); put(((j + hh) * w + i) * 4, tops, ((j + 0.5) / hh * 0.5 - 0.03) / 0.46 * s.W, (i + 0.5) / w * 2 * s.L - s.L); }
  const t = new THREE.DataTexture(d, w, hh * 2); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
const M = new THREE.Matrix4(), B0 = new THREE.Matrix4(), W2 = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), s3 = new THREE.Vector3(), ball = new THREE.Sphere();
const rnd01 = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
const road = (x, z) => 0.011 * (Math.sin(x * 1.31 + z * 0.57) + Math.sin(z * 1.13 - x * 0.71 + 2) + 0.6 * Math.sin(x * 2.9 - z * 2.3)); // uneven tarmac under the wheels

export class Fleet extends Motion {
  constructor(scene, list) {
    super(); this.list = list; this.draws = {}; this.near = []; const n = Math.max(1, list.length); this.data = new Float32Array(n * COLS * 4); const tex = this.tex = new THREE.DataTexture(this.data, COLS, n, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
    const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); blank.needsUpdate = true; const uni = (seam, hinge = [0, 0, 0, 0], rake = 0) => ({ uRake: { value: rake }, uVeh: { value: tex }, uPrint: { value: printSheet() }, uNoise: { value: noiseTexture() }, uSeam: { value: seam }, uHinge: { value: new THREE.Vector4(...hinge) } }), plain = uni(blank);
    const all = this.all = [], mk = (geo, mat, depth, count, o = {}) => { geo.setAttribute('row', new THREE.InstancedBufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage)); const m = new THREE.InstancedMesh(geo, mat, count); m.castShadow = !!depth; if (depth) m.customDepthMaterial = depth; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); Object.assign(m, o); scene.add(m); all.push(m); return m; };
    // Three versions of each: close, usual camera distance, far. The far one throws the shadows of all: those it does not stand for come last, and only the shadow pass counts them.
    const seen = m => { m.onBeforeRender = (r, s, c) => { if (c.isPerspectiveCamera) this.cam = c; if (m.simple) m.count = m.shown; }; return m; }, simple = (...a) => { const m = seen(mk(...a)); m.simple = true; m.onBeforeShadow = () => { m.count = m.total; }; m.onAfterShadow = () => { m.count = m.shown; }; return m; };
    for (const t of new Set(list.map(v => v.type))) {
      const num = list.filter(v => v.type === t).length, s = CAR[t], D = this.draws[t] = []; let u, mat, dep, gm;
      for (const lod of [2, 1]) {
        const k = new (lod > 1 ? Kit : Coarse)(), g = new (lod > 1 ? Kit : Coarse)(); if (s) car(k, g, s, lod); else BUILD[t](k, g); u ??= s ? uni(seamTexture(s, s.len), s.hinge) : uni(blank, BIKE[t].hinge, BIKE[t].rake); mat ??= vehMat('body', u); dep ??= vehMat('depth', u); gm ??= vehMat('glass', u);
        if (s || lod > 1) D[lod] = [seen(mk(k.build(), mat, null, num, { name: t + ' ' + lod }))]; else D[0] = [simple(k.build(), mat, dep, num, { name: t + ' 0' })]; if (g.p.length) (D[lod] || D[0]).push(mk(g.build(), gm, null, num, { name: t + ' glass ' + lod, renderOrder: -1 }));
      }
      if (s) { const f = new Rough(); car(f, null, s, 0); D[0] = [simple(f.build(), mat, dep, num, { name: t + ' 0' })]; }
    }
    const wm = vehMat('body', plain), wd = vehMat('depth', plain), num = Math.max(4, list.length * 4); this.wheels = {}; for (const w of ['alloy', 'steel', 'bare', 'moto', 'bike']) { const two = w === 'moto' || w === 'bike', W = this.wheels[w] = []; W[2] = mk(wheel(w, 2), wm, null, num, { name: 'wheel ' + w + ' 2' }); if (!two) W[1] = mk(wheel(w, 1), wm, null, num, { name: 'wheel ' + w + ' 1' }); W[0] = simple(wheel(w, two ? 1 : 0), wm, wd, num, { name: 'wheel ' + w + ' 0' }); }
    for (const [i, v] of list.entries()) { const T = v.T = TYPES[v.type]; v.i = i; Object.assign(v, { hp: v.burn ? 0 : T.hp * (0.45 + Math.random() * 0.55), fuel: Math.random() < 0.25 ? 0 : T.tank * (0.1 + Math.random() * 0.6), vx: 0, vz: 0, sp: 0, steer: 0, spin: 0, w: 0, roll: 0, pitch: 0, dead: !!v.burn, col: v.col ?? COLORS[(i * 7 + (i >> 3)) % COLORS.length], siren: v.type === 'police' || v.type === 'ambulance' ? (v.lights ? Math.random() : 0) : 0, char: v.burn ? 1 : 0, y: 0, home: [v.x, v.z, v.ry], hot: false }); }
  }
  // Old dents: up to four [x, y, z, depth], more and deeper with less health.
  wear(v) {
    const T = v.T, r = k => rnd01(v.i, 30 + k), dmg = v.dead ? 1 : 1 - v.hp / T.hp; v.dents = []; v.pop = 0; if (T.open) return;
    for (let k = 0; k < Math.floor(dmg * 4.4); k++) { const a = r(k * 5) * 6.283, x = Math.sin(a), z = Math.cos(a), t = 1 / Math.max(Math.abs(x) / T.W, Math.abs(z) / T.L); v.dents.push([x * t, 0.5 + 0.4 * r(k * 5 + 1), z * t, 0.025 + (0.05 + 0.07 * dmg) * r(k * 5 + 2)]); }
  }
  // A blow that changed the speed by hit m/s towards (dl, df) in body axes: it came from the other side.
  dent(v, dl, df, hit) {
    const T = v.T; if (T.open) return; const t = 1 / Math.max(Math.abs(dl) / T.W, Math.abs(df) / T.L), x = -dl * t, z = -df * t, d = lim((hit - 1) * 0.026, 0.02, 0.2), end = Math.abs(z) > T.L * 0.97, D = v.dents; if (df < 0 && hit > 4) v.pop = Math.min(0.2, v.pop + hit * 0.012);
    for (const o of end && hit > 4 ? [-0.42, 0.42] : [0]) { const n = [lim(x + o * (0.8 + Math.random() * 0.5), -T.W, T.W), 0.5 + Math.random() * 0.3 + (T.h > 2 ? 0.15 : 0), z, d * (0.7 + Math.random() * 0.5)], old = D.find(b => Math.hypot(b[0] - n[0], b[2] - n[2]) < 0.45); if (old) old[3] = Math.min(0.24, old[3] + n[3] * 0.6); else if (D.length < 4) D.push(n); else { D.sort((a, b) => a[3] - b[3]); if (D[0][3] < n[3]) D[0] = n; } }
  }
  // Body on its springs, two-wheelers leaning. Works from how speed and heading change, so also for vehicles driven by others.
  ride(v, dt) {
    const T = v.T, s = Math.sin(v.ry), c = Math.cos(v.ry), S = v.sus ??= { x: v.vx, z: v.vz, ry: v.ry, hp: v.hp, f: 0, l: 0, w: 0, p: 0, r: T.open ? v.dead ? (rnd01(v.i, 3) < 0.5 ? 1.22 : -1.22) : 0.2 : 0 /* a wreck already lies there */, y: 0, pv: 0, rv: 0, yv: 0, side: 0 }; if (!v.dents || v.hp > S.hp + 1) { this.wear(v); S.side = 0; S.t = -1; } S.hurt = v.hp < S.hp - 0.5 ? 0.4 : Math.max(0, (S.hurt || 0) - dt); S.hp = v.hp; if (!(this.time - S.t < 0.3)) { S.x = v.vx; S.z = v.vz; S.ry = v.ry; S.f = S.l = S.w = 0; } S.t = this.time; if (dt <= 0) return S; // out of sight for a while: nothing to compare with
    const dx = v.vx - S.x, dz = v.vz - S.z, df = dx * s + dz * c, dl = dx * c - dz * s, hit = Math.hypot(dx, dz), sp = Math.hypot(v.vx, v.vz), f = v.vx * s + v.vz * c, k = 1 - Math.exp(-dt * 12); let turn = v.ry - S.ry; turn -= Math.round(turn / 6.2832) * 6.2832; S.x = v.vx; S.z = v.vz; S.ry = v.ry;
    S.f += (df / dt - S.f) * k; S.l += (dl / dt - S.l) * k; S.w += (lim(-turn / dt, -7, 7) - S.w) * k; if (hit > 1.7 && (S.hurt > 0 || v.impact > 3)) this.dent(v, dl / hit, df / hit, hit);
    if (!v.here) { S.s = (S.s || 0) + ((sp > 1 ? Math.abs(v.vx * c - v.vz * s + T.B * S.w) : 0) - (S.s || 0)) * k; v.slide = Math.min(6, S.s); v.brake = !!v.driven && S.f < -4; } v.here = false; // a teammate drives: brake lights and slides from the movement alone
    if (T.open) { // on its stand, ridden, or fallen over
      if (v.driven) S.side = 0; else if (!S.side && (v.dead || sp > 1.2)) S.side = Math.sign(dl) || (rnd01(v.i, 3) < 0.5 ? -1 : 1); const lean = v.driven ? lim(Math.atan(S.w * f / GRAV) * 0.92, -0.85, 0.85) : S.side ? S.side * -1.22 : 0.2, j = 1 - Math.exp(-dt * (S.side ? 6 : 9)); S.r += (lean - S.r) * j; S.p += (lim(-S.f, -14, 14) * 0.004 - S.p) * j; S.y = 0;
    } else {
      const at = (z, x) => road(v.x + s * z + c * x, v.z + c * z - s * x), W = T.W - 0.13, a = at(T.B, W), b = at(T.B, -W), g = at(-T.B, W), h = at(-T.B, -W), soft = 0.8 + 0.25 * T.h / 1.45; let pt = (g + h - a - b) / (4 * T.B), rt = (a + g - b - h) / (4 * W), yt = (a + b + g + h) / 4;
      if (v.dead) { for (const [z, x] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) if (this.lost(v, z, x)) { pt += z * 0.03; rt -= x * 0.05; } S.p = pt; S.r = rt; S.y = yt - 0.09; }
      else {
        pt += lim(-S.f, -14, 14) * 0.0052 * soft; rt += lim(S.l, -14, 14) * 0.0062 * soft; if (hit > 0.6) { S.pv -= lim(df, -12, 12) * 0.11; S.rv += lim(dl, -12, 12) * 0.13; S.yv += Math.min(0.5, hit * 0.1); } // more than engine or brakes can do in a frame: a blow, or something run over
        for (let i = 0, n = dt > 0.02 ? 2 : 1, u = dt / n; i < n; i++) { S.pv += ((pt - S.p) * 88 - S.pv * 6) * u; S.rv += ((rt - S.r) * 80 - S.rv * 5.6) * u; S.yv += ((yt - S.y) * 110 - S.yv * 7) * u; S.p = lim(S.p + S.pv * u, -0.15, 0.15); S.r = lim(S.r + S.rv * u, -0.17, 0.17); S.y = lim(S.y + S.yv * u, -0.07, 0.09); }
      }
    }
    v.roll = S.r; v.pitch = S.p; return S;
  }
  lost(v, f, sd) { return v.dead && !v.T.open && (v.home[0] * 7 + f * 3 + sd) % 3 < 0.8; } // wheels missing from wrecks
  update(fx, focus, time) { // nearby list, springs, smoke and drawing
    const dt = lim(time - (this.time ?? time), 0, 0.05), D = this.data; this.time = time; this.near = this.list.filter(v => Math.abs(v.x - focus.x) < 46 && Math.abs(v.z - focus.z) < 46); for (const m of this.all) m.count = 0;
    for (const v of this.near) {
      const T = v.T, o = v.i * COLS * 4, dmg = v.dead ? 1 : lim(1 - v.hp / T.hp, 0, 1), r = k => rnd01(v.i, k), ease = (a, b) => (a ?? b) + (b - (a ?? b)) * (1 - Math.exp(-6 * dt)); v.lod = this.level(v, focus); this.ride(v, dt);
      v.hoodA = ease(v.hoodA, v.dead ? (r(11) < 0.45 ? 0.25 + 0.6 * r(12) : 0.03) : Math.min(v.driven ? 0.16 : 1, v.pop + (dmg > 0.55 && r(11) < 0.5 ? 0.06 + 0.14 * r(12) : 0))); v.bootA = ease(v.bootA, v.items && !v.driven ? 0.95 : v.dead && r(13) < 0.3 ? 0.4 : dmg > 0.5 && r(13) < 0.2 && !v.driven ? 0.09 : 0);
      const blink = v.lights && !v.driven && !v.dead && r(7) < 0.35 && (time * 1.4 + r(8)) % 1 < 0.5; D.set([v.col.r, v.col.g, v.col.b, v.char || 0, v.lights || v.beam ? 1 : 0, v.brake && v.on ? 1 : 0, v.siren ? time * 2.2 + v.siren : 0, r(1), dmg, 0.35 + 0.65 * r(2), v.sp < -0.25 && v.on ? 1 : 0, blink ? 1 : 0, v.hoodA, v.bootA, T.open ? -v.steer * 0.2 : 0, v.ped || 0], o);
      D.fill(0, o + 16, o + 32); v.dents.forEach((d, i) => D.set(d, o + 16 + i * 4)); D.set([...(HK ? r(4) < 0.2 ? [0.045, 0.2, 0.09] : [0.34, 0.026, 0.018] : [0.03, 0.1, 0.27]), v.driven ? 1 : 0], o + 32); // Mong Kok: mostly red minibuses, a few green
      fx.car(v);
      if (v.fire > 0 && Math.random() < 0.8) fx.fire(v.x + Math.sin(v.ry) * T.L * 0.6, T.h * 0.6, v.z + Math.cos(v.ry) * T.L * 0.6, 1);
    }
    for (const far of [true, false]) { if (!far) for (const m of this.all) m.shown = m.count; for (const v of this.near) if ((v.lod === 0) === far) this.draw(v); }
    this.tex.needsUpdate = true; for (const m of this.all) { m.instanceMatrix.needsUpdate = m.geometry.attributes.row.needsUpdate = true; m.visible = m.count > 0; m.total = m.count; if (m.simple) m.count = m.shown; }
  }
  // -1 out of view, 0 far, 1 usual, 2 close
  level(v, focus) {
    const c = this.cam, T = v.T; if (!c) return T.open ? 0 : 1; if (!this.cut || this.cutAt !== this.time) { this.cutAt = this.time; (this.cut ??= new THREE.Frustum()).setFromProjectionMatrix(M.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); } ball.center.set(v.x, T.h / 2, v.z); ball.radius = T.L + 1.6; if (!this.cut.intersectsSphere(ball)) return -1;
    const d = c.position.distanceTo(ball.center); return d < 14 ? 2 : d < 38 && !T.open ? 1 : 0;
  }
  draw(v) {
    const T = v.T, S = v.sus, D = this.draws[v.type], back = v.back || 0, l = v.lod; M.compose(p.set(v.x, 0.012 + S.y, v.z), q.setFromEuler(e.set(S.p, v.ry, S.r, 'YXZ')), one); if (l >= 0) for (const m of D[l]) this.put(m, M, v.i); if (l) this.put(D[0][0], M, v.i);
    const kind = v.type === 'bicycle' ? 'bike' : T.open ? 'moto' : v.dead ? 'bare' : CAR[v.type].wheel || 'alloy', w = this.wheels[kind], r = WR[v.type] || R0, base = T.open ? (v.type === 'bicycle' ? 0.33 : 0.32) : R0, y = v.dead && !T.open ? r * 0.66 : r; if (!T.open) B0.compose(p.set(v.x, 0.012, v.z), q.setFromEuler(e.set(0, v.ry, 0, 'YXZ')), one); // wheels stay on the road, two-wheelers lean with theirs
    for (const f of [1, -1]) for (const sd of T.open ? [0] : [1, -1]) { if (this.lost(v, f, sd)) continue; const st = f > 0 ? -v.steer * (T.open ? 0.2 : 0.6) : 0, a = v.spin + (f < 0 ? back : 0); W2.compose(p.set(sd * (T.W - 0.13), y, f * (T.open ? BIKE[v.type].front : T.B)), q.setFromEuler(e.set(sd < 0 ? -a : a, st + (sd < 0 ? Math.PI : 0), 0, 'YXZ')), s3.setScalar(r / base)); W2.premultiply(T.open ? M : B0); if (l >= 0) this.put(w[l], W2, v.i); if (l) this.put(w[0], W2, v.i); }
  }
  put(m, mat, row) { const i = m.count++; m.setMatrixAt(i, mat); m.geometry.attributes.row.setX(i, row); }
}
