// the solver in node, without a page
import { readFileSync } from 'fs'; import { Engine } from '../../src/engine.js';
const D = new URL('../../data/', import.meta.url), bin = readFileSync(new URL('body.bin', D));
export const meta = JSON.parse(readFileSync(new URL('body.json', D))), buf = () => bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length);
export const engine = () => new Engine(meta, buf());
export const stats = s => `mean ${(s.mean * 100).toFixed(1)}% p99 ${(s.p99 * 100).toFixed(0)}% max ${(s.max * 100).toFixed(0)}% inside ${(s.inside * 100).toFixed(1)}% deep ${(s.deep * 1000).toFixed(0)}mm`;
