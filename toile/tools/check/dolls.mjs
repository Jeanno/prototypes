// garments on dolls of every build, from the pattern alone: hems end at the same place on the body, and no sleeve is much narrower than its arm. Draped garments and trouser legs that pile up on the foot are left out. node dolls.mjs [garments]
import { meta, buf } from './lib.mjs'; import { Body } from '../../src/body.js'; import { Fit, GARMENTS, cut } from '../../src/garments.js';
const DOLLS = { default: {}, heavy: { weight: 1 }, light: { weight: -1 }, masculine: { sex: 1 }, strong: { sex: 1, weight: 1, muscle: 1 }, narrow: { shoulders: .88 }, broad: { shoulders: 1.2 }, 'long legs': { legs: 1.3 }, 'short legs': { legs: .85 }, 'big head': { head: 1.35 } };
const keys = process.argv[2]?.split(',') || Object.keys(GARMENTS).filter(k => GARMENTS[k].slot !== 'waist' && !GARMENTS[k].block && !GARMENTS[k].cloak), first = {}; let bad = 0;
for (const [d, s] of Object.entries(DOLLS)) {
  const b = new Body(meta, buf()); b.shape({ sex: 0, weight: 0, muscle: 0, legs: 1, head: 1, shoulders: 1, ...s }); const F = new Fit(b), marks = [0, b.joint('foot.L')[1], b.joint('lowerleg01.L')[1], F.m.crotch, F.m.underarm, F.hps];
  for (const k of keys) {
    const M = cut(k, {}, F, .025, .011), P = M.panels.findIndex(p => p.name === 'SleeveL'); let y = 9, cap = -9, wide = 0; for (let i = 1; i < M.x.length; i += 3) y = Math.min(y, M.x[i]);
    let i = 1; while (i < 5 && y > marks[i]) i++; const at = i + (y - marks[i - 1]) / (marks[i] - marks[i - 1]), say = [];  // 1 floor, 2 ankle, 3 knee, 4 crotch, 5 underarm
    first[k] ??= at; if (Math.abs(at - first[k]) > .1 && Math.max(at, first[k]) > 2.1) say.push(`hem at ${at.toFixed(2)}, ${first[k].toFixed(2)} on the default doll`);
    if (P >= 0) { M.panelOf.forEach((p, j) => { if (p === P) { cap = Math.max(cap, M.uv[j * 2 + 1]); wide = Math.max(wide, Math.abs(M.uv[j * 2])); } }); const room = (wide - Math.PI * F.armRadius(cap)) * 200; if (room < -6 && !(GARMENTS[k].def.sleeveFlare > 30)) say.push(`sleeve ${(-room).toFixed(1)} cm narrower than the thickest part of the arm`); }
    if (M.x.some(v => !Number.isFinite(v))) say.push('nan'); if (say.length) { bad++; console.log(k.padEnd(12), d.padEnd(11), say.join('; ')); }
  }
}
console.log('bad', bad);
