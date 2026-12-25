import { lerp, clamp, smooth } from './math.js?v=82e995fe7a';
import { normals } from './body.js?v=82e995fe7a';

const P = (key, label, min, max, step, unit) => ({ key, label, min, max, step, unit });
const BRIM = (a, b) => P('brim', 'Brim', a, b, .5, 'cm'), HEIGHT = (a, b) => P('height', 'Crown height', a, b, .5, 'cm'), TILT = P('tilt', 'Tilt back', -12, 25, 1, '°'), SLOPE = P('slope', 'Brim droop', -20, 60, 1, '°');

/** Lengths in centimetres, angles in degrees. flat: how square the crown is; taper: its width at the top; dent, pinch: pressed creases in metres and share. */
export const HATS = {
  sun: { name: 'Sun hat', fabric: 'linen', band: 2.6, flat: 2.6, taper: .93, wave: .013, params: [BRIM(6, 20), SLOPE, HEIGHT(9.5, 15), TILT], def: { brim: 12, slope: 14, height: 10.5, tilt: 4 } },
  fedora: { name: 'Fedora', fabric: 'melton', band: 3.6, flat: 4.5, taper: .84, dent: .017, pinch: .2, snap: 1, params: [BRIM(3, 11), SLOPE, HEIGHT(10.5, 16), TILT], def: { brim: 6, slope: 3, height: 12.5, tilt: 2 } },
  bucket: { name: 'Bucket hat', fabric: 'cotton', band: 0, flat: 3.6, taper: .9, params: [BRIM(3, 9), SLOPE, HEIGHT(9.5, 14), TILT], def: { brim: 5.5, slope: 42, height: 10, tilt: 0 } },
  cap: { name: 'Cap', fabric: 'cotton', band: 0, flat: 2.3, taper: 1, peak: 1.02, panels: 6, params: [P('brim', 'Peak', 4, 10, .5, 'cm'), P('slope', 'Peak droop', -5, 45, 1, '°'), HEIGHT(9.5, 14), TILT], def: { brim: 7, slope: 16, height: 10.5, tilt: 0 } },
  beanie: { name: 'Beanie', fabric: 'wool', flat: 2.1, taper: 1, ribs: 42, params: [P('brim', 'Fold', 2, 8, .5, 'cm'), HEIGHT(9.5, 20), TILT], def: { brim: 5, height: 12, tilt: 8 } },
};
const TAU = Math.PI * 2, COLS = 168;

/** One hat, shaped round the head of the resting body and carried by the head bone. */
export class Hat {
  constructor(body, type, params) {
    const S = HATS[type], o = { ...S.def, ...params }, { rest, a, meta } = body, bone = this.bone = body.bi.head, J = this.joint = body.joint('head'), V = [];
    for (let v = 0; v < meta.bodyVerts; v++) if (a.skinIndex[v * 4] === bone) V.push([rest[v * 3], rest[v * 3 + 1], rest[v * 3 + 2]]);
    const top = Math.max(...V.map(p => p[1])), size = (top - J[1]) / .14, line = top - .083 * size, H = o.height / 100 * size, W = o.brim / 100 * size, near = V.filter(p => Math.abs(p[1] - line) < .012), zs = near.map(p => p[2]), cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    // how far the head reaches in each direction, level by level
    const LV = 14, reach = Array.from({ length: LV }, (_, l) => { const y = lerp(line - .02, top, l / (LV - 1)), R = V.filter(p => Math.abs(p[1] - y) < .009 * size); return Array.from({ length: COLS + 1 }, (_, i) => { const t = i / COLS * TAU, s = Math.sin(t), c = Math.cos(t); let m = 0; for (const p of R) m = Math.max(m, p[0] * s + (p[2] - cz) * c); return m; }); });
    const skull = (i, y) => { const l = clamp((y - line + .02) / (top - line + .02), 0, 1) * (LV - 1), k = Math.min(LV - 2, l | 0); return lerp(reach[k][i], reach[k + 1][i], l - k); };
    const pos = [], uv = [], edge = [], trim = [], idx = [], gap = .005;
    /** A sheet of rows by columns; f gives radius, height and what the shader needs. Rows run downwards or outwards, so the outside faces out. */
    const sheet = (rows, f) => {
      const at = pos.length / 3, run = new Float64Array(COLS + 1);
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= COLS; i++) {
        const t = (i % COLS) / COLS * TAU, q = f(j / rows, t, i), x = Math.sin(t) * q.r * (q.sx ?? 1), z = cz + Math.cos(t) * q.r, n = pos.length; pos.push(x, q.y, z);
        if (j) { const b = n - (COLS + 1) * 3; run[i] += Math.hypot(x - pos[b], q.y - pos[b + 1], z - pos[b + 2]); } uv.push((i / COLS - .5) * TAU * .09 * size, -run[i]); edge.push(q.seam ?? .1, q.hem ?? .1); trim.push(q.trim ? 1 : 0);
      }
      for (let j = 0; j < rows; j++) for (let i = 0; i < COLS; i++) { const p = at + j * (COLS + 1) + i, q = p + COLS + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
    };
    const rib = t => S.ribs ? .0011 * Math.cos(t * S.ribs) : 0, base = i => skull(i, line) + gap, band = (S.band || 0) / 100 * size;
    const crown = (u, t, i) => {
      const f = u * Math.PI / 2, e = 2 / S.flat, h = Math.max(0, Math.cos(f)) ** e, w = Math.sin(f) ** e; let y = line + H * h, r = base(i) * w * lerp(1, S.taper, h);
      const x = Math.sin(t) * r, z = Math.cos(t) * r, front = smooth(-.02, .08, z); if (S.dent) y -= S.dent * size * Math.exp(-((x / .024 / size) ** 2)) * smooth(.45, .95, h) * lerp(.55, 1, front);
      const sx = S.pinch ? 1 - S.pinch * front * smooth(.25, .85, h) * smooth(0, .03, Math.abs(z)) : 1;
      if (y < top) r = Math.max(r, (skull(i, y) + gap * .7) * smooth(1, .8, h));
      return { r: r + rib(t) * smooth(0, .3, w), y: Math.max(y, h > .8 ? top + .003 : -9), sx, trim: 0, seam: S.panels ? Math.abs(((t / TAU * S.panels) % 1 + 1.5) % 1 - .5) / S.panels * TAU * r : .1 };
    };
    sheet(40, crown);
    if (band) sheet(4, (u, t, i) => { const y = line + band * (1 - u); let lo = 0, hi = 1; for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2; crown(m, t, i).y > y ? lo = m : hi = m; } const c = crown(hi, t, i); return { r: c.r + .0018, y, sx: c.sx, trim: 1, hem: Math.min(u, 1 - u) * band + .0045 }; });
    if (S.ribs) {
      const fold = W, puff = u => .0075 * Math.min(1, 6 * u, 6 * (1 - u)) ** .5;
      sheet(12, (u, t, i) => { const y = line - .004 + fold * (1 - u); return { r: Math.max(base(i), Math.min(skull(i, y) + gap, base(i) + .01)) + puff(u) + rib(t) * 1.4, y, hem: .1 }; });
    } else {
      const slope = o.slope * Math.PI / 180, wide = t => { if (!S.peak) return W; const d = Math.abs(t > Math.PI ? t - TAU : t) / S.peak; return d < 1 ? W * Math.sqrt(1 - d ** 2.4) : 0; };
      sheet(16, (u, t, i) => {
        const w = wide(t), c = Math.cos(t), a = slope + (S.snap ? lerp(-.55, .22, smooth(-.7, .8, c)) * u : 0) + (S.peak ? .35 * Math.sin(t) ** 2 * 2 : 0), wave = S.wave ? S.wave * size * u * u * (Math.sin(t * 3 + .6) + .6 * Math.sin(t * 5 + 2.1)) : 0;
        return { r: base(i) + w * u * Math.cos(a), y: line - w * u * Math.sin(a) + wave, hem: w * (1 - u) + (w ? 0 : .1) };
      });
    }
    // tilt about the middle of the head
    const k = o.tilt * Math.PI / 180, C = Math.cos(k), D = Math.sin(k); for (let i = 0; i < pos.length; i += 3) { const y = pos[i + 1] - line, z = pos[i + 2] - cz; pos[i + 1] = line + y * C + z * D; pos[i + 2] = cz - y * D + z * C; }
    const n = this.n = pos.length / 3; this.rest = Float32Array.from(pos); this.index = Uint32Array.from(idx); this.uv = Float32Array.from(uv); this.tex = this.uv; this.edge = Float32Array.from(edge); this.trim = Float32Array.from(trim); this.pos = new Float32Array(n * 3); this.nrm = new Float32Array(n * 3);
    const N = this.rn = normals(this.rest, this.index, new Float32Array(n * 3));
    for (let j = 0; j < n; j += COLS + 1) for (let c = 0, a = j * 3, b = (j + COLS) * 3; c < 3; c++) N[a + c] = N[b + c] = N[a + c] + N[b + c]; // the sheet closes on itself
    for (let i = 0; i < n * 3; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]); if (l < 1e-6) { N[i + 1] = 1; continue; } N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
    for (let i = 0; i <= COLS; i++) { N[i * 3] = 0; N[i * 3 + 1] = 1; N[i * 3 + 2] = 0; }
  }

  /** M: head matrix (3x4, rotation and joint position). */
  pose(M) {
    const { n, rest: q, rn, pos, nrm, joint: J } = this;
    for (let i = 0; i < n * 3; i += 3) for (let r = 0; r < 3; r++) { const a = M[r * 4], b = M[r * 4 + 1], c = M[r * 4 + 2]; pos[i + r] = a * (q[i] - J[0]) + b * (q[i + 1] - J[1]) + c * (q[i + 2] - J[2]) + M[r * 4 + 3]; nrm[i + r] = a * rn[i] + b * rn[i + 1] + c * rn[i + 2]; }
  }
}
