import { lerp, smooth, clamp } from './math.js?v=0cd454fef7';

const LEVEL = .01, TYPES = { int16: Int16Array, uint16: Uint16Array, float32: Float32Array, uint8: Uint8Array, int8: Int8Array };

/**
 * How the feminine figure differs from MakeHuman's, whose shoulders are wider and higher and whose hips are wider than those of the women measured
 * in Japan, Korea, China and Hong Kong (HANDOFF, "Shoulders and hips"). Shares of the width across the upper arms and the hips; drop in metres.
 */
const NATURAL = { shoulders: .92, hips: .945, drop: .016 };

export class Body {
  constructor(meta, buf) {
    this.meta = meta;
    this.n = meta.verts;
    this.nb = meta.bones.length;
    this.bi = Object.fromEntries(meta.bones.map((b, i) => [b, i]));
    this.a = {};
    for (const [k, d] of Object.entries(meta.arrays)) this.a[k] = new TYPES[d.type](buf, d.offset, d.length);
    this.tris = this.a.tris;
    this.rest = new Float32Array(this.n * 3);
    this.joints = new Float32Array(this.nb * 3);
    this.pos = new Float32Array(this.n * 3);
    this.nrm = new Float32Array(this.n * 3);
    // vertex -> triangles (CSR)
    const T = this.tris, c = this.vtStart = new Uint32Array(this.n + 1);
    for (const v of T) c[v + 1]++;
    for (let i = 0; i < this.n; i++) c[i + 1] += c[i];
    this.vt = new Uint32Array(T.length);
    const at = c.slice();
    for (let i = 0; i < T.length; i++) this.vt[at[T[i]]++] = i / 3 | 0;
    const seg = this.meta.bones.map(b => /^(lowerarm|wrist|finger)/.test(b) ? 1 : /^upperarm|^shoulder/.test(b) ? 2 : /leg|foot|toes/.test(b) ? (b.endsWith('L') ? 3 : 4) : /^head|^neck/.test(b) ? 5 : 0);
    this.region = Uint8Array.from({ length: this.n }, (_, i) => seg[this.a.skinIndex[i * 4]]);
    this.torsoW = Float32Array.from({ length: this.n }, (_, i) => {
      let w = 0; for (let k = 0; k < 4; k++) if (seg[this.a.skinIndex[i * 4 + k]] === 0) w += this.a.skinWeight[i * 4 + k]; return w / 255;
    });
    // how much each point belongs to the arms, and to the trunk: what is left is head and legs
    this.isArm = meta.bones.map(b => /^(upperarm|lowerarm|wrist|finger)/.test(b)); const trunk = meta.bones.map(b => /^(root|spine|clavicle|shoulder)/.test(b));
    const share = set => Float32Array.from({ length: this.n }, (_, i) => { let w = 0; for (let k = 0; k < 4; k++) if (set[this.a.skinIndex[i * 4 + k]]) w += this.a.skinWeight[i * 4 + k]; return w / 255; });
    this.armW = share(this.isArm); this.trunkW = share(trunk);
  }

  joint(name, out = this.joints) { const i = this.bi[name] * 3; return [out[i], out[i + 1], out[i + 2]]; }

  /** sex 0 feminine .. 1 masculine; weight, muscle -1..1; legs, head, shoulders are scale factors */
  shape({ sex = 0, weight = 0, muscle = 0, legs = 1, head = 1, shoulders = 1 } = {}) {
    const { a, rest, joints } = this, S = this.meta.scale;
    const w = [];
    for (const [g, k] of [['f', 1 - sex], ['m', sex]])
      w.push([g + '_base', k], [g + '_heavy', k * Math.max(weight, 0)], [g + '_light', k * Math.max(-weight, 0)],
        [g + '_strong', k * Math.max(muscle, 0)], [g + '_slight', k * Math.max(-muscle, 0)]);
    rest.fill(0); joints.fill(0);
    for (const [k, x] of w) {
      if (!x) continue;
      const p = a['p_' + k], j = a['j_' + k];
      for (let i = 0; i < p.length; i++) rest[i] += p[i] * x / S;
      for (let i = 0; i < j.length; i++) joints[i] += j[i] * x;
    }
    this.widths(shoulders * lerp(NATURAL.shoulders, 1, sex), lerp(NATURAL.hips, 1, sex), NATURAL.drop * (1 - sex));
    const hip = this.joint('upperleg01.L')[1], [hx, hy, hz] = this.joint('neck03');
    const hb = this.bi.head, nb = this.bi.neck03;
    const stretch = (arr, i, hw) => {
      if (hw && head !== 1) {
        const s = lerp(1, head, hw);
        arr[i] = hx + (arr[i] - hx) * s; arr[i + 1] = hy + (arr[i + 1] - hy) * s; arr[i + 2] = hz + (arr[i + 2] - hz) * s;
      }
      arr[i + 1] = arr[i + 1] < hip ? arr[i + 1] * legs : arr[i + 1] + hip * (legs - 1);
    };
    for (let v = 0; v < this.n; v++) {
      let hw = 0;
      for (let k = 0; k < 4; k++) { const b = a.skinIndex[v * 4 + k]; if (b === hb) hw += a.skinWeight[v * 4 + k] / 255; else if (b === nb) hw += a.skinWeight[v * 4 + k] / 510; }
      stretch(rest, v * 3, hw);
    }
    for (let b = 0; b < this.nb; b++) stretch(joints, b * 3, b === hb ? 1 : b === nb ? .5 : 0);
    let lo = 9, hi = -9;
    for (let v = 0; v < this.meta.bodyVerts; v++) { const y = rest[v * 3 + 1]; if (y < lo) lo = y; if (y > hi) hi = y; }
    for (let v = 0; v < this.n; v++) rest[v * 3 + 1] -= lo;
    for (let b = 0; b < this.nb; b++) joints[b * 3 + 1] -= lo;
    this.height = hi - lo;
    this._slices = new Map(); this._levels = null;
    normals(rest, this.tris, this.restNrm ||= new Float32Array(this.n * 3));
    return this;
  }

  /**
   * Sets the width across the upper arms and the hips, and lowers the shoulders by drop. The arms move sideways whole, so they keep their thickness, and the
   * trunk gives way evenly between the neck and the arm, fading out down the ribs. The leg joints stay, so the feet do too.
   */
  widths(shoulders, hips, drop) {
    const { rest, joints, armW, trunkW, isArm } = this, S = this.joint('upperarm01.L'), hip = this.joint('upperleg01.L')[1], knee = this.joint('lowerleg01.L')[1], NECK = .04;
    const move = this.spread = S[0] * 1.37 * (shoulders - 1); // from the joint to the outside of the arm is another 37%
    const pull = (x, y) => clamp((Math.abs(x) - NECK) / (S[0] - NECK), 0, 1) * smooth(S[1] - .15, S[1] - .02, y);
    for (let v = 0, i = 0; v < this.n; v++, i += 3) {
      const x = rest[i], y = rest[i + 1], at = hips === 1 ? 0 : smooth(knee, hip - .08, y) * smooth(hip + .16, hip - .02, y) * (1 - armW[v]);
      const go = armW[v] + trunkW[v] * pull(x, y); rest[i] = x * (1 + (hips - 1) * at) + Math.sign(x) * move * go; rest[i + 1] = y - drop * go;
    }
    for (let b = 0, i = 0; b < this.nb; b++, i += 3) {
      if (!isArm[b] && !/^(clav|should)/.test(this.meta.bones[b])) continue;
      const go = isArm[b] ? 1 : pull(joints[i], joints[i + 1]); joints[i] += Math.sign(joints[i]) * move * go; joints[i + 1] -= drop * go;
    }
  }

  /** M: per bone row-major 3x4 (rotation, posed joint position). Fills pos and nrm. */
  skin(M, pos = this.pos, nrm = this.nrm) {
    const { rest, joints, n } = this, { skinIndex: si, skinWeight: sw } = this.a;
    const T = this._t ||= new Float32Array(this.nb * 12);
    for (let b = 0, o = 0; b < this.nb; b++, o += 12) {
      const x = joints[b * 3], y = joints[b * 3 + 1], z = joints[b * 3 + 2];
      for (let r = 0; r < 3; r++) {
        const q = o + r * 4;
        T[q] = M[q]; T[q + 1] = M[q + 1]; T[q + 2] = M[q + 2];
        T[q + 3] = M[q + 3] - M[q] * x - M[q + 1] * y - M[q + 2] * z;
      }
    }
    for (let v = 0; v < n; v++) {
      let a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0, j = 0, p = 0, q = 0, r = 0;
      for (let k = v * 4, z = k + 4; k < z; k++) {
        const w = sw[k] / 255; if (!w) break; const o = si[k] * 12;
        a += T[o] * w; b += T[o + 1] * w; c += T[o + 2] * w; d += T[o + 3] * w; e += T[o + 4] * w; f += T[o + 5] * w; g += T[o + 6] * w; h += T[o + 7] * w; j += T[o + 8] * w; p += T[o + 9] * w; q += T[o + 10] * w; r += T[o + 11] * w;
      }
      const i = v * 3, x = rest[i], y = rest[i + 1], z = rest[i + 2];
      pos[i] = a * x + b * y + c * z + d;
      pos[i + 1] = e * x + f * y + g * z + h;
      pos[i + 2] = j * x + p * y + q * z + r;
    }
    normals(pos, this.tris, nrm);
  }

  /** The triangles that reach into each centimetre of height, so that a slice looks at those alone. */
  levels() {
    if (this._levels) return this._levels; const { rest, tris } = this, n = Math.ceil(this.height / LEVEL) + 2, from = new Uint32Array(n + 1), lo = new Uint16Array(tris.length / 3), hi = new Uint16Array(tris.length / 3), at = y => Math.max(0, Math.min(n - 1, Math.floor(y / LEVEL)));
    for (let t = 0, k = 0; t < tris.length; t += 3, k++) { const a = rest[tris[t] * 3 + 1], b = rest[tris[t + 1] * 3 + 1], c = rest[tris[t + 2] * 3 + 1]; lo[k] = at(Math.min(a, b, c)); hi[k] = at(Math.max(a, b, c)); for (let l = lo[k]; l <= hi[k]; l++) from[l + 1]++; }
    for (let l = 0; l < n; l++) from[l + 1] += from[l]; const next = from.slice(), list = new Uint32Array(from[n]); for (let k = 0; k < lo.length; k++) for (let l = lo[k]; l <= hi[k]; l++) list[next[l]++] = k * 3;
    return this._levels = { from, list };
  }

  /**
   * Horizontal slice of the rest body as a tape would go round it: the convex
   * hull of the crossing points, as a closed polyline with arc length.
   * part: 'torso' | 'legL' | 'legR' | 'neck'
   */
  slice(y, part = 'torso') {
    const key = part + Math.round(y * 400);
    let s = this._slices.get(key);
    if (s) return s;
    const want = part === 'torso' ? r => r === 0 || r === 3 || r === 4 : part === 'neck' ? r => r === 5 || r === 0 : part === 'legL' ? r => r === 3 : r => r === 4;
    const pts = [], { rest, tris, region } = this, { from, list } = this.levels(), l = Math.floor(y / LEVEL);
    for (let i = from[l] ?? 0, z = from[l + 1] ?? 0; i < z; i++) {
      const t = list[i]; if (!want(region[tris[t]]) || !want(region[tris[t + 1]]) || !want(region[tris[t + 2]])) continue;
      for (let e = 0; e < 3; e++) {
        const a = tris[t + e] * 3, b = tris[t + (e + 1) % 3] * 3, ya = rest[a + 1] - y, yb = rest[b + 1] - y;
        if (ya * yb < 0) { const k = ya / (ya - yb); pts.push([lerp(rest[a], rest[b], k), lerp(rest[a + 2], rest[b + 2], k)]); }
      }
    }
    s = pts.length > 5 ? new Loop(hull(pts)) : null;
    this._slices.set(key, s);
    return s;
  }

  /** Cross-section radius of a limb: mean distance from the bone axis near point c. */
  limbRadius(c, dir, bones) {
    const set = new Set(bones.map(b => this.bi[b])), { rest } = this; let s = 0, n = 0, mx = 0;
    for (let v = 0; v < this.meta.bodyVerts; v++) {
      if (!set.has(this.a.skinIndex[v * 4])) continue;
      const x = rest[v * 3] - c[0], y = rest[v * 3 + 1] - c[1], z = rest[v * 3 + 2] - c[2], h = x * dir[0] + y * dir[1] + z * dir[2];
      if (Math.abs(h) > .015) continue;
      const r = Math.sqrt(Math.max(0, x * x + y * y + z * z - h * h)); s += r; n++; mx = Math.max(mx, r);
    }
    return n ? { mean: s / n, max: mx } : { mean: .04, max: .05 };
  }

  measure() {
    const J = n => this.joint(n), sh = J('upperarm01.L'), hip = J('upperleg01.L'), chestY = J('spine02')[1];
    const per = (y, p) => this.slice(y, p)?.len ?? 0;
    const scan = (y0, y1, f) => { let b = null; for (let y = y0; y <= y1; y += .01) { const c = per(y); if (c && (!b || f(c, b.c))) b = { y, c }; } return b; };
    const crotch = this.crotchY(), underarm = sh[1] - .075;
    const waist = scan(lerp(hip[1], underarm, .35), lerp(hip[1], underarm, .72), (a, b) => a < b);
    const hips = scan(crotch + .01, waist.y - .08, (a, b) => a > b);
    const bust = scan(lerp(waist.y, underarm, .45), underarm - .015, (a, b) => a > b);
    const nk = J('neck01');
    let neck = null;
    for (let y = nk[1]; y < nk[1] + .1; y += .01) { const c = per(y, 'neck'); if (c && (!neck || c < neck.c)) neck = { y, c }; }
    return { waist, hips, bust, neck, crotch, underarm, shoulder: sh, hip, height: this.height, chestY };
  }

  crotchY() {
    let y = this.joint('upperleg01.L')[1];
    const m = this.meta.bodyVerts; let best = 9;
    for (let v = 0; v < m; v++) if (Math.abs(this.rest[v * 3]) < .004 && this.rest[v * 3 + 1] > y * .6 && this.rest[v * 3 + 1] < best) best = this.rest[v * 3 + 1];
    return best;
  }
}

export function normals(pos, tris, out) {
  out.fill(0);
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    out[a] += x; out[a + 1] += y; out[a + 2] += z;
    out[b] += x; out[b + 1] += y; out[b + 2] += z;
    out[c] += x; out[c + 1] += y; out[c + 2] += z;
  }
  for (let i = 0; i < out.length; i += 3) {
    const l = 1 / (Math.sqrt(out[i] * out[i] + out[i + 1] * out[i + 1] + out[i + 2] * out[i + 2]) || 1);
    out[i] *= l; out[i + 1] *= l; out[i + 2] *= l;
  }
  return out;
}

export function hull(p) {
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = q => { const h = []; for (const c of q) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (c[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (c[0] - h.at(-2)[0]) <= 0) h.pop(); h.push(c); } h.pop(); return h; };
  return half(p).concat(half(p.slice().reverse()));
}

/** Closed x/z polyline, parametrised by arc length from the front centre, positive towards +x. */
export class Loop {
  constructor(h) {
    let cx = 0, cz = 0; for (const [x, z] of h) { cx += x; cz += z; }
    this.cx = cx / h.length; this.cz = cz / h.length;
    const N = 96, R = [], H = h.length, X = Float64Array.from(h, p => p[0] - this.cx), Z = Float64Array.from(h, p => p[1] - this.cz), EX = X.map((_, j) => h[(j + 1) % H][0] - h[j][0]), EZ = Z.map((_, j) => h[(j + 1) % H][1] - h[j][1]);
    for (let i = 0; i < N; i++) {
      const a = i / N * 2 * Math.PI, dx = Math.sin(a), dz = Math.cos(a); let r = 0;
      for (let j = 0; j < H; j++) {
        const ex = EX[j], ez = EZ[j], det = dx * -ez + ex * dz;
        if (Math.abs(det) < 1e-12) continue;
        const px = X[j], pz = Z[j], t = (px * -ez + ex * pz) / det, u = (dx * pz - dz * px) / det;
        if (t > r && u >= -1e-6 && u <= 1 + 1e-6) r = t;
      }
      R.push(r);
    }
    this.R = R;
    const s = this.s = [0];
    const at = i => { const a = i / N * 2 * Math.PI; return [Math.sin(a) * R[i % N], Math.cos(a) * R[i % N]]; };
    for (let i = 0; i < N; i++) { const p = at(i), q = at(i + 1); s.push(s[i] + Math.hypot(p[0] - q[0], p[1] - q[1])); }
    this.len = s[N];
    this.front = this.cz + R[0]; this.back = this.cz - R[N / 2]; this.side = this.cx + R[N / 4];
  }
  /** Angle at a signed fraction of the full loop; 0 is front centre, .25 about +x. */
  angle(f) { const N = 96, t = ((f % 1) + 1) % 1 * this.len; let i = 0; while (i < N - 1 && this.s[i + 1] < t) i++; return (i + (t - this.s[i]) / (this.s[i + 1] - this.s[i])) / N * 2 * Math.PI; }
  radius(a) { const N = 96, t = ((a / (2 * Math.PI) % 1) + 1) % 1 * N, i = t | 0; return lerp(this.R[i % N], this.R[(i + 1) % N], t - i); }
  /** Point at loop fraction f, pushed out by d: [x, z] */
  at(f, d = 0) { const a = this.angle(f), r = this.radius(a) + d; return [this.cx + Math.sin(a) * r, this.cz + Math.cos(a) * r]; }
}
