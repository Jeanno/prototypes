// The bags people wear and drop. Each is modelled standing, its back at z = 0 and its front towards +z, y as worn:
// 0 between the wearer's shoulder blades (back bags) or at the belt (waist bags).
import * as THREE from 'three';
import { Kit, split, curve, mx, nrm } from './kit.js';
import { noise, crease, meet, join, stuffed, bar, blob, lay, hang, M4, dye, add, at } from './soft.js';

const PI = Math.PI, BLACK = 0x17191c, STEEL = 0xa4a9ad, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const buckle = (k, path, u, w = 0.026, col = 0x101215) => at(k, path, u, k => k.box(0, 0.0045, -0.008, w * 1.25, 0.008, 0.02, col, 'poly', { b: 0.0025 }).box(0, 0.0045, 0.012, w * 0.95, 0.007, 0.018, col, 'poly', { b: 0.002 }));
const zip = (k, path, { tape = BLACK, teeth = 0x3a3d40, pull = 0x2a2c30, u = 0.96, w = 0.017 } = {}) => { k.band(path, w, 0.0012, tape, 'web'); k.band(path, w * 0.36, 0.003, teeth, 'poly'); at(k, path, u, k => k.box(0, 0.005, 0, 0.009, 0.005, 0.013, STEEL, 'steel', { b: 0.0015 }).box(0, 0.0065, 0.019, 0.007, 0.003, 0.026, pull, 'web', { b: 0.001, r: [0.12, 0, 0] })); };
// Splits the surface by which of the fields it lies on: own[i] gets the part of the mesh nearest to field i.
const by = (m, ...F) => { const out = []; for (let i = 0; i < F.length - 1; i++) { const [a, b] = split(m, v => { let o = 1e9; for (let j = i + 1; j < F.length; j++) o = Math.min(o, F[j](v[0], v[1], v[2])); return F[i](v[0], v[1], v[2]) - o; }); out.push(a); m = b; } out.push(m); return out; };

// ---------- day pack: blue cloth on a suede base, a flask in the side pocket ----------
function daypack(k) {
  const D = curve([[-0.36, 0.125], [-0.27, 0.163], [-0.15, 0.16], [0, 0.127], [0.12, 0.07]]), main = stuffed({ w: [[-0.36, 0.132], [-0.25, 0.15], [-0.1, 0.148], [0.02, 0.131], [0.12, 0.1]], d: D, y: [-0.36, 0.12], r: [0.05, 0.1, 0.045, 0.025], puff: 0.014 });
  const pk = stuffed({ w: [[-0.335, 0.1], [-0.25, 0.114], [-0.1, 0.103]], d: [[-0.335, 0.045], [-0.25, 0.06], [-0.1, 0.042]], y: [-0.335, -0.095], r: [0.035, 0.05, 0.026, 0.01], puff: 0.006 }), pocket = (x, y, z) => pk(x, y, z - D(y) + 0.008);
  const sideR = bar([0.153, -0.31, 0.075], [0.156, -0.205, 0.075], 0.044), sideL = (x, y, z) => meet(meet(Math.abs(x + 0.148) - 0.016, Math.abs(y + 0.268) - 0.07, 0.014), Math.abs(z - 0.08) - 0.052, 0.014), sides = (x, y, z) => Math.min(sideR(x, y, z), sideL(x, y, z));
  const base = (x, y, z) => join(join(main(x, y, z), pocket(x, y, z), 0.012), sides(x, y, z), 0.022), f = (x, y, z) => base(x, y, z) - 0.006 * crease(x * 6 + 2, y * 14 + Math.abs(x) * 6, z * 7) * clamp(z / 0.03, 0, 1);
  const m = blob(f, [-0.23, -0.385, -0.02], [0.23, 0.14, 0.25], 0.0125, base), [lo, up] = split(m, v => v[1] + 0.275 - 0.012 * Math.cos(v[0] * 9)), [mesh, rest] = by(up, sides, (x, y, z) => Math.min(main(x, y, z), pocket(x, y, z))), [front, body] = by(rest, pocket, main);
  add(k, body, 0x2d4c72); add(k, front, 0x27436a); add(k, mesh, 0x1d2126, 'web'); add(k, lo, 0x9a7446, 'hide');
  zip(k, lay(f, [[-0.17, -0.19, 0.085], [-0.165, -0.06, 0.085], [-0.13, 0.06, 0.066], [-0.06, 0.125, 0.045], [0.06, 0.125, 0.045], [0.13, 0.06, 0.066], [0.165, -0.06, 0.085], [0.17, -0.19, 0.085]]), { u: 0.3, pull: 0x9a7446 });
  zip(k, lay(f, [[-0.1, -0.19, 0.21], [-0.088, -0.135, 0.21], [-0.045, -0.115, 0.21], [0.045, -0.115, 0.21], [0.088, -0.135, 0.21], [0.1, -0.19, 0.21]]), { u: 0.9, pull: 0x9a7446 });
  for (const s of [-1, 1]) { const p = lay(f, [[s * 0.085, -0.045, 0.2], [s * 0.13, -0.04, 0.12], [s * 0.16, -0.03, 0.05], [s * 0.14, -0.025, 0.004]], { taut: 14 }); k.band(p, 0.02, 0.0026, BLACK, 'web', { tuck: true }); buckle(k, p, 0.42, 0.02); k.cord(lay(f, [[s * 0.115, -0.34, 0.13], [s * 0.14, -0.2, 0.16], [s * 0.135, -0.06, 0.15], [s * 0.1, 0.06, 0.1], [s * 0.05, 0.115, 0.07], [0, 0.125, 0.06]]), 0.0028, 0x1b2f49); }
  k.band(lay(f, [[0.105, -0.195, 0.1], [0.17, -0.19, 0.12], [0.205, -0.19, 0.075], [0.17, -0.19, 0.03], [0.14, -0.195, 0.01]]), 0.014, 0.0025, 0x0f1113, 'web', { tuck: true });
  const tab = lay(f, [[0, 0.028, 0.15], [0, -0.032, 0.17]], { step: 0.006 }); k.band(tab, u => 0.052 * (1 - Math.abs(u * 2 - 1)) + 0.004, 0.004, 0x9a7446, 'hide'); for (const s of [-1, 1]) at(k, tab, 0.5, k => k.box(s * 0.008, 0.0046, 0, 0.0028, 0.002, 0.018, 0x2a1d10, 'hide', { b: 0 }));
  k.band(hang([[-0.034, 0.105, 0.018], [-0.03, 0.14, 0.014], [0, 0.158, 0.012], [0.03, 0.14, 0.014], [0.034, 0.105, 0.018]], [0, 0.2, 1], { step: 0.007 }), 0.02, 0.004, BLACK, 'web', { back: true });
  k.lathe(0.156, -0.31, 0.075, [[0, 0], [0.034, 0.002], [0.036, 0.01], [0.036, 0.19], [0.03, 0.212], [0.02, 0.222], [0.02, 0.23], [0, 0.23]], 0x5b7f86, 'gloss', { n: 16, rough: 0.35, metal: 0.5 }).cyl(0.156, -0.066, 0.075, 0.023, 0.022, 0.03, 0x1a1c1e, 'poly', { n: 14 });
}


// ---------- hiking pack: tall, a rolled mat on the lid, a mug and trekking poles on the sides ----------
function hikepack(k) {
  const D = curve([[-0.36, 0.17], [-0.24, 0.215], [-0.08, 0.205], [0.1, 0.165]]), main = stuffed({ w: [[-0.36, 0.128], [-0.24, 0.148], [-0.05, 0.15], [0.12, 0.132]], d: D, y: [-0.36, 0.12], r: [0.05, 0.03, 0.05, 0.025], puff: 0.012 });
  const lidY = z => 0.128 - Math.max(0, z - 0.1) * 0.28, lid = (x, y, z) => { const v = y - lidY(z); return meet(meet(Math.abs(x) - 0.146, Math.abs(z - 0.112) - 0.118, 0.045), Math.abs(v) - 0.042, 0.032); };
  const pk = stuffed({ w: [[-0.33, 0.105], [-0.2, 0.112], [-0.04, 0.104]], d: [[-0.33, 0.03], [-0.2, 0.052], [-0.04, 0.03]], y: [-0.335, -0.035], r: [0.03, 0.02, 0.024, 0.01], puff: 0.006 }), pocket = (x, y, z) => pk(x, y, z - D(y) + 0.008);
  const wing = (x, y, z) => meet(meet(Math.abs(Math.abs(x) - 0.146) - 0.018, Math.abs(y + 0.265) - 0.085, 0.016), Math.abs(z - 0.1) - 0.06, 0.016);
  const base = (x, y, z) => join(join(main(x, y, z), pocket(x, y, z), 0.012), wing(x, y, z), 0.02), f = (x, y, z) => base(x, y, z) - 0.007 * crease(x * 6 + 4, y * 13 + Math.abs(x) * 5, z * 6) * clamp(z / 0.03, 0, 1), fl = (x, y, z) => lid(x, y, z) - 0.006 * crease(x * 9, y * 9, z * 9 + 4), all = (x, y, z) => Math.min(base(x, y, z), lid(x, y, z));
  const m = blob(f, [-0.21, -0.385, -0.02], [0.21, 0.15, 0.3], 0.0135, base), [side, r1] = by(m, wing, (x, y, z) => Math.min(main(x, y, z), pocket(x, y, z))), [front, r2] = by(r1, pocket, main), [low, r3] = split(r2, v => v[1] + 0.2 + 0.03 * clamp(v[2] / 0.2, 0, 1)), [gus, body] = split(r3, v => Math.max(v[2] - D(v[1]) + 0.05, -9));
  add(k, body, 0xa9511f); add(k, gus, 0x3a3d42); add(k, low, 0x33363b); add(k, front, 0x2c2f33, 'web'); add(k, side, 0x25282c, 'web'); add(k, blob(fl, [-0.17, 0.02, -0.03], [0.17, 0.2, 0.26], 0.0135, lid), dye(0xb2561f, { dust: 0 }));
  zip(k, lay(fl, [[-0.13, 0.085, 0.215], [-0.06, 0.082, 0.245], [0.06, 0.082, 0.245], [0.13, 0.085, 0.215]]), { u: 0.88, pull: 0xd8d4c8 }); zip(k, lay(f, [[-0.13, -0.19, 0.2], [-0.13, -0.205, 0.235], [0.13, -0.205, 0.235], [0.13, -0.19, 0.2]].map(([x, y, z]) => [x, y - 0.012, z])), { u: 0.1 });
  // the mat and its straps
  const my = 0.232, mz = 0.108, mat = (x, y, z) => meet(Math.hypot(y - my, (z - mz) * 1.03) - 0.066 - 0.0025 * noise(x * 14, y * 20, z * 20), Math.abs(x) - 0.262, 0.008);
  const roll = blob(mat, [-0.28, 0.15, 0.02], [0.28, 0.315, 0.2], 0.014), [ends, tube] = split(roll, v => 0.6 - Math.abs(v[3])), MAT = 0x6d7a52; add(k, tube, dye(MAT, { dust: 0 }), 'rub'); add(k, ends, dye(MAT, { dust: 0 }), 'rub');
  for (const s of [-1, 1]) { const spiral = Array.from({ length: 40 }, (_, i) => { const a = i / 39 * PI * 5.5, r = 0.008 + 0.0565 * i / 39; return [s * 0.2625, my + Math.cos(a) * r, mz + Math.sin(a) * r]; }); k.cord(hang(spiral, [s, 0, 0], { step: 0.01 }), 0.0022, 0x2b3020, 'rub', { n: 4 }); }
  for (const s of [-1, 1]) { const x = s * 0.105, ring = Array.from({ length: 13 }, (_, i) => { const a = 2.45 + i / 12 * 4.3; return [x, my + Math.cos(a) * 0.075, mz + Math.sin(a) * 0.075]; }); k.band([...lay(mat, ring), ...lay((a, b, c) => Math.min(fl(a, b, c), mat(a, b, c)), [[x, 0.165, 0.19], [x, 0.14, 0.225]], { step: 0.01 })].slice(0, -3), 0.022, 0.0028, BLACK);
    const p = lay((a, b, c) => Math.min(f(a, b, c), fl(a, b, c)), [[x, 0.15, 0.19], [x, 0.1, 0.235], [x, 0.06, 0.235], [x * 0.98, -0.02, 0.24], [x * 0.95, -0.1, 0.25], [x * 0.92, -0.2, 0.25], [x * 0.9, -0.3, 0.22], [x * 0.9, -0.345, 0.17]], { taut: 26 }); k.band(p, 0.022, 0.0028, BLACK, 'web', { tuck: true }); buckle(k, p, 0.3, 0.022);
    for (const y of [0.02, -0.13]) { const q = lay(f, [[s * 0.105, y - 0.02, 0.22], [s * 0.14, y - 0.012, 0.17], [s * 0.17, y, 0.08], [s * 0.14, y + 0.01, 0.005]], { taut: 14 }); k.band(q, 0.018, 0.0026, BLACK, 'web', { tuck: true }); buckle(k, q, 0.5, 0.018, 0x101215); } }
  // elastic cord over the front pocket
  k.cord(lay(f, [[-0.075, -0.075, 0.27], [0.07, -0.12, 0.27], [-0.07, -0.17, 0.27], [0.07, -0.22, 0.27], [-0.07, -0.27, 0.27], [0, -0.3, 0.27]], { taut: 5 }), 0.0032, 0xd9742c);
  // trekking poles on the left, a steel mug on the right
  for (const [x, z, t] of [[-0.176, 0.085, 0.02], [-0.172, 0.112, -0.01]]) { k.pipe([[x, -0.35, z], [x + t * 0.3, 0.05, z], [x + t, 0.2, z]], 0.0055, 0x9da2a6, 'steel', { n: 7, len: 6 }).pipe([[x + t, 0.2, z], [x + t * 1.15, 0.325, z]], 0.011, 0x1a1b1d, 'rub', { n: 8, len: 3 }); }
  k.tor(0.176, -0.012, 0.2, 0.013, 0.0024, 0xc0672a, 'steel', { r: [0.2, 0.5, 0], s: [0.75, 1.25, 1], n: 16, m: 6 }).lathe(0.178, -0.085, 0.19, [[0, 0], [0.036, 0.001], [0.038, 0.006], [0.039, 0.07], [0.0405, 0.0715], [0.0365, 0.071], [0.034, 0.008], [0, 0.007]], 0xc9ccce, 'steel', { n: 18, r: [0.5, 0, -0.25] }).tor(0.192, -0.05, 0.245, 0.021, 0.0035, 0xb9bdc0, 'steel', { r: [0.4, PI / 2, 0], n: 14, m: 6 });
  k.band(hang([[-0.034, 0.11, 0.004], [-0.03, 0.16, -0.012], [0, 0.178, -0.016], [0.03, 0.16, -0.012], [0.034, 0.11, 0.004]], [0, 0.2, -1], { step: 0.008 }), 0.02, 0.004, BLACK, 'web', { back: true });
}

// ---------- school bag: a stiff red box with a flap and reflective strips ----------
function schoolbag(k) {
  const box = (hx, y0, y1, d, r) => (x, y, z) => meet(meet(Math.abs(x) - hx + 0.01 * clamp((y - 0.02) / 0.1, 0, 1), Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2, r), Math.max(z - d + 0.02 * clamp((y - 0.03) / 0.1, 0, 1) ** 2, -z), 0.028), main = box(0.168, -0.33, 0.1, 0.152, 0.035);
  const pk = stuffed({ w: 0.135, d: 0.05, y: [-0.315, -0.085], r: [0.03, 0.02, 0.02, 0.01], puff: 0.004 }), pocket = (x, y, z) => pk(x, y, z - 0.145), wing = (x, y, z) => meet(meet(Math.abs(Math.abs(x) - 0.166) - 0.02, Math.abs(y + 0.235) - 0.082, 0.014), Math.abs(z - 0.078) - 0.058, 0.014);
  const edge = (x, y, z) => meet(Math.abs(x) - 0.171, -0.105 - y, 0.045), flap = (x, y, z) => meet(meet(main(x, y, z) - 0.011, edge(x, y, z), 0.004), 0.035 - z, 0.004);
  const base = (x, y, z) => join(join(main(x, y, z), pocket(x, y, z), 0.01), wing(x, y, z), 0.014), f = (x, y, z) => base(x, y, z) - 0.0035 * crease(x * 6 + 1, y * 12, z * 7), ff = (x, y, z) => flap(x, y, z) - 0.0022 * crease(x * 5 + 7, y * 9, z * 6), over = (x, y, z) => Math.min(f(x, y, z), ff(x, y, z));
  const m = blob(f, [-0.215, -0.355, -0.02], [0.215, 0.125, 0.235], 0.0135, base), [side, r1] = by(m, wing, (x, y, z) => Math.min(main(x, y, z), pocket(x, y, z))), [front, r2] = by(r1, pocket, main), [low, body] = split(r2, v => v[1] + 0.29), RED = 0x9a2024, NAVY = 0x1f2a44, SILVER = 0xc9ced2;
  add(k, body, RED); add(k, front, 0x8c1c20); add(k, side, NAVY, 'web'); add(k, low, NAVY); add(k, blob(ff, [-0.19, -0.13, 0.02], [0.19, 0.13, 0.19], 0.0125, flap), dye(0xa02327, { dust: 0 }));
  k.cord(lay(ff, [[-0.166, 0.085, 0.045], [-0.176, 0, 0.044], [-0.176, -0.05, 0.05], [-0.176, -0.068, 0.085], [-0.172, -0.075, 0.14], [-0.155, -0.09, 0.163], [-0.12, -0.103, 0.165], [0.12, -0.103, 0.165], [0.155, -0.09, 0.163], [0.172, -0.075, 0.14], [0.176, -0.068, 0.085], [0.176, -0.05, 0.05], [0.176, 0, 0.044], [0.166, 0.085, 0.045]]), 0.0038, 0xd9a52a, 'web');
  k.band(lay(ff, [[-0.178, -0.035, 0.11], [-0.165, -0.035, 0.165], [0, -0.035, 0.175], [0.165, -0.035, 0.165], [0.178, -0.035, 0.11]]), 0.034, 0.0012, SILVER, 'paper', { rough: 0.32 }); for (const y of [-0.0185, -0.0515]) k.band(lay(ff, [[-0.178, y, 0.11], [-0.165, y, 0.165], [0, y, 0.175], [0.165, y, 0.165], [0.178, y, 0.11]]), 0.006, 0.0018, 0xe9b52a, 'web');
  k.band(lay(f, [[-0.13, -0.265, 0.2], [0, -0.265, 0.21], [0.13, -0.265, 0.2]]), 0.024, 0.0012, SILVER, 'paper', { rough: 0.32 });
  for (const s of [-1, 1]) { const p = lay(over, [[s * 0.085, 0.075, 0.15], [s * 0.085, 0, 0.18], [s * 0.085, -0.09, 0.18], [s * 0.085, -0.13, 0.2], [s * 0.085, -0.2, 0.21]], { taut: 10 }); k.band(p, 0.024, 0.003, NAVY, 'web', { tuck: true }); at(k, p, 0.79, k => k.box(0, 0.006, 0, 0.034, 0.009, 0.03, 0x15171a, 'poly', { b: 0.003 }).box(0, 0.011, 0, 0.018, 0.003, 0.014, 0xc8ccd0, 'chrome', { b: 0.001 })); }
  zip(k, lay(f, [[-0.12, -0.13, 0.2], [0, -0.128, 0.21], [0.12, -0.13, 0.2]]), { u: 0.12, tape: 0x5e1417, pull: 0xe9b52a });
  // a folded umbrella on one side, a rubber duck on the other
  k.lathe(-0.176, -0.29, 0.082, [[0, 0], [0.022, 0.004], [0.026, 0.05], [0.025, 0.22], [0.016, 0.245], [0, 0.247]], 0x2f7d8c, 'nylon', { n: 12 }).cyl(-0.176, -0.03, 0.082, 0.011, 0.012, 0.05, 0x17191c, 'poly', { n: 10 }); k.band(hang(Array.from({ length: 15 }, (_, i) => [-0.176 + Math.sin(i / 14 * PI * 2) * 0.027, -0.12, 0.082 + Math.cos(i / 14 * PI * 2) * 0.027]), [0, 0, 1]).map(q => ({ p: q.p, n: nrm([q.p[0] + 0.176, 0, q.p[2] - 0.082]) })), 0.014, 0.002, 0x1f5560, 'web');
  k.cord(hang([[0.17, -0.03, 0.12], [0.186, -0.055, 0.125], [0.189, -0.085, 0.125]], [1, 0, 0]), 0.0016, 0x888c90, 'steel', { n: 4 }).pod(0.194, -0.118, 0.125, 0.015, 0.014, 0.021, 0xf0c21c, 'gloss', { e: 1, n: 12, m: 8 }).sph(0.195, -0.095, 0.134, 0.0135, 0xf0c21c, 'gloss', { n: 12, m: 8 }).pod(0.195, -0.097, 0.149, 0.006, 0.003, 0.007, 0xe06a1c, 'gloss', { e: 1, n: 8, m: 6 });
  k.band(hang([[-0.045, 0.085, 0.02], [-0.04, 0.125, 0.016], [0, 0.138, 0.014], [0.04, 0.125, 0.016], [0.045, 0.085, 0.02]], [0, 0.2, 1], { step: 0.008 }), 0.024, 0.006, NAVY, 'web', { back: true });
}

// ---------- duffel: a long roll carried across the back ----------
function duffel(k) {
  const L = 0.3, cy = -0.1, cz = 0.128, sag = x => -0.012 * (1 - (x / L) ** 2), R = x => 0.133 - 0.012 * (x / L) ** 4 + 0.004 * Math.sin(x * 17 + 1), main = (x, y, z) => { const v = y - cy - sag(x), w = z - cz, r = Math.hypot(v * 0.96, w * 1.02); return meet(meet(r - R(x), Math.abs(x) - L, 0.035), -z, 0.03); };
  const fold = (x, y, z) => { const a = Math.atan2(z - cz, y - cy); const e = clamp((Math.abs(x) - 0.2) / 0.1, 0, 1), r = clamp(Math.hypot(y - cy, z - cz) / 0.12, 0, 1); return crease(x * 11 + Math.sin(a) * 0.6, a * 1.9, 3 + x * 2) * mx(0.009, 0.003, e) * r + 0.003 * crease(x * 24, a * 4.4, 8) * e * r; }, f = (x, y, z) => main(x, y, z) - fold(x, y, z) * clamp(z / 0.03, 0, 1);
  const m = blob(f, [-L - 0.03, -0.27, -0.02], [L + 0.03, 0.07, 0.29], 0.0135, main), [cap, tube] = split(m, v => L - 0.02 - Math.abs(v[0])), INK = 0x2d3135, OCHRE = 0xb9822a; add(k, tube, dye(INK, { y0: -0.24, y1: -0.05 })); add(k, cap, dye(OCHRE, { y0: -0.24, y1: -0.05 }));
  const around = (x, a0, a1, n = 18, r = 0.15) => Array.from({ length: n }, (_, i) => { const a = mx(a0, a1, i / (n - 1)); return [x, cy + Math.cos(a) * r, cz + Math.sin(a) * r]; });
  for (const s of [-1, 1]) { k.cord(lay(f, around(s * (L - 0.02), -1.9, PI * 2 - 1.9, 26), { closed: false }), 0.0045, 0x15171a, 'web'); k.band(lay(f, around(s * 0.115, -1.05, 4.15, 22), { taut: 2 }), 0.036, 0.003, OCHRE, 'web');
    k.band(hang([[s * (L + 0.005), cy + 0.07, cz], [s * (L + 0.032), cy + 0.045, cz], [s * (L + 0.036), cy, cz], [s * (L + 0.032), cy - 0.045, cz], [s * (L + 0.005), cy - 0.07, cz]], [s, 0, 0]), 0.03, 0.004, 0x17191c, 'web', { back: true }); k.tor(s * (L - 0.03), cy + 0.118, cz + 0.045, 0.016, 0.0028, STEEL, 'steel', { r: [0.5, PI / 2, 0], n: 14, m: 6 }); }
  zip(k, lay(f, [[-0.235, cy + 0.11, cz + 0.085], [0, cy + 0.11, cz + 0.085], [0.235, cy + 0.11, cz + 0.085]]), { u: 0.9, pull: OCHRE, teeth: 0x565b60, w: 0.026 });
  // carry handles meet over the zip, held by a wrap
  for (const [a, lean] of [[0.12, 0.02], [1.16, 0.045]]) { const y = cy + Math.cos(a) * 0.134, z = cz + Math.sin(a) * 0.134, n = [0, Math.cos(a), Math.sin(a)]; k.band(hang([[-0.115, y, z], [-0.1, cy + 0.165, cz + 0.095 + lean * 0.3], [-0.045, cy + 0.187, cz + 0.105], [0.045, cy + 0.187, cz + 0.105], [0.1, cy + 0.165, cz + 0.095 + lean * 0.3], [0.115, y, z]], n), 0.036, 0.0035, OCHRE, 'web', { back: true }); }
  k.box(0, cy + 0.189, cz + 0.104, 0.1, 0.018, 0.044, 0x17191c, 'web', { b: 0.007, r: [0.75, 0, 0] });
  // end pocket and a pale label
  k.band(lay(f, [[-0.045, -0.115, 0.27], [0.045, -0.115, 0.27]], { step: 0.01 }), 0.036, 0.0014, 0xcfcabb, 'web'); k.band(lay(f, [[-0.036, -0.108, 0.27], [0.03, -0.108, 0.27]], { step: 0.01 }), 0.007, 0.002, 0x3a3d40, 'web'); k.band(lay(f, [[-0.036, -0.121, 0.27], [0.012, -0.121, 0.27]], { step: 0.01 }), 0.005, 0.002, 0x3a3d40, 'web');
}

// ---------- the striped woven bag from the market, slumped, one handle fallen forward ----------
const BLUE = 0x21459a, WHITE = 0xdedbd0, RED = 0xb9262b, STRIPE = [[0.055, BLUE], [0.01, WHITE], [0.008, BLUE], [0.032, WHITE], [0.008, RED], [0.01, WHITE], [0.055, RED], [0.01, WHITE], [0.008, RED], [0.032, WHITE], [0.008, BLUE], [0.01, WHITE]];
const stripes = (k, m, axis, from) => { for (let i = 0, e = from; m.t.length && i < 60; i++) { const [w, c] = STRIPE[i % 12]; e += w; const [a, b] = split(m, v => v[axis] - e); if (a.t.length) add(k, a, dye(c, { dust: 0.22, y0: -0.34, y1: -0.12 }), 'tarp'); m = b; } };
function rwbbag(k) {
  const W = curve([[-0.34, 0.21], [-0.2, 0.227], [-0.02, 0.217], [0.085, 0.19]]), B = curve([[-0.34, 0.004], [-0.02, 0.001], [0.04, 0.022], [0.09, 0.088]]), F = curve([[-0.34, 0.196], [-0.18, 0.223], [-0.02, 0.2], [0.04, 0.166], [0.09, 0.112]]);
  const side = (x, y) => Math.abs(x) - W(y), face = (y, z) => Math.max(B(y) - z, z - F(y)), main = (x, y, z) => meet(meet(side(x, y), Math.abs(y + 0.126) - 0.214, 0.018), face(y, z), 0.018);
  const f = (x, y, z) => main(x, y, z) + 0.0085 * crease(x * 5 + y * 3.5, y * 5.5 - x * 2.5, z * 5 + 2) * clamp(z / 0.03, 0.15, 1), m = blob(f, [-0.26, -0.37, -0.03], [0.26, 0.12, 0.26], 0.0165, main);
  const [ends, body] = by(m, (x, y, z) => -side(x, y), (x, y, z) => -face(y, z)); stripes(k, body, 0, -0.2915); stripes(k, ends, 2, -0.06);
  for (const s of [-1, 1]) for (const [Z, e] of [[F, -0.008], [B, 0.008]]) k.cord(lay(f, [-0.325, -0.24, -0.12, 0, 0.05, 0.078].map(y => [s * (W(y) - 0.004), y, Z(y) + e * 0.4])), 0.0035, 0x1b2a55, 'web'); k.cord(lay(f, [[-0.2, -0.334, 0.19], [0, -0.336, 0.196], [0.2, -0.334, 0.19]]), 0.0035, 0x1b2a55, 'web');
  zip(k, lay(f, [[-0.18, 0.09, 0.1], [0, 0.088, 0.1], [0.18, 0.09, 0.1]]), { u: 0.86, tape: 0x1b2a55, teeth: 0xc8c6bd, pull: RED, w: 0.026 });
  const N = 0x14181f; for (const s of [-1, 1]) { k.band(lay(f, [[s * 0.088, -0.325, 0.2], [s * 0.087, -0.18, 0.225], [s * 0.086, -0.02, 0.205], [s * 0.084, 0.045, 0.165]]), 0.03, 0.0026, N, 'web'); k.band(lay(f, [[s * 0.088, -0.325, 0], [s * 0.087, -0.1, 0], [s * 0.084, 0.045, 0.03]]), 0.03, 0.0026, N, 'web'); }
  k.band(hang([[-0.084, 0.03, 0.18], [-0.08, 0.072, 0.178], [-0.069, 0.068, 0.215], [-0.054, -0.01, 0.236], [-0.028, -0.066, 0.246], [0, -0.08, 0.249], [0.03, -0.062, 0.246], [0.056, -0.004, 0.236], [0.07, 0.07, 0.213], [0.08, 0.073, 0.177], [0.084, 0.03, 0.18]], [[0, 0, 1], [0, 0.6, 1], [0, 0.1, 1], [0, 0, 1], [0, 0.1, 1], [0, 0.6, 1], [0, 0, 1]], { step: 0.01 }), 0.028, 0.003, N, 'web', { back: true });
  k.band(hang([[-0.084, 0.03, 0.02], [-0.082, 0.1, 0.062], [-0.05, 0.185, 0.072], [0, 0.212, 0.064], [0.05, 0.183, 0.066], [0.082, 0.1, 0.06], [0.084, 0.03, 0.02]], [0, 0.1, -1], { step: 0.01 }), 0.028, 0.003, N, 'web', { back: true });
}

// ---------- bum bag ----------
function bumbag(k) {
  const bow = x => 1.35 * x * x, core = stuffed({ w: [[-0.085, 0.086], [-0.02, 0.117], [0.045, 0.127]], d: [[-0.085, 0.036], [-0.03, 0.058], [0.045, 0.034]], y: [-0.085, 0.045], r: [0.05, 0.026, 0.022, 0.01], puff: 0.012, soft: 0.05 }), main = (x, y, z) => core(x, y, z + bow(x));
  const pk = stuffed({ w: [[-0.075, 0.06], [-0.005, 0.082]], d: [[-0.075, 0.012], [-0.035, 0.02], [-0.005, 0.01]], y: [-0.076, -0.003], r: [0.036, 0.012, 0.012, 0.006], puff: 0.005, soft: 0.03 }), pocket = (x, y, z) => pk(x, y, z + bow(x) - 0.056 + 0.25 * Math.abs(y + 0.03));
  const base = (x, y, z) => join(main(x, y, z), pocket(x, y, z), 0.008), f = (x, y, z) => base(x, y, z) - 0.0035 * crease(x * 13 + 2, y * 22, z * 12) * clamp((z + bow(x)) / 0.02, 0, 1), m = blob(f, [-0.15, -0.105, -0.045], [0.15, 0.065, 0.1], 0.0075, base), [front, body] = by(m, pocket, main), T = 0x1c8a86;
  const o = { dust: 0.12, y0: -0.09, y1: 0 }; add(k, body, dye(T, o)); add(k, front, dye(0xc9562f, o));
  zip(k, lay(f, [[-0.108, 0.02, 0.01], [-0.085, 0.029, 0.03], [0, 0.031, 0.045], [0.085, 0.029, 0.03], [0.108, 0.02, 0.01]], { step: 0.008 }), { u: 0.87, pull: 0xe0b23a, w: 0.013 }); zip(k, lay(f, [[-0.066, -0.012, 0.08], [0, -0.009, 0.085], [0.066, -0.012, 0.08]], { step: 0.008 }), { u: 0.12, pull: 0xe0b23a, w: 0.011 });
  k.cord(lay(f, [[-0.115, 0.034, 0], [-0.121, -0.01, 0], [-0.1, -0.06, 0.005], [-0.05, -0.083, 0.02], [0.05, -0.083, 0.02], [0.1, -0.06, 0.005], [0.121, -0.01, 0], [0.115, 0.034, 0]], { step: 0.008 }), 0.0026, BLACK, 'web');
  for (const s of [-1, 1]) { const p = hang([[s * 0.108, 0, 0.004], [s * 0.13, 0, -0.012], [s * 0.156, 0, -0.03]], [s * 0.55, 0, 1], { step: 0.006 }); k.band(p, u => mx(0.074, 0.034, u), 0.005, BLACK, 'web', { back: true }); buckle(k, p, 0.86, 0.026, 0x0d0f11); }
}

// ---------- tool belt: parts hang from the belt at y = 0, x along it, z outwards ----------
const TAN = 0x99632f, HIDE = 0x4f321b, rivet = (k, x, y, z, r = 0.0045) => k.sph(x, y, z, r, 0xb87a45, 'steel', { n: 8, m: 5, s: [1, 1, 0.5] });
const leather = (k, f, lo, hi, h, col, hollow = 0.72) => { const m = blob(f, lo, hi, h), [top, rest] = hollow ? split(m, v => hollow - v[4]) : [null, m], o = { dust: 0.16, y0: lo[1], y1: hi[1] }; if (top) add(k, top, dye(0x1a100a, { dust: 0 }), 'hide'); add(k, rest, dye(col, o), 'hide'); };
const PART = {
  nails(k) { // two open pockets with a screwdriver, pliers and a pencil
    const a0 = stuffed({ w: [[-0.2, 0.064], [-0.1, 0.079], [0.012, 0.077]], d: [[-0.2, 0.026], [-0.13, 0.05], [0.012, 0.04]], y: [-0.2, 0.012], r: [0.042, 0.005, 0.014, 0.008], puff: 0.008, soft: 0.04 }), b0 = stuffed({ w: [[-0.19, 0.052], [-0.06, 0.063]], d: [[-0.19, 0.03], [-0.12, 0.044], [-0.06, 0.034]], y: [-0.188, -0.062], r: [0.036, 0.004, 0.012, 0.006], puff: 0.006, soft: 0.04 }), w = (x, y, z) => 0.003 * noise(x * 26, y * 26, z * 26 + 4), a = (x, y, z) => a0(x, y, z) - w(x, y, z), b = (x, y, z) => b0(x, y, z - 0.038) - w(x, y, z);
    leather(k, a, [-0.1, -0.22, -0.015], [0.1, 0.03, 0.08], 0.0085, TAN); leather(k, b, [-0.085, -0.21, 0.015], [0.085, -0.04, 0.11], 0.008, 0x8d5a2a);
    for (const [f, y, x, z] of [[a, 0.006, 0.077, 0.05], [b, -0.068, 0.063, 0.085]]) k.band(lay(f, [[-x, y, z * 0.35], [-x * 0.93, y, z * 0.85], [0, y, z + 0.01], [x * 0.93, y, z * 0.85], [x, y, z * 0.35]], { step: 0.009 }), 0.013, 0.0022, 0x6f441f, 'hide');
    for (const s of [-1, 1]) { rivet(k, s * 0.058, -0.066, 0.079); rivet(k, s * 0.066, -0.004, 0.047); }
    k.lathe(-0.042, -0.01, 0.022, [[0.004, 0], [0.0055, 0.012], [0.0135, 0.022], [0.0145, 0.06], [0.0125, 0.085], [0.0145, 0.1], [0.011, 0.112], [0, 0.114]], 0xe0a21a, 'gloss', { n: 10, r: [0.06, 0, 0.1] }).cyl(-0.0455, 0.045, 0.024, 0.0152, 0.0152, 0.012, 0x1a1a1a, 'rub', { n: 10, r: [0.06, 0, 0.1] });
    for (const s of [-1, 1]) k.pipe([[0.022 + s * 0.004, -0.02, 0.02], [0.022 + s * 0.017, 0.03, 0.024], [0.022 + s * 0.022, 0.07, 0.026], [0.022 + s * 0.014, 0.108, 0.026]], 0.0068, 0xb8231f, 'gloss', { n: 7, len: 8 });
    k.cyl(0.004, -0.03, 0.062, 0.0042, 0.0042, 0.11, 0xd8a92e, 'gloss', { n: 6, r: [0.05, 0, -0.12] }).cyl(-0.03, -0.045, 0.06, 0.006, 0.006, 0.075, 0x2f6fa8, 'gloss', { n: 8, r: [-0.05, 0, 0.1] });
  },
  hammer(k) { // steel ring on a leather tab, the head resting on it
    k.box(0, -0.012, 0.0045, 0.052, 0.078, 0.007, TAN, 'hide', { b: 0.003 }).tor(0, -0.034, 0.038, 0.026, 0.0038, STEEL, 'steel', { r: [PI / 2, 0, 0], n: 20, m: 7 }); rivet(k, -0.015, -0.03, 0.009); rivet(k, 0.015, -0.03, 0.009);
    k.loft([{ y: -0.33, x: 0.011, z: 0.0145, p: 2.4 }, { y: -0.322, x: 0.0145, z: 0.018, p: 2.4 }, { y: -0.24, x: 0.0125, z: 0.0155, p: 2.4 }, { y: -0.185, x: 0.0135, z: 0.0165, p: 2.4 }], 0x1d2b4c, 'rub', { at: [0, 0, 0.038] }).loft([{ y: -0.19, x: 0.0115, z: 0.0145, p: 2.2 }, { y: -0.1, x: 0.0095, z: 0.0125, p: 2.2 }, { y: 0.004, x: 0.0095, z: 0.0135, p: 2.2 }], 0xb8894f, 'wood', { at: [0, 0, 0.038] });
    k.box(0.002, 0.008, 0.038, 0.034, 0.03, 0.026, 0x6d7276, 'steel', { b: 0.006 }).cyl(0.032, 0.009, 0.038, 0.0115, 0.0115, 0.034, 0x6d7276, 'steel', { ax: 'x', n: 14 }).cyl(0.053, 0.009, 0.038, 0.0155, 0.0148, 0.016, 0x9a9fa3, 'steel', { ax: 'x', n: 16 });
    for (const s of [-1, 1]) k.pipe([[-0.01, 0.012, 0.038 + s * 0.006], [-0.034, 0.012, 0.038 + s * 0.009], [-0.056, 0, 0.038 + s * 0.012], [-0.07, -0.022, 0.038 + s * 0.014]], 0.0062, 0x6d7276, 'steel', { n: 6, len: 8 });
  },
  tape(k) { k.pod(0, -0.012, 0.022, 0.037, 0.035, 0.02, 0xe3ab14, 'gloss', { e: 0.4, n: 20, m: 10 }).pod(0, -0.012, 0.0225, 0.0385, 0.0125, 0.0215, 0x15171a, 'rub', { e: 0.35, n: 20, m: 6 }).cyl(0, -0.004, 0.042, 0.017, 0.016, 0.004, 0x17191c, 'poly', { ax: 'z', n: 18 }).cyl(0, -0.004, 0.0435, 0.013, 0.013, 0.003, 0xdedbd0, 'paper', { ax: 'z', n: 18 }).box(0.038, -0.04, 0.022, 0.012, 0.012, 0.018, 0xc3c7ca, 'steel', { b: 0.002 }).box(0, 0.012, 0.003, 0.03, 0.05, 0.005, STEEL, 'steel', { b: 0.002 }); },
  pouch(k) { // closed by a flap with a brass stud
    const a = stuffed({ w: [[-0.1, 0.042], [0.01, 0.047]], d: [[-0.1, 0.026], [-0.05, 0.036], [0.01, 0.026]], y: [-0.1, 0.012], r: [0.022, 0.012, 0.012, 0.006], puff: 0.006, soft: 0.035 }), fl = (x, y, z) => meet(meet(a(x, y, z) - 0.0045, -0.052 - 0.012 * Math.cos(x * 34) - y, 0.004), -z, 0.003); leather(k, a, [-0.065, -0.12, -0.015], [0.065, 0.03, 0.06], 0.0075, 0x5b3a1f, 0); leather(k, fl, [-0.065, -0.08, -0.012], [0.065, 0.03, 0.062], 0.0065, 0x6b4526, 0); k.sph(0, -0.048, 0.046, 0.0065, 0xc79a3c, 'chrome', { n: 10, m: 6, s: [1, 1, 0.6] });
  },
  roll(k) { k.band(hang([[0, -0.052, 0.008], [0, -0.03, 0.005], [0, 0.012, 0.004]], [0, 0, 1], { step: 0.01 }), 0.022, 0.003, BLACK, 'web', { back: true }).lathe(0, -0.078, 0.008, [[0.036, 0], [0.05, 0], [0.0515, 0.0015], [0.0515, 0.0435], [0.05, 0.045], [0.036, 0.045]], 0x8f9599, 'gloss', { n: 26, r: [PI / 2, 0, 0], rough: 0.36, metal: 0.3 }).cyl(0, -0.078, 0.0305, 0.036, 0.036, 0.0455, 0x9a7a52, 'paper', { ax: 'z', n: 24, open: true, s: [-1, 1, 1] }); },
};
const RIG = [['nails', 1.4], ['hammer', -1.42], ['tape', -0.68], ['pouch', 2.55], ['roll', -2.5]], kits = {}, part = id => { let k = kits[id]; if (!k) { k = kits[id] = new Kit(true); PART[id](k); k.shade(0.7); } return k; };
// Places on an ellipse round the body, [position, outward], a from the front towards +x.
const round = (a, w, d) => [[Math.sin(a) * w, 0, Math.cos(a) * d - d], nrm([Math.sin(a) / w, 0, Math.cos(a) / d])];
const frame = (p, x, y, z) => new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...z)).setPosition(...p);
function toolbelt(k) { for (const [id, a] of RIG) { const [p, n] = round(a, 0.17, 0.125); k.put(part(id), frame(p, [n[2], 0, -n[0]], [0, 1, 0], n)); } }
// Dropped: the belt stands in a ring and the pouches lie around it.
function beltDown(k) {
  const w = 0.2, d = 0.155, ring = Array.from({ length: 41 }, (_, i) => { const a = 0.16 + i / 40 * 5.96, [p, n] = round(a, w - 0.006 + 0.008 * Math.sin(a * 3), d + 0.006 * Math.cos(a * 2 + 1)); p[1] = 0.027 + 0.004 * Math.sin(a * 2); return { p, n: nrm([n[0], 0.35 + 0.25 * Math.sin(a * 2 + 2), n[2]]) }; });
  k.band(ring, 0.05, 0.005, HIDE, 'hide', { back: true }); const tongue = hang([[0.03, 0.03, -0.003], [-0.03, 0.028, 0.004], [-0.085, 0.016, 0.03], [-0.12, 0.008, 0.075]], [[0, 0.3, 1], [0.3, 1, 0.6]], { step: 0.01 }); k.band(tongue, 0.046, 0.005, HIDE, 'hide', { back: true }); for (const u of [0.55, 0.68, 0.81]) at(k, tongue, u, k => k.cyl(0, 0.0052, 0, 0.0038, 0.0038, 0.001, 0x0c0805, 'hide', { n: 8 }));
  for (const y of [-0.026, 0.026]) k.box(0.022, 0.03 + y, 0.006, 0.05, 0.006, 0.006, STEEL, 'steel', { b: 0.002 }); for (const x of [-0.002, 0.046]) k.box(x, 0.03, 0.006, 0.006, 0.058, 0.006, STEEL, 'steel', { b: 0.002 }); k.box(0.02, 0.03, 0.011, 0.05, 0.005, 0.004, STEEL, 'steel', { b: 0.0015 });
  for (const [id, a, y = 0.004, turn = 0] of [['nails', 1.35, 0.004, 0.12], ['hammer', -1.3, 0.004, -1.4], ['tape', -0.72, 0.005, 0.2], ['pouch', 2.5, 0.004, -0.2], ['roll', -2.95, 0.003, 0.3]]) { const [p, n] = round(a, w + 0.012, d + 0.012), c = Math.cos(turn), s = Math.sin(turn), N = [n[0] * c + n[2] * s, 0, n[2] * c - n[0] * s]; p[1] = y; k.put(part(id), frame(p, [N[2], 0, -N[0]], [-N[0], 0, -N[2]], [0, 1, 0])); }
}

// ---------- worn, dropped and as an icon ----------
const pad = (k, pts, face, col, w = 0.056) => k.band(hang(pts, face, { step: 0.012 }), u => w * (1 - 0.25 * u), 0.013, col, 'nylon', { back: true });
// Shoulder straps of a pack that lies on its back, its top towards -z.
const splay = (k, col, y0, y1) => { for (const s of [-1, 1]) { const j = s > 0 ? 0 : 0.03; pad(k, [[s * 0.05, 0.004, -y0 + 0.01], [s * (0.15 + j), 0.005, -y0 - 0.055 + j], [s * 0.235, 0.004, -y0 + 0.03 - j], [s * (0.255 - j), 0.003, -y0 + 0.16]], [0, 1, 0], col); k.band(hang([[s * (0.257 - j), 0.004, -y0 + 0.14], [s * (0.25 + j), 0.003, -y0 + 0.24], [s * 0.2, 0.003, -y1 - 0.08], [s * 0.12, 0.004, -y1 - 0.04]], [0, 1, 0]), 0.022, 0.003, BLACK, 'web', { back: true }); } };
// Shoulder straps behind a pack that stands.
const behind = (k, col, y0, y1) => { for (const s of [-1, 1]) { pad(k, [[s * 0.055, y0, 0.002], [s * 0.066, y0 - 0.03, -0.026], [s * 0.08, (y0 + y1) / 2 + 0.03, -0.045], [s * 0.095, (y0 + y1) / 2 - 0.05, -0.034]], [0, 0, -1], col); k.band(hang([[s * 0.094, (y0 + y1) / 2 - 0.035, -0.036], [s * 0.11, (y0 + y1) / 2 - 0.12, -0.022], [s * 0.128, y1, 0.003]], [0, 0, -1]), 0.022, 0.003, BLACK, 'web', { back: true }); } };
const FLAT = M4(0, 0, 0, -PI / 2), BAG = {
  daypack: { draw: daypack, strap: 0x1f3552, hooks: [[0.055, 0.07, 0], [0.125, -0.31, -0.02]], down: (k, b) => { k.put(b, FLAT); splay(k, 0x1f3552, 0.08, -0.33); } },
  hikepack: { draw: hikepack, strap: 0x2a2d31, hooks: [[0.065, 0.06, 0], [0.125, -0.3, -0.02]], down: (k, b) => { k.put(b, FLAT); splay(k, 0x2a2d31, 0.06, -0.33); } },
  schoolbag: { draw: schoolbag, strap: 0x1f2a44, hooks: [[0.06, 0.06, 0], [0.13, -0.3, -0.02]], down: (k, b) => { k.put(b); behind(k, 0x1f2a44, 0.07, -0.31); } },
  duffel: { draw: duffel, strap: 0x17191c, hooks: [[0.27, 0.018, -0.173]], down: (k, b) => { k.put(b); const y = -0.241, p = hang([[-0.27, 0.03, 0.178], [-0.245, 0.02, 0.225], [-0.2, -0.09, 0.283], [-0.13, -0.2, 0.31], [-0.03, y, 0.35], [0.08, y, 0.375], [0.17, y + 0.01, 0.335], [0.21, -0.13, 0.29], [0.25, 0.015, 0.228], [0.27, 0.03, 0.178]], [[0, 0.7, 0.7], [0, 0.25, 1], [0, 0.6, 0.8], [0, 1, 0.1], [0, 1, 0], [0, 0.6, 0.8], [0, 0.25, 1], [0, 0.7, 0.7]]); k.band(p, 0.032, 0.003, 0x17191c, 'web', { back: true }); k.band(p.slice(Math.round(p.length * 0.42), Math.round(p.length * 0.6)), 0.052, 0.011, 0x24272b, 'nylon', { back: true }); } },
  rwbbag: { draw: rwbbag, strap: 0x14181f, hooks: [[0.085, 0.08, -0.095]], down: (k, b) => k.put(b, M4(0, 0, 0, 0, 0, 0, 0.78)) }, // drawn larger again on the ground, like all light things
  bumbag: { draw: bumbag, front: true, strap: BLACK, hooks: [[0.156, 0, -0.03]], down: (k, b) => { k.put(b, FLAT); k.band(hang([[0.13, 0.003, 0.002], [0.185, 0.003, -0.012], [0.235, 0.004, -0.07], [0.2, 0.003, -0.15], [0.09, 0.004, -0.185], [-0.02, 0.003, -0.165], [-0.11, 0.004, -0.19], [-0.2, 0.003, -0.15], [-0.225, 0.004, -0.06], [-0.18, 0.003, -0.01], [-0.13, 0.003, 0.002]], [0, 1, 0]), 0.026, 0.003, BLACK, 'web', { back: true }); k.box(0.03, 0.008, -0.172, 0.05, 0.012, 0.036, 0x0d0f11, 'poly', { b: 0.004, r: [0, 0.12, 0] }); } },
  toolbelt: { draw: toolbelt, front: true, strap: HIDE, hooks: [], down: beltDown, ic: [0.95, -0.35, 0] },
};
// worn: how it sits on a body: metres, y up, z out of the chest, the wearer's left at +x; the origin between the shoulder blades (the bag behind it) or at the belt buckle.
// down: as it lies on the ground, the lowest point at y = 0. hooks: where straps start, for one side. No straps are drawn on the worn one: they follow the body, see chars.js.
export function makeBag(id) {
  const o = BAG[id], b = new Kit(true), worn = new Kit(true), down = new Kit(true); o.draw(b); if (id !== 'toolbelt') b.shade(); worn.put(b, M4(0, 0, 0, 0, o.front ? 0 : PI)); o.down(down, b);
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; down.p.forEach((v, i) => { const a = i % 3; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }); const c = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]; for (let i = 0; i < down.p.length; i++) down.p[i] -= c[i % 3];
  return { worn, down, show: id === 'toolbelt' ? down : b, ic: o.ic || [0.42, -0.6, 0], strap: o.strap, hooks: o.hooks };
}
