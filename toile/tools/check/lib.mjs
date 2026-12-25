// the solver in node, without a page
import { readFileSync } from 'fs'; import { Engine } from '../../src/engine.js';
const D = new URL('../../data/', import.meta.url), bin = readFileSync(new URL('body.bin', D));
export const meta = JSON.parse(readFileSync(new URL('body.json', D))), buf = () => bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length);
/** TWICE=1 runs with the longer steps a slow outfit gets on the page. */
export const engine = () => { const e = new Engine(meta, buf()); e.twice = !!process.env.TWICE; return e; };
export const stats = s => `mean ${(s.mean * 100).toFixed(1)}% p99 ${(s.p99 * 100).toFixed(0)}% max ${(s.max * 100).toFixed(0)}% inside ${(s.inside * 100).toFixed(1)}% deep ${(s.deep * 1000).toFixed(0)}mm`;
