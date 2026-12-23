// What the zombies know, and where they go because of it. Runs on the host only.
//
//   idle       wanders, or roams the streets with its pack
//   searching  walks to a lead (a noise, the last place it knew of), looks around, gives up
//   hunting    goes for z.prey; SENSE.lose seconds without seeing or hearing them and it is searching again
//
// So a zombie comes for a player only if it saw them, heard them, or was told by another one close by.
// z.alert is true while searching or hunting. Setting it from outside means: it knows about the nearest player.
import * as THREE from 'three';
import * as W from './world.js';

const { N, NL, H } = W, SIZE = N * N * NL, FAR = 65535;
const rnd = (a, b) => a + Math.random() * (b - a), lerp = (a, b, t) => a + (b - a) * t;

// Every number to balance it with. Metres and seconds.
export const SENSE = {
  // sight: always needs a clear line on the same storey
  day: 12, night: 9, torch: 4,        // how far; a lit torch or headlights add to it
  crouch: 0.55,                       // times that for a crouched player
  cone: -0.1, coneLow: 0.35,          // cosine of half the field of view, for a player standing and crouched
  close: 2.6, closeLow: 1.3,          // noticed from any side this close; furniture and cars don't hide a crouched player nearer than `close`
  low: 1.5,                           // furniture and cars up to this height hide a player only when crouched
  quick: 0.25, slow: 1.1, wary: 0.5,  // time to notice at arm's length and at the limit; times wary when already searching
  keep: 1.5,                          // a hunter keeps its prey in sight this much further, all round
  // hearing: a noise of r metres carries r metres along the way sound would walk (a shut door costs 8 of them)
  through: 8, muffle: 0.8, storey: 4, // from this loud also through walls: muffle * r metres straight, a storey counts as this many
  loud: 12,                           // from this loud they run to it, otherwise they walk
  // memory
  lose: 2.5, look: [5, 12], trip: 60, bang: 8, feed: 8,
  hurt: 10,                           // hit from within this: it knows who; from further: it knows from where
  // telling the others
  tell: 6, tellPack: 15,
  // packs roam from place to place near a player, at first up to err metres off, then closer
  err: 26, errMin: 9, shrink: 0.75, march: 90, stay: [2, 6], indoors: 0.25, force: 0.25,
  walk: 1.4, follow: 45,              // pace of a pack or a search; how far a route to a player reaches
};

// ---------- route maps ----------
// dir: which neighbour is the next step toward the source (1 to 8, 9 = the stairs). dist: ten times the metres left.
const OFF = [0, -1, 1, -N, N, -N - 1, 1 - N, N - 1, N + 1], DX = [0, -1, 1, 0, 0, -1, 1, -1, 1], DZ = [0, 0, 0, -1, 1, -1, -1, 1, 1], STAIRS = 9;
// Cost of crossing an edge by its flag: open, wall, boarded, closed, locked. 0 = no way through.
const ANY = [10, 0, 200, 80, 160], OPEN = [10, 0, 0, 0, 0];
const queue = Array.from({ length: 256 }, () => []);
const blank = () => ({ dir: new Uint8Array(SIZE), dist: new Uint16Array(SIZE) });
function flood(m, starts, max, cost) {
  const { dir, dist } = m, { walk, eW, eN, link } = W; dist.fill(FAR); let left = 0;
  const put = (i, d, c) => { if (d < dist[i]) { dist[i] = d; dir[i] = c; queue[d & 255].push(i); left++; } };
  for (const i of starts) put(i, 0, 0);
  for (let d = 0; left && d <= max; d++) {
    const q = queue[d & 255];
    for (let k = 0; k < q.length; k++) {
      const i = q[k]; left--; if (dist[i] !== d) continue;
      const w = walk[i - 1] ? eW[i] : 1, e = walk[i + 1] ? eW[i + 1] : 1, n = walk[i - N] ? eN[i] : 1, s = walk[i + N] ? eN[i + N] : 1;
      if (cost[w]) put(i - 1, d + cost[w], 2);
      if (cost[e]) put(i + 1, d + cost[e], 1);
      if (cost[n]) put(i - N, d + cost[n], 4);
      if (cost[s]) put(i + N, d + cost[s], 3);
      if (!w && !n && walk[i - N - 1] && !eN[i - 1] && !eW[i - N]) put(i - N - 1, d + 14, 8);
      if (!e && !n && walk[i - N + 1] && !eN[i + 1] && !eW[i - N + 1]) put(i - N + 1, d + 14, 7);
      if (!w && !s && walk[i + N - 1] && !eN[i + N - 1] && !eW[i + N]) put(i + N - 1, d + 14, 6);
      if (!e && !s && walk[i + N + 1] && !eN[i + N + 1] && !eW[i + N + 1]) put(i + N + 1, d + 14, 5);
      if (link[i] >= 0) put(link[i], d + 10, STAIRS);
    }
    q.length = 0;
  }
  if (left) for (const q of queue) q.length = 0;
}
const cell = (x, z, L) => W.id(L, Math.min(N - 1, Math.max(0, Math.floor(x))), Math.min(N - 1, Math.max(0, Math.floor(z))));
// The cell there, plus the free ones around it when something stands on it (a car, a counter).
function starts(x, z, L) {
  const c = cell(x, z, L), o = [c]; if (W.walk[c]) return o;
  for (let r = 1; r < 4 && o.length < 2; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
    if (Math.max(Math.abs(a), Math.abs(b)) !== r || x + a < 0 || z + b < 0 || x + a >= N || z + b >= N) continue;
    const i = cell(x + a, z + b, L); if (W.walk[i]) o.push(i);
  }
  return o;
}
const nextOf = (m, i) => { const c = m.dir[i]; return !c ? -1 : c === STAIRS ? W.link[i] : i + OFF[c]; };
// The shut door in the way of a step, if there is one.
function doorAt(i, c) {
  if (c === STAIRS) return null; const x = DX[c], z = DZ[c];
  return x && W.eW[x < 0 ? i : i + 1] > 1 && W.doorBetween(i, i + x) || z && W.eN[z < 0 ? i : i + N] > 1 && W.doorBetween(i, i + z * N) || null;
}

export class Senses {
  // o: zombies(), players() (the living ones), me(), cars(), dark(), found(z) (it just started hunting)
  constructor(o) {
    Object.assign(this, o); this.maps = []; this.live = new Map(); this.reset();
    W.flow(cell(W.spawn.x, W.spawn.z, 0), 1e8); this.reach = new Uint8Array(SIZE); for (let i = 0; i < SIZE; i++) this.reach[i] = W.dist[i] < 1e8 ? 1 : 0; // where one can walk at all, doors or not
    this.tall = new Uint8Array(SIZE); this.vans = new Set(); // cells with something on them that hides a standing player
    for (const [x0, y0, z0, x1, y1, z1] of W.shotBoxesAlong({ x: 0, z: 0 }, { x: 1, z: 1 }, N)) {
      const L = Math.min(NL - 1, Math.max(0, Math.floor((y0 + 0.3) / H))); if (y1 - L * H < SENSE.low) continue;
      for (let x = Math.max(0, Math.ceil(x0 - 0.5)); x + 0.5 <= x1 && x < N; x++) for (let z = Math.max(0, Math.ceil(z0 - 0.5)); z + 0.5 <= z1 && z < N; z++) this.tall[W.id(L, x, z)] = 1;
    }
  }
  reset() { this.t = this.vanT = 0; this.noises = []; this.packs = []; this.go = {}; for (const m of this.maps) m.used = -9; for (const m of this.live.values()) { m.at = -9; m.cell = -1; } }

  // A place to go, with the way there from everywhere within `reach` metres. Places close together share one.
  lead(x, z, L, reach, cost = ANY) {
    let old = null;
    for (const m of this.maps) {
      if (this.t - m.used > 1 || m.used > this.t) { if (!old || m.used < old.used) old = m; }
      else if (m.L === L && m.cost === cost && m.reach >= reach && Math.hypot(m.x - x, m.z - z) < 2.5) { m.used = this.t; m.bang = 0; return m; }
    }
    if (!old && this.maps.length > 23) return null;
    const m = { ...(old || blank()), x, z, L, reach, cost, used: this.t, bang: 0, at: 0 };
    if (old) { old.dir = old.dist = null; this.maps.splice(this.maps.indexOf(old), 1); }
    this.maps.push(m); flood(m, starts(x, z, L), reach * 10, cost); return m;
  }
  // The way to a player, kept up to date while something hunts them without a straight line.
  trail(p) {
    const k = p.id ?? -1; let m = this.live.get(k); if (!m) this.live.set(k, m = { ...blank(), cell: -1, at: -9 });
    const c = W.cellOf(p), age = this.t - m.at; if (age > 0.2 && c !== m.cell || age > 2) { flood(m, starts(p.x, p.z, p.level), SENSE.follow * 10, ANY); m.cell = c; m.at = this.t; }
    m.x = p.x; m.z = p.z; m.L = p.level; return m;
  }

  // ---------- what reaches them ----------
  hear(x, z, y, r, by = null) { // kept for the next frame; steps and automatic fire from one spot count once
    if (r < 1) return; const o = this.noises.find(o => Math.hypot(o.x - x, o.z - z) < 2.5 && Math.abs(o.y - y) < 2);
    if (!o) this.noises.push({ x, z, y, r, by }); else if (r >= o.r) Object.assign(o, { x, z, y, r, by: by || o.by });
  }
  listen({ x, z, y, r, by }) {
    const ears = []; let far = r + 4;
    for (const q of this.zombies()) {
      if (q.dead || q.prey && q.prey !== by) continue; const a = Math.hypot(q.x - x, q.z - z), b = Math.abs(q.y - y); if (a > r || b > r) continue;
      const thru = r >= SENSE.through && a + b / H * SENSE.storey < r * SENSE.muffle; if (thru) far = Math.max(far, SENSE.follow); ears.push([q, thru]);
    }
    if (!ears.length) return; const m = this.lead(x, z, Math.min(NL - 1, Math.max(0, Math.floor((y + 0.3) / H))), far); if (!m) return;
    for (const [q, thru] of ears) if (thru || m.dist[W.cellOf(q)] <= r * 10) { if (q.prey) q.lost = 0; else this.search(q, m, r >= SENSE.loud); }
  }
  // Can a zombie at x0, z0 see a player at x1, z1? Walls and shut doors block; furniture and parked cars do when they are taller than the player.
  sight(L, x0, z0, x1, z1, low) {
    const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 0.2), end = cell(x1, z1, L); let cx = Math.floor(x0), cz = Math.floor(z0); low &&= d > SENSE.close;
    for (let k = 1; k <= n; k++) {
      const x = Math.floor(x0 + (x1 - x0) * k / n), z = Math.floor(z0 + (z1 - z0) * k / n), i = W.id(L, x, z); if (x === cx && z === cz) continue;
      if (x !== cx && W.eW[W.id(L, Math.max(x, cx), cz)] || z !== cz && W.eN[W.id(L, x, Math.max(z, cz))]) return false;
      if (!W.walk[i] && i !== end && (low || this.tall[i] || this.vans.has(i))) return false; cx = x; cz = z;
    }
    return true;
  }
  look(z, dt) { // sight
    let best = null, bd = 1e9, bf = 1; const dark = this.dark();
    for (const p of this.players()) {
      if (p.level !== z.level) continue; const dx = p.x - z.x, dz = p.z - z.z, d = Math.hypot(dx, dz) + 1e-4, low = p.crouch > 0.5, mine = p === z.prey; if (d >= bd) continue;
      const far = ((dark ? SENSE.night : SENSE.day) + (p.torch || p.light || p.car?.beam ? SENSE.torch : 0)) * (low ? SENSE.crouch : 1) * (mine ? SENSE.keep : 1);
      if (d > far || !mine && d > (low ? SENSE.closeLow : SENSE.close) && (dx * Math.sin(z.yaw) + dz * Math.cos(z.yaw)) / d < (low ? SENSE.coneLow : SENSE.cone)) continue;
      if (this.sight(z.level, z.x, z.z, p.x, p.z, low)) { best = p; bd = d; bf = far; }
    }
    if (!best) { z.note = Math.max(0, (z.note || 0) - dt / 2); return; }
    if (best === z.prey) { z.lost = 0; return; }
    z.note = (z.note || 0) + dt / (lerp(SENSE.quick, SENSE.slow, bd / bf) * (z.alert ? SENSE.wary : 1)); if (z.note >= 1) this.hunt(z, best);
  }
  hurt(z, p) { // somebody hit it
    if (z.prey || !p || p.dead) return; if (p.level === z.level && Math.hypot(p.x - z.x, p.z - z.z) < SENSE.hurt) return this.hunt(z, p);
    const m = this.lead(p.x, p.z, p.level, SENSE.follow); if (m) this.search(z, m, true);
  }

  // ---------- what they make of it ----------
  hunt(z, p) {
    const fresh = !z.prey; z.prey = p; z.alert = true; z.lead = null; z.lost = z.note = z.scout = 0; if (!fresh) return; this.found(z);
    let m = null; // the ones close by come along
    for (const q of this.zombies()) if (q !== z && !q.dead && !q.prey && q.level === z.level && Math.hypot(q.x - z.x, q.z - z.z) < (q.pack && q.pack === z.pack ? SENSE.tellPack : SENSE.tell) && W.clearLine(z.level, z.x, z.z, q.x, q.z)) { m ??= this.lead(p.x, p.z, p.level, SENSE.follow); if (m) this.search(q, m, true); }
  }
  search(z, m, run) { z.alert = true; z.prey = null; z.lead = m; z.rush = run; z.trip = SENSE.trip; z.gap = rnd(1, 3.5); z.scout = 0; }
  giveUp(z) { z.alert = false; z.prey = z.lead = null; z.lost = z.note = z.scout = 0; z.wt = 0; }

  // ---------- packs ----------
  pack() { const k = { lead: null, t: 0, err: SENSE.err / SENSE.shrink, force: false }; this.packs.push(k); return k; }
  patrol(k) { // the next place it walks to: near a player, less far off every time
    const ps = this.players(); k.t = 5; if (!ps.length) return; const p = ps[Math.floor(Math.random() * ps.length)], inside = Math.random() < SENSE.indoors;
    k.err = Math.max(SENSE.errMin, k.err * SENSE.shrink); k.force = Math.random() < SENSE.force;
    for (let i = 0; i < 60; i++) {
      const a = rnd(0, 6.283), r = k.err * Math.sqrt(Math.random()), x = Math.floor(p.x + Math.cos(a) * r), z = Math.floor(p.z + Math.sin(a) * r); if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue;
      const b = W.buildingAt(x + 0.5, z + 0.5); if (!b === inside) continue; const L = inside && b.open ? Math.floor(Math.random() * b.floors) : 0, c = W.id(L, x, z); if (!W.walk[c] || !this.reach[c]) continue;
      const m = this.lead(x + 0.5, z + 0.5, L, SENSE.march, k.force ? ANY : OPEN); if (m) { k.lead = m; k.t = 45; } return;
    }
  }

  // ---------- every frame ----------
  begin(dt) {
    this.t += dt; if (this.t > this.vanT) { this.vanT = this.t + 1; this.vans.clear(); for (const v of this.cars()) if (v.cells && v.T.h > SENSE.low + 0.2) for (const i of v.cells) this.vans.add(i); }
    if (this.noises.length) { this.noises.sort((a, b) => b.r - a.r); for (const n of this.noises.splice(0, 2)) this.listen(n); this.noises.length = Math.min(this.noises.length, 6); }
    let one = true; for (const k of this.packs) { k.t -= dt; k.n = 0; if (k.t <= 0 && one) { one = false; this.patrol(k); } if (k.lead) k.lead.used = this.t; }
    for (const z of this.zombies()) if (z.pack && !z.dead) z.pack.n++; if (this.packs.some(k => !k.n && k.born)) this.packs = this.packs.filter(k => k.n || !k.born); for (const k of this.packs) k.born = true;
  }
  // Which way one zombie goes now. The answer is only good until the next call:
  // T the player it cares about (dx, dz, d, same storey), tx, tz direction, sp speed, door the shut one in its way, face where it looks (or null)
  think(z, dt) {
    const g = this.go; g.tx = g.tz = g.sp = 0; g.door = g.face = null;
    if (z.lead) { if (z.lead.dist) z.lead.used = this.t; else z.lead = null; }
    if (z.alert && !z.prey && !z.lead && !(z.scout > 0)) { const p = this.nearest(z); if (p && !p.dead) this.hunt(z, p); else this.giveUp(z); }
    const down = z.down > 0; if (!down && (z.tick = (z.tick ?? rnd(0, 0.12)) - dt) <= 0) { z.tick += 0.12; this.look(z, 0.12); }
    if (z.lureT > 0) z.lureT -= dt; else z.lure = null;
    const T = g.T = z.prey || this.nearest(z) || this.me(); g.dx = T.x - z.x; g.dz = T.z - z.z; g.d = Math.hypot(g.dx, g.dz) + 1e-4; g.same = T.level === z.level; if (down) return g;
    if (z.lure) { const m = Math.hypot(z.lure.x - z.x, z.lure.z - z.z) > 0.9 && this.lead(z.lure.x, z.lure.z, z.level, 25); if (m && this.follow(z, m)) g.sp = z.sp; }
    else if (z.prey) this.chase(z, g, dt);
    else if (z.alert) this.seek(z, g, dt);
    else this.idle(z, g, dt);
    return g;
  }
  nearest(z) { let b = null, bd = 1e9; for (const p of this.players()) { const d = Math.hypot(p.x - z.x, p.z - z.z) + Math.abs(p.y - z.y) * 3; if (d < bd) { bd = d; b = p; } } return b; }
  chase(z, g, dt) {
    const p = g.T; z.lost += dt;
    if (p.dead) { if (z.lost > SENSE.feed) this.giveUp(z); else if (g.same && g.d > 1.1) { g.tx = g.dx / g.d; g.tz = g.dz / g.d; g.sp = z.sp * 0.6; } return; }
    if (z.lost > SENSE.lose) { const m = this.lead(p.x, p.z, p.level, SENSE.follow); if (m) this.search(z, m, true); else this.giveUp(z); return; }
    g.sp = z.sp; if (g.d < 4 && g.same) g.face = Math.atan2(g.dx, g.dz);
    if (g.same && g.d < 9 && W.clearLine(z.level, z.x, z.z, p.x, p.z)) { g.tx = g.dx / g.d; g.tz = g.dz / g.d; } else if (!this.follow(z, this.trail(p))) g.sp = 0;
  }
  seek(z, g, dt) {
    const m = z.lead;
    if (m) {
      const d = Math.hypot(m.x - z.x, m.z - z.z); if (z.level === m.L && (d < 1 || d < z.gap && W.clearLine(z.level, z.x, z.z, m.x, m.z))) { z.lead = null; z.scout = rnd(...SENSE.look); z.wt = 0; }
      else if ((z.trip -= dt) < 0 || m.bang > SENSE.bang || !this.follow(z, m)) return this.giveUp(z);
      else { if (g.door && m.at !== this.t) { m.at = this.t; m.bang += dt; } g.sp = z.rush ? z.sp : Math.min(z.sp, SENSE.walk); return; }
    }
    if ((z.scout -= dt) <= 0) return this.giveUp(z);
    if ((z.wt -= dt) < 0) { // where it was going, nothing there: check a spot in view, then the next
      z.wt = rnd(0.6, 2); z.gaze = rnd(-3.14, 3.14); z.gx = null;
      for (let k = 0; k < 6 && z.gx === null; k++) { const a = rnd(0, 6.283), r = rnd(1.5, 6), x = z.x + Math.cos(a) * r, y = z.z + Math.sin(a) * r; if (x > 0 && y > 0 && x < N && y < N && W.clearLine(z.level, z.x, z.z, x, y)) { z.gx = x; z.gz = y; z.wt += r / SENSE.walk; } }
    }
    const a = z.gx - z.x, b = z.gz - z.z, l = Math.hypot(a, b); if (z.gx !== null && l > 0.4) { g.tx = a / l; g.tz = b / l; g.sp = Math.min(z.sp, SENSE.walk); } else g.face = z.gaze;
  }
  idle(z, g, dt) {
    const k = z.pack, m = k?.lead;
    if (m) {
      if (z.level === m.L && Math.hypot(m.x - z.x, m.z - z.z) < 4) k.t = Math.min(k.t, rnd(...SENSE.stay)); // there: a moment, then on
      else if (this.follow(z, m)) { if (g.door) { if (m.at !== this.t) { m.at = this.t; m.bang += dt; } if (m.bang > SENSE.bang) k.t = 0; } g.sp = Math.min(z.sp, SENSE.walk); return; }
    }
    if ((z.wt -= dt) < 0) { z.wt = rnd(2, 6); const a = rnd(0, 6.283), on = Math.random() < 0.5; z.wx = on ? Math.cos(a) : 0; z.wz = on ? Math.sin(a) : 0; }
    g.tx = z.wx; g.tz = z.wz; g.sp = 0.55;
  }
  // One step along a route map, looking two cells ahead. False when the zombie is not on the map.
  follow(z, m) {
    const g = this.go, i = W.cellOf(z); let to = -1;
    if (m.dist[i] === FAR) { let b = FAR; for (let c = 1; c < 9; c++) { const j = i + OFF[c]; if (m.dist[j] < b) { b = m.dist[j]; to = j; } } if (to < 0) return false; } // shoved into a prop's cell
    else {
      to = nextOf(m, i); if (to < 0) { const a = m.x - z.x, b = m.z - z.z, l = Math.hypot(a, b) + 1e-4; g.tx = a / l; g.tz = b / l; return true; }
      g.door = doorAt(i, m.dir[i]);
      if (!g.door && m.dir[i] !== STAIRS && m.dir[to] !== STAIRS) { const n = nextOf(m, to); if (n >= 0 && W.clearLine(z.level, z.x, z.z, n % N + 0.5, Math.floor(n / N) % N + 0.5)) to = n; }
    }
    const a = to % N + 0.5 - z.x, b = Math.floor(to / N) % N + 0.5 - z.z, l = Math.hypot(a, b) + 1e-4; g.tx = a / l; g.tz = b / l; return true;
  }
}

// ---------- "?" and "!" over their heads ----------
// Shown for a moment when a zombie starts to search or to hunt. Works from the state alone, so guests see the same.
const sign = (ch, col) => {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 64; g.font = '900 58px "Avenir Next Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 9; g.lineJoin = 'round';
  g.strokeStyle = '#0a0e12'; g.strokeText(ch, 32, 35); g.fillStyle = col; g.fillText(ch, 32, 35); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, fog: false, transparent: true });
};
export class Marks {
  constructor(scene) { this.mats = [sign('?', '#ffb347'), sign('!', '#ff5a44')]; this.pool = Array.from({ length: 24 }, () => { const s = new THREE.Sprite(this.mats[0]); s.visible = false; s.renderOrder = 9; scene.add(s); return s; }); }
  draw(zs, dt) {
    let n = 0;
    for (const z of zs) {
      const now = z.dead ? 0 : z.prey ? 2 : z.alert ? 1 : 0; if (now !== (z.state || 0)) { z.state = now; z.mark = now ? 1.2 : 0; } if (!(z.mark > 0)) continue; z.mark -= dt;
      if (z.hid || n === this.pool.length) continue; const s = this.pool[n++], k = 0.5 * Math.min(1, z.mark * 5) * (1 + 0.6 * Math.max(0, z.mark - 1) * 5); s.visible = true; s.material = this.mats[now - 1]; s.position.set(z.x, z.y + 2.15 * z.scale, z.z); s.scale.set(k, k, k);
    }
    for (; n < this.pool.length; n++) this.pool[n].visible = false;
  }
}
