// drags the Doll sliders across their range and back, then checks the clothes: node shapes.mjs garment+garment,... [pose or motion]
import { engine, stats } from './lib.mjs'; import { POSES, MOTIONS } from '../../src/poses.js';
const [, , list = 'circle+shirt,gown,jeans+tee,trousers+sweater+coat,hanfu,hoodie+joggers', pose = 'contrapposto'] = process.argv, ends = [{ legs: 1.3, weight: 1, sex: 0 }, { legs: .85, weight: -1, sex: 1, muscle: 1 }, { head: 1.35, legs: 1, weight: .3 }, {}], full = s => ({ sex: 0, weight: 0, muscle: 0, legs: 1, head: 1, ...s });
for (const o of list.split(',')) {
  const e = engine(), motion = MOTIONS[pose] ? pose : null; e.configure({ shape: full({}), items: o.split('+').map(type => ({ type })), tuck: true, quality: 'normal', pose: (e.rig || (e.setShape({}), e.rig)).build(POSES[motion ? 'contrapposto' : pose]), motion, detail: false, shoes: 'walk' });
  for (let i = 0; i < 600 && (e.phase === 'dress' || e.target); i++) e.tick(); for (let i = 0; i < 40; i++) e.tick(); const line = [], say = k => { const s = e.cloth.stats(); line.push(`${k}: stretch ${(s.p99 * 100).toFixed(0)}% inside ${(s.inside * 100).toFixed(1)}% crossed ${e.cloth.nHit}`); }; say('before'); let from = full({}), nan = 0;
  for (const [n, end] of ends.entries()) { const to = full(end); for (let i = 1; i <= 20; i++) { e.reshape(Object.fromEntries(Object.keys(to).map(k => [k, from[k] + (to[k] - from[k]) * i / 20]))); e.tick(); e.tick(); } say('drag ' + (n + 1)); from = to; for (let i = 0; i < 90; i++) e.tick(); say('cut ' + (n + 1)); nan += e.cloth.x.some(x => !Number.isFinite(x)) || e.stale; }
  e.reshape(full({ legs: 1.3, sex: 1, weight: 1 })); for (let i = 0; i < 100; i++) e.tick(); say('jump'); console.log(`${o} ${pose}, bad ${nan}\n   ` + line.join('\n   '));
}
