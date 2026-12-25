const N = 32, AIR = 1.225, PRESS = 1.2, SKIN = .06, TILT = .4, RISE = .5; // wind picks up and drops over about a second

/** Tileable curl noise, unit strength: eddies that swirl without piling air up anywhere. */
let eddies; const field = () => {
  if (eddies) return eddies; const V = new Float32Array(N * N * N * 3); let s = 1, P = new Float32Array(V.length), m = 0;
  for (let i = 0; i < P.length; i++) { s = Math.imul(s ^ s >>> 15, 2246822519) + 1013904223 | 0; P[i] = (s >>> 8) / 16777216 * 2 - 1; }
  const at = (i, j, k) => ((i + N & 31) * N + (j + N & 31)) * N + (k + N & 31);
  for (let pass = 0; pass < 2; pass++) { const Q = P.slice(); for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) for (let c = 0; c < 3; c++) { let a = 0; for (let d = 0; d < 27; d++) a += Q[at(i + d % 3 - 1, j + (d / 3 | 0) % 3 - 1, k + (d / 9 | 0) - 1) * 3 + c]; P[at(i, j, k) * 3 + c] = a; } }
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) {
    const D = (c, a) => P[at(i + (a === 0), j + (a === 1), k + (a === 2)) * 3 + c] - P[at(i - (a === 0), j - (a === 1), k - (a === 2)) * 3 + c], o = at(i, j, k) * 3;
    V[o] = D(2, 1) - D(1, 2); V[o + 1] = D(0, 2) - D(2, 0); V[o + 2] = D(1, 0) - D(0, 1); m += V[o] ** 2 + V[o + 1] ** 2 + V[o + 2] ** 2;
  }
  m = Math.sqrt(m / V.length); for (let i = 0; i < V.length; i++) V[i] /= m; return eddies = V;
};
const T = new Float64Array(3);
const eddy = (V, x, y, z) => {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k; let u = 0, v = 0, w = 0;
  for (let q = 0; q < 8; q++) { const f = (q & 1 ? a : 1 - a) * (q & 2 ? b : 1 - b) * (q & 4 ? c : 1 - c), o = (((i + (q & 1) & 31) * N + (j + (q >> 1 & 1) & 31)) * N + (k + (q >> 2) & 31)) * 3; u += V[o] * f; v += V[o + 1] * f; w += V[o + 2] * f; }
  T[0] = u; T[1] = v; T[2] = w; return T;
};
const ss = (a, b, t) => { t = (t - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const CELL = .028, ACROSS = 72, UP = 80;

/**
 * Air on cloth. Every triangle feels the wind relative to its own motion: pressure along its normal and
 * a little drag along its surface. Gusts are swirls carried along by the wind, so they sweep across the
 * figure, and cloth in the lee of the body or behind other cloth is sheltered.
 */
export class Wind {
  /** Buffers for a new set of garments; area is each triangle's size on the flat pattern. */
  load(C) {
    const { n, tri } = C, A = this.area = new Float32Array(tri.length / 3); this.lee = new Float32Array(n).fill(1); this.F = new Float64Array(n * 3); this.K = new Float64Array(n); this.blown = 0; let k = 0;
    for (const { mesh: { uv, rtri: R } } of C.garments) for (let t = 0; t < R.length; t += 3) { const a = R[t] * 2, b = R[t + 1] * 2, c = R[t + 2] * 2; A[k++] = Math.abs((uv[b] - uv[a]) * (uv[c + 1] - uv[a + 1]) - (uv[b + 1] - uv[a + 1]) * (uv[c] - uv[a])) / 2; }
  }

  /** Looks at the figure along the wind and notes how far behind something each piece of cloth hangs. */
  shelter(C, ex, ez) {
    const { x, n, b1, body } = C, D = this.depth ||= [0, 0].map(() => new Float32Array(ACROSS * UP)), { lee } = this, cov = C.cover || null;
    for (const [d, p, m] of [[D[0], b1, body.meta.bodyVerts], [D[1], x, n]]) {
      d.fill(9); for (let i = 0; i < m; i++) { const o = i * 3, u = Math.floor((p[o] * ez - p[o + 2] * ex) / CELL) + ACROSS / 2, q = Math.floor(p[o + 1] / CELL); if (u < 0 || u >= ACROSS || q < 0 || q >= UP) continue; const s = p[o] * ex + p[o + 2] * ez, k = q * ACROSS + u; if (s < d[k]) d[k] = s; }
    }
    for (let i = 0; i < n; i++) {
      const o = i * 3, s = x[o] * ex + x[o + 2] * ez, u = (x[o] * ez - x[o + 2] * ex) / CELL + ACROSS / 2 - .5, q = x[o + 1] / CELL - .5, i0 = Math.floor(u), j0 = Math.floor(q); let f = 0;
      for (let k = 0; k < 4; k++) {
        const a = i0 + (k & 1), b = j0 + (k >> 1), g = (k & 1 ? u - i0 : 1 - u + i0) * (k >> 1 ? q - j0 : 1 - q + j0); if (a < 0 || a >= ACROSS || b < 0 || b >= UP) { f += g; continue; }
        const db = Math.max(0, s - D[0][b * ACROSS + a]), dc = Math.max(0, s - D[1][b * ACROSS + a]); f += g * (1 - .85 * ss(.02, .07, db) * Math.exp(-db / .6)) * (1 - .6 * ss(.03, .08, dc) * Math.exp(-dc / .4));
      }
      if (cov) f *= 1 - .9 * cov[i]; lee[i] += (f - lee[i]) * .35;
    }
  }

  /** Sets C.acc for this frame. */
  blow(C, dt) {
    const { x, v, w, n, tri, acc, gust, time, frames } = C, wind = this.now ||= [0, 0, 0], ease = 1 - Math.exp(-dt / RISE); for (let k = 0; k < 3; k++) wind[k] += (C.wind[k] - wind[k]) * ease;
    if (!Math.hypot(...C.wind) && Math.hypot(...wind) < .05) wind.fill(0); const W = Math.hypot(...wind), { F, K, lee, area } = this, ex = W ? wind[0] / W : 0, ez = W ? wind[2] / W : 1, V = W ? field() : null;
    if (W && frames % 4 === 0) this.shelter(C, ex, ez); this.blown += W * dt; F.fill(0); K.fill(0);
    const turn = C.spin, I = gust * (.6 - .2 * gust), far = this.blown, mean = W ? W * Math.max(.2, 1 + .9 * I * eddy(V, time * .17, 3.3, 7.7)[0]) : 0;
    for (let t = 0; t < tri.length; t += 3) {
      const A = tri[t] * 3, B = tri[t + 1] * 3, D = tri[t + 2] * 3, ux = x[B] - x[A], uy = x[B + 1] - x[A + 1], uz = x[B + 2] - x[A + 2], px = x[D] - x[A], py = x[D + 1] - x[A + 1], pz = x[D + 2] - x[A + 2];
      let nx = uy * pz - uz * py, ny = uz * px - ux * pz, nz = ux * py - uy * px; const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1e-9); nx *= l; ny *= l; nz *= l; let a = 0, b = 0, c = 0;
      if (W) {
        const s = (lee[tri[t]] + lee[tri[t + 1]] + lee[tri[t + 2]]) / 3, X = x[A] - ex * far, Y = x[A + 1], Z = x[A + 2] - ez * far, g = I * W; eddy(V, X, Y, Z); const g0 = T[0], g1 = T[1], g2 = T[2]; eddy(V, X / .22 + 9, Y / .22, Z / .22);
        a = (ex * mean + g * (g0 * .8 + T[0] * .5)) * s; b = g * (g1 * .8 + T[1] * .5) * .6 * s; c = (ez * mean + g * (g2 * .8 + T[2] * .5)) * s;
      }
      a += turn * ((x[A + 2] + x[B + 2] + x[D + 2]) / 3 - C.axis[1]); c -= turn * ((x[A] + x[B] + x[D]) / 3 - C.axis[0]);
      a -= (v[A] + v[B] + v[D]) / 3; b -= (v[A + 1] + v[B + 1] + v[D + 1]) / 3; c -= (v[A + 2] + v[B + 2] + v[D + 2]) / 3;
      const sp = Math.sqrt(a * a + b * b + c * c), vn = a * nx + b * ny + c * nz, q = AIR * area[t / 3] / 6, kn = q * PRESS * ((1 - TILT) * Math.abs(vn) + TILT * sp), kt = q * SKIN * sp, f = (kn - kt) * vn, fx = nx * f + a * kt, fy = ny * f + b * kt, fz = nz * f + c * kt;
      F[A] += fx; F[A + 1] += fy; F[A + 2] += fz; F[B] += fx; F[B + 1] += fy; F[B + 2] += fz; F[D] += fx; F[D + 1] += fy; F[D + 2] += fz; K[tri[t]] += kn; K[tri[t + 1]] += kn; K[tri[t + 2]] += kn;
    }
    // linearly implicit, so light cloth in a strong wind stays stable without a cap on the force
    for (let i = 0; i < n; i++) { const o = i * 3, m = w[i] / (1 + K[i] * w[i] * dt); acc[o] = F[o] * m; acc[o + 1] = F[o + 1] * m; acc[o + 2] = F[o + 2] * m; }
  }
}
