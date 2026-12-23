import * as THREE from 'three';
import * as W from './world.js';
import { crosshair } from './cursor.js';
import { cut, cutData, faded, flushCut } from './cut.js';
import { Ghost } from './ghost.js';
import { Characters, zombieLook, mateLook } from './chars.js';
import { FX } from './fx.js';
import { Post, Sky } from './post.js';
import { initAudio, ambience, sfx, mute, engine, spot, surface } from './audio.js';
import { loadModels, names, model, meshOf } from './models.js';
import { ITEMS, itemMesh, iconSheet, make, loot, roll, setPlace } from './items.js';
import { Inventory, inventoryUI, GEAR } from './inv.js';
import { Fleet } from './vehicles.js';
import { Net } from './net.js';
import { Loose } from './loose.js';
import { Senses, SENSE, Marks } from './senses.js';
import { cityMap } from './citymap.js';
import { Picker, mine as me, lookOf, okPick } from './picker.js';

const { N, H } = W, $ = i => document.getElementById(i), rnd = (a, b) => a + Math.random() * (b - a), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t, turn = d => ((d + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
const damp = (r, dt) => 1 - Math.exp(-r * dt), HOLD = ['gun', 'bow', 'melee', 'throw'], CRUMBS = ['food', 'drink'];
await loadModels(names, k => { $('load').textContent = `Loading models… ${Math.round(k * 100)}%`; }); $('load').textContent = 'Building the city…'; await new Promise(r => setTimeout(r, 30));

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(34, 1, 2, 160), post = new Post(renderer);
scene.background = new THREE.Color(); scene.fog = new THREE.FogExp2(0, 0.012);
setPlace(W.mapId); const world = W.buildWorld(scene), chars = new Characters(scene), fx = new FX(scene), fleet = new Fleet(scene, W.vehicles), ghost = new Ghost(renderer); fleet.near = [];
const skyLight = new Sky(renderer, scene); // sets scene.environment
const icon = iconSheet(renderer, scene.environment);
const hemi = new THREE.HemisphereLight(); scene.add(hemi);
const sun = new THREE.DirectionalLight(); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -27, right: 27, top: 27, bottom: -27, near: 1, far: 190 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05; scene.add(sun, sun.target);
const torch = new THREE.SpotLight(0xfff0d6, 0, 34, 0.44, 0.55, 1.5); torch.castShadow = true; torch.shadow.mapSize.set(1024, 1024); torch.shadow.camera.near = 0.3; torch.shadow.bias = -0.002; torch.shadow.normalBias = 0.03; scene.add(torch, torch.target);
fx.env = { hit: wallHit, car: (o, d, m) => fleet.ray(o, d, m), floor: (x, y, z) => floorUnder(x, z, clamp(Math.floor((y + 0.05) / H), 0, W.NL - 1)) * H };
const flash = new THREE.PointLight(0xffb050, 0, 16, 1.8), lantern = new THREE.PointLight(0xffa850, 0, 17, 1.6); scene.add(flash, lantern);
const slots = Array.from({ length: 7 }, () => { const l = new THREE.PointLight(0xffffff, 0, 15, 1.7); scene.add(l); return { l, src: null, k: 0 }; });
W.fires.forEach(f => { f.src = { x: f.x, y: f.y + 0.7, z: f.z, col: 0xff7a2a, power: 26 * f.size + 8, fire: true }; W.lamps.push(f.src); });
const LOOK = { // [day, night]
  sky: [0x6d6a70, 0x0a1019], sunC: [0xffbd8a, 0xa3bbec], sunI: [3.6, 1.05], hs: [0xa9b4c8, 0x5f7592], hg: [0x6e5c4c, 0x23262e], hi: [0.8, 0.6], fog: [0.0075, 0.0105], env: [1, 1.15], expo: [1.04, 1.36], mist: [0x9a8f88, 0x33445a],
};
const cA = new THREE.Color(), cB = new THREE.Color(), mixC = (t, [a, b], k) => t.copy(cA.set(a)).lerp(cB.set(b), k), mixN = ([a, b], k) => lerp(a, b, k);

// ---------- supply crates ----------
for (const c of W.crates) {
  const g = new THREE.Group(); g.position.set(c.x, c.level * H, c.z); g.rotation.y = c.rot * Math.PI / 2; const f = o => meshOf(model('old_military_crate', { ...o, fit: 0.88 })), a = f({ pick: /_a/ }), b = f({ pick: /_b/ }), s = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.02), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2, 0.4) }));
  s.position.set(0.26, 0.3, 0.3); g.add(a, b, s); scene.add(g); Object.assign(c, { g, a, open: b, s, kind: 'crate' });
}
const setCrate = (c, full) => { c.full = full; c.a.visible = c.s.visible = full; c.open.visible = !full; };

// ---------- state ----------
const TYPES = { walker: { hp: 100, sp: [1.5, 2.4], dmg: 10, s: 1 }, runner: { hp: 70, sp: [4.2, 5.1], dmg: 9, s: 0.97 }, brute: { hp: 640, sp: [1.9, 2.3], dmg: 30, s: 1.32 }, bloater: { hp: 150, sp: [1.4, 1.7], dmg: 12, s: 1.08 }, riot: { hp: 190, sp: [1.6, 2.1], dmg: 14, s: 1.03 }, screamer: { hp: 75, sp: [2.6, 3.1], dmg: 7, s: 0.98 } };
let mode = 'menu', zs = [], fireZones = [], flying = [], devices = [], arrows = [], drops = [], P, G, I, time = 0, hurt = 0, shake = 0, camYaw = Math.PI / 4, camYawT = camYaw, zoom = 20, zoomT = 20, flowT = 0, night = 0, curB = null, inside = 0, flowAt = -1, moved = new Set(), nid = 1, credit = null;
const net = new Net(), mates = new Map(), auth = () => !net.on || net.host, uid = () => net.id * 1e7 + nid++; // auth: this browser runs zombies, loot and the clock
const live = () => mode === 'play' || net.on && (mode === 'inv' || mode === 'map' || mode === 'pause'), team = () => [P, ...mates.values()].filter(p => !p.dead), anyone = () => { const t = team(); return t[Math.floor(Math.random() * t.length)] || P; }, reachOf = (x, z) => Math.min(...team().map(p => Math.hypot(p.x - x, p.z - z)), 1e9);
const focus = new THREE.Vector3(W.spawn.x, 0, W.spawn.z), foot = focus.clone(), peek = new THREE.Vector3(), keys = {}, mouse = { x: 0, y: 0, down: false, fresh: false, alt: false }, ray = new THREE.Raycaster(), aim = { p: new THREE.Vector3(), z: null };
const clearMesh = l => { for (const o of l) if (o.mesh) scene.remove(o.mesh); };
function reset() {
  clearMesh(flying); clearMesh(devices); clearMesh(arrows); clearMesh(drops); for (const l of [...fireZones, ...devices]) if (l.s) unlamp(l.s); zs = []; brain.reset(); fireZones = []; flying = []; devices = []; arrows = []; drops = []; engine(null);
  mates.forEach(m => { m.dead = false; m.deadT = 0; }); newPlayer();
  const first = goal === 'evac' ? 240 : 150; G = { night: 0, phase: 'day', t: first, len: first, toSpawn: 0, spawnT: 0, kills: 0, heads: 0, shots: 0, hits: 0, hold: 0, board: 0, eta: -1, wave: 0, el: 0, trick: 14, fill: 3, won: false, evac: null, start: [W.spawn.x, W.spawn.z] }; W.crates.forEach(c => { c.items = null; c.seen = false; setCrate(c, true); }); fleet.list.forEach(v => { v.seen = false; }); W.stores.forEach(s => { s.items = null; }); W.doors.forEach(d => { W.setPlanks(d, 0); d.hp = 0; });
  trail = []; mine.clear(); litter.reset(); for (const v of fleet.list) W.release(v); for (const v of fleet.list) { [v.x, v.z, v.ry] = v.home; const T = v.T; Object.assign(v, { hp: v.burn ? 0 : T.hp * rnd(0.45, 1), fuel: Math.random() < 0.25 ? 0 : T.tank * rnd(0.1, 0.7), vx: 0, vz: 0, sp: 0, w: 0, steer: 0, dead: !!v.burn, char: v.burn ? 1 : 0, fire: 0, on: false, driven: false, driver: null, lock: null, beam: false, keyed: !!T.quiet || Math.random() < 0.45, locked: Math.random() < 0.35, items: null }); W.occupy(v); syncCar(v); } moved.clear(); ghosts.clear(); W.crates.forEach(c => { c.lock = null; }); W.stores.forEach(c => { c.lock = null; });
  const route = auth() && goal === 'evac' && pickRoute(); if (route) { G.evac = route.end; G.start = route.start; [P.x, P.z] = route.start; foot.set(P.x, 0.9, P.z); focus.copy(foot); }
  const near = fleet.list.filter(v => !v.burn && !v.T.quiet).sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z))[0]; if (near) Object.assign(near, { hp: near.T.hp * 0.85, fuel: near.T.tank * 0.55, keyed: true });
  showEvac(); reflow(); if (auth()) wander(goal === 'evac' ? 60 : 38); flowAt = -1; equipped(); hud(true);
}
function newPlayer() {
  P = { player: true, look: lookOf(me.pick), x: W.spawn.x, y: 0, z: W.spawn.z, level: 0, yaw: Math.PI, mx: 0, mz: 1, vis: 0, phase: 0, scale: 1, hp: 100, st: 100, food: 85, water: 80, bleed: 0, infect: 0, sick: 0, leg: false, pain: 0, buff: {}, recoil: 0, reload: 0, shove: 0, sw: 0, atk: 0, draw: 0, thr: 0, use: 0, crouch: 0, dodge: 0, deadT: 0, fall: 1, flash: 0, vy: 0, vx: 0, vz: 0, cd: 0, slot: 0, torch: false, car: null, gear: {}, noise: 0 };
  I = new Inventory(); [make('pistol', 1, { ammo: 15 }), make('knife'), make('bandage', 2), null, null, null, make('a9', 30), make('water', 1), make('beans', 1), make('plank', 3)].forEach((it, k) => { I.bag[k] = it; }); I.equip(make('flashlight', 1, { charge: 80 }));
}
const reflow = () => { const c = team().map(W.cellOf); W.flow(c.length ? c : [W.cellOf(P)]); };
// Open ground about r metres from a point; each player looks in a different direction first, so nobody stacks up.
function standNear(o, r) { const L = o.level || 0; for (const d of [r, r * 1.4, r * 0.7, r * 0.4]) for (let i = 0; i < 8; i++) { const a = (net.id * 3 + i) * Math.PI / 4 + 0.4, x = o.x + Math.cos(a) * d, z = o.z + Math.sin(a) * d; if (x < 1 || z < 1 || x > N - 1 || z > N - 1 || !W.walk[W.id(L, Math.floor(x), Math.floor(z))] || !W.clearLine(L, o.x, o.z, x, z) || fleet.list.some(v => !L && fleet.hits(v, x, z, 0.4)) || [...mates.values()].some(m => m.to && Math.hypot(m.x - x, m.z - z) < 1.2)) continue; P.x = x; P.z = z; P.level = L; P.y = L * H; return; } P.x = o.x; P.z = o.z; P.level = L; P.y = L * H; }
// ---------- evacuation ----------
// Goal 'evac': everyone still standing has to be inside the marked circle together for BOARD seconds. Goal 'survive': endless nights.
const BOARD = 5, ZONE = 5; let goal = localStorage.lastblock_goal === 'survive' ? 'survive' : 'evac', evacLamp = null;
const beacon = new THREE.Group(); { const m = (g, a, map) => { const q = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 2.2, 0.7), transparent: true, opacity: a, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, alphaMap: map || null })); beacon.add(q); return q; }, c = document.createElement('canvas'); c.width = 4; c.height = 64; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, '#000'); g.addColorStop(1, '#fff'); x.fillStyle = g; x.fillRect(0, 0, 4, 64); const r = m(new THREE.RingGeometry(ZONE - 0.22, ZONE, 64), 0.9), f = m(new THREE.CircleGeometry(ZONE, 48), 0.025); r.rotation.x = f.rotation.x = -Math.PI / 2; r.position.y = 0.05; f.position.y = 0.04; m(new THREE.CylinderGeometry(ZONE, ZONE, 1.6, 48, 1, true), 0.1, new THREE.CanvasTexture(c)).position.y = 0.8; m(new THREE.CylinderGeometry(0.12, 0.2, 30, 12, 1, true), 0.3, new THREE.CanvasTexture(c)).position.y = 15; beacon.visible = false; scene.add(beacon); }
function pickRoute() { // two clear street spots at opposite ends of the district, by walking distance
  const reach = c => { W.flow(W.id(0, Math.floor(c[0]), Math.floor(c[1])), 1e5); return q => W.dist[W.id(0, Math.floor(q[0]), Math.floor(q[1]))]; }, spots = [];
  for (let z = 5; z < N - 5; z++) for (let x = 5; x < N - 5; x++) { if (!W.onRoad(x, z) || W.lamps.some(l => Math.hypot(l.x - x, l.z - z) < 4)) continue; let ok = true; for (let a = -3; ok && a <= 3; a++) for (let b = -3; ok && b <= 3; b++) ok = !!W.walk[W.id(0, x + a, z + b)] && !W.buildingAt(x + a, z + b); if (ok) spots.push([x + 0.5, z + 0.5]); }
  const far = (from, k, min = 0) => { const d = reach(from), l = spots.map(q => [d(q), q]).filter(q => q[0] < 1e8 && Math.hypot(q[1][0] - from[0], q[1][1] - from[1]) > min), m = Math.max(...l.map(q => q[0])), c = l.filter(q => q[0] > m * k); return c.length ? c[Math.floor(Math.random() * c.length)][1] : null; };
  const start = far([W.spawn.x, W.spawn.z], 0.7), end = start && (far(start, 0.85, N * 0.55) || far(start, 0.85)); return end ? { start, end } : null;
}
function showEvac() { if (evacLamp) unlamp(evacLamp); evacLamp = null; beacon.visible = !!G.evac; $('goal').hidden = !G.evac; if (!G.evac) return; const [x, z] = G.evac; beacon.position.set(x, 0, z); evacLamp = { x, y: 2.5, z, col: 0x40ff90, power: 22, own: true }; W.lamps.push(evacLamp); }
const PICKUP = 40, CALL = 75, called = () => { banner('Pickup called', `It is ${PICKUP} seconds out. They heard it too, hold on.`); sfx.called(); }, landed = () => { banner('Pickup is here', 'Everyone into the circle.'); sfx.landed(); };
const inZone = p => p.level === 0 && Math.hypot(p.x - G.evac[0], p.z - G.evac[1]) < ZONE;
function evacuate(dt) { // host: hunters trickle in even by day, and boarding needs everyone
  if (!G.evac || G.won) return; G.el += dt; if (!auth()) return; const t = team(), all = G.eta === 0 && t.length && t.every(inZone);
  if (G.eta < 0 && t.some(inZone)) { G.eta = PICKUP; G.wave = 0; called(); } // the first one there calls the pickup, and the noise draws a crowd
  if (G.eta > 0) { G.eta = Math.max(0, G.eta - dt); G.wave -= dt; if (G.wave <= 0 && G.eta > 4) { G.wave = lerp(0.9, 2.3, G.eta / PICKUP) / (1 + mates.size * 0.6); if (zs.filter(z => !z.dead && z.alert).length < 24 + mates.size * 8) spawnHorde(1); noise(...G.evac, 0, CALL, false); } if (!G.eta) landed(); }
  G.board = all ? G.board + dt : Math.max(0, G.board - dt * 2); if (G.board >= BOARD) { net.send('won', r2(G.el)); win(); return; }
  if ((G.fill -= dt) <= 0) { G.fill = 3; zs = zs.filter(z => z.alert || z.dead || reachOf(z.x, z.z) < 95); wander(Math.max(0, 60 - zs.filter(z => !z.dead).length), 40); } // keep the streets ahead populated
  if (G.phase === 'day' && (G.trick -= dt) <= 0) { G.trick = 20; if (G.eta < 0 && zs.filter(z => !z.dead && z.horde).length < 12 + mates.size * 5) spawnHorde(); }
}
function win() { if (G.won) return; G.won = true; shut(); $('pause').hidden = true; engine(null); mode = 'dead'; for (const k in keys) keys[k] = false; mouse.down = mouse.alt = false; sfx.won(); gameOver(); }
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function setGoal(g, save) { goal = g === 'survive' ? 'survive' : 'evac'; if (save) localStorage.lastblock_goal = goal; for (const b of document.querySelectorAll('[data-goal]')) b.setAttribute('aria-pressed', b.dataset.goal === goal); showBest(); }
function showBest() { const e = +localStorage['lastblock_evac_' + W.mapId], b = +localStorage.lastblock_best; $('best').textContent = goal === 'evac' ? e ? `Best escape: ${clock(e)}` : '' : b ? `Best: ${b} night${b === 1 ? '' : 's'}` : ''; }
function goalHud() { // marker on the point, pinned to the screen edge while it is out of view
  if (!G.evac) return; const [x, z] = G.evac, d = Math.hypot(x - P.x, z - P.z), t = team(), n = t.filter(inZone).length; tmp.set(x, 2.5, z).project(camera); let a = tmp.x, b = tmp.y; if (tmp.z > 1) { a = -a; b = -b; } const k = Math.max(1, Math.abs(a) / 0.86, Math.abs(b) / 0.68); a /= k; b /= k; $('goal').style.transform = `translate(-50%,-50%) translate(${((a * 0.5 + 0.5) * innerWidth).toFixed(0)}px,${((0.5 - b * 0.5) * innerHeight).toFixed(0)}px)`;
  set('goalt', G.eta > 0 ? `Pickup in ${Math.ceil(G.eta)} s, hold out` : !n ? `${Math.round(d)} m` : n < t.length ? `Waiting for everyone, ${n} of ${t.length}` : `Leaving in ${Math.max(1, Math.ceil(BOARD - G.board))}`);
}

function syncCar(v) { if (v.lamp) { v.lamp.x = v.x + Math.sin(v.ry) * 3.8; v.lamp.z = v.z + Math.cos(v.ry) * 3.8; } for (const f of W.fires) if (f.v === v) { f.x = f.src.x = v.x + Math.sin(v.ry) * 1.3; f.z = f.src.z = v.z + Math.cos(v.ry) * 1.3; } }
// What the zombies know, see senses.js.
const marks = new Marks(scene), brain = new Senses({ zombies: () => zs, players: team, me: () => P, cars: () => fleet.list, dark: () => night > 0.5, found: z => { if (Math.random() < 0.7) sfx.growl(0.16, pan(z), z.type); } });
function mkZ(type, x, z, level, alert) { const t = TYPES[type], z_ = { nid: uid(), type, x, z, level, y: level * H, yaw: Math.random() * 6.28, mx: 0, mz: 1, vis: 0, phase: Math.random() * 6, scale: t.s * rnd(0.95, 1.06), look: zombieLook(type), hp: t.hp * (1 + (G.night > 5 ? (G.night - 5) * 0.08 : 0)), sp: rnd(...t.sp) * (1 + Math.min(0.2, G.night * 0.02)), alert, atk: 0, cd: 0, deadT: 0, fall: Math.random() < 0.6 ? 1 : -1, flash: 0, vy: 0, kx: 0, kz: 0, wt: 0, wx: 0, wz: 0, gt: rnd(0, 6), stuck: 0, burn: 0, down: 0, scream: 0, horde: false }; zs.push(z_); return z_; }
const homes = W.buildings.filter(b => b.open);
function wander(n, min = 14) { // idle zombies within reach: most indoors, on any storey
  for (let i = 0, g = 0; i < n && g < 6000; g++) { let c, L = 0; if (Math.random() < 0.62) { const b = homes[Math.floor(Math.random() * homes.length)]; L = Math.floor(Math.random() * b.floors); c = b.cells[Math.floor(Math.random() * b.cells.length)]; } else { c = Math.floor(Math.random() * N * N); if (W.buildingAt(c % N + 0.5, Math.floor(c / N) + 0.5)) continue; }
    const x = c % N, z = Math.floor(c / N), k = W.id(L, x, z), far = reachOf(x, z); if (!W.walk[k] || !brain.reach[k] || far < min || far > 85) continue; const r = Math.random(); mkZ(r < 0.06 ? 'bloater' : r < 0.09 ? 'screamer' : r < 0.12 && G.night > 1 ? 'riot' : 'walker', x + 0.5, z + 0.5, L, false); i++; }
}
const NIGHT = 240; // seconds at most: dawn comes even if the horde can't get to you
function startNight() { G.night++; G.phase = 'night'; G.t = G.len = NIGHT; G.toSpawn = Math.round((12 + G.night * 8) * (1 + mates.size * 0.6)); G.spawnT = 1.5; banner(`Night ${G.night}`, 'They are coming.'); sfx.siren(); }
function startDay() { setTimeout(dawnBack); for (const z of zs) z.horde = false; G.toSpawn = 0; G.phase = 'day'; G.t = G.len = 120; banner('Dawn', 'Crates restocked. Scavenge while you can.'); sfx.dawn(); W.crates.forEach(c => { c.items = null; setCrate(c, true); }); zs = zs.filter(z => z.alert || reachOf(z.x, z.z) < 90); reflow(); wander(Math.max(0, 34 - zs.filter(z => !z.dead).length)); const b = +localStorage.lastblock_best || 0; if (G.night > b) localStorage.lastblock_best = G.night; }
const hordeType = () => { const n = G.night, r = Math.random(); return n >= 4 && r < 0.02 + n * 0.006 ? 'brute' : n >= 3 && r < 0.12 ? 'riot' : n >= 2 && r < 0.17 ? 'bloater' : n >= 2 && r < 0.2 ? 'screamer' : r < 0.24 + Math.min(0.3, n * 0.035) ? 'runner' : 'walker'; };
function spawnHorde(n = Math.round(rnd(3, 5))) { // a pack in the street, out of sight. It roams, it does not know about anybody yet
  const P = anyone(), dark = G.phase === 'night'; if (dark) n = Math.min(n, G.toSpawn || n);
  for (let g = 0; g < 80; g++) {
    const a = Math.random() * 6.28, d = rnd(25, 42), x = Math.floor(P.x + Math.cos(a) * d), z = Math.floor(P.z + Math.sin(a) * d); if (x < 3 || z < 3 || x > N - 4 || z > N - 4) continue;
    const free = (x, z) => { const i = W.id(0, x, z); return W.walk[i] && brain.reach[i] && !W.buildingAt(x + 0.5, z + 0.5); }; if (!free(x, z)) continue;
    const pack = brain.pack(); for (let k = 0, t = 0; k < n; t++) { const u = x + Math.round(rnd(-2, 2)), v = z + Math.round(rnd(-2, 2)); if (t < 40 && !free(u, v)) continue; const at = t < 40 ? [u, v] : [x, z]; Object.assign(mkZ(hordeType(), at[0] + rnd(0.3, 0.7), at[1] + rnd(0.3, 0.7), 0, false), { horde: true, pack }); k++; }
    if (dark) { G.toSpawn -= n - 1; G.spawnT *= n; } return true;
  }
  return false;
}

// ---------- helpers ----------
const pan = x => { const dx = x.x - P.x, dz = x.z - P.z; return spot(x, P, (dx * Math.cos(camYaw) - dz * Math.sin(camYaw)) / 14, W); };
const local = (x, y, z) => { const c = Math.cos(P.yaw), s = Math.sin(P.yaw); return new THREE.Vector3(P.x + x * c + z * s, P.y + y, P.z - x * s + z * c); };
const unlamp = s => { const i = W.lamps.indexOf(s); if (i >= 0) W.lamps.splice(i, 1); }, held = () => I.bag[P.slot] || null, tool = () => { const h = held(); return h && (HOLD.includes(ITEMS[h.id].c) || ITEMS[h.id].hold) ? ITEMS[h.id] : null; };
const load = () => I.weight / I.cap;
function noise(x, z, y, r, own = true, by = own ? P : null) { if (own) { P.noise = Math.max(P.noise, r); if (r > 1 && (r >= P.loud || !(time - P.loudT < 2))) { P.loud = r; P.loudT = time; } } if (auth()) brain.hear(x, z, y, r, by); else if (own && r > 3) net.send('noise', [x, z, y, r], 0); }
function wallHit(o, d, max) {
  let t = max, nx = 0, nz = 0;
  for (const b of W.shotBoxesAlong(o, d, max)) { let a = 0, e = t, ax = -1; for (let i = 0; i < 3; i++) { const di = i === 0 ? d.x : i === 1 ? d.y : d.z, oi = i === 0 ? o.x : i === 1 ? o.y : o.z; if (Math.abs(di) < 1e-7) { if (oi < b[i] || oi > b[i + 3]) { e = -1; break; } continue; } let q = (b[i] - oi) / di, w = (b[i + 3] - oi) / di; if (q > w) [q, w] = [w, q]; if (q > a) { a = q; ax = i; } if (w < e) e = w; if (a > e) break; } if (a <= e && a > 0 && a < t) { t = a; nx = ax === 0 ? -Math.sign(d.x) : 0; nz = ax === 2 ? -Math.sign(d.z) : 0; } }
  if (Math.abs(d.y) > 1e-5) for (let L = 0; L < W.NL; L++) { const q = (L * H + (L ? 0 : W.ROAD_Y) - o.y) / d.y; if (q > 0 && q < t) { const x = Math.floor(o.x + d.x * q), z = Math.floor(o.z + d.z * q); if (!L || (x >= 0 && z >= 0 && x < N && z < N && W.floorAt[W.id(L, x, z)])) { t = q; nx = nz = 0; } } }
  return [t, nx, nz];
}
function zombiesOn(o, d, max) { // [distance, zombie, height on the body]
  const hits = []; for (const z of zs) { if (z.dead) continue; const r = 0.36 * z.scale * z.look.wide * (z.look.fat > 1 ? 1.3 : 1), ox = o.x - z.x, oz = o.z - z.z, a = d.x * d.x + d.z * d.z, b = ox * d.x + oz * d.z, c = ox * ox + oz * oz - r * r, q = b * b - a * c; if (q < 0 || a < 1e-6) continue; const t = Math.max(0, (-b - Math.sqrt(q)) / a); if (-b + Math.sqrt(q) < 0 || t > max) continue; const h = (o.y + d.y * (-b / a) - z.y) / z.scale; if (h < 0 || h > (z.down > 0 ? 0.6 : 1.9)) continue; hits.push([t, z, h]); } return hits.sort((a, b) => a[0] - b[0]);
}
function floorUnder(x, z, L) { while (L > 0 && !W.floorAt[W.id(L, clamp(Math.floor(x), 0, N - 1), clamp(Math.floor(z), 0, N - 1))]) L--; return L; }

// ---------- things on the ground ----------
function dropItem(it, x = P.x + rnd(-0.6, 0.6), z = P.z + rnd(-0.6, 0.6), L = P.level) { if (!it) return; const e = { x, z, level: L }; if (!P.car) W.collide(e, 0.2); L = floorUnder(e.x, e.z, L); const d = [uid(), it, e.x, e.z, L]; addDrop(d); net.send('drop', d); }
function addDrop([id, it, x, z, L]) { const mesh = itemMesh(it.id), t = ITEMS[it.id]; mesh.position.set(x, L * H + 0.03, z); mesh.rotation.set(0, Math.random() * 6.28, ['gun', 'bow', 'melee'].includes(t.c) ? Math.PI / 2 : 0, 'YXZ'); mesh.scale.setScalar(t.w < 0.6 ? 1.6 : 1.15); scene.add(mesh); drops.push({ id, it, x, z, y: L * H, L, mesh }); if (auth() && drops.length > 120) giveDrop(drops[0].id, -1); }
function giveDrop(id, to) { if (!drops.some(d => d.id === id)) return; net.send('undrop', [id, to]); takeDrop(id, to); } // host only, so two players cannot take the same item
function takeDrop(id, to) { const d = drops.find(d => d.id === id); if (!d) return; scene.remove(d.mesh); drops.splice(drops.indexOf(d), 1); if (to !== net.id) return;
  const n = d.it.n, name = ITEMS[d.it.id].n, r = I.gain({ ...d.it }); for (const l of [r.off, r.left]) if (l) { dropItem(l, d.x, d.z, d.L); mine.add(drops.at(-1)?.id); }
  if (r.on) { toast(`${name} on`); sfx.cloth(); return; } if (r.got) toast(`Took ${r.got} thing${r.got > 1 ? 's' : ''} out of the ${name.toLowerCase()}`); if (r.got === undefined ? r.left : r.left.items) toast('No room in your pack'); if (r.got === undefined && r.left?.n !== n) toast(`+ ${n > 1 ? n + ' ' : ''}${name}`); if (r.got || r.left?.n !== n) sfx.loot();
}
const takeText = it => { const n = it.items?.length; return `${I.wears(it) ? 'Wear' : n ? 'Empty' : 'Take'} ${ITEMS[it.id].n}${n ? ` (${n} thing${n > 1 ? 's' : ''} inside)` : it.n > 1 ? ` ×${it.n}` : ''}`; };
const mine = new Set(); let grabT = 0;
function grab(dt) { if ((grabT -= dt) > 0 || P.car) return; grabT = 0.12; for (const d of drops) if (d.L === P.level && !mine.has(d.id) && ITEMS[d.it.id].c === 'ammo' && Math.hypot(d.x - P.x, d.z - P.z) < 1.3 && takes(net.id).includes(d.it.id) && W.reach(P.level, P.x, P.z, d.x, d.z)) { mine.add(d.id); pick(d); return; } } // walking over ammo your guns take picks it up, unless you put it there
function pick(d) { auth() ? giveDrop(d.id, net.id) : net.send('pick', d.id, 0); }

// Ammo types a player's guns take: all of them for this browser's player, the one in hand for a teammate.
const takes = who => [...new Set((who === net.id ? I.bag.map(q => q?.id) : [mates.get(who)?.item]).map(i => ITEMS[i]?.ammo).filter(Boolean))];

// ---------- damage ----------
function damage(z, dmg, dx, dz, head, src) {
  if (z.dead) return; if (!auth()) { z.flash = 0.16; if (head !== null) fx.blood(z.x, z.y + (head ? 1.62 : 1.15) * z.scale, z.z, dx, dz, head ? 12 : 6, z.level * H, z.type === 'bloater'); net.send('dmg', [z.nid, dmg, dx, dz, head, src || ''], 0); return; }
  if (z.type === 'riot' && head !== null && src !== 'boom') { if (src !== 'melee') { dmg *= head ? 0.45 : 0.35; if (Math.random() < 0.5) { fx.sparks(z.x, z.y + 1.3, z.z, -dx, -dz, 4); sfx.ricochet(pan(z)); } } else dmg *= 0.7; }
  z.hp -= dmg; z.flash = 0.16; if (src !== 'boom') brain.hurt(z, credit === null || credit === net.id ? P : mates.get(credit)); if (head !== null) fx.blood(z.x, z.y + (head ? 1.62 : 1.15) * z.scale, z.z, dx, dz, head ? 12 : 6, z.level * H, z.type === 'bloater');
  const k = z.type === 'brute' ? 0.25 : 1; z.kx += dx * Math.min(dmg, 160) * 0.045 * k; z.kz += dz * Math.min(dmg, 160) * 0.045 * k; if (z.hp > 0) return;
  z.dead = true; z.atk = 0; const by = credit ?? z.by ?? net.id; if (by === net.id) { G.kills++; killMark(head); if (head) G.heads++; } else net.send('kill', !!head, by); if (head) z.headless = Math.random() < 0.6; sfx.die(pan(z), z.type, z.headless); z.fall = z.down > 0 ? z.fall : dx * Math.sin(z.yaw) + dz * Math.cos(z.yaw) < 0 ? 1 : -1; if (z.down > 0) z.deadT = 0.5; fx.decal(z.x + dx * 0.6, z.level * H, z.z + dz * 0.6, rnd(1.3, 2.3) * z.scale, 1, z.type === 'bloater' ? new THREE.Color(0.09, 0.16, 0.01) : null);
  if (head !== null) fx.kill(z.x, z.y + (head ? 1.62 : 1.15) * z.scale, z.z, dx, dz, head, z.level * H, z.type === 'bloater', z.headless);
  if (z.type === 'bloater') setTimeout(() => mode !== 'menu' && boomAll(z.x, z.y, z.z, 3.2, 90, true), 260);
  const luck = Math.random(); if (luck < 0.2) dropItem(roll('ammo', takes(by)), z.x, z.z, z.level); else if (luck < 0.27) for (const it of loot('corpse', '')) dropItem(it, z.x, z.z, z.level);
}
// Moves a zombie. o: { stop, cd, down, fall, douse }
function nudge(z, kx, kz, o = {}) { if (!auth()) { net.send('nudge', [z.nid, kx, kz, o], 0); return; } if (z.dead) return; z.kx += kx; z.kz += kz; if (o.stop) { z.atk = 0; z.hitT = 0; } if (o.cd) z.cd = Math.max(z.cd, o.cd); if (o.douse) z.burn = 0; if (o.down && z.type !== 'brute') { z.down = o.down; z.fall = o.fall ?? z.fall; } }
function boomAll(...a) { net.send('boom', a); explode(...a); }
function explode(x, y, z, r, dmg, green) {
  if (auth() && !green) litter.blast(x, y, z, r, 11);
  fx.boom(x, y, z, green, undefined, Math.min(1.25, r / 5)); green ? sfx.burst(pan({ x, y, z })) : sfx.boom(1, pan({ x, y, z })); shake = Math.max(shake, clamp(1.1 - Math.hypot(P.x - x, P.z - z) / 22, 0.12, green ? 0.35 : 0.9)); flash.position.set(x, y + 1, z); flash.color.set(green ? 0xc8c090 : 0xff9040); flash.intensity = green ? 8 : 200; noise(x, z, y, green ? 14 : 45, false);
  if (auth()) for (const q of zs) { const dx = q.x - x, dz = q.z - z, d = Math.hypot(dx, dz) + 0.01; if (d < r && Math.abs(q.y - y) < 2) { damage(q, dmg * (1.2 - d / r), dx / d * 1.4, dz / d * 1.4, false, 'boom'); if (!q.dead && q.type !== 'brute') q.down = 1.6; } }
  if (!green) { if (auth()) for (const v of fleet.list) { const d = Math.hypot(v.x - x, v.z - z); if (d < r + 1 && y < 2 && !v.dead) hitCar(v, dmg * 1.1 * (1.2 - d / (r + 1))); } for (const p of devices) if (p.id === 'propane' && p.t > 0.4 && Math.hypot(p.x - x, p.z - z) < r) { p.t = 0.25; p.lit = true; } }
  const d = Math.hypot(P.x - x, P.z - z); if (d < r && Math.abs(P.y - y) < 2) { if (green) { if (I.worn.face && ITEMS[I.worn.face.id].gas) { toast('Your gas mask holds'); return; } P.sick = Math.max(P.sick, 12); } hurtPlayer((green ? 26 : dmg * 0.28) * (1 - d / r) + 6, green ? 'gas' : 'blast'); }
}
function hurtPlayer(d, how = 'bite') {
  if (!live()) return; if (how === 'bite' || how === 'blast') { let ar = 0; for (const k of ['head', 'face', 'body', 'hands']) { const it = I.worn[k], t = it && ITEMS[it.id]; if (!t?.ar) continue; ar += t.ar; it.dur -= t.wear * d * 0.16; if (it.dur <= 0) { delete I.worn[k]; toast(`Your ${t.n.toLowerCase()} fell apart`); sfx.cloth(); } } d *= 1 - Math.min(0.72, ar); }
  if (how === 'bite') { let r = 1; for (const k of ['body', 'hands']) if (I.worn[k]) r *= ITEMS[I.worn[k].id].bite || 1; if (Math.random() < 0.26 * r) { if (!P.bleed) toast('You are bleeding. Bandage it.'); P.bleed = Math.min(3, P.bleed + 1); } if (Math.random() < 0.13 * r) { if (!P.infect) toast('That bite looks infected'); P.infect = Math.max(P.infect, 12); } }
  if (how !== 'slow') { P.pain = Math.min(100, P.pain + d * 1.3); P.use = 0; P.job = null; G.hold = 0; hurt = Math.min(1, hurt + 0.25 + d * 0.02); shake = Math.max(shake, 0.25); P.flash = 0.1; if (how !== 'bite') P.hurtA = rnd(-3, 3); else fx.blood(P.x, P.y + 1.2, P.z, 0, 0, 5, P.level * H); sfx.hurt(how); } P.hp -= d; P.why = how;
  if (P.hp <= 0) { P.hp = 0; shut(); $('pause').hidden = true; if (P.car) leave(true); P.dead = true; mode = 'dead'; engine(null); sfx.death(); if (net.on && rule !== 'revive') spillPack(); }
}
const wearDown = (it, k = 1) => { const t = ITEMS[it.id]; if (!t.wear || it.dur === undefined) return; it.dur -= t.wear * k; if (it.dur <= 0) { it.dur = 0; if (t.c === 'melee') { I.bag[I.bag.indexOf(it)] = null; toast(`Your ${t.n.toLowerCase()} broke`); sfx.crack(0); } else toast(`${t.n} is worn out. Repair it with a toolbox.`); } };

// ---------- weapons ----------
function muzzlePoint(t) { return local(t.hold === 'long' ? -0.1 : -0.03, 1.36 - P.crouch * 0.3, (t.hold === 'long' ? 0.25 : 0.5) + (t.len || 0.2)); }
function aimFrom() { // where shots start and which way they go
  const o = new THREE.Vector3(P.x, P.y + 1.32 - P.crouch * 0.3, P.z), base = aim.p.clone().sub(o); if (!aim.z) base.y = 0;
  if (aim.z && curB && P.level === curB.floors && aim.z.y < P.y - 1) { const l = Math.hypot(base.x, base.z) || 1; for (let s = 0.2; s < Math.min(2.5, l); s += 0.2) { const x = P.x + base.x / l * s, z = P.z + base.z / l * s; if (W.buildingAt(x, z) !== curB) { o.set(x + base.x / l * 0.15, o.y, z + base.z / l * 0.15); base.copy(aim.p).sub(o); break; } } } // lean out over a roof edge
  if (base.lengthSq() < 0.01) base.set(Math.sin(P.yaw), 0, Math.cos(P.yaw)); return [o, base.normalize()];
}
const pack3 = v => [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)];
const wobble = t => (P.aiming ? 0.45 : 1) * (1 + P.vis * 0.16) * (P.crouch > 0.5 ? 0.75 : 1) * (1 + (P.buff.pk ? 0 : P.pain * 0.006)) * (P.st < 15 ? 1.4 : 1) + (t.hold === 'long' && P.car ? 1.5 : 0);
const square = () => { P.yaw = Math.atan2(aim.p.x - P.x, aim.p.z - P.z); P.run = false; }; // attacking out of a sprint: turn to the crosshair first
function shoot(it, t) {
  square();
  if (P.cd > 0 || P.reload > 0 || P.shove > 0 || P.use > 0) return; if (it.dur <= 0) { sfx.empty(); P.cd = 0.4; toast('Too worn to fire. Use a toolbox on it.'); return; } if (it.ammo <= 0) { sfx.empty(); P.cd = 0.25; reload(); return; } if (it.dur < 25 && Math.random() < 0.05) { sfx.empty(); P.cd = 0.8; toast('Jammed'); return; }
  it.ammo--; P.cd = t.rate; P.recoil = 1; shake = Math.max(shake, 0.05 * t.kick); G.shots++; sfx.shot(it.id); wearDown(it); noise(P.x, P.z, P.y, t.noise); const [o, base] = aimFrom(), mz = muzzlePoint(t);
  fx.muzzle(mz.x, mz.y, mz.z, base.x, base.y, base.z, t.pellets > 1, P.y, t.kick); flash.color.set(0xffb050); flash.position.copy(mz).addScaledVector(base, 0.3); flash.intensity = 70; let any = false; const w = wobble(t), ends = [];
  for (let i = 0; i < (t.pellets || 1); i++) {
    const s = t.pellets ? t.spread * (0.6 + 0.4 * w) : t.spread * w, d = base.clone(); d.x += rnd(-s, s); d.y += rnd(-s, s) * 0.5; d.z += rnd(-s, s); d.normalize(); const max = t.range || 46; let [tw, nx, nz] = wallHit(o, d, max), car = null; { const [tv, v] = fleet.ray(o, d, tw); if (v && v !== P.car) { tw = tv; car = v; nx = -d.x; nz = -d.z; } }
    let tank = null; for (const p of devices) if (p.id === 'propane') { const ax = p.x - o.x, az = p.z - o.z, q = ax * d.x + az * d.z; if (q > 0 && q < tw && Math.abs(ax * d.z - az * d.x) < 0.42 && Math.abs(o.y + d.y * q - p.y - 0.4) < 1.1) { tank = p; tw = q; } }
    const hits = zombiesOn(o, d, tw), pierce = t.pierce || 0, n = Math.min(hits.length, pierce + 1); let end = tw;
    for (let k = 0; k < n; k++) { const [q, z, h] = hits[k], head = h > 1.46 && !t.pellets; any = true; damage(z, t.dmg * (head ? 3 : 1) * (z.alert ? 1 : 1.5) * (k ? 0.6 : 1) * (t.range ? clamp(1.35 - q / t.range, 0.25, 1) : 1), d.x, d.z, head); if (t.pellets && q < 5 && !z.dead && z.type !== 'brute' && Math.random() < 0.2) nudge(z, 0, 0, { down: 1.5 }); if (i < 2) head ? sfx.head(pan(z)) : sfx.hit(pan(z)); if (k === pierce) end = q; }
    const e = o.clone().addScaledVector(d, end); if (end > 1.2) fx.tracer(mz, e, t.pellets > 1); ends.push(pack3(e)); if (end === tw && tw < max) { fx.hit(e, d, t.pellets ? 3 : 7); if (tank) { tank.t = 0.05; tank.lit = true; net.send('lit', tank.nid); } else if (car) { hitCar(car, t.dmg * 0.35); if (i < 1) sfx.clang(pan(car)); } else if (i < 1) sfx.chip(pan(e)); }
  }
  net.send('shot', [it.id, pack3(mz), ends]); if (any) hitMark(); if (it.ammo <= 0 && t.mag > 2) setTimeout(() => mode === 'play' && held() === it && reload(), 220);
}
let markT = 0, markS = 3; function killMark(head) { markS = head ? 4 : 3; markT = performance.now() + 190; }
let hitT = 0; function hitMark() { G.hits++; hitT = performance.now() + 90; }
function reload() { const it = held(), t = tool(); if (!t?.mag || P.reload > 0 || it.ammo >= t.mag || P.use > 0) return; if (!I.count(t.ammo)) { toast(`No ${ITEMS[t.ammo].n.toLowerCase()}`); return; } P.reload = 1; P.job = null; const r = t.reload; sfx.reload(it.id, r / (P.buff.adr ? 1.4 : 1)); }
function loose(it, t, power) { // arrow or bolt
  square();
  const [o, d] = aimFrom(), s = 0.012 * wobble(t); d.x += rnd(-s, s); d.z += rnd(-s, s); d.normalize(); const id = t.ammo, mesh = itemMesh(id + '1'); scene.add(mesh); o.addScaledVector(d, 0.6); d.multiplyScalar(t.speed * power); net.send('arrow', [id, pack3(o), pack3(d)]); arrows.push({ id, mesh, p: o, v: d, dmg: t.dmg * power, left: t.pierce || 0, hit: new Set(), t: 0 }); sfx.bow(); G.shots++; P.recoil = 0.6; wearDown(it); noise(P.x, P.z, P.y, t.noise);
}
function updateArrows(dt) {
  for (const a of arrows) { a.t += dt; const sp = a.v.length(), d = a.v.clone().divideScalar(sp), len = sp * dt, [tw] = wallHit(a.p, d, len + 0.05), [tv, car] = fleet.ray(a.p, d, tw); const end = Math.min(tw, tv); let stop = end < len + 0.05;
    for (const [q, z, h] of zombiesOn(a.p, d, Math.min(end, len))) { if (a.ghost) { a.dead = true; break; } if (a.hit.has(z)) continue; a.hit.add(z); const head = h > 1.46; damage(z, a.dmg * (head ? 2.6 : 1) * (z.alert ? 1 : 2), d.x * 0.6, d.z * 0.6, head); sfx.slice(pan(z)); hitMark(); if (a.left-- <= 0) { a.dead = true; if (Math.random() < 0.65) dropItem(make(a.id, 1), z.x, z.z, z.level); break; } void q; }
    if (!a.dead && stop) { a.dead = true; const p = a.p.clone().addScaledVector(d, Math.max(0, end - 0.15)); sfx.arrow(pan(p)); fx.hit(p, d, 3); if (car && !a.ghost) hitCar(car, 4); if (!a.ghost && Math.random() < 0.75) dropItem(make(a.id, 1), p.x, p.z, clamp(Math.floor((p.y + 0.3) / H), 0, W.NL - 1)); }
    a.p.addScaledVector(a.v, dt); a.v.y -= 3 * dt; a.mesh.position.copy(a.p); a.mesh.lookAt(a.p.x + a.v.x, a.p.y + a.v.y, a.p.z + a.v.z); if (a.t > 3) a.dead = true; if (a.dead) scene.remove(a.mesh); }
  arrows = arrows.filter(a => !a.dead);
}
function swing(it, t) {
  if (P.sw > 0 || P.shove > 0 || P.use > 0) return; square(); const c = t.st * (0.8 + load() * 0.5) * (P.buff.adr ? 0 : 1); P.weak = P.st < c; P.st = Math.max(0, P.st - c); P.stW = 0.7; P.sw = 1; P.swT = t.rate * (P.weak ? 1.5 : 1) * (P.buff.adr ? 0.75 : 1); P.back = !P.back; P.hitDone = false; fx.swing(P, t.reach, t.over, t.stab); sfx.swing(t.w > 2, it.id);
}
function meleeHit(it, t) {
  const hits = []; for (const z of zs) { if (z.dead || Math.abs(z.y - P.y) > 1) continue; const dx = z.x - P.x, dz = z.z - P.z, d = Math.hypot(dx, dz) + 0.01, a = Math.abs(turn(Math.atan2(dx, dz) - P.yaw)); if (d < t.reach + 0.25 * z.scale && (a < t.arc || d < 0.7) && (z.level !== P.level || d < 0.8 || W.clearLine(P.level, P.x, P.z, z.x, z.z))) hits.push([d + a * 0.4, z, dx / d, dz / d]); } hits.sort((a, b) => a[0] - b[0]);
  if (!hits.length) { const [o, d] = aimFrom(), [tv, v] = fleet.ray(o, d, t.reach); if (v) { hitCar(v, t.dmg * 0.12); fx.sparks(o.x + d.x * tv, o.y, o.z + d.z * tv, -d.x, -d.z, 5); sfx.clang(); noise(P.x, P.z, P.y, 14); } return; }
  for (const [, z, dx, dz] of hits.slice(0, t.cleave || 1)) { const back = !z.alert, head = t.over || Math.random() < 0.22, dn = z.down > 0; damage(z, t.dmg * (P.weak ? 0.55 : 1) * (back ? 3 : 1) * (dn ? 1.6 : 1) * (head ? 1.5 : 1) * rnd(0.9, 1.1), dx * 0.35, dz * 0.35, head, 'melee'); const k = t.kb * (z.type === 'brute' ? 0.2 : 1) * (P.weak ? 0.5 : 1); nudge(z, dx * k * 0.5, dz * k * 0.5, { stop: 1, cd: 0.35 + t.kb * 0.03, ...(t.kb > 6 && Math.random() < t.kb * 0.022 ? { down: 1.6, fall: 1 } : {}) }); t.edge ? sfx.slice(pan(z), it.id) : sfx.smash(pan(z), it.id); if (back && z.dead) toast('Silent kill'); }
  G.shots++; hitMark(); if (!net.on) fx.freeze(0.035 + Math.min(0.05, t.kb * 0.006)); shake = Math.max(shake, 0.05 + t.kb * 0.007); wearDown(it); noise(P.x, P.z, P.y, 6);
}
function shove() { if (P.shove > 0 || P.st < 15 || P.car) return; square(); if (!P.level) for (const p of litter.near(P.x, P.z, 2)) { const dx = p.c.x - P.x, dz = p.c.z - P.z, d = Math.hypot(dx, dz) + 0.01; if (d < 1.7 && (dx * Math.sin(P.yaw) + dz * Math.cos(P.yaw)) / d > 0.3) { litter.kick(p, dx / d, dz / d, Math.min(7, 90 / (p.m + 8)), 1.2); litter.on.sound(p, 3); } } P.st -= 15; P.stW = 0.6; P.shove = 1; P.reload = 0; P.sw = 0; sfx.whoosh(); for (const z of zs) { if (z.dead || z.level !== P.level) continue; const dx = z.x - P.x, dz = z.z - P.z, d = Math.hypot(dx, dz) + 0.01; if (d < 1.9 && (dx * Math.sin(P.yaw) + dz * Math.cos(P.yaw)) / d > 0.1) { const k = z.type === 'brute' ? 2 : 9; damage(z, 6, 0, 0, null); nudge(z, dx / d * k, dz / d * k, { stop: 1, cd: 0.8, ...(Math.random() < 0.4 ? { down: 1.5, fall: -1 } : {}) }); sfx.hit(pan(z)); } } }
function throwItem(it) {
  if (!P.car) square();
  const t = ITEMS[it.id]; if (P.thr > 0 || P.car || P.use > 0) return; if (t.fire && !I.flame(true)) { toast('You need matches or a lighter'); return; } if (t.fire) sfx.strike(); P.thr = 1; P.reload = 0; const id = it.id; if (--it.n <= 0) I.bag[I.bag.indexOf(it)] = null; sfx.whoosh();
  const o = local(0, 1.6, 0.3), q = aim.p.clone(), f = q.clone().sub(o); f.y = 0; const d = f.length(), dir = f.normalize(), max = Math.min(16 - t.w * 2, d), [w] = wallHit(new THREE.Vector3(P.x, P.y + 1.5, P.z), dir, max + 0.3), k = Math.max(0.2, w < max + 0.3 ? w - 0.4 : max); q.copy(o).addScaledVector(dir, k); const L = floorUnder(q.x, q.z, aim.z ? aim.z.level : P.level); q.y = L * H; const m = [uid(), id, pack3(o), pack3(q), L, 0.35 + k * 0.035]; toss(m, net.id); net.send('toss', m);
}
function toss([n, id, o, t, L, d], by) { const mesh = itemMesh(id); scene.add(mesh); flying.push({ nid: n, by, id, o: new THREE.Vector3(...o), t: new THREE.Vector3(...t), L, k: 0, d, mesh }); }
const lamp = (x, y, z, col, power, fire) => { const s = { x, y, z, col, power, fire, own: true }; W.lamps.push(s); lightT = 0; return s; };
const douse = (x, z, L) => { for (const q of fireZones) if (q.L === L && Math.hypot(q.x - x, q.z - z) < 3) q.t -= 1.2; };
function burnGround(x, z, L, t = 7, by) { const y = L * H; fireZones.push({ by, x, y, z, L, t, s: lamp(x, y + 0.8, z, 0xff6a20, 48, true) }); }
function land(m) {
  const { x, y, z } = m.t; if (m.id === 'molotov') { scene.remove(m.mesh); sfx.glass(pan(m.t)); sfx.fire(pan(m.t)); fx.splash(x, y, z); flash.position.set(x, y + 1.2, z); flash.color.set(0xff8030); flash.intensity = 90; burnGround(x, z, m.L, 7, m.by); noise(x, z, y, 12, false); return; }
  m.mesh.position.set(x, y + 0.05, z); m.mesh.rotation.set(0, Math.random() * 6, 0); devices.push({ nid: m.nid, by: m.by, id: m.id, x, y, z, L: m.L, mesh: m.mesh, t: { grenade: 1.1, stickgrenade: 1.3, pipebomb: 4.5, firecracker: 6, flare: 60, glowstick: 180 }[m.id], s: m.id === 'flare' ? lamp(x, y + 0.4, z, 0xff2a18, 55, true) : m.id === 'glowstick' ? lamp(x, y + 0.4, z, 0x50ff60, 14) : null }); sfx.land(pan(m.t), m.id);
}
function updateDevices(dt) {
  for (const p of devices) { credit = p.by ?? null; if (p.id === 'propane') { if (!p.lit) continue; p.t -= dt; if (p.t <= 0) { p.dead = true; explode(p.x, p.y, p.z, 6, 420); burnGround(p.x, p.z, p.L, 5); } continue; }
    p.t -= dt; if (p.id === 'pipebomb') { p.b = (p.b || 0) - dt; if (p.b <= 0) { p.b = Math.max(0.08, p.t * 0.14); sfx.beep(pan(p)); fx.glow.add(p.x, p.y + 0.12, p.z, 0, 0, 0, 0.09, 0.5, 0.2, 8, 0.6, 0.3); } } if (p.id === 'firecracker' && Math.random() < dt * 14) { sfx.crack(pan(p)); fx.sparks(p.x, p.y + 0.1, p.z, 0, 0, 5); } if (p.id === 'flare' && Math.random() < dt * 40) fx.glow.add(p.x, p.y + 0.08, p.z, rnd(-1, 1), rnd(1, 3), rnd(-1, 1), 0.35, 0.12, 0.03, 9, 1.2, 0.6, 1, 6);
    if (['pipebomb', 'firecracker', 'flare'].includes(p.id)) for (const z of zs) if (!z.dead && z.level === p.L && Math.hypot(z.x - p.x, z.z - p.z) < (p.id === 'flare' ? 9 : 17) && z.type !== 'brute') { if (p.id === 'flare' && z.alert) continue; if (Math.hypot(z.x - P.x, z.z - P.z) > 2.2) { z.lure = p; z.lureT = 0.5; } }
    if (p.t <= 0) { p.dead = true; if (p.id === 'grenade') explode(p.x, p.y, p.z, 5, 300); if (p.id === 'stickgrenade') explode(p.x, p.y, p.z, 6, 380); if (p.id === 'pipebomb') explode(p.x, p.y, p.z, 5.5, 360); } }
  credit = null; for (const p of devices) if (p.dead) { scene.remove(p.mesh); if (p.s) unlamp(p.s); } devices = devices.filter(p => !p.dead);
}

// ---------- using things ----------
function equipped() { P.reload = 0; P.draw = 0; P.sw = 0; P.spray = 0; }
function select(k) { if (P.use > 0) return; const it = I.bag[k]; if (!it) return; const t = ITEMS[it.id]; if (HOLD.includes(t.c) || t.hold) { if (P.slot !== k) { P.slot = k; equipped(); P.cd = Math.max(P.cd, 0.22); sfx.click(); } } else useItem(it, k); }
function cycle(d) { for (let i = 1; i <= 6; i++) { const k = (P.slot + d * i + 60) % 6, it = I.bag[k]; if (it && (HOLD.includes(ITEMS[it.id].c) || ITEMS[it.id].hold)) { select(k); return; } } }
function consume(it) { if (it.uses) { it.uses--; if (it.uses > 0) return; } else if (--it.n > 0) return; const k = I.bag.indexOf(it); if (k >= 0) I.bag[k] = null; }
const nearCar = r => { let b = null, bd = r; if (P.level === 0) for (const v of fleet.near) { const d = Math.hypot(v.x - P.x, v.z - P.z) - v.T.W; if (d < bd && fleet.hits(v, P.x, P.z, 1.2)) { bd = d; b = v; } } return b; };
function useItem(it, k) {
  const t = ITEMS[it.id]; if (P.use > 0 && mode === 'play') return;
  if (HOLD.includes(t.c) || t.hold) { if (k >= 6) { const a = I.bag[P.slot]; I.bag[P.slot] = it; I.bag[k] = a; } else P.slot = k; equipped(); return; }
  if (t.slot) { const off = I.wear(k); if (off) dropItem(off); sfx.cloth(); toast(`${t.n} on`); return; }
  if (CRUMBS.includes(t.c)) { P.food = clamp(P.food + (t.f || 0), 0, 100); P.water = clamp(P.water + (t.h || 0), 0, 100); P.st = clamp(P.st + (t.stam || 0), 0, 100); P.hp = clamp(P.hp + (t.hp || 0), 0, 100); P.pain = Math.max(0, P.pain - (t.pain || 0)); if (t.buff) P.buff[t.buff] = t.t; if (t.risk && Math.random() < t.risk) { P.sick = 45; toast('That was a mistake. You feel sick.'); } t.c === 'food' ? sfx.eat(it.id) : sfx.drink(it.id); if (mode === 'play') { P.use = 1; P.useT = 0.7; P.job = null; } consume(it); return; }
  if (t.c === 'med') { if (it.id === 'bandage' && !P.bleed && P.hp >= 100) { toast('You are not hurt'); return; } if (t.leg && !P.leg) { toast('Your legs are fine'); return; } if (mode === 'inv') closeInv(); P.use = 1; P.useT = t.time * (P.buff.adr ? 0.6 : 1); P.useN = t.n; sfx.heal(it.id); P.job = () => { if (t.hp) P.heal = (P.heal || 0) + t.hp; if (t.bleed) P.bleed = 0; if (t.infect) P.infect = Math.max(0, P.infect - t.infect); if (t.dirty && Math.random() < t.dirty) P.infect = Math.max(P.infect, 8); if (t.pain) P.pain = Math.max(0, P.pain - t.pain); if (t.sick) P.sick = 0; if (t.leg) P.leg = false; if (t.stam) P.st = 100; if (t.buff) P.buff[t.buff] = t.t; consume(it); sfx.loot(); }; return; }
  if (it.id === 'battery' || it.id === 'lampoil') { const w = [I.worn.light, I.worn.head].find(q => q && ITEMS[q.id].cell === it.id && q.charge < 95); if (!w) { toast(it.id === 'battery' ? 'No light that needs batteries' : 'You are not carrying an oil lamp'); return; } w.charge = 100; consume(it); sfx.click(); toast(`${ITEMS[w.id].n} refilled`); return; }
  if (it.id === 'fuel') { const v = nearCar(3); if (!v || !v.T.tank || v.dead) { toast('Stand next to a vehicle to refuel it'); return; } v.fuel = Math.min(v.T.tank, v.fuel + v.T.tank * 0.5); carSync(v, 1); consume(it); sfx.refuel(); toast(`${v.T.n} refuelled`); return; }
  if (it.id === 'toolbox') { const v = nearCar(3); if (v && !v.dead && !v.driven && v.hp < v.T.hp * 0.95) { if (mode === 'inv') closeInv(); P.use = 1; P.useT = 3; P.useN = 'Repairing'; P.job = () => { v.hp = Math.min(v.T.hp, v.hp + v.T.hp * 0.45); v.fire = 0; carSync(v, 1); consume(it); sfx.clang(); toast(`${v.T.n} repaired`); }; noise(P.x, P.z, P.y, 10); return; } const h = held(); if (h && h.dur < 90) { h.dur = Math.min(100, h.dur + 60); consume(it); sfx.clang(); toast(`${ITEMS[h.id].n} repaired`); } else toast('Nothing here needs repair'); return; }
  if (it.id === 'candle' || it.id === 'propane') { if (P.car) return; if (t.fire && !I.flame(true)) { toast('You need matches or a lighter'); return; } const p = local(0, 0, 0.9), e = { x: p.x, z: p.z, level: P.level }; W.collide(e, 0.25); const m = [uid(), it.id, e.x, e.z, P.level, 240]; place(m, net.id); net.send('place', m); consume(it); it.id === 'candle' ? sfx.strike() : sfx.thud(); if (it.id === 'propane') toast('Shoot it when they gather'); return; }
  toast(t.d || `${t.n} is for crafting`);
}
function place([n, id, x, z, L, t], by) { const y = L * H, mesh = itemMesh(id); mesh.position.set(x, y, z); scene.add(mesh); devices.push({ nid: n, by, id, x, y, z, L, mesh, t: id === 'propane' ? 1 : t, s: id === 'candle' ? lamp(x, y + 0.5, z, 0xffa040, 12, true) : null }); }
function lightItems() { return [I.worn.light, I.worn.head].filter(q => q && ITEMS[q.id].light); }
function toggleLight() { if (driving()) { P.car.beam = !P.car.beam; sfx.click(); return; } const l = lightItems(); if (!l.length) { toast('You have no light. Look for a flashlight.'); return; } if (!P.torch) { const oil = l.find(q => ITEMS[q.id].fire && q.charge > 0); if (oil && l.length < 2 && !I.flame(true)) { toast('You need matches or a lighter to light the lamp'); return; } if (oil) sfx.strike(); } P.torch = !P.torch; sfx.click(); }
function updateLight(dt) { let on = false; if (P.torch) for (const q of lightItems()) { const t = ITEMS[q.id]; if (q.charge <= 0) { if (I.take(t.cell)) { q.charge = 100; toast(`Changed the ${ITEMS[t.cell].n.toLowerCase()}`); } else continue; } q.charge = Math.max(0, q.charge - t.drain * dt); on = true; if (q.charge <= 0 && !I.count(t.cell)) toast(`${t.n} is out of ${ITEMS[t.cell].n.toLowerCase()}`); } if (P.torch && !on) { P.torch = false; sfx.click(); } }

// ---------- containers ----------
const TITLE = { crate: 'Supply crate', fridge: 'Fridge', shelf: 'Shelves', counter: 'Counter', desk: 'Desk', locker: 'Locker', cabinet: 'Cabinet', bed: 'Bed', sofa: 'Sofa', boxes: 'Boxes', gurney: 'Medical cart', stove: 'Kitchen', bin: 'Bin', suitcase: 'Suitcase', trunk: 'Trunk', gondola: 'Shelves', rack: 'Clothes rail', display: 'Display table', basin: 'Bathroom cabinet', wardrobe: 'Wardrobe', sink: 'Kitchen cupboard' }, title = k => TITLE[k] || k;
const ui = inventoryUI({ inv: () => I, icon, use: useItem, drop: it => { dropItem(it); mine.add(drops.at(-1)?.id); }, msg: toast, sound: n => sfx[n]?.(), close: () => closeInv(), stats: () => chips().map(([n, c, d]) => `<div class="chip ${c}"><b>${n}</b>${d}</div>`).join('') || '<div class="chip"><b>Healthy</b>Nothing to treat</div>' });
function openInv(box, fire) { if (mode !== 'play') return; mode = 'inv'; engine(P.car ? 0 : null); document.body.classList.add('inv'); for (const k in keys) keys[k] = false; mouse.down = mouse.alt = false; ui.open(box, fire); sfx.zip(); }
function closeInv() { if (mode !== 'inv') return; ui.close(); mode = 'play'; document.body.classList.remove('inv'); equipped(); }
// Containers are opened through the host, which rolls the loot and lets one player in at a time.
const refOf = c => c.T ? ['v', fleet.list.indexOf(c)] : c.kind === 'crate' ? ['c', W.crates.indexOf(c)] : ['s', W.stores.indexOf(c)], byRef = r => ({ v: fleet.list, c: W.crates, s: W.stores })[r?.[0]]?.[r[1]];
function search(c) { auth() ? openFor(c, net.id) : net.send('open', refOf(c), 0); }
function openFor(c, who) { if (c.lock != null && c.lock !== who) { who === net.id ? toast('Someone is already searching that') : net.send('busy', 0, who); return; } if (net.on) c.lock = who; const need = !(who === net.id ? I.worn.back : mates.get(who)?.gear.back); c.items ??= c.T ? loot(c.type === 'police' || c.type === 'ambulance' ? c.type : 'trunk', '', 0.9, takes(who), need) : loot(c.kind, c.place, c.kind === 'crate' ? 1 : c.place === 'mall' ? 0.6 : 0.8, takes(who), need); if (who === net.id) showBox(c, c.items); else net.send('box', [refOf(c), c.items], who); }
function showBox(c, items) { if (mode !== 'play') { boxDone(c, items); return; } if (c.kind === 'crate') setCrate(c, false); openInv({ title: c.T ? `${c.T.n} trunk` : title(c.kind), items, done: i => boxDone(c, i) }); }
function boxDone(c, items) { putBox(c, items); net.send('shut', [refOf(c), items]); }
function putBox(c, items) { c.items = items; c.lock = null; if (c.kind === 'crate' && c.full) setCrate(c, false); if (c.T) c.locked = false; }

// ---------- vehicles ----------
// A vehicle belongs to whoever drives it, or to the host while it is empty.
const myCar = v => !net.on || (v.driver != null ? v.driver === net.id : net.host), driving = () => P.car && !P.ride;
function hitCar(v, d) { if (v.dead || d <= 0) return; if (!myCar(v)) { net.send('chit', [fleet.list.indexOf(v), d], v.driver ?? 0); return; } if (v.hp > 0 && v.hp <= d) setTimeout(() => carSync(v)); v.hp -= d; if (v.hp <= 0) { v.hp = 0; if (!(v.fire > 0)) { if (v.T.quiet) { v.dead = true; v.on = false; if (P.car === v) { toast('The bike is wrecked'); leave(); } return; } v.fire = 4.5; v.on = false; if (P.car === v) { toast('It is on fire. Get out!'); } sfx.fire(pan(v)); } } }
function enter(v) { if (!v.T.open) sfx.cardoor(); P.reload = 0; P.sw = 0; P.level = 0; P.crouch = 0; keys.KeyX = false; P.sneak = false; if (v.driver != null) { P.car = v; P.ride = true; flowAt = -1; toast('Riding along'); return; } P.ride = false; v.driver = net.id; W.release(v); P.car = v; v.on = true; v.driven = true; v.beam = night > 0.35; moved.add(v); P.reload = 0; P.sw = 0; P.level = 0; P.crouch = 0; keys.KeyX = false; P.sneak = false; if (!v.T.quiet) { sfx.starter(v.fuel > 0, v.T.open); if (v.fuel <= 0) toast('Out of fuel. You need a jerrycan.'); noise(P.x, P.z, 0, 16); } flowAt = -1; carSync(v, 1); }
function leave(force) {
  const v = P.car, s = Math.sin(v.ry), c = Math.cos(v.ry), W_ = v.T.W + 0.5, L = v.T.L + 0.5; for (const [a, f] of [[1, 0.3], [-1, 0.3], [1, -1], [-1, -1], [0, -9], [0, 9]]) { const e = { x: v.x + c * a * W_ + s * (Math.abs(f) > 5 ? Math.sign(f) * L : f), z: v.z - s * a * W_ + c * (Math.abs(f) > 5 ? Math.sign(f) * L : f), level: 0 }, i = W.cellOf(e), x = e.x, z = e.z; W.collide(e, 0.33, 'car'); if (!force && (Math.hypot(e.x - x, e.z - z) > 0.3 || !W.walk[i] || fleet.near.some(o => o !== v && fleet.hits(o, e.x, e.z, 0.3)))) continue; P.x = e.x; P.z = e.z; P.y = 0; P.level = 0; P.vx = v.vx * 0.5; P.vz = v.vz * 0.5; P.car = null; if (!P.ride) { v.on = false; v.driven = false; v.beam = false; v.driver = null; carSync(v, 1); } P.ride = false; engine(null); if (!v.T.open) sfx.cardoor(); if (Math.abs(v.sp) > 7) hurtPlayer(Math.abs(v.sp) - 4, 'fall'); flowAt = -1; return; } toast('No room to get out here');
}
const env = { collide(e, R, v) { W.collide(e, R, 'car', true); for (const o of fleet.near) { if (o === v || Math.abs(o.x - e.x) > 5 || Math.abs(o.z - e.z) > 5) continue; const h = fleet.hits(o, e.x, e.z, R); if (!h) continue; const m = v.T.ram / (v.T.ram + o.T.ram * (o.dead ? 0.8 : 1)), px = h[0], pz = h[1]; if (Math.hypot(v.vx, v.vz) > 1) { if (o.driver == null) { if (o.cells) W.release(o); ghosts.delete(o); moved.add(o); } const l = Math.hypot(px, pz) + 1e-6, rv = -(v.vx * px + v.vz * pz) / l; if (rv > 0 && (o.driver == null || o.driver === net.id)) { o.vx -= px / l * rv * m * 0.55; o.vz -= pz / l * rv * m * 0.55; { const ix = -px / l * rv * m, iz = -pz / l * rv * m; o.w -= clamp(((e.z - o.z) * ix - (e.x - o.x) * iz) * 0.5, -3.2, 3.2); o.loosen = 1.2; } if (rv > 4) hitCar(o, (rv - 3) * 5); } } e.x += px * (1.05 - m * 0.35); e.z += pz * (1.05 - m * 0.35); } } };
// Vehicle state on the wire. edit = 1 also overrides health, fuel and locks on the receiving side.
function carSync(v, edit = 0) { if (net.on) net.send('car', packCar(v, edit)); }
const r2 = x => Math.round(x * 100) / 100, packCar = (v, edit) => [fleet.list.indexOf(v), r2(v.x), r2(v.z), Math.round(v.ry * 1000) / 1000, r2(v.vx), r2(v.vz), r2(v.sp), r2(v.steer), v.driver ?? -1, +!!v.beam, edit || myCar(v) ? [r2(v.hp), r2(v.fuel), r2(v.fire || 0), +!!v.dead, +!!v.keyed, +!!v.locked, v.char] : 0];
function readCar(a, from, snap) {
  const v = fleet.list[a[0]]; if (!v) return; if (driving() && P.car === v) { if (a[8] >= 0 && a[8] !== net.id && a[8] < net.id) { P.ride = true; toast('Someone else took the wheel'); } else { if (a[10] && a[8] < 0) [v.hp, v.fuel, v.fire] = a[10]; return; } }
  if (v.driver == null && a[8] >= 0) v.on = true; if (v.driver != null && a[8] < 0) v.on = false; v.driver = a[8] < 0 ? null : a[8]; v.driven = a[8] >= 0; v.beam = !!a[9]; v.net = { x: a[1], z: a[2], ry: a[3] }; [v.vx, v.vz, v.sp, v.steer] = a.slice(4, 8); if (a[10]) { const [hp, fuel, fire, dead, keyed, locked, char] = a[10]; Object.assign(v, { hp, fuel, fire, dead: !!dead, keyed: !!keyed, locked: !!locked, char }); }
  moved.delete(v); if (snap || Math.hypot(v.x - a[1], v.z - a[2]) > 5) { v.x = a[1]; v.z = a[2]; v.ry = a[3]; } if (v.cells) W.release(v); ghosts.add(v);
}
const ghosts = new Set(); let carT = 0;
function ghostCars(dt) { for (const v of ghosts) { const n = v.net, still = Math.hypot(v.vx, v.vz) < 0.12; n.x += v.vx * dt; n.z += v.vz * dt; const k = damp(14, dt); v.x += (n.x - v.x) * k; v.z += (n.z - v.z) * k; v.ry += turn(n.ry - v.ry) * k; v.spin += v.sp * dt / 0.36; if (still && Math.hypot(n.x - v.x, n.z - v.z) < 0.02) { v.vx = v.vz = v.sp = 0; if (v.driver == null) { v.ry = n.ry; W.occupy(v); flowAt = -1; ghosts.delete(v); } } syncCar(v); } }
function updateCars(dt) {
  ghostCars(dt); if (P.ride) { const v = P.car; P.x = v.x; P.z = v.z; P.y = 0; P.level = 0; P.vis = 0; if (v.dead) { leave(true); hurtPlayer(35, 'blast'); } else engine(v.driver != null && !v.T.quiet ? clamp(Math.abs(v.sp) / v.T.top, 0, 1) * 0.8 : null, 0, v.T.open, undefined, v.T.ram); }
  const v = driving() ? P.car : null; if (v) {
    const gas = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0), st = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), f0 = v.fuel; if (v.T.quiet && gas > 0) { P.st = Math.max(0, P.st - 4 * dt); v.ped = (v.ped || 0) + v.sp * dt * 1.6; } fleet.step(v, { gas: v.T.quiet && P.st < 1 ? 0 : gas, steer: st, brake: keys.Space }, dt, env); if (f0 > 0 && v.fuel <= 0 && v.T.tank) { toast('Out of fuel'); v.on = true; }
    if (v.impact > 4) { const d = (v.impact - 3.5) * 16 / v.T.ram; hitCar(v, d); sfx.crash(clamp(v.impact / 14, 0.3, 1)); shake = Math.max(shake, v.impact * 0.035); noise(v.x, v.z, 0, 20); fx.crash(v, v.impact); if (v.impact > (v.T.open ? 6 : 11)) { hurtPlayer((v.impact - (v.T.open ? 5 : 9)) * 2.4, 'fall'); if (Math.random() < 0.15) breakLeg(); } if (v.T.open && v.impact > 9 && P.car) { toast('You came off'); leave(true); } }
    if (P.car) { P.x = v.x; P.z = v.z; P.y = 0; P.level = 0; P.vis = 0; const sp = Math.abs(v.sp); if (!v.T.quiet && v.fuel > 0) { P.nT = (P.nT || 0) - dt; if (P.nT < 0) { P.nT = 0.5; noise(v.x, v.z, 0, 11 + sp * 0.8); } } engine(v.on && v.fuel > 0 && !v.T.quiet ? clamp(sp / v.T.top * 0.8 + Math.abs(gas) * 0.2, 0, 1) : v.slide > 2 ? 0 : null, v.slide > 2.2 ? v.slide : 0, v.T.open, Math.abs(gas), v.T.ram); }
  }
  for (const o of moved) { if (o !== P.car) { fleet.step(o, { gas: 0, steer: 0, brake: Math.abs(o.sp) < 3 }, dt, env); if (Math.hypot(o.vx, o.vz) < 0.12) { o.vx = o.vz = o.w = 0; if (!o.cells) W.occupy(o); flowAt = -1; moved.delete(o); carSync(o); } } syncCar(o); }
  carT -= dt; if (net.on && carT <= 0) { carT = 0.066; for (const o of moved) carSync(o); }
  for (const o of fleet.near) litter.hitBy(o, fleet, dt); litter.update(dt, zs);
  for (const o of fleet.near) { const sp = Math.hypot(o.vx, o.vz); if (sp > 2.5 && moved.has(o)) for (const z of zs) { if (z.dead || z.level || z.rt > time) continue; const h = fleet.hits(o, z.x, z.z, 0.3); if (!h) continue; const dx = o.vx / sp, dz = o.vz / sp; z.rt = time + 0.35; damage(z, sp * 15 * o.T.ram, dx * 0.7, dz * 0.7, false, 'boom'); nudge(z, dx * sp * 0.6 + rnd(-2, 2), dz * sp * 0.6 + rnd(-2, 2), { down: 1.7 }); sfx.smash(pan(z), 'car'); shake = Math.max(shake, 0.12); const k = (z.type === 'brute' ? 0.35 : 0.9) + (o.T.ram > 1.3 ? 0.05 : 0); o.vx *= k; o.vz *= k; hitCar(o, (z.type === 'brute' ? 26 : 5) / o.T.ram); if (o === P.car && o.T.open && z.type !== 'walker') hurtPlayer(4, 'fall'); }
    if (o.fire > 0 && myCar(o)) { o.fire -= dt; if (o === P.car && !o.T.open) { P.burnT = (P.burnT || 0) - dt; if (P.burnT <= 0) { P.burnT = 0.5; hurtPlayer(4, 'fire'); } } if (o.fire <= 0) { o.dead = true; o.char = 1; o.on = false; if (P.car === o) { leave(true); hurtPlayer(35, 'blast'); } o.driver = null; boomAll(o.x, 0, o.z, 6, 330); burnGround(o.x, o.z, 0, 9); net.send('blaze', [o.x, o.z, 9]); carSync(o, 1); } } }
}
function breakLeg() { if (!P.leg) { P.leg = true; toast('Your leg is broken. You need a splint.'); sfx.crack(0); } }

const litter = new Loose({
  sync: s => net.send('prop', s), mine: myCar, changed: () => { flowAt = -1; },
  sound: (p, v, hit) => { const d = Math.hypot(p.c.x - P.x, p.c.z - P.z); if (d > 30) return; const k = clamp(v / 9, 0.12, 1); p.metal ? sfx.clang(k, pan(p.c), p) : sfx.thud(pan(p.c), k, p); if (hit && P.car && d < 6) shake = Math.max(shake, clamp(v * p.m * 0.0009, 0, 0.2)); if (hit && v > 5) fx.sparks(p.c.x, p.c.y, p.c.z, 0, 0, p.metal ? 8 : 2); if (p.fire && v > 2.5) for (let i = 0; i < 14; i++) fx.fire(p.fire.x + rnd(-0.4, 0.4), p.fire.y, p.fire.z + rnd(-0.4, 0.4), 0.6); },
  struck: (p, z, v) => { const l = Math.hypot(p.v.x, p.v.z) + 0.01, dx = p.v.x / l, dz = p.v.z / l; damage(z, Math.min(160, v * p.m * 0.5), dx * 0.5, dz * 0.5, false, 'boom'); nudge(z, dx * v * 0.6, dz * v * 0.6, p.m > 12 ? { down: 1.5 } : {}); sfx.smash(pan(z)); },
});

// ---------- what E does right here ----------
function board(d, n) { W.setPlanks(d, n); d.hp = n * 90; net.send('door', [W.doors.indexOf(d), n]); }
function interaction() {
  if (P.car) return Math.abs(P.car.sp) < 6 ? { t: 'Get out', time: 0.01, f: () => leave(), hide: Math.abs(P.car.sp) > 1 } : null; let best = null, bs = 1e9; const see = (x, z, max, o, ax = x, az = z) => { const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz); if (d > max || !W.reach(P.level, P.x, P.z, ax, az)) return; const s = d + (d > 0.4 ? Math.abs(turn(Math.atan2(dx, dz) - P.yaw)) * 0.45 : 0) + (o.bias || 0); if (s < bs) { bs = s; best = { ...o, x, z, y: o.y ?? P.level * H + 0.9 }; } };
  if (rule === 'revive') for (const m of mates.values()) if (m.dead && m.level === P.level) see(m.x, m.z, 1.9, { t: `Revive ${net.names.get(m.id) || 'teammate'}`, time: 4, f: () => { net.send('revive', 0, m.id); sfx.zip(); }, bias: -1, y: m.y + 0.5 });
  for (const d of drops) if (d.L === P.level) see(d.x, d.z, 1.7, { t: takeText(d.it), time: 0.01, f: () => pick(d), bias: -0.4, y: d.y + 0.3 });
  for (const c of W.crates) if (c.level === P.level && (c.full || c.items?.length)) see(c.x, c.z, 1.9, { t: c.full ? 'Search supply crate' : 'Supply crate', time: c.full ? 0.5 : 0.15, f: () => search(c), bias: -0.3 });
  for (const s of W.stores) if (s.level === P.level && Math.abs(s.x - P.x) < 4 && Math.abs(s.z - P.z) < 4) { const x = clamp(P.x, s.x0, s.x1), z = clamp(P.z, s.z0, s.z1); if (!s.items || s.items.length) see(x, z, 1.15, { t: `${s.items ? 'Open' : 'Search'} ${title(s.kind).toLowerCase()}`, time: s.items ? 0.15 : 0.55, f: () => search(s), y: s.y }, clamp(x, s.x0 + 0.05, s.x1 - 0.05), clamp(z, s.z0 + 0.05, s.z1 - 0.05)); }
  if (P.level === 0) {
    for (const f of W.fires) if (f.cook) see(f.x, f.z, 1.8, { t: 'Cook on the fire', time: 0.2, f: () => openInv(null, true), y: 1.1 });
    for (const v of fleet.near) { if (Math.hypot(v.x - P.x, v.z - P.z) > 5) continue; const h = fleet.hits(v, P.x, P.z, 1.1); if (!h) continue; const [, , f, l] = h, s = Math.sin(v.ry), c = Math.cos(v.ry); if (v.T.trunk && f < -v.T.L * 0.72 && Math.abs(l) < v.T.W + 0.6 && !v.T.open || v.T.trunk && v.dead && f < 0) { if (v.char && !v.items) continue; if (v.items && !v.items.length) { see(v.x - s * v.T.L, v.z - c * v.T.L, 2.2, { t: 'Open empty trunk', time: 0.2, f: () => search(v), bias: 0.3 }, v.x, v.z); continue; } const bar = I.count('crowbar'); see(v.x - s * v.T.L, v.z - c * v.T.L, 2.2, { t: v.locked ? (bar ? 'Pry trunk open' : 'Force trunk (loud)') : 'Search trunk', time: v.locked ? (bar ? 0.8 : 2.4) : 0.45, f: () => { if (v.locked && !bar) { sfx.crash(0.4); noise(P.x, P.z, 0, 18); } search(v); } }, v.x, v.z); } else if (!v.dead && !(v.fire > 0) && !(v.driver != null && v.T.open)) { const x = clamp(l, -v.T.W, v.T.W), q = clamp(f, -v.T.L, v.T.L); see(v.x + c * x + s * q, v.z - s * x + c * q, 1.6, { t: v.driver != null ? `Ride in ${v.T.n.toLowerCase()}` : `${v.keyed ? 'Drive' : 'Hotwire'} ${v.T.n.toLowerCase()}${v.T.tank && v.fuel <= 0 ? ' (no fuel)' : ''}`, time: v.keyed || v.driver != null ? 0.2 : 2.6, f: () => { v.keyed = true; enter(v); }, y: 1.2 }, v.x, v.z); } }
    for (const d of W.doors) if (d.planks < 3) { const n = I.count('plank'); see(d.x, d.z, 1.6, { t: n ? `Board up door (${d.planks}/3)` : 'You need planks to board this door', time: n ? 0.7 : 0, f: () => { I.take('plank'); board(d, d.planks + 1); sfx.wood(); noise(P.x, P.z, 0, 9); flowAt = -1; }, bias: n ? 0.35 : 1.2, y: 1.3 }, d.alongX ? d.x : d.x + Math.sign(P.x - d.x) * 0.3, d.alongX ? d.z + Math.sign(P.z - d.z) * 0.3 : d.z); }
  }
  const b = curB; if (!best && b && b.roof && P.level === b.floors) { // over the edge: onto a neighbour's roof if there is one, else down to the street
    const fx_ = Math.sin(P.yaw), fz = Math.cos(P.yaw), ax = Math.abs(fx_) > Math.abs(fz), dx = ax ? Math.sign(fx_) : 0, dz = ax ? 0 : Math.sign(fz);
    if (W.buildingAt(P.x + dx * 1.1, P.z + dz * 1.1) !== b) for (const far of [1.1, 1.7, 2.4, 3.2]) { const x = P.x + dx * far, z = P.z + dz * far, o = W.buildingAt(x, z); if (o === b || x < 1 || z < 1 || x > N - 1 || z > N - 1) continue; const L = o ? o.floors : 0; if (o ? !o.roof || L > P.level : far > 1.8) continue; if (!W.walk[W.id(L, Math.floor(x), Math.floor(z))]) continue; const n = P.level - L, hp = n > 1 ? 7 * (n - 1) + (o ? 0 : 3) : 0; return { t: `${o ? (n ? 'Drop to next roof' : 'Jump to next roof') : 'Jump down'}${hp ? ` (−${hp} health)` : ''}`, time: 0.3, x, z, y: P.level * H + 0.6, f: () => { P.x = Math.floor(x) + 0.5; P.z = Math.floor(z) + 0.5; P.level = L; P.dropHp = hp; } }; }
  }
  return best;
}

// ---------- update ----------
function vertical(e, dt) { const g = W.ground(e); if (e.y > g + 0.5) { e.vy -= 20 * dt; e.y = Math.max(g, e.y + e.vy * dt); if (e.y <= g + 0.01) { e.vy = 0; return true; } } else { e.y += (g - e.y) * damp(18, dt); e.vy = 0; } return false; }
function survive(dt) {
  const slow = P.buff.vit ? 0.55 : 1, act = P.vis > 5 ? 1.5 : 1; P.food = Math.max(0, P.food - 100 / 440 * slow * act * dt); P.water = Math.max(0, P.water - 100 / 330 * slow * act * (P.sick > 0 ? 2 : 1) * dt); for (const k in P.buff) if ((P.buff[k] -= dt) <= 0) delete P.buff[k];
  if (P.food <= 0) hurtPlayer(0.7 * dt, 'slow'); if (P.water <= 0) hurtPlayer(1.1 * dt, 'slow'); if (P.bleed > 0) { hurtPlayer(0.55 * P.bleed * dt, 'slow'); P.bt = (P.bt || 0) - dt; if (P.bt < 0) { P.bt = 0.9; fx.decal(P.x + rnd(-0.2, 0.2), P.level * H, P.z + rnd(-0.2, 0.2), rnd(0.2, 0.4)); } }
  if (P.infect > 0) { P.infect = Math.min(100, P.infect + 0.3 * dt); if (P.infect > 55) hurtPlayer((P.infect > 95 ? 2 : 0.35) * dt, 'slow'); } if (P.sick > 0) { P.sick -= dt; hurtPlayer(0.25 * dt, 'slow'); } P.pain = Math.max(0, P.pain - 1.4 * dt); if (P.heal > 0) { const h = Math.min(P.heal, 18 * dt); P.heal -= h; P.hp = Math.min(100, P.hp + h); } else if (P.food > 65 && P.water > 65 && !P.bleed && P.infect < 30 && P.hp < 100) P.hp += 0.45 * dt;
  if (P.hp < 30 && P.hp > 0) { P.ht = (P.ht || 0) - dt; if (P.ht < 0) { P.ht = 0.55 + P.hp * 0.015; sfx.heart(); } }
}
function updatePlayer(dt) {
  survive(dt); if (P.dead) return; if (!P.car && !P.level) litter.brush(P, 0.45); grab(dt); updateLight(dt); P.cd -= dt; P.recoil = Math.max(0, P.recoil - dt * 7); P.shove = Math.max(0, P.shove - dt * 3.2); P.thr = Math.max(0, P.thr - dt * 2.6); P.flash -= dt; P.noise = Math.max(0, P.noise - dt * 22);
  if (P.use > 0) { P.use -= dt / P.useT; if (P.use <= 0) { P.use = 0; const j = P.job; P.job = null; j?.(); } }
  const it = held(), t = tool(), L = load(); P.aiming = mouse.alt && t && (t.c === 'gun' || t.c === 'bow' || it.id === 'binoculars'); P.block = mouse.alt && t?.c === 'melee' && P.st > 5 && !P.car;
  if (!P.car) {
    const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0), r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), s = Math.sin(camYaw), c = Math.cos(camYaw); let mx = -s * f + c * r, mz = -c * f - s * r; const l = Math.hypot(mx, mz), leg = P.leg && !P.buff.pk;
    const busy = mouse.down && (P.cd > 0 || P.sw > 0) || P.aiming || P.block || P.use > 0 || P.draw > 0, run = (keys.ShiftLeft || keys.ShiftRight) && l && P.st > 1 && !P.tired && !busy && !leg && L < 1.35; if (run && P.sneak) P.sneak = false; P.crouch = lerp(P.crouch, P.sneak ? 1 : 0, damp(10, dt)); P.stW = Math.max(0, (P.stW || 0) - dt);
    // The heavier the pack, the faster sprinting burns stamina: x0.7 empty, x1.5 at capacity, x2.3 at double.
    const drain = (0.7 + L * 0.8) * (P.buff.caf ? 0.6 : 1) * (P.buff.adr ? 0 : 1) * (P.water < 20 || P.food < 15 ? 1.4 : 1); if (run) { P.st -= 13 * drain * dt; if (P.st <= 1) P.tired = true; } else if (l && L > 1) P.st = Math.max(0, P.st - 5 * (L - 0.8) * drain * dt); else if (!P.stW && !P.block) { P.st = Math.min(100, P.st + 17 * (L > 1 ? 0.35 : 1 - L * 0.4) * (l ? 0.75 : 1.15) * (P.infect > 40 ? 0.6 : 1) * dt); if (P.st > 25) P.tired = false; }
    const side = l && !run ? 0.88 + 0.12 * (mx * Math.sin(P.yaw) + mz * Math.cos(P.yaw)) / l : 1, sp = l ? side * (run ? lerp(4.6, 6.6, P.runK || 0) : P.sneak ? 2 : 4.3) * (P.reload > 0 ? 0.85 : 1) * (P.aiming || P.draw > 0 ? 0.55 : 1) * (P.block || P.use > 0 ? 0.5 : 1) * (leg ? 0.5 : 1) * (L > 1 ? Math.max(0.4, 1 - (L - 1) * 1.1) : 1 - Math.max(0, L - 0.5) * 0.16) * (P.buff.adr ? 1.1 : 1) : 0; if (l) { mx /= l; mz /= l; P.mx = mx; P.mz = mz; } P.run = !!run; P.runK = clamp((P.runK || 0) + dt * (run ? 3 : -5), 0, 1);
    // Feet push the body: a fixed push per second, so starting, stopping and turning take longer at a sprint and under a load. 90 degree turn: 0.1 s walking, 0.35 s sprinting.
    const push = (P.runK > 0.3 ? 25 : l ? 38 : 34) * (1 - Math.min(0.4, L * 0.3)) * (leg ? 0.6 : 1), ex = mx * sp - P.vx, ez = mz * sp - P.vz, e_ = Math.hypot(ex, ez), k = e_ > push * dt ? push * dt / e_ : 1; P.vx += ex * k; P.vz += ez * k;
    if (P.dodge > 0) { P.dodge -= dt; const v = 5 + 24 * Math.max(0, P.dodge); P.vx = P.dx * v; P.vz = P.dz * v; } P.limp = leg; const ox = P.x, oz = P.z; P.x += P.vx * dt; P.z += P.vz * dt; for (const z of zs) if (!z.dead && !(z.down > 0) && z.level === P.level) { const dx = P.x - z.x, dz = P.z - z.z, d = Math.hypot(dx, dz), m = 0.55 * z.scale; if (d < m && d > 0.01) { P.x += dx / d * (m - d) * 0.6; P.z += dz / d * (m - d) * 0.6; } } if (P.level === 0) fleet.push(P, 0.33); W.collide(P, 0.33, true); { const ax = (P.x - ox) / dt, az = (P.z - oz) / dt; if (Math.hypot(ax, az) < Math.hypot(P.vx, P.vz) * 0.8) { P.vx = lerp(P.vx, ax, 0.4); P.vz = lerp(P.vz, az, 0.4); } }
    if (vertical(P, dt) && P.dropHp) { const h = P.dropHp; P.dropHp = 0; hurtPlayer(h, 'fall'); if (h > 12 && Math.random() < 0.45) breakLeg(); sfx.step(5, surface(W, P)); noise(P.x, P.z, P.y, 12); if (P.dead) return; }
    const real = Math.hypot(P.x - ox, P.z - oz) / dt; P.vis = lerp(P.vis, Math.min(real, 7), damp(12, dt)); const op = P.phase; P.phase += P.vis * dt * Math.PI / (2 * Math.max(0.12, Math.min(0.42, P.vis * 0.105))); if (Math.floor(op / Math.PI) !== Math.floor(P.phase / Math.PI) && P.vis > 0.8) { sfx.step(run ? 1.6 : P.sneak ? 0.3 : 1, surface(W, P)); noise(P.x, P.z, P.y, run ? 9 + L * 2 : P.sneak ? 0.8 : 4); }
    // Sprinting, the body faces where it runs; otherwise it faces the crosshair.
    P.yaw += run && P.vis > 4.4 ? turn(Math.atan2(P.vx, P.vz) - P.yaw) * damp(13, dt) : turn(Math.atan2(aim.p.x - P.x, aim.p.z - P.z) - P.yaw) * damp(34, dt);
  } else P.yaw += turn(Math.atan2(aim.p.x - P.x, aim.p.z - P.z) - P.yaw) * damp(34, dt);
  if (P.reload > 0) { if (!t?.mag) P.reload = 0; else { P.reload -= dt / t.reload * (P.buff.adr ? 1.4 : 1); if (P.reload <= 0) { P.reload = 0; it.ammo += I.take(t.ammo, t.mag - it.ammo); } } }
  if (P.sw > 0) { P.sw = Math.max(0, P.sw - dt / P.swT); if (P.sw < 0.52 && !P.hitDone) { P.hitDone = true; if (t?.c === 'melee') meleeHit(it, t); } }
  const canCar = !P.car || t && t.hold === 'pistol' || P.car.T.open && t?.c === 'gun' && t.hold !== 'long'; if (it?.id === 'bow') { if (mouse.down && canCar && I.count('arrow') && P.cd <= 0 && P.use <= 0) { if (!P.draw) sfx.draw(); P.draw = Math.min(1, P.draw + dt / (t.draw * (P.buff.adr ? 0.6 : 1))); if (P.draw >= 1) P.st = Math.max(0, P.st - 5 * dt); } else if (P.draw > 0) { if (P.draw > 0.3 && I.take('arrow')) { loose(it, t, 0.4 + 0.6 * P.draw); P.cd = 0.25; } P.draw = 0; } else if (mouse.fresh && !I.count('arrow')) toast('No arrows'); }
  else if (mouse.down && t && (canCar || it.id === 'molotov')) {
    if (it.id === 'crossbow') { if (mouse.fresh && P.cd <= 0 && P.reload <= 0) { if (it.ammo > 0) { it.ammo--; loose(it, t, 1); P.cd = t.rate; setTimeout(() => mode === 'play' && held() === it && reload(), 350); } else reload(); } } else if (t.c === 'gun') { if (t.auto || mouse.fresh) shoot(it, t); } else if (t.c === 'melee') { if (!P.block) swing(it, t); } else if (t.c === 'throw') { if (mouse.fresh) throwItem(it); }
    else if (it.id === 'extinguisher' && P.cd <= 0) { P.cd = 0.12; P.spray = (P.spray || 0) + 1; if (P.spray % 8 === 1) { it.uses--; if (it.uses < 0) { I.bag[P.slot] = null; toast('The extinguisher is empty'); return; } } sfx.spray(); const a = local(-0.1, 1.1, 0.6), s = Math.sin(P.yaw), c = Math.cos(P.yaw); for (let i = 0; i < 4; i++) fx.dust.add(a.x, a.y, a.z, s * 7 + rnd(-1.4, 1.4), rnd(-0.6, 0.8), c * 7 + rnd(-1.4, 1.4), 0.8, 0.2, 1.7, 0.75, 0.78, 0.8, 0.35, 0, 2); for (const z of zs) { const dx = z.x - P.x, dz = z.z - P.z, d = Math.hypot(dx, dz) + 0.01; if (!z.dead && z.level === P.level && d < 4.5 && (dx * s + dz * c) / d > 0.75) { nudge(z, dx / d * 2.2, dz / d * 2.2, { stop: 1, cd: 0.7, douse: 1 }); } } douse(P.x + s * 2, P.z + c * 2, P.level); net.send('douse', [P.x + s * 2, P.z + c * 2, P.level]); for (const v of fleet.near) if (v.fire > 0 && fleet.hits(v, P.x + s * 2, P.z + c * 2, 1.5)) { v.fire = 0; v.hp = v.T.hp * 0.15; carSync(v, 1); toast('Fire is out'); } }
  }
  mouse.fresh = false; const act = G.it = P.use > 0 ? null : interaction(); if (act && act.time && (keys.KeyE || G.tap)) { G.tap = false; if (act.time > 0.1) sfx.work(act.t); G.hold += dt; if (G.hold >= act.time) { G.hold = 0; keys.KeyE = false; act.f(); } } else { G.hold = 0; G.tap = false; }
}
function dodge() { if (P.car || P.dodge > 0 || P.st < 18 || P.leg && !P.buff.pk || P.use > 0) return; const l = P.vis > 0.5; P.dx = l ? P.mx : -Math.sin(P.yaw); P.dz = l ? P.mz : -Math.cos(P.yaw); P.dodge = 0.28 * (load() > 1 ? 0.6 : 1); P.st -= 14 + 12 * load(); P.stW = 0.6; P.sneak = false; sfx.whoosh(); }
function strike(z, d) { // a zombie's blow lands
  P.hurtA = turn(Math.atan2(z.x - P.x, z.z - P.z) - P.yaw);
  const dmg = TYPES[z.type].dmg * rnd(0.85, 1.15) * (1 + Math.min(0.6, G.night * 0.05)); if (P.car && !P.car.T.open) { hitCar(P.car, dmg * 0.7); sfx.panel(pan(z)); shake = Math.max(shake, 0.06); return; } if (P.dodge > 0 || time < P.safe) return;
  if (P.block && Math.abs(turn(Math.atan2(z.x - P.x, z.z - P.z) - P.yaw)) < 1.1) { P.st = Math.max(0, P.st - dmg * 1.1); P.stW = 0.5; sfx.thud(); z.kx += (z.x - P.x) / d * 4; z.kz += (z.z - P.z) / d * 4; if (z.type === 'brute') hurtPlayer(dmg * 0.35, 'fall'); return; } hurtPlayer(dmg);
}
const siege = z => W.doors.some(d => d.planks && Math.abs(d.x - z.x) < 6 && Math.abs(d.z - z.z) < 6);
// Not getting anywhere: shove the prop in the way, or sidestep.
function unwedge(z, tx, tz) {
  if (!z.level) for (const p of litter.near(z.x, z.z, 1.3)) { const dx = p.c.x - z.x, dz = p.c.z - z.z, d = Math.hypot(dx, dz) + 0.01; if (d < p.r + 0.65 && dx * tx + dz * tz > 0 && p.c.y < 1.2) { litter.kick(p, dx / d, dz / d, Math.min(2.6, 70 / (p.m + 12)), 0.4); z.atk = 1; return; } }
  const s = Math.random() < 0.5 ? 3.4 : -3.4; z.kx -= tz * s; z.kz += tx * s;
}
// Zombie z stands at door d, which is boarded or shut, and wants through.
function strikeDoor(z, d) {
  if (Math.hypot(d.x - z.x, d.z - z.z) > 1.6 || z.cd > 0) return; z.cd = 0.9; z.atk = 1; z.stuck = 0; d.hp -= z.type === 'brute' ? 60 : 14; sfx.wood(pan(z)); fx.impact(d.x, rnd(0.8, 1.6), d.z, z.mx, z.mz, 'wood', 9);
  const n = Math.max(0, Math.ceil(d.hp / 90)); if (n < d.planks) { W.setPlanks(d, n); net.send('door', [W.doors.indexOf(d), n]); flowAt = -1; sfx.splinter(pan(z)); }
}
function corpse(z, dt) { z.deadT += dt; z.x += z.kx * dt; z.z += z.kz * dt; W.collide(z, 0.3); const k = 1 - damp(6, dt); z.kx *= k; z.kz *= k; vertical(z, dt); return z.deadT > 13.5; }
// It has its prey in front of it: scream, swing, land the blow. Returns how much of its speed is left.
function attack(z, T, d, same, dt) {
  let k = 1; if (z.type === 'screamer' && z.scream <= 0 && d < 16 && !z.screamed) { z.screamed = true; z.scream = 1.4; sfx.scream(pan(z)); noise(T.x, T.z, T.y, 34, false, T); if (G.phase === 'night') G.toSpawn += 2; } if (z.scream > 0) k = 0;
  const reach = 0.95 * z.scale + 0.1, hit = T.car ? !!(same && fleet.hits(T.car, z.x, z.z, 0.65)) : same && d < reach + 0.15 && Math.abs(T.y - z.y) < 1.2;
  if (hit) { k *= 0.15; if (z.cd <= 0 && z.scream <= 0) { z.cd = z.type === 'runner' ? 0.75 : 1.1; z.atk = 1; z.hitT = 0.3; sfx.attack(pan(z), z.type); } }
  if (z.hitT > 0) { z.hitT -= dt; if (z.hitT <= 0 && (T.car ? hit : d < reach + 0.4 && same)) T === P ? strike(z, d) : net.send('strike', z.nid, T.id); }
  return k;
}
function spread(z) { for (const q of zs) if (q !== z && !q.dead && q.level === z.level) { const a = z.x - q.x, b = z.z - q.z, m = 0.33 * (z.scale * (z.look.fat > 1.2 ? 1.25 : 1) + q.scale); if (Math.abs(a) < m && Math.abs(b) < m) { const e = Math.hypot(a, b); if (e < m && e > 0.001) { z.x += a / e * (m - e) * 0.35; z.z += b / e * (m - e) * 0.35; } } } }
// Wants to move and does not get anywhere. True when a horde zombie is hopelessly stuck and should come again from elsewhere.
function stuck(z, go, tx, tz, sp, dt) {
  if (z.ax === undefined || Math.hypot(z.x - z.ax, z.z - z.az) > 0.9 || z.cd > -0.5 || sp < 0.3 || z.lure) { z.ax = z.x; z.az = z.z; z.stuck = 0; return false; }
  const was = z.stuck; z.stuck += dt; if (was % 1.3 > z.stuck % 1.3) unwedge(z, tx, tz); return z.horde && z.stuck > 7 && (go.d > 16 || z.stuck > 18) && !siege(z);
}
function updateZombies(dt) {
  brain.begin(dt);
  for (let i = zs.length - 1; i >= 0; i--) {
    const z = zs[i]; z.flash -= dt; z.cd -= dt; z.scream = Math.max(0, z.scream - dt); if (z.dead) { if (corpse(z, dt)) zs.splice(i, 1); continue; }
    const go = brain.think(z, dt), { T, d, same, tx, tz, door, face } = go; let sp = go.sp;
    if (z.down > 0) { z.down -= dt; z.atk = 0; z.hitT = 0; } else if (z.prey && !T.dead && !z.lure) sp *= attack(z, T, d, same, dt); if (door) strikeDoor(z, door);
    if (z.flash > 0 && z.type !== 'brute') sp *= 0.45;
    if (z.burn > 0) { z.burn -= dt; if (Math.random() < 0.35) fx.fire(z.x, z.y + rnd(0.6, 1.5), z.z, 0.45); damage(z, 42 * dt, 0, 0, null, 'boom'); z.flash = Math.min(z.flash, 0); if (z.dead) continue; }
    spread(z);
    const k = damp(6, dt), px = z.x, pz = z.z, kk = 1 - damp(7, dt); z.sx = lerp(z.sx || 0, tx * sp, k); z.sz = lerp(z.sz || 0, tz * sp, k); z.x += (z.sx + z.kx) * dt; z.z += (z.sz + z.kz) * dt; z.kx *= kk; z.kz *= kk;
    if (z.level === 0) fleet.push(z, 0.3); W.collide(z, 0.32); vertical(z, dt);
    const mv = Math.hypot(z.x - px, z.z - pz) / dt, h = Math.hypot(z.sx, z.sz); z.vis = lerp(z.vis, Math.min(mv, 6), damp(8, dt)); z.phase += z.vis * dt * Math.PI / (2 * Math.max(0.1, Math.min(0.42, z.vis * 0.105))); z.atk = Math.max(0, z.atk - dt * 2);
    if (h > 0.2) { z.mx = z.sx / h; z.mz = z.sz / h; } if (!(z.down > 0)) z.yaw += turn((face ?? Math.atan2(z.mx, z.mz)) - z.yaw) * damp(face !== null && !z.prey ? 2.5 : 7, dt);
    if (stuck(z, go, tx, tz, sp, dt)) { zs.splice(i, 1); G.toSpawn++; continue; }
    z.gt -= dt; if (z.gt < 0) { z.gt = rnd(3, 11); if (d < 20) sfx.growl(clamp(0.2 - d * 0.009, 0.02, 0.18) * (same ? 1 : 0.5), pan(z), z.type); }
  }
}
function update(dt) {
  if (net.on) coop(dt); evacuate(dt); if (!auth()) G.t = Math.max(0, G.t - dt); else if (G.phase === 'day') { G.t -= dt; if (G.t <= 0) startNight(); } else { const cap = Math.min(64, 16 + G.night * 6), alive = zs.filter(z => !z.dead && z.horde).length; G.left = alive + G.toSpawn; G.spawnT -= dt; if (G.toSpawn > 0 && G.spawnT <= 0 && alive < cap) { G.spawnT = Math.max(0.25, 2.6 / (1 + (G.night - 1) * 0.45)); if (spawnHorde()) G.toSpawn--; } G.t -= dt; if (!G.left || G.t <= 0) startDay(); }
  updateCars(dt); if (!P.dead) updatePlayer(dt); else { P.deadT += dt; P.vis = 0; vertical(P, dt); if (net.on ? !team().length && P.deadT > 1.8 && auth() : P.deadT > 1.8) { if ($('over').hidden) { net.send('wipe', 0); gameOver(); } } else if (net.on && !G.won && rule === 'timed' && P.deadT > 12 && team().length) respawn(); }
  if (mode === 'inv' && !net.on) return; if (auth()) { updateZombies(dt); } else ghostZombies(dt); updateArrows(dt); updateDevices(dt);
  for (const m of flying) { m.k += dt / m.d; const p = m.o.clone().lerp(m.t, Math.min(1, m.k)); p.y += Math.sin(Math.min(1, m.k) * Math.PI) * 1.8; m.mesh.position.copy(p); m.mesh.rotation.x += dt * 11; if (m.id === 'molotov') fx.fire(p.x, p.y, p.z, 0.3); if (m.k >= 1) land(m); } flying = flying.filter(m => m.k < 1);
  for (const f of fireZones) { f.t -= dt; for (let i = 0; i < 3; i++) { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 2.1; if (Math.random() < 0.75) fx.fire(f.x + Math.cos(a) * r, f.y + 0.1, f.z + Math.sin(a) * r, 0.75 * Math.min(1, Math.max(0.1, f.t))); } for (const z of zs) if (!z.dead && auth() && z.level === f.L && Math.hypot(z.x - f.x, z.z - f.z) < 2.3) { z.burn = 2.2; z.by = f.by; } if (!P.dead && !(P.car && !P.car.T.open) && P.level === f.L && Math.hypot(P.x - f.x, P.z - f.z) < 1.9) { P.burnT = (P.burnT || 0) - dt; if (P.burnT <= 0) { P.burnT = 0.4; hurtPlayer(6, 'fire'); } } if (f.t <= 0) unlamp(f.s); } fireZones = fireZones.filter(f => f.t > 0);
}

// ---------- view ----------
let lightT = 0, cutT = 0;
// Ground points around the player. A building is lowered only when it stands between enough of them and the camera.
const SPOTS = [[0, 0, 1]], stacked = new Map(); let rayN = 0;
for (const [r, n] of [[2.5, 6], [5, 10], [8, 14]]) for (let i = 0; i < n; i++) { const a = (i + r) / n * 6.2832; SPOTS.push([Math.cos(a) * r, Math.sin(a) * r, 1 / (1 + r * r * 0.04)]); }
for (const b of W.blockers) for (const i of b.cells) { if (!stacked.has(i)) stacked.set(i, []); stacked.get(i).push(b); }
function hides(floorY) {
  for (const b of W.blockers) { b.hid = 0; b.me = false; } let all = 0; const c = camera.position, k = zoom / 22, y0 = floorY + 0.6;
  for (const [ox, oz, w] of SPOTS) {
    const x0 = P.x + ox * k, z0 = P.z + oz * k; if (W.buildingAt(x0, z0) !== curB) continue; all += w; rayN++;
    const L = Math.hypot(c.x - x0, c.z - z0), n = Math.ceil(L / 0.8);
    for (let i = 1, was = y0; i <= n; i++) {
      const t = i / n, x = x0 + (c.x - x0) * t, z = z0 + (c.z - z0) * t, y = y0 + (c.y - y0) * t, k = Math.floor(z) * W.N + Math.floor(x), st = stacked.get(k), hit = b => { if (b.ray !== rayN) { b.ray = rayN; b.hid += w; if (!ox && !oz) b.me = true; } };
      if (st) { for (const b of st) if (y < b.top - 0.4 && y > b.y0) hit(b); } else if (x >= 0 && x < W.N && z >= 0 && z < W.N && W.over.id[k] && y > W.over.lo[k] && was < W.over.hi[k]) hit(byId.get(W.over.id[k])); was = y;
    }
  }
  // a wall right at the camera would fill a corner of the picture and be sliced open, so it goes too
  const s = Math.sin(camYaw), q = Math.cos(camYaw), r = 2.2 + (P.car ? Math.abs(P.car.sp) * 0.2 : 0); for (const [f, g] of [[0, false], [1, false], [2, true]]) for (let a = 0; a < (f ? 10 : 1); a++) {
    const d = r + f * 0.9, x = c.x - s * 1.2 + Math.cos(a * 0.6283) * f * d / 2, z = c.z - q * 1.2 + Math.sin(a * 0.6283) * f * d / 2, st = stacked.get(Math.floor(z) * W.N + Math.floor(x)); if (st) for (const b of st) if ((b.low || !g) && c.y - 1.6 < b.top && c.y + 1 > b.y0) b.me = true; }
  return all || 1;
}
// Whatever hides the player dissolves whole: a building down to its footprint (or to the player's own storey), a tower down to its podium.
const FADE = 0.28;
function cutaway(dt, roof) {
  const floorY = P.level * H; cutT -= dt; if (cutT <= 0) {
    cutT = 0.08; let budget = 1; const all = hides(roof ? P.y : floorY);
    for (const b of W.blockers) {
      const here = !!b.b && b.b === curB, over = !!b.parent && curB?.id === b.parent && !roof; let d2 = 1e9; for (const [x, z] of b.per) d2 = Math.min(d2, (x - P.x) ** 2 + (z - P.z) ** 2);
      if (b.me || b.hid > all * (b.low ? 0.08 : 0.2)) b.until = time + 0.35; // it stays open a moment, so nothing flickers
      b.near = d2; b.over = over; b.with = false; b.low = !here && !over && time < b.until; b.off = b.low || over || here && !roof; b.want = here || over ? Math.min(b.y0 || 1e9, floorY + H - 0.24) : Math.max(b.y0, floorY) + 0.05;
    }
    for (const b of W.blockers) if (b.parent && byId.get(b.parent).low) { b.low = b.off = b.with = true; b.want = Math.min(b.want, byId.get(b.parent).want); }
    for (const b of W.blockers) if (b.b?.open) { const show = b.b === curB || b.near < 90 && !b.low && !b.shut, L = b.b === curB ? P.level : 0; if (show && !b.b.group) { if (b.b === curB || budget-- > 0) W.showInterior(b.b, true, L); } else W.showInterior(b.b, show, L); }
    const c = camera.position, x = P.x, z = P.z; for (const o of W.covers) if (Math.hypot(o.x - x, o.z - z) < o.r + 18 && o.boxes.some(b => [0.3, 1, 1.7].some(h => through(b, x, P.y + h, z, c.x, c.y, c.z)))) o.until = time + 0.35;
  }
  for (const b of W.blockers) {
    const i = b.id, f = faded[i]; if (b.off) { cutData[i] = f ? lerp(cutData[i], b.want, damp(14, dt)) : b.want; faded[i] = Math.min(1, f + dt / FADE); } else if (f && !(faded[i] = Math.max(0, f - dt / FADE))) cutData[i] = b.top;
    b.shut = faded[i] > 0 && !(b.b && b.b === curB) && !b.over; const on = b.shut && !b.with; if (on && !b.cap) scene.add(b.cap = footprint(b)); if (b.cap) { b.cap.visible = on; b.cap.position.y = cutData[i] - 0.02; }
  }
  for (const o of W.covers) { const f = faded[o.id]; if (time < o.until ? f < 1 : f > 0) faded[o.id] = clamp(f + (time < o.until ? dt : -dt) / FADE, 0, 1); } flushCut();
}
function through([x0, y0, z0, x1, y1, z1], ax, ay, az, bx, by, bz) { // does the line from a to b pass through the box?
  let lo = 0, hi = 1; for (const [a, b, p, q] of [[ax, bx, x0, x1], [ay, by, y0, y1], [az, bz, z0, z1]]) { const d = b - a || 1e-6, s = (p - a) / d, t = (q - a) / d; lo = Math.max(lo, Math.min(s, t)); hi = Math.min(hi, Math.max(s, t)); } return lo < hi;
}
const capMat = new THREE.MeshBasicMaterial({ vertexColors: true });
function footprint(b) { // what is left of a building that has dissolved: a dark floor with its walls drawn on it
  const p = [], c = [], ix = [], q = ([x0, z0, x1, z1], y, col) => { const o = p.length / 3; p.push(x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0); for (let i = 0; i < 4; i++) c.push(...col); ix.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  for (const r of W.capOf(b.cells)) q(r, 0, [0.006, 0.008, 0.011]); for (const r of b.walls) q(r, 0.012, [0.05, 0.058, 0.066]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); return new THREE.Mesh(g, capMat);
}
// Walls between the camera and the room the player is in are not drawn, panel by panel, and fade as the player moves on.
const gone = new Map(); let zoneKey = '', front = new Set(), fading = false;
function seeRooms(dt, roof) {
  const q = curB && !roof ? W.zone(curB, P.level, P.x, P.z, Math.sin(P.yaw), Math.cos(P.yaw)) : null, key = q ? [curB.id, P.level, q.key, Math.round(camYaw * 10)].join() : '';
  if (key !== zoneKey) { zoneKey = key; front = new Set(q ? W.inFront(curB, P.level, q.cells(), Math.sin(camYaw), Math.cos(camYaw)) : []); for (const p of front) if (!gone.has(p)) gone.set(p, 0); fading = true; }
  if (curB) cut.uCur.value = curB.id; else if (!gone.size) cut.uCur.value = -1; if (!fading) return;
  fading = false; const t = cut.uWallT.value, d = t.image.data; for (const p of gone.keys()) for (const i of p.px) d[i] = 0;
  for (const [p, v] of gone) { const on = front.has(p), k = clamp(v + (on ? dt : -dt) / 0.22, 0, 1); if (k || on) gone.set(p, k); else gone.delete(p); if (k !== +on) fading = true; for (const i of p.px) d[i] = Math.max(d[i], k * 255); } t.needsUpdate = true;
}
// Hidden by a building: above its cut, or inside one that has been lowered.
const covered = (x, y, z) => { const b = W.buildingAt(x, z); return !!b && (y > cutData[b.id] || !!byId.get(b.id).shut); };
const byId = new Map(W.blockers.map(b => [b.id, b])); for (const b of W.blockers) { cutData[b.id] = b.want = b.top; b.until = 0; } for (const o of W.covers) { cutData[o.id] = o.keep; o.until = 0; }
function pickLights(dt) {
  lightT -= dt; if (lightT <= 0) { lightT = 0.2; const cand = []; for (const s of W.lamps) { if (s.b) { if (s.b !== curB || s.L !== P.level) continue; } const d = Math.hypot(s.x - focus.x, s.z - focus.z) + Math.abs(s.y - focus.y) * 0.6 - (s.b || s.own ? 30 : 0); if (d < 26) cand.push([d, s]); } cand.sort((a, b) => a[0] - b[0]); const want = cand.slice(0, slots.length).map(c => c[1]); for (const q of slots) q.keep = want.includes(q.src); const add = want.filter(s => !slots.some(q => q.src === s)); for (const q of slots) if (!q.keep) { if (q.k < 0.03 && add.length) { q.src = add.shift(); q.keep = true; q.k = 0; q.l.color.set(q.src.col); } } }
  for (const q of slots) { q.k = lerp(q.k, q.keep ? 1 : 0, damp(9, dt)); if (!q.src) continue; const s = q.src, fl = s.fire ? 0.8 + 0.2 * Math.sin(time * 13 + s.x) * Math.sin(time * 7.3 + s.z) + Math.random() * 0.08 : s.flick ? 1 - 0.5 * clamp(Math.sin(time * 1.3 + s.x * 7) * 7 - 6, 0, 1) * (0.5 + 0.5 * Math.sin(time * 22)) : 1; q.l.position.set(s.x, s.y, s.z); q.l.intensity = s.power * q.k * fl * (s.b || s.own ? 1 : lerp(0.45, 1, night)); }
}
function wield(e, id) { const t = id && ITEMS[id]; e.item = t ? id : null; e.hold = t ? t.hold : 'none'; e.sup = t?.sup; e.over = t?.over; e.stab = t?.stab; return t; }
function seat(e, v, t, armed) { if (!v) { e.sit = null; return; } const g = t && t.hold === 'pistol' && armed && !v.T.quiet, b = v.T.seat; e.sit = v.T.open ? { y: b[1], z: b[2], hands: v.type === 'bicycle' ? [0.24, 1.08, 0.3] : [0.3, 1.02, 0.34], feet: v.type === 'scooter' ? [0.12, 0.34, 0.2] : v.type === 'bicycle' ? [0.1, 0.3, 0.02] : [0.2, 0.34, -0.05], pedal: v.type === 'bicycle' ? v.ped || 0 : undefined, roll: v.roll, gun: g } : { y: 0.5, z: -0.1, gun: g }; }
function pose() { // copy what is held and worn onto the character
  const it = held(), t = tool(), w = I.worn; for (const k of GEAR) P.gear[k] = w[k]?.id; P.load = I.weight / I.cap; wield(P, t && it.id); P.light = P.torch && w.light ? w.light.id : null; P.nocked = it?.id === 'bow' ? I.count('arrow') > 0 && P.cd <= 0.05 : it?.id === 'crossbow' ? it.ammo > 0 : false; seat(P, P.car, t, mouse.down || P.aiming || P.recoil > 0);
}
function drawMates() { for (const m of mates.values()) { const v = m.car, b = W.buildingAt(m.x, m.z), seen = Math.hypot(m.x - focus.x, m.z - focus.z) < 36 && !(b && covered(m.x, m.y + 0.6, m.z)); if (seen && !v) chars.draw(m, time); else if (seen && v.T.open && v.driver === m.id) { const y = m.yaw; m.yaw = v.ry; chars.draw(m, time); m.yaw = y; } tmp.set(m.x, m.y + 2.15, m.z).project(camera); const x = clamp(tmp.x, -0.94, 0.94), y = clamp(tmp.y, -0.72, 0.86); m.tag.style.transform = `translate(-50%,-100%) translate(${((x * 0.5 + 0.5) * innerWidth).toFixed(0)}px,${((0.5 - y * 0.5) * innerHeight).toFixed(0)}px)`; m.tag.lastChild.firstChild.style.width = Math.max(0, m.hp) + '%'; m.tag.classList.toggle('dead', !!m.dead);
  if (m.lamp) { const s = Math.sin(m.yaw), c = Math.cos(m.yaw); m.lamp.position.set(m.x + s * 0.7, m.y + 1.4, m.z + c * 0.7); m.lamp.target.position.set(m.x + s * 8, m.y + 0.75, m.z + c * 8); m.lamp.intensity = m.dead ? 0 : v ? (v.beam && v.driver === m.id ? 90 : 0) : m.light ? lerp(35, 130, night) : 0; } } }
const tmp = new THREE.Vector3(), fwd = new THREE.Vector3(), sunX = new THREE.Vector3(), sunU = new THREE.Vector3(), sunZ = new THREE.Vector3();
const DUSK = 0.6; // where the sun has faded out and the moon takes over
function view(dt) {
  night = lerp(night, G.phase === 'night' ? 1 : clamp(1 - G.t / 26, 0, 1) * 0.75, damp(0.7, dt)); if (mode === 'menu') { night = 0.72; camYaw += dt * 0.035; camYawT = camYaw; }
  const L = LOOK, k = night, v = P.car; mixC(scene.background, L.sky, k); scene.fog.color.copy(scene.background); scene.fog.density = mixN(L.fog, k); mixC(sun.color, L.sunC, k); sun.intensity = mixN(L.sunI, k) * clamp(Math.abs(k - DUSK) * 8, 0, 1); mixC(hemi.color, L.hs, k); mixC(hemi.groundColor, L.hg, k); hemi.intensity = mixN(L.hi, k) * (1 + inside * 0.35); scene.environmentIntensity = mixN(L.env, k); skyLight.set(k); mixC(world.mist.uniforms.col.value, L.mist, k); world.mist.uniforms.t.value = time; world.cones.uniforms.k.value = lerp(0.35, 1, k); fx.rain.uniforms.col.value.setRGB(lerp(0.75, 0.42, k), lerp(0.74, 0.52, k), lerp(0.78, 0.7, k));
  // follow camera at a fixed 45 degree pitch, leaning towards the cursor, or ahead of a moving vehicle
  camYaw += (camYawT - camYaw) * damp(9, dt); zoom += (zoomT + (v ? 3 + Math.abs(v.sp) * 0.45 : 0) - zoom) * damp(v ? 2.5 : 8, dt); const menu = mode === 'menu'; tmp.set(P.x, P.y + 0.9, P.z); if (foot.distanceToSquared(tmp) > 150) foot.copy(tmp); const kf = damp(menu ? 50 : v ? 9 : 15, dt); foot.x += (tmp.x - foot.x) * kf; foot.z += (tmp.z - foot.z) * kf; foot.y += (tmp.y - foot.y) * damp(9, dt); tmp.set(0, 0, 0);
  if (!menu && !P.dead && (mode === 'play' || mode === 'pause')) { // the view holds still until the mouse nears an edge, so a target never slides out from under the crosshair
    const far = P.aiming ? tool()?.zoom || (held()?.id === 'binoculars' ? 15 : 5) : v ? 2 : 2.6, hold = P.aiming ? 0.25 : 0.6, r = Math.min(1, Math.hypot(mouse.x, mouse.y)), q = clamp((r - hold) / (1 - hold), 0, 1), f = q * q * (3 - 2 * q) * far / (r || 1), s = Math.sin(camYaw), c = Math.cos(camYaw); tmp.set(c * mouse.x * f - s * mouse.y * f, 0, -s * mouse.x * f - c * mouse.y * f); if (v) { tmp.x += v.vx * 0.32; tmp.z += v.vz * 0.32; } }
  peek.lerp(tmp, damp(v ? 4 : 5, dt)); focus.addVectors(foot, peek); shake = Math.max(0, shake - dt * 1.6);
  const D = menu ? 27 : P.dead ? Math.max(12, zoom - P.deadT * 5) : zoom, h = D * Math.SQRT1_2, sx = (Math.random() - 0.5) * shake, sy = (Math.random() - 0.5) * shake; camera.position.set(focus.x + Math.sin(camYaw) * h + sx, focus.y + h + sy, focus.z + Math.cos(camYaw) * h - sx); camera.lookAt(focus.x + sx, focus.y + sy, focus.z); camera.updateMatrixWorld();
  // cutaway: open whatever stands between the camera and the player, storey by storey
  curB = v ? null : W.buildingAt(P.x, P.z); const roof = curB && P.level === curB.floors, cd = [Math.sin(camYaw), Math.cos(camYaw)]; inside = lerp(inside, curB && !roof ? 1 : 0, damp(9, dt)); cutaway(dt, roof); seeRooms(dt, roof); cut.uIn.value = inside; cutData[501] = P.level * H + 2.2; faded[501] = inside; cut.uFloor.value = curB ? Math.min(P.level, Math.floor((P.y + 0.02) / H)) * H : 0; cut.uCam.value.copy(camera.position); cut.uP.value.set(P.x, curB ? P.level * H : P.y, P.z); if (Math.abs(W.ground(P) - P.level * H) > 0.1) cut.uP.value.y = P.y; camera.getWorldDirection(cut.uFwd.value);
  for (const m of world.skyline) m.visible = m.userData.dir[0] * cd[0] + m.userData.dir[1] * cd[1] < 0.05;
  // shadow-casting lights
  const a = k < DUSK ? 2.5 : 3.4, st = 54 / 2048; tmp.set(Math.sin(a) * 52, k < DUSK ? 66 : 92, Math.cos(a) * 52); // a turning sun or a shadow map off its texel grid makes every shadow edge crawl
  sunZ.copy(tmp).normalize(); sunX.crossVectors(sunU.set(0, 1, 0), sunZ).normalize(); sunU.crossVectors(sunZ, sunX); const shx = Math.round((sunX.x * focus.x + sunX.z * focus.z) / st) * st, shu = Math.round((sunU.x * focus.x + sunU.z * focus.z) / st) * st, shz = sunZ.x * focus.x + sunZ.z * focus.z;
  sun.target.position.set(0, 0, 0).addScaledVector(sunX, shx).addScaledVector(sunU, shu).addScaledVector(sunZ, shz); sun.position.copy(sun.target.position).add(tmp);
  let beam = 0, glow = 0; if (P.torch) for (const q of lightItems()) { const t = ITEMS[q.id], p = q.charge > 0 ? t.power * (q.charge < 12 ? 0.35 + Math.random() * 0.4 : 1) : 0; if (t.light === 'spot') beam = Math.max(beam, p); else glow = Math.max(glow, p); }
  if (v) { const s = Math.sin(v.ry), c = Math.cos(v.ry); torch.position.set(v.x + s * (v.T.L + 0.15), 0.85, v.z + c * (v.T.L + 0.15)); torch.target.position.set(v.x + s * 14, 0.1, v.z + c * 14); torch.angle = 0.58; beam = v.beam && !v.dead ? 2.4 : 0; } else { torch.position.copy(local(P.light ? 0.17 : -0.05, 1.4 - P.crouch * 0.3, 0.72)); torch.target.position.copy(local(-0.05, 0.75, 8)); torch.angle = 0.44; }
  torch.intensity = P.dead || menu ? 0 : beam * lerp(lerp(40, 200, k), 90, inside); lantern.position.copy(local(0.25, 1.15, 0.5)); lantern.intensity = P.dead || menu || v ? 0 : glow * lerp(26, 42, k) * (0.92 + 0.08 * Math.sin(time * 11)); flash.intensity *= Math.exp(-dt * 24); pickLights(dt);
  for (const f of W.fires) if (Math.hypot(f.x - focus.x, f.z - focus.z) < 24 && Math.random() < dt * 34 * f.size) fx.fire(f.x, f.y, f.z, f.size); for (const s of W.steam) if (Math.hypot(s[0] - focus.x, s[2] - focus.z) < 24 && Math.random() < dt * 7) fx.steam(...s, lerp(0.35, 0.1, k)); if (!menu) fx.breath([P, ...mates.values(), ...zs], k, dt); fx.update(dt, time, focus); fleet.update(fx, focus, time);
  pose(); if (mates.size) fleet.near = fleet.list.filter(c => team().some(p => Math.abs(c.x - p.x) < 46 && Math.abs(c.z - p.z) < 46)); chars.begin(); if (!v) { if (!(menu && picker.on)) chars.draw(P, time); } else if (v.T.open) { const y = P.yaw; P.yaw = v.ry; chars.draw(P, time); P.yaw = y; }
  drawMates();
  for (const z of zs) { if (Math.hypot(z.x - focus.x, z.z - focus.z) > 34) continue; const zb = W.buildingAt(z.x, z.z); z.hid = !!zb && covered(z.x, z.y + 0.6, z.z); if (!z.hid) chars.draw(z, time); } marks.draw(zs, dt); chars.end(); fx.trail();
  const shown = (x, z, y) => { const b = W.buildingAt(x, z); return Math.abs(x - focus.x) < 32 && Math.abs(z - focus.z) < 32 && (!b || !covered(x, y + 0.3, z)); }; for (const c of W.crates) { c.g.visible = shown(c.x, c.z, c.level * H) && !!c.b.group?.visible; if (c.full) c.s.material.color.setRGB(3.2, 2, 0.4).multiplyScalar(0.7 + 0.5 * Math.sin(time * 3)); } for (const l of [drops, devices]) for (const o of l) o.mesh.visible = shown(o.x, o.z, o.y);
  hurt = Math.max(0, hurt - dt * 1.3); ambience(inside > 0.5 || v && !v.T.open, G.phase === 'night' ? 1 : 0, { P, W, pan, zs, fires: () => [...W.fires, ...fireZones, ...fleet.near.filter(c => c.fire > 0)], cars: fleet.near, reload: live() && P.reload > 0 }); post.render(scene, camera, { time, hurt, night: k, expo: mixN(L.expo, k), low: menu ? 0 : clamp(1 - P.hp / 38, 0, 1) }); if (!menu) ghost.render(camera, chars.p, post, [P, ...mates.values()].filter(m => m !== P || !v));
}
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), ndc = new THREE.Vector2();
function doAim() { // snap in height to whatever zombie is under the cursor, so roofs can shoot at streets
  ndc.set(mouse.x, mouse.y); ray.setFromCamera(ndc, camera); const o = ray.ray.origin, d = ray.ray.direction; plane.constant = -(P.y + 1.32); ray.ray.intersectPlane(plane, aim.p); aim.z = null; let bt = 1e9;
  for (const z of zs) { if (z.dead || z.hid) continue; const top = z.down > 0 ? 0.45 : 1.68, wx = o.x - z.x, wz = o.z - z.z, a = d.x * d.x + d.z * d.z, t = -(wx * d.x + wz * d.z) / a, y = o.y + d.y * t - z.y; let q = clamp(y, 0.25, top * z.scale), m = Math.hypot(wx + d.x * t, wz + d.z * t, y - q); if (y > top * z.scale) { const t2 = (z.y + top * z.scale - o.y) / d.y; m = Math.hypot(o.x + d.x * t2 - z.x, o.z + d.z * t2 - z.z); } if (m < 0.55 * z.scale && t < bt) { bt = t; aim.z = z; aim.p.set(z.x, z.y + (z.down > 0 ? 0.3 : q > 1.42 * z.scale ? 1.6 * z.scale : Math.min(q, 1.25 * z.scale)), z.z); } }
}

// ---------- HUD ----------
const last = {}, set = (i, v) => { if (last[i] !== v) { last[i] = v; $(i).textContent = v; } }, html = (i, v) => { if (last[i] !== v) { last[i] = v; $(i).innerHTML = v; } }, bar = (i, v) => { const s = `scaleX(${clamp(v, 0, 1).toFixed(3)})`; if (last['b' + i] !== s) { last['b' + i] = s; $(i).style.transform = s; } };
function toast(t) { const box = $('toasts'); if (box.lastChild?.textContent === t) return; const e = document.createElement('div'); e.textContent = t; box.append(e); while (box.children.length > 4) box.firstChild.remove(); setTimeout(() => e.remove(), 2600); }
let banT; function banner(a, b) { $('ban').innerHTML = `<b>${a}</b><span>${b}</span>`; $('ban').classList.add('on'); clearTimeout(banT); banT = setTimeout(() => $('ban').classList.remove('on'), 3400); }
// What the zombies know about you, for the status line.
let said = '';
function known() {
  let hunted = false, sought = false; for (const z of zs) if (!z.dead && z.alert) { if (z.prey === P) hunted = true; else if (!z.prey && Math.hypot(z.x - P.x, z.z - P.z) < 45) sought = true; }
  if (!sought) said = ''; else if (!said && !hunted) said = time - P.loudT < 2 ? `, they heard ${P.loud >= 20 && !P.car ? 'your shot' : P.car ? 'the engine' : P.loud > 8 ? 'you running' : P.loud > 5 ? 'you fighting' : 'your steps'}` : ' ';
  return hunted ? '<span class="bad">Spotted</span>' : sought ? `<span style="color:var(--amber)">They are searching${said}</span>` : `<span>${P.sneak ? 'Sneaking, unseen' : 'Unseen'}</span>`;
}
function chips() { const o = [], s = x => Math.ceil(x) + ' s'; if (P.bleed) o.push(['Bleeding', 'bad', 'Bandage it']); if (P.infect > 0) o.push([`Infected ${Math.floor(P.infect)}%`, 'bad', 'Antibiotics cure it']); if (P.leg) o.push(['Broken leg', 'bad', 'Needs a splint']); if (P.sick > 0) o.push(['Sick', 'bad', 'Passes with time']); if (P.pain > 35 && !P.buff.pk) o.push(['In pain', 'bad', 'Aim is shaky']); if (P.food < 20) o.push([P.food < 1 ? 'Starving' : 'Hungry', 'bad', 'Eat something']); if (P.water < 20) o.push([P.water < 1 ? 'Dehydrated' : 'Thirsty', 'bad', 'Drink something']); if (load() > 1) o.push(['Overloaded', 'bad', 'Drop some weight']); if (P.buff.adr) o.push(['Adrenaline', 'good', s(P.buff.adr)]); if (P.buff.caf) o.push(['Caffeine', 'good', s(P.buff.caf)]); if (P.buff.pk) o.push(['Painkillers', 'good', s(P.buff.pk)]); if (P.buff.vit) o.push(['Vitamins', 'good', s(P.buff.vit)]); return o; }
const mc = $('map').getContext('2d'); let mapT = 0;
// The route walked so far, one point every 1.5 m. A jump (respawn, late join) starts a new stretch.
let trail = []; const track = () => { const t = trail.at(-1), q = t?.at(-1), d = q ? Math.hypot(P.x - q[0], P.z - q[1]) : 99; if (d > 12) trail.push([[P.x, P.z]]); else if (d > 1.5) t.push([P.x, P.z]); };
function drawTrail(g = mc, k = 1) { g.lineJoin = g.lineCap = 'round'; for (const [w, c] of [[2.6, '#0a0f14cc'], [1.3, '#ff9d3d']]) { g.lineWidth = w * k; g.strokeStyle = c; g.beginPath(); trail.forEach((t, i) => { t.forEach(([x, z], k) => k ? g.lineTo(x, z) : g.moveTo(x, z)); if (i === trail.length - 1) g.lineTo(P.x, P.z); }); g.stroke(); } if (trail[0]) { g.fillStyle = '#ff9d3d'; g.beginPath(); g.arc(...trail[0][0], 1.9 * k, 0, 7); g.fill(); } }
// The whole district on M. Alone it pauses the game, in co-op the others keep playing.
const drawFull = cityMap(W, b => b.path ??= pathOf(b)), near64 = o => Math.abs(o.x - P.x) < 64 && Math.abs(o.z - P.z) < 64;
function openMap() { if (mode !== 'play') return; mode = 'map'; engine(P.car ? 0 : null); for (const k in keys) keys[k] = false; mouse.down = mouse.alt = false; document.body.classList.add('map'); $('full').hidden = false; $('fullev').hidden = !G.evac; $('fullmate').hidden = !net.on; $('fullt').textContent = W.MAP.local ? `${W.MAP.title} ${W.MAP.local}` : W.MAP.title; sfx.cloth(); fullMap(); }
function closeMap() { if (mode !== 'map') return; mode = 'play'; document.body.classList.remove('map'); $('full').hidden = true; }
function shut() { if (mode === 'inv') closeInv(); closeMap(); }
function fullMap() { drawFull($('fullc'), { me: { x: P.x, z: P.z, yaw: P.car ? P.car.ry : P.yaw }, here: curB, trail: drawTrail, evac: G.evac, start: null, time, crates: W.crates.filter(c => c.seen), cars: fleet.list.filter(v => v.seen && !v.dead), zombies: zs.filter(z => !z.dead && z.alert && near64(z)), mates: [...mates.values()].map(m => ({ x: m.x, z: m.z, dead: m.dead, name: net.names.get(m.id) || 'Teammate' })) }); }
const pathOf = b => { const p = new Path2D(); for (const i of b.cells) p.rect(i % N, Math.floor(i / N), 1.02, 1.02); return p; };
const plan = document.createElement('canvas'); { plan.width = plan.height = N * 4; const g = plan.getContext('2d'); g.scale(4, 4); g.lineJoin = 'round'; for (const r of W.MAP.roads) { g.beginPath(); for (let i = 0; i < r.p.length; i += 2) g.lineTo(r.p[i], r.p[i + 1]); g.lineWidth = r.w; g.strokeStyle = r.k === 'pedestrian' ? '#7c6a50' : '#4a535b'; g.stroke(); } for (const b of W.buildings) { g.fillStyle = b.open ? '#97a3ad' : '#59636c'; g.fill(pathOf(b)); } g.fillStyle = '#ffd27a'; for (const d of W.doors) g.fillRect(d.x - 0.8, d.z - 0.8, 1.6, 1.6); }
function hud(force) {
  bar('hp', P.hp / 100); bar('st', P.st / 100); bar('fd', P.food / 100); bar('wt', P.water / 100); $('fd').classList.toggle('low', P.food < 20); $('wt').classList.toggle('low', P.water < 20); set('hpn', Math.ceil(P.hp)); const L = load(); set('kg', `${I.weight.toFixed(1)} / ${I.cap} kg`); $('kg').className = 'num ' + (L > 1 ? 'over' : L > 0.7 ? 'mid' : ''); html('chips', chips().map(([n, c]) => `<span class="${c}">${n}</span>`).join('') + known());
  const it = held(), t = tool(), v = P.car; set('gun', t ? t.n : 'Empty hands'); set('mag', !t ? '' : P.reload > 0 ? '··' : t.mag ? it.ammo : it.id === 'bow' ? I.count('arrow') : t.c === 'throw' ? it.n : it.uses ?? ''); set('res', t?.mag ? I.count(t.ammo) : ''); html('dur', it?.dur !== undefined && t ? `<i style="width:${Math.max(3, it.dur)}%" class="${it.dur < 25 ? 'low' : ''}"></i>` : ''); const lt = lightItems()[0]; set('lamp', lt ? `${ITEMS[lt.id].n} ${Math.ceil(lt.charge)}%${P.torch ? '' : ' (off)'}` : '');
  html('slots', I.bag.slice(0, 6).map((q, i) => `<div class="hs${i === P.slot ? ' on' : ''}"><kbd>${i + 1}</kbd>${q ? icon(q.id) + (q.n > 1 ? `<b>${q.n}</b>` : ITEMS[q.id].mag ? `<b>${q.ammo}</b>` : '') : ''}</div>`).join('')); $('car').hidden = !v; if (v) { set('spd', Math.round(Math.abs(v.sp) * 3.6)); set('cn', v.T.n); bar('chp', v.hp / v.T.hp); $('fuelrow').hidden = !v.T.tank; if (v.T.tank) bar('cfu', v.fuel / v.T.tank); }
  goalHud(); set('phase', G.phase === 'day' ? (G.night ? `Day ${G.night + 1}` : 'Dusk') : `Night ${G.night}`); set('info', G.phase === 'day' ? P.dead && net.on ? RULES[rule].hud() : `Nightfall in ${Math.max(0, Math.ceil(G.t))} s${G.evac ? '' : ', N to start now'}` : P.dead && net.on ? RULES[rule].hud() : `${G.left ?? G.toSpawn} left${G.t < 90 ? `, dawn in ${Math.ceil(G.t)} s` : ''}`); set('kills', G.kills); set('floor', curB ? (P.level === curB.floors ? `${curB.addr}, roof` : `${curB.addr}, floor ${P.level + 1}${curB.floors > 1 ? ' of ' + curB.floors : ''}`) : W.streetAt(P.x, P.z));
  const a = P.use > 0 && P.useN && P.job ? { t: P.useN, time: 1, k: 1 - P.use } : G.it && !G.it.hide ? G.it : null; $('act').hidden = !a; if (a) { set('actt', a.t); $('actk').hidden = !a.time || a.k !== undefined; bar('actb', a.k ?? (a.time ? G.hold / a.time : 0)); tmp.set(a.x ?? P.x, a.x === undefined ? P.y + 2.1 : a.y + 0.35, a.z ?? P.z).project(camera); $('act').style.transform = `translate(-50%,-100%) translate(${((clamp(tmp.x, -0.8, 0.8) * 0.5 + 0.5) * innerWidth).toFixed(0)}px,${((0.5 - clamp(tmp.y, -0.6, 0.85) * 0.5) * innerHeight).toFixed(0)}px)`; }
  crosshair($('c'), mode !== 'play' ? null : t?.c === 'gun' ? 5 + (t.spread * 60 + 3) * wobble(t) + P.recoil * 8 : it?.id === 'bow' ? 17 - P.draw * 13 : 6, performance.now() < markT ? markS : performance.now() < hitT ? 2 : aim.z ? 1 : 0);
  if (mode !== 'menu' && !P.dead) track();
  if (mode === 'map' && net.on && time > mapT) fullMap(); if (time > mapT || force) { mapT = time + 0.1; for (const c of W.crates) if (near64(c)) c.seen = true; for (const v of fleet.near) v.seen = true; const S = 520, k = 4.1; mc.setTransform(1, 0, 0, 1, 0, 0); mc.clearRect(0, 0, S, S); mc.translate(S / 2, S / 2); mc.rotate(camYaw); mc.scale(k, k); mc.translate(-P.x, -P.z); mc.drawImage(plan, 0, 0, N, N); drawTrail(); if (curB) { mc.fillStyle = '#c8b98a66'; mc.fill(curB.path ??= pathOf(curB)); } for (const o of fleet.near) { mc.save(); mc.translate(o.x, o.z); mc.rotate(-o.ry); mc.fillStyle = o.dead ? '#2c3338' : '#7fc8e8'; mc.fillRect(-o.T.W, -o.T.L, o.T.W * 2, o.T.L * 2); mc.restore(); } mc.fillStyle = '#ffc940'; for (const c of W.crates) if (c.full && Math.abs(c.x - P.x) < 64 && Math.abs(c.z - P.z) < 64 && (c.b !== curB || c.level === P.level)) mc.fillRect(c.x - 0.7, c.z - 0.7, 1.4, 1.4); for (const z of zs) if (!z.dead && z.alert) { mc.fillStyle = z.prey ? '#ff4a3a' : '#ffb347'; mc.beginPath(); mc.arc(z.x, z.z, 1, 0, 7); mc.fill(); } if (P.noise > 2) { mc.strokeStyle = `rgba(255,255,255,${Math.min(0.5, P.noise / 40)})`; mc.lineWidth = 0.4; mc.beginPath(); mc.arc(P.x, P.z, P.noise, 0, 7); mc.stroke(); } if (G.evac) { const dx = G.evac[0] - P.x, dz = G.evac[1] - P.z, q = Math.min(1, 58 / (Math.hypot(dx, dz) + 0.01)); mc.fillStyle = '#4dffa0'; mc.beginPath(); mc.arc(P.x + dx * q, P.z + dz * q, 3.4, 0, 7); mc.fill(); } mc.fillStyle = '#8be07a'; for (const m of mates.values()) if (!m.dead) { mc.beginPath(); mc.arc(m.x, m.z, 1.7, 0, 7); mc.fill(); } mc.fillStyle = '#fff'; mc.translate(P.x, P.z); mc.rotate(-(v ? v.ry : P.yaw)); mc.beginPath(); mc.moveTo(0, 2.6); mc.lineTo(1.6, -1.8); mc.lineTo(-1.6, -1.8); mc.fill(); }
}
const WHY = { slow: P => P.water <= 0 ? 'Thirst got you.' : P.food <= 0 ? 'You starved.' : P.bleed ? 'You bled out.' : P.infect > 50 ? 'The infection won.' : 'Your body gave out.', bite: () => 'They got you.', blast: () => 'Caught in the blast.', gas: () => 'The gas got you.', fall: () => 'The impact killed you.', fire: () => 'You burned.' };
function gameOver() { $('over').hidden = false; document.body.classList.remove('play'); const b = Math.max(+localStorage.lastblock_best || 0, G.evac ? 0 : G.night - 1); localStorage.lastblock_best = b; const key = 'lastblock_evac_' + W.mapId, out = G.won && !P.dead; if (out && !(+localStorage[key] <= G.el)) localStorage[key] = G.el; $('goal').hidden = true; $('overt').textContent = out ? 'Evacuated' : G.won ? 'Left behind' : 'You died'; $('why').textContent = out ? `You reached the pickup in ${clock(G.el)}.` : G.won ? 'The others made it out without you.' : WHY[P.why]?.(P) || ''; if (auth()) $('again').textContent = G.won ? 'Play again' : 'Try again'; $('stats').innerHTML = [G.evac ? ['Time', clock(G.el)] : ['Nights survived', Math.max(0, G.night - (G.phase === 'night' ? 1 : 0))], ['Zombies killed', G.kills], ['Headshots', G.heads], ['Accuracy', G.shots ? Math.min(100, Math.round(G.hits / G.shots * 100)) + '%' : '—'], ['Best', G.evac ? +localStorage[key] ? clock(+localStorage[key]) : '—' : b + (b === 1 ? ' night' : ' nights')]].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join(''); }
function play() { initAudio(); if (mode !== 'pause') { if (!auth()) return; reset(); camYaw = camYawT = Math.PI / 4; if (net.on) net.send('world', worldState(true)); begin(); if (G.evac) banner('Evacuation', `Reach the pickup at ${W.streetAt(...G.evac)}.`); return; } begin(); }
function begin() { mode = 'play'; for (const i of ['menu', 'over', 'pause']) $(i).hidden = true; document.body.classList.add('play'); mouse.down = mouse.alt = false; }
function pause() { shut(); if (mode !== 'play') return; mode = 'pause'; if (!net.on) engine(null); $('pt').textContent = net.on ? 'The game keeps running for everyone.' : 'The street will wait.'; $('pause').hidden = false; document.body.classList.remove('play'); for (const k in keys) keys[k] = false; mouse.down = mouse.alt = false; }

// ---------- co-op ----------
// Each browser runs its own character. The host also runs zombies, loot and the clock, and sends the others what is near them.
const KIND = Object.keys(TYPES), num = x => Number.isFinite(x) ? x : 0, okItem = (it, in_) => { if (!it || !Object.hasOwn(ITEMS, it.id)) return null; const o = { ...it, n: clamp(Math.floor(num(it.n)) || 1, 1, 999) }, l = in_ ? [] : okItems(it.items, true).slice(0, ITEMS[it.id].slots || 0); delete o.items; if (l.length) o.items = l; return o; }, okItems = (l, in_ = false) => (Array.isArray(l) ? l : []).map(i => okItem(i, in_)).filter(Boolean);
let sendT = 0, zT = 0;
function coop(dt) {
  sendT -= dt; if (sendT <= 0) { sendT = 0.05; const it = held(), t = tool(); net.send('p', [r2(P.x), r2(P.y), r2(P.z), P.level, r2(P.yaw), r2(P.mx), r2(P.mz), r2(P.vis), r2(P.crouch), Math.ceil(P.hp), +!!P.dead, t ? it.id : 0, r2(P.reload), r2(P.draw), r2(P.sw), r2(P.shove), r2(P.thr), r2(P.recoil), +!!P.back, +!!P.block, +!!P.aiming, +!!P.limp, +!!P.nocked, r2(P.use), P.light || 0, P.car ? fleet.list.indexOf(P.car) : -1, GEAR.map(k => P.gear[k] || 0), r2(P.load)]); }
  if (net.host) { zT -= dt; if (zT <= 0) { zT = 0.08; for (const m of mates.values()) net.send('z', [[G.night, G.phase, r2(G.t), G.left ?? 0, r2(G.board), r2(G.eta)], zs.filter(z => Math.hypot(z.x - m.x, z.z - m.z) < 60).map(z => [z.nid, KIND.indexOf(z.type), r2(z.x), r2(z.y), r2(z.z), z.level, r2(z.yaw), r2(z.mx), r2(z.mz), r2(z.vis), r2(z.atk), r2(z.down > 0 ? z.down : 0), (z.alert ? 1 : 0) | (z.dead ? 2 : 0) | (z.headless ? 4 : 0) | (z.burn > 0 ? 8 : 0) | (z.scream > 0 ? 16 : 0) | (z.fall > 0 ? 32 : 0) | (z.prey ? 64 : 0) | (z.prey === m ? 128 : 0), r2(z.scale)])], m.id); } }
  for (const m of mates.values()) { const n = m.to; if (n) { const k = damp(15, dt); if (Math.hypot(n[0] - m.x, n[2] - m.z) > 4 || Math.abs(n[1] - m.y) > 2.5) { m.x = n[0]; m.y = n[1]; m.z = n[2]; } m.x += (n[0] - m.x) * k; m.y += (n[1] - m.y) * k; m.z += (n[2] - m.z) * k; m.yaw += turn(n[4] - m.yaw) * k; } if (m.car) { m.x = m.car.x; m.z = m.car.z; } const op = m.phase; m.phase += m.vis * dt * Math.PI / (2 * Math.max(0.12, Math.min(0.42, m.vis * 0.105))); if (Math.floor(op / Math.PI) !== Math.floor(m.phase / Math.PI) && m.vis > 0.8 && Math.hypot(m.x - P.x, m.z - P.z) < 14) sfx.step(m.crouch > 0.5 ? 0.3 : m.vis > 5.2 ? 1.6 : 1, surface(W, m), pan(m)); if (m.dead) m.deadT += dt; }
}
function ghostZombies(dt) { // what the host sees, smoothed
  for (const z of zs) { z.flash -= dt; const n = z.to, k = damp(12, dt); z.x += (n[0] - z.x) * k; z.y += (n[1] - z.y) * k; z.z += (n[2] - z.z) * k; z.yaw += turn(n[3] - z.yaw) * k; if (z.dead) { z.deadT += dt; continue; } z.phase += z.vis * dt * Math.PI / (2 * Math.max(0.1, Math.min(0.42, z.vis * 0.105))); z.atk = Math.max(0, z.atk - dt * 2); z.down = Math.max(0, z.down - dt); if (z.burn && Math.random() < 0.35) fx.fire(z.x, z.y + rnd(0.6, 1.5), z.z, 0.45); z.gt -= dt; const d = Math.hypot(z.x - P.x, z.z - P.z); if (z.gt < 0) { z.gt = rnd(3, 11); if (d < 20) sfx.growl(clamp(0.2 - d * 0.009, 0.02, 0.18) * (z.level === P.level ? 1 : 0.5), pan(z), z.type); } }
}
function addMate(id) {
  if (mates.has(id)) return mates.get(id); const tag = document.createElement('div'), n = document.createElement('b'), h = document.createElement('i'); n.textContent = net.names.get(id) || 'Survivor'; h.append(document.createElement('u')); tag.append(n, h); $('tags').append(tag);
  const lamp = new THREE.SpotLight(0xfff0d6, 0, 26, 0.44, 0.6, 1.5); scene.add(lamp, lamp.target); const m = { id, player: true, look: mateLook(id), x: W.spawn.x, y: 0, z: W.spawn.z, level: 0, yaw: 0, mx: 0, mz: 1, vis: 0, phase: 0, scale: 1, hp: 100, crouch: 0, deadT: 0, fall: 1, flash: 0, reload: 0, sw: 0, atk: 0, draw: 0, thr: 0, use: 0, shove: 0, recoil: 0, down: 0, gear: {}, car: null, tag, lamp }; mates.set(id, m); roster(); return m;
}
function dropMate(id) { const m = mates.get(id); if (!m) return; m.tag.remove(); scene.remove(m.lamp, m.lamp.target); mates.delete(id); roster(); toast(`${net.names.get(id) || 'A teammate'} left`); if (net.host) for (const v of fleet.list) { if (v.driver === id) { Object.assign(v, { driver: null, driven: false, on: false, beam: false }); ghosts.delete(v); moved.add(v); carSync(v, 1); } } if (net.host) for (const l of [W.stores, W.crates, fleet.list]) for (const c of l) if (c.lock === id) c.lock = null; }
function spillPack() { for (const it of I.empty()) dropItem(it, P.x + rnd(-1.4, 1.4), P.z + rnd(-1.4, 1.4)); }
// What happens to a player who goes down in co-op. The host picks; the pack stays on you only when you can be revived.
const RULES = {
  revive: { n: 'Teammate revives you', hud: () => 'You are down. A teammate can revive you' },
  timed: { n: 'Respawn after 12 seconds', hud: () => `Back in ${Math.max(0, Math.ceil(12 - P.deadT))} s if a teammate survives` },
  dawn: { n: 'Respawn at dawn', hud: () => 'Back at dawn if a teammate survives' },
};
let rule = Object.hasOwn(RULES, localStorage.lastblock_rule || '') ? localStorage.lastblock_rule : 'revive';
function setRule(r, tell) { if (!Object.hasOwn(RULES, r)) return; const changed = r !== rule; rule = r; for (const e of document.querySelectorAll('.rule')) { e.value = r; e.disabled = net.on && !net.host; } if (tell) { localStorage.lastblock_rule = r; net.send('rule', r); } else if (changed && mode !== 'menu') toast(`When you go down: ${RULES[r].n.toLowerCase()}`); }
function getUp(by) { if (!P.dead || rule !== 'revive' || !$('over').hidden) return; Object.assign(P, { dead: false, deadT: 0, hp: 35, st: 50, bleed: 0, sick: 0, heal: 0, infect: Math.min(P.infect, 30), food: Math.max(P.food, 15), water: Math.max(P.water, 15), buff: {}, use: 0, job: null, dodge: 0, vx: 0, vz: 0, safe: time + 3 }); equipped(); mode = 'play'; flowAt = -1; banner('Back on your feet', `${net.names.get(by) || 'A teammate'} revived you.`); }
function dawnBack() { if (net.on && P.dead && rule === 'dawn' && team().length && $('over').hidden) respawn(); }
function respawn() { spillPack(); const m = [...mates.values()].find(m => !m.dead); newPlayer(); standNear(m, 2); equipped(); mode = 'play'; flowAt = -1; banner('Back on your feet', 'Your old pack is where you fell.'); }
function worldState(fresh) { // everything a joining player needs
  const box = []; for (const l of [W.stores, W.crates, fleet.list]) for (const c of l) if (c.items) box.push([refOf(c), c.items]); return { fresh, rule, props: litter.state(), evac: G.evac, start: G.start, el: G.el, g: [G.night, G.phase, G.t, G.left ?? 0], cars: fleet.list.map(v => packCar(v, 1)), box, open: W.crates.flatMap((c, i) => c.full ? [] : [i]), doors: W.doors.flatMap((d, i) => d.planks ? [[i, d.planks]] : []), drops: drops.map(d => [d.id, d.it, d.x, d.z, d.L]), put: devices.filter(d => ['candle', 'propane'].includes(d.id)).map(d => [d.nid, d.id, d.x, d.z, d.L, d.t]) };
}
function readWorld(w) { reset(); setRule(w.rule); camYaw = camYawT = Math.PI / 4; [G.night, G.phase, G.t, G.left] = w.g; G.el = num(w.el); G.evac = Array.isArray(w.evac) ? w.evac.map(num) : null; if (Array.isArray(w.start)) G.start = w.start.map(num); showEvac(); if (Array.isArray(w.props)) w.props.forEach(s => litter.read(s)); for (const c of w.cars) readCar(c, 0, true); for (const [r, i] of w.box) { const c = byRef(r); if (c) c.items = okItems(i); } for (const i of w.open) if (W.crates[i]) setCrate(W.crates[i], false); for (const [i, n] of w.doors) if (W.doors[i]) W.setPlanks(W.doors[i], n); for (const d of w.drops) if (okItem(d[1])) addDrop(d); for (const d of w.put) if (Object.hasOwn(ITEMS, d[1])) place(d, 0); const h = mates.get(0), m = h && !h.dead && h.to ? h : [...mates.values()].find(m => !m.dead && m.to && Math.hypot(m.x - W.spawn.x, m.z - W.spawn.z) > 1); if (m && !w.fresh) standNear(m, 3.5); else if (net.id) standNear({ x: G.start[0], z: G.start[1] }, 3.5); focus.set(P.x, P.y, P.z); begin(); banner(w.fresh ? 'New game' : 'You joined', G.evac ? 'Reach the evacuation point together.' : `Code ${net.code}`); }
const zById = i => zs.find(z => z.nid === i), far = (x, z) => Math.hypot(x - P.x, z - P.z);
const hostOnly = f => (d, from) => { if (net.host) f(d, from); }, fromHost = f => (d, from) => { if (from === 0) f(d); };
net.handlers = {
  came: id => { toast(`${net.names.get(id)} joined`); addMate(id); net.send('look', me.pick, id); }, look: (a, id) => { addMate(id).look = lookOf(okPick(a)); }, left: dropMate, map: m => { location.search = `?map=${m}&join=${$('code').value.trim().toUpperCase()}`; },
  closed: () => { for (const id of [...mates.keys()]) dropMate(id); shut(); mode = 'dead'; P.dead = true; P.hp = 0; engine(null); $('pause').hidden = true; gameOver(); $('overt').textContent = 'Connection lost'; $('why').textContent = 'The host left or the server stopped.'; $('again').disabled = false; $('again').textContent = 'Back to menu'; $('again').onclick = () => { location.search = `?map=${W.mapId}`; }; },
  hello: hostOnly((_, from) => { addMate(from); if (mode !== 'dead' || team().length) net.send('world', worldState(false), from); }), world: fromHost(readWorld),
  p: (a, id) => { const m = addMate(id), was = m.sw; if (!m.to) [m.x, m.y, m.z] = a; m.to = a; m.level = clamp(a[3] | 0, 0, W.NL - 1); [m.mx, m.mz, m.vis, m.crouch, m.hp] = a.slice(5, 10); m.run = m.vis > 5.2; if (a[10] && !m.dead) { m.deadT = 0; toast(`${net.names.get(id)} is down`); } m.dead = !!a[10]; wield(m, a[11] && Object.hasOwn(ITEMS, a[11]) ? a[11] : null); [m.reload, m.draw, m.sw, m.shove, m.thr, m.recoil, m.back, m.block, m.aiming, m.limp, m.nocked, m.use] = a.slice(12, 24); m.light = a[24] || null; m.car = fleet.list[a[25]] || null; GEAR.forEach((k, i) => { const g = a[26]?.[i]; m.gear[k] = Object.hasOwn(ITEMS, g) && ITEMS[g].slot === k ? g : undefined; }); m.load = +a[27] || 0; seat(m, m.car, ITEMS[m.item], m.recoil > 0 || m.aiming); if (m.sw > was + 0.3 && far(m.x, m.z) < 20) fx.swing(m, 1.6, m.over, m.stab), sfx.swing(false, m.item, pan(m)); },
  z: fromHost(([g, l]) => {
    const was = G.phase, eta = G.eta; [G.night, G.phase, G.t, G.left, G.board, G.eta = -1] = g; if (G.evac && !G.won) { if (eta < 0 && G.eta > PICKUP - 3) called(); else if (eta > 0 && G.eta === 0) landed(); } if (G.phase !== was) { if (G.phase === 'night') { banner(`Night ${G.night}`, 'They are coming.'); sfx.siren(); } else { banner('Dawn', 'Crates restocked. Scavenge while you can.'); sfx.dawn(); W.crates.forEach(c => { c.items = null; setCrate(c, true); }); dawnBack(); } }
    const old = new Map(zs.map(z => [z.nid, z])); zs = l.map(a => { const [id, k, x, y, z, L, yaw, mx, mz, vis, atk, down, f, sc] = a, type = KIND[k] || 'walker', q = old.get(id) || { nid: id, type, look: zombieLook(type), x, y, z, yaw, phase: Math.random() * 6, deadT: f & 2 ? 9 : 0, flash: 0, gt: rnd(0, 6), atk: 0, down: 0, kx: 0, kz: 0, hp: 1, scream: 0 }; const cry = f & 16; if (cry && !q.scream) sfx.scream(pan(q)); Object.assign(q, { to: [x, y, z, yaw], level: L, mx, mz, vis, scale: sc, alert: !!(f & 1), prey: f & 128 ? P : f & 64 ? {} : null, headless: !!(f & 4), burn: f & 8 ? 1 : 0, scream: cry ? 1 : 0, fall: f & 32 ? 1 : -1 }); if (f & 2 && !q.dead) { if (!q.deadT) sfx.die(pan(q), type, !!(f & 4)); q.dead = true; q.deadT = q.deadT || (q.down > 0 ? 0.5 : 0); q.atk = 0; if (old.has(id)) fx.kill(x, y + (f & 4 ? 1.62 : 1.1) * sc, z, 0, 0, !!(f & 4), L * H, type === 'bloater', !!(f & 4)); fx.decal(x, L * H, z, rnd(1.3, 2.3) * sc, 1, type === 'bloater' ? new THREE.Color(0.09, 0.16, 0.01) : null); } if (atk > q.atk + 0.2) { q.atk = atk; if (!q.dead) sfx.attack(pan(q), type); } if (down > q.down + 0.2) q.down = down; return q; });
  }),
  dmg: hostOnly(([i, d, dx, dz, head, src], from) => { const z = zById(i); if (!z) return; credit = from; damage(z, clamp(num(d), 0, 2000), num(dx), num(dz), head, src); credit = null; }), nudge: hostOnly(([i, x, z, o]) => { const q = zById(i); if (q) nudge(q, num(x), num(z), o || {}); }), noise: hostOnly(([x, z, y, r], from) => noise(num(x), num(z), num(y), clamp(num(r), 0, 60), false, mates.get(from) || null)), kill: fromHost(h => { G.kills++; killMark(h); if (h) G.heads++; }), strike: fromHost(i => { const z = zById(i); if (z && live()) strike(z, Math.hypot(z.x - P.x, z.z - P.z) + 0.01); }),
  prop: s => litter.read(s), boom: a => explode(...a), blaze: ([x, z, t]) => burnGround(x, z, 0, t), lit: i => { const p = devices.find(d => d.nid === i); if (p) { p.lit = true; p.t = 0.05; } }, douse: ([x, z, L]) => douse(x, z, L), toss: (m, from) => { if (Object.hasOwn(ITEMS, m[1])) toss(m, from); }, place: (m, from) => { if (Object.hasOwn(ITEMS, m[1])) place(m, from); }, horn: ([x, z]) => { if (far(x, z) < 60) sfx.horn(pan({ x, z })); },
  shot: ([id, m, ends]) => { const a = new THREE.Vector3(...m); if (!ends.length || far(a.x, a.z) > 70) return; const b = new THREE.Vector3(...ends[0]).sub(a).normalize(); if (far(a.x, a.z) < 40) sfx.shot(id, pan(a)); fx.muzzle(a.x, a.y, a.z, b.x, b.y, b.z, ends.length > 1); flash.color.set(0xffb050); flash.position.copy(a); flash.intensity = 60; for (const e of ends) { const q = new THREE.Vector3(...e); const u = q.clone().sub(a).normalize(), h = zombiesOn(a, u, q.distanceTo(a) + 0.3)[0]; fx.tracer(a, q, ends.length > 1); h ? fx.blood(h[1].x, h[2] + h[1].y, h[1].z, u.x, u.z, 6, h[1].level * H, h[1].type === 'bloater') : fx.hit(q, u, ends.length > 1 ? 3 : 7); } },
  arrow: ([id, p, v]) => { if (id !== 'arrow' && id !== 'bolt') return; const mesh = itemMesh(id + '1'); scene.add(mesh); arrows.push({ id, mesh, p: new THREE.Vector3(...p), v: new THREE.Vector3(...v), dmg: 0, left: 0, hit: new Set(), t: 0, ghost: true }); },
  drop: d => { const it = okItem(d[1]); if (it) addDrop([d[0], it, num(d[2]), num(d[3]), clamp(d[4] | 0, 0, W.NL - 1)]); }, pick: hostOnly((id, from) => giveDrop(id, from)), revive: (_, from) => getUp(from), won: fromHost(t => { G.el = num(t); win(); }), rule: fromHost(r => setRule(r)), undrop: fromHost(([id, to]) => takeDrop(id, to)),
  open: hostOnly((r, from) => { const c = byRef(r); if (c) openFor(c, from); }), busy: () => toast('Someone is already searching that'), box: fromHost(([r, i]) => { const c = byRef(r); if (c) showBox(c, okItems(i)); }), shut: ([r, i]) => { const c = byRef(r); if (c) putBox(c, okItems(i)); },
  door: ([i, n]) => { const d = W.doors[i]; if (!d) return; if (n > d.planks) d.hp = n * 90; W.setPlanks(d, clamp(n | 0, 0, 3)); flowAt = -1; sfx.wood(pan(d)); }, car: readCar, chit: ([i, d]) => { const v = fleet.list[i]; if (v && myCar(v)) hitCar(v, clamp(num(d), 0, 2000)); }, night: hostOnly(() => { if (G.phase === 'day') G.t = 0; }), wipe: fromHost(() => { if (mode === 'inv') closeInv(); mode = 'dead'; gameOver(); }),
};
// ---------- co-op menu ----------
for (const e of document.querySelectorAll('.rule')) { for (const r in RULES) e.add(new Option(RULES[r].n, r)); e.onchange = () => setRule(e.value, true); } setRule(rule);
let invite = ''; function roster() { $('coopbar').hidden = !net.on; if (!net.on) return; $('coopcode').textContent = net.code; $('invite').value = invite; $('team').textContent = mates.size ? 'With ' + [...mates.keys()].map(i => net.names.get(i)).join(', ') : 'Nobody has joined yet'; const g = !net.host; $('again').disabled = g; $('again').textContent = g ? 'Waiting for the host' : 'Try again'; $('hudcode').textContent = net.on ? `Co-op ${net.code}` : ''; }
const coopInfo = await fetch(new URL('api/coop', location.href)).then(r => r.ok && r.headers.get('content-type')?.includes('json') ? r.json() : null).catch(() => null); $('coop').hidden = !coopInfo; $('nocoop').hidden = !!coopInfo;
const nick = () => { const n = $('nick').value.trim(); localStorage.lastblock_name = n; return n; }, busyJoin = (on, m = '') => { $('hostb').disabled = $('joinb').disabled = on; $('coopmsg').textContent = m; };
$('nick').value = localStorage.lastblock_name || ''; $('code').value = (new URLSearchParams(location.search).get('join') || '').slice(0, 4).toUpperCase(); if ($('code').value && coopInfo) { $('coop').classList.add('invited'); $('coopmsg').textContent = 'You have been invited. Press Join.'; }
$('hostb').onclick = async () => { initAudio(); busyJoin(true, 'Opening a game…'); try { await net.connect({ t: 'host', map: W.mapId, name: nick() }); const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname); invite = `${local && coopInfo.urls[0] || location.origin}/?map=${W.mapId}&join=${net.code}`; play(); roster(); pause(); } catch (e) { busyJoin(false, e.message); } };
$('joinb').onclick = async () => { initAudio(); busyJoin(true, 'Joining…'); try { await net.connect({ t: 'join', map: W.mapId, code: $('code').value.trim(), name: nick() }); invite = `${location.origin}/?map=${W.mapId}&join=${net.code}`; for (const i of net.names.keys()) addMate(i); roster(); net.send('look', me.pick); net.send('hello', 0, 0); } catch (e) { busyJoin(false, e.message); } };
$('copy').onclick = async () => { $('invite').select(); try { await navigator.clipboard.writeText(invite); } catch { document.execCommand('copy'); } $('copy').textContent = 'Copied'; setTimeout(() => { $('copy').textContent = 'Copy'; }, 1500); };
// A hidden host tab would freeze everyone, because browsers stop animation frames there. Worker timers keep going.
{ const w = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50)']))); let t = 0; w.onmessage = () => { const n = performance.now(), d = Math.min(0.5, (n - t) / 1000); t = n; if (!document.hidden || !net.on || mode === 'menu') return; for (let k = d; k > 0; k -= 0.05) { time += Math.min(k, 0.05); update(Math.min(k, 0.05)); } }; }

// ---------- input ----------
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || /INPUT|SELECT/.test(e.target.tagName)) return; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault(); if (e.repeat) return;
  if (mode === 'inv') { if (['Tab', 'Escape', 'KeyI'].includes(e.code)) closeInv(); else ui.key(e.code); return; } if (mode === 'map') { if (['KeyM', 'Escape', 'Tab'].includes(e.code)) closeMap(); return; }
  if (e.code === 'Escape' || e.code === 'KeyP') { mode === 'pause' ? play() : pause(); return; } if (e.code === 'KeyU') { toast(mute() ? 'Sound off' : 'Sound on'); return; } if (mode !== 'play') { if (e.code === 'Enter' && document.activeElement?.tagName !== 'BUTTON' && (mode === 'menu' || mode === 'pause' || !$('over').hidden)) play(); return; } keys[e.code] = true; if (e.code === 'KeyE') G.tap = true;
  const a = { Tab: () => openInv(null), KeyI: () => openInv(null), KeyM: openMap, KeyR: reload, KeyV: shove, Space: dodge, KeyX: () => { if (!P.car) P.sneak = !P.sneak; }, KeyG: () => { const h = held(), it = h && ITEMS[h.id].c === 'throw' ? h : I.bag.find(q => q && ITEMS[q.id].c === 'throw'); it ? throwItem(it) : toast('Nothing to throw'); }, KeyH: () => { if (driving() && !P.car.T.quiet) { net.send('horn', [P.x, P.z]); sfx.horn(0, P.car.T.open); noise(P.x, P.z, 0, 32); return; } const want = P.bleed ? ['bandage', 'rag', 'medkit'] : P.leg ? ['splint', 'medkit', 'bandage'] : P.infect > 30 ? ['antibiotics', 'medkit', 'antiseptic', 'bandage'] : P.hp < 45 ? ['medkit', 'bandage', 'adrenaline', 'rag'] : ['bandage', 'medkit', 'rag'], k = want.map(id => I.bag.findIndex(q => q?.id === id)).find(k => k >= 0); k === undefined ? toast('No medicine') : P.hp >= 100 && !P.bleed && !P.leg && P.infect < 1 ? toast('You are not hurt') : useItem(I.bag[k], k); }, KeyF: toggleLight, KeyQ: () => { camYawT -= Math.PI / 4; }, KeyC: () => { camYawT += Math.PI / 4; }, KeyN: () => { if (G.phase === 'day' && !G.evac) auth() ? G.t = 0 : net.send('night', 0, 0); } }[e.code]; if (a) a(); else if (/^Digit[1-6]$/.test(e.code)) select(+e.code[5] - 1);
});
addEventListener('keyup', e => { keys[e.code] = false; }); addEventListener('blur', () => { if (window.__noPause) return; if (net.on) { for (const k in keys) keys[k] = false; mouse.down = mouse.alt = false; } else pause(); });
addEventListener('mousemove', e => { mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = 1 - e.clientY / innerHeight * 2; });
$('c').addEventListener('mousedown', e => { if (mode !== 'play') return; if (e.button === 0) { mouse.down = mouse.fresh = true; } if (e.button === 2) mouse.alt = true; }); addEventListener('mouseup', e => { if (e.button === 0) mouse.down = false; if (e.button === 2) mouse.alt = false; }); addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => { if (mode === 'inv' || mode === 'map') return; if (e.shiftKey) cycle(Math.sign(e.deltaY || e.deltaX)); else zoomT = clamp(zoomT + Math.sign(e.deltaY) * 1.5, 11, 34); }, { passive: true }); for (const b of document.querySelectorAll('[data-play]')) b.onclick = () => play();

// ---------- loop ----------
let scale = Math.min(devicePixelRatio, 1.5), slow = 0;
function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(scale); renderer.setSize(w, h, false); const pw = Math.floor(w * scale), ph = Math.floor(h * scale); post.size(pw, ph); camera.aspect = w / h; camera.fov = w / h < 1.2 ? 44 : 34; camera.updateProjectionMatrix(); fx.resize(ph, camera.fov); }
addEventListener('resize', resize); resize(); const picker = new Picker(renderer, scene, W.spawn, () => { P.look = lookOf(me.pick); }); reset(); let prev = performance.now();
function frame(now) {
  requestAnimationFrame(frame); const raw = (now - prev) / 1000, dt = Math.min(0.05, raw); prev = now; if (raw <= 0) return;
  const run = mode === 'dead' || live(); if (mode !== 'pause' || net.on) { if (run || mode === 'menu') time += dt; if (run) { if (mode === 'play' || mode === 'dead') doAim(); update(dt * fx.pace(dt)); } if (mode !== 'menu') hud(); view(run || mode === 'menu' ? Math.max(dt, 1e-4) : 1e-4); if (mode === 'menu') picker.render(dt, time); }
  if (raw < 0.2) { slow = raw > 0.021 ? slow + 1 : Math.max(0, slow - 1); if (slow > 70 && scale > 0.7) { scale = Math.max(0.7, scale - 0.15); slow = 0; resize(); } } // drop resolution before dropping frames
}
{ const g = new THREE.Group(); for (const id in ITEMS) g.add(itemMesh(id)); g.traverse(o => { for (const v of Object.values(o.material || {})) if (v?.isTexture) renderer.initTexture(v); }); renderer.setRenderTarget(post.scene); renderer.compile(g, camera, scene); renderer.setRenderTarget(null); } // or the first look at each new item stalls the game
for (const a of document.querySelectorAll('[data-map]')) a.toggleAttribute('aria-current', a.dataset.map === W.mapId); $('load').remove(); $('menu').hidden = false; for (const b of document.querySelectorAll('[data-goal]')) b.onclick = () => setGoal(b.dataset.goal, true); setGoal(goal); requestAnimationFrame(frame); window.__started = true; sessionStorage.removeItem('lb_retry');
if (location.hash === '#debug') window.__lb = { step: dt => { time += dt; if (mode === 'play' || mode === 'dead') doAim(); update(dt); view(dt); }, interaction, scene, world, get aim() { return aim; }, W, litter, fx, net, setGoal, setRule, get rule() { return rule; }, mates, search, startDay, hurtPlayer, damage, board, throwItem, ITEMS, make, fleet, brain, SENSE, noise, get P() { return P; }, get G() { return G; }, get I() { return I; }, get zs() { return zs; }, get drops() { return drops; }, get devices() { return devices; }, mkZ, keys, mouse, camera, renderer, update, view, startNight, explode, enter, leave, useItem, openInv, dropItem, get mode() { return mode; }, get scale() { return scale; }, setYaw: y => { camYaw = camYawT = y; }, setZoom: z => { zoom = zoomT = z; } };
