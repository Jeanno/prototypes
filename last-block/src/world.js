// The district: geometry, colliders and the nav grid, all built from the same real footprints (maps/*.json).
// Nav grid: 1 m cells, N x N, on NL levels (level = storey, the roof is one more level).
import * as THREE from 'three';
import { textures, farWall, hash } from './tex.js';
import { detailer, lookOf, cityMaterials } from './detail.js';
import { groundMaterial, paintRoads } from './groundmat.js';
import { TIE, patch, cut, cutData } from './cut.js';
import { chamfer } from './kit.js';
import { model, Copies } from './models.js';
import { TYPES } from './vehicles.js';
import { floorPlan, setGrid } from './plan.js';
import { landmarks } from './landmarks.js';

const asked = new URLSearchParams(location.search).get('map');
export const mapId = asked === 'mongkok' ? 'mongkok' : 'metrotown';
export const MAP = await (await fetch(new URL(`../maps/${mapId}.json`, import.meta.url))).json();
const HK = mapId === 'mongkok';
export const N = MAP.n, H = 3.2, NL = 7, ROAD_Y = 0;
const CAP = 13; // storeys drawn; the camera never rises above this
const NN = N * N, SIZE = NN * NL; setGrid(N);
export const walk = new Uint8Array(SIZE), floorAt = new Uint8Array(SIZE);
// Edge on the west / north side of a cell: 0 open, 1 wall, 2 barricaded door.
export const eW = new Uint8Array(SIZE + NN), eN = new Uint8Array(SIZE + NN);
export const link = new Int32Array(SIZE).fill(-1); // node on the next level where a staircase changes level
const stairRef = new Array(SIZE);
const moveHash = new Map();
export const buildings = [], doors = [], lamps = [], fires = [], crates = [], stores = [], vehicles = [], steam = [], blockers = [], loose = [], spawn = { x: 0, z: 0 };
export const id = (L, x, z) => (L * N + z) * N + x;
const own = new Int16Array(NN); // building id per cell, 0 = outdoors
const reserved = new Set();

let seed = 7, curBid = 0;
const R = () => hash(seed++, 17, 5);
const pick = a => a[Math.floor(R() * a.length)];
const cache = new Map();
const C = (hex, m = 1) => {
  const k = hex + '_' + m;
  if (!cache.has(k)) { const c = new THREE.Color(hex); cache.set(k, [c.r * m, c.g * m, c.b * m]); }
  return cache.get(k);
};

class Batch {
  constructor(tile = 1) { this.tile = tile; this.p = []; this.n = []; this.u = []; this.c = []; this.b = []; this.i = []; }
  quad(a, b, c, d, nx, ny, nz, col, ax) {
    const o = this.p.length / 3, t = this.tile;
    for (const v of [a, b, c, d]) {
      this.p.push(v[0], v[1], v[2]); this.n.push(nx, ny, nz); this.c.push(col[0], col[1], col[2]); this.b.push(curBid);
      this.u.push((ax === 0 ? v[2] : v[0]) / t, (ax === 1 ? v[2] : v[1]) / t);
    }
    this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  box(x0, y0, z0, x1, y1, z1, col) {
    if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4 || z1 - z0 < 1e-4) return;
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 1, 0, 0, col, 0);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], -1, 0, 0, col, 0);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 1, 0, col, 1);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0, -1, 0, col, 1);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1, col, 2);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, -1, col, 2);
  }
  geo(g, m, col) {
    g = g.clone().applyMatrix4(m); const o = this.p.length / 3, P = g.attributes.position, Q = g.attributes.normal, U = g.attributes.uv;
    for (let k = 0; k < P.count; k++) {
      this.p.push(P.getX(k), P.getY(k), P.getZ(k)); this.n.push(Q.getX(k), Q.getY(k), Q.getZ(k));
      this.u.push(U ? U.getX(k) : 0, U ? U.getY(k) : 0); this.c.push(col[0], col[1], col[2]); this.b.push(curBid);
    }
    if (g.index) for (const k of g.index.array) this.i.push(o + k); else for (let k = 0; k < P.count; k++) this.i.push(o + k);
  }
  soft(x, y, z, sx, sy, sz, col, b = Math.min(0.03, Math.min(sx, sy, sz) * 0.22), ry = 0) { // box with rounded-looking edges, centred
    const g = chamfer(sx, sy, sz, b), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / this.tile + x * 0.3, u.getY(i) / this.tile + z * 0.3); this.geo(g, M4(x, y, z, 0, ry), col);
  }
  mesh(mat, cast = true, receive = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('bid', new THREE.Float32BufferAttribute(this.b, 1)); g.setIndex(this.i); this.p = this.n = this.u = this.c = this.b = this.i = null;
    const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = receive; return m;
  }
}
// Exteriors are batched per 45 m chunk; each interior gets its own set, built the first time it can be seen.
const TILE = { brick: 1.8, plaster: 3, concrete: 4, wood: 2.2, tile: 2.4, roof: 3.5, grass: 3, prop: 1.7, metal: 2, mosaic: 2.2, shutter: 2, glass: 1, pane: 1, decal: 1, leaf: 1, board: 1, paint: 1, emit: 1, neon: 1, mark: 1 };
const newSet = () => Object.fromEntries(Object.entries(TILE).map(([k, t]) => [k, new Batch(t)]));
const CH = 45, chunks = new Map();
let B;
let CP = null; // scanned props go here: per chunk outdoors, per storey indoors
const props = new Map();
const at = (x, z) => { const k = Math.floor(x / CH) * 1000 + Math.floor(z / CH); let s = chunks.get(k); if (!s) chunks.set(k, s = newSet()); B = s; CP = props.get(k); if (!CP) props.set(k, CP = new Copies()); };
const prop = (name, o, x, y, z, ry = 0, tint) => CP.put(model(name, o), M4(x, y, z, 0, ry), tint);
let curBuilding = null;
const later = f => curBuilding.todo.push(f);
const stay = f => { curBid += 0.25; f(); curBid -= 0.25; }; // what is drawn in here stays when the walls in front of the player go
const M4 = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s));
const cyl = (r0, r1, h, n = 10) => new THREE.CylinderGeometry(r0, r1, h, n);
export function addMove(L, x0, z0, x1, z1, door) {
  const c = { x0, z0, x1, z1, door };
  for (let z = Math.floor(z0); z <= Math.floor(z1); z++) for (let x = Math.floor(x0); x <= Math.floor(x1); x++) {
    const k = (L * 512 + z + 1) * 512 + x + 1; let a = moveHash.get(k); if (!a) moveHash.set(k, a = []); a.push(c);
  }
  return c;
}
// Bullet colliders, bucketed in 8 m tiles.
const TILES = Math.ceil(N / 8), tiles = Array.from({ length: TILES * TILES }, () => []);
function shot(x0, y0, z0, x1, y1, z1) { const b = [x0, y0, z0, x1, y1, z1], t = v => Math.max(0, Math.min(TILES - 1, Math.floor(v / 8))); for (let a = t(x0); a <= t(x1); a++) for (let c = t(z0); c <= t(z1); c++) tiles[c * TILES + a].push(b); return b; }
export function shotBoxesAlong(o, d, len) { const t = v => Math.max(0, Math.min(TILES - 1, Math.floor(v / 8))), out = [], ex = o.x + d.x * len, ez = o.z + d.z * len; for (let a = t(Math.min(o.x, ex)); a <= t(Math.max(o.x, ex)); a++) for (let c = t(Math.min(o.z, ez)); c <= t(Math.max(o.z, ez)); c++) for (const b of tiles[c * TILES + a]) out.push(b); return out; }
export function collide(e, r, isPlayer, ram) { // ram: a moving vehicle, which knocks loose props away instead of stopping
  for (let pass = 0; pass < 2; pass++) {
    const cx = Math.floor(e.x), cz = Math.floor(e.z);
    for (let z = cz - 1; z <= cz + 1; z++) for (let x = cx - 1; x <= cx + 1; x++) {
      const a = moveHash.get((e.level * 512 + z + 1) * 512 + x + 1); if (!a) continue;
      for (const c of a) {
        if (ram && c.loose) continue;
        if (c.door && isPlayer !== 'car' && isPlayer !== 'loose' && (isPlayer || !c.door.planks)) continue; // the player climbs over their own barricades, vehicles never fit
        const nx = Math.max(c.x0, Math.min(e.x, c.x1)), nz = Math.max(c.z0, Math.min(e.z, c.z1)), dx = e.x - nx, dz = e.z - nz, d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; e.x += dx * k; e.z += dz * k; } else {
          const l = e.x - c.x0, rr = c.x1 - e.x, n = e.z - c.z0, s = c.z1 - e.z, m = Math.min(l, rr, n, s);
          if (m === l) e.x = c.x0 - r; else if (m === rr) e.x = c.x1 + r; else if (m === n) e.z = c.z0 - r; else e.z = c.z1 + r;
        }
      }
    }
  }
  e.x = Math.max(0.5, Math.min(N - 0.5, e.x)); e.z = Math.max(0.5, Math.min(N - 0.5, e.z));
}
export const cellOf = e => id(e.level, Math.min(N - 1, Math.max(0, Math.floor(e.x))), Math.min(N - 1, Math.max(0, Math.floor(e.z))));
// Height under an entity; on a staircase this also moves it to the right level.
export function ground(e) {
  const s = stairRef[cellOf(e)]; if (!s) return e.level * H;
  const p = s.ax ? e.x : e.z, t = Math.min(1, Math.max(0, s.dir > 0 ? (p - s.v0) / 5 : (s.v0 + 5 - p) / 5));
  e.level = t > 0.6 ? s.k + 1 : s.k; return (s.k + t) * H;
}

// ---------- pathfinding: one Dijkstra from the players serves every zombie ----------
export const dist = new Int32Array(SIZE), next = new Int32Array(SIZE);
const buckets = Array.from({ length: 256 }, () => []);
export function flow(start, max = 1500) {
  dist.fill(1e9); next.fill(-1); for (const b of buckets) b.length = 0;
  let left = 0; for (const s of [start].flat()) { dist[s] = 0; buckets[0].push(s); left++; }
  const relax = (to, from, d) => { if (d < dist[to]) { dist[to] = d; next[to] = from; buckets[d & 255].push(to); left++; } };
  for (let d = 0; left > 0 && d < max; d++) {
    const b = buckets[d & 255];
    for (let q = 0; q < b.length; q++) {
      const i = b[q]; left--; if (dist[i] !== d) continue;
      const w = !walk[i - 1] ? 1 : eW[i], e = !walk[i + 1] ? 1 : eW[i + 1], n = !walk[i - N] ? 1 : eN[i], s = !walk[i + N] ? 1 : eN[i + N];
      if (w !== 1) relax(i - 1, i, d + (w ? 160 : 10)); if (e !== 1) relax(i + 1, i, d + (e ? 160 : 10));
      if (n !== 1) relax(i - N, i, d + (n ? 160 : 10)); if (s !== 1) relax(i + N, i, d + (s ? 160 : 10));
      if (!w && !n && walk[i - N - 1] && !eN[i - 1] && !eW[i - N]) relax(i - N - 1, i, d + 14);
      if (!e && !n && walk[i - N + 1] && !eN[i + 1] && !eW[i - N + 1]) relax(i - N + 1, i, d + 14);
      if (!w && !s && walk[i + N - 1] && !eN[i + N - 1] && !eW[i + N]) relax(i + N - 1, i, d + 14);
      if (!e && !s && walk[i + N + 1] && !eN[i + N + 1] && !eW[i + N + 1]) relax(i + N + 1, i, d + 14);
      if (link[i] >= 0) relax(link[i], i, d + 10);
    }
    b.length = 0;
  }
}
// True if no wall or shut door stands between two points of a storey, so a hand can get there. Furniture does not count.
export function reach(L, x0, z0, x1, z1) {
  const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.1) || 1; let cx = Math.floor(x0), cz = Math.floor(z0);
  for (let k = 1; k <= n; k++) {
    const x = Math.floor(x0 + (x1 - x0) * k / n), z = Math.floor(z0 + (z1 - z0) * k / n); if (x === cx && z === cz) continue;
    const mx = Math.max(x, cx), mz = Math.max(z, cz);
    if (x !== cx && z !== cz) { if ((eW[id(L, mx, cz)] || eN[id(L, x, mz)]) && (eN[id(L, cx, mz)] || eW[id(L, mx, z)])) return false; }
    else if (x !== cx ? eW[id(L, mx, cz)] : eN[id(L, cx, mz)]) return false;
    cx = x; cz = z;
  }
  return true;
}
export function clearLine(L, x0, z0, x1, z1) {
  const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 0.2); let cx = Math.floor(x0), cz = Math.floor(z0);
  for (let k = 1; k <= n; k++) {
    const x = Math.floor(x0 + (x1 - x0) * k / n), z = Math.floor(z0 + (z1 - z0) * k / n);
    if (x === cx && z === cz) continue;
    if (x !== cx && eW[id(L, Math.max(x, cx), cz)]) return false;
    if (z !== cz && eN[id(L, x, Math.max(z, cz))]) return false;
    if (!walk[id(L, x, z)]) return false; cx = x; cz = z;
  }
  return true;
}
export function doorBetween(i, j) {
  if (j < 0) return null;
  for (const d of doors) if (d.planks && ((d.a.includes(i) && d.bCells.includes(j)) || (d.a.includes(j) && d.bCells.includes(i)))) return d;
  return null;
}
export function setPlanks(d, n) {
  d.planks = n; d.meshes.forEach((m, i) => { m.visible = i < n; });
  for (const [arr, i] of d.edges) arr[i] = n ? 2 : 0;
}
// ---------- footprints ----------
function raster(q) { // cells whose centre lies inside the outline
  const out = [], rings = [q.p, ...(q.h || [])];
  for (let z = 0; z < N; z++) {
    const c = z + 0.5, xs = [];
    for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > c) !== (r[j + 1] > c)) xs.push(r[i] + (c - r[i + 1]) / (r[j + 1] - r[i + 1]) * (r[j] - r[i]));
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x + 0.5 < xs[k + 1] && x < N; x++) out.push(z * N + x);
  }
  return out;
}
const near4 = i => { const x = i % N, o = []; if (x) o.push(i - 1); if (x < N - 1) o.push(i + 1); if (i >= N) o.push(i - N); if (i < NN - N) o.push(i + N); return o; };
function biggest(cells) { // largest connected part, after dropping one-cell-wide slivers
  const s = new Set(cells), keep = new Set();
  for (const i of s) if (i % N < N - 1 && s.has(i + 1) && s.has(i + N) && s.has(i + N + 1)) for (const j of [i, i + 1, i + N, i + N + 1]) keep.add(j);
  let best = [];
  for (const i of keep) { const q = [i]; keep.delete(i); for (let k = 0; k < q.length; k++) for (const j of near4(q[k])) if (keep.delete(j)) q.push(j); if (q.length > best.length) best = q; }
  return best;
}
function box2(cells) { let x0 = N, z0 = N, x1 = 0, z1 = 0; for (const i of cells) { const x = i % N, z = i / N | 0; x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x + 1); z1 = Math.max(z1, z + 1); } return { x: x0, z: z0, w: x1 - x0, d: z1 - z0 }; }
function rects(cells) { // greedy cover
  const s = new Set(cells), out = [];
  for (const i of [...s].sort((a, b) => a - b)) {
    if (!s.has(i)) continue; const x = i % N; let w = 1, d = 1;
    while (x + w < N && s.has(i + w)) w++;
    grow: for (;;) { for (let k = 0; k < w; k++) if (!s.has(i + d * N + k)) break grow; d++; }
    for (let a = 0; a < d; a++) for (let k = 0; k < w; k++) s.delete(i + a * N + k);
    const z = i / N | 0; out.push([x, z, x + w, z + d]);
  }
  return out;
}
const SIDES = [['s', 0, 1], ['n', 0, -1], ['e', 1, 0], ['w', -1, 0]], SG = { s: 1, n: -1, e: 1, w: -1 }, OPP = { s: 'n', n: 's', e: 'w', w: 'e' };
// Straight wall runs round a set of cells, split wherever the neighbour changes (nb: 0 open, -1 map edge, else building id).
function runsOf(cells) {
  const s = new Set(cells), out = [];
  for (const [side, dx, dz] of SIDES) {
    const l = [];
    for (const i of cells) { const x = i % N, z = i / N | 0, a = x + dx, c = z + dz, oob = a < 0 || c < 0 || a >= N || c >= N, j = c * N + a; if (!oob && s.has(j)) continue; l.push([dx ? x + (dx > 0) : z + (dz > 0), dx ? z : x, oob ? -1 : own[j]]); }
    l.sort((p, q) => p[0] - q[0] || p[1] - q[1]); let r = null;
    for (const [c, a, nb] of l) { if (r && r.c === c && r.a1 === a && r.nb === nb) r.a1++; else out.push(r = { s: side, c, a0: a, a1: a + 1, nb }); }
  }
  return out;
}
const along = r => r.s === 's' || r.s === 'n';
const cellIn = (r, a) => r.s === 's' ? (r.c - 1) * N + a : r.s === 'n' ? r.c * N + a : r.s === 'e' ? a * N + r.c - 1 : a * N + r.c;
const cellOut = (r, a) => r.s === 's' ? r.c * N + a : r.s === 'n' ? (r.c - 1) * N + a : r.s === 'e' ? a * N + r.c : a * N + r.c - 1;
const edge = (r, a, L) => along(r) ? [eN, id(L, a, r.c)] : [eW, id(L, r.c, a)];
function sideBox(r, a0, a1, o0, o1) { // a: position along the wall, o: metres outwards
  if (r.s === 's') return [a0, r.c + o0, a1, r.c + o1];
  if (r.s === 'n') return [a0, r.c - o1, a1, r.c - o0];
  if (r.s === 'e') return [r.c + o0, a0, r.c + o1, a1];
  return [r.c - o1, a0, r.c - o0, a1];
}
const put = (batch, q, y0, y1, col) => batch.box(q[0], y0, q[1], q[2], y1, q[3], col);
function fq(bt, s, c, a0, a1, y0, y1, col) { // one wall-aligned quad facing side s
  if (s === 's') bt.quad([a0, y0, c], [a1, y0, c], [a1, y1, c], [a0, y1, c], 0, 0, 1, col, 2);
  else if (s === 'n') bt.quad([a1, y0, c], [a0, y0, c], [a0, y1, c], [a1, y1, c], 0, 0, -1, col, 2);
  else if (s === 'e') bt.quad([c, y0, a1], [c, y0, a0], [c, y1, a0], [c, y1, a1], 1, 0, 0, col, 0);
  else bt.quad([c, y0, a0], [c, y0, a1], [c, y1, a1], [c, y1, a0], -1, 0, 0, col, 0);
}
const outQ = (bt, r, a0, a1, o, y0, y1, col) => fq(bt, r.s, r.c + SG[r.s] * o, a0, a1, y0, y1, col);
const inQ = (bt, r, a0, a1, o, y0, y1, col) => fq(bt, OPP[r.s], r.c + SG[r.s] * o, a0, a1, y0, y1, col);
const topQ = (bt, q, y, col) => bt.quad([q[0], y, q[3]], [q[2], y, q[3]], [q[2], y, q[1]], [q[0], y, q[1]], 0, 1, 0, col, 1);
const sideQ = (bt, r, a, dir, o0, o1, y0, y1, col) => { const q = sideBox(r, 0, 0, o0, o1); if (along(r)) fq(bt, dir > 0 ? 'e' : 'w', a, q[1], q[3], y0, y1, col); else fq(bt, dir > 0 ? 's' : 'n', a, q[0], q[2], y0, y1, col); };
const reserveNear = (L, i, r) => { const x = i % N, z = Math.floor(i / N) % N; for (let a = -r; a <= r; a++) for (let c = -r; c <= r; c++) if (x + a >= 0 && x + a < N && z + c >= 0 && z + c < N) reserved.add(id(L, x + a, z + c)); };

// ---------- roads ----------
const rdist = new Float32Array(NN).fill(99), rroad = new Int16Array(NN).fill(-1); // metres to the nearest carriageway edge (negative = on it)
const ROADS = MAP.roads.filter(r => r.k !== 'track'), isPed = r => r.k === 'pedestrian';
ROADS.forEach((r, n) => {
  for (let i = 0; i + 3 < r.p.length; i += 2) {
    const [ax, az, bx, bz] = r.p.slice(i, i + 4), l2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1, m = r.w / 2 + 16;
    for (let z = Math.max(0, Math.floor(Math.min(az, bz) - m)); z < Math.min(N, Math.max(az, bz) + m); z++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - m)); x < Math.min(N, Math.max(ax, bx) + m); x++) {
      const t = Math.min(1, Math.max(0, ((x + 0.5 - ax) * (bx - ax) + (z + 0.5 - az) * (bz - az)) / l2)), d = Math.hypot(x + 0.5 - ax - t * (bx - ax), z + 0.5 - az - t * (bz - az)) - r.w / 2, k = z * N + x;
      if (d < rdist[k]) { rdist[k] = d; if (r.name || rroad[k] < 0) rroad[k] = n; }
    }
  }
});
export const onRoad = (x, z) => x >= 0 && z >= 0 && x < N && z < N && rdist[Math.floor(z) * N + Math.floor(x)] < 0;
const roadOf = i => { const r = ROADS[rroad[i]]; return r && r.name ? r : null; };
export function streetAt(x, z) { const r = roadOf(Math.min(N - 1, Math.max(0, Math.floor(z))) * N + Math.min(N - 1, Math.max(0, Math.floor(x)))); return r ? (r.local ? `${r.name} ${r.local}` : r.name) : MAP.title; }

// ---------- sign atlas ----------
const FONT = '"Avenir Next Condensed","PingFang HK","Noto Sans TC","Microsoft JhengHei","Arial Narrow",sans-serif';
const atlas = document.createElement('canvas'); atlas.width = atlas.height = 2048;
const ag = atlas.getContext('2d'); ag.fillStyle = '#000'; ag.fillRect(0, 0, 2048, 2048); const AT = 2048 / 0.64; ag.scale(0.64, 0.64); let ax_ = 0, ay_ = 0, ah_ = 0; const signCache = new Map();
const hex = c => '#' + c.toString(16).padStart(6, '0');
function signArt(text, col, vertical, plate) { // returns {uv, ratio}
  const key = text + col + vertical + plate; if (signCache.has(key)) return signCache.get(key);
  const f = 60; ag.font = `800 ${f}px ${FONT}`; const n = [...text].length, w = vertical ? 92 : Math.min(620, Math.ceil(ag.measureText(text).width) + 44), h = vertical ? n * 74 + 30 : 92;
  if (ax_ + w > AT) { ax_ = 0; ay_ += ah_ + 4; ah_ = 0; } const x = ax_, y = ay_; ax_ += w + 4; ah_ = Math.max(ah_, h);
  ag.save(); ag.beginPath(); ag.rect(x, y, w, h); ag.clip(); ag.fillStyle = plate ? hex(plate) : '#050505'; ag.fillRect(x, y, w, h); ag.textAlign = 'center'; ag.textBaseline = 'middle'; ag.lineWidth = 5;
  const put1 = (s, cx, cy, mw) => { ag.fillStyle = hex(col); if (!plate) { ag.shadowColor = hex(col); ag.shadowBlur = 18; } ag.fillText(s, cx, cy, mw); ag.shadowBlur = 0; if (!plate) { ag.globalAlpha = 0.6; ag.fillStyle = '#fff'; ag.fillText(s, cx, cy, mw); ag.globalAlpha = 1; } };
  if (vertical) [...text].forEach((c, i) => put1(c, x + w / 2, y + 54 + i * 74, 80)); else put1(text, x + w / 2, y + h / 2 + 3, w - 36);
  ag.strokeStyle = hex(col); ag.strokeRect(x + 6, y + 6, w - 12, h - 12); ag.restore();
  const s = { uv: [x / AT, 1 - (y + h) / AT, (x + w) / AT, 1 - y / AT], ratio: w / h }; signCache.set(key, s); return s;
}
function signQuad(s, cx, cy, cz, w, h, ry, k = 2.2) { // upright quad facing ry
  const c = Math.cos(ry) * w / 2, n = Math.sin(ry) * w / 2, b = B.neon, o = b.p.length / 3, [u0, v0, u1, v1] = s.uv;
  for (const [a, y, u, v] of [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]]) { b.p.push(cx + a * c, cy + y * h / 2, cz - a * n); b.n.push(Math.sin(ry), 0, Math.cos(ry)); b.u.push(u, v); b.c.push(k, k, k); b.b.push(curBid); }
  b.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
}
const FACE = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 };

// ---------- buildings ----------
const NEON = [0xff4a3d, 0xff3d8a, 0x3dffb0, 0x4fb8ff, 0xffa63d, 0xffe04a, 0x9dff3d, 0xc27aff];
const NAMES = HK ? { shop: ['金興藥房 PHARMACY', '好運便利店 24H', '永發電器', '新光眼鏡', '波鞋街 SNEAKERS', '大時代手機', '富記金行', '美心時裝', '港島書店', '旺記五金'], diner: ['祥記茶餐廳', '蘭香冰室', '發記燒味', '榮華麵家', '四季火鍋', '魚蛋王'] }
  : { shop: ['CORNER MART', 'KIN’S PHARMACY', 'NORTH SHORE OUTFITTERS', 'PIXEL PHONES', 'MAPLE GROCER'], diner: ['HARBOUR RAMEN', 'BUBBLE LAB', 'NINE DRAGONS BBQ', 'CEDAR COFFEE', 'PHO SAIGON'], mall: ['STATION SQUARE', 'METROPOLIS AT METROTOWN', 'SUN TOWERS', 'METROTOWN CENTRE'], station: ['METROTOWN STATION'] };
const VERT = ['旺角大押', '桑拿按摩', '麻雀耍樂', '海鮮酒家', '夜總會', '金行珠寶', '跌打醫館', '賓館', '卡拉OK', '芬蘭浴', '電器城', '眼鏡公司', '補習社', '涼茶'];
const named = {};
const FAC = HK ? [0xb9ab93, 0xa9b3ab, 0xb99a8c, 0x9aa7b0, 0xc4bba4, 0x8f9a8c, 0xb08f86, 0xa6a29a] : [0xa88f80, 0x968472, 0xa5a9a8, 0x7f8b96, 0xb5a78f, 0x6d7a80];
const INNER = { home: 0xa89d86, shop: 0xb4b8ac, diner: 0xc2a58c, office: 0x9da7ae, mall: 0xc3c4be, station: 0xaab4bb, depot: 0x8b877e };
// The walls of a footprint as thin boxes, open at the doors.
const outline = (runs, doors = []) => runs.filter(r => r.a1 > r.a0).flatMap(r => { const cut_ = doors.filter(d => d.r === r).map(d => d.a).sort((a, b) => a - b), o = []; let a = r.a0; for (const d of cut_) { if (d > a) o.push(sideBox(r, a, d, -0.24, 0)); a = d + 2; } if (a < r.a1) o.push(sideBox(r, a, r.a1, -0.24, 0)); return o; });
// Balconies, awnings and the like that stick out over other cells: whose they are, and from which height to which. Measured from the finished geometry.
export const over = { id: new Uint16Array(NN), lo: new Float32Array(NN), hi: new Float32Array(NN) };
function overhangs() {
  const home = new Uint16Array(4096); for (const b of blockers) home[b.id] = b.parent || b.id; const cell = (x, z) => x >= 0 && z >= 0 && x < N && z < N ? own[Math.floor(z) * N + Math.floor(x)] : 0, D = 0.45;
  for (const s of chunks.values()) for (const k in s) {
    const { p, b, i } = s[k], far = new Uint8Array(b.length); let any = false;
    for (let v = 0; v < b.length; v++) { const h = home[Math.round(b[v])], x = p[v * 3], z = p[v * 3 + 2]; if (h && p[v * 3 + 1] > 2 && cell(x, z) !== h && cell(x + D, z) !== h && cell(x - D, z) !== h && cell(x, z + D) !== h && cell(x, z - D) !== h) far[v] = any = 1; }
    if (any) for (let t = 0; t < i.length; t += 3) {
      const [u, v, w] = [i[t], i[t + 1], i[t + 2]]; if (!far[u] && !far[v] && !far[w]) continue; const X = [p[u * 3], p[v * 3], p[w * 3]], Y = [p[u * 3 + 1], p[v * 3 + 1], p[w * 3 + 1]], Z = [p[u * 3 + 2], p[v * 3 + 2], p[w * 3 + 2]];
      if (Math.abs((X[1] - X[0]) * (Z[2] - Z[0]) - (X[2] - X[0]) * (Z[1] - Z[0])) < 0.2) continue; const id_ = Math.round(b[u]), h = home[id_], lo = Math.min(...Y), hi = Math.max(...Y); // upright things such as signs hide too little
      for (let z = Math.floor(Math.min(...Z) + 0.2); z <= Math.max(...Z) - 0.2; z++) for (let x = Math.floor(Math.min(...X) + 0.2); x <= Math.max(...X) - 0.2; x++) { if (x < 0 || z < 0 || x >= N || z >= N) continue; const c = z * N + x; if (own[c] === h || over.id[c] && over.id[c] !== id_) continue; if (!over.id[c]) { over.id[c] = id_; over.lo[c] = lo; over.hi[c] = hi; } else { over.lo[c] = Math.min(over.lo[c], lo); over.hi[c] = Math.max(over.hi[c], hi); } }
    }
  }
}
export const capOf = cells => { const o = []; for (const [x0, z0, x1, z1] of rects(cells)) o.push([x0, z0, x1, z1]); return o; };
export const kindAt = (b, L) => L ? b.kind : b.ground;

function skew(p) { let s = 0, c = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, dx = p[j] - p[i], dz = p[j + 1] - p[i + 1], l = Math.hypot(dx, dz), a = Math.atan2(dz, dx) * 4; s += Math.sin(a) * l; c += Math.cos(a) * l; } return Math.atan2(s, c) / 4; }
function turned(q, a) { let x = 0, z = 0; const n = q.p.length / 2; for (let i = 0; i < q.p.length; i += 2) { x += q.p[i] / n; z += q.p[i + 1] / n; } const c = Math.cos(-a), s = Math.sin(-a), f = p => p.map((_, i) => i & 1 ? z + (p[i - 1] - x) * s + (p[i] - z) * c : x + (p[i] - x) * c - (p[i + 1] - z) * s); return { p: f(q.p), h: q.h?.map(f) }; }
function footprints() {
  const raw = MAP.buildings.map(q => { const a = skew(q.p); if (Math.abs(a) < 0.025) return { q, c: raster(q) }; const t = turned(q, a); return { q, c: biggest(raster(t).filter(i => rdist[i] > 1.2)) }; }).filter(r => r.c.length >= 12).sort((a, b) => b.c.length - a.c.length);
  for (const { q, c } of raw) {
    const free = c.filter(i => !own[i]);
    if (free.length < c.length * 0.5) { // a tower standing on a podium that is already there
      const n = {}; for (const i of c) if (own[i]) n[own[i]] = (n[own[i]] || 0) + 1; const p = buildings[+Object.entries(n).sort((a, b) => b[1] - a[1])[0][0] - 1];
      if (q.l > p.l) { const t = biggest(c.filter(i => own[i] === p.id && !p.towers.some(o => o.cells.includes(i)))); if (t.length >= 30) p.towers.push({ l: q.l, cells: t }); }
      continue;
    }
    const cells = biggest(free); if (cells.length < 12) continue;
    const b = { id: buildings.length + 1, l: q.l, cells, area: cells.length, towers: [], shafts: [], todo: [], doors: [], station: !!q.station, floors: 0, open: false, ...box2(cells) };
    for (const i of cells) own[i] = b.id; buildings.push(b);
  }
}
export function buildingAt(x, z) { return x < 0 || z < 0 || x >= N || z >= N ? null : buildings[own[Math.floor(z) * N + Math.floor(x)] - 1] || null; }

let outdoors; // the connected open ground the player can actually reach
function street() {
  for (let L = 0; L < NL; L++) for (let i = 0; i < N; i++) { eW[id(L, 0, i)] = 1; eN[id(L, i, 0)] = 1; } for (let i = 0; i < N; i++) eN[SIZE + i] = 1;
  const left = new Set(); for (let i = 0; i < NN; i++) if (!own[i]) left.add(i);
  let best = []; for (const i of left) { const q = [i]; left.delete(i); for (let k = 0; k < q.length; k++) for (const j of near4(q[k])) if (left.delete(j)) q.push(j); if (q.length > best.length) best = q; }
  outdoors = new Set(best); for (const i of best) { walk[i] = 1; floorAt[i] = 1; }
  let bd = 1e9; for (const i of best) if (rdist[i] < -1.5) { const x = i % N + 0.5, z = (i / N | 0) + 0.5, d = Math.hypot(x - N / 2, z - N / 2); if (d < bd) { bd = d; spawn.x = x; spawn.z = z; } }
}

function findDoors(b) {
  const want = Math.min(8, Math.max(1, Math.round(b.runs.reduce((s, r) => s + r.a1 - r.a0, 0) / 42))), c = [];
  for (const r of b.runs) if (!r.nb) for (let a = r.a0 + 1; a + 3 <= r.a1; a++) if (outdoors.has(cellOut(r, a)) && outdoors.has(cellOut(r, a + 1))) { const o = cellOut(r, a); c.push({ r, a, x: o % N, z: o / N | 0, k: Math.min(20, Math.max(0, rdist[o])) + Math.abs(a + 1 - (r.a0 + r.a1) / 2) * 0.12 }); }
  c.sort((p, q) => p.k - q.k);
  for (const d of c) if (b.doors.length < want && b.doors.every(e => Math.hypot(e.x - d.x, e.z - d.z) > (e.r.s === d.r.s ? 13 : 7)) && (!b.doors.length || d.k < 17)) b.doors.push(d);
  for (const d of b.doors) for (const a of [d.a, d.a + 1]) { reserveNear(0, cellIn(d.r, a), 2); reserveNear(0, cellOut(d.r, a), 2); }
}
// A 4 m wide shaft holds two flights, u across and v along it; the 5 m core sits between two landings.
const cellUV = (ax, u, v) => ax ? u * N + v : v * N + u;
// Trees, awnings, bridges: each dissolves above `keep` metres while one of its boxes is between the player and the camera.
export const covers = [];
export const cover = (boxes, keep = 0) => { covers.push({ id: 512 + covers.length, boxes, keep, x: 0, z: 0, r: 0 }); return 511 + covers.length; };
function findShafts(b) {
  const inTower = new Set(b.towers.flatMap(t => t.cells)), want = b.area > 1500 ? Math.min(4, 1 + Math.round(b.area / 2600)) : 1, cand = [];
  const ok = i => own[i] === b.id && !reserved.has(i) && !inTower.has(i);
  for (let ax = 0; ax < 2; ax++) { const [u0, v0, uw, vw] = ax ? [b.z, b.x, b.d, b.w] : [b.x, b.z, b.w, b.d];
    for (let u = u0; u + 4 <= u0 + uw; u++) next: for (let v = v0; v + 9 <= v0 + vw; v++) {
      for (let q = 0; q < 9; q++) for (let p = 0; p < 4; p++) if (!ok(cellUV(ax, u + p, v + q))) continue next;
      let k = R() * 0.5; for (let q = 0; q < 9; q++) { if (u === 0 || own[cellUV(ax, u - 1, v + q)] !== b.id) k++; if (own[cellUV(ax, u + 4, v + q)] !== b.id) k++; } for (let p = 0; p < 4; p++) { if (v === 0 || own[cellUV(ax, u + p, v - 1)] !== b.id) k++; if (own[cellUV(ax, u + p, v + 9)] !== b.id) k++; }
      cand.push({ ax, u, v: v + 2, k, x: ax ? v + 4.5 : u + 2, z: ax ? u + 2 : v + 4.5 });
    } }
  cand.sort((p, q) => q.k - p.k); let tries = 0;
  for (const c of cand) {
    if (b.shafts.length >= want || tries > 40) break; if (b.shafts.some(s => Math.hypot(s.x - c.x, s.z - c.z) < 30)) continue; tries++;
    const open = new Set(b.cells); for (const s of [...b.shafts, c]) for (let q = 0; q < 5; q++) for (let p = 0; p < 4; p++) open.delete(cellUV(s.ax, s.u + p, s.v + q));
    const total = open.size, q = [cellIn(b.doors[0].r, b.doors[0].a)]; open.delete(q[0]); for (let k = 0; k < q.length; k++) for (const j of near4(q[k])) if (open.delete(j)) q.push(j);
    if (q.length < total * 0.9 || open.has(cellUV(c.ax, c.u, c.v - 1)) || open.has(cellUV(c.ax, c.u, c.v + 5))) continue;
    b.shafts.push(c);
  }
}
const lane = (s, k) => s.u + (k & 1 ? 2 : 0);

const D = detailer({ HK, H, C, put, outQ, topQ, sideQ, sideBox, along, signArt, signQuad, FACE, M4, cyl, box: (w, h, d) => new THREE.BoxGeometry(w, h, d), names: NAMES, neon: NEON, bid: () => curBid, get B() { return B; }, cloth: [[0xa83a34, 0xd8cfbc], [0x2f6a5a, 0xd8cfbc], [0x35506e, 0xc9c4b4], [0x8a6a2a, 0xb8a888], [0x55585a, 0x6d7072]] });
const LM = landmarks({ HK, N, H, C, M4, cyl, MAP, ROADS, buildings, doors, lamps, fires, steam, put, sideBox, along, cellOut, FACE, rdist, reserved, addMove, shot, blockOut, walk, id, own, buildingAt, onRoad, isPed, samples, prop, at, patch, cutData, cover, covers, stay, spawn, board: (...a) => board(...a), car: (...a) => car(...a), clear: (...a) => clear(...a), get JUNC() { return JUNC; }, get B() { return B; }, get bid() { return curBid; }, set bid(v) { curBid = v; } });
export const tick = (...a) => LM.tick(...a);
function facade(b, T) { // T: one tier {cells, runs, from, to, bid, main}
  curBid = T.bid; const style = T.main ? b.style : b.style.up || b.style, oc = C(style.col), oc0 = C(style.base ?? style.col, 0.84), tr = C(style.trim), top = Math.min(T.to, CAP), look = lookOf(b, HK, T.main);
  if (look === 'tong' && top > 2) for (const r of T.runs) if (!r.nb && r.a1 - r.a0 > 2 && roomy(r)) r.out = 0.6; // old tenements stand out over the pavement from the first floor up
  for (const r of T.runs) {
    const len = r.a1 - r.a0, q = sideBox(r, r.a0, r.a1, -0.24, 0); at((q[0] + q[2]) / 2, (q[1] + q[3]) / 2); const out = B[style.mat];
    const U = D.upper(r, T.runs), other = r.nb > 0 ? buildings[r.nb - 1] : null, hid = r.nb === -1 ? top : other && other.id !== b.id ? Math.min(top, other.l) : 0, play = T.main && b.open ? b.floors : 0;
    if (hid > T.from) { outQ(out, r, r.a0, r.a1, 0.004, T.from * H, hid * H, oc0); shot(q[0], T.from * H, q[1], q[2], hid * H, q[3]); }
    if (top > Math.max(hid, play, T.from)) shot(q[0], Math.max(hid, play, T.from) * H, q[1], q[2], top * H, q[3]);
    for (let L = T.from; L < NL && L <= Math.max(play, T.from); L++) if (L < play || L === T.from) { // nav edges; doors reopen theirs below
      for (let k = r.a0; k < r.a1; k++) { const e = edge(r, k, L); e[0][e[1]] = 1; }
    }
    if (!play) addMove(T.from, ...q);
    const mid = cellOut(r, (r.a0 + r.a1) >> 1), rich = r.nb !== -1 && !!outdoors.has(mid) && (rdist[mid] < 13 || top < 5), door = (a, e) => T.main && b.doors.some(d => d.r === r && e > d.a - 0.3 && a < d.a + 2.3), fronts = [], signs = T.main && b.sign ? b.doors.filter(d => d.r === r).map(d => board(b, r, d.a + 1)) : [];
    const hang = HK && T.main && !r.nb && rich && len >= 4 && top > 2 ? D.hang(b, r, style.p, door, top) : [];
    for (let L = T.from; L < top; L++) {
      const y = L * H, inside = L < play, party = L < hid, ds = L === 0 && T.main ? b.doors.filter(d => d.r === r) : [], shopF = L === 0 && T.main && b.ground !== 'home' && b.open, F = L ? U : r, jut = F === r ? 0 : r.out; if (party && !inside) continue;
      const type = []; for (let i = 0; i < len; i++) type.push(!party && i > 0 && i < len - 1 && (i % style.p) !== 0 ? 'W' : 'S');
      for (const d of ds) for (let i = d.a - r.a0 - 1; i <= d.a - r.a0 + 2; i++) type[i] = i === d.a - r.a0 || i === d.a - r.a0 + 1 ? 'D' : 'S';
      for (let i = 0; i < len;) {
        let j = i; while (j < len && type[j] === type[i] && (type[i] === 'S' || j - i < 2)) j++;
        const t = type[i], a = r.a0 + i, e = r.a0 + j, sill = t === 'S' ? H : t === 'D' ? 0 : shopF ? 0.45 : style.sill, head = t === 'D' ? 2.4 : 2.45, col = L ? oc : oc0;
        let y0_ = 0; const wall = (y0, y1) => { if (!party) outQ(out, r, a, e, 0.004, y0, y1, col); if (jut) outQ(out, F, i ? a : F.a0, j < len ? e : F.a1, 0, y0, y1, col); if (inside) { const w = sideBox(r, a, e, -0.24, 0); shot(w[0], y0, w[1], w[2], y1, w[3]); if (!y0_) { y0_ = 1; later(() => topQ(B.prop, w, y + 0.086, C(0x5a5750))); } later(() => inQ(B.plaster, r, a, e, -0.24, y0, y1, wallCol(b, L, cellIn(r, a)))); } };
        if (sill > 0) wall(y, y + sill); if (t !== 'S') { wall(y + head, y + H); sideQ(out, r, a, 1, -0.24, jut, y + sill, y + head, oc0); sideQ(out, r, e, -1, -0.24, jut, y + sill, y + head, oc0); if (jut) topQ(B.concrete, sideBox(r, a, e, -0.24, jut), y + sill - 0.004, tr); }
        if (inside && t !== 'D') addMove(L, ...sideBox(r, a, e, -0.24, 0));
        if (t === 'W') {
          const shop = shopF && shopRow(b), stack = hash(b.id * 31 + r.c, a - i % style.p, 9), flat = hang.some(s => Math.abs(s - (a + e) / 2) < 2.3), over = L === 1 && signs.some(k => a < k.c + k.w / 2 + 0.5 && e > k.c - k.w / 2 - 0.5); if (shop) fronts.push([a, e]); // bays and balconies repeat in columns
          D.window(b, F, a, e, y, L, sill, head, { look, st: style, i, pair: type[i + 3] === 'W' && i + 3 < len, shop, open: inside, rich, out, col: oc, top: top * H, floors: top, sign: over, flat, bay: !over && !flat && e - a > 1.5 && stack < (HK ? look === 'bay' ? 0.6 : 0.24 : look === 'tower' ? 0.68 : 0.5) });
        }
        if (t === 'D') {
          stay(() => { for (const k of [a, e - 0.09]) put(B.metal, sideBox(r, k, k + 0.09, -0.27, 0.05), y, y + head, tr); put(B.metal, sideBox(r, a, e, -0.27, 0.05), y + head - 0.1, y + head, tr); });
          const w = sideBox(r, a, e, -0.24, 0), d = { b, planks: 0, hp: 0, edges: [], a: [], bCells: [], meshes: [], level: 0, x: (w[0] + w[2]) / 2, z: (w[1] + w[3]) / 2, alongX: along(r) };
          for (let k = a; k < e; k++) { const g = edge(r, k, 0); g[0][g[1]] = 0; d.edges.push(g); d.a.push(cellIn(r, k)); d.bCells.push(cellOut(r, k)); } addMove(0, ...w, d); doors.push(d);
          entrance(b, r, a, e);
        }
        i = j;
      }
    }
    if (r.nb !== -1) { const w = { look, st: style, r, runs: T.runs, out, col: oc, tr, rich, main: T.main, hid, door }; if (r.out) { D.wall(b, r, { ...w, from: 0, top: 1 }); D.jut(out, r, U, top, oc0, tr); } D.wall(b, U, { ...w, from: r.out ? 1 : T.from, top, cap: true }); }
    const ty = top * H, low = !other || other.l < top || other.id === b.id; // parapet
    if (low) { put(out, sideBox(r, r.a0, r.a1, -0.24, 0), ty, ty + 0.85, oc); put(B.concrete, sideBox(r, r.a0 - 0.08, r.a1 + 0.08, -0.32, 0.08), ty + 0.85, ty + 0.97, tr); }
    if (T.main && b.roof) { addMove(b.floors, ...q); for (let k = r.a0; k < r.a1; k++) { const e = edge(r, k, b.floors); e[0][e[1]] = 1; } }
    for (const a of hang) LM.sign(r, a, b);
    if (fronts.length) D.shops(b, r, fronts, door, rdist[mid] < 9, signs);
  }
  // roof
  const hole = new Set(); if (T.main && b.roof) for (const s of b.shafts) for (let q = 0; q < 5; q++) for (let p = 0; p < 2; p++) hole.add(cellUV(s.ax, lane(s, b.floors - 1) + p, s.v + q));
  const under = new Set(T.main ? b.towers.filter(t => Math.min(t.l, CAP) > top).flatMap(t => t.cells) : []), rc = C(HK ? 0x7d8078 : 0x73777a);
  for (const [x0, z0, x1, z1] of rects(T.cells.filter(i => !hole.has(i) && !under.has(i)))) { at((x0 + x1) / 2, (z0 + z1) / 2); B.roof.box(x0, top * H - 0.1, z0, x1, top * H, z1, rc); if (!(T.main && b.roof)) D.roof([[x0, z0, x1, z1]], top * H, D.Q); }
  curBid = 0;
}
const shopRow = b => b.ground === 'shop' || b.ground === 'diner';
const roomy = r => { const d = { s: N, n: -N, e: 1, w: -1 }[r.s]; for (let a = r.a0; a < r.a1; a++) for (let k = 0; k < 3; k++) if (!outdoors.has(cellOut(r, a) + k * d)) return false; return rdist[cellOut(r, (r.a0 + r.a1) >> 1)] < 13; }; // a street at least 3 m wide in front
const mark = (...o) => D.mark(...o); // D is something else inside groundPlane
const board = (b, r, m) => { const s = signArt(b.sign, b.neon, false), h = b.area > 900 ? 1.15 : 0.74, w = Math.min(r.a1 - r.a0 - 0.4, s.ratio * h); return { s, h, w, c: Math.min(r.a1 - w / 2 - 0.2, Math.max(r.a0 + w / 2 + 0.2, m)) }; }; // the sign over a door
function entrance(b, r, a, e) {
  const n = b.neon, m = (a + e) / 2; D.canopy(b, r, a, e);
  if (!b.sign) return; const { s, h, w, c } = board(b, r, m), y = 2.72 + h / 2, u = r.out || 0, k = sideBox(r, c - w / 2, c + w / 2, u + 0.02, u + 0.17), f = sideBox(r, c, c, u + 0.2, u + 0.2);
  if (!b.station) { put(B.metal, k, y - h / 2, y + h / 2, C(0x14171a)); signQuad(s, f[0], y, f[1], w, h, FACE[r.s]); }
  const o = sideBox(r, m, m, u + 1.3, u + 1.3); lamps.push({ x: o[0], y: 2.6, z: o[1], col: n, power: 14, flick: R() < 0.25 });
}
function vertSign(r, a) {
  const o = cellOut(r, Math.min(r.a1 - 1, Math.floor(a))); if (rdist[o] > 6) return; const v = Math.floor(R() * VERT.length), col = NEON[v % NEON.length], s = signArt(VERT[v], col, true), w = 1.15, h = w / s.ratio, y = 4 + R() * 2.5 + h / 2, p = sideBox(r, a, a, 0.35 + w / 2, 0.35 + w / 2), b = sideBox(r, a - 0.08, a + 0.08, 0.35, 0.35 + w);
  put(B.metal, b, y - h / 2, y + h / 2, C(0x14171a)); for (const q of [y - h * 0.3, y + h * 0.3]) put(B.metal, sideBox(r, a - 0.03, a + 0.03, 0, 0.36), q, q + 0.06, C(0x333333));
  for (const d of [-1, 1]) { const ry = along(r) ? d * Math.PI / 2 : d > 0 ? 0 : Math.PI, off = 0.1 * d; signQuad(s, p[0] + (along(r) ? off : 0), y, p[1] + (along(r) ? 0 : off), w, h, ry, 1.9); }
  const l = sideBox(r, a, a, 1.2, 1.2); lamps.push({ x: l[0], y: 3.4, z: l[1], col, power: 20, flick: R() < 0.3 });
}

function plan(b) {
  b.runs = runsOf(b.cells); findDoors(b);
  const big = b.area > 2200 && !HK; b.kind = b.station ? 'station' : big ? 'mall' : b.l >= 18 || R() < 0.7 ? 'home' : 'office'; b.ground = b.station ? 'station' : big ? 'mall' : HK || R() < 0.45 ? (R() < 0.35 ? 'diner' : 'shop') : b.kind;
  const list = NAMES[b.ground]; b.neon = b.station ? 0x4fb8ff : pick(NEON); if (list) { const n = named[b.ground] = (named[b.ground] || 0) + 1; const k = big || b.station ? (n - 1) % list.length : Math.floor(R() * list.length); b.sign = list[k]; if (!b.station) b.neon = NEON[(k * 3 + list.length) % NEON.length]; }
  const brick = !HK && !big && !b.station && b.l < 8 && R() < 0.6, tall = b.l >= 18;
  b.style = { mat: brick ? 'brick' : HK ? b.id % 5 < 2 ? 'mosaic' : 'plaster' : tall || big || b.station ? 'concrete' : b.kind === 'home' && b.l < 5 ? 'wood' : R() < 0.5 ? 'plaster' : 'concrete', col: big ? 0xb9b6ac : b.station ? 0x9fb0b8 : pick(brick ? [0x9c5440, 0x8a5a48, 0xa5785e] : FAC), trim: brick ? 0xa79f92 : pick([0x50575c, 0x6a6f70, 0x8d8a80]), p: tall ? 5 : big ? 4 : 3, sill: tall && !HK ? 0.3 : 0.95, ac: HK ? 0.42 : b.l < 8 ? 0.08 : 0 }; D.style(b);
  b.runs.forEach(r => { r.b = b; }); if (!b.doors.length) { b.floors = 0; b.addr = MAP.title; return; }
  b.open = true; findShafts(b); const cap = b.l <= NL - 1 ? b.l : Math.min(NL - 1, 3 + Math.floor(R() * 4)); b.floors = b.shafts.length ? cap : 1; b.roof = b.shafts.length > 0 && b.l <= NL - 1;
  const rd = roofRoad(b); b.addr = b.sign && (big || b.station) ? b.sign : `${(1 + Math.floor(R() * 90)) * 2 + (b.id & 1)} ${rd ? rd.name : MAP.title}`;
}
const roofRoad = b => { const d = b.doors[0]; return roadOf(cellOut(d.r, d.a)); };

function building(b) {
  curBuilding = b; const top = Math.min(b.l, CAP), f = b.floors, inTower = new Set(b.towers.flatMap(t => t.cells));
  if (b.l < NL) for (const i of b.cells) if (!inTower.has(i)) floorAt[b.l * NN + i] = 1;
  for (let L = 0; L < f + (b.roof ? 1 : 0); L++) for (const i of b.cells) if (L < b.l || !inTower.has(i)) { walk[L * NN + i] = 1; floorAt[L * NN + i] = 1; }
  facade(b, { cells: b.cells, runs: b.runs, from: 0, to: b.l, bid: b.id, main: true });
  if (!b.open) return;
  const y0 = b.shafts; const hasUp = L => L + (b.roof ? 0 : 1) < f + (b.roof ? 0 : 0);
  for (const s of y0) for (let L = 0; L < f + (b.roof ? 1 : 0); L++) {
    if (L) for (let q = 0; q < 5; q++) for (let p = 0; p < 2; p++) { const i = L * NN + cellUV(s.ax, lane(s, L - 1) + p, s.v + q); walk[i] = 0; floorAt[i] = 0; }
    for (let p = 0; p < 4; p++) for (let q = L === f ? -2 : 0; q < (L === f ? 7 : 5); q++) reserved.add(L * NN + cellUV(s.ax, s.u + p, s.v + q));
  }
  for (const s of y0) for (let L = 0; L < f; L++) if (hasUp(L)) stairs(b, L, s);
  for (let L = 0; L < f; L++) {
    const hole = new Set(); if (L) for (const s of y0) for (let q = 0; q < 5; q++) for (let p = 0; p < 2; p++) hole.add(cellUV(s.ax, lane(s, L - 1) + p, s.v + q));
    layout(b, L); floors(b, L, hole);
    interior(b, L);
  }
  if (b.roof) roofDeco(b); 
}

function stairs(b, k, s) {
  const { ax, v: v0 } = s, u = lane(s, k), dir = k & 1 ? -1 : 1, y = k * H, st = { k, v0, dir, ax };
  const bx = (bt, u0, y0, a, u1, y1, c, col) => ax ? bt.box(a, y0, u0, c, y1, u1, col) : bt.box(u0, y0, a, u1, y1, c, col);
  const mv = (L, u0, a, u1, c) => ax ? addMove(L, a, u0, c, u1) : addMove(L, u0, a, u1, c), ends = [u, u + 2].map(e => own[cellUV(ax, e < u + 1 ? e - 1 : e, v0 + 2)] !== b.id);
  later(() => stay(() => {
    const stepC = C(0x7d7f80), rail = C(0x2c3033);
    for (let i = 0; i < 16; i++) { const h = (i + 1) / 16 * H, va = dir > 0 ? v0 + i / 16 * 5 : v0 + 5 - (i + 1) / 16 * 5; bx(B.concrete, u + 0.08, y + Math.max(0, h - 0.42), va, u + 1.92, y + h, va + 5 / 16, stepC); bx(B.prop, u + 0.08, y + h, dir > 0 ? va : va + 5 / 16 - 0.05, u + 1.92, y + h + 0.012, dir > 0 ? va + 0.05 : va + 5 / 16, C(0xc9a23a, 0.7)); }
    [u + 0.03, u + 1.97].forEach((rx, n) => {
      const a = Math.atan2(H, 5) * dir, len = Math.hypot(5, H); if (ax) B.metal.geo(new THREE.BoxGeometry(len, 0.06, 0.05), M4(v0 + 2.5, y + H / 2 + 0.95, rx, 0, 0, a), rail); else B.metal.geo(new THREE.BoxGeometry(0.05, 0.06, len), M4(rx, y + H / 2 + 0.95, v0 + 2.5, -a), rail);
      for (let i = 0; i <= 5; i++) { const q = dir > 0 ? v0 + i : v0 + 5 - i; bx(B.metal, rx - 0.02, y + i / 5 * H, q - 0.02, rx + 0.02, y + i / 5 * H + 0.95, q + 0.02, rail); }
      if (!ends[n]) { bx(B.metal, rx - 0.025, y + H + 0.95, v0, rx + 0.025, y + H + 1, v0 + 5, rail); for (let i = 0; i <= 5; i++) bx(B.metal, rx - 0.02, y + H, v0 + i - 0.02, rx + 0.02, y + H + 0.95, v0 + i + 0.02, rail); }
    });
    const lo = dir > 0 ? v0 : v0 + 5; bx(B.metal, u, y + H + 0.95, lo - 0.025, u + 2, y + H + 1, lo + 0.025, rail); bx(B.metal, u, y + H + 0.5, lo - 0.02, u + 2, y + H + 0.53, lo + 0.02, rail);
  }));
  const low = dir > 0 ? v0 : v0 + 5, high = dir > 0 ? v0 + 5 : v0, eU = ax ? eN : eW, eV = ax ? eW : eN;
  for (const L of [k, k + 1]) {
    for (const e of [u, u + 2]) { mv(L, e - 0.04, v0, e + 0.04, v0 + 5); for (let i = 0; i < 5; i++) eU[L * NN + cellUV(ax, e, v0 + i)] = 1; }
    const e = L === k ? high : low; mv(L, u, e - 0.04, u + 2, e + 0.04); for (const p of [0, 1]) eV[L * NN + cellUV(ax, u + p, e)] = 1;
  }
  for (let i = 0; i < 5; i++) for (let p = 0; p < 2; p++) {
    const c = cellUV(ax, u + p, dir > 0 ? v0 + i : v0 + 4 - i), lo = k * NN + c, hi = lo + NN; stairRef[lo] = stairRef[hi] = st; walk[lo] = i <= 2 ? 1 : 0; walk[hi] = i >= 3 ? 1 : 0;
    if (i === 2) { const up = hi + (ax ? dir : dir * N); link[lo] = up; link[up] = lo; }
  }
}

// ---------- interiors ----------
// Per room type: floor batch and colour, wall colour.
const ROOM = {
  hall: ['tile', 0x8f8d86, 0xa9a595], living: ['wood', 0x8a6a4c, 0xb3a78c], studio: ['wood', 0x86684c, 0xaea48e], bedroom: ['wood', 0x74583f, 0x96a0a6], kitchen: ['tile', 0xb9b19c, 0xb6b59e], bath: ['tile', 0xa9bcc0, 0xa8bcbc], cook: ['tile', 0xa8a69c, 0xb9bab4],
  office: ['plaster', 0x4f5a66, 0xa9b0b4], manager: ['wood', 0x5f4a38, 0x8f9a94], meeting: ['plaster', 0x5b5148, 0xa3aab0], break: ['tile', 0xb0a48e, 0xb7ab8a], storage: ['concrete', 0x8a8880, 0x9a988f],
  shop: ['tile', 0xc4c6be, 0xb8bbb0], grocery: ['tile', 0xc9cac0, 0xb8bbb0], pharmacy: ['tile', 0xcdd4d2, 0xb6c6c4], clothes: ['wood', 0x9a7f62, 0xbdb4a6], electronics: ['plaster', 0x44484f, 0x9aa3b2], diner: ['tile', 0xb06a5c, 0xc2a07c], station: ['concrete', 0x9aa0a4, 0xaab4bb], mall: ['tile', 0xd2cdbf, 0xc3c4be], stair: ['concrete', 0x8c8f8e, 0x9b9d98],
};
const roomAt = (b, L, i) => { const p = b.plans?.[L]; if (!p) return null; const k = p.at.get(i); return k === undefined ? 'stair' : k === 0 && p.kind === 'mall' ? 'mall' : p.rooms[k].type; };
const wallCol = (b, L, i, m = 1) => C(ROOM[roomAt(b, L, i)]?.[2] ?? INNER[kindAt(b, L)], m);
const UNIT = { home: HK ? 46 : 68, office: 95, mall: 120 };
const landingOf = (s, L) => { const o = []; for (let q = 0; q < 2; q++) for (let p = 0; p < 4; p++) o.push(cellUV(s.ax, s.u + p, L & 1 ? s.v + 5 + q : s.v - 2 + q)); return o; };
function layout(b, L) {
  let kind = kindAt(b, L); if (b.area > 700 && (kind === 'shop' || kind === 'diner')) kind = 'mall';
  const stair = new Set(), landing = b.shafts.flatMap(s => landingOf(s, L)); for (const s of b.shafts) for (let q = 0; q < 5; q++) for (let p = 0; p < 4; p++) stair.add(cellUV(s.ax, s.u + p, s.v + q));
  const p = floorPlan({ cells: b.cells, stair, landing, entries: L ? [] : b.doors.map(d => [cellIn(d.r, d.a), cellIn(d.r, d.a + 1)]), kind, R, unit: UNIT[kind] || 80 });
  p.kind = kind; p.stair = stair; p.land = new Set(landing); (b.plans ??= [])[L] = p;
  for (const i of landing) reserved.add(L * NN + i);
  // walls
  const code = i => own[i] !== b.id ? -2 : stair.has(i) ? -1 : p.at.get(i), gate = new Map(); for (const o of p.open) for (let k = o.a0; k < o.a1; k++) gate.set(o.ax * 1e8 + o.f * 1000 + k, o);
  const es = []; for (const i of b.cells) for (const ax of [1, 0]) { const x = i % N, z = i / N | 0; if (ax ? !z : !x) continue; const j = i - (ax ? N : 1), A = code(j), B = code(i); if (A === B || A === -2 || A < 0 && p.land.has(i) || B < 0 && p.land.has(j)) continue; es.push([ax, ax ? z : x, ax ? x : z, A, B, gate.get(ax * 1e8 + (ax ? z : x) * 1000 + (ax ? x : z)), j, i]); }
  es.sort((q, r) => q[0] - r[0] || q[1] - r[1] || q[2] - r[2]); p.walls = []; const lines = new Map(); for (const q of es) { const k = q[0] * 1e4 + q[1]; if (!lines.has(k)) lines.set(k, new Set()); lines.get(k).add(q[2]); }
  for (let k = 0; k < es.length;) { let j = k + 1; const e = es[k]; while (j < es.length && es[j][0] === e[0] && es[j][1] === e[1] && es[j][2] === es[j - 1][2] + 1 && es[j][3] === e[3] && es[j][4] === e[4] && es[j][5] === e[5]) j++; p.walls.push([e[0], e[1], e[2], es[j - 1][2] + 1, e[3], e[4]]); wallRun(b, L, p, e, e[2], es[j - 1][2] + 1, lines.get(e[0] * 1e4 + e[1])); k = j; }
}
function wallRun(b, L, p, [ax, f, , A, Z, gate, ca, cb], s, e, line) { // line: where this wall goes on beyond s and e
  const y = L * H, T = 0.07, colA = wallCol(b, L, ca, 0.95), colB = wallCol(b, L, cb, 0.95), front = p.kind === 'mall' && (A === 0 || Z === 0) && A >= 0 && Z >= 0, box = (bt, a0, a1, o0, o1, y0, y1, c) => ax ? bt.box(a0, y + y0, f + o0, a1, y + y1, f + o1, c) : bt.box(f + o0, y + y0, a0, f + o1, y + y1, a1, c), R4 = ax ? [s, f - T, e, f + T] : [f - T, s, f + T, e];
  const part = (y0, y1) => { // two skins, hollow between them, so a wall that is cut open is black inside
    const end = k => line.has(k) ? 0 : [0, 1].every(o => own[ax ? (f - o) * N + k : k * N + f - o] !== b.id) ? -0.2 : T, a = s - end(s - 1), c = e + end(e); fq(B.plaster, ax ? 'n' : 'w', f - T, a, c, y + y0, y + y1, colA); fq(B.plaster, ax ? 's' : 'e', f + T, a, c, y + y0, y + y1, colB); }, trim = C(0x4c4a46), wood = C(0x5d4430);
  if (gate) {
    const h = front ? 2.6 : 2.15; later(() => { part(h, H - 0.2); stay(() => { for (const k of [s, e - 0.06]) box(front ? B.metal : B.wood, k, k + 0.06, -0.1, 0.1, 0, h, front ? trim : wood); box(front ? B.metal : B.wood, s, e, -0.1, 0.1, h - 0.06, h, front ? trim : wood); }); });
    shot(R4[0], y + h, R4[1], R4[2], y + H - 0.2, R4[3]);
    for (let k = s; k < e; k++) { reserved.add(ax ? id(L, k, f) : id(L, f, k)); reserved.add(ax ? id(L, k, f - 1) : id(L, f - 1, k)); }
    if (e - s === 1 && !front) { const side = gate.a === Z ? 1 : -1, o0 = side > 0 ? 0.08 : -0.98, a = hash(s, f, L) < 0.5 ? s + 0.06 : e - 0.11; later(() => { if (R() < 0.75) stay(() => { box(B.prop, a, a + 0.05, o0, o0 + 0.9, 0.02, 2.08, C(pick([0x7a5a3e, 0x8d8a80, 0x5e6a66]))); const n = side > 0 ? 0.86 : -0.9; box(B.metal, a - 0.05, a + 0.1, n, n + 0.05, 1, 1.05, C(0xb0a890)); }); }); }
    if (front) { const shop = p.rooms[A === 0 ? Z : A], names = NAMES[shop.type === 'diner' ? 'diner' : 'shop'], n = Math.floor(R() * names.length), side = A === 0 ? -1 : 1, sg = signArt(names[n], NEON[n % NEON.length], false), h1 = 0.5, sw = Math.min(e - s + 1.5, sg.ratio * h1), m = (s + e) / 2; later(() => signQuad(sg, ax ? m : f + side * 0.12, y + 2.8, ax ? f + side * 0.12 : m, sw, h1, ax ? (side > 0 ? 0 : Math.PI) : side * Math.PI / 2, 1.6)); }
    return;
  }
  addMove(L, ...R4); shot(R4[0], y, R4[1], R4[2], y + H - 0.2, R4[3]); for (let k = s; k < e; k++) if (ax) eN[id(L, k, f)] = 1; else eW[id(L, f, k)] = 1;
  later(() => {
    if (front) { part(0, 0.35); part(2.6, H - 0.2); box(B.glass, s, e, -0.02, 0.02, 0.35, 2.6, C(0x3a4a55, 0.5)); for (let k = s; k <= e; k += 2) box(B.metal, Math.min(k, e - 0.06), Math.min(k, e - 0.06) + 0.06, -0.06, 0.06, 0.35, 2.6, trim); }
    else { part(0, H - 0.2); box(B.prop, s, e, -T - 0.015, T + 0.015, 0, 0.085, C(0x6a665e)); }
  });
}
function floors(b, L, hole) {
  const p = b.plans[L], y = L * H, lay = (cells, t, tint = 1) => { const [m, , ] = ROOM[t], c = C(ROOM[t][1], tint); for (const [x0, z0, x1, z1] of rects(cells.filter(i => !hole.has(i)))) B[m].box(x0, y - (L ? 0.2 : 0.05), z0, x1, y + (L ? 0 : 0.03), z1, c); };
  later(() => { p.rooms.forEach((r, k) => lay(r.cells, !k && p.kind === 'mall' ? 'mall' : r.type, 0.9 + hash(k, b.id, 3) * 0.2)); lay([...p.stair], 'stair'); });
}
// True if the walkable cells around a footprint stay connected to each other once it is filled.
function keepsOpen(L, x, z, w, d) {
  const inside = (a, c) => a >= x && a < x + w && c >= z && c < z + d, spread = (from, through) => {
    const seen = new Set(from), q = [...from];
    while (q.length) { const i = q.pop(), a = i % N, c = i / N | 0; for (const [e, g, wall] of [[a - 1, c, eW[id(L, a, c)]], [a + 1, c, eW[id(L, a + 1, c)]], [a, c - 1, eN[id(L, a, c)]], [a, c + 1, eN[id(L, a, c + 1)]]]) { const j = g * N + e; if (wall || seen.has(j) || e < Math.max(0, x - 1) || g < Math.max(0, z - 1) || e > Math.min(N - 1, x + w) || g > Math.min(N - 1, z + d) || !walk[L * NN + j] || !through && inside(e, g)) continue; seen.add(j); q.push(j); } }
    return seen;
  };
  const ring = [...spread([z * N + x], true)].filter(i => !inside(i % N, i / N | 0)); return ring.length > 0 && spread([ring[0]], false).size === ring.length;
}
function free(L, x, z, w, d) { for (let a = x; a < x + w; a++) for (let c = z; c < z + d; c++) { const i = id(L, a, c); if (!walk[i] || reserved.has(i)) return false; } return keepsOpen(L, x, z, w, d); }
// Everything worth searching keeps a free cell beside it, with no wall between. `needs`: those cells for each piece of this storey.
let needs = [];
function beside(L, x, z, w, d) { const o = []; for (let a = x; a < x + w; a++) { if (z && !eN[id(L, a, z)]) o.push((z - 1) * N + a); if (z + d < N && !eN[id(L, a, z + d)]) o.push((z + d) * N + a); } for (let c = z; c < z + d; c++) { if (x && !eW[id(L, x, c)]) o.push(c * N + x - 1); if (x + w < N && !eW[id(L, x + w, c)]) o.push(c * N + x + w); } return o; }
function handy(L, kind, x, z, w, d) { const ok = q => q.some(i => { const a = i % N, c = i / N | 0; return walk[L * NN + i] && !(a >= x && a < x + w && c >= z && c < z + d); }), own_ = SEARCH[kind] && beside(L, x, z, w, d); if (!needs.every(ok) || own_ && !ok(own_)) return false; if (own_) needs.push(own_); return true; }
// Edges inside a footprint must be open, or furniture would straddle a partition.
function whole(L, x, z, w, d) { for (let a = x; a < x + w; a++) for (let c = z; c < z + d; c++) { if (a > x && eW[id(L, a, c)]) return false; if (c > z && eN[id(L, a, c)]) return false; } return true; }

const TALL = { bed: 0.65, shelf: 2, fridge: 1.9, counter: 1.05, boxes: 1.3, locker: 1.9, plant: 1.1, stove: 0.95, cabinet: 0.95, tv: 1.1, bin: 0.9, suitcase: 0.6, drums: 0.95, gondola: 1.5, rack: 1.5, display: 0.95, toilet: 0.8, basin: 0.9, tub: 0.6, wardrobe: 2.05, lowtable: 0.45, longtable: 0.78, sink: 0.95, bench: 0.5, planter: 1.1 }, SEARCH = { gondola: 1, rack: 1, display: 1, basin: 1, wardrobe: 1, sink: 1, bed: 1, sofa: 1, shelf: 1, fridge: 1, desk: 1, locker: 1, cabinet: 1, boxes: 1, counter: 1, stove: 1, bin: 1, suitcase: 1, gurney: 1 };
const GOODS = [0xb8473a, 0xd0a03a, 0x4a7f9c, 0x5f8f52, 0xc9c3b2, 0x7d4f86, 0x2f5a7a, 0xd8d4c6];
function furniture(L, kind, x, z, w, d, r, place = 'home', bld = null) {
  // Local frame: centre of the footprint, back towards -z, rotated by r quarter turns.
  const y = L * H, cx = x + w / 2, cz = z + d / 2, W = r & 1 ? d : w, D = r & 1 ? w : d, rot = (lx, lz) => r === 1 ? [lz, -lx] : r === 2 ? [-lx, -lz] : r === 3 ? [-lz, lx] : [lx, lz], ry = r * Math.PI / 2;
  let shift = 0; const b = (lx, ly, lz, sx, sy, sz, col, batch = B.prop, soft) => { const [px, pz] = rot(lx, lz + shift); batch.soft(cx + px, y + ly + sy / 2, cz + pz, r & 1 ? sz : sx, sy, r & 1 ? sx : sz, col, soft); };
  const c = (lx, ly, lz, ra, h, col, batch = B.prop) => { const [px, pz] = rot(lx, lz + shift); batch.geo(cyl(ra, ra, h, 12), M4(cx + px, y + ly + h / 2, cz + pz), col); };
  const m = (name, o, lx, ly, lz, turn = 0, tint) => { const [px, pz] = rot(lx, lz + shift); prop(name, o, cx + px, y + ly, cz + pz, ry + turn, tint); };
  const h = TALL[kind] ?? 0.9;
  later(() => { inLevel(L); const bid0 = curBid; curBid += 0.25; const wood = C(pick([0x6b4a30, 0x7d5a3c, 0x4d3a2c])), steel = C(0x737a7e);
  if (kind === 'bed') {
    if (R() < 0.35) { m('vintage_day_bed', { fit: [0, 1.9] }, 0, 0, -0.45); m('painted_wooden_nightstand', { fit: [1, 0.6] }, -0.6, 0, 0.55); m('desk_lamp_arm_01', { fit: [1, 0.5] }, -0.6, 0.6, 0.55, 1); } else {
      const q = C(pick([0x5b6f8a, 0x8a5b5b, 0x6d7a5e, 0x9a927f, 0x3f5562])); for (const a of [-1, 1]) for (const e of [-1, 1]) b(a * (W / 2 - 0.2), 0, e * (D / 2 - 0.16), 0.08, 0.3, 0.08, wood, B.wood); b(0, 0.14, 0, W - 0.3, 0.18, D - 0.2, wood, B.wood); b(0, 0.32, 0, W - 0.36, 0.24, D - 0.26, C(0xc4bfb2), B.prop, 0.07); b(0, 0.42, 0.3, W - 0.28, 0.2, D - 0.75, q, B.prop, 0.08); b(0, 0.6, -0.27, W - 0.27, 0.05, 0.34, C(0xd9d4c8), B.prop, 0.025); b(0, 0, -D / 2 + 0.12, W - 0.2, 1.05, 0.09, wood, B.wood, 0.03); b(0, 0, D / 2 - 0.1, W - 0.24, 0.5, 0.07, wood, B.wood, 0.03);
      for (const s of [-0.41, 0.41]) b(s, 0.54, -D / 2 + 0.43, 0.64, 0.17, 0.42, C(0xe2ddd2), B.prop, 0.085); if (R() < 0.4) b(0.3, 0.63, 0.5, 0.4, 0.06, 0.3, C(pick(GOODS)), B.prop, 0.02); }
  }
  if (kind === 'sofa') { const k = pick(place === 'home' ? ['Sofa_01', 'sofa_02', 'painted_wooden_sofa', 'cloth'] : ['sofa_02', 'cloth', 'cloth']); if (k !== 'cloth') m(k, { fit: [0, W - 0.12] }, 0, 0, -0.04); else { const q = C(pick([0x7a4038, 0x40566b, 0x5d6146, 0x6a5a4a])); b(0, 0.1, 0, W - 0.1, 0.3, 0.86, q, B.prop, 0.05); b(0, 0.36, -0.31, W - 0.12, 0.5, 0.24, q, B.prop, 0.09); for (const s of [-1, 1]) b(s * (W / 2 - 0.16), 0.3, 0, 0.23, 0.34, 0.88, q, B.prop, 0.08); for (const s of [-1, 1]) { b(s * 0.38, 0.38, 0.1, 0.74, 0.18, 0.62, C(0x9a8f7e), B.prop, 0.07); b(s * 0.38, 0.5, -0.17, 0.7, 0.4, 0.16, C(0x9a8f7e), B.prop, 0.07); } } }
  if (kind === 'armchair') m('ArmChair_01', { fit: [1, 0.95] }, 0, 0, 0);
  if (kind === 'shelf') {
    const small = W < 2.5 && R() < 0.5, n = 4; if (small) m('worn_metal_rack', { fit: [1, 1.9] }, -0.45, 0, -0.1), m(R() < 0.5 ? 'worn_metal_rack' : 'steel_frame_shelves_01', { fit: [1, 1.85] }, 0.45, 0, -0.1);
    else { b(0, 0, -0.3, W - 0.05, 2, 0.03, steel, B.metal); for (const s of [-1, 1]) for (const q of [-0.27, 0.27]) b(s * (W / 2 - 0.05), 0, q, 0.045, 2, 0.045, steel, B.metal); for (let i = 0; i < n; i++) { b(0, 0.13 + i * 0.5, 0, W - 0.1, 0.04, 0.58, steel, B.metal, 0.008); b(0, 0.12 + i * 0.5, 0.295, W - 0.1, 0.055, 0.012, C(i % 2 ? 0xd8c24a : 0xe4e0d4), B.prop, 0.003); } }
    for (let i = 0; i < n; i++) for (let k = -W / 2 + 0.16; k < W / 2 - 0.2;) { const g = 0.1 + R() * 0.08, Y = small ? 0.12 + i * 0.55 : 0.17 + i * 0.5; if (R() < 0.4) { k += g * 1.6; continue; } const co = C(pick(GOODS)), cnt = 1 + Math.floor(R() * 3), hh = 0.12 + R() * 0.2, tin = R() < 0.35; for (let q = 0; q < cnt && k < W / 2 - 0.18; q++) { if (tin) c(k + 0.05, Y, 0.12 + R() * 0.03, 0.045, 0.12, co, B.metal), c(k + 0.05, Y, -0.05, 0.045, 0.12, co, B.metal); else b(k + g / 2, Y, 0.06 + R() * 0.03, g * 0.92, hh, 0.2 + R() * 0.12, co, B.prop, 0.008); k += tin ? 0.1 : g; } k += 0.03; }
  }
  if (kind === 'desk') {
    if (D > 1) { m('plastic_monobloc_chair_01', { fit: [1, 0.82] }, (R() - 0.5) * 0.4, 0, 0.42, Math.PI + (R() - 0.5)); shift = -0.45; }
    if (R() < 0.75) m('metal_office_desk', { fit: [0, W - 0.12] }, 0, 0, 0); else { b(0, 0.72, 0, W - 0.1, 0.05, 0.84, wood, B.wood, 0.012); for (const s of [-1, 1]) b(s * (W / 2 - 0.25), 0, 0, 0.36, 0.72, 0.7, C(0x5a5f63), B.metal); } const q = 0.77;
    if (R() < 0.4) m('classic_laptop', { fit: [0, 0.4] }, -0.15, q, 0.05, (R() - 0.5) * 0.4); else { b(-0.2, q, -0.2, 0.22, 0.02, 0.18, C(0x1a1c1e), B.metal); b(-0.2, q, -0.2, 0.05, 0.16, 0.04, C(0x1a1c1e), B.metal); b(-0.2, q + 0.11, -0.17, 0.62, 0.37, 0.035, C(0x15171a), B.prop, 0.012); if (R() < 0.3) b(-0.2, q + 0.135, -0.15, 0.57, 0.31, 0.004, C(0x54b4ff, 1.1), B.emit, 0); b(-0.2, q, 0.12, 0.44, 0.022, 0.15, C(0x2a2c2f)); b(0.12, q, 0.13, 0.06, 0.025, 0.1, C(0x2a2c2f), B.prop, 0.01); }
    if (R() < 0.5) m('desk_lamp_arm_01', { fit: [1, 0.55] }, 0.62, q, -0.2, 2.4); b(0.45, q, 0.12, 0.22, 0.03 + R() * 0.05, 0.3, C(0xd8d4c6), B.prop, 0.004); c(0.25, q, -0.12, 0.035, 0.09, C(pick(GOODS)));
  }
  if (kind === 'table') { const k = R(); if (k < 0.3) m('outdoor_table_chair_set_01', { fit: 1.75 }, 0, 0, 0, R() < 0.5 ? 0 : Math.PI / 2); else { m('painted_wooden_table', { fit: [0, 1.5] }, 0, 0, 0); const ch = k < 0.65 ? ['plastic_monobloc_chair_01', { fit: [1, 0.8] }] : ['metal_stool_02', { fit: [1, 0.55] }]; for (const [a, t] of [[-0.45, Math.PI], [0.4, Math.PI]]) m(...ch, a, 0, 0.72, t + (R() - 0.5) * 0.5); for (const a of [-0.4, 0.45]) m(...ch, a, 0, -0.72, (R() - 0.5) * 0.5); c(0.2, 0.66, 0.08, 0.1, 0.02, C(0xe5e0d2)); c(-0.25, 0.66, -0.06, 0.035, 0.14, C(pick(GOODS))); } }
  if (kind === 'fridge') { const q = C(pick([0xc2c6c5, 0xb8c4c0, 0xd2cdbd])); b(0, 0.05, -0.05, 0.84, 1.8, 0.7, q, B.metal, 0.04); b(0, 0.08, 0.32, 0.82, 1.16, 0.07, q, B.metal, 0.03); b(0, 1.27, 0.32, 0.82, 0.55, 0.07, q, B.metal, 0.03); for (const [a, e] of [[0.55, 0.5], [1.32, 0.3]]) b(0.33, a, 0.385, 0.035, e, 0.04, steel, B.metal, 0.012); b(-0.15, 1.5, 0.36, 0.12, 0.15, 0.005, C(0xd8c24a), B.prop, 0); b(0.02, 1.42, 0.36, 0.1, 0.1, 0.005, C(0xe4e0d4), B.prop, 0); if (R() < 0.3) m('vintage_microwave', { fit: [0, 0.55] }, 0, 1.85, -0.05); }
  if (kind === 'counter') { const q = C(pick([0x7f8a86, 0x6a4a34, 0x8a8070])); b(0, 0.08, 0, W - 0.04, 0.88, 0.7, q, B.prop, 0.02); b(0, 0, 0.02, W - 0.1, 0.1, 0.6, C(0x202224)); for (let i = 0; i < W * 2; i++) b(-W / 2 + 0.27 + i * 0.5, 0.18, 0.355, 0.44, 0.66, 0.012, q, B.prop, 0.008); b(0, 0.96, 0, W, 0.06, 0.84, C(0x33373a), B.prop, 0.015); m('CashRegister_01', { fit: [0, 0.46] }, W > 2.5 ? 0.6 : 0.2, 1.02, 0, Math.PI + (R() - 0.5) * 0.3); if (W > 2.5) { b(-0.7, 1.02, 0.05, 0.3, 0.24, 0.24, C(pick(GOODS))); for (let i = 0; i < 4; i++) c(-1.05 + i * 0.09, 1.02, 0.1, 0.035, 0.13, C(pick(GOODS))); } }
  if (kind === 'gurney') { b(0, 0.55, 0, 0.8, 0.14, D - 0.2, C(0xb9cbc8)); b(0, 0.69, -D / 2 + 0.4, 0.66, 0.1, 0.4, C(0xe6e6e0)); for (const s of [-1, 1]) b(s * 0.38, 0.05, 0, 0.04, 0.6, D - 0.4, steel, B.metal); }
  if (kind === 'boxes') { const n = W * D > 2.5 ? 6 : 3; for (let i = 0; i < n; i++) { const s = 0.5 + R() * 0.3, a = (i % 3 - 1) * (W - 0.9) * 0.5, e = D < 1.5 ? 0 : ((i / 3 | 0) - 0.5) * (D - 0.9), k = R(); if (k < 0.6) m('cardboard_box_01', { fit: Math.round(s * 10) / 10 }, a, 0, e, (R() - 0.5) * 0.8); else if (k < 0.8) m('wooden_crate_01', { fit: 0.75 }, a, 0, e, (R() - 0.5) * 0.4); else m('plastic_crate_02', { fit: 0.55 }, a, 0, e, R()); if (R() < 0.45) m('cardboard_box_01', { fit: 0.4 }, a + 0.05, 0.42, e, R() * 6); } }
  if (kind === 'locker') { const q = C(pick([0x4f6675, 0x5d6a58, 0x7a5148])); for (let k = 0; k < W * 2; k++) { const a = -W / 2 + 0.25 + k * 0.5, open = R() < 0.18; b(a, 0.06, -0.22, 0.48, 1.84, 0.46, q, B.metal, 0.012); b(a, 0, -0.22, 0.46, 0.08, 0.4, C(0x22282a), B.metal); if (open) { b(a, 0.1, 0.02, 0.42, 1.74, 0.01, C(0x15191b)); b(a - 0.22, 0.1, 0.18, 0.02, 1.74, 0.36, q, B.metal); } else { b(a, 0.1, 0.02, 0.44, 1.74, 0.022, q, B.metal, 0.008); for (let i = 0; i < 4; i++) { b(a, 1.52 + i * 0.06, 0.034, 0.26, 0.018, 0.008, C(0x1d2529)); b(a, 0.24 + i * 0.06, 0.034, 0.26, 0.018, 0.008, C(0x1d2529)); } b(a + 0.15, 0.92, 0.04, 0.03, 0.12, 0.02, steel, B.metal); } } }
  if (kind === 'plant') m('potted_plant_04', { fit: [1, 0.75 + R() * 0.35] }, 0, 0, 0, R() * 6);
  if (kind === 'stove') { m('electric_stove', { fit: [1, 0.92] }, 0, 0, 0); if (R() < 0.6) m('brass_pan_01', { fit: 0.42 }, -0.1, 0.92, 0.05, R() * 6); }
  if (kind === 'cabinet') { if (R() < 0.5) m('modern_wooden_cabinet', { fit: [0, W - 0.1] }, 0, 0, -0.15); else for (const s of [-1, 1]) m('painted_wooden_cabinet', { fit: [1, 0.92] }, s * W / 4, 0, -0.1); }
  if (kind === 'tv') { m('painted_wooden_nightstand', { fit: [1, 0.55] }, 0, 0, 0); m('Television_01', { fit: [0, 0.62] }, 0, 0.55, 0); }
  if (kind === 'bin') m('metal_trash_can', { pick: /rust/, not: /lid/, fit: [1, 0.72] }, 0, 0, 0, R() * 6);
  if (kind === 'suitcase') { m('vintage_suitcase', { pick: /_01/, fit: [1, 0.52] }, -0.1, 0, 0, 0.3); m('vintage_suitcase', { pick: /_02/, fit: [1, 0.46] }, 0.12, 0, 0.26, -0.2); }
  if (kind === 'drums') m(R() < 0.5 ? 'Barrel_01' : 'Barrel_02', { fit: [1, 0.92] }, 0, 0, 0, R() * 6);
  const white = C(0xd9dcd8), chrome = C(0xaab2b5);
  if (kind === 'toilet') { b(0, 0, -0.02, 0.24, 0.36, 0.42, white, B.prop, 0.05); b(0, 0.34, 0.08, 0.38, 0.08, 0.5, white, B.prop, 0.035); b(0, 0.42, 0.08, 0.36, 0.03, 0.46, C(0xc4c8c4), B.prop, 0.012); b(0, 0.36, -0.34, 0.42, 0.42, 0.18, white, B.prop, 0.03); b(0, 0.78, -0.34, 0.07, 0.02, 0.07, chrome, B.metal); }
  if (kind === 'basin') { b(0, 0, -0.2, 0.62, 0.74, 0.42, C(0x8a9490), B.prop, 0.012); b(0, 0.74, -0.18, 0.7, 0.12, 0.5, white, B.prop, 0.03); b(0, 0.861, -0.14, 0.46, 0.004, 0.3, C(0x7d8583)); b(0, 0.86, -0.36, 0.04, 0.16, 0.04, chrome, B.metal); b(0, 1, -0.3, 0.035, 0.03, 0.14, chrome, B.metal); }
  if (kind === 'tub') { const L2 = W - 0.12; b(0, 0, 0, L2, 0.16, 0.8, white, B.prop, 0.03); for (const q of [-0.36, 0.36]) b(0, 0.1, q, L2, 0.46, 0.09, white, B.prop, 0.035); for (const q of [-1, 1]) b(q * (L2 / 2 - 0.045), 0.1, 0, 0.09, 0.46, 0.8, white, B.prop, 0.035); b(-L2 / 2 + 0.1, 0.56, 0, 0.05, 0.12, 0.05, chrome, B.metal); b(0.3, 0.17, 0, 0.6, 0.02, 0.3, C(0x7a4a3c, 0.8)); }
  if (kind === 'sink') { const q = C(pick([0x8f8a78, 0x6f7f7a, 0x7a5a42])); b(0, 0.08, -0.08, W - 0.04, 0.8, 0.62, q, B.prop, 0.012); b(0, 0, -0.1, W - 0.1, 0.1, 0.54, C(0x202224)); for (let i = 0; i < W * 2; i++) { const a = -W / 2 + 0.27 + i * 0.5; b(a, 0.14, 0.235, 0.44, 0.68, 0.014, q, B.prop, 0.008); b(a + 0.16, 0.62, 0.255, 0.02, 0.12, 0.02, chrome, B.metal); } b(0, 0.88, -0.06, W, 0.05, 0.72, C(0x45484a), B.prop, 0.012); b(-0.3, 0.915, -0.04, 0.6, 0.02, 0.42, chrome, B.metal, 0.008); b(-0.3, 0.936, -0.04, 0.5, 0.004, 0.32, C(0x3a3f41), B.metal); b(-0.3, 0.93, -0.32, 0.04, 0.24, 0.04, chrome, B.metal); b(-0.3, 1.15, -0.23, 0.035, 0.03, 0.2, chrome, B.metal); for (let i = 0; i < 3; i++) if (R() < 0.7) c(0.3 + i * 0.2, 0.93, -0.2 + R() * 0.2, 0.05, 0.1 + R() * 0.12, C(pick(GOODS))); if (R() < 0.35) m('vintage_microwave', { fit: [0, 0.5] }, 0.6, 0.93, -0.12); }
  if (kind === 'wardrobe') { b(0, 0, -0.14, W - 0.1, 2.05, 0.6, wood, B.prop, 0.015); for (const q of [-1, 1]) { b(q * (W / 4 - 0.02), 0.1, 0.17, W / 2 - 0.1, 1.86, 0.025, C(0x8a6a4a), B.prop, 0.01); b(q * 0.07, 0.95, 0.2, 0.025, 0.16, 0.025, chrome, B.metal); } if (R() < 0.6) m('cardboard_box_01', { fit: 0.5 }, (R() - 0.5) * 0.7, 2.05, -0.12, R()); }
  if (kind === 'lowtable') { b(0, 0.36, 0, 0.92, 0.05, 0.6, wood, B.wood, 0.012); for (const q of [-1, 1]) for (const e of [-1, 1]) b(q * 0.4, 0, e * 0.24, 0.05, 0.36, 0.05, wood, B.wood); b(0.15, 0.41, 0.05, 0.24, 0.025, 0.18, C(pick(GOODS)), B.prop, 0.004); c(-0.2, 0.41, -0.05, 0.035, 0.1, C(pick(GOODS))); }
  if (kind === 'longtable') { b(0, 0.72, 0, W - 1, 0.05, 1, wood, B.wood, 0.015); for (const q of [-1, 1]) b(q * (W / 2 - 1), 0, 0, 0.1, 0.72, 0.7, C(0x3a3f42), B.metal); for (let i = 0; i < 3; i++) for (const e of [-1, 1]) if (R() < 0.85) m('plastic_monobloc_chair_01', { fit: [1, 0.8] }, (i - 1) * 0.95, 0, e * 0.72, (e > 0 ? Math.PI : 0) + (R() - 0.5) * 0.6); for (let i = 0; i < 4; i++) b((R() - 0.5) * (W - 1.6), 0.77, (R() - 0.5) * 0.6, 0.21, 0.006, 0.3, C(0xd8d4c6), B.prop, 0); }
  if (kind === 'gondola') { b(0, 0, 0, W - 0.04, 0.12, 0.86, C(0x3f4548), B.metal, 0.01); b(0, 0.1, 0, W - 0.06, 1.35, 0.035, steel, B.metal); for (const q of [-1, 1]) b(q * (W / 2 - 0.03), 0.1, 0, 0.03, 1.38, 0.5, steel, B.metal); for (const e of [-1, 1]) for (let i = 0; i < 3; i++) { const Y = 0.12 + i * 0.44, dp = 0.4 - i * 0.05; b(0, Y, e * dp / 2, W - 0.08, 0.03, dp, steel, B.metal, 0.006); b(0, Y - 0.005, e * dp, W - 0.08, 0.05, 0.012, C(i % 2 ? 0xd8c24a : 0xe4e0d4), B.prop, 0.003); for (let k = -W / 2 + 0.14; k < W / 2 - 0.2;) { const g = 0.1 + R() * 0.08, co = C(pick(GOODS)), hh = 0.14 + R() * 0.18, cnt = 1 + Math.floor(R() * 4); if (R() < 0.35) { k += g * 2; continue; } for (let q = 0; q < cnt && k < W / 2 - 0.16; q++) { b(k + g / 2, Y + 0.03, e * dp * 0.55, g * 0.92, hh, 0.2, co, B.prop, 0.008); k += g; } k += 0.03; } } }
  if (kind === 'rack') { for (const q of [-1, 1]) { b(q * (W / 2 - 0.15), 0, 0, 0.04, 1.45, 0.04, chrome, B.metal); b(q * (W / 2 - 0.15), 0, 0, 0.05, 0.04, 0.6, chrome, B.metal); } b(0, 1.43, 0, W - 0.26, 0.035, 0.035, chrome, B.metal); for (let k = -W / 2 + 0.25; k < W / 2 - 0.22; k += 0.07 + R() * 0.06) { if (R() < 0.18) { k += 0.14; continue; } const q = C(pick([0x3d4a5c, 0x7a3b3b, 0xb8ae98, 0x4a5a44, 0x2a2c30, 0x8a6a4a, 0x5d4a6a])), h2 = 0.65 + R() * 0.3; b(k, 1.4 - h2, 0, 0.05, h2, 0.42 + R() * 0.08, q, B.prop, 0.018); } }
  if (kind === 'display') { b(0, 0, 0, W - 0.1, 0.82, 0.72, C(0xc9ccca), B.prop, 0.015); b(0, 0.82, 0, W - 0.04, 0.04, 0.8, C(0x2a2d30), B.prop, 0.01); for (let i = 0; i < 3; i++) { const a = (i - 1) * (W - 0.5) / 2; if (R() < 0.75) { if (R() < 0.5) m('classic_laptop', { fit: [0, 0.38] }, a, 0.86, 0, (R() - 0.5) * 0.6); else { b(a, 0.86, 0, 0.16, 0.02, 0.12, C(0x1a1c1e)); b(a, 0.9, 0, 0.44, 0.28, 0.03, C(0x15171a), B.prop, 0.01); if (R() < 0.35) b(a, 0.92, 0.018, 0.4, 0.23, 0.004, C(0x54b4ff, 1), B.emit, 0); } } } }
  if (kind === 'bench') { for (let i = 0; i < 4; i++) b(0, 0.42, -0.21 + i * 0.14, W - 0.3, 0.05, 0.11, wood, B.wood, 0.01); for (const q of [-1, 1]) b(q * (W / 2 - 0.5), 0, 0, 0.08, 0.42, 0.5, C(0x2c3033), B.metal); }
  if (kind === 'planter') { b(0, 0, 0, 0.92, 0.5, 0.92, C(0xa8a69c), B.concrete, 0.03); b(0, 0.47, 0, 0.8, 0.04, 0.8, C(0x3a2c20)); m('potted_plant_04', { fit: [1, 0.9] }, 0, 0.35, 0, R() * 6); }
  curBid = bid0; });
  for (let a = x; a < x + w; a++) for (let q = z; q < z + d; q++) walk[id(L, a, q)] = 0;
  if (SEARCH[kind]) stores.push({ x0: x, z0: z, x1: x + w, z1: z + d, x: cx, z: cz, level: L, b: bld, kind, place, y: y + Math.min(h, 1.3) });
  addMove(L, x + 0.08, z + 0.08, x + w - 0.08, z + d - 0.08); if (h > 1.15) shot(x + 0.1, y, z + 0.1, x + w - 0.1, y + h, z + d - 0.1);
}
const backWall = (L, x, z, w, d, r) => { const n = r & 1 ? d : w; for (let i = 0; i < n; i++) if ((r === 0 ? eN[id(L, x + i, z)] : r === 2 ? eN[id(L, x + i, z + d)] : r === 1 ? eW[id(L, x, z + i)] : eW[id(L, x + w, z + i)]) !== 1) return false; return true; };
const DIR = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // which way a piece turned r quarter turns faces
let crateOdds = 1;
// Arranges one room by what it is for. Pieces are placed in order of importance and relative to each other.
function furnish(b, L, room, place) {
  const s = new Set(room.cells), n = s.size, { x: X, z: Z, w: BW, d: BD } = box2(room.cells), used = [];
  const put = (kind, fw, fd, o = {}) => { // o: wall (default true), r, near + gap, face (opposite this piece), mid, max
    const c = []; for (const i of room.cells) for (let r = 0; r < 4; r++) {
      if (o.r !== undefined && r !== o.r) continue; const x = i % N, z = i / N | 0, w = r & 1 ? fd : fw, d = r & 1 ? fw : fd; let ok = true; for (let a = 0; a < w && ok; a++) for (let q = 0; q < d; q++) if (!s.has(i + q * N + a)) { ok = false; break; } if (!ok) continue;
      if (o.wall !== false && !backWall(L, x, z, w, d, r)) continue; const cx = x + w / 2, cz = z + d / 2; let k = R() * (o.loose ?? 0.6);
      if (o.near) { const m = Math.abs(cx - o.near.cx) + Math.abs(cz - o.near.cz); k += m * 1.2; if (o.near.r !== r) k += 2.5; if (o.max && m > o.max) continue; }
      if (o.face) { const [fx, fz] = DIR[o.face.r], dx = cx - o.face.cx, dz = cz - o.face.cz, ah = dx * fx + dz * fz, sd = Math.abs(dx * fz - dz * fx); if (ah < (o.lo ?? 1.4) || ah > (o.hi ?? 6) || sd > (o.side ?? 0.6)) continue; k += ah * 0.4 + sd; if (o.back && r !== (o.face.r + 2) % 4) continue; }
      if (o.mid) k += Math.hypot(cx - X - BW / 2, cz - Z - BD / 2); if (o.corner) { const side = r & 1 ? [[x, z - 1], [x, z + d]] : [[x - 1, z], [x + w, z]]; if (!side.some(([a, q]) => !s.has(q * N + a))) k += 1.5; }
      if (o.entry) { let m = 1e9; for (const e of o.entry) m = Math.min(m, Math.hypot(cx - e % N - 0.5, cz - (e / N | 0) - 0.5)); k += Math.abs(m - 3) * 0.6; }
      c.push([k, x, z, w, d, r, cx, cz]);
    }
    c.sort((p, q) => p[0] - q[0]); for (const [, x, z, w, d, r, cx, cz] of c) if (free(L, x, z, w, d) && whole(L, x, z, w, d) && handy(L, kind, x, z, w, d)) { furniture(L, kind, x, z, w, d, r, place, b); const p = { x, z, w, d, r, cx, cz }; used.push(p); return p; } return null;
  };
  // Even rows of one piece, all turned the same way.
  const rows = (kind, w, d, r, sx, sz, max = 99, m = 1) => { let c = 0; for (let z = Z + m; z + d <= Z + BD && c < max; z += sz) for (let x = X + m; x + w <= X + BW && c < max; x += sx) { let ok = true; for (let a = 0; a < w && ok; a++) for (let q = 0; q < d; q++) if (!s.has((z + q) * N + x + a)) { ok = false; break; } if (ok && free(L, x, z, w, d) && whole(L, x, z, w, d) && handy(L, kind, x, z, w, d)) { furniture(L, kind, x, z, w, d, r, place, b); c++; } } return c; };
  const line = (kind, w, count, o = {}) => { let p = put(kind, w, 1, o); for (let k = 1; k < count && p; k++) p = put(kind, w, 1, { near: p, r: p.r, max: w + 0.2, loose: 0 }); };
  const decor = f => later(() => { inLevel(L); f(L * H + (L ? 0 : 0.03)); }), wide = BW >= BD;
  const rug = (cx, cz, w, d, col) => decor(y => B.plaster.box(cx - w / 2, y, cz - d / 2, cx + w / 2, y + 0.018, cz + d / 2, C(col)));
  const t = room.type, hallRoom = t === 'hall';
  const lounge = () => { const so = put('sofa', 2, 1, { corner: false }); if (!so) return; const [fx, fz] = DIR[so.r]; put('tv', 1, 1, { face: so, back: true, lo: 2, hi: 6, side: 1 }) || put('tv', 1, 1, { corner: true }); put('lowtable', 1, 1, { wall: false, face: so, lo: 1.4, hi: 2.2, side: 0.6, r: so.r }); rug(so.cx + fx * 1.6, so.cz + fz * 1.6, so.r & 1 ? 2 : 2.6, so.r & 1 ? 2.6 : 2, pick([0x7a3f38, 0x44576a, 0x6a6548, 0x8a7a62])); if (n > 20) put('armchair', 1, 1, { near: so, max: 3.2 }); };
  const kitchen = () => { const f = put('fridge', 1, 1, { corner: true }), k = f && put('sink', 2, 1, { near: f, r: f.r, max: 1.8 }) || put('sink', 2, 1, { corner: true }), v = put('stove', 1, 1, k ? { near: k, max: 3.2 } : {}); if (n > 7) put('cabinet', 2, 1, { near: v || k || f || undefined }); };
  const bed = () => { const q = put('bed', 2, 2, { corner: n < 12 }); put('wardrobe', 2, 1, { corner: true }); if (n >= 11) put('desk', 2, 1, {}); if (n >= 14) put('suitcase', 1, 1, {}); if (q && n >= 9) { const [fx, fz] = DIR[q.r]; rug(q.cx + fx * 0.9, q.cz + fz * 0.9, q.r & 1 ? 1.7 : 2.4, q.r & 1 ? 2.4 : 1.7, pick([0x5a6572, 0x7d6a58, 0x6e4a48])); } };
  if (t === 'living') { lounge(); if (n > 18) put('table', 2, 2, { wall: false, mid: true, r: 0 }); put('shelf', 2, 1, {}); if (n > 26) put('cabinet', 2, 1, {}); put('plant', 1, 1, { corner: true }); if (n > 34) put('desk', 2, 1, {}); }
  else if (t === 'studio') { kitchen(); bed(); if (n > 16) lounge(); if (n > 14) put('table', 2, 2, { wall: false, mid: true, r: 0 }); put('boxes', 1, 1, { corner: true }); }
  else if (t === 'bedroom') bed(); else if (t === 'kitchen') { kitchen(); if (n > 13) put('table', 2, 2, { wall: false, mid: true, r: 0 }); }
  else if (t === 'bath') { put('toilet', 1, 1, { corner: true }); put('basin', 1, 1, {}); if (n >= 5) put('tub', 2, 1, { corner: true }); }
  else if (t === 'cook') { const v = put('stove', 1, 1, { corner: true }); if (v) { put('stove', 1, 1, { near: v, r: v.r, max: 1.2 }); } const k = put('sink', 2, 1, { near: v || undefined }); put('fridge', 1, 1, { near: k || undefined }); put('fridge', 1, 1, { corner: true }); put('shelf', 2, 1, {}); if (n > 14) put('sink', 2, 1, { wall: false, mid: true }); put('bin', 1, 1, { corner: true }); }
  else if (t === 'storage') { line('shelf', 2, 3, { corner: true }); put('boxes', 2, 1, { corner: true }); put('locker', 2, 1, {}); if (n > 14) { put('boxes', 2, 2, { wall: false, mid: true }); put('boxes', 1, 1, { corner: true }); } put('bin', 1, 1, {}); }
  else if (t === 'office') { rows('desk', 2, 2, 0, 3, 3, Math.floor(n / 9)); put('locker', 2, 1, {}); put('cabinet', 2, 1, {}); put('shelf', 2, 1, {}); put('plant', 1, 1, { corner: true }); put('bin', 1, 1, {}); if (n > 70) { put('plant', 1, 1, { corner: true }); put('sofa', 2, 1, {}); } }
  else if (t === 'manager') { put('desk', 2, 2, { wall: false, mid: true }); put('shelf', 2, 1, {}); put('locker', 2, 1, {}); if (n > 13) put('sofa', 2, 1, {}); put('plant', 1, 1, { corner: true }); }
  else if (t === 'meeting') { put('longtable', 4, 2, { wall: false, mid: true, r: wide ? 0 : 1 }); put('cabinet', 2, 1, {}); put('plant', 1, 1, { corner: true }); }
  else if (t === 'break') { kitchen(); put('table', 2, 2, { wall: false, mid: true, r: 0 }); put('sofa', 2, 1, {}); }
  else if (t === 'diner') { const entry = room.door; put('counter', 3, 1, { entry }); put('fridge', 1, 1, {}); if (n > 90) put('sofa', 2, 1, {}); rows('table', 2, 2, 0, 3, 3, Math.floor(n / 11)); put('bin', 1, 1, { corner: true }); put('plant', 1, 1, { corner: true }); }
  else if (t === 'grocery' || t === 'pharmacy') { put('counter', 3, 1, { entry: room.door }); line('fridge', 1, n > 60 ? 4 : 2, { corner: true }); line('shelf', 3, n > 60 ? 3 : 1, {}); if (wide) rows('gondola', 3, 1, 0, n > 90 ? 4 : 3, 3, Math.floor(n / 10), 2); else rows('gondola', 1, 3, 1, 3, n > 90 ? 4 : 3, Math.floor(n / 10), 2); if (n > 30) put('shelf', 2, 1, {}); put('bin', 1, 1, { corner: true }); }
  else if (t === 'clothes') { put('counter', 3, 1, { entry: room.door }); line('rack', 2, 2, {}); rows('rack', 2, 1, 0, 3, 3, Math.floor(n / 11), 2); put('shelf', 3, 1, {}); put('armchair', 1, 1, {}); }
  else if (t === 'electronics') { put('counter', 3, 1, { entry: room.door }); rows('display', 2, 1, 0, 4, 3, Math.floor(n / 11), 2); line('shelf', 2, 2, {}); put('boxes', 2, 1, { corner: true }); }
  else if (t === 'station') { put('counter', 3, 1, { entry: room.door }); rows('bench', 3, 1, 0, 8, 7, 14, 4); for (let k = 0; k < 4; k++) put('locker', 2, 1, {}); for (let k = 0; k < 4; k++) put('bin', 1, 1, {}); put('suitcase', 1, 1, {}); put('plant', 1, 1, {}); }
  else if (hallRoom && b.plans[L].kind === 'mall') { rows('bench', 3, 1, 0, 11, 9, 12, 2); rows('planter', 1, 1, 0, 9, 11, 12, 5); for (let k = 0; k < Math.min(5, n / 80); k++) put('bin', 1, 1, {}); }
  else if (hallRoom && n > 16) { put('plant', 1, 1, { corner: true }); if (kindAt(b, L) === 'home' && !L) put('locker', 2, 1, {}); }
}
function interior(b, L) {
  needs = []; const kind = kindAt(b, L), base = L * NN, p = b.plans[L], entry = L ? [...p.land] : b.doors.flatMap(d => [cellIn(d.r, d.a), cellIn(d.r, d.a + 1)]), mall = p.kind === 'mall';
  const lampAt = (i, r) => { const lx = i % N + 0.5, lz = (i / N | 0) + 0.5, y = L * H + H - 0.65, cool = ['office', 'mall', 'station', 'bath', 'grocery', 'pharmacy', 'cook', 'meeting', 'electronics'].includes(r) || mall; later(() => { const k = curBid; curBid = 501; B.metal.box(lx - 0.015, y, lz - 0.015, lx + 0.015, L * H + H - 0.2, lz + 0.015, C(0x222222)); B.metal.geo(cyl(0.08, 0.3, 0.2, 14), M4(lx, y, lz), C(0x3b4a45)); B.emit.geo(new THREE.SphereGeometry(0.1, 8, 6), M4(lx, y - 0.1, lz), C(cool ? 0xcfe9ff : 0xffc98a, 5)); curBid = k; }); lamps.push({ x: lx, y: y - 0.25, z: lz, b, L, col: cool ? 0xbfe0ff : 0xffb870, power: r === 'bath' ? 8 : b.area > 500 ? 22 : 16, flick: R() < 0.2 }); };
  p.rooms.forEach((r, k) => { // one lamp in the middle of a room, a grid in large ones
    if (r.cells.length < 4) return; const q = box2(r.cells), nx = Math.max(1, Math.round(q.w / 8)), nz = Math.max(1, Math.round(q.d / 8)); for (let a = 0; a < nx; a++) for (let c = 0; c < nz; c++) { const tx = q.x + q.w * (a + 0.5) / nx - 0.5, tz = q.z + q.d * (c + 0.5) / nz - 0.5; let best = -1, bd = nx * nz > 1 ? 3 : 1e9; for (const i of r.cells) { const m = Math.hypot(i % N - tx, (i / N | 0) - tz); if (m < bd) { bd = m; best = i; } } if (best >= 0) lampAt(best, !k && mall ? 'mall' : r.type); }
    r.door = p.open.filter(o => o.a === k || o.b === k).map(o => o.ax ? o.f * N + (o.a0 + o.a1 >> 1) : (o.a0 + o.a1 >> 1) * N + o.f); if (!L) { const own_ = new Set(r.cells); const st = entry.filter(i => own_.has(i)); if (st.length) r.door = st; }
  });
  const flavour = { grocery: 'shop', pharmacy: 'shop', clothes: 'mall', electronics: 'mall', diner: 'diner', cook: 'diner', kitchen: 'home' };
  p.rooms.forEach(r => furnish(b, L, r, flavour[r.type] || kind));
  // supply crates: in back rooms first, always against a wall
  const want = b.area > 900 ? 4 : b.area > 40 && R() < crateOdds ? 1 : 0; let got = 0; const pools = [p.rooms.filter(r => ['storage', 'bedroom', 'manager', 'cook'].includes(r.type)).flatMap(r => r.cells), b.cells];
  for (const pool of pools) if (pool.length) for (let t = 0; t < 200 && got < want; t++) { const i = pick(pool), a = i % N, c = i / N | 0; if (p.stair.has(i) || !free(L, a, c, 1, 1)) continue; const r = [0, 1, 2, 3].findIndex(q => backWall(L, a, c, 1, 1, q)); if (r < 0 || !handy(L, 'boxes', a, c, 1, 1)) continue; crates.push({ x: a + 0.5, z: c + 0.5, level: L, b, full: true, rot: r }); walk[base + i] = 0; addMove(L, a + 0.12, c + 0.12, a + 0.88, c + 0.88); reserveNear(L, base + i, 1); got++; }
  later(() => { for (let i = 0; i < Math.min(160, b.area / 14); i++) { const q = pick(b.cells); if (!walk[base + q] || stairRef[base + q]) continue; const s = 0.08 + R() * 0.16; B.prop.geo(new THREE.BoxGeometry(s * 1.5, 0.015, s), M4(q % N + R(), L * H + 0.035, (q / N | 0) + R(), 0, R() * 6), C(pick([0xc9c4b4, 0x8a7a62, 0x9f9f98]), 0.8)); } });
}
function roofDeco(b) {
  const y = b.floors * H, L = b.floors; curBid = b.id;
  const unit = (w, d, h) => { for (let t = 0; t < 12; t++) { const i = pick(b.cells), x = i % N, z = i / N | 0; let ok = x + w <= N && z + d <= N; for (let a = 0; a < w && ok; a++) for (let c = 0; c < d; c++) if (own[i + c * N + a] !== b.id) ok = false; if (!ok || !free(L, x, z, w, d)) continue; for (let a = x; a < x + w; a++) for (let c = z; c < z + d; c++) walk[id(L, a, c)] = 0; addMove(L, x + 0.05, z + 0.05, x + w - 0.05, z + d - 0.05); shot(x + 0.1, y, z + 0.1, x + w - 0.1, y + h, z + d - 0.1); at(x, z); return [x, z]; } return null; };
  for (let n = 0; n < Math.min(24, 1 + b.area / 180); n++) { const u = unit(2, 2, 1.1); if (u) { const [x, z] = u; B.metal.box(x + 0.1, y + 0.12, z + 0.1, x + 1.9, y + 1.1, z + 1.9, C(0x8b9294)); B.metal.geo(cyl(0.6, 0.6, 0.1, 20), M4(x + 1, y + 1.13, z + 1), C(0x2a2e30)); for (let i = 0; i < 6; i++) B.prop.box(x + 0.08, y + 0.3 + i * 0.12, z + 0.3, x + 0.12, y + 0.35 + i * 0.12, z + 1.7, C(0x33383a)); } }
  if (HK && b.area > 60) { const u = unit(3, 3, 2.2); if (u) { const [x, z] = u; B.shutter.box(x + 0.1, y, z + 0.1, x + 2.9, y + 2, z + 2.9, C(pick([0x6f8a8c, 0x8a6a50, 0x7d8a6a]))); B.shutter.geo(new THREE.BoxGeometry(3.3, 0.06, 3.3), M4(x + 1.5, y + 2.1, z + 1.5, 0.06), C(0x7a5444)); B.wood.box(x + 0.4, y, z + 2.88, x + 1.25, y + 1.85, z + 2.96, C(0x6a5140)); B.prop.box(x + 1.7, y + 0.95, z + 2.88, x + 2.5, y + 1.6, z + 2.94, C(0x1a2024)); for (const k of [1.66, 2.08, 2.5]) B.metal.box(x + k, y + 0.9, z + 2.9, x + k + 0.04, y + 1.65, z + 2.98, C(0x9a9c96)); } }
  for (let n = 0; n < Math.min(20, 2 + b.area / 120); n++) { const u = unit(1, 1, 0.8); if (u) { const [x, z] = u; B.metal.geo(cyl(0.16, 0.16, 0.8), M4(x + 0.5, y + 0.4, z + 0.5), C(0x8a9092)); B.metal.geo(new THREE.ConeGeometry(0.28, 0.2, 10), M4(x + 0.5, y + 0.92, z + 0.5), C(0x6b7072)); if (n === 0) steam.push([x + 0.5, y + 1, z + 0.5]); } }
  curBid = 0;
}

// ---------- streets ----------
function blockOut(x0, z0, x1, z1, h, sh = true) { addMove(0, x0, z0, x1, z1); if (sh) shot(x0, -0.2, z0, x1, h, z1); for (let a = Math.floor(x0 + 0.2); a < x1 - 0.2; a++) for (let c = Math.floor(z0 + 0.2); c < z1 - 0.2; c++) if (a >= 0 && c >= 0 && a < N && c < N) walk[id(0, a, c)] = 0; }
function rim(v, f, m = 0.12) { // cells under a vehicle
  const s = Math.sin(v.ry), c = Math.cos(v.ry), T = TYPES[v.type], L = T.L + m, W = T.W + m, seen = new Set(); for (let a = -L; a <= L + 0.01; a += L / Math.ceil(L / 0.45)) for (let b = -W; b <= W + 0.01; b += W / Math.ceil(W / 0.45)) { const x = Math.floor(v.x + s * a + c * b), z = Math.floor(v.z + c * a - s * b); if (x > 0 && z > 0 && x < N - 1 && z < N - 1) { const i = z * N + x; if (!seen.has(i)) { seen.add(i); f(i); } } }
}
// Parked vehicles block the nav grid; moving ones do not.
export function occupy(v) { v.cells = []; rim(v, i => { if (walk[i]) { walk[i] = 0; v.cells.push(i); } }); }
export function release(v) { for (const i of v.cells || []) walk[i] = 1; v.cells = null; }
function car(x, z, alongZ, type, o = {}) {
  const v = { type, x, z, ry: (alongZ ? 0 : Math.PI / 2) + (R() < 0.5 ? Math.PI : 0) + (R() - 0.5) * 0.16, burn: !!o.burn, lights: !!o.lights, col: o.col && new THREE.Color(o.col) }; vehicles.push(v); occupy(v);
  if (v.burn) fires.push({ x: x + Math.sin(v.ry) * 1.3, y: 0.85, z: z + Math.cos(v.ry) * 1.3, size: 1, v });
  if (v.lights) lamps.push(v.lamp = { x: x + Math.sin(v.ry) * 3.8, y: 0.7, z: z + Math.cos(v.ry) * 3.8, col: 0xffe6b8, power: 13, flick: true });
}
const TRAFFIC = HK ? 'taxi 36,minibus 12,van 9,sedan 14,motorbike 9,scooter 10,bicycle 4,burnt 6' : 'sedan 42,suv 17,pickup 14,van 6,motorbike 5,bicycle 6,covered 3,burnt 7', JAM = HK ? 'burnt 45,taxi 25,police 14,minibus 8,ambulance 8' : 'burnt 48,sedan 18,police 17,ambulance 12,pickup 5';
const draw = t => { const l = t.split(',').map(e => e.split(' ')); let r = R() * l.reduce((a, e) => a + +e[1], 0); for (const [k, w] of l) if ((r -= w) <= 0) return k; return l[0][0]; };
const cones = [];
function lampPost(x, z, dx, dz) {
  B.metal.geo(cyl(0.05, 0.09, 5, 8), M4(x, 2.5, z), C(0x2b3236)); B.metal.geo(cyl(0.16, 0.2, 0.5, 8), M4(x, 0.25, z), C(0x2b3236));
  const l = 1.5, dark = C(0x2b3236, 0.6), lx = dx ? 0.34 : 0.14, lz = dz ? 0.34 : 0.14; B.emit.box(Math.min(x, x + dx * l) - 0.035, 4.97, Math.min(z, z + dz * l) - 0.035, Math.max(x, x + dx * l) + 0.035, 5.03, Math.max(z, z + dz * l) + 0.035, dark); // arm and head are unlit: their light hangs above them
  const hx = x + dx * l, hz = z + dz * l, dead = R() < 0.14; B.emit.box(hx - lx, 4.93, hz - lz, hx + lx, 5.06, hz + lz, dark); B.emit.box(hx - lx + 0.04, 4.86, hz - lz + 0.03, hx + lx - 0.04, 4.93, hz + lz - 0.03, dead ? C(0x222222) : C(0xffc27a, 7));
  addMove(0, x - 0.1, z - 0.1, x + 0.1, z + 0.1); LM.post(x, z, dx, dz);
  if (!dead) { lamps.push({ x: hx, y: 5.8, z: hz, col: 0xffae66, power: 78, flick: R() < 0.15 }); /* above the head, so van roofs do not burn out */ cones.push([hx, hz]); }
}
function tree(x, z) {
  // the crown is measured while it grows, then the whole tree gets a cover of its own
  const o = {}, id_ = cover([[x - 1, 0, z - 1, x + 1, 1, z + 1]], 0.3); at(x, z); for (const k of ['wood', 'leaf']) o[k] = B[k].p.length; curBid = id_; D.tree(x, z); curBid = 0; const m = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (const k in o) { const p = B[k].p; for (let i = o[k]; i < p.length; i += 3) if (p[i + 1] > 2) for (let a = 0; a < 3; a++) { m[a] = Math.min(m[a], p[i + a]); m[a + 3] = Math.max(m[a + 3], p[i + a]); } }
  if (m[0] < m[3]) covers[id_ - 512].boxes[0] = [m[0] + 0.5, m[1], m[2] + 0.5, m[3] - 0.5, m[4] - 0.3, m[5] - 0.5]; topQ(B.grass, [x - 0.55, z - 0.55, x + 0.55, z + 0.55], 0.06, C(0x5a4636)); blockOut(x - 0.4, z - 0.4, x + 0.4, z + 0.4, 2);
  for (const [a, c, e, f] of [[-0.6, -0.6, 0.6, -0.52], [-0.6, 0.52, 0.6, 0.6], [-0.6, -0.52, -0.52, 0.52], [0.52, -0.52, 0.6, 0.52]]) B.concrete.box(x + a, 0, z + c, x + e, 0.18, z + f, C(0x8a8a85)); walk[id(0, Math.floor(x), Math.floor(z))] = 0;
}
function barrier(x, z, alongX) { const l = 1.2, w = 0.26, X = alongX ? l : w, Z = alongX ? w : l; prop('concrete_road_barrier_02', { fit: [0, 2.4] }, x, 0, z, alongX ? 0 : Math.PI / 2); blockOut(x - X, z - Z, x + X, z + Z, 0.75, false); if (alongX) for (let a = Math.floor(x - l + 0.5); a < x + l - 0.4; a++) walk[id(0, a, Math.floor(z))] = 0; else for (let a = Math.floor(z - l + 0.5); a < z + l - 0.4; a++) walk[id(0, Math.floor(x), a)] = 0; }
function dumpster(x, z) {
  const g = C(pick([0x35543f, 0x2f4a63, 0x5a4a34])); B.metal.soft(x, 0.6, z, 1.8, 0.92, 1, g, 0.05); for (let i = -3; i <= 3; i++) for (const s of [-1, 1]) B.metal.soft(x + i * 0.27, 0.58, z + s * 0.51, 0.06, 0.78, 0.05, g, 0.01); for (const s of [-1, 1]) { B.metal.soft(x + s * 0.94, 0.75, z, 0.12, 0.1, 0.7, C(0x2a2e30)); B.metal.geo(new THREE.BoxGeometry(0.9, 0.05, 1.08), M4(x + s * 0.46, 1.12 + (s > 0 ? 0.12 : 0), z - (s > 0 ? 0.06 : 0), s > 0 ? 0.24 : 0.03), C(0x23282a)); for (const q of [-0.38, 0.38]) B.prop.geo(cyl(0.08, 0.08, 0.07), M4(x + s * 0.75, 0.08, z + q, 0, 0, Math.PI / 2), C(0x141414)); }
  for (let i = 0; i < 3; i++) prop('trashbag', { fit: 0.62 + (i % 2) * 0.16 }, x + 1.25 + (i % 2) * 0.35, 0, z - 0.35 + i * 0.36, R() * 6); blockOut(x - 0.95, z - 0.55, x + 0.95, z + 0.55, 1.1); walk[id(0, Math.floor(x), Math.floor(z))] = 0; walk[id(0, Math.floor(x - 0.6), Math.floor(z))] = 0; stores.push({ x0: x - 0.95, z0: z - 0.55, x1: x + 0.95, z1: z + 0.55, x, z, level: 0, kind: 'bin', y: 1.2 });
}
// Small scanned props along kerbs and walls: [model, options, radius, solid, searchable]
const LITTER = [['fire_hydrant', { pick: /hydrant\b|cap_0\d\b|chain\b/, not: /aged/, fit: [1, 0.78] }, 0.25, 1], ['metal_trash_can', { pick: /rust/, not: /lid/, fit: [1, 0.9] }, 0.32, 1, 'bin'], ['metal_trash_can', { not: /rust|lid/, fit: [1, 0.9] }, 0.32, 1, 'bin'], ['utility_box_01', { fit: [1, 1.35] }, 0.4, 1], ['Barrel_01', { fit: [1, 0.92] }, 0.32, 1], ['Barrel_02', { fit: [1, 0.96] }, 0.32, 1], ['old_tyre', { r: [Math.PI / 2, 0, 0], fit: 0.66 }, 0.3, 0], ['trashbag', { fit: 0.7 }, 0.3, 0], ['cardboard_box_01', { fit: 0.55 }, 0.3, 0], ['plastic_crate_02', { fit: 0.5 }, 0.3, 0], ['plastic_monobloc_chair_01', { fit: [1, 0.82] }, 0.3, 0], ['wheelchair_01', { fit: [1, 0.95] }, 0.35, 0], ['vintage_suitcase', { pick: /_01/, fit: [1, 0.56] }, 0.3, 1, 'suitcase'], ['industrial_storage_cart', { fit: [1, 0.95] }, 0.5, 1], ['wooden_crate_01', { fit: 0.85 }, 0.4, 1, 'boxes'], ['boombox', { fit: 0.5 }, 0.2, 0], ['WetFloorSign_01', { fit: [1, 0.62] }, 0.2, 0]];
const HEAVY = { metal_trash_can: 14, Barrel_01: 24, Barrel_02: 24, old_tyre: 9, trashbag: 7, cardboard_box_01: 2, plastic_crate_02: 2, plastic_monobloc_chair_01: 3, wheelchair_01: 14, vintage_suitcase: 9, industrial_storage_cart: 35, wooden_crate_01: 22, boombox: 3, WetFloorSign_01: 2 }; // kg; anything missing is bolted down
// A prop that vehicles, blasts and people can knock about (simulated in loose.js).
function loosen(name, o, x, z, ry, r, solid, extra) {
  const m = model(name, o), round = /Barrel|trash_can|tyre/.test(name), p = { x, z, ry, h: m.size.y, half: [m.size.x / 2, m.size.y / 2, m.size.z / 2], r: round ? m.size.x / 2 : r, m: HEAVY[name], round, soft: /trashbag|cardboard/.test(name), metal: /Barrel|metal|cart|wheelchair/.test(name), solid, at: [], ...extra };
  CP.put(m, M4(x, 0, z, 0, ry), p.tint, p); loose.push(p); if (solid) { p.fixedWalk = true; pinLoose(p); }
}
export function pinLoose(p) {
  if (!p.solid) return; p.box = addMove(0, p.x - p.r, p.z - p.r, p.x + p.r, p.z + p.r); p.box.loose = true; if (p.r > 0.38) p.shot = shot(p.x - p.r, 0, p.z - p.r, p.x + p.r, 0.85, p.z + p.r);
  const cx = Math.floor(p.x), cz = Math.floor(p.z), k = id(0, cx, cz); if (walk[k] && (p.fixedWalk || !plugs(k))) { walk[k] = 0; p.cell = k; } p.fixedWalk = false;
}
// Would blocking cell k cut its neighbours off from each other? Walks the ring around it and counts the separate stretches that lead into k.
function plugs(k) {
  const ring = [k - N, k - N + 1, k + 1, k + N + 1, k + N, k + N - 1, k - 1, k - N - 1], wall = (a, b) => { const d = b - a; return (d === 1 ? eW[b] : d === -1 ? eW[a] : d === N ? eN[b] : eN[a]) === 1; };
  const into = ring.map((c, i) => i % 2 === 0 && walk[c] && !wall(k, c)), link = ring.map((c, i) => walk[c] && walk[ring[(i + 1) % 8]] && !wall(c, ring[(i + 1) % 8])); // link[i]: i to i + 1
  const cut = link.indexOf(false); if (cut < 0) return false; let runs = 0, on = false; for (let j = 1; j <= 8; j++) { const i = (cut + j) % 8; if (into[i] && !on) { runs++; on = true; } if (!link[i]) on = false; } return runs > 1;
}
export function liftLoose(p) {
  if (p.box) { const c = p.box; for (let z = Math.floor(c.z0); z <= Math.floor(c.z1); z++) for (let x = Math.floor(c.x0); x <= Math.floor(c.x1); x++) { const a = moveHash.get((z + 1) * 512 + x + 1), i = a.indexOf(c); if (i >= 0) a.splice(i, 1); } p.box = null; }
  if (p.shot) { for (const l of tiles) { const i = l.indexOf(p.shot); if (i >= 0) l.splice(i, 1); } p.shot = null; } if (p.cell !== undefined) { walk[p.cell] = 1; p.cell = undefined; }
}
function litter(x, z) {
  const [n, o, r, solid, kind] = pick(LITTER), ry = R() * 6.28, store = kind ? { x0: x - r, z0: z - r, x1: x + r, z1: z + r, x, z, level: 0, kind, y: 0.9 } : null; if (store) stores.push(store);
  if (HEAVY[n]) { loosen(n, o, x, z, ry, r, solid, { store }); return; }
  prop(n, o, x, 0, z, ry); addMove(0, x - r, z - r, x + r, z + r); walk[id(0, Math.floor(x), Math.floor(z))] = 0; if (r > 0.38) shot(x - r, 0, z - r, x + r, 0.85, z + r);
}
function container(x, z, col, y = 0) { B.metal.box(x, y, z, x + 2.4, y + 2.5, z + 6, C(col)); for (let i = 0; i < 20; i++) for (const a of [x - 0.05, x + 2.4]) B.metal.box(a, y + 0.1, z + 0.1 + i * 0.3, a + 0.05, y + 2.4, z + 0.24 + i * 0.3, C(col, 0.85)); if (!y) blockOut(x - 0.05, z, x + 2.45, z + 6, 2.5); }
const clear = (x, z, r) => { for (let a = Math.floor(x - r); a <= x + r; a++) for (let c = Math.floor(z - r); c <= z + r; c++) if (a < 1 || c < 1 || a >= N - 1 || c >= N - 1 || !walk[id(0, a, c)] || reserved.has(id(0, a, c))) return false; return true; };
function* samples(r, step, from = step / 2) { let left = from; for (let i = 0; i + 3 < r.p.length; i += 2) { const [ax, az, bx, bz] = r.p.slice(i, i + 4), l = Math.hypot(bx - ax, bz - az); if (!l) continue; const dx = (bx - ax) / l, dz = (bz - az) / l; while (left <= l) { yield { x: ax + dx * left, z: az + dz * left, dx, dz }; left += step; } left -= l; } }
const JUNC = []; { const seen = new Map(); ROADS.forEach(r => { if (!r.name) return; for (let i = 0; i < r.p.length; i += 2) { const k = Math.round(r.p[i]) + ',' + Math.round(r.p[i + 1]), e = seen.get(k); if (!e) seen.set(k, { x: r.p[i], z: r.p[i + 1], rs: [r] }); else if (!e.rs.includes(r)) e.rs.push(r); } }); for (const e of seen.values()) if (new Set(e.rs.map(r => r.name)).size > 1 && !JUNC.some(j => Math.hypot(j.x - e.x, j.z - e.z) < 9)) JUNC.push(e); }
function dressing() {
  for (const s of [spawn]) for (let a = -3; a <= 3; a++) for (let c = -3; c <= 3; c++) reserved.add(id(0, Math.floor(s.x) + a, Math.floor(s.z) + c));
  // street name plates
  for (const j of JUNC) { const w = Math.max(...j.rs.map(r => r.w)) / 2 + 1; for (const [a, c] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const x = j.x + a * w, z = j.z + c * w; if (!clear(x, z, 0) || onRoad(x, z)) continue; at(x, z); addMove(0, x - 0.1, z - 0.1, x + 0.1, z + 0.1); LM.plate(x, z, [...new Map(j.rs.map(r => [r.name, r])).values()]); break; } }
  const posts = [];
  for (const r of ROADS) {
    const cars = r.w >= 7 && !isPed(r) && r.k !== 'service', wide = r.w / 2; let side = 1;
    if (r.w >= 5) for (const p of samples(r, 9)) { side = -side; const o = isPed(r) ? wide - 0.4 : wide + 0.7, x = p.x - p.dz * o * side, z = p.z + p.dx * o * side; if (!clear(x, z, 0) || !isPed(r) && onRoad(x, z) || posts.some(q => Math.hypot(q[0] - x, q[1] - z) < 13)) continue; posts.push([x, z]); at(x, z); const h = Math.abs(p.dz) > Math.abs(p.dx); lampPost(x, z, h ? Math.sign(p.dz * side) : 0, h ? 0 : -Math.sign(p.dx * side)); }
    if (r.k === 'pedestrian' && HK && r.name === 'Tung Choi Street') for (const p of samples(r, 2.7)) for (const s of [-1, 1]) if (R() < 0.8) stall(p.x - p.dz * 2.5 * s, p.z + p.dx * 2.5 * s, Math.abs(p.dz) > Math.abs(p.dx));
    if (cars) for (const p of samples(r, 6.4)) for (const s of [-1, 1]) {
      const kerb = R() < 0.34, mid = !kerb && R() < 0.1; if (!kerb && !mid || Math.max(Math.abs(p.dx), Math.abs(p.dz)) < 0.97 || JUNC.some(j => Math.hypot(j.x - p.x, j.z - p.z) < 10)) continue; const o = (kerb ? wide - 1.15 : wide * 0.35) * s, x = p.x - p.dz * o, z = p.z + p.dx * o; if (!clear(x, z, 2)) continue; at(x, z); const v = Math.abs(p.dz) > Math.abs(p.dx), k = R();
const t = draw(mid ? JAM : TRAFFIC), small = ['motorbike', 'scooter', 'bicycle'].includes(t); if (t === 'covered') { prop('covered_car', { fit: [0, 4.5], r: [0, 0, 0] }, x, 0, z, v ? Math.PI / 2 : 0); v ? blockOut(x - 0.95, z - 2.2, x + 0.95, z + 2.2, 1.3) : blockOut(x - 2.2, z - 0.95, x + 2.2, z + 0.95, 1.3); continue; }
      if (t === 'minibus' && !clear(x, z, 3)) continue; car(x, z, v, t === 'burnt' ? pick(['sedan', 'sedan', 'suv', 'van']) : t, { burn: t === 'burnt', lights: !small && t !== 'burnt' && (mid || R() < 0.07), col: { taxi: 0xa81a1a, police: 0xdfe3e3, ambulance: HK ? 0xe8e4d4 : 0xe6e8e6, minibus: 0xded8b6, van: R() < 0.6 ? 0xd9dad6 : undefined }[t] });
      if (small && R() < 0.6) { const q = 1.1; car(x + (v ? 0 : q), z + (v ? q * 2 : 0), v, t); }
    }
  }
  for (let i = 0; i < MAP.trees.length; i += 2) { const x = MAP.trees[i], z = MAP.trees[i + 1]; if (x > 1 && z > 1 && x < N - 1 && z < N - 1 && clear(x, z, 0) && !onRoad(x, z)) { at(x, z); tree(x, z); } }
  const cells = [...outdoors]; const spot = (r, f) => { for (let t = 0; t < 60; t++) { const i = pick(cells), x = i % N + 0.5, z = (i / N | 0) + 0.5; if (f(rdist[i]) && clear(x, z, r)) { at(x, z); return [x, z]; } } return null; };
  const many = Math.round(NN / 9000); // scatter by area
  if (!HK) for (let i = 0; i < 90; i++) { const p = spot(1, d => d > 1.2 && d < 4 || d > 9); if (p) tree(...p); }
  for (let i = 0; i < many * 4; i++) { const p = spot(1, d => d > 1); if (p) dumpster(...p); }
  for (let i = 0; i < many * 22; i++) { const p = spot(0, d => d > 0.9 && d < 5); if (p) litter(p[0] + R() * 0.3, p[1] + R() * 0.3); }
  for (let i = 0; i < many * 3; i++) { const p = spot(1, d => d > -9); if (p) { const [a, c] = p; const fire = { x: a, y: 0.92, z: c, size: 0.6, cook: true }; fires.push(fire); loosen('Barrel_02', { fit: [1, 0.92] }, a, c, i, 0.32, 1, { fire, tint: new THREE.Color(0x8a5a40) }); } }
  for (let i = 0; i < many * 4; i++) { const p = spot(2, d => d < -1); if (p) barrier(...p, R() < 0.5); }
  for (let i = 0; i < many * 2; i++) { const p = spot(0, d => d < -1.5); if (p) { B.metal.geo(cyl(0.42, 0.42, 0.02, 24), M4(p[0], 0.012, p[1]), C(0x3a3e40)); steam.push([p[0], 0, p[1]]); } }
  for (let i = 0; i < NN / 26; i++) { const q = pick(cells), a = q % N + R(), c = (q / N | 0) + R(), s = 0.06 + R() * 0.15; at(a, c); if (R() < 0.72) B.prop.geo(new THREE.BoxGeometry(s * 1.4, 0.012, s), M4(a, 0.014, c, 0, R() * 6), C(pick([0xb8b3a2, 0x7d7461, 0x5a5a55]), 0.75)); else B.concrete.geo(new THREE.DodecahedronGeometry(s * 0.6), M4(a, s * 0.25, c, R(), R() * 6), C(0x8d8a82)); }
}
function stall(x, z, alongZ) { // street market
  if (!clear(x, z, 0)) return; at(x, z); const bx = (bt, p, y0, q, P, y1, Q, c) => alongZ ? bt.box(x + q, y0, z + p, x + Q, y1, z + P, c) : bt.box(x + p, y0, z + q, x + P, y1, z + Q, c);
  bx(B.wood, -1.1, 0.62, -0.7, 1.1, 0.7, 0.7, C(0x7a5a3c)); for (const p of [-1.1, 1.05]) for (const q of [-0.7, 0.65]) bx(B.metal, p, 0, q, p + 0.05, 2.15, q + 0.05, C(0x8a8f90));
  { const a = alongZ ? 1.02 : 1.32, c = alongZ ? 1.32 : 1.02; curBid = cover([[x - a, 1.05, z - c, x + a, 2.35, z + c]], 1.02); D.stall(x, z, alongZ); curBid = 0; }
  bx(B.emit, -0.5, 2.06, -0.03, 0.5, 2.1, 0.03, C(0xffd9a0, 4)); if (R() < 0.5) lamps.push({ x, y: 1.8, z, col: 0xffc890, power: 13, flick: R() < 0.2 }); const w = 1.05, d = 0.65; alongZ ? blockOut(x - d, z - w, x + d, z + w, 0.8) : blockOut(x - w, z - d, x + w, z + d, 0.8);
}
const boxUv = (x, y, z, t, o) => { const g = new THREE.BoxGeometry(x, y, z), u = g.attributes.uv, s = [[z, y], [z, y], [x, z], [x, z], [x, y], [x, y]]; for (let i = 0; i < 24; i++) { const [a, b] = s[i >> 2]; u.setXY(i, u.getX(i) * a / t + o, u.getY(i) * b / t + o * 1.7); } return g; }; // box whose texture is not stretched
function skytrain() {
  const Y = 5.9; let bid = 0;
  for (const p of MAP.rails) {
    const r = { p }; let n = 0;
    for (const s of samples(r, 3, 0)) {
      if (s.x < -40 || s.x > N + 40 || s.z < -40 || s.z > N + 40) continue; n++; const b = buildingAt(s.x, s.z); if (b) continue; at(s.x, s.z); if (!bid || covers[bid - 512].boxes.length > 3) bid = cover([]); covers[bid - 512].boxes.push([s.x - 1.8, 5, s.z - 1.8, s.x + 1.8, 6.6, s.z + 1.8]); curBid = bid; const ry = Math.atan2(-s.dz, s.dx), m = M4(s.x, Y, s.z, 0, ry), bx = (lx, ly, lz, sx, sy, sz, c, bt = B.concrete) => bt.geo(boxUv(sx, sy, sz, bt.tile, n * 0.37), m.clone().multiply(M4(lx, ly, lz)), c);
      bx(0, 0, 0, 3.06, 0.35, 3.5, C(0xa9aca8)); bx(0, -0.55, 0, 3.06, 0.8, 1.7, C(0x9a9d99)); for (const q of [-1.65, 1.65]) bx(0, 0.4, q, 3.06, 0.5, 0.16, C(0xb3b6b1)); for (const q of [-0.72, 0.72]) bx(0, 0.24, q, 3.06, 0.12, 0.09, C(0x6a5a4c), B.metal);
      if (n % 7 === 3 && s.x > 0 && s.z > 0 && s.x < N && s.z < N && clear(s.x, s.z, 1) && rdist[Math.floor(s.z) * N + Math.floor(s.x)] > 0.8) { curBid = 0; B.concrete.geo(cyl(0.62, 0.7, 5, 18), M4(s.x, 2.5, s.z), C(0x9a9d99)); blockOut(s.x - 0.65, s.z - 0.65, s.x + 0.65, s.z + 0.65, 5); curBid = bid; }
    }
  }
  // a stalled train just outside the station
  const st = buildings.find(b => b.station), line = MAP.rails[0]; if (st && line) { let k = 0; for (const s of samples({ p: line }, 0.5)) { if (s.x < st.x - 38 || k >= 2 || buildingAt(s.x, s.z)) continue; if ((s.x - st.x + 38) < k * 17) continue; at(s.x, s.z); curBid = cover([0, 1, 2, 3, 4].map(q => [s.x + q * 3.3 - 0.4, 6.2, s.z - 1.4, s.x + q * 3.3 + 3.2, 9, s.z + 1.4])); const m = M4(s.x + 8, Y + 1.75, s.z, 0, Math.atan2(-s.dz, s.dx)), bx = (lx, ly, lz, sx, sy, sz, c, bt = B.metal) => bt.geo(boxUv(sx, sy, sz, bt.tile, k * 0.37), m.clone().multiply(M4(lx, ly, lz)), c); bx(0, 0, 0, 16.4, 2.5, 2.5, C(0xd4d8d8)); bx(0, 1.32, 0, 16, 0.2, 2.1, C(0x9aa0a2)); bx(0, -0.7, 0, 16.44, 0.4, 2.54, C(0x2a5aa8)); bx(0, 0.35, 0, 15.6, 0.8, 2.56, C(0x9fd4ff, 0.5), B.emit); k++; } }
  curBid = 0;
}
function border() {
  for (const [side, dx, dz] of SIDES) for (let i = 0; i < N; i += 2.5) {
    const h = dx === 0, x = h ? i + 1.2 : dx > 0 ? N - 0.2 : 0.2, z = h ? (dz > 0 ? N - 0.2 : 0.2) : i + 1.2; if (buildingAt(Math.min(N - 0.1, x), Math.min(N - 0.1, z))) continue; at(x, z);
    const X = h ? 1.22 : 0.2, Z = h ? 0.2 : 1.22; B.concrete.box(x - X, 0, z - Z, x + X, 1, z + Z, C(0x98968e)); B.metal.box(x - 0.03, 1, z - 0.03, x + 0.03, 2.7, z + 0.03, C(0x3a4043)); for (const y of [1.4, 1.9, 2.4]) B.metal.box(x - (h ? 1.25 : 0.015), y, z - (h ? 0.015 : 1.25), x + (h ? 1.25 : 0.015), y + 0.03, z + (h ? 0.015 : 1.25), C(0x59605f));
  }
  // the rest of the city on each side, hidden when it would sit between camera and player
  const mat = new THREE.MeshStandardMaterial({ ...farWall(HK), vertexColors: true, roughness: 0.95, emissive: 0xffffff, emissiveIntensity: 1.1 }), sides = [], T = 25.6;
  for (const [, dx, dz] of SIDES) {
    const b = new Batch(T), block = (x0, y0, z0, x1, y1, z1, c, plain) => { // whole windows on the walls, bare wall on the rest
      const o = b.u.length / 2, du = Math.floor(R() * 10) / 10, dv = Math.floor(R() * 8) / 8; b.box(x0, y0, z0, x1, y1, z1, c);
      for (let i = o; i < b.u.length / 2; i++) { const f = (i - o) >> 2, bare = plain || f === 2 || f === 3; b.u[i * 2] = bare ? 0.005 : (f < 2 ? b.p[i * 3 + 2] - z0 : b.p[i * 3] - x0) / T + du; b.u[i * 2 + 1] = bare ? 0.06 : b.p[i * 3 + 1] / T + dv; }
    };
    for (let i = -30; i < N + 30;) {
      const w = (4 + Math.floor(R() * 4)) * 2.56, d = 12.8, h = (Math.floor(HK ? 6 : 3) + Math.floor(R() * 8)) * 3.2, o = 9 + R() * 5, c = C(pick(HK ? [0x8f8a80, 0x7d8a86, 0x9a8a78, 0x86807c, 0x6f7a80] : [0x7a7f82, 0x8a6a58, 0x8f8c84, 0x5f6a70]), 0.8), e = C(0x8a877f, 0.8);
      const x = dz ? i : dx < 0 ? -o - d : N + o, z = dz ? dz < 0 ? -o - d : N + o : i, x1 = x + (dz ? w : d), z1 = z + (dz ? d : w); block(x, 0, z, x1, h, z1, c); block(x - 0.3, h, z - 0.3, x1 + 0.3, h + 0.7, z1 + 0.3, e, true);
      for (const [p, q] of [[x, z], [x1, z], [x, z1], [x1, z1]]) block(p - 0.35, 0, q - 0.35, p + 0.35, h, q + 0.35, c, true); // corner piers
      const a = x + 1 + R() * 3, s = z + 1 + R() * 3; block(a, h, s, a + 4.5, h + 3, s + 3.6, e, true); if (HK) for (const k of [0, 1]) b.geo(cyl(0.8, 0.8, 1.5, 12), M4(a + 1.2 + k * 2, h + 3.75, s + 1.8), e); i += w + 2;
    }
    const m = b.mesh(mat, false, false); m.userData.dir = [dx, dz]; sides.push(m);
  }
  return sides;
}

// ---------- ground: one plane, with roads, kerbs and paint blended in from masks drawn from the map ----------
function groundPlane() {
  const mask = (px, draw) => { const c = document.createElement('canvas'); c.width = c.height = Math.min(4096, N * px); const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.scale(c.width / N, c.width / N); draw(g); const t = new THREE.CanvasTexture(c); t.flipY = false; t.anisotropy = 8; return t; };
  const path = (g, p) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); };
  const cars = ROADS.filter(r => !isPed(r)), real = cars.filter(r => r.k !== 'service');
  const A = mask(HK ? 18 : 14, g => { // R road, G white paint, B yellow paint
    g.lineJoin = 'round'; g.globalCompositeOperation = 'lighter'; const lay = document.createElement('canvas'); lay.width = lay.height = g.canvas.width; const q = lay.getContext('2d'); q.scale(lay.width / N, lay.width / N); q.lineJoin = 'round';
    q.strokeStyle = '#f00'; for (const r of cars) { path(q, r.p); q.lineWidth = r.w; q.stroke(); } LM.ground('road', q); g.drawImage(lay, 0, 0, N, N); q.clearRect(0, 0, N, N);
    for (const r of real) if (r.w >= 7) { path(q, r.p); if (r.one || HK && r.w >= 11) { q.strokeStyle = '#0f0'; q.setLineDash([2.2, 3.4]); q.lineWidth = 0.13; q.stroke(); } else if (HK) { q.strokeStyle = '#0f0'; q.setLineDash([3, 2]); q.lineWidth = 0.12; q.stroke(); } else { q.strokeStyle = '#00f'; q.setLineDash([]); q.lineWidth = 0.4; q.stroke(); q.globalCompositeOperation = 'destination-out'; q.lineWidth = 0.16; q.stroke(); q.globalCompositeOperation = 'source-over'; } }
    q.globalCompositeOperation = 'destination-out'; for (const j of JUNC) { q.beginPath(); q.arc(j.x, j.z, Math.max(...j.rs.map(r => r.w)) / 2 + 3.4, 0, 7); q.fill(); } q.globalCompositeOperation = 'source-over';
    const flat = () => { g.drawImage(lay, 0, 0, N, N); q.clearRect(0, 0, N, N); q.setLineDash([]); q.globalCompositeOperation = 'source-over'; }; flat();
    if (HK) { q.strokeStyle = '#00f'; [0.3, 0.58, 0.86, 1.14].forEach((d, i) => { q.globalCompositeOperation = i & 1 ? 'destination-out' : 'source-over'; for (const r of real) { path(q, r.p); q.lineWidth = r.w - d; q.stroke(); } }); flat(); } // double yellow lines along the kerb
    paintRoads(q, HK, JUNC, real, samples, (x, z, ...o) => { if (x > 0 && z > 0 && x < N && z < N) { at(x, z); mark(x, z, ...o); } });
    LM.ground('paint', q); g.drawImage(lay, 0, 0, N, N);
  });
  const D = mask(7, g => { // R grass, G kerb, B pedestrian paving
    g.lineJoin = 'round'; const layer = (f) => { const c = document.createElement('canvas'); c.width = c.height = g.canvas.width; const q = c.getContext('2d'); q.lineJoin = 'round'; q.scale(c.width / N, c.width / N); f(q); g.globalCompositeOperation = 'lighter'; g.drawImage(c, 0, 0, N, N); };
    layer(q => { q.strokeStyle = '#0f0'; for (const r of cars) { path(q, r.p); q.lineWidth = r.w + 0.62; q.stroke(); } q.globalCompositeOperation = 'destination-out'; for (const r of cars) { path(q, r.p); q.lineWidth = r.w; q.stroke(); } LM.ground('kerb', q); });
    layer(q => { q.fillStyle = '#f00'; for (const p of MAP.parks) { path(q, p); q.fill(); } if (!HK) { const c = document.createElement('canvas'); c.width = c.height = N; const k = c.getContext('2d'); k.fillStyle = '#f00'; for (const [x0, z0, x1, z1] of rects([...outdoors].filter(i => rdist[i] > 5.5))) k.fillRect(x0, z0, x1 - x0, z1 - z0); q.drawImage(c, 0, 0, N, N); } q.globalCompositeOperation = 'destination-out'; for (const r of ROADS) { path(q, r.p); q.lineWidth = r.w + 3; q.stroke(); } LM.ground('bare', q); });
    layer(q => { q.strokeStyle = '#00f'; for (const r of ROADS) if (isPed(r)) { path(q, r.p); q.lineWidth = r.w; q.stroke(); } LM.ground('brick', q); });
  });
  const E = 60, g = new THREE.PlaneGeometry(N + 2 * E, N + 2 * E).rotateX(-Math.PI / 2).translate(N / 2, 0, N / 2), uv = g.attributes.uv, pos = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 2.7, pos.getZ(i) / 2.7);
  const tall = new Uint8Array(NN); for (const b of buildings) for (const [l, cells] of [[b.l, b.cells], ...b.towers.map(t => [t.l, t.cells])]) for (const i of cells) tall[i] = Math.max(tall[i], Math.min(CAP, l) * H);
  const mesh = new THREE.Mesh(g, groundMaterial(A, D, own, N, tall, HK ? 2 : 1)); mesh.receiveShadow = true; return mesh;
}

let IN = []; const inLevel = L => { CP = IN[L] ??= new Copies(); };
let mats, sceneRef; const quiet = ['emit', 'glass', 'grass', 'neon', 'pane', 'decal', 'board', 'paint'];
const meshes = (set, into) => { for (const k in set) if (set[k].p.length) { const m = set[k].mesh(mats[k], !quiet.includes(k), !['emit', 'glass', 'neon', 'pane'].includes(k)); if (k === 'neon') m.renderOrder = 1; into.add(m); } };
// What the view opens up round the player: the room, the next one from its doorway, and a stairwell together with its landing.
let zoneWas = { b: null, L: -1, rooms: new Set(), shafts: new Set() };
export function zone(b, L, x, z, fx, fz) {
  const p = b.plans?.[L]; if (!p) return null; const i = Math.floor(z) * N + Math.floor(x), was = zoneWas.b === b && zoneWas.L === L ? zoneWas : null, rooms = new Set(), shafts = new Set(), k = p.at.get(i); if (k !== undefined) rooms.add(k);
  b.shafts.forEach((s, n) => {
    const [u, v] = s.ax ? [z, x] : [x, z], d = Math.hypot(Math.max(s.u - u, 0, u - s.u - 4), Math.max(s.v - v, 0, v - s.v - 5)), on = d === 0; if (!on && !(p.land.has(i) && d < (was?.shafts.has(n) ? 2.6 : 2))) return;
    shafts.add(n); if (on) for (const j of landingOf(s, L)) if (p.at.has(j)) rooms.add(p.at.get(j));
  });
  for (const o of p.open) {
    const other = o.a === k ? o.b : o.b === k ? o.a : -1; if (other < 0) continue; const m = o.ax ? x : z, f = o.ax ? z : x, dm = Math.max(o.a0 - m, 0, m - o.a1), df = o.f - f, d = Math.hypot(dm, df);
    if (d < 0.7 || was?.rooms.has(other) && d < 1.5 || d < 1.5 && (o.ax ? fz : fx) * Math.sign(df) > 0.35) rooms.add(other);
  }
  zoneWas = { b, L, rooms, shafts };
  return { key: [...rooms].sort((a, c) => a - c) + '/' + [...shafts], cells() { const o = new Set(); for (const r of rooms) for (const i of p.rooms[r].cells) o.add(i); for (const n of shafts) { const s = b.shafts[n]; for (let q = 0; q < 5; q++) for (let c = 0; c < 4; c++) o.add(cellUV(s.ax, s.u + c, s.v + q)); } return o; } };
}
// The walls of a storey as panels: straight stretches with one room all along on either side. ax 1 runs along x at z = f, ax 0 along z at x = f.
// px: what a panel switches off in cut.uWallT. Red: a cell's west edge, green: its north edge, blue: whatever is fixed to the outside of a wall above this cell.
function panels(b, L) {
  const p = b.plans[L]; if (p.panels) return p.panels; const code = i => p.stair.has(i) ? -1 : p.at.get(i), es = [];
  for (const [ax, f, s, e, lo, hi] of p.walls) for (let t = s; t < e; t++) es.push([ax, f, t, lo, hi]);
  for (const r of b.runs) for (let a = r.a0; a < r.a1; a++) { const k = code(cellIn(r, a)); es.push(SG[r.s] > 0 ? [+along(r), r.c, a, k, -2] : [+along(r), r.c, a, -2, k]); }
  es.sort((q, r) => q[0] - r[0] || q[1] - r[1] || q[2] - r[2]); const key = (ax, f, t) => ax * 1e6 + f * 1000 + t, has = new Set(es.map(q => key(q[0], q[1], q[2]))), out = [];
  for (const [ax, f, t, lo, hi] of es) { const q = out.at(-1); if (q && q.ax === ax && q.f === f && q.e === t && q.lo === lo && q.hi === hi) q.e++; else out.push({ ax, f, s: t, e: t + 1, lo, hi, px: [] }); }
  for (const q of out) {
    const { ax, f, s, e } = q, put = (u, v, k) => { const x = ax ? u : v, z = ax ? v : u; if (x >= 0 && z >= 0 && x < N && z < N) q.px.push((z * N + x) * 4 + k); };
    for (let t = s; t < e; t++) { put(t, f, ax); if (q.lo === -2) { put(t, f - 1, 2); put(t, f - 2, 2); } if (q.hi === -2) { put(t, f, 2); put(t, f + 1, 2); } }
    for (let t = s; t <= e; t++) for (const v of [f - 1, f]) if (!has.has(key(1 - ax, t, v))) put(t, v, 1 - ax); // the sides of windows and doorways face along the wall
  }
  return p.panels = out;
}
// The panels that stand between those cells and the camera, which is in direction (cx, cz).
export function inFront(b, L, cells, cx, cz) {
  return panels(b, L).filter(({ ax, f, s, e }) => {
    const c = ax ? cz : cx, k = c > 0 ? f - 1 : f; if (Math.abs(c) < 0.2) return false; let n = 0;
    for (let t = s; t < e; t++) {
      if (cells.has(ax ? k * N + t : t * N + k)) return true; const x = ax ? t + 0.5 : f, z = ax ? f : t + 0.5; // right behind it, or a little further on
      for (let d = 0.7; d < 2.4; d += 0.55) if (cells.has(Math.floor(z - cz * d) * N + Math.floor(x - cx * d))) { n++; break; }
    }
    return n >= Math.min(2, Math.max(1, (e - s) * 0.4));
  });
}
// Interior geometry is made on demand: the collision data already exists, this only draws it.
export function showInterior(b, on, level = -1) {
  if (!b.open) return; if (on && !b.group) { B = newSet(); IN = []; curBid = b.id; seed = b.id * 7919; b.todo.forEach(f => f()); b.todo = null; curBid = 0; b.group = new THREE.Group(); meshes(B, b.group); b.lv = []; IN.forEach((c, L) => { const g = b.lv[L] = new THREE.Group(); g.userData.bare = true; c.flush(g); b.group.add(g); }); sceneRef.add(b.group); }
  if (b.group) { b.group.visible = on; b.lv.forEach((g, L) => { g.visible = L * H < cutData[b.id] - 0.3 && (level < 0 || L === level || L === level - 1); }); }
}
export function buildWorld(scene) {
  sceneRef = scene; footprints(); street(); buildings.forEach(plan); crateOdds = 95 / Math.max(1, buildings.reduce((s, b) => s + (b.area < 900 ? b.floors : 0), 0)); buildings.forEach(building);
  let tid = buildings.length; for (const b of buildings) {
    const per = [...new Set(b.runs.flatMap(r => { const o = []; for (let a = r.a0; a < r.a1; a++) o.push(cellIn(r, a)); return o; }))].map(i => [i % N + 0.5, (i / N | 0) + 0.5]); blockers.push({ id: b.id, b, cells: b.cells, walls: outline(b.runs, b.open ? b.doors : []), per, top: Math.min(b.l, CAP) * H + 5, y0: 0 });
    for (const t of b.towers) { const runs = runsOf(t.cells).map(r => ({ ...r, nb: r.nb === b.id ? 0 : r.nb })), base = Math.min(b.l, CAP); if (Math.min(t.l, CAP) <= base) continue; facade(b, { cells: t.cells, runs, from: base, to: t.l, bid: ++tid, main: false }); blockers.push({ id: tid, parent: b.id, cells: t.cells, walls: outline(runs), per: runs.flatMap(r => { const o = []; for (let a = r.a0; a < r.a1; a++) { const i = cellIn(r, a); o.push([i % N + 0.5, (i / N | 0) + 0.5]); } return o; }), top: Math.min(t.l, CAP) * H + 5, y0: base * H }); }
  }
  LM.build(); dressing(); for (const o of covers) { const e = k => o.boxes.map(b => b[k]), x0 = Math.min(...e(0)), z0 = Math.min(...e(2)), x1 = Math.max(...e(3)), z1 = Math.max(...e(5)); o.x = (x0 + x1) / 2; o.z = (z0 + z1) / 2; o.r = Math.hypot(x1 - x0, z1 - z0) / 2; } const skyline = border(); skyline.forEach(m => scene.add(m)); scene.add(groundPlane());
  // keep only crates the player can walk to
  flow(id(0, Math.floor(spawn.x), Math.floor(spawn.z)), 1e8); for (let i = crates.length - 1; i >= 0; i--) { const c = crates[i], k = id(c.level, Math.floor(c.x), Math.floor(c.z)); if (![1, -1, N, -N].some(o => dist[k + o] < 1e8)) crates.splice(i, 1); }
  for (let i = stores.length - 1; i >= 0; i--) { const c = stores[i]; let ok = false; for (let z = Math.floor(c.z0) - 1; z <= Math.floor(c.z1) + 1 && !ok; z++) for (let x = Math.floor(c.x0) - 1; x <= Math.floor(c.x1) + 1; x++) if (x >= 0 && z >= 0 && x < N && z < N && dist[id(c.level, x, z)] < 1e8) { ok = true; break; } if (!ok) stores.splice(i, 1); }
  const bt = new THREE.DataTexture(Float32Array.from(own), N, N, THREE.RedFormat, THREE.FloatType); bt.needsUpdate = true; cut.uBidT.value = bt; cut.uN.value = N; cut.uWallT.value = new THREE.DataTexture(new Uint8Array(NN * 4), N, N); cut.uWallT.value.needsUpdate = true;
  const std = (t, o = {}) => { const x = textures[t](); return patch(new THREE.MeshStandardMaterial({ ...x, vertexColors: true, roughness: 1, metalness: 0, ...o })); };
  mats = { brick: std('brick'), plaster: std('plaster'), concrete: std('concrete'), wood: std('wood'), tile: std('tile'), roof: std('roof'), grass: std('grass'), prop: std('prop'), metal: std('metal', { metalness: 0.3, roughness: 0.75 }), mosaic: std('mosaic', { roughness: 0.6 }), shutter: std('shutter', { metalness: 0.3, roughness: 0.8 }) };
  Object.assign(mats, cityMaterials(patch, HK)); mats.mark = LM.material(); // pane, decal, glass, leaf, board, paint
  mats.emit = patch(new THREE.MeshBasicMaterial({ vertexColors: true }), { solid: false });
  const at_ = new THREE.CanvasTexture(atlas); at_.colorSpace = THREE.SRGBColorSpace; at_.anisotropy = 8; mats.neon = patch(new THREE.MeshBasicMaterial({ map: at_, vertexColors: true }), { solid: false });
  for (const k in TIE) if (mats[k]) mats[k].tie.value = TIE[k];
  overhangs(); for (const s of chunks.values()) meshes(s, scene); chunks.clear(); for (const c of props.values()) c.flush(scene); props.clear(); scene.add(D.sunStop());
  // light cones under the lamps
  const cm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true, side: THREE.DoubleSide, forceSinglePass: true, uniforms: { k: { value: 1 } }, vertexShader: 'varying float h; varying vec3 n, v; void main(){ h = position.y / 4.9 + .5; vec4 w = modelViewMatrix * instanceMatrix * vec4(position, 1.); n = normalMatrix * mat3(instanceMatrix) * normal; v = -w.xyz; gl_Position = projectionMatrix * w; }', fragmentShader: 'uniform float k; varying float h; varying vec3 n, v; void main(){ float f = clamp(abs(dot(normalize(n), normalize(v))), 0., 1.); gl_FragColor = vec4(vec3(1., .62, .3) * pow(f, 2.2) * pow(max(h, 0.), 1.8) * .16 * k, 0.); }' });
  const cg = new THREE.CylinderGeometry(0.15, 2.3, 4.9, 28, 1, true), ci = new THREE.InstancedMesh(cg, cm, cones.length); cones.forEach(([x, z], i) => ci.setMatrixAt(i, M4(x, 2.42, z))); ci.frustumCulled = false; scene.add(ci);
  const mist = new Batch(1), open = [...outdoors]; for (const [a, c, e, f] of [...rects(open), [-14, -14, N + 14, 0], [-14, N, N + 14, N + 14], [-14, 0, 0, N], [N, 0, N + 14, N]]) topQ(mist, [a, c, e, f], 0.55, [1, 1, 1]);
  const mm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, col: { value: new THREE.Color() } }, vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `uniform float t; uniform vec3 col; varying vec2 p;
    float h(vec2 a){ return fract(sin(dot(a, vec2(12.9898, 78.233))) * 43758.5453); } float n(vec2 a){ vec2 i = floor(a), f = fract(a); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
    void main(){ vec2 q = p * .11 + vec2(t * .05, t * .02); float f = n(q) * .5 + n(q * 2.1 - t * .04) * .3 + n(q * 4.3 + t * .06) * .2; gl_FragColor = vec4(col, smoothstep(.4, .85, f) * .2); }` });
  const mMesh = mist.mesh(mm, false, false); mMesh.renderOrder = 2; scene.add(mMesh);
  // barricade planks
  for (const d of doors) for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.24, 0.07), mats.barr ??= patch(new THREE.MeshStandardMaterial({ map: mats.wood.map, normalMap: mats.wood.normalMap, color: 0x9c7850, roughness: 0.85 }), { byPos: true })); m.position.set(d.x, 0.55 + i * 0.55, d.z); m.rotation.set(0, d.alongX ? 0 : Math.PI / 2, 0); m.rotateZ((i - 1) * 0.11); m.castShadow = m.receiveShadow = true; m.visible = false; d.meshes.push(m); scene.add(m); }
  return { mats, skyline, mist: mm, cones: cm };
}
