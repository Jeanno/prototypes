// how long the doll takes to follow the Doll sliders, through the real worker and playback: node shape.mjs garments pose|motion slowdown
import { readFileSync } from 'fs'; import { meta, buf } from './lib.mjs'; import { Playback } from '../../src/playback.js';
const V = readFileSync(new URL('../../src/engine.js', import.meta.url), 'utf8').match(/\?v=(\w+)/)[0], src = f => import('../../src/' + f + V), { host } = await src('worker.js'), { Engine } = await src('engine.js'), { Body } = await src('body.js'), { Rig } = await src('pose.js'), { POSES } = await src('poses.js');
const [, , wear = 'circle', move = 'contrapposto', times = '1'] = process.argv, slow = +times, wait = ms => new Promise(f => setTimeout(f, ms)), now = () => performance.now();
// a slower processor: whatever the solver does takes that many times as long
let deep = 0; if (slow > 1) for (const k of ['tick', 'render', 'dress', 'alter', 'reshape']) { const f = Engine.prototype[k]; Engine.prototype[k] = function (...a) { if (deep) return f.apply(this, a); deep = 1; const t = now(), r = f.apply(this, a), end = now() + (now() - t) * (slow - 1); while (now() < end); deep = 0; return r; }; }
const B = new Body(meta, buf()), N = B.n * 3; B.shape({}); const rig = new Rig(B), motion = /walk|run|twirl|sway/.test(move) ? move : null;
const play = new Playback(m => take({ t: 'back', f: m.f })); let high = 0, laid = null, seen = -1, marks = 0, bad = 0, cuts = 0, gap = 0, last = now(), busy = true, pics = 0, rest = false;
const take = host(m => { m = { ...m }; if (m.t === 'layout') { laid = m; cuts++; } if (m.t === 'rest') rest = true; if (m.t !== 'frame') return; rest = false; const lay = laid?.v === m.v ? laid : null; if (lay) { laid = null; seen = m.v; } if (m.v !== seen) return take({ t: 'back', f: m.f }); play.push(m, lay); });
let was = now(); const draw = () => { // the page, 60 times a second
  const t = now(), m = play.next(t - was); was = t; if (!m) return; if (m.lay) marks = m.lay.g.reduce((s, q) => s + q.marks.length, 0);
  const f = m.f, from = f.length - marks * 9 - N * 2; let lo = 9, hi = -9; for (let i = 1; i < meta.bodyVerts * 3; i += 3) { const y = f[from + i]; if (y < lo) lo = y; if (y > hi) hi = y; } if (!(hi > lo)) bad++; high = hi - lo; busy = m.busy; pics++; gap = Math.max(gap, t - last); last = t; };
setInterval(draw, 16);
take({ t: 'init', meta, buf: buf() }); take({ t: 'set', shape: {}, items: wear.split(',').map(type => ({ type })), tuck: true, quality: 'normal', pose: rig.build(POSES[motion ? 'contrapposto' : move]), motion, wind: { w: [0, 0, 0], gust: .5 }, detail: !process.env.PLAIN, shoes: 'walk', pace: 1 });
const t1 = now(); while ((busy || motion && now() - t1 < 4000) && now() - t1 < 30000) await wait(50); let before = high;
const run = async (name, list) => { // moves a slider through the list, 15 steps a second, then lets go
  const t0 = last = now(), goal = list.at(-1), whole = B.shape({ legs: goal }).height, scale = motion ? 0 : 1; gap = pics = cuts = 0; let first = 0, off = 0;
  for (const legs of list) { take({ t: 'shape', shape: { sex: 0, weight: 0, muscle: 0, head: 1, legs } }); const e = now() + 66; while (now() < e) { await wait(3); if (!first && Math.abs(high - before) > .004) first = now() - t0; } }
  const let0 = now(), h0 = high; let hist = []; while (now() - let0 < 4000 * Math.max(1, slow / 2)) { await wait(5); hist.push([now(), high]); if (!first && Math.abs(high - before) > .004) first = now() - t0; } const end = hist.at(-1)[1], late = hist.filter(([, h]) => Math.abs(h - end) > .01).at(-1);
  console.log(`${wear} ${move} x${slow} ${name.padEnd(8)}: starts after ${first | 0} ms` + (scale ? `, on letting go ${(Math.abs(h0 - end) * 100).toFixed(1)} of ${(Math.abs(end - before) * 100).toFixed(1)} cm to go, there ${late ? late[0] - let0 | 0 : 0} ms later` : '') + `; longest freeze ${gap | 0} ms, ${cuts} cuts, bad ${bad}`); before = high;
};
await run('drag', Array.from({ length: 15 }, (_, i) => 1 + .25 * (i + 1) / 15)); await run('tap', [.9]);
const t2 = now(); if (!motion) { while (!(play.newest?.detail) && now() - t2 < 20000) await wait(50); await wait(1500); await run('tap again', [1.1]); } process.exit();
