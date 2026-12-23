// Modelling kit: merges bevelled boxes, lathes, extrusions and lofts into one geometry.
// Attribute pm = roughness, metalness, emission, and what the vertex responds to (1 paint, 2 headlight, 3 tail light, 4 / 5 siren).
import * as THREE from 'three';
import { patch } from './cut.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), cc = new Map();
export const lin = hex => { let c = cc.get(hex); if (!c) { const q = new THREE.Color(hex); cc.set(hex, c = [q.r, q.g, q.b]); } return c; };
const FIN = { gun: [0.38, 0.75], steel: [0.32, 0.9], chrome: [0.14, 1], iron: [0.6, 0.6], poly: [0.62, 0], rub: [0.92, 0], wood: [0.58, 0], cloth: [0.95, 0], glass: [0.08, 0.1], paint: [0.3, 0.25], paper: [0.85, 0], gloss: [0.22, 0], food: [0.75, 0], glow: [0.6, 0, 2.5] };

// Box with softened edges for the vertex cost of a plain one: 24 vertices whose normals blend across the bevel.
export function chamfer(sx, sy, sz, b = 0.02) {
  const h = [sx / 2, sy / 2, sz / 2]; b = Math.min(b, h[0] * 0.8, h[1] * 0.8, h[2] * 0.8); const p = [], n = [], u = [], ix = [], id = {};
  for (let c = 0; c < 8; c++) { const s = [c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1]; for (let a = 0; a < 3; a++) { const q = [0, 1, 2].map(k => s[k] * (k === a ? h[k] : h[k] - b)); id[c * 3 + a] = p.length / 3; p.push(...q); const m = [0.0, 0, 0]; m[a] = s[a]; n.push(...m); u.push(a === 0 ? q[2] : q[0], a === 1 ? q[2] : q[1]); } }
  const tri = (i, j, k) => { const A = V().fromArray(p, i * 3), B = V().fromArray(p, j * 3), C = V().fromArray(p, k * 3), N = B.clone().sub(A).cross(C.clone().sub(A)); if (N.dot(A.add(B).add(C)) < 0) ix.push(i, k, j); else ix.push(i, j, k); };
  const quad = (a, b, c, d) => { tri(a, b, c); tri(b, d, c); }, bit = [1, 2, 4];
  for (let a = 0; a < 3; a++) { const [x, y] = [0, 1, 2].filter(k => k !== a); for (const s of [0, bit[a]]) quad(...[0, bit[x], bit[y], bit[x] | bit[y]].map(c => id[(c | s) * 3 + a])); for (const s of [0, bit[x]]) for (const t of [0, bit[y]]) quad(id[(s | t) * 3 + x], id[(s | t | bit[a]) * 3 + x], id[(s | t) * 3 + y], id[(s | t | bit[a]) * 3 + y]); }
  for (let c = 0; c < 8; c++) tri(id[c * 3], id[c * 3 + 1], id[c * 3 + 2]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); return g;
}
// Skin over cross sections. Ring: { y, x, z, ox, oz, p (squareness, 2 = ellipse), c (colour multiplier) }. Rings are splined together.
export function loft(rings, { seg = 18, sub = 3, cap = true, from = 0, to = Math.PI * 2 } = {}) {
  const K = ['y', 'x', 'z', 'ox', 'oz', 'p'], R = rings.map(r => ({ ox: 0, oz: 0, p: 2.3, c: [1, 1, 1], ...r, c: r.c === undefined ? [1, 1, 1] : typeof r.c === 'number' ? [r.c, r.c, r.c] : r.c })), rows = [];
  for (let i = 0; i < R.length - 1; i++) for (let s = 0; s < sub; s++) { const t = s / sub, [a, b, c, d] = [R[Math.max(0, i - 1)], R[i], R[i + 1], R[Math.min(R.length - 1, i + 2)]], o = {}; for (const k of K) { const lo = Math.min(b[k], c[k]), hi = Math.max(b[k], c[k]), v = 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3), e = (hi - lo) * 0.15; o[k] = Math.max(lo - e, Math.min(hi + e, v)); } o.c = t < 0.5 ? b.c : c.c; rows.push(o); }
  rows.push(R[R.length - 1]); const p = [], c = [], u = [], ix = [], w = seg + 1, full = to - from > 6.28;
  rows.forEach((r, j) => { for (let i = 0; i <= seg; i++) { const a = from + (to - from) * i / seg, s = Math.sin(a), k = Math.cos(a), q = 2 / r.p; p.push(r.ox + Math.sign(s) * Math.abs(s) ** q * r.x, r.y, r.oz + Math.sign(k) * Math.abs(k) ** q * r.z); c.push(...r.c); u.push(i / seg, j / (rows.length - 1)); } });
  const up = rows[rows.length - 1].y > rows[0].y; for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < seg; i++) { const a = j * w + i, b = a + 1, e = a + w, f = e + 1; if (up) ix.push(a, b, e, b, f, e); else ix.push(a, e, b, b, e, f); }
  if (cap && full) for (const j of [0, rows.length - 1]) { const o = p.length / 3, r = rows[j]; p.push(r.ox, r.y, r.oz); c.push(...r.c); u.push(0.5, 0.5); for (let i = 0; i < seg; i++) (j === 0) === up ? ix.push(o, j * w + i + 1, j * w + i) : ix.push(o, j * w + i, j * w + i + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); g.computeVertexNormals();
  if (full) { const N = g.attributes.normal; for (let j = 0; j < rows.length; j++) { const a = j * w, b = a + seg, v = V(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); } }
  return g;
}
export class Kit {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.m = []; this.i = []; this.T = new THREE.Matrix4(); }
  geo(g, col = 0xffffff, fin = 'poly', { at = [0, 0, 0], r = [0, 0, 0], s = 1, rough, metal, glow, on = 0 } = {}) {
    const m = this.T.clone().multiply(new THREE.Matrix4().compose(V(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r, 'YXZ')), typeof s === 'number' ? V(s, s, s) : V(...s))), nm = new THREE.Matrix3().getNormalMatrix(m), P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color, o = this.p.length / 3, c = typeof col === 'number' ? lin(col) : col, f = FIN[fin], v = V();
    for (let k = 0; k < P.count; k++) { v.fromBufferAttribute(P, k).applyMatrix4(m); this.p.push(v.x, v.y, v.z); v.fromBufferAttribute(N, k).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z); this.u.push(U ? U.getX(k) : 0, U ? U.getY(k) : 0); this.c.push(c[0] * (C ? C.getX(k) : 1), c[1] * (C ? C.getY(k) : 1), c[2] * (C ? C.getZ(k) : 1)); this.m.push(rough ?? f[0], metal ?? f[1], glow ?? f[2] ?? 0, on); }
    const flip = m.determinant() < 0, ix = g.index ? g.index.array : Array.from({ length: P.count }, (_, k) => k); for (let k = 0; k < ix.length; k += 3) this.i.push(o + ix[k], o + ix[k + (flip ? 2 : 1)], o + ix[k + (flip ? 1 : 2)]); return this;
  }
  box(x, y, z, sx, sy, sz, col, fin, o = {}) { return this.geo(chamfer(sx, sy, sz, o.b ?? Math.min(sx, sy, sz) * 0.18), col, fin, { ...o, at: [x, y, z] }); }
  // Cylinder along an axis: 'y' up, 'z' forward, 'x' sideways.
  cyl(x, y, z, r0, r1, h, col, fin, o = {}) { const a = o.ax || 'y', g = new THREE.CylinderGeometry(r1, r0, h, o.n || 14, 1, !!o.open); if (a === 'z') g.rotateX(Math.PI / 2); if (a === 'x') g.rotateZ(-Math.PI / 2); return this.geo(g, col, fin, { ...o, at: [x, y, z] }); }
  sph(x, y, z, r, col, fin, o = {}) { return this.geo(new THREE.SphereGeometry(r, o.n || 14, o.m || 10), col, fin, { ...o, at: [x, y, z] }); }
  tor(x, y, z, r, t, col, fin, o = {}) { return this.geo(new THREE.TorusGeometry(r, t, o.m || 8, o.n || 20, o.arc || 6.2832), col, fin, { ...o, at: [x, y, z] }); }
  // Turned profile [[radius, height], ...] around y.
  lathe(x, y, z, pts, col, fin, o = {}) { const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(Math.max(p[0], 1e-4), p[1])), o.n || 18); return this.geo(g, col, fin, { ...o, at: [x, y, z] }); }
  // Side silhouette [[z, y], ...] with thickness t across x. Points with a third value are curve control points.
  ext(pts, t, col, fin, o = {}) {
    const s = new THREE.Shape(), b = o.b ?? Math.min(0.008, t * 0.25); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) if (pts[i][2]) { s.quadraticCurveTo(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]); i++; } else s.lineTo(pts[i][0], pts[i][1]);
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(1e-3, t - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b * 0.8, bevelOffset: -b * 0.8, bevelSegments: 2, curveSegments: 8 }).translate(0, 0, -t / 2 + b).rotateY(-Math.PI / 2); return this.geo(g, col, fin, o);
  }
  pipe(pts, r, col, fin, o = {}) { return this.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p)), !!o.closed), o.len || 18, r, o.n || 8, !!o.closed), col, fin, o); }
  loft(rings, col, fin, o = {}) { return this.geo(loft(rings, o), col, fin, o); }
  build() {
    const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.u, 2], ['color', this.c, 3], ['pm', this.m, 4]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(this.i); g.computeBoundingBox(); g.computeBoundingSphere(); return g;
  }
}
// One material for everything built above. inst: per-instance paint colour (ic) and state (iv = headlights, brake, siren phase, burnt).
export function kitMat({ inst = false, cutaway = true, veil = !inst } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true }); if (cutaway) patch(m, { solid: false, byPos: true, veil }); const prev = m.onBeforeCompile;
  m.onBeforeCompile = s => {
    if (cutaway) prev(s);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 pm; varying vec4 vPM; ${inst ? 'attribute vec3 ic; attribute vec4 iv; varying vec4 vIV; varying vec3 vL;' : ''}`)
      .replace('#include <color_vertex>', `#include <color_vertex>\n vPM = pm; ${inst ? 'vIV = iv; vL = position; if (pm.w > .5 && pm.w < 1.5) vColor.rgb *= ic; if (pm.w > 1.5) vPM.z *= pm.w < 2.5 ? iv.x : pm.w < 3.5 ? max(iv.x * .35, iv.y) : pm.w < 4.5 ? step(.5, fract(iv.z)) * step(.001, iv.z) : step(fract(iv.z), .5) * step(.001, iv.z);' : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vPM; ${inst ? 'varying vec4 vIV; varying vec3 vL; float h1(vec3 p){ return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.5); } float h3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(h1(i), h1(i + vec3(1,0,0)), f.x), mix(h1(i + vec3(0,1,0)), h1(i + vec3(1,1,0)), f.x), f.y), mix(mix(h1(i + vec3(0,0,1)), h1(i + vec3(1,0,1)), f.x), mix(h1(i + vec3(0,1,1)), h1(i + vec3(1,1,1)), f.x), f.y), f.z); }' : ''}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = vPM.x; ${inst ? 'float ch = vIV.w * (.75 + .25 * h3(vL * 9.)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.012), vec3(.09, .035, .016), smoothstep(.35, .75, h3(vL * 3.) * .6 + h3(vL * 11.) * .4)), ch); roughnessFactor = mix(roughnessFactor, .95, ch); float dirt = smoothstep(.75, .2, vL.y) * .55; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.07, .06, .05), dirt * step(vPM.z, .01)); roughnessFactor = mix(roughnessFactor, .9, dirt * .7);' : ''}`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = vPM.y ${inst ? '* (1. - ch * .8)' : ''};`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vPM.z;');
  };
  m.customProgramCacheKey = () => 'kit' + inst + cutaway + veil; return m;
}
