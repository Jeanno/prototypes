// Floor plans. Pure grid logic: cells in, rooms and doors out. Must stay deterministic, every co-op client runs it.
// 1. corridors grow from the stair landing and street doors; 2. what is left is cut into units (flat, office, shop);
// 3. small rooms are carved out of a unit's corners, so each one opens onto the unit's main room.
let N = 0; export const setGrid = n => { N = n; };

export const near4 = i => { const x = i % N, o = []; if (x) o.push(i - 1); if (x < N - 1) o.push(i + 1); if (i >= N) o.push(i - N); if (i < N * N - N) o.push(i + N); return o; };
const bbox = cells => { let x0 = N, z0 = N, x1 = 0, z1 = 0; for (const i of cells) { const x = i % N, z = i / N | 0; x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x + 1); z1 = Math.max(z1, z + 1); } return [x0, z0, x1, z1]; };
function comps(cells) { const s = new Set(cells), out = []; for (const i of cells) { if (!s.delete(i)) continue; const q = [i]; for (let k = 0; k < q.length; k++) for (const j of near4(q[k])) if (s.delete(j)) q.push(j); out.push(q); } return out.sort((a, b) => b.length - a.length); }
const touches = (cells, set) => { let n = 0; for (const i of cells) if (near4(i).some(j => set.has(j))) n++; return n; };

// Shortest path, w cells wide, from one set to another through `avail`.
function pathTo(from, to, avail, w) {
  const block = i => { const o = []; if (i % N + w > N) return null; for (let a = 0; a < w; a++) for (let c = 0; c < w; c++) { const j = i + c * N + a; if (!avail.has(j)) return null; o.push(j); } return o; };
  const prev = new Map(), q = []; for (const i of from) for (let a = 0; a < w; a++) for (let c = 0; c < w; c++) { const j = i - c * N - a; if (j >= 0 && !prev.has(j) && block(j)) { prev.set(j, -1); q.push(j); } }
  for (let k = 0; k < q.length; k++) {
    if (block(q[k]).some(j => to.has(j))) { const out = []; for (let i = q[k]; i >= 0; i = prev.get(i)) out.push(...block(i)); return out; }
    for (const j of near4(q[k])) if (!prev.has(j) && block(j)) { prev.set(j, q[k]); q.push(j); }
  }
  return w > 1 ? pathTo(from, to, avail, w - 1) : null;
}
function corridors(avail, landing, entries, { width, gap, bandFrom }, area) {
  const K = new Set(landing.filter(i => avail.has(i))), [x0, z0, x1, z1] = bbox(avail), ax = x1 - x0 >= z1 - z0, short = ax ? z1 - z0 : x1 - x0, lo = ax ? z0 : x0;
  const band = (alongX, at) => { for (const i of avail) { const v = alongX ? i / N | 0 : i % N; if (v >= at && v < at + width) K.add(i); } };
  if (area >= bandFrom && short >= width + 6) {
    const n = Math.max(1, Math.round(short / gap)), L = landing.length ? bbox(landing) : null, l0 = L ? (ax ? L[1] : L[0]) : -99, l1 = L ? (ax ? L[3] : L[2]) : -99;
    for (let k = 0; k < n; k++) { let at = Math.round(lo + short * (k + 0.5) / n - width / 2); if (L && Math.abs((l0 + l1) / 2 - at - width / 2) < gap / 3) at = Math.min(Math.max(at, l0), Math.max(l0, l1 - width)); band(ax, at); }
    if (n > 1) band(!ax, L ? (ax ? L[0] : L[1]) : Math.round((ax ? x0 + x1 : z0 + z1) / 2 - width / 2));
  }
  for (const e of entries) { if (!K.size) { e.forEach(i => K.add(i)); continue; } const p = pathTo(e, K, avail, Math.min(width, 4)); if (p) p.forEach(i => K.add(i)); }
  for (let t = 0; t < 12; t++) { const c = comps([...K]); if (c.length < 2) break; const rest = new Set(K); c[c.length - 1].forEach(i => rest.delete(i)); const p = pathTo(c[c.length - 1], rest, avail, 2); if (p) p.forEach(i => K.add(i)); else c[c.length - 1].forEach(i => K.delete(i)); }
  return K;
}
function split(cells, target, K, out = []) {
  const n = cells.length; if (n < target * 1.45) { out.push(cells); return out; }
  const [x0, z0, x1, z1] = bbox(cells), parts = Math.max(2, Math.round(n / target)), f = (parts >> 1) / parts; let best = null;
  for (const ax of [x1 - x0 >= z1 - z0, x1 - x0 < z1 - z0]) {
    const lo = ax ? x0 : z0, hi = ax ? x1 : z1; for (let c = lo + 3; c <= hi - 3; c++) {
      const a = [], b = []; for (const i of cells) ((ax ? i % N : i / N | 0) < c ? a : b).push(i); if (a.length < target * 0.35 || b.length < target * 0.35) continue;
      let k = Math.abs(a.length / n - f) * 10 + (comps(a).length + comps(b).length - 2) * 6; if (K.size) { if (touches(a, K) < 2) k += 8; if (touches(b, K) < 2) k += 8; } if (ax !== (x1 - x0 >= z1 - z0)) k += 2; if (!best || k < best.k) best = { k, a, b };
    }
  }
  if (!best) { out.push(cells); return out; } for (const p of [best.a, best.b]) for (const c of comps(p)) split(c, target, K, out); return out;
}
// Takes a w x d rectangle out of a unit's corner, keeping the rest in one roomy piece. sizes: preferred first.
function carve(unit, sizes, { K, far, outer, inside }) {
  const s = new Set(unit), [x0, z0, x1, z1] = bbox(unit);
  for (const [w0, d0] of sizes) {
    const c = []; for (const [w, d] of w0 === d0 ? [[w0, d0]] : [[w0, d0], [d0, w0]]) for (let z = z0; z + d <= z1; z++) next: for (let x = x0; x + w <= x1; x++) {
      const r = []; for (let a = 0; a < w; a++) for (let q = 0; q < d; q++) { const i = (z + q) * N + x + a; if (!s.has(i)) continue next; r.push(i); }
      const R = new Set(r); let free = 0, out = 0, hall = 0; for (const i of r) for (const j of near4(i)) if (!R.has(j)) { if (s.has(j)) free++; else if (K.has(j)) hall++; else if (!inside(j)) out++; }
      if (!free) continue; let k = free * 1.0 + hall * 0.8 - (outer || 0) * out * 0.35; if (far) { let m = 1e9; for (const f of far) m = Math.min(m, Math.hypot(x + w / 2 - f % N, z + d / 2 - (f / N | 0))); k -= m * 0.35; } c.push({ k, r, R });
    }
    c.sort((a, b) => a.k - b.k); for (let t = 0; t < Math.min(24, c.length); t++) {
      const rest = unit.filter(i => !c[t].R.has(i)), m = new Set(rest); if (rest.length < 9 || comps(rest).length > 1 || K.size && touches(rest, K) < 2) continue;
      const thin = rest.filter(i => ![[0, 1, N, N + 1], [0, -1, N, N - 1], [0, 1, -N, 1 - N], [0, -1, -N, -N - 1]].some(o => o.every(q => m.has(i + q)))).length; if (thin) continue;
      return [c[t].r, rest];
    }
  }
  return null;
}
// Straight stretches of border between two rooms: {ax (runs along x), f (fixed line), a0, a1}.
function borders(A, inB) {
  const e = []; for (const i of A) { const x = i % N, z = i / N | 0; if (z && inB(i - N)) e.push([1, z, x]); if (z < N - 1 && inB(i + N)) e.push([1, z + 1, x]); if (x && inB(i - 1)) e.push([0, x, z]); if (x < N - 1 && inB(i + 1)) e.push([0, x + 1, z]); }
  e.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]); const o = []; let r = null; for (const [ax, f, a] of e) { if (r && r.ax === ax && r.f === f && r.a1 === a) r.a1++; else o.push(r = { ax, f, a0: a, a1: a + 1 }); } return o.sort((p, q) => q.a1 - q.a0 - p.a1 + p.a0);
}

const SPEC = {
  home: { width: 2, gap: 20, bandFrom: 150 }, office: { width: 2, gap: 24, bandFrom: 190 }, mall: { width: 6, gap: 34, bandFrom: 0 },
  shop: null, diner: null, station: null, // one open floor, entered from the street
};
export function floorPlan({ cells, stair, landing, entries, kind, R, unit }) {
  const mine = new Set(cells), avail = new Set(cells.filter(i => !stair.has(i))), spec = SPEC[kind], area = cells.length, inside = i => mine.has(i), rooms = [], doors = [];
  const K = spec ? corridors(avail, landing, entries, spec, area) : new Set(), add = (type, c, unitId) => { rooms.push({ type, cells: c, unit: unitId }); return rooms.length - 1; };
  const link = (a, b, w, mode) => doors.push({ a, b, w, mode });
  if (K.size) add('hall', [...K]);
  const zones = comps([...avail].filter(i => !K.has(i))).flatMap(c => c.length < 9 ? [c] : split(c, spec ? unit : 1e9, K)), entry = entries.flat(), far = entry.length ? entry : landing;
  for (let zone of zones) {
    // Slivers join the hall, or the room next to them.
    if (zone.length < 9) { const h = touches(zone, K) ? 0 : rooms.findIndex(r => touches(zone, new Set(r.cells))); if (h >= 0) { rooms[h].cells.push(...zone); if (!h && K.size) zone.forEach(i => K.add(i)); continue; } }
    const id = rooms.length, n = zone.length, subs = [], cut = (type, sizes, o = {}) => { const r = carve(zone, sizes, { K, inside, ...o }); if (r) { subs.push([type, r[0]]); zone = r[1]; } return !!r; };
    let main = kind;
    if (kind === 'home') {
      main = n < 34 ? 'studio' : 'living'; if (n >= 14) cut('bath', n > 60 ? [[2, 3], [2, 2]] : [[2, 2]], { outer: 0 });
      if (n >= 34) cut('kitchen', n > 60 ? [[3, 3], [2, 4], [2, 3]] : [[2, 3], [2, 2]], { outer: 0.6 }); for (let k = 0; k < (n >= 76 ? 2 : n >= 26 ? 1 : 0); k++) cut('bedroom', n > 52 ? [[4, 4], [3, 4], [3, 3]] : [[3, 3], [2, 3]], { outer: 1 });
      if (n >= 100) cut('bedroom', [[3, 4], [3, 3]], { outer: 1 });
    } else if (kind === 'office') {
      main = n < 26 ? (R() < 0.5 ? 'manager' : 'storage') : 'office'; if (n >= 60) cut(R() < 0.6 ? 'meeting' : 'break', [[4, 5], [4, 4], [3, 4]], { outer: 1 }); if (n >= 45) cut('manager', [[3, 4], [3, 3]], { outer: 1 }); if (n >= 85) cut('bath', [[2, 3], [2, 2]]); if (n >= 110) cut('storage', [[3, 3], [2, 3]]);
    } else if (kind === 'mall') { main = ['clothes', 'electronics', 'grocery', 'diner', 'clothes', 'pharmacy'][Math.floor(R() * 6)]; if (n >= 90) cut(main === 'diner' ? 'cook' : 'storage', [[3, 5], [3, 4], [3, 3]], { far: K }); }
    else if (kind === 'station') { if (n > 150) { cut('manager', [[4, 5], [3, 4]], { far }); cut('storage', [[3, 4], [3, 3]], { far }); cut('bath', [[2, 3]], { far }); } }
    else { main = kind === 'diner' ? 'diner' : ['grocery', 'grocery', 'pharmacy', 'electronics', 'clothes'][Math.floor(R() * 5)]; const big = n > 130; if (n >= 40) cut(kind === 'diner' ? 'cook' : 'storage', big ? [[4, 6], [4, 5], [3, 5], [3, 4]] : [[3, 4], [3, 3], [2, 3]], { far }); if (n >= 60) cut('bath', [[2, 2]], { far }); if (big && kind === 'shop') cut('manager', [[3, 4], [3, 3]], { far }); }
    const m = add(main, zone, id); if (K.size) link(m, 0, kind === 'mall' ? 4 : kind === 'office' && n > 40 ? 2 : 1, 'main'); for (const [t, c] of subs) link(add(t, c, id), m, 1, 'sub');
  }
  const at = new Map(); rooms.forEach((r, k) => r.cells.forEach(i => at.set(i, k)));
  // Openings: a stretch of border as wide as the door, away from corners when there is room.
  const open = []; const cutDoor = d => { const b = borders(rooms[d.a].cells, j => at.get(j) === d.b)[0]; if (!b) return false; const len = b.a1 - b.a0, w = Math.min(d.w, len), s = d.mode === 'main' ? b.a0 + ((len - w) >> 1) : len > w ? b.a0 + (R() < 0.5 ? Math.min(1, len - w) : Math.max(0, len - w - 1)) : b.a0; open.push({ ...b, a0: s, a1: s + w, a: d.a, b: d.b, mode: d.mode }); return true; };
  const joined = rooms.map((_, k) => k), root = k => joined[k] === k ? k : root(joined[k]); for (const d of doors) if (cutDoor(d)) joined[root(d.a)] = root(d.b);
  // Anything still cut off gets a door to whichever neighbour it shares most wall with.
  for (let t = 0; t < 40; t++) { const main = root(entry.length ? at.get(entry[0]) : landing.length ? at.get(landing[0]) : 0), k = rooms.findIndex((r, q) => root(q) !== main && r.cells.some(i => near4(i).some(j => at.has(j) && root(at.get(j)) === main))); if (k < 0) break; const n = {}; for (const i of rooms[k].cells) for (const j of near4(i)) if (at.has(j) && root(at.get(j)) === main) n[at.get(j)] = (n[at.get(j)] || 0) + 1; const o = +Object.entries(n).sort((p, q) => q[1] - p[1])[0][0]; cutDoor({ a: k, b: o, w: 1, mode: 'sub' }); joined[root(k)] = main; }
  return { rooms, at, open };
}
