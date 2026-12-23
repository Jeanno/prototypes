// Recorded clips (see sounds/SOURCES.md) layered with synthesis. A missing clip never breaks anything: a synthesised stand-in plays.
const BASE = new URL('../sounds/', import.meta.url), LEVEL = 0.9, TRIM = 0.7, MAX = 60;
const R = (a, b) => a + Math.random() * (b - a), any = l => l[Math.random() * l.length | 0], lim = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (x, a, b) => lim((x - a) / (b - a), 0, 1), chain = (...n) => n.reduce((a, b) => (a.connect(b), b));
const placed = p => typeof p === 'object' && p, here = { in: false, cab: false }, clips = {}, last = {}, voices = new Set(), beds = new Map(), stats = { made: 0, ended: 0, stolen: 0, refused: 0, failed: 0 };
let ac, live, ears, hold, room, street, hiss, queue = [], clock = 0, tick = 0;
export let muted = false;

// ---------- output: everything -> ears (dulled by blasts) -> compressor -> limiter -> soft clip -> master ----------
export function initAudio(ctx) { // ctx: an offline context, for tests
  if (ac) { ac.resume(); return; } live = !(ctx instanceof BaseAudioContext); ac = live ? new AudioContext() : ctx;
  const squash = (threshold, knee, ratio, attack, release) => new DynamicsCompressorNode(ac, { threshold, knee, ratio, attack, release }), G = gain => new GainNode(ac, { gain }), soft = x => { const a = Math.abs(x); return a < 0.7 ? x : Math.sign(x) * (0.7 + 0.25 * Math.tanh((a - 0.7) / 0.25)); };
  const master = initAudio.master = G(muted ? 0 : LEVEL); ears = new BiquadFilterNode(ac, { frequency: 2e4, Q: 0 });
  hold = G(1); chain(ears, hold, squash(-10, 10, 2, 0.003, 0.25), G(TRIM), squash(-3, 0, 20, 0.001, 0.09), G(0.5), new WaveShaperNode(ac, { curve: Float32Array.from({ length: 4097 }, (_, i) => soft(i / 1024 - 2)) }), master, ac.destination);
  hiss = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  room = new ConvolverNode(ac, { buffer: impulse(0.5, 0.42, [0.007, 0.011, 0.017, 0.024, 0.033], 0.9, 0.5) }); street = new ConvolverNode(ac, { buffer: impulse(2.2, 1.9, [0.06, 0.094, 0.15, 0.215, 0.31, 0.43], 5, 0.16) }); chain(room, G(0.9), ears); chain(street, G(0.9), ears);
  if (live) { for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { if (ac.state !== 'running') ac.resume(); }); let was = false; setInterval(() => { const idle = tick > 0 && ac.currentTime - tick > 0.5; if (idle !== was) hold.gain.setTargetAtTime((was = idle) ? 0.12 : 1, ac.currentTime, idle ? 0.35 : 0.1); }, 250); } // paused or hidden: ambience() stops being called
  initAudio.ready = load(); initAudio.stats = () => ({ ...stats, live: voices.size, beds: beds.size, clips: Object.values(clips).flat().length });
}
export function mute() { muted = !muted; if (ac) initAudio.master.gain.value = muted ? 0 : LEVEL; return muted; }
// A reverb: separate echoes at `slaps` seconds, each `width` times 5 ms long, over a tail that dies away in rt seconds and gets duller.
function impulse(len, rt, slaps, width, tail) {
  const n = len * ac.sampleRate | 0, b = ac.createBuffer(2, n, ac.sampleRate); for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c), at = slaps.map(s => s * R(0.94, 1.06)); let y = 0; for (let i = 0; i < n; i++) { const t = i / ac.sampleRate; let a = tail * Math.min(1, t / slaps[0]); at.forEach((s, k) => { const u = (t - s) / (0.005 * width); if (u > 0 && u < 6) a += Math.exp(-u) * 0.82 ** k; }); y += (Math.random() * 2 - 1 - y) * Math.max(0.06, 0.55 * Math.exp(-t / rt * 2.2)); d[i] = y * a * Math.exp(-6.9 * t / rt); }
  } return b;
}
function deafen(k) { const f = ears.frequency, t = ac.currentTime; f.cancelScheduledValues(t); f.setValueAtTime(lim(9000 * (1 - k), 450, 9000), t); f.setTargetAtTime(2e4, t + 0.25 + k * 0.5, 0.5 + k); }

// ---------- clips ----------
const LOOPS = 'horde car_idle car_run bike_idle bike_run skid burn rain rain_in wind city heli spray', FIRST = 'rain wind city pistol smg body rack casing tail step_hard step_wood step_tile step_wet dry punch gore skull chop stab swing swish groan growl attack die fall hurt magout magin cloth bag zip search door wood clang tink';
async function load() { // after the first click, six at a time; gives up quietly when the server has none
  const get = async f => { const r = await fetch(new URL(f, BASE)); if (!r.ok) throw Error(r.status); return r; }; let n; try { n = await (await get('index.json')).json(); } catch { return; }
  const q = [...new Set([...FIRST.split(' '), ...Object.keys(n)])].flatMap(k => Array.from({ length: n[k] || 0 }, (_, i) => [k, i])); let ok = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { while (q.length) { const [k, i] = q.shift(); try { const b = await ac.decodeAudioData(await (await get(`${k}${i}.mp3`)).arrayBuffer()); (clips[k] ??= []).push(LOOPS.split(' ').includes(k) ? seamless(b) : edges(b)); ok++; } catch { if (++stats.failed > 5 && !ok) q.length = 0; } } }));
}
function edges(b) { const d = b.getChannelData(0); let m = 0; for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i])); let a = 0, z = d.length - 1; while (a < z && Math.abs(d[a]) < m * 0.02) a++; while (z > a && Math.abs(d[z]) < m * 0.002) z--; a = Math.max(0, a - 0.002 * b.sampleRate); return { b, at: a / b.sampleRate, len: (z - a) / b.sampleRate }; } // decoders pad mp3 with a little silence
function seamless(b) { // fades the end into the start, where the two waves match best
  const e = edges(b), sr = b.sampleRate, d = b.getChannelData(0).subarray(Math.round(e.at * sr), Math.round((e.at + e.len) * sr)), f = Math.min(0.3, e.len * 0.1) * sr | 0, S = 0.03 * sr | 0; let best = 0, top = -1e9; for (let k = 0; k < S; k += 2) { let s = 0; for (let i = 0; i < f; i += 7) s += d[i] * d[d.length - S - f + k + i]; if (s > top) { top = s; best = k; } }
  const n = d.length - S - f + best, o = ac.createBuffer(1, n, sr), y = o.getChannelData(0); y.set(d.subarray(0, n)); for (let i = 0; i < f; i++) { const k = i / f; y[i] = d[i] * Math.sqrt(k) + d[n + i] * Math.sqrt(1 - k); } return { b: o, at: 0, len: n / sr };
}

// ---------- voices ----------
// Voices per group. Full groups in SKIP drop the new sound, the others cut off their oldest.
const CAP = { gun: 18, tail: 2, casing: 4, own: 12, step: 6, vox: 7, hit: 10, metal: 6, glass: 5, boom: 12, ui: 8, music: 10, far: 4 }, SKIP = ['casing', 'step', 'vox', 'metal', 'far'];
function drop(v) { if (!voices.delete(v)) return; stats.ended++; for (const n of v.nodes) n.disconnect(); for (const s of v.src) s.onended = null; }
function cut(v, fade = 0.02) { if (v.off) return; const t = ac.currentTime; v.off = true; if (v.t > t) { for (const s of v.src) s.stop(); drop(v); return; } const g = v.gain.value; v.gain.cancelScheduledValues(t); v.gain.setValueAtTime(g, t); v.gain.linearRampToValueAtTime(0, t + fade); for (const s of v.src) s.stop(t + fade + 0.01); v.end = t + fade; }
function admit(g) { const t = ac.currentTime, on = [], same = []; for (const v of voices) { if (v.end < t - 0.3) drop(v); else if (!v.off) { on.push(v); if (v.g === g) same.push(v); } } if (same.length >= (CAP[g] || 8)) { if (SKIP.includes(g)) { stats.refused++; return false; } stats.stolen++; cut(same[0], g === 'tail' ? 0.12 : 0.02); } else if (on.length >= MAX) { const v = on.find(v => v.g !== 'boom' && v.g !== 'music'); if (!v || SKIP.includes(g)) { stats.refused++; return false; } stats.stolen++; cut(v); } return true; }
// Sources -> filters -> envelope -> pan, with a send to the room or the street. o: v level, p place or pan, at delay, lp, hp, a attack, len, g group, w reverb, reach metres,
// env [hold s, fall s, level it falls to]: gives a clip recorded at one level a hit and a decay.
function voice(make, o, len, shape) {
  if (live && ac.state !== 'running') return; // the clock stands still: these would all play at once later
  const q = placed(o.p), d = q ? q.d : 0; let v = (o.v ?? 1) / (1 + (d / (o.reach || 10)) ** 1.5), lp = Math.min(o.lp || 2e4, d > 1 ? 18000 * Math.exp(-d / 24) : 2e4), wet = o.w ?? 0.15;
  if (q?.wall) { v *= 0.6; lp = Math.min(lp, 1000); } else if (q?.shut) { v *= 0.8; lp = Math.min(lp, 2200); } if (q && here.cab) { v *= 0.75; lp = Math.min(lp, 2400); } if (v < 0.002 || !admit(o.g)) return; lp = Math.max(300, lp);
  const t = ac.currentTime + (o.at || 0), src = make(t), g = new GainNode(ac, { gain: 0 }), pan = new StereoPannerNode(ac, { pan: lim(q ? q.pan : +o.p || 0, -0.85, 0.85) }), nodes = [...src, g, pan], add = n => { nodes.push(n); return n; }; let to = g;
  if (lp < 16000) { const f = add(new BiquadFilterNode(ac, { frequency: lp, Q: 0.4 })); f.connect(to); to = f; } if (o.hp) { const f = add(new BiquadFilterNode(ac, { type: 'highpass', frequency: o.hp })); f.connect(to); to = f; }
  if (shape?.type) { const f = add(new BiquadFilterNode(ac, { type: shape.type, frequency: shape.f0, Q: shape.q ?? 1 })); f.frequency.setValueAtTime(shape.f0, t); f.frequency.exponentialRampToValueAtTime(shape.f1, t + len); f.connect(to); to = f; } for (const s of src) s.connect(to);
  const p = g.gain, a = o.a || 0; p.setValueAtTime(a ? 0 : v, t); if (a) p.linearRampToValueAtTime(v, t + a); if (shape) p.exponentialRampToValueAtTime(1e-4, t + a + len); else { const [hold, fall, low] = o.env || [0, 1, 1]; if (o.env) p.setTargetAtTime(v * low, t + a + hold, fall); if (o.len) { const e = Math.max(a, len - Math.min(o.rel || 0.06, len / 2)); p.setValueAtTime(v * (low + (1 - low) * Math.exp(-Math.max(0, e - a - hold) / fall)), t + e); p.linearRampToValueAtTime(0, t + len); } }
  chain(g, pan, ears); if (wet) { const s = add(new GainNode(ac, { gain: wet * (0.7 + d / 30) })); chain(g, s, (q ? q.in : here.in) ? room : street); }
  const end = t + (shape ? a : 0) + len, me = { g: o.g, t, end, src, gain: p, nodes }; for (const s of src) s.stop(end + 0.02); src[0].onended = () => drop(me); voices.add(me); stats.made++;
}
function play(name, o = {}) { // true when the clip exists, even if there is no voice free for it
  if (!ac) return true; const l = clips[name]; if (!l) return false; const i = l.length > 1 ? ((last[name] ?? 0) + 1 + (Math.random() * (l.length - 1) | 0)) % l.length : 0, c = l[last[name] = i], r = (o.r || 1) * R(1 - (o.vary ?? 0.1) / 2, 1 + (o.vary ?? 0.1) / 2), len = Math.min(o.len || 99, c.len / r);
  voice(t => { const s = new AudioBufferSourceNode(ac, { buffer: c.b, playbackRate: r }); s.start(t, c.at); return [s]; }, { ...o, v: (o.v ?? 1) * R(0.88, 1.08) }, len); return true;
}
function noise(v, len, type, f0, f1, o) { if (ac) voice(t => { const s = new AudioBufferSourceNode(ac, { buffer: hiss, loop: true }); s.start(t, R(0, 2)); return [s]; }, { a: 0.001, ...o, v }, len, { type, f0, f1, q: o?.q }); }
function tone(v, len, type, f0, f1, o) { if (ac) voice(t => { const s = new OscillatorNode(ac, { type, frequency: f0 }); s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(f1, t + len); s.start(t); return [s]; }, { a: 0.002, ...o, v }, len, {}); }
function chord(v, len, notes, f0, f1, o) { if (ac) voice(t => notes.flatMap(f => [-5, 6].map(c => { const s = new OscillatorNode(ac, { type: o?.type || 'sawtooth', frequency: f, detune: c }); s.start(t); return s; })), { a: 0.4, w: 0.4, g: 'music', ...o, v: v / notes.length }, len, { type: 'lowpass', f0, f1 }); }
const later = (s, f, tag) => { if (ac) queue.push({ t: clock + s, f, tag }); }, every = (() => { const at = {}; return (k, s) => { if (!ac || ac.currentTime < (at[k] ?? -9) + s) return false; at[k] = ac.currentTime; return true; }; })();

// ---------- places ----------
// What `me` hears of a sound at o. Stands in for its stereo position, so arithmetic on it still works.
export function spot(o, me, pan, W) {
  const cell = q => { const b = W.buildingAt(q.x, q.z), L = Math.floor(((q.y ?? (q.level || 0) * W.H) + 0.4) / W.H); return b && L < b.floors ? 1 + L + b.id * 64 : 0; }, d = Math.hypot(o.x - me.x, (o.y ?? 0) - (me.y ?? 0), o.z - me.z), a = cell(o), b = me.car ? 0 : cell(me);
  return { pan, d, in: a > 0, wall: a !== b && d > 2.2, shut: a > 0 && a === b && d > 2.2 && !W.clearLine(a % 64 - 1, me.x, me.z, o.x, o.z), id: o.nid || 0, valueOf: () => pan };
}
const FLOORS = { living: 'wood', studio: 'wood', bedroom: 'wood', manager: 'wood', clothes: 'wood', office: 'carpet', meeting: 'carpet', electronics: 'carpet' }, BARE = ['storage', 'station', 'stair'];
const within = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; };
export function surface(W, { x, z, level: L = 0 }) { // what is underfoot: wood, tile, carpet, hard, street or dirt
  const b = W.buildingAt(x, z); if (b && L >= b.floors) return 'hard'; if (b) { const p = b.plans?.[L], t = p?.rooms[p.at.get(Math.floor(z) * W.N + Math.floor(x))]?.type; return FLOORS[t] || (!t || BARE.includes(t) ? 'hard' : 'tile'); }
  const near = r => [[r, 0], [-r, 0], [0, r], [0, -r]].some(([a, c]) => W.onRoad(x + a, z + c)); return !W.onRoad(x, z) && (W.MAP.parks.some(p => within(p, x, z)) && !near(1.5) || W.mapId !== 'mongkok' && !near(6)) ? 'dirt' : 'street';
}

// ---------- effects ----------
// l: layers [clip, level, rate]; env: their decay; c: crack [level, Hz, s]; b: thump [level, from Hz, to Hz, s]; m: action [clip, level, delay, rate]; shell: delay of the empty case; tail: [level, rate] of the echo down the street
const GUNS = {
  pistol: { v: 1.75, l: [['pistol', 0.9, 1.06], ['smg', 0.6, 1.1]], env: [0.018, 0.055, 0.2], c: [0.75, 3600, 0.06], b: [0.6, 160, 50, 0.1], m: ['rack', 0.1, 0.03, 1.5], shell: 0.34, tail: [0.15, 1.15] },
  revolver: { v: 1.2, l: [['revolver', 0.95, 1.03], ['blast', 0.6, 1.2]], env: [0.02, 0.07, 0.24], c: [1, 2900, 0.075], b: [0.85, 135, 42, 0.16], tail: [0.28, 1] },
  smg: { v: 1.05, l: [['smg', 1, 1.06], ['body', 0.4, 1.3]], env: [0.01, 0.035, 0.16], c: [0.6, 4200, 0.04], b: [0.5, 170, 58, 0.07], m: ['rack', 0.05, 0.02, 1.9], shell: 0.3, tail: [0.14, 1.2] },
  shotgun: { v: 1.2, l: [['shotgun', 0.95, 1.05], ['blast', 0.9, 1]], env: [0.028, 0.09, 0.24], c: [1.1, 2200, 0.1], b: [1.15, 115, 34, 0.24], m: ['pump', 0.32, 0.32, 1], shell: 0.62, tail: [0.34, 0.9] },
  sawnoff: { v: 1.3, l: [['sawnoff', 0.95, 1], ['bigshot', 0.7, 1.05], ['blast', 0.7, 0.85]], env: [0.034, 0.11, 0.26], c: [1.2, 1800, 0.13], b: [1.3, 105, 30, 0.3], tail: [0.4, 0.82] },
  m4: { v: 1.1, l: [['m4', 1, 1.04], ['body', 0.45, 1.1]], env: [0.014, 0.045, 0.2], c: [0.8, 4000, 0.055], b: [0.65, 145, 46, 0.11], m: ['rack', 0.06, 0.025, 1.7], shell: 0.32, tail: [0.24, 1.05] },
  ak: { v: 1.1, l: [['ak', 0.9, 1], ['m4', 0.55, 0.86]], env: [0.018, 0.06, 0.22], c: [0.8, 3000, 0.065], b: [0.85, 128, 40, 0.14], m: ['rack', 0.08, 0.03, 1.4], shell: 0.34, tail: [0.28, 0.98] },
  hunting: { v: 1.25, l: [['hunting', 1, 1], ['m4', 0.6, 0.78]], env: [0.022, 0.085, 0.26], c: [1.1, 3200, 0.085], b: [1.05, 112, 34, 0.22], m: ['bolt', 0.3, 0.42, 1], shell: 0.78, tail: [0.42, 0.92] },
};
// Reload steps: [share of the reload time, clip, level, rate, seconds to play].
const each = (n, from, to, s) => Array.from({ length: n }, (_, i) => [from + (to - from) * i / n, ...s]), RELOAD = {
  pistol: [[0.05, 'magout', 0.3, 1.1], [0.42, 'magin', 0.4, 1.15], [0.7, 'rack', 0.4, 1.1]], smg: [[0.05, 'magout', 0.3, 1], [0.48, 'magin', 0.42, 1.05], [0.76, 'rack', 0.36, 1.2]], m4: [[0.05, 'magout', 0.34, 0.95], [0.48, 'magin', 0.45, 1], [0.78, 'rack', 0.42, 0.95]], ak: [[0.05, 'magout', 0.36, 0.85], [0.46, 'magin', 0.5, 0.88], [0.75, 'rack', 0.48, 0.82]],
  revolver: [[0.03, 'cylinder', 0.34, 1], ...each(3, 0.13, 0.22, ['casing', 0.16, 1.05]), ...each(6, 0.3, 0.84, ['cartridge', 0.28, 1.1]), [0.88, 'cylinder', 0.4, 1.1]], shotgun: [...each(6, 0.05, 0.78, ['shellin', 0.36, 1]), [0.78, 'pump', 0.45, 1.05]],
  sawnoff: [[0.03, 'latch', 0.36, 1.1, 0.25], ...each(2, 0.18, 0.28, ['casing', 0.2, 0.6]), ...each(2, 0.45, 0.8, ['shellin', 0.38, 0.95]), [0.86, 'latch', 0.42, 1.3, 0.25]], hunting: [[0.02, 'bolt', 0.36, 1, 0.4], ...each(5, 0.24, 0.76, ['cartridge', 0.3, 0.95]), [0.8, 'bolt', 0.42, 1.1, 0.45]],
  crossbow: [...each(3, 0.05, 0.65, ['creak', 0.3, 0.8]), [0.68, 'latch', 0.34, 1.4, 0.2], [0.85, 'cartridge', 0.3, 0.8]],
};
const BLADES = ['knife', 'machete', 'katana', 'cleaver'], WOODEN = ['bat', 'spikedbat', 'hockey'], VOICE = { walker: ['groan', 1], runner: ['growl', 1.15], brute: ['brute', 1], bloater: ['groan', 0.78], riot: ['groan', 0.92], screamer: ['groan', 1.28] }, HOWL = { runner: 1.12, brute: 0.68, bloater: 0.8, screamer: 1.3 };
const pitch = p => 0.93 + (placed(p) && p.id ? p.id * 0.618 % 1 : Math.random()) * 0.14; // each zombie keeps its own voice
let foot = 1, crank = 0;
export const sfx = {
  shot(k, p = 0) {
    const w = Object.hasOwn(GUNS, k) ? GUNS[k] : GUNS.pistol, q = placed(p), inside = q ? q.in : here.in, o = { p, g: 'gun', reach: 24, w: inside ? 0.65 : 0.12 }; for (const [n, a, r] of w.l) play(n, { ...o, v: w.v * a, r, env: w.env, vary: 0.07 }) || noise(w.v * a * 0.8, w.b[3] * 1.8, 'lowpass', w.c[1] * 1.6, 300, o);
    noise(w.v * w.c[0], w.c[2], 'highpass', w.c[1], w.c[1] * 0.7, { ...o, a: 0.0005 }); noise(w.v * w.c[0] * 0.45, w.c[2] * 4, 'bandpass', w.c[1] * 0.8, 500, { ...o, q: 0.6 }); tone(w.v * w.b[0], w.b[3], 'sine', w.b[1], w.b[2], { ...o, w: 0 }); if (!inside) play('tail', { p, g: 'tail', reach: 45, v: w.v * w.tail[0] * (1 + (q ? q.d : 0) / 30), r: w.tail[1], a: 0.07, lp: 3400, w: 0 }) || noise(w.v * 0.15, 0.8, 'lowpass', 1400, 200, { p, g: 'tail', a: 0.03 });
    if (q && q.d > 9) return; if (w.m) play(w.m[0], { p, g: 'own', v: w.m[1], at: w.m[2], r: w.m[3] }); if (w.shell) play('casing', { p, g: 'casing', v: 0.13, at: w.shell + R(0, 0.14), reach: 5 });
  },
  reload(id, s = 1.5) { queue = queue.filter(e => e.tag !== 'reload'); for (const [k, n, v, r, len] of RELOAD[id] || RELOAD.pistol) later(k * s, () => play(n, { v, r, len, g: 'own', w: 0.1 }) || noise(v * 2, 0.045, 'bandpass', 2600, 1500, { g: 'own' }), 'reload'); play('cloth', { v: 0.12, g: 'own', w: 0 }); },
  empty() { play('dry', { v: 0.32, g: 'own' }) || tone(0.1, 0.03, 'square', 1800, 900, { g: 'own' }); },
  bow(p = 0) { play('bow', { p, v: 0.55, g: 'gun', w: 0.1 }) || noise(0.2, 0.14, 'bandpass', 900, 2600, { p, a: 0.01 }); tone(0.16, 0.16, 'triangle', 190, 82, { p, g: 'gun' }); play('swish', { p, v: 0.14, r: 1.3, at: 0.03, g: 'gun' }); },
  draw() { play('creak', { v: 0.2, r: 0.85, g: 'own', w: 0.05 }) || noise(0.06, 0.5, 'bandpass', 300, 700, { a: 0.2 }); play('leather', { v: 0.1, at: 0.12, g: 'own', w: 0 }); },
  arrow(p = 0) { play('arrow', { p, v: 0.62, g: 'hit', reach: 11 }) || sfx.thud(p); },
  swing(heavy, id, p = 0) { const thin = BLADES.includes(id); play(thin ? 'swish' : 'swing', { p, v: heavy ? 0.42 : thin ? 0.24 : 0.3, r: heavy ? 0.72 : thin ? 1.12 : 1, g: 'own', w: 0.06 }) || noise(heavy ? 0.6 : 0.45, heavy ? 0.24 : 0.15, 'bandpass', heavy ? 320 : 700, heavy ? 900 : 1900, { p, a: 0.04 }); if (heavy) noise(0.14, 0.26, 'bandpass', 180, 420, { p, a: 0.08, g: 'own' }); },
  whoosh() { play('swing', { v: 0.24, r: 0.85, g: 'own', w: 0.05 }) || noise(0.5, 0.2, 'bandpass', 500, 1500, { a: 0.05 }); play('cloth', { v: 0.16, g: 'own', w: 0 }); },
  slice(p = 0, id) { const o = { p, g: 'hit', reach: 9 }, big = id === 'axe'; (id === 'knife' || !id ? play('stab', { ...o, v: 0.5, r: 1.05 }) : play('chop', { ...o, v: 0.55, r: big ? 0.78 : 1 }) && play('stab', { ...o, v: 0.25, r: 1.1, at: 0.015 })) || noise(0.35, 0.12, 'bandpass', 3400, 900, o); play('gore', { ...o, v: big ? 0.5 : 0.36, at: 0.02 }) || noise(0.3, 0.09, 'lowpass', 1400, 250, o); if (big) { play('bone', { ...o, v: 0.36, at: 0.01 }); tone(0.4, 0.12, 'sine', 120, 48, o); } },
  smash(p = 0, id) { const o = { p, g: 'hit', reach: 10 }, big = id === 'sledge' || id === 'car'; play('punch', { ...o, v: big ? 0.75 : 0.6, r: big ? 0.72 : 0.92 }) || noise(0.55, 0.13, 'lowpass', 1300, 120, o); tone(big ? 0.6 : 0.36, big ? 0.16 : 0.1, 'sine', big ? 100 : 125, 45, o); play(big ? 'bone' : 'skull', { ...o, v: 0.34, at: 0.006 }); if (big || Math.random() < 0.4) play('gore', { ...o, v: 0.28, at: 0.03 }); if (id === 'car') play('drum', { ...o, v: 0.3, r: 0.7, lp: 1400 }); else if (WOODEN.includes(id)) play('wood', { ...o, v: 0.2, r: 1.5, hp: 250 }); else if (id && !big) play('tink', { ...o, v: id === 'pan' ? 0.24 : 0.12, r: id === 'pan' ? 0.8 : 1.1 }); },
  hit(p = 0) { const o = { p, g: 'hit', reach: 10 }; play('punch', { ...o, v: 0.6, r: 1.2 }) || noise(1, 0.09, 'lowpass', 1500, 250, o); play('gore', { ...o, v: 0.34, r: 1.25, len: 0.2 }); noise(0.12, 0.04, 'bandpass', 2600, 900, o); },
  head(p = 0) { const o = { p, g: 'hit', reach: 12 }; play('skull', { ...o, v: 0.55, r: 0.95 }) || noise(0.5, 0.13, 'lowpass', 2600, 180, o); play('bone', { ...o, v: 0.3, r: 1.15 }); play('gore', { ...o, v: 0.42, r: 1.1, at: 0.015 }); tone(0.3, 0.09, 'triangle', 240, 80, o); },
  chip(p = 0) { const o = { p, g: 'hit', reach: 9 }; noise(0.6, 0.06, 'bandpass', 3200, 1300, { ...o, q: 0.7 }); noise(0.4, 0.14, 'lowpass', 1300, 300, { ...o, at: 0.01 }); play('debris', { ...o, v: 0.09, r: 1.5, len: 0.35, at: 0.04, g: 'casing' }); }, // a round into masonry

  thud(p = 0, v = 0.6, prop) { const o = { p, g: prop ? 'metal' : 'hit', reach: 9 }, m = prop?.m || 0; if (!prop) { play('punch', { ...o, v: v * 0.6, r: 0.8, lp: 1500 }) || (noise(v * 1.4, 0.09, 'lowpass', 1100, 200, o), tone(v * 0.4, 0.09, 'sine', 140, 60, o)); play('wood', { ...o, v: v * 0.4 }); return; } if (prop.soft) { play('bag', { ...o, v: v * 0.6, r: m > 4 ? 0.85 : 1 }) || noise(v * 1.2, 0.11, 'lowpass', 900, 200, o); if (m > 4) play('fall', { ...o, v: v * 0.3, r: 1.2 }); return; } if (prop.round) { play('punch', { ...o, v: v * 0.6, r: 0.6, lp: 1200 }) || tone(v * 0.3, 0.09, 'sine', 150, 70, o); return; } play('wood', { ...o, v: v * (m > 15 ? 0.7 : 0.45), r: m > 15 ? 0.8 : m > 5 ? 1 : 1.55 }) || (noise(v * 1.1, 0.08, 'lowpass', 1400, 250, o), tone(v * 0.25, 0.08, 'triangle', m > 15 ? 150 : 260, 90, o)); if (m > 15) play('plank', { ...o, v: v * 0.3, r: 0.8 }); },
  clang(v = 0.7, p = 0, prop) { if (typeof v === 'object') [v, p] = [0.7, v]; const o = { p, g: 'metal', reach: 10, w: 0.25 }, m = prop?.m || 0; if (prop?.round && m > 20) { play('drum', { ...o, v: v * 0.75, r: 0.85 }) || tone(0.2 * v, 0.5, 'triangle', 212, 205, o); if (v > 0.4) play('clang', { ...o, v: v * 0.22, r: 0.7 }); return; } if (!play('clang', { ...o, v: v * 0.5, r: m > 20 ? 0.7 : 1 })) { noise(0.35 * v, 0.12, 'bandpass', 1700, 700, o); for (const [f, l] of [[349, 0.38], [561, 0.26], [887, 0.16]]) tone(0.14 * v, l, 'triangle', f * R(0.94, 1.06), f, o); } play('tink', { ...o, v: v * 0.25 }); if (m && v > 0.45) play('debris', { ...o, v: v * 0.25, len: 0.8 }); },
  ricochet(p = 0) { sfx.clang(0.8, p); tone(0.07, 0.35, 'sine', R(2600, 3600), R(900, 1300), { p, a: 0.004, g: 'metal', w: 0.4 }); },
  land(p = 0, id) { play(['glowstick', 'firecracker', 'flare'].includes(id) ? 'casing' : 'tink', { p, v: 0.26, r: 0.75, g: 'metal', reach: 8 }) || sfx.thud(p); play('casing', { p, v: 0.1, r: 0.6, at: 0.16, g: 'metal', reach: 8 }); },
  panel(p = 0) { play('drum', { p, v: 0.4, r: R(0.75, 1), lp: 1500, g: 'hit' }) || sfx.thud(p); play('punch', { p, v: 0.3, r: 0.8, g: 'hit' }); play('tink', { p, v: 0.07, r: 0.7, g: 'hit' }); },
  wood(p) { if (!placed(p)) { [0, 0.2, 0.41].forEach((at, i) => play('plank', { v: 0.32 + i * 0.05, at, r: 1.1, g: 'own' }) || noise(0.8, 0.09, 'bandpass', 700, 300, { at })); play('wood', { v: 0.18, at: 0.02, g: 'own' }); return; } play('door', { p, v: 0.62, g: 'hit', reach: 13 }) || (noise(1, 0.1, 'bandpass', 700, 300, { p }), tone(0.45, 0.09, 'triangle', 190, 90, { p })); play('plank', { p, v: 0.24, r: 0.8, g: 'hit' }); },
  splinter(p = 0) { play('splinter', { p, v: 0.75, g: 'hit', reach: 13 }) || noise(0.5, 0.2, 'bandpass', 1500, 400, { p }); play('plank', { p, v: 0.5, r: 0.85, at: 0.02, g: 'hit' }); play('wood', { p, v: 0.3, at: 0.28, r: 1.2, g: 'hit' }); tone(0.3, 0.12, 'sine', 130, 55, { p, g: 'hit' }); },
  crack(p) { if (placed(p)) { play('smg', { p, v: 0.3, r: 1.7, len: 0.14, g: 'gun', reach: 18, w: 0.35 }) || noise(0.4, 0.05, 'highpass', 1800, 900, { p }); return; } play('bone', { v: 0.55, r: 0.9, g: 'own' }) || noise(0.45, 0.05, 'highpass', 1800, 900); play('splinter', { v: 0.3, r: 1.2, len: 0.25, g: 'own' }); }, // a firecracker where it is, or something of yours snapping
  glass(p = 0) { const o = { p, g: 'glass', reach: 14, w: 0.25 }; if (play('glass', { ...o, v: 0.6 })) { play('glass', { ...o, v: 0.22, r: 1.35, at: R(0.09, 0.16) }); return; } noise(0.35, 0.2, 'highpass', 3500, 2200, o); for (let i = 0; i < 4; i++) tone(0.08, 0.12, 'triangle', R(2200, 4800), 1800, { ...o, at: i * 0.03 }); },

  boom(v = 1, p = 0) {
    const o = { p, g: 'boom', reach: 42, w: 0.45 }, d = placed(p) ? p.d : 8; play('bigboom', { ...o, v: v * 1.15 }) || noise(v, 0.9, 'lowpass', 2600, 60, o); play('boom', { ...o, v: v * 0.7, r: 0.9 }); play('bigshot', { ...o, v: v * 0.5, r: 0.75 }); noise(v * 0.5, 0.07, 'highpass', 2400, 1500, { ...o, a: 0.0005 }); tone(v * 1.15, 1, 'sine', 88, 24, o); tone(v * 0.5, 0.25, 'triangle', 170, 45, o);
    play('tail', { ...o, v: v * 0.7, r: 0.62, a: 0.12, lp: 1900, w: 0 }); play('debris', { p, g: 'metal', v: v * 0.4, at: R(0.4, 0.6), reach: 16 }); play('glass', { p, g: 'glass', v: v * 0.2, r: 0.9, at: R(0.5, 0.9), reach: 14 }); if (d < 9 && v > 0.4) { deafen(v * (1 - d / 10)); tone(0.03 * v, 2, 'sine', 3900, 3850, { a: 0.1, w: 0, g: 'ui' }); }
  },
  burst(p = 0) { const o = { p, g: 'boom', reach: 16, w: 0.2 }; play('gore', { ...o, v: 0.9, r: 0.62 }) || noise(0.6, 0.4, 'lowpass', 1400, 90, o); play('gore', { ...o, v: 0.6, r: 0.85, at: 0.06 }); play('boom', { ...o, v: 0.4, r: 1.2, lp: 900, len: 0.7 }); play('fall', { ...o, v: 0.4, r: 0.8 }); tone(0.6, 0.35, 'sine', 95, 32, o); noise(0.22, 0.9, 'bandpass', 1900, 700, { ...o, a: 0.05, at: 0.05 }); }, // a bloater going up
  fire(p) { if (!placed(p)) { play('match', { v: 0.26, g: 'own', w: 0 }); play('burn', { v: 0.4, len: 1.6, a: 0.2, rel: 0.7, g: 'own', w: 0 }) || noise(0.3, 0.8, 'lowpass', 1800, 300, { a: 0.03 }); return; } const o = { p, g: 'boom', reach: 16 }; play('ignite', { ...o, v: 0.7 }) || noise(0.6, 0.8, 'lowpass', 1800, 300, { ...o, a: 0.03 }); noise(0.4, 0.7, 'bandpass', 420, 1300, { ...o, a: 0.07 }); tone(0.45, 0.5, 'sine', 80, 36, { ...o, a: 0.03 }); play('burn', { ...o, v: 0.6, len: 2, a: 0.15, rel: 1.2 }); }, // cooking, or something going up in flames
  strike() { play('match', { v: 0.34, g: 'own', w: 0.05 }) || noise(0.22, 0.35, 'highpass', 3000, 5200, { a: 0.02 }); },
  beep(p = 0) { tone(0.26, 0.09, 'square', 1960, 1960, { p, lp: 5200, g: 'ui', reach: 9 }); tone(0.1, 0.07, 'sine', 3920, 3920, { p, g: 'ui', reach: 9 }); },
  spray() { if (!ac) return; spraying = 0.24; if (!clips.spray) noise(0.2, 0.3, 'highpass', 1800, 3800, { a: 0.04, g: 'own' }); },

  growl(vol = 0.16, p = 0, type) {
    if (!ac) return; const kind = type === true ? 'brute' : type || 'walker', [n, r] = kind === 'runner' && Math.random() < 0.35 ? ['groan', 1.18] : VOICE[kind] || VOICE.walker, k = pitch(p), v = placed(p) ? 0.42 : lim(vol * 2.4, 0.05, 0.6), o = { p, g: 'vox', reach: 9, w: 0.2, vary: 0.05 };
    if (!play(n, { ...o, v: kind === 'brute' ? v * 1.5 : v, r: r * k, lp: kind === 'riot' ? 1600 : 0 })) snarl(v * 1.5, kind === 'brute' ? 48 : 78, o); if (kind === 'brute') play('growl', { ...o, v: v * 0.7, r: 0.7 * k }); if (kind === 'bloater') play('gore', { ...o, v: v * 0.6, r: 0.55, at: R(0.2, 0.7), lp: 1500 });
  },
  attack(p = 0, type) { if (!every('attack', 0.08)) return; const o = { p, g: 'vox', reach: 9, w: 0.18, vary: 0.05 }, r = (HOWL[type] || 1) * pitch(p); play(type === 'brute' ? 'brute' : 'attack', { ...o, v: type === 'brute' ? 0.8 : 0.5, r: type === 'brute' ? 1.3 : r, lp: type === 'riot' ? 1800 : 0 }) || snarl(0.9, 105, o); if (type === 'brute') play('attack', { ...o, v: 0.5, r }); play('swing', { p, v: 0.14, r: 0.9, at: 0.18, g: 'hit', reach: 5 }); },
  die(p = 0, type, silent) { if (!ac) return; const big = type === 'brute', o = { p, reach: 9, w: 0.16 }; if (!silent) play(big ? 'brute' : Math.random() < 0.72 ? 'die' : 'groan', { ...o, g: 'vox', v: big ? 0.8 : 0.42, r: (big ? 0.85 : HOWL[type] || 1) * pitch(p), len: big ? 1.7 : 1.2, rel: 0.4 }) || snarl(0.7, 70, o); play('fall', { ...o, g: 'hit', v: big ? 0.8 : 0.42, r: big ? 0.65 : 1, at: R(0.3, 0.42) }); if (big) tone(0.6, 0.3, 'sine', 70, 30, { ...o, at: 0.38, g: 'hit', reach: 14 }); },
  scream(p = 0) { const o = { p, g: 'boom', reach: 26, w: 0.45 }; if (!play('scream', { ...o, v: 0.85, r: 1.05 })) for (const f of [680, 715]) tone(0.3, 1.3, 'sawtooth', f, f * 1.7, { ...o, a: 0.1 }); play('scream', { ...o, v: 0.35, r: 1.4, at: 0.04, hp: 500 }); },
  hurt(how) { play(how === 'fall' ? 'fall' : 'punch', { v: how === 'fire' || how === 'gas' ? 0.12 : 0.5, r: 0.85, g: 'own', w: 0.05 }) || noise(0.4, 0.12, 'lowpass', 900, 200, { g: 'own' }); if (how === 'bite' || !how) play('gore', { v: 0.2, r: 1.1, g: 'own', w: 0 }); if (how === 'fire') noise(0.12, 0.3, 'highpass', 2600, 4200, { a: 0.03, g: 'own' }); if (every('grunt', 0.55)) play('hurt', { v: 0.36, g: 'own', w: 0.1, vary: 0.08 }) || tone(0.3, 0.22, 'sawtooth', 210, 105, { lp: 1200, g: 'own' }); },
  death() { if (!ac) return; queue = []; play('hurt', { v: 0.5, r: 0.8, g: 'own' }); play('die', { v: 0.45, r: 0.95, at: 0.25, g: 'own' }) || snarl(0.9, 60, { g: 'own' }); play('fall', { v: 0.6, r: 0.85, at: 0.5, g: 'own' }); tone(0.42, 1.4, 'sine', 62, 28, { at: 0.55, g: 'boom' }); chord(0.4, 4.2, [55, 65.4, 77.8, 82.4], 900, 90, { a: 0.7, at: 0.5 }); deafen(0.95); },
  heart() { play('heart', { v: 0.52, r: 0.95, vary: 0.02, g: 'ui', w: 0 }); for (const [v, at] of [[0.34, 0], [0.24, 0.2]]) tone(v, 0.13, 'sine', 62, 42, { at, g: 'ui', w: 0 }); },

  step(v = 1, on = 'hard', p) {
    if (!ac) return; if (v >= 3) { play('fall', { v: 0.6, r: 0.95, g: 'own', w: 0.12 }) || noise(0.4, 0.12, 'lowpass', 900, 160); play('step_big', { v: 0.6, g: 'own' }); if (on === 'street') play('step_wet', { v: 0.3, g: 'own' }); play('hurt', { v: 0.16, g: 'own', w: 0 }); return; } // a landing
    const run = v > 1.3, soft = v < 0.6, o = { p: p ?? (foot = -foot) * 0.06, g: 'step', reach: 6, w: 0.12, vary: 0.14 }, k = v ** 1.15 * 0.2;
    play({ street: 'step_hard', hard: 'step_hard', wood: 'step_wood', tile: 'step_tile' }[on] || 'step_dirt', { ...o, v: k * (on === 'wood' ? 0.95 : on === 'dirt' ? 0.8 : on === 'carpet' ? 0.75 : 1), r: run ? 1.07 : soft ? 0.88 : 1, lp: on === 'carpet' ? 900 : soft ? 1600 : run ? 9000 : 6000 }) || noise(0.55 * v, 0.07, 'lowpass', on === 'wood' ? 700 : 1500, 260, o);
    if (on === 'street' || on === 'dirt') play('step_wet', { ...o, v: k * R(0.12, 0.34), r: run ? 1.2 : 1.05, lp: soft ? 2500 : 0 }); if (run && Math.random() < 0.5) play('leather', { ...o, v: 0.06, w: 0 }); if (on === 'wood' && Math.random() < 0.07) play('creak', { ...o, v: 0.07, r: 0.8 });
  },
  stomp(p, big) { play(big ? 'step_big' : 'step_dirt', { p, v: big ? 0.5 : 0.09, r: big ? 0.72 : 0.85, lp: big ? 1500 : 1300, g: 'step', reach: big ? 12 : 4 }); if (big) tone(0.3, 0.16, 'sine', 62, 34, { p, g: 'step', reach: 12 }); }, // zombies nearby

  crash(v = 1, p = 0) { const o = { p, g: 'boom', reach: 18, w: 0.3 }; (v > 0.6 ? play('crash', { ...o, v: v * 0.85 }) : play('crunch', { ...o, v: 0.3 + v * 0.5 })) || (noise(0.8 * v, 0.35, 'lowpass', 2800, 120, o), noise(0.3 * v, 0.3, 'highpass', 2600, 1800, { ...o, at: 0.04 })); play('crunch', { ...o, v: v * 0.45, r: 0.85, at: 0.03 }); tone(0.8 * v, 0.24, 'sine', 95, 34, o); if (v > 0.5) play('glass', { p, g: 'glass', v: v * 0.35, at: 0.08 }); if (v > 0.45) play('debris', { p, g: 'metal', v: v * 0.3, at: 0.35, len: 1.2 }); },
  horn(p = 0, small) { const o = { p, g: 'own', reach: 26, w: 0.35 }, k = small ? 1.38 : 1; play('horn', { ...o, v: small ? 0.5 : 0.8, r: k, vary: 0 }); for (const f of [307 * k, 368 * k]) for (const c of [0.996, 1.004]) tone(clips.horn ? 0.08 : 0.16, 0.6, 'sawtooth', f * c, f * c, { ...o, a: 0.02, lp: 2600 }); },
  cardoor(p = 0) { play('cardoor', { p, v: 0.45, g: 'own', w: 0.12 }) || (noise(1.2, 0.14, 'lowpass', 900, 120, { p, g: 'own' }), tone(0.4, 0.12, 'sine', 120, 55, { p, g: 'own' })); },
  starter(ok, small) { if (!ac) return; const n = ok ? 1 : 3, k = small ? 1.4 : 1; for (let i = 0; i < n; i++) play('starter', { v: 0.42 - i * 0.05, r: (1.05 - i * 0.12) * k, at: 0.12 + i * 0.75, g: 'own', w: 0.05, vary: 0.04 }) || [0, 1, 2, 3].forEach(j => tone(0.4, 0.09, 'sawtooth', 75 * k, 95 * k, { at: i * 0.6 + j * 0.12, lp: 900, g: 'own' })); if (ok) { crank = ac.currentTime + 0.7; play('startup', { v: 0.42, r: k, at: 0.4, len: 1.7, rel: 0.9, g: 'own', w: 0.05 }); } },
  refuel() { play('cork', { v: 0.24, r: 0.8, g: 'own' }); [0.15, 0.7, 1.25].forEach(at => play('pour', { v: 0.32, r: 0.72, at, a: 0.08, g: 'own' }) || tone(0.12, 0.09, 'sine', 260, 420, { at })); play('latch', { v: 0.2, r: 1.2, at: 1.95, len: 0.2, g: 'own' }); },

  click(at = 0) { play('dry', { v: 0.13, r: 1.35, at, g: 'ui', w: 0.05 }) || noise(0.4, 0.04, 'bandpass', 2600, 1700, { at }); play('leather', { v: 0.08, at, g: 'ui', w: 0 }); },
  loot() { play('bag', { v: 0.26, g: 'ui', w: 0 }); [[523, 0], [784, 0.07]].forEach(([f, at]) => { tone(0.034, 0.22, 'sine', f, f, { at, a: 0.004, g: 'ui', w: 0.1 }); tone(0.012, 0.14, 'sine', f * 2, f * 2, { at, a: 0.002, g: 'ui', w: 0.1 }); }); },
  cloth() { play('cloth', { v: 0.24, g: 'ui', w: 0.05, hp: 200 }) || noise(0.13, 0.25, 'bandpass', 1300, 2200, { a: 0.08 }); }, zip() { play('zip', { v: 0.24, g: 'ui', w: 0 }) || noise(0.1, 0.22, 'bandpass', 1800, 4200, { a: 0.03 }); play('bag', { v: 0.16, at: 0.05, g: 'ui', w: 0 }); },
  eat(id) { const tin = ['beans', 'tomatoes', 'sardines', 'oldcan'].includes(id); if (tin) play('can', { v: 0.3, g: 'own', w: 0.05 }); for (let i = 0; i < 4; i++) play('chew', { v: 0.32, at: (tin ? 0.3 : 0.05) + i * R(0.2, 0.25), g: 'own', w: 0 }) || noise(0.16, 0.07, 'bandpass', R(1500, 2300), 700, { a: 0.005, at: i * 0.16 }); gulp((tin ? 0.3 : 0.05) + 0.95); },
  drink(id) { const tin = ['soda', 'energy'].includes(id); play(tin ? 'can' : 'cork', { v: tin ? 0.36 : 0.2, g: 'own', w: 0.05 }); if (tin) noise(0.05, 0.5, 'highpass', 4200, 6500, { a: 0.02, at: 0.12, g: 'own' }); [0.32, 0.55, 0.79].forEach(gulp); },
  heal(id) { // the sound of each treatment
    const at = (n, l) => l.forEach(([at, v, r = 1]) => play(n, { v, r, at, g: 'own', w: 0.04 }) || noise(0.1, 0.2, 'bandpass', 1500, 3200, { a: 0.03, at })); if (['bandage', 'rag', 'splint', 'medkit'].includes(id)) { if (id === 'medkit') at('zip', [[0, 0.24]]); if (id === 'splint') at('wood', [[0.05, 0.22, 1.4], [0.5, 0.18, 1.5]]); at('rip', [[0.25, 0.26]]); at('cloth', [[0.5, 0.2, 1.2], [0.8, 0.24], [1.1, 0.2, 1.1]]); return; }
    if (['painkillers', 'antibiotics', 'vitamins'].includes(id)) { for (let i = 0; i < 9; i++) noise(R(0.04, 0.1), 0.018, 'bandpass', R(2400, 4200), 2000, { at: R(0, 0.34), g: 'own', w: 0, q: 3 }); at('cork', [[0.36, 0.14, 1.5]]); gulp(0.75); return; } if (id === 'adrenaline') { at('dry', [[0.05, 0.16, 1.5]]); at('stab', [[0.25, 0.14, 1.5]]); noise(0.07, 0.22, 'highpass', 3000, 5200, { at: 0.3, a: 0.05, g: 'own' }); return; } at('cork', [[0, 0.24]]); at('pour', [[0.2, 0.16, 1.5]]); at('cloth', [[0.5, 0.18]]);
  },
  work(what = '') { // called every frame while E is held
    if (/^hotwire/i.test(what)) { if (!every('work', R(0.35, 0.6))) return; if (Math.random() < 0.55) { play('tink', { v: 0.1, r: 1.6, g: 'own' }); play('leather', { v: 0.12, g: 'own', w: 0 }); } else { noise(0.14, 0.05, 'highpass', 3400, 2200, { g: 'own' }); noise(0.09, 0.03, 'highpass', 4400, 2600, { at: 0.07, g: 'own' }); if (Math.random() < 0.5) play('starter', { v: 0.2, r: 0.85, len: 0.3, at: 0.05, g: 'own' }); } return; }
    if (/^(pry|force)/i.test(what)) { if (!every('work', 0.5)) return; play('creak', { v: 0.3, r: 0.6, g: 'own' }) || noise(0.4, 0.2, 'bandpass', 500, 900, { a: 0.05, g: 'own' }); play(Math.random() < 0.5 ? 'crunch' : 'tink', { v: 0.16, r: 0.9, len: 0.35, g: 'own' }); return; } if (/^board/i.test(what)) { if (every('work', 0.26)) play('plank', { v: 0.24, r: 1.15, g: 'own' }) || noise(0.7, 0.07, 'bandpass', 800, 300, { g: 'own' }); return; } if (/^revive/i.test(what)) { if (every('work', 0.55)) play(any(['cloth', 'rip', 'leather', 'cloth']), { v: 0.24, g: 'own', w: 0 }) || noise(0.13, 0.25, 'bandpass', 1300, 2200, { a: 0.08, g: 'own' }); return; }
    if (/search|open|crate|trunk/i.test(what) && every('work', 0.42)) play('search', { v: 0.28, g: 'own', w: 0.05 }) || noise(0.1, 0.14, 'bandpass', 1500, 900, { a: 0.02 });
  },

  siren() { // night falls
    if (!ac) return; const p = { pan: -0.35, d: 32, in: false, wall: here.in, valueOf: () => 0 }; play('siren', { p, v: 0.85, reach: 30, g: 'music', vary: 0, w: 0.3 }) || [0, 2.4].forEach(at => { tone(0.12, 1.5, 'sawtooth', 220, 440, { at, a: 0.6, lp: 1500 }); tone(0.12, 1.1, 'sawtooth', 440, 215, { at: at + 1.3, a: 0.05, lp: 1500 }); });
    tone(0.4, 1.6, 'sine', 58, 26, { g: 'boom', w: 0.2 }); play('bigboom', { v: 0.2, r: 0.6, lp: 300, g: 'boom' }); chord(0.6, 6, [36.7, 73.4, 77.8, 110, 155.6], 140, 1100, { a: 1.6 }); chord(0.35, 5, [146.8, 155.6, 220], 300, 1800, { a: 3, at: 1, type: 'triangle' }); play('horde', { v: 0.32, len: 6, a: 2, rel: 2.5, at: 1.5, lp: 900, g: 'music' });
  },
  dawn() { if (!ac) return; [[130.8, 0], [196, 0.12], [261.6, 0.3], [329.6, 0.5], [392, 0.75], [493.9, 1.05]].forEach(([f, at]) => chord(0.105, 3.6, [f], 500, 1700, { at, a: 0.7 })); tone(0.03, 1.6, 'sine', 1046, 1046, { at: 1.3, a: 0.01, g: 'music', w: 0.6 }); play('birds', { v: 0.3, at: 0.8, a: 1.5, p: 0.3, g: 'music', lp: here.in ? 1500 : 0, w: 0.2 }); },
  called() { if (!ac) return; radio(0, 0.16); [[1180, 0.2], [1480, 0.34]].forEach(([f, at]) => tone(0.09, 0.11, 'square', f, f, { at, lp: 3000, hp: 700, g: 'ui', w: 0 })); radio(0.5, 1.1); radio(1.75, 0.12); later(1.6, () => { const p = { pan: R(-0.7, 0.7), d: 34, in: false, wall: here.in }; play('scream', { p, v: 1, r: 0.8, reach: 32, w: 0.6, g: 'music' }); play('horde', { v: 0.5, len: 5.5, a: 1.2, rel: 2.5, lp: 1200, g: 'music' }); }); chord(0.5, 4.5, [55, 82.4, 110, 116.5], 200, 1300, { at: 1.2, a: 1.4 }); },
  landed() { if (!ac) return; const p = { pan: 0.3, d: 14, in: false, wall: here.in }; play('flare', { p, v: 0.75, reach: 30, g: 'music', w: 0.5 }); play('heli', { p, v: 0.7, len: 7, a: 2.5, rel: 3, reach: 30, g: 'music' }); [[196, 0.1], [293.7, 0.35], [392, 0.6]].forEach(([f, at]) => chord(0.24, 3, [f, f / 2], 700, 2200, { at, a: 0.12 })); radio(0.4, 0.5); },
  won() { if (!ac) return; [[0, [87.3, 174.6, 220, 261.6]], [1.3, [98, 196, 246.9, 293.7]], [2.6, [130.8, 261.6, 329.6, 392, 523.3]]].forEach(([at, n], i) => chord(0.5, i > 1 ? 5.5 : 2, n, 600, 2800, { at, a: 0.18 })); [[2.6, 1046.5], [2.85, 1318.5], [3.1, 1568]].forEach(([at, f]) => tone(0.05, 1.8, 'sine', f, f, { at, a: 0.01, g: 'music', w: 0.6 })); play('heli', { v: 0.42, len: 7.5, a: 1, rel: 4, g: 'music', lp: 5000 }); },
};
const gulp = at => { tone(0.2, 0.1, 'sine', 170, 390, { at, a: 0.02, g: 'own', w: 0 }); noise(0.06, 0.09, 'lowpass', 900, 300, { at, a: 0.02, g: 'own', w: 0 }); }, radio = (at, len) => { noise(0.16, len, 'bandpass', 1700, 1900, { at, a: 0.006, g: 'ui', w: 0, hp: 600 }); noise(0.2, 0.03, 'bandpass', 2600, 1800, { at: at + len * 0.6, g: 'ui', w: 0 }); };
function snarl(v, f, o) { if (!ac) return; const d = R(0.5, 1.2); voice(t => { const s = new OscillatorNode(ac, { type: 'sawtooth', frequency: f * 1.2 }), l = new OscillatorNode(ac, { frequency: R(23, 37) }); s.frequency.linearRampToValueAtTime(f * 0.8, t + d); chain(l, new GainNode(ac, { gain: 20 }), s.frequency); s.start(t); l.start(t); l.stop(t + d + 0.3); return [s]; }, { a: 0.12, ...o, v }, d, { type: 'bandpass', f0: 420, f1: 330, q: 3 }); } // stand-in for every zombie voice

// ---------- loops ----------
// A loop that runs while something asks for it. src: a clip name, or a function that makes the source. o: r rate, lp, pan, k seconds to follow
let spraying = 0;
function bed(id, src, v, o = {}) {
  const t = ac.currentTime, k = o.k || 0.2; let b = beds.get(id); if (!b) {
    if (v < 0.0005) return; const c = typeof src === 'string' && clips[src]?.[0]; if (typeof src === 'string' && !c) return; const s = c ? new AudioBufferSourceNode(ac, { buffer: c.b, loop: true, playbackRate: o.r || 1 }) : src(), f = new BiquadFilterNode(ac, { frequency: o.lp || 2e4, Q: 0.4 }), g = new GainNode(ac, { gain: 0 }), p = new StereoPannerNode(ac, { pan: o.pan || 0 });
    chain(s, f, g, p, ears); c ? s.start(t, R(0, c.len)) : s.start(); b = { s, f, g, p, idle: 0 }; beds.set(id, b);
  }
  const to = (n, param, x, tol) => { if (Math.abs(x - (b[n] ?? 1e9)) <= tol) return; b[n] = x; param ? param.setTargetAtTime(x, t, k) : b.s.tune(x, t, k); }, lp = lim(o.lp || 2e4, 80, 2e4), r = o.r || 1; // only on a change: some browsers keep every past event
  to('v', b.g.gain, v, v * 0.02); to('lp', b.f.frequency, lp, lp * 0.03); to('pan', b.p.pan, lim(o.pan || 0, -0.85, 0.85), 0.02); to('r', b.s.playbackRate, r, r * 0.004);
}
const bulk = (small, ram = small ? 0.5 : 1) => small ? (0.5 / ram) ** 0.6 : ram ** -0.55; // a minibus runs lower than a car
const wash = () => new AudioBufferSourceNode(ac, { buffer: hiss, loop: true }); // noise
const saws = (type, notes) => () => { const g = new GainNode(ac, { gain: 1 / notes.length }), l = notes.map(f => new OscillatorNode(ac, { type, frequency: f })); l.forEach(o => o.connect(g)); return { connect: n => g.connect(n), disconnect: () => g.disconnect(), start: () => l.forEach(o => o.start()), stop: () => l.forEach(o => { o.stop(); o.disconnect(); }), playbackRate: null, tune: (r, t, k) => l.forEach((o, i) => o.frequency.setTargetAtTime(notes[i] * r, t, k)) }; };

// Every frame. w: { P, W, pan, zs, fires, cars, reload }, for the sounds that follow the world.
let far = 14, scan = 0, crowd = 0, flames = [0, 0], other = null;
export function ambience(inside, night, w) {
  if (!ac) return; const t = ac.currentTime, dt = Math.min(0.25, t - tick); if (dt < 0.03) return; tick = t; clock += dt; const car = w?.P.car, cab = here.cab = !!car && !car.T.open, indoors = here.in = !!inside && !cab;
  if (w && !w.reload) queue = queue.filter(e => e.tag !== 'reload'); const due = queue.filter(e => e.t <= clock); if (due.length) { queue = queue.filter(e => e.t > clock); for (const e of due) e.f(); }
  const wet = clips.rain ? 1 : 0; bed('rain', 'rain', cab ? 0.05 : indoors ? 0.035 : 0.145, { lp: cab ? 900 : indoors ? 700 : 9000, k: 0.3 }); bed('roof', 'rain_in', cab ? 0.2 : indoors ? 0.13 : 0, { r: cab ? 1.15 : 1, lp: cab ? 3200 : 2200, k: 0.3 }); bed('rain~', wash, wet ? 0 : inside ? 0.02 : 0.034, { lp: inside ? 650 : 3800, k: 0.3 });
  bed('wind', 'wind', inside ? 0.035 : 0.085 + night * 0.04, { lp: inside ? 420 : 2e4, k: 0.4 }); bed('city', 'city', inside ? 0.03 : 0.09, { lp: inside ? 420 : 2e4, k: 0.4 }); bed('dread', saws('sawtooth', [41.2, 41.7, 61.9, 87.6]), night * 0.075, { lp: 190 + 60 * Math.sin(t * 0.21), k: 2 });
  if ((spraying -= dt) > 0 || beds.has('spray')) bed('spray', 'spray', spraying > 0 ? 0.42 : 0, { k: 0.05, r: 1.05 });
  if ((far -= dt) < 0) { // now and then, something a few streets away
    far = R(13, 36); const p = { pan: R(-0.8, 0.8), d: R(34, 55), in: false, wall: inside }, k = Math.random(), o = { p, g: 'far', w: 0.5, reach: 34 }; if (k < 0.42) play('thunder', { ...o, v: 1.1 }); else if (k < 0.72) { const n = R(2, 6) | 0; for (let i = 0; i < n; i++) later(i * R(0.32, 0.5), () => play('dog', { ...o, v: 0.55, vary: 0.05 })); } else if (night) play(Math.random() < 0.7 ? 'groan' : 'scream', { ...o, v: 0.9, r: 0.9 }); else if (k < 0.85) play('crash', { ...o, v: 0.5 });
  }
  if (w && (scan -= dt) < 0) { // what is near, four times a second
    scan = 0.25; const { P, zs, fires, cars } = w, by = (l, reach) => { let v = 0, pan = 0, best = 0; for (const [o, k] of l) { const d = Math.hypot(o.x - P.x, ((o.y ?? 0) - P.y) * 2, o.z - P.z); if (d > reach * 4) continue; const g = k / (1 + (d / reach) ** 2); v += g; if (g > best) { best = g; pan = +w.pan(o); } } return [v, pan]; };
    flames = by(fires().map(f => [f, f.size ?? (f.fire > 0 ? 1 : 0.9)]), 3.5); crowd = by(zs.filter(z => !z.dead && z.alert).map(z => [z, 1]), 9); other = cars.filter(c => c !== car && c.on && c.driver != null && !c.T.quiet).sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z))[0];
  }
  for (const [id, b] of beds) { if (b.v > 0.0005) b.idle = 0; else if ((b.idle += dt) > 2.5) { b.s.stop(); for (const n of [b.s, b.f, b.g, b.p]) n.disconnect(); beds.delete(id); } }
  if (!w) return; bed('fire', 'burn', Math.min(0.6, flames[0] * 0.5), { lp: 1200 + 9000 * Math.min(1, flames[0]), pan: flames[1] }); bed('crowd', 'horde', Math.min(0.3, Math.max(0, crowd[0] - 1.5) * 0.045), { lp: inside ? 700 : 1500 + crowd[0] * 300, pan: crowd[1] * 0.6, k: 0.8 });
  if (other || beds.has('other')) { const q = other && w.pan(other), s = other ? Math.abs(other.sp) / other.T.top : 0; bed('other', other?.T.open ? 'bike_run' : 'car_run', q ? (0.3 + s * 0.45) / (1 + (q.d / 9) ** 1.5) : 0, { r: (0.6 + s * 0.7) * bulk(other?.T.open, other?.T.ram), lp: q ? 300 + 5000 * Math.exp(-q.d / 16) : 300, pan: +q || 0 }); }
  for (const z of w.zs) { const n = Math.floor(z.phase / Math.PI); if (z.tread !== n && z.tread !== undefined && !z.dead && z.vis > 0.4) { const d = Math.hypot(z.x - w.P.x, z.z - w.P.z), big = z.type === 'brute'; if (d < (big ? 22 : 7)) sfx.stomp(w.pan(z), big); } z.tread = n; }
}

// Engine of the vehicle you are in. rev 0..1 (null: off), skid: sideways m/s, small: a bike, gas 0..1, ram: how heavy it is. Gears are made up from the speed.
const GEARS = [0, 0.16, 0.34, 0.58, 1]; let gear = 1, revAt = 0;
export function engine(rev, skid = 0, small = false, gas, ram) {
  if (!ac) return; const t = ac.currentTime; if (rev !== null && t - revAt < 0.03) return; revAt = t; const on = rev !== null && !(rev === 0 && skid > 0) && t > crank, kind = small ? 'bike' : 'car', not = small ? 'car' : 'bike', s = on ? lim((rev - (gas ?? 0) * 0.2) / 0.8, 0, 1) : 0, load = on ? gas ?? 0.5 : 0;
  while (gear < 4 && s > GEARS[gear]) gear++; while (gear > 1 && s < GEARS[gear - 1] * 0.85) gear--; const rpm = lim(0.24 + 0.72 * s / GEARS[gear] + load * (s < 0.05 ? 0.22 : 0.06), 0, 1), hi = mix(rpm, 0.28, 0.5), clip = clips[kind + '_run'] ? 1 : 0, k = 0.09, size = bulk(small, ram);
  bed(kind + '_idle', kind + '_idle', on ? 0.42 * (1 - hi) : 0, { r: (0.85 + rpm * 0.9) * size, lp: small ? 6000 : 2600, k }); bed(kind + '_run', kind + '_run', on ? hi * (small ? 0.2 + 0.2 * load + 0.12 * rpm : 0.36 + 0.34 * load + 0.16 * rpm) : 0, { r: ((small ? 0.62 : 0.5) + rpm * (small ? 0.95 : 0.8)) * size, lp: (small ? 1500 : 1100) + 2600 * load + 3000 * rpm, k }); for (const n of ['_idle', '_run']) if (beds.has(not + n)) bed(not + n, not + n, 0);
  bed('thrum', saws('triangle', [1, 0.5]), on ? (small ? 0.05 : 0.075) + 0.04 * load : 0, { r: ((small ? 55 : 34) + rpm * (small ? 130 : 78)) * size, lp: 260, k }); bed('eng~', saws('sawtooth', [1, 1.51]), on && !clip ? 0.09 + rpm * 0.09 : 0, { r: ((small ? 62 : 34) + rpm * (small ? 150 : 88)) * size, lp: 240 + rpm * 900, k });
  bed('road', wash, on ? s ** 1.6 * 0.05 : 0, { lp: 420 + s * 900, k }); bed('skid', clips.skid ? 'skid' : wash, rev === null ? 0 : lim((skid - 1.5) * 0.09, 0, 0.34) * (clips.skid ? 1 : 0.3), { r: 0.86 + Math.min(0.3, skid * 0.03), lp: 5200, k: 0.05 });
}
