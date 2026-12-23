// Motion: clips on 22 bones, blending, forward and inverse kinematics. Flat arrays, nothing is allocated while playing.
import { url } from './skin.js';

export const N = 22, S = 3 + N * 4; // one pose: hips in units of hip height, then a rotation per bone
export const PELVIS = 0, SPINE = 1, SPINE1 = 2, CHEST = 3, NECK = 4, HEAD = 5, CLAV = [6, 10], ARM = [7, 11], FORE = [8, 12], HAND = [9, 13], THIGH = [14, 18], CALF = [15, 19], FOOT = [16, 20], TOE = [17, 21]; // [left, right]
export const PARENT = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 3, 10, 11, 12, 0, 14, 15, 16, 0, 18, 19, 20];
for (const h of HAND) for (let f = 0; f < 5; f++) for (let j = 0; j < 3; j++) PARENT.push(j ? PARENT.length - 1 : h); // fingers follow
export const clips = {};
const SWAP = Array.from({ length: N }, (_, i) => i < 6 ? i : i < 10 ? i + 4 : i < 14 ? i - 4 : i < 18 ? i + 4 : i - 4);
export async function loadClips(file = 'clips.glb') {
  const b = await (await fetch(url(file))).arrayBuffer(), v = new DataView(b), l = v.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 20, l))), raw = new Int16Array(b.slice(28 + l)), X = j.extras, R = 3 + N * 3;
  for (const k in X.clips) { const c = X.clips[k], d = new Float32Array(c.n * S); let o = c.at * R, w = 0; for (let i = 0; i < c.n; i++) { for (let a = 0; a < 3; a++) d[w++] = raw[o++] / 8192; for (let q = 0; q < N; q++) { const x = raw[o++] / 32767, y = raw[o++] / 32767, z = raw[o++] / 32767; d[w++] = x; d[w++] = y; d[w++] = z; d[w++] = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z)); } } clips[k] = { name: k, n: c.n, loop: !!c.loop, len: c.len || 0, cycles: c.cycles || 1, speed: c.speed || 0, down: c.down && c.down.map(x => Uint8Array.from(x)), d, T: c.n / X.fps }; const D = clips[k].down; clips[k].swing = D ? 1 - (D[0].reduce((a, b) => a + b, 0) + D[1].reduce((a, b) => a + b, 0)) / 2 / c.n : 0.45; }
}
// The same motion with left and right exchanged. A gait starts half a cycle later, so that its left foot is in front at 0 like in all others.
export function mirror(c) { const d = new Float32Array(c.d.length), sh = c.len ? Math.round(c.n / c.cycles / 2) : 0, down = c.down && [1, 0].map(k => c.down[k].map((_, i, a) => a[(i + sh) % c.n])); for (let f = 0; f < c.n; f++) { const o = f * S, u = (f + sh) % c.n * S; d[o] = -c.d[u]; d[o + 1] = c.d[u + 1]; d[o + 2] = c.d[u + 2]; for (let i = 0; i < N; i++) { const a = o + 3 + i * 4, b = u + 3 + SWAP[i] * 4, x = c.d[b], y = c.d[b + 1], z = c.d[b + 2], w = c.d[b + 3]; if (i) { d[a] = -x; d[a + 1] = -y; d[a + 2] = z; d[a + 3] = w; } else { d[a] = z; d[a + 1] = w; d[a + 2] = x; d[a + 3] = y; } } } return { ...c, d, down }; }

export const pose = () => new Float32Array(S);
export function sample(c, f, o) {
  const n = c.n, d = c.d; let i = Math.floor(f), t = f - i, k; if (c.loop) { i = ((i % n) + n) % n; k = i + 1 === n ? 0 : i + 1; } else if (i >= n - 1) { i = k = n - 1; t = 0; } else if (i < 0) { i = k = 0; t = 0; } else k = i + 1; const a = i * S, b = k * S, u = 1 - t;
  o[0] = d[a] * u + d[b] * t; o[1] = d[a + 1] * u + d[b + 1] * t; o[2] = d[a + 2] * u + d[b + 2] * t;
  for (let j = 3; j < S; j += 4) { const x = d[a + j], y = d[a + j + 1], z = d[a + j + 2], w = d[a + j + 3], X = d[b + j], Y = d[b + j + 1], Z = d[b + j + 2], W = d[b + j + 3], s = x * X + y * Y + z * Z + w * W < 0 ? -t : t, e = x * u + X * s, g = y * u + Y * s, h = z * u + Z * s, m = w * u + W * s, l = 1 / Math.sqrt(e * e + g * g + h * h + m * m); o[j] = e * l; o[j + 1] = g * l; o[j + 2] = h * l; o[j + 3] = m * l; }
  return o;
}
export function blend(o, p, w, mask) { // o goes towards p
  if (w <= 0) return o; const r = mask ? w * mask[0] : w; for (let i = 0; i < 3; i++) o[i] += (p[i] - o[i]) * r;
  for (let i = 0, j = 3; i < N; i++, j += 4) { const t = mask ? w * mask[i] : w; if (t <= 0) continue; const u = 1 - t, x = o[j], y = o[j + 1], z = o[j + 2], v = o[j + 3], X = p[j], Y = p[j + 1], Z = p[j + 2], W = p[j + 3], s = x * X + y * Y + z * Z + v * W < 0 ? -t : t, e = x * u + X * s, g = y * u + Y * s, h = z * u + Z * s, m = v * u + W * s, l = 1 / Math.sqrt(e * e + g * g + h * h + m * m); o[j] = e * l; o[j + 1] = g * l; o[j + 2] = h * l; o[j + 3] = m * l; }
  return o;
}

// ---------- vectors and rotations in flat arrays ----------
export function mul(o, i, a, j, b, k) { const x = a[j], y = a[j + 1], z = a[j + 2], w = a[j + 3], X = b[k], Y = b[k + 1], Z = b[k + 2], W = b[k + 3]; o[i] = w * X + x * W + y * Z - z * Y; o[i + 1] = w * Y - x * Z + y * W + z * X; o[i + 2] = w * Z + x * Y - y * X + z * W; o[i + 3] = w * W - x * X - y * Y - z * Z; }
export function rot(o, i, q, j, x, y, z) { const a = q[j], b = q[j + 1], c = q[j + 2], w = q[j + 3], u = 2 * (b * z - c * y), v = 2 * (c * x - a * z), t = 2 * (a * y - b * x); o[i] = x + w * u + b * t - c * v; o[i + 1] = y + w * v + c * u - a * t; o[i + 2] = z + w * t + a * v - b * u; }

// The skeleton of one body, posed in body space: +z where it faces, y up.
export class Rig {
  constructor(max = 52) { this.r = new Float32Array(max * 4); this.p = new Float32Array(max * 3); }
  fk(b, pose, from = 0, to = N) { // bones from..to out of the pose, on top of what their parents are now
    const r = this.r, p = this.p; for (let i = from; i < to; i++) { const a = PARENT[i]; if (a < 0) { p[0] = pose[0] * b.hip; p[1] = pose[1] * b.hip; p[2] = pose[2] * b.hip; for (let k = 0; k < 4; k++) r[k] = pose[3 + k]; } else { rot(p, i * 3, r, a * 4, b.off[i * 3], b.off[i * 3 + 1], b.off[i * 3 + 2]); p[i * 3] += p[a * 3]; p[i * 3 + 1] += p[a * 3 + 1]; p[i * 3 + 2] += p[a * 3 + 2]; mul(r, i * 4, r, a * 4, pose, 3 + i * 4); } }
  }
  // world rows for the shader: root (yaw, scale, position) x bone x inverse bind
  write(b, d, o, M) {
    const r = this.r, p = this.p, I = b.inv; for (let i = 0; i < b.n; i++) {
      const x = r[i * 4], y = r[i * 4 + 1], z = r[i * 4 + 2], w = r[i * 4 + 3], a = 1 - 2 * (y * y + z * z), e = 2 * (x * y - z * w), f = 2 * (x * z + y * w), g = 2 * (x * y + z * w), h = 1 - 2 * (x * x + z * z), j = 2 * (y * z - x * w), k = 2 * (x * z - y * w), l = 2 * (y * z + x * w), m = 1 - 2 * (x * x + y * y), X = p[i * 3], Y = p[i * 3 + 1], Z = p[i * 3 + 2], q = i * 12;
      for (let c = 0; c < 3; c++) { const A = M[c * 4], B = M[c * 4 + 1], C = M[c * 4 + 2], u = A * a + B * g + C * k, v = A * e + B * h + C * l, s = A * f + B * j + C * m, T = A * X + B * Y + C * Z + M[c * 4 + 3], t = o + i * 12 + c * 4; for (let n = 0; n < 4; n++) d[t + n] = u * I[q + n] + v * I[q + 4 + n] + s * I[q + 8 + n]; d[t + 3] += T; }
    }
  }
}
