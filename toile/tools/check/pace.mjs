// how finely the clothes are cut as the computer gets busier and quieter, on a pretend clock: node pace.mjs garments ms-per-10,000-points "seconds:load ..."
import { readFileSync } from 'fs'; import { meta, buf } from './lib.mjs'; import { host } from '../../src/worker.js';
const [,, set = 'dress', per = '12', plan = '6:3 40:1'] = process.argv; let clock = 0, load = 1, E = null, cuts = []; Object.defineProperty(globalThis, 'performance', { value: { now: () => clock } });
const later = globalThis.setTimeout; globalThis.setTimeout = (f, ms = 0) => { clock += ms > 4 ? ms : 0; return later(f, 0); };
const v = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').match(/\?v=\w+/)[0], same = (await import('../../src/engine.js' + v)).Engine, tick = same.prototype.tick;
same.prototype.tick = function () { E = this; const r = tick.call(this); clock += (4 + this.cloth.n / 1e4 * per * (this.span > 1 ? 1.3 : 1)) * load; return r; };
const take = host(m => { if (m.t === 'frame') later(() => take({ t: 'back', f: m.f }), 0); }); take({ t: 'init', meta, buf: buf() });
take({ t: 'set', shape: {}, items: set.split('+').map(type => ({ type })), tuck: false, quality: 'normal', pose: { q: {}, offset: [0, 0, 0], curlL: .2, curlR: .2 }, motion: 'walk', wind: { w: [0, 0, 0], gust: .5 }, detail: true, shoes: 'walk', pace: 1 });
const steps = plan.split(' ').map(p => p.split(':').map(Number)); let k = 0, end = steps[0][0] * 1000, was = 0; load = steps[0][1];
const look = () => { if (E && E.scale !== was) { was = E.scale; cuts.push(`${(clock / 1000).toFixed(1)}s ${was.toFixed(2)}`); } if (clock > end) { if (++k >= steps.length) { console.log(set, plan, '| scale', cuts.join(', '), '| points', E.cloth.n); process.exit(); } load = steps[k][1]; end += steps[k][0] * 1000; } later(look, 0); }; look();
