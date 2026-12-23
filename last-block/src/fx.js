// Effects. Everything is pooled: one sorted quad buffer for sprites, one instanced mesh for debris and one for decals,
// plus small meshes for rain, motes, torch beams and melee arcs. Nothing is allocated per shot.
import * as THREE from 'three';
import * as W from './world.js';
import { fbm, hash } from './tex.js';
import { patch, cut } from './cut.js';

const { N, H } = W, R = Math.random, r = (a = 1) => (R() - 0.5) * 2 * a, rnd = (a, b) => a + R() * (b - a), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
// Walls stop particles: does a step at height y cross one? (cell edges of world.js; doorways are open)
const walled = (x0, z0, x1, z1, y) => { const a = Math.floor(x0), b = Math.floor(z0), c = Math.floor(x1), e = Math.floor(z1); if (a === c && b === e) return 0; const L = y / H | 0; return L >= W.NL || Math.min(a, b, c, e) < 1 || Math.max(a, b, c, e) > N - 2 ? 0 : a !== c && W.eW[W.id(L, Math.max(a, c), b)] || b !== e && W.eN[W.id(L, c, Math.max(b, e))] ? 2 : 1; };
const CUTFN = `uniform sampler2D uBidT, uCutT; uniform float uN; float bidAt(vec2 p){ return texelFetch(uBidT, ivec2(clamp(floor(p), vec2(0.), vec2(uN - 1.))), 0).r; } float cutAt(vec2 p){ vec2 c = texelFetch(uCutT, ivec2(int(bidAt(p) + .5), 0), 0).rg; return c.g > .5 ? c.r : 1e4; }`;

// ---------- sprite atlas: r density, gb normal, a heat ----------
const LEFT = '{ float b0 = cell(uBidT, vWP.xz).r; if (b0 > .5 && abs(b0 - uCur) > .5 && texelFetch(uCutT, ivec2(int(b0 + .5), 0), 0).g > ign(gl_FragCoord.xy)) discard; }'; // nothing lies about in a building that has dissolved
const SHUT = 'uniform float uCur; bool shut(float b){ if (b < .5 || abs(b - uCur) < .5) return false; return texelFetch(uCutT, ivec2(int(b + .5), 0), 0).g > .5; }';
const T = { smoke: 0, wisp: 4, flame: 6, ball: 10, glow: 12, streak: 13, tongue: 14, star: 16, spat: 18, grit: 20, drop: 22, ring: 23, mist: 24, dot: 26, bed: 27 }, COLS = 8, ROWS = 4, TS = 128;
function atlas() {
  const w = COLS * TS, out = new Uint8Array(w * ROWS * TS * 4), den = new Float32Array(TS * TS), hgt = new Float32Array(TS * TS), hot = new Float32Array(TS * TS);
  const dots = (s, n, spread, size) => Array.from({ length: n }, (_, i) => { const a = hash(i, 1, s) * 6.283, d = 0.06 + hash(i, 2, s) ** 0.8 * spread; return [Math.cos(a), Math.sin(a), d, size * (0.22 + 1.25 * hash(i, 3, s) ** 3.5) * (1.2 - d * 0.6), 1 + d * (0.3 + hash(i, 4, s) * 1.5)]; });
  const D = { 18: dots(3, 110, 0.82, 0.075), 19: dots(8, 80, 0.8, 0.09), 20: dots(11, 120, 0.86, 0.034), 21: dots(17, 90, 0.84, 0.042) };
  const f = (k, x, y, u, v) => { // x, y in -1..1; returns density, height, heat
    const q = Math.hypot(x, y), a = Math.atan2(y, x);
    if (k < 4 || k === 24 || k === 25) { const n = fbm(u, v, 4, 5, 31 + k * 7), m = fbm(u, v, 9, 3, 77 + k), e = ss(0.98, 0.1, q + (n - 0.5) * 1.35) * ss(1, 0.78, q), d = e * ss(0.2, 0.62, n * 0.6 + m * 0.4 + (k > 3 ? -0.04 : 0.1)); return [d, Math.sqrt(Math.max(0, 1 - q * q)) * 0.5 + n * 0.75 + m * 0.18, 0]; }
    if (k < 6) { const b = (fbm(u, v, 3, 3, 211 + k) - 0.5) * 1.1, d = ss(0.34, 0.02, Math.abs(x + b * (0.4 + v))) * ss(1, 0.5, Math.abs(y)) * (0.35 + fbm(u, v, 8, 4, 91 + k)); return [d, d, 0]; }
    if (k < 10) { const h = v, m = fbm(u, v * 0.6, 7, 4, 9 + k), xx = x + (fbm(u, v * 0.7, 3, 4, 131 + k * 5) - 0.5) * h * 1.6, H = Math.max(0, 1 - Math.abs(xx) ** 2.2) * (0.18 + 1.05 * ss(0.3, 0.76, fbm(xx * 0.5 + 0.5, h * 0.25, 4, 3, 171 + k * 11))), e = ss(0, 1, (H - h) / (0.12 + h * 0.6)) * ss(0, 0.3, h - 0.02 - 0.3 * xx * xx - (m - 0.5) * 0.35) * ss(1, 0.75, Math.abs(x)) * (0.3 + 1.1 * ss(0.25, 0.68, m)); return [e, e, clamp(e * 1.05, 0, 1) * (1.08 - h * 0.7)]; }
    if (k < 12) { const n = fbm(u, v, 4, 4, 301 + k * 3), m = Math.abs(fbm(u, v, 5, 4, 331 + k) - 0.5) * 2, e = ss(0.96, 0.42, q + (n - 0.5) * 0.9) * ss(1, 0.86, q); return [e, Math.sqrt(Math.max(0, 1 - q * q)) * 0.5 + m * 1.1, e * clamp(m * 2.2 + 0.18 - q * 0.25, 0, 1)]; }
    if (k === 12) { const d = Math.max(0, 1 - q) ** 2.4; return [d, 0, d]; }
    if (k === 13) { const d = Math.max(0, 1 - Math.abs(y)) ** 2.2 * ss(-1, 0.55, x) * ss(1, 0.86, x); return [d, 0, d]; }
    if (k < 16) { const t = u, n = fbm(u, v, 6, 4, 401 + k) - 0.5, wd = (0.12 + 0.5 * Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI) ** 1.3 * (1 - t * 0.45)) * (1 + n * 1.5), e = ss(1, 0.25, Math.abs(y + n * 0.2) / wd) * ss(0.045, 0.1, t) * ss(0.98, 0.55, t + n * 0.5); return [e, 0, e * (1.2 - t)]; }
    if (k < 18) { const n = fbm((a / 6.2832 + 1) % 1, 0.3, k === 16 ? 11 : 15, 3, 77 + k), l = 0.1 + ss(0.48, 0.82, n) * 0.88 + (fbm(u, v, 6, 3, 5 + k) - 0.5) * 0.3, e = ss(l, l * 0.1, q); return [e, 0, e * e]; }
    if (k < 22) { let d = k < 20 ? ss(0.1, 0, q - 0.2 - (fbm(u, v, 7, 3, k) - 0.5) * 0.5) : 0; for (const [c, s, l, w, t] of D[k]) { const e = Math.hypot((x * c + y * s - l) / t, y * c - x * s); if (e < w) d = Math.max(d, ss(w, w * 0.5, e)); } return [d, d * 0.5, 0]; } // drops flung outwards
    if (k === 22) { const wd = 0.75 * ss(-1, 0.55, x) * Math.sqrt(Math.max(0, 1 - ss(0.4, 1, x) ** 2)) + 0.001; return [ss(1, 0.45, Math.abs(y) / wd) * ss(-1, -0.7, x) * ss(1, 0.9, x), 0, 0]; }
    if (k === 23) { const n = fbm(u, v, 9, 3, 501), d = ss(0.4, 0.95, q + (n - 0.5) * 0.3) ** 1.6 * ss(0.99, 0.9, q); return [d * (0.45 + n), n, d]; }
    if (k > 26) { // a low line of flames, for burning ground
      const h = v, n = fbm(u, v * 0.6, 8, 4, 511 + k * 9), wob = (fbm(u, v * 0.8, 5, 3, 541 + k) - 0.5) * h * 1.1; let e = 0; for (let i = 0; i < 5; i++) { const p = (i - 2) * 0.33 + (hash(i, k, 5) - 0.5) * 0.3, t = (0.26 + 0.72 * hash(i, k, 6) ** 1.4) * (1 - 0.4 * Math.abs(p)), dx = (x + wob - p - (hash(i, k, 8) - 0.5) * h * h) / ((0.17 + 0.15 * hash(i, k, 7)) * Math.max(0.2, 1.2 - 0.6 * h / t)); e = Math.max(e, ss(0, 1, (t * (1 - dx * dx) - h) / (0.08 + h * 0.5))); }
      e *= ss(0, 0.24, h - 0.01 - 0.16 * x * x - (n - 0.5) * 0.4) * ss(1, 0.7, Math.abs(x)) * (0.35 + 0.9 * ss(0.28, 0.7, n)); return [e, e, clamp(e * 1.05, 0, 1) * (1.1 - h * 0.8)]; }
    const d = ss(0.95, 0.5, q); return [d, d, d];
  };
  for (let k = 0; k < 32; k++) {
    for (let j = 0; j < TS; j++) for (let i = 0; i < TS; i++) { const u = (i + 0.5) / TS, v = (j + 0.5) / TS, [d, h, a] = f(k, u * 2.06 - 1.03, v * 2.06 - 1.03, u, v), o = j * TS + i, e = i < 2 || j < 2 || i > TS - 3 || j > TS - 3 ? 0 : 1; den[o] = d * e; hgt[o] = h; hot[o] = a * e; }
    const ox = k % COLS * TS, oy = (k / COLS | 0) * TS; for (let j = 0; j < TS; j++) for (let i = 0; i < TS; i++) { const o = j * TS + i, g = ((oy + j) * w + ox + i) * 4, dx = (hgt[j * TS + Math.max(0, i - 2)] - hgt[j * TS + Math.min(TS - 1, i + 2)]) * 5, dy = (hgt[Math.max(0, j - 2) * TS + i] - hgt[Math.min(TS - 1, j + 2) * TS + i]) * 5, l = 1 / Math.hypot(dx, dy, 1); out[g] = clamp(den[o], 0, 1) * 255; out[g + 1] = (dx * l * 0.5 + 0.5) * 255; out[g + 2] = (dy * l * 0.5 + 0.5) * 255; out[g + 3] = clamp(hot[o], 0, 1) * 255; }
  }
  const t = new THREE.DataTexture(out, w, ROWS * TS, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// ---------- sprites ----------
// Modes: 0 plain emissive, 1 lit by the scene, 2 fire (colour from heat), 3 lit and lying on the ground.
const EM = 0, LIT = 1, FIRE = 2, FLAT = 3, F = 30;
const LIGHTS = `vec3 Ld = vec3(0.); vec3 soft(vec3 c){ float l = max(c.r, max(c.g, c.b)) + .001; return mix(c, vec3(l), .3) * .5 / (1. + l * .2); } vec3 lit(vec3 p, float sun, float open){ // light on a soft puff at view position p, and where it mostly comes from. open: 0 in shadow
  vec3 s = vec3(0.), c; IncidentLight q;
  #if NUM_HEMI_LIGHTS > 0
  #pragma unroll_loop_start
  for (int i = 0; i < NUM_HEMI_LIGHTS; i++) { c = mix(hemisphereLights[i].groundColor, hemisphereLights[i].skyColor, .65) * sun; s += c; Ld += hemisphereLights[i].direction * dot(c, vec3(.33)) * .5; }
  #pragma unroll_loop_end
  #endif
  #if NUM_DIR_LIGHTS > 0
  #pragma unroll_loop_start
  for (int i = 0; i < NUM_DIR_LIGHTS; i++) { c = directionalLights[i].color * .3 * sun * open; s += c; Ld += directionalLights[i].direction * dot(c, vec3(.33)); }
  #pragma unroll_loop_end
  #endif
  #if NUM_POINT_LIGHTS > 0
  #pragma unroll_loop_start
  for (int i = 0; i < NUM_POINT_LIGHTS; i++) { getPointLightInfo(pointLights[i], p, q); c = soft(q.color); s += c; Ld += q.direction * dot(c, vec3(.33)); }
  #pragma unroll_loop_end
  #endif
  #if NUM_SPOT_LIGHTS > 0
  #pragma unroll_loop_start
  for (int i = 0; i < NUM_SPOT_LIGHTS; i++) { getSpotLightInfo(spotLights[i], p, q); c = soft(q.color); s += c; Ld += q.direction * dot(c, vec3(.33)); }
  #pragma unroll_loop_end
  #endif
  return s * RECIPROCAL_PI; }`;
const SHADE = `#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  uniform mat4 directionalShadowMatrix[NUM_DIR_LIGHT_SHADOWS]; uniform sampler2D directionalShadowMap[NUM_DIR_LIGHT_SHADOWS];
  float open(vec3 w, float r){ float k = 0.; for (int i = 0; i < 5; i++) { vec3 o = i < 1 ? vec3(0.) : vec3(i < 3 ? float(i) * 2. - 3. : 0., .3, i > 2 ? float(i) * 2. - 7. : 0.) * r; vec4 c = directionalShadowMatrix[0] * vec4(w + o, 1.); k += min(c.x, c.y) < 0. || max(c.x, c.y) > 1. || unpackRGBAToDepth(texture2D(directionalShadowMap[0], c.xy)) > c.z - .001 ? .2 : 0.; } return k; }
  #else
  float open(vec3 w, float r){ return 1.; }
  #endif`;
const lights = () => THREE.UniformsUtils.clone(THREE.UniformsLib.lights);
class Sprites {
  constructor(scene, n) {
    this.n = n; this.i = 0; this.d = new Float32Array(n * F); this.live = 0; this.order = new Uint16Array(n); this.key = new Uint8Array(n); this.bin = new Uint16Array(257);
    this.buf = new THREE.InstancedInterleavedBuffer(this.o = new Float32Array(n * 16), 16); this.buf.setUsage(THREE.DynamicDrawUsage);
    // octagons: a quarter less to fill than squares
    const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([1, 1, 0, 1, 1, 1, -1, 1, 1, -1, 1, 0, -1, -1, 0, -1, -1, 1, 1, -1, 1, 1, -1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]); for (let i = 0; i < 4; i++) g.setAttribute('a' + i, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)); g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({ lights: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...lights(), tex: { value: atlas() }, uBidT: cut.uBidT, uCutT: cut.uCutT, uN: cut.uN, uCur: cut.uCur, uFwd: cut.uFwd },
      vertexShader: `#include <common>
        #include <packing>
        #include <lights_pars_begin>
        attribute vec4 a0, a1, a2, a3; varying vec4 vc; varying vec2 vu, vt; varying vec4 vk; varying vec3 vL, vD; uniform vec3 uFwd; ${CUTFN} ${SHUT}
        ${LIGHTS}
        ${SHADE}
        void main(){ float kc = abs(a3.x - 13.) < .5 || a3.x > 26.5 ? .96 : .44; vec2 c = position.xy * (position.z > .5 ? vec2(kc, .96) : vec2(.96, kc)); vec3 w = a0.xyz; float s = a0.w * .5, mode = a3.z, ro = a2.w, cs, sn; vt = c; if (ro > 50.) { ro -= 100.; vt.x = -vt.x; } cs = cos(ro); sn = sin(ro); vc = a1; vk = vec4(a3.x, a3.y, mode, a3.w); vu = vec2(cs, sn);
          float bd = bidAt(w.xz), ct = cutAt(w.xz), vis = shut(bd) ? 0. : smoothstep(ct, ct - .35, w.y); vc.a *= vis; if (vis <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
          vec2 q = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs) * s; vec4 mc = viewMatrix * vec4(w, 1.), m = mc;
          if (mode > 2.5) m = viewMatrix * vec4(w + vec3(q.x, 0., q.y), 1.);
          else if (dot(a2.xyz, a2.xyz) > 0.) { vec3 ax = (viewMatrix * vec4(a2.xyz, 0.)).xyz, sd = normalize(cross(ax, mc.xyz) + 1e-6); m.xyz += ax * c.x + sd * s * c.y; }
          else m.xy += q;
          // pulled towards the camera, so puffs do not cut into the ground; a little more next to a dissolved building, whose cap lies just above it, and hardly at all behind a standing one
          float pull = min(s, mode < .5 ? 5. : 1.6); vec2 fw = normalize(uFwd.xz + 1e-5); for (int i = 0; i < 2; i++) { float b = bidAt(w.xz - fw * (i < 1 ? .5 : pull + .4)); if (b < .5 || abs(b - bd) < .5) continue; if (shut(b)) { pull += .1; break; } if (i < 1) pull = min(pull, .3); }
          gl_Position = projectionMatrix * m; vec4 z = projectionMatrix * vec4(m.xyz * (1. - (mode > 2.5 ? .1 : pull) / -mc.z), 1.); gl_Position.z = z.z / z.w * gl_Position.w;
          vL = vec3(1.); vD = vec3(0., 1., 0.); if (mode > .5 && mode < 1.5 || mode > 2.5) { vL = lit(mc.xyz, 1., open(w, s * .7)); vD = Ld / (length(Ld) + .01); }
        }`,
      fragmentShader: `uniform sampler2D tex; varying vec4 vc; varying vec2 vu, vt; varying vec4 vk; varying vec3 vL, vD;
        void main(){ vec2 u = (vec2(mod(vk.x, 8.), floor(vk.x / 8. + .01)) + vt * .4925 + .5) / vec2(8., 4.); vec4 t = texture2D(tex, u); float d = t.r, e = vk.w; d = clamp((d - e) / max(1. - e, .15) * (1. + e * 1.6), 0., 1.); float a = d * vc.a; if (a < .003) discard; vec3 c = vc.rgb;
          if (vk.z > 1.5 && vk.z < 2.5) { float h = clamp(t.a * (1.15 - e * .9), 0., 1.); c *= mix(vec3(.16, .012, .002), vec3(1.5, .3, .03), smoothstep(.05, .5, h)) + vec3(1.9, 1.5, .55) * smoothstep(.45, 1., h); }
          else if (vk.z > .5) { vec2 n2 = t.gb * 2. - 1.; n2 = vec2(n2.x * vu.x - n2.y * vu.y, n2.x * vu.y + n2.y * vu.x); vec3 n = vec3(n2, sqrt(max(0., 1. - dot(n2, n2)))); c *= vL * mix(.42, 1.45, smoothstep(-.55, .95, dot(n, vD))); }
          gl_FragColor = vec4(c * a, a * (1. - vk.y)); }` });
    const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.renderOrder = 4; scene.add(m); this.land = null; this.floor = () => 0;
  }
  // Returns the offset of the new particle in d, for the optional fields below.
  // 0 pos, 3 vel, 6 life, 7 max, 8 size0, 9 size1, 10 gravity, 11 drag (-1: vel is a fixed axis), 12 floor, 13 rgba, 17 rot, 18 spin, 19 tile, 20 additive, 21 mode, 22 stretch (s), 23 turbulence, 24 on landing (0 bounce, 1 end, 2 blood spot; 3 marks a tracer: vel is its direction, 10 speed, 12 path length, 22 half its own length, 23 distance gone), 25 fade-in speed, 26 erosion at the end, 27 fade power, 28 cooling
  put(tile, mode, add, x, y, z, vx, vy, vz, life, s0, s1, cr, cg, cb, a = 1, grav = 0, drag = 0) {
    const o = this.i * F, d = this.d; this.i = (this.i + 1) % this.n;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz; d[o + 6] = d[o + 7] = life; d[o + 8] = s0; d[o + 9] = s1; d[o + 10] = grav; d[o + 11] = drag; d[o + 12] = -9; d[o + 13] = cr; d[o + 14] = cg; d[o + 15] = cb; d[o + 16] = a;
    d[o + 17] = mode === FIRE ? 0 : R() * 6.283; d[o + 18] = 0; d[o + 19] = tile; d[o + 20] = add; d[o + 21] = mode; d[o + 22] = 0; d[o + 23] = 0; d[o + 24] = 0; d[o + 25] = 12; d[o + 26] = 0; d[o + 27] = 2; d[o + 28] = 0; return o;
  }
  update(dt, cam, time) {
    const d = this.d, n = this.n, K = this.key, B = this.bin, O = this.o; B.fill(0); let live = 0; const f = cam.f, c = cam.p;
    for (let i = 0; i < n; i++) {
      const o = i * F; if (d[o + 6] <= 0) continue; d[o + 6] -= dt; if (d[o + 6] <= 0) continue;
      if (d[o + 24] === 3) { d[o + 23] += d[o + 10] * dt; if (d[o + 23] - d[o + 22] > d[o + 12]) { d[o + 6] = 0; continue; } }
      else if (d[o + 11] >= 0) {
        const k = Math.max(0, 1 - d[o + 11] * dt), tu = d[o + 23], x = d[o], z = d[o + 2]; d[o + 3] *= k; d[o + 4] = d[o + 4] * k - d[o + 10] * dt; d[o + 5] *= k; if (tu) { const p = time * 3 + i * 1.7; d[o + 3] += Math.sin(p + d[o + 1] * 2.1) * tu * dt; d[o + 5] += Math.cos(p * 1.13 + d[o + 1] * 1.7) * tu * dt; }
        d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt; d[o + 17] += d[o + 18] * dt;
        const q = walled(x, z, d[o], d[o + 2], d[o + 1]); if (q === 2) { if (d[o + 24]) { d[o + 6] = 0; continue; } d[o] = x; d[o + 2] = z; d[o + 3] *= -0.2; d[o + 5] *= -0.2; } else if (q && d[o + 12] > 1) d[o + 12] = this.floor(d[o], d[o + 12] + 0.2, d[o + 2]) + 0.02; // 1: maybe over the edge of an upper floor
        if (d[o + 1] < d[o + 12]) { const l = d[o + 24]; if (l) { d[o + 6] = 0; if (l === 2) this.land?.(d[o], d[o + 12], d[o + 2], d[o + 3], d[o + 5], d[o + 8], d[o + 14] > d[o + 13]); continue; } d[o + 1] = d[o + 12]; d[o + 3] *= 0.35; d[o + 5] *= 0.35; d[o + 4] *= -0.3; }
      }
      const z = (d[o] - c.x) * f.x + (d[o + 1] - c.y) * f.y + (d[o + 2] - c.z) * f.z, k = 255 - clamp((z - 2) * 4, 0, 255) | 0; K[i] = k; B[k + 1]++; live++;
    }
    for (let i = 0; i < 256; i++) B[i + 1] += B[i];
    for (let i = 0; i < n; i++) if (d[i * F + 6] > 0) { // far to near
      const o = i * F, p = B[K[i]]++ * 16, t = 1 - d[o + 6] / d[o + 7], st = d[o + 22], cool = 1 - d[o + 28] * t; O[p] = d[o]; O[p + 1] = d[o + 1]; O[p + 2] = d[o + 2]; const s = O[p + 3] = d[o + 8] + (d[o + 9] - d[o + 8]) * (1 - (1 - t) * (1 - t));
      O[p + 4] = d[o + 13] * cool; O[p + 5] = d[o + 14] * cool * (1 - d[o + 28] * t * 0.35); O[p + 6] = d[o + 15] * cool * cool; O[p + 7] = d[o + 16] * Math.min(1, t * d[o + 25]) * (1 - t ** d[o + 27]);
      let ax = 0, ay = 0, az = 0; if (d[o + 24] === 3) { const a = Math.max(0, d[o + 23] - st), b = Math.min(d[o + 12], d[o + 23] + st), m = (a + b) / 2, h = Math.max(0.02, (b - a) / 2); O[p] += d[o + 3] * m; O[p + 1] += d[o + 4] * m; O[p + 2] += d[o + 5] * m; ax = d[o + 3] * h; ay = d[o + 4] * h; az = d[o + 5] * h; }
      else if (d[o + 11] < 0) { ax = d[o + 3]; ay = d[o + 4]; az = d[o + 5]; } else if (st) { ax = d[o + 3] * st; ay = d[o + 4] * st; az = d[o + 5] * st; const l = Math.hypot(ax, ay, az), m = s * 0.5; if (l < m) { const q = m / (l + 1e-5); ax *= q; ay *= q; az *= q; if (l < 1e-5) ax = m; } }
      O[p + 8] = ax; O[p + 9] = ay; O[p + 10] = az; O[p + 11] = d[o + 17]; O[p + 12] = d[o + 19]; O[p + 13] = d[o + 20]; O[p + 14] = d[o + 21]; O[p + 15] = d[o + 26] * t;
    }
    this.live = live; this.g.instanceCount = live; if (live) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, live * 16); this.buf.needsUpdate = true; }
  }
}

// ---------- solid debris: casings, chips, splinters, glass, chunks ----------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), NONE = new THREE.Matrix4().makeScale(0, 0, 0);
class Bits {
  constructor(scene, n) {
    this.n = n; this.i = 0; this.d = new Float32Array(n * 18); // pos, vel, euler, spin3 -> 12, life, floor, scale3, bounce
    const g = new THREE.IcosahedronGeometry(0.58, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, Math.sign(p.getX(i)) * Math.min(0.5, Math.abs(p.getX(i)) * 1.15), p.getY(i), p.getZ(i)); g.computeVertexNormals();
    const mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.25 }), { solid: false, byPos: true }), base = mat.onBeforeCompile; mat.onBeforeCompile = s => { base(s); s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', LEFT); }; mat.customProgramCacheKey = () => 'bits';
    const m = this.m = new THREE.InstancedMesh(g, mat, n); m.frustumCulled = false; m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < n; i++) { m.setMatrixAt(i, NONE); m.setColorAt(i, _c.set(0)); } scene.add(m); this.floor = () => 0;
  }
  add(x, y, z, vx, vy, vz, sx, sy, sz, cr, cg, cb, floor, life = 9, bounce = 0.35) {
    const i = this.i, d = this.d, o = i * 18; this.i = (i + 1) % this.n; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz; d[o + 6] = R() * 6; d[o + 7] = R() * 6; d[o + 8] = R() * 6; d[o + 9] = r(16); d[o + 10] = r(16); d[o + 11] = r(16); d[o + 12] = life; d[o + 13] = floor + Math.min(sx, sy, sz) * 0.5; d[o + 14] = sx; d[o + 15] = sy; d[o + 16] = sz; d[o + 17] = bounce; this.m.setColorAt(i, _c.setRGB(cr, cg, cb)); this.m.instanceColor.needsUpdate = true;
  }
  update(dt) {
    const d = this.d; let dirty = false;
    for (let i = 0; i < this.n; i++) {
      const o = i * 18; if (d[o + 12] <= 0) continue; d[o + 12] -= dt; const l = d[o + 12], moving = d[o + 17] >= 0; if (!moving && l > 0.5) continue; dirty = true; if (l <= 0) { this.m.setMatrixAt(i, NONE); continue; }
      if (moving) { const x = d[o], z = d[o + 2]; d[o + 4] -= 11 * dt; for (let k = 0; k < 3; k++) { d[o + k] += d[o + 3 + k] * dt; d[o + 6 + k] += d[o + 9 + k] * dt; }
        const q = walled(x, z, d[o], d[o + 2], d[o + 1]); if (q === 2) { d[o] = x; d[o + 2] = z; d[o + 3] *= -0.3; d[o + 5] *= -0.3; } else if (q && d[o + 13] > 1) d[o + 13] = this.floor(d[o], d[o + 13] + 0.2, d[o + 2]) + Math.min(d[o + 14], d[o + 15], d[o + 16]) * 0.5;
        if (d[o + 1] < d[o + 13]) { d[o + 1] = d[o + 13]; const v = -d[o + 4]; if (v < 0.7) { d[o + 17] = -1; d[o + 6] = d[o + 8] = 0; } else { d[o + 4] = v * d[o + 17]; d[o + 3] *= 0.55; d[o + 5] *= 0.55; for (let k = 9; k < 12; k++) d[o + k] = r(12); } } }
      this.m.setMatrixAt(i, _m.compose(_p.set(d[o], d[o + 1], d[o + 2]), _q.setFromEuler(_e.set(d[o + 6], d[o + 7], d[o + 8])), _s.set(d[o + 14], d[o + 15], d[o + 16]).multiplyScalar(Math.min(1, l * 2))));
    }
    if (dirty) this.m.instanceMatrix.needsUpdate = true;
  }
}

// ---------- decals ----------
// Atlas tiles: 0-2 pools, 3-5 spatter thrown along +x, 6 single drops, 7 wall splash with runs, 8-9 scorch, 10 bullet hole, 11 cracked crater, 12 skid, 13 scuffed drops.
const DT = 4, DS = 256;
function decalTex() {
  const c = document.createElement('canvas'); c.width = c.height = DS; const g = c.getContext('2d', { willReadFrequently: true }), out = new Uint8Array(DT * DT * DS * DS * 4), C = DS / 2;
  let sd = 1; const h = () => hash(sd++, 7, 13), blob = (x, y, s, e = 1, a = 0) => { g.beginPath(); g.ellipse(x, y, s, s * e, a, 0, 6.3); g.fill(); };
  const cell = (x, y) => { let a = 9, b = 9; const X = Math.floor(x), Y = Math.floor(y); for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const d = Math.hypot(X + i + hash(X + i, Y + j, 1) - x, Y + j + hash(X + i, Y + j, 2) - y); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return b - a; }; // distance to the edge between chunks
  const draw = [
    ...[0, 1, 2].map(() => () => { for (let i = 0; i < 34; i++) { const a = h() * 6.28, d = C * (0.6 + h() * 0.34); blob(C + Math.cos(a) * d, C + Math.sin(a) * d, 1.2 + h() ** 2 * 5, 0.75, a); } }),
    ...[0, 1, 2].map(() => () => { for (let i = 0; i < 7; i++) blob(34 + h() * 46, C + (h() - 0.5) * 44, 7 + h() * 13, 0.75, (h() - 0.5) * 0.8); const arm = Array.from({ length: 9 }, () => [(h() - 0.5) * 1.15, 0.35 + h() * 0.65]); for (let i = 0; i < 170; i++) { const [b, m] = arm[i % 9], t = h() ** 0.8 * m, a = b + (h() - 0.5) * 0.16 + (h() < 0.2 ? (h() - 0.5) * 0.8 : 0), d = 24 + t * (DS - 62), s = (1.1 - t) ** 2 * 7 * h() + 0.9 + h() ** 3 * 4.5; blob(26 + Math.cos(a) * d * 0.96, C + Math.sin(a) * d * 0.8, s * (1 + t * 2.2), 1 / (1.1 + t * 1.8), a); } }),
    () => { blob(C, C, C * 0.42, 0.9, 0.4); for (let i = 0; i < 22; i++) { const a = h() * 6.28, d = C * (0.45 + h() * 0.45); blob(C + Math.cos(a) * d, C + Math.sin(a) * d, 2 + h() * 9, 0.6, a); } },
    () => { for (let i = 0; i < 90; i++) { const a = h() * 6.28, d = h() ** 1.4 * C * 0.86; blob(C + Math.cos(a) * d, C * 0.8 + Math.sin(a) * d * 0.72, (1 - d / C) * 20 * h() + 2, 0.85, a); } for (let i = 0; i < 9; i++) { const x = C + (h() - 0.5) * C * 0.75, y = C * (0.75 + h() * 0.35), w = 1.6 + h() * 3, l = 25 + h() ** 2 * 95; blob(x, y, w * 1.7); g.fillRect(x - w / 2, y, w, l); blob(x, y + l, w * 0.75, 1.7); } },
    null, null, null, null, null,
    () => { for (let i = 0; i < 46; i++) { const a = h() * 6.28, d = h() ** 0.7 * C * 0.9; blob(C + Math.cos(a) * d, C + Math.sin(a) * d, 1.5 + h() * 6, 0.7, a); } },
  ];
  const SEED = [1, 205, 409, 613, 2481, 4329, 6184, 6316, 0, 0, 0, 0, 0, 6928]; // shapes picked by eye
  const soft = (a, w, n) => { // box blur, n times in both directions; the canvas filter blurs every stroke on its own (0.5 s in all) and Safari has none
    for (let q = 0; q < n * 2; q++) { const d = new Float32Array(DS * DS); for (let j = 0; j < DS; j++) { const o = j * DS; let t = 0; for (let i = -w; i <= w; i++) t += a[o + Math.max(0, i)]; for (let i = 0; i < DS; i++) { d[i * DS + j] = t / (2 * w + 1); t += a[o + Math.min(DS - 1, i + w + 1)] - a[o + Math.max(0, i - w)]; } } a = d; } return a;
  };
  for (let k = 0; k < 14; k++) {
    sd = SEED[k] || 1; g.clearRect(0, 0, DS, DS); g.fillStyle = '#fff'; draw[k]?.(); const px = g.getImageData(0, 0, DS, DS).data, raw = new Float32Array(DS * DS); for (let i = 0; i < raw.length; i++) raw[i] = px[i * 4 + 3] / 255; const im = draw[k] ? soft(raw, 1, 2) : raw, th = draw[k] ? soft(raw, 6, 3) : raw, ox = k % DT * DS, oy = (k / DT | 0) * DS;
    for (let j = 0; j < DS; j++) for (let i = 0; i < DS; i++) { // r alpha, g tone, b gloss, a thickness
      const u = (i + 0.5) / DS, v = (j + 0.5) / DS, x = u * 2 - 1, y = v * 2 - 1, q = Math.hypot(x, y), s = j * DS + i, n = (draw[k] && k > 2 ? im[s] : q < 1.1 || k === 12) ? fbm(u, v, 5, 4, 600 + k) : 0.5; let a = im[s], h = th[s] * (0.8 + n * 0.4), t = 1.3 - h * 0.7 + (n - 0.5) * 0.35, w = 1;
      if (k < 3 && q < 1.1) { const f = 0.66 - q + (fbm(u, v, 3, 4, 21 + k) - 0.5) * 0.62; if (f > 0) { a = Math.max(a, ss(0, 0.035, f)); h = Math.max(h, ss(0, 0.2, f)); t = 1 - h * 0.42 + (n - 0.5) * 0.4; } }
      else if (q < 1.1 && (k === 8 || k === 9)) { const ray = fbm((Math.atan2(y, x) / 6.2832 + 0.5) % 1, 0.3, 22, 3, 640 + k), m = q + (n - 0.5) * 0.5 + (ray - 0.5) * 0.7 * q; a = Math.max(ss(0.98, 0.4, m), ss(1, 0.5, q) * ss(0.56, 0.7, ray) * 0.8) * ss(1, 0.86, q) * (0.97 - ss(0.35, 0.7, m) * ss(0.4, 0.65, fbm(u, v, 22, 3, 9)) * 0.75); t = 0.3 + ss(0.3, 0.9, m) * 0.7 + ss(0.6, 0.75, fbm(u, v, 14, 3, 31 + k)) * 1.6; w = 0; }
      else if (k === 10) { const m = q + (n - 0.5) * 0.5; a = ss(0.8, 0.5, m); t = m < 0.3 ? 0.03 : 0.5 + ss(0.3, 0.6, m) * 1.6; w = 0; }
      else if (k === 11) { const p = q ** 0.7 / (q + 1e-3), n2 = fbm(u, v, 14, 3, 77), c = cell(x * p * 4.6 + n * 2.6, y * p * 4.6 + n2 * 1.6), m = q + (n - 0.5) * 0.6, z = ss(0.26, 0.4, m); a = Math.max(ss(0.4, 0.28, m), Math.max(ss(0.09, 0.02, c) * ss(1.02, 0.6, m), ss(0.72, 0.35, m + (n2 - 0.5) * 0.8) * 0.75)) * ss(1, 0.85, q); t = 0.07 + z * ss(0.02, 0.13, c) * (0.4 + 1.1 * n2); w = 0; } // hole, then broken slabs and cracks running out
      else if (k === 12) { a = ss(1, 0.7, Math.abs(y)) * (0.55 + 0.45 * fbm(0.5, v, 30, 1, 5)) * (0.65 + n * 0.5); t = 1; w = 0; }
      const e = i < 2 || j < 2 || i > DS - 3 || j > DS - 3 ? k === 12 && j > 1 && j < DS - 2 ? 1 : 0 : 1, o = ((oy + j) * DT * DS + ox + i) * 4; out[o] = clamp(a, 0, 1) * 255 * e; out[o + 1] = clamp(t * 0.5, 0, 1) * 255; out[o + 2] = w * 255; out[o + 3] = (w ? clamp(h, 0, 1) : 1 - clamp(t, 0, 1)) * 255;
    }
  }
  const t = new THREE.DataTexture(out, DT * DS, DT * DS, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
const RING = { pool: [0, 130], blood: [130, 550], mark: [550, 770], skid: [770, 1230] }, ND = 1230; // each kind reuses its own oldest, so droplets never wipe out the pools
class Decals {
  constructor(scene) {
    const tex = { value: decalTex() }, mat = patch(new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { solid: false, byPos: true }), base = mat.onBeforeCompile, key = mat.customProgramCacheKey;
    mat.onBeforeCompile = s => { base(s); s.uniforms.dTex = tex;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 dk; varying vec3 vK, vDN, vDC; varying vec2 vDU;').replace('#include <project_vertex>', '#include <project_vertex>\nvK = dk; vDU = uv; vDN = normalize(instanceMatrix[1].xyz); vDC = instanceMatrix[3].xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D dTex; varying vec3 vK, vDN, vDC; varying vec2 vDU;').replace('float ign(vec2 p)', 'float bidOf(vec2 p){ return texelFetch(uBidT, ivec2(clamp(floor(p), vec2(0.), vec2(uN - 1.))), 0).r; }\nfloat ign(vec2 p)')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float dt5 = dot(px, r1); vec2 o = vec2(mod(vK.x, 4.), floor(vK.x / 4. + .01)), dh = vec2(texture2D(dTex, (o + clamp(vDU + dFdx(vDU), .004, .996)) / 4.).a, texture2D(dTex, (o + clamp(vDU + dFdy(vDU), .004, .996)) / 4.).a) - dt4.a; dh *= .016 * vK.z; vec3 gr = sign(dt5) * (dh.x * r1 + dh.y * r2); normal = normalize(abs(dt5) * normal - gr); }')
        .replace('#include <map_fragment>', `vec4 dt4 = texture2D(dTex, (vec2(mod(vK.x, 4.), floor(vK.x / 4. + .01)) + clamp(vDU, .004, .996)) / 4.); diffuseColor.rgb *= dt4.g * 2.; diffuseColor.a = dt4.r * vK.z; if (diffuseColor.a < .02) discard;
          if (abs(vDN.y) < .5) { // on a wall: the cut of the building on either side counts, and it ends where the wall does
            float s1 = bidOf(vWP.xz - vDN.xz * .3), c0 = bidOf(vDC.xz - vDN.xz * .3); if (abs(s1 - c0) > .5 || vWP.y > texelFetch(uCutT, ivec2(int(s1 + .5), 0), 0).r && texelFetch(uCutT, ivec2(int(s1 + .5), 0), 0).g > ign(gl_FragCoord.xy)) discard;
            vec2 wq = vWP.xz - vDN.xz * .05; if (vWP.y > uFloor + .09 && (abs(s1 - uCur) < .5 || abs(bidOf(vWP.xz + vDN.xz * .3) - uCur) < .5) && (abs(vDN.x) > abs(vDN.z) ? cell(uWallT, wq + vec2(.5, 0.)).r : cell(uWallT, wq + vec2(0., .5)).g) > ign(gl_FragCoord.xy)) discard; // the wall itself is switched off
          } else { if (vWP.y > .3 && abs(bidOf(vWP.xz) - bidOf(vDC.xz)) > .5) discard; ${LEFT} } // not past the edge of an upper floor`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.95, vK.y + .08, dt4.b);').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= .35; reflectedLight.directSpecular *= .035 / (.035 + max(reflectedLight.directSpecular.r, max(reflectedLight.directSpecular.g, reflectedLight.directSpecular.b)));'); };
    mat.customProgramCacheKey = () => key() + 'decal';
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); this.k = new THREE.InstancedBufferAttribute(new Float32Array(ND * 3), 3); g.setAttribute('dk', this.k);
    const m = this.m = new THREE.InstancedMesh(g, mat, ND); m.receiveShadow = true; m.frustumCulled = false; m.renderOrder = 1; for (let i = 0; i < ND; i++) { m.setMatrixAt(i, NONE); m.setColorAt(i, _c.set(0)); } scene.add(m); this.at = { pool: 0, blood: 0, mark: 0, skid: 0 }; this.grow = []; this.pools = [];
  }
  slot(ring) { const [a, b] = RING[ring], i = a + this.at[ring]; this.at[ring] = (this.at[ring] + 1) % (b - a); if (ring === 'pool') this.pools[i] = null; for (let k = this.grow.length - 1; k >= 0; k--) if (this.grow[k].i === i) this.grow.splice(k, 1); return i; }
  // On the ground: turned by a, sx by sz. rough: 0.1 is wet. time: how long it takes to spread, after a wait.
  add(ring, tile, x, y, z, sx, sz, a, cr, cg, cb, rough, alpha = 1, time = 0, wait = 0) {
    if (ring === 'blood' || ring === 'pool') { cr *= 0.74; cg *= 0.74; cb *= 0.74; } const i = this.slot(ring); this.k.setXYZ(i, tile, rough, alpha); this.k.needsUpdate = true; this.m.setColorAt(i, _c.setRGB(cr, cg, cb)); this.m.instanceColor.needsUpdate = true; const o = { i, x, y: y + 0.012 + R() * 0.012, z, sx, sz, a, t: -wait, d: time, nx: 0, nz: 0 }; if (time || wait) this.grow.push(o); this.set(o, time || wait ? 0 : 1); return o;
  }
  wall(ring, tile, x, y, z, nx, nz, size, a, cr, cg, cb, rough, wait = 0) { const o = this.add(ring, tile, x, y, z, size, size, a, cr, cg, cb, rough, 1, wait ? 0.01 : 0, wait); o.y = y; o.nx = nx; o.nz = nz; o.x += nx * (0.015 + R() * 0.012); o.z += nz * (0.015 + R() * 0.012); this.set(o, wait ? 0 : 1); }
  // Blood that runs into a pool widens it: a second outline across the first looks like scales.
  feed(x, y, z, size, green) {
    const o = this.pools.find(o => o && o.green === green && Math.abs(o.y - y) < 0.1 && o.sx + o.sz < 4.6 && Math.hypot(o.x - x, o.z - z) < (o.sx + o.sz + size * 2) * 0.13); if (!o) return false;
    const k = Math.sqrt(1 + 0.8 * size * size / (o.sx * o.sz)); o.f = o.k / k; o.sx *= k; o.sz *= k; o.t = -0.35; o.d = 4.5; if (!this.grow.includes(o)) this.grow.push(o); return true;
  }
  set(o, k) { o.k = k; if (o.nx || o.nz) { _m.makeBasis(_a.set(o.nz, 0, -o.nx), _b.set(o.nx, 0, o.nz), _p.set(0, -1, 0)); _q.setFromRotationMatrix(_m); if (o.a) _q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, o.a)); } else _q.setFromAxisAngle(UP, o.a); this.m.setMatrixAt(o.i, k <= 0 ? NONE : _m.compose(_p.set(o.x, o.y, o.z), _q, _s.set(o.sx * k, 1, o.sz * k))); this.m.instanceMatrix.needsUpdate = true; }
  update(dt) { for (let i = this.grow.length - 1; i >= 0; i--) { const g = this.grow[i]; g.t += dt; if (g.t < 0) continue; const k = g.d ? Math.min(1, g.t / g.d) : 1, f = g.f ?? 0.3; this.set(g, f + (1 - f) * (1 - (1 - k) ** 3)); if (k >= 1) this.grow.splice(i, 1); } }
  clear() { for (let i = 0; i < ND; i++) this.m.setMatrixAt(i, NONE); this.m.instanceMatrix.needsUpdate = true; this.grow.length = this.pools.length = 0; }
}

// ---------- the game's effects ----------
const BLOOD = [0.092, 0.0055, 0.003], BILE = [0.062, 0.056, 0.013];
const STONE = { masonry: [0.3, 0.27, 0.23], ground: [0.13, 0.13, 0.135], wood: [0.24, 0.16, 0.09] };
export class FX {
  constructor(scene) {
    this.scene = scene; const S = this.S = new Sprites(scene, 3600); this.bits = new Bits(scene, 420); this.dec = new Decals(scene); this.jobs = []; this.time = 0; this.night = 0; this.stop = 0; this.dt = 0;
    S.land = (x, y, z, vx, vz, s, green) => { const c = green ? BILE : BLOOD; this.dec.add('blood', R() < 0.5 ? 6 : 13, x, y - 0.03, z, s * rnd(2.2, 4), s * rnd(1.4, 2.4), Math.atan2(-vz, vx), c[0], c[1], c[2], 0.14); };
    // the old two pools, for callers that place single particles
    this.glow = { add: (x, y, z, vx, vy, vz, life, s0, s1, cr, cg, cb, a = 1, grav = 0, drag = 0, floor = -9) => { const o = S.put(T.glow, EM, 1, x, y, z, vx, vy, vz, life, s0 * 1.5, s1 * 1.5, cr, cg, cb, a, grav, drag); S.d[o + 12] = floor; } };
    this.dust = { add: (x, y, z, vx, vy, vz, life, s0, s1, cr, cg, cb, a = 1, grav = 0, drag = 0, floor = -9) => { const o = S.put(T.smoke + (R() * 4 | 0), LIT, 0, x, y, z, vx, vy, vz, life, s0 * 1.25, s1 * 1.35, Math.min(0.72, cr * 1.6), Math.min(0.72, cg * 1.6), Math.min(0.74, cb * 1.6), Math.min(1, a * 1.3), grav, drag); S.d[o + 12] = floor; S.d[o + 18] = r(0.5); S.d[o + 26] = 0.35; } };
    this.lamp = new THREE.PointLight(0xffa050, 0, 30, 1.7); this.lamp.k = 9; this.lamp.tail = 0; scene.add(this.lamp); // explosions and fire bursts; the muzzle flash light belongs to main.js
    this.weather(scene); this.arcs(scene); this.beams(scene);
    // Set by main.js: hit(origin, dir, max) -> [distance, nx, nz], car(origin, dir, max) -> [distance, vehicle], floor(x, y, z) -> height of the floor below.
    this.env = { hit: (o, d, m) => [m, 0, 0], car: (o, d, m) => [m, null], floor: (x, y) => Math.max(0, Math.floor((y + 0.05) / H) * H) }; S.floor = this.bits.floor = (x, y, z) => this.env.floor(x, y, z);
  }
  later(t, f) { if (this.jobs.length < 420) this.jobs.push([t, f]); }
  puff(x, y, z, vx, vy, vz, life, s0, s1, c, k, a, drag = 1.5, grav = 0, tile = T.smoke) { const S = this.S, o = S.put(tile + (R() * (tile === T.smoke ? 4 : 2) | 0), LIT, 0, x, y, z, vx, vy, vz, life, s0, s1, c[0] * k, c[1] * k, c[2] * k, a, grav, drag); S.d[o + 18] = r(0.7); S.d[o + 26] = 0.4; return o; }
  spark(x, y, z, vx, vy, vz, life, w, floor, k = 1) { const S = this.S, o = S.put(T.streak, EM, 1, x, y, z, vx, vy, vz, life, w, w * 0.5, 15 * k, 7 * k, 2 * k, 1, 11, 0.8), d = S.d; d[o + 12] = floor + 0.02; d[o + 22] = 0.02; d[o + 25] = 99; d[o + 28] = 0.75; }

  // ---------- shots ----------
  muzzle(x, y, z, dx, dy, dz, big, floor = this.env.floor(x, y - 0.6, z), kick = big ? 1.6 : 0.6) {
    const S = this.S, d = S.d, k = 0.75 + kick * 0.4; let o; x -= dx * 0.14; y -= dy * 0.14; z -= dz * 0.14; // the gun has already kicked back when this is first seen
    const L = (big ? 0.62 : 0.5) * k * rnd(0.8, 1.2); o = S.put(T.tongue + (R() * 2 | 0), EM, 0.9, x + dx * L * 0.95, y + dy * L * 0.95, z + dz * L * 0.95, dx * L, dy * L, dz * L, 0.05, L * (big ? 0.85 : 0.55), L * 0.5, 14, 7.5, 2.4, 1, 0, -1); d[o + 25] = 99; d[o + 27] = 5;
    o = S.put(T.star + (R() * 2 | 0), EM, 0.95, x + dx * 0.03, y + dy * 0.03, z + dz * 0.03, 0, 0, 0, 0.036, 0.4 * k, 0.48 * k, 12, 6.8, 2.6); d[o + 25] = 99; d[o + 27] = 6;
    o = S.put(T.glow, EM, 1, x, y, z, 0, 0, 0, 0.07, 1.9 * k, 1.2 * k, 1.1, 0.5, 0.14, 0.8); d[o + 25] = 99;
    for (let i = 0; i < (big ? 9 : 3); i++) { const v = rnd(5, 12); this.spark(x, y, z, dx * v + r(1.7), dy * v + r(1.4), dz * v + r(1.7), rnd(0.07, 0.2), 0.035, floor, 0.8); }
    for (let i = 0; i < (big ? 5 : 2); i++) this.puff(x + dx * i * 0.12, y + dy * i * 0.12, z + dz * i * 0.12, dx * rnd(0.8, 2.6) + r(0.2), 0.25 + R() * 0.3, dz * rnd(0.8, 2.6) + r(0.2), rnd(0.5, 1), 0.12, (big ? 1.15 : 0.7) * rnd(0.8, 1.2), [0.62, 0.6, 0.58], 1, big ? 0.34 : 0.24, 2.6);
    o = this.puff(x, y + 0.03, z, dx * 0.25, 0.42, dz * 0.25, 1.1, 0.1, 0.45, [0.7, 0.7, 0.7], 1, 0.22, 0.6, 0, T.wisp); d[o + 17] = r(0.5); d[o + 23] = 0.7;
    if (big !== 'none') { const s = rnd(1.4, 2.4); this.bits.add(x - dx * 0.42, y - 0.02, z - dz * 0.42, -dz * s - dx * 0.5 + r(0.35), rnd(1.8, 2.9), dx * s - dz * 0.5 + r(0.35), big ? 0.095 : 0.068, big ? 0.042 : 0.026, big ? 0.042 : 0.026, big ? 0.3 : 0.5, big ? 0.03 : 0.31, big ? 0.02 : 0.1, floor, 14, 0.45); }
  }
  tracer(a, b, thin) { // a streak that crosses the gap in a few frames, and the thin trail it leaves
    const S = this.S, d = S.d, l = a.distanceTo(b); if (l < 0.6) return; _a.subVectors(b, a).divideScalar(l); const L = thin ? 0.7 : 1.3; let o = S.put(T.streak, EM, 1, a.x, a.y, a.z, _a.x, _a.y, _a.z, 0.6, thin ? 0.05 : 0.07, 0.06, 11, 7, 3, 1); d[o + 10] = 150; d[o + 12] = l; d[o + 22] = L; d[o + 23] = 0.3 + R() * Math.min(1.5, l * 0.3); d[o + 24] = 3; d[o + 25] = 99; d[o + 27] = 9;
    o = S.put(T.glow, EM, 0.9, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, _a.x * l / 2, _a.y * l / 2, _a.z * l / 2, thin ? 0.08 : 0.15, 0.05, 0.09, 0.9, 0.62, 0.38, thin ? 0.3 : 0.5, 0, -1); S.d[o + 25] = 99; S.d[o + 27] = 1;
  }
  // What a bullet flying along d struck at point p. Finds the surface itself, so guests replaying a shot see the same.
  hit(p, d, n = 7) {
    _a.set(p.x - d.x * 0.45, p.y - d.y * 0.45, p.z - d.z * 0.45); const [tv, v] = this.env.car(_a, d, 0.75); if (v) { this.impact(p.x, p.y, p.z, -d.x, -d.z, 'metal', n); if (!v.T.open && p.y > 0.95 && R() < 0.5) this.glass(p.x, p.y, p.z, -d.x, -d.z, 10); void tv; return; }
    const [t, nx, nz] = this.env.hit(_a, d, 0.75); if (t >= 0.75) return; this.impact(p.x, p.y, p.z, nx, nz, this.surface(p, nx, nz), n);
  }
  surface(p, nx, nz) {
    if (!nx && !nz) return 'ground'; const a = W.buildingAt(p.x - nx * 0.4, p.z - nz * 0.4), b = W.buildingAt(p.x + nx * 0.4, p.z + nz * 0.4); if (!a && !b) return 'metal'; if (a && !b && p.y < H && W.kindAt(a, 0) === 'shop' && p.y > 0.5 && p.y < 2.6 && R() < 0.35) return 'glass';
    const q = nx ? p.x : p.z; return Math.abs(q - Math.round(q)) < 0.16 ? 'masonry' : 'wood';
  }
  impact(x, y, z, nx, nz, kind, n = 7) {
    const S = this.S, up = nx || nz ? 0 : 1, fl = this.env.floor(x + nx * 0.3, y, z + nz * 0.3), k = n / 7; x += nx * 0.04; z += nz * 0.04; let o;
    if (kind === 'metal') { this.sparks(x, y, z, nx, nz, n + 3, fl); return; } if (kind === 'glass') { this.glass(x, y, z, nx, nz, 12 * k); return; }
    const c = STONE[kind] || STONE.masonry; for (let i = 0; i < 2 + 2 * k; i++) { const v = rnd(0.6, 3.2); this.puff(x, y, z, nx * v + r(0.5), up * v * 0.9 + rnd(0.1, 0.7), nz * v + r(0.5), rnd(0.45, 1.1), 0.14, rnd(0.5, 1) * (0.7 + 0.3 * k), c, 1.45, 0.3 + 0.2 * k, 3.4, 0.25); }
    o = S.put(T.grit + (R() * 2 | 0), LIT, 0, x + nx * 0.15, y + up * 0.15, z + nz * 0.15, nx * 1.6, 0.6, nz * 1.6, 0.32, 0.2, 0.95 * (0.6 + 0.4 * k), c[0] * 1.6, c[1] * 1.6, c[2] * 1.6, 0.35 + 0.55 * k, 3, 2); S.d[o + 25] = 40;
    for (let i = 0; i < 2 + 3 * k; i++) { let q; const s = kind === 'wood' ? rnd(0.09, 0.2) : rnd(0.03, 0.075), w = kind === 'wood' ? 0.02 : s * rnd(0.5, 0.9); this.bits.add(x, y, z, nx * rnd(1, 3.6) + r(1.3), rnd(0.6, 2.8) + up * 1.4, nz * rnd(1, 3.6) + r(1.3), s, w, w, c[0] * (q = rnd(0.5, 1.15)), c[1] * q, c[2] * q, fl, rnd(4, 9), 0.3); }
    if (kind !== 'wood') { o = S.put(T.glow, EM, 1, x, y, z, 0, 0, 0, 0.05, 0.4, 0.2, 6, 3.4, 1.2, 0.8); S.d[o + 25] = 99; for (let i = 0; i < 2; i++) this.spark(x, y, z, nx * 3 + r(2.5), R() * 3, nz * 3 + r(2.5), rnd(0.08, 0.2), 0.03, fl, 0.6); }
    const s = rnd(0.13, 0.2), t = kind === 'wood' ? 1.1 : 0.8; if (up) this.dec.add('mark', 10, x, y, z, s, s, R() * 6, c[0] * t, c[1] * t, c[2] * t, 0.9); else if (kind === 'masonry') this.dec.wall('mark', 10, x - nx * 0.04, y, z - nz * 0.04, nx, nz, s, R() * 6, c[0] * t, c[1] * t, c[2] * t, 0.9);
  }
  sparks(x, y, z, nx, nz, n = 7, fl = this.env.floor(x, y, z)) {
    const S = this.S; let o = S.put(T.star + (R() * 2 | 0), EM, 1, x, y, z, 0, 0, 0, 0.05, 0.42, 0.3, 11, 7, 3.4); S.d[o + 25] = 99; o = S.put(T.glow, EM, 1, x, y, z, 0, 0, 0, 0.1, 1, 0.5, 1.6, 0.8, 0.25, 0.8); S.d[o + 25] = 99;
    for (let i = 0; i < n * 1.4; i++) { const v = rnd(1, 5.5), a = R() * 6.283, s = rnd(0.4, 2.6); this.spark(x, y, z, nx * v + Math.cos(a) * s, rnd(-0.4, 3.4), nz * v + Math.sin(a) * s, rnd(0.16, 0.5), rnd(0.028, 0.05), fl); } this.puff(x, y, z, nx * 0.8, 0.5, nz * 0.8, 0.7, 0.12, 0.6, [0.4, 0.4, 0.4], 1, 0.22, 2);
  }
  glass(x, y, z, nx, nz, n = 14) {
    const fl = this.env.floor(x + nx * 0.3, y, z + nz * 0.3), S = this.S; for (let i = 0; i < n; i++) { const s = rnd(0.03, 0.09); this.bits.add(x + r(0.15), y + r(0.2), z + r(0.15), nx * rnd(0.5, 3) + r(1.4), rnd(0.2, 2.6), nz * rnd(0.5, 3) + r(1.4), s, 0.012, s * rnd(0.5, 1), 0.2, 0.27, 0.27, fl, rnd(6, 12), 0.25); }
    for (let i = 0; i < n * 0.7; i++) { const o = S.put(T.dot, LIT, 0.4, x + r(0.2), y + r(0.25), z + r(0.2), nx * rnd(0.5, 3) + r(1.6), rnd(0, 2.4), nz * rnd(0.5, 3) + r(1.6), rnd(0.3, 0.6), 0.05, 0.03, 4, 4.8, 5, 0.9, 10, 0.5); S.d[o + 12] = fl + 0.02; } this.puff(x, y, z, nx * 0.6, 0.2, nz * 0.6, 0.5, 0.2, 0.8, [0.7, 0.75, 0.78], 1, 0.2, 2);
  }

  // ---------- blood ----------
  // (dx, dz): where the blow was going, length 1 for a bullet. n: 6 body, 12 head.
  blood(x, y, z, dx, dz, n, floor, green) {
    const S = this.S, d = S.d, c = green ? BILE : BLOOD, l = Math.hypot(dx, dz), ux = l ? dx / l : 0, uz = l ? dz / l : 0, v = Math.min(l, 1.4), head = n > 9; let o;
    for (let i = 0; i < (head ? 4 : 2); i++) { const s = rnd(0.4, 1.7) * v; o = this.puff(x + ux * 0.15, y, z + uz * 0.15, ux * s * 1.6 + r(0.4), rnd(0.1, 0.9), uz * s * 1.6 + r(0.4), rnd(0.28, 0.5), 0.22, rnd(0.65, 0.95) * (head ? 1.35 : 1), c, 2.4, 0.62, 3, 1.5, T.mist); d[o + 25] = 30; }
    for (let i = 0; i < (head ? 3 : 2); i++) { const s = rnd(1.4, 3.2) * v; o = S.put(T.spat + (R() * 2 | 0), LIT, 0, x + ux * 0.2, y, z + uz * 0.2, ux * s + r(0.3), rnd(0.2, 1.2), uz * s + r(0.3), rnd(0.25, 0.42), 0.25, rnd(0.8, 1.25) * (head ? 1.25 : 1), c[0] * 1.7, c[1] * 1.7, c[2] * 1.7, 1, 5, 1.5); d[o + 25] = 40; d[o + 26] = 0.25; }
    for (let i = 0; i < n * 1.3; i++) { const s = rnd(0.8, 4.6) * v, w = rnd(0.035, 0.085); o = S.put(T.drop, LIT, 0, x, y, z, ux * s + r(1), rnd(0.2, 3) + (head ? 0.8 : 0), uz * s + r(1), 1.6, w, w, c[0] * 1.8, c[1] * 1.8, c[2] * 1.8, 1, 10, 0.35); d[o + 12] = floor + 0.03; d[o + 22] = 0.022; d[o + 24] = R() < (head ? 0.4 : 0.3) ? 2 : 1; d[o + 25] = 60; d[o + 27] = 20; }
    if (head) for (let i = 0; i < 6; i++) { const s = rnd(0.03, 0.095), q = rnd(0.35, 1), bone = i === 0 && !green ? 0.07 : 0; this.bits.add(x, y, z, ux * rnd(0.5, 3.5) * v + r(1.2), rnd(1, 3.4), uz * rnd(0.5, 3.5) * v + r(1.2), s, s * rnd(0.25, 0.6), s * rnd(0.4, 0.9), c[0] * q + bone, c[1] * q + bone * 0.7, c[2] * q + bone * 0.5, floor, 11, 0.12); }
    if (!l) return; const q = (head ? 1.5 : 1.05) * (0.6 + 0.4 * v) * rnd(0.8, 1.2), a = Math.atan2(-uz, ux) + r(0.25); // spatter behind, on the floor or on a wall close by
    if (l > 0.3) { _a.set(x, y, z); _b.set(ux, -0.12, uz).normalize(); const [t, nx, nz] = this.env.hit(_a, _b, 2.1); if (t < 2.1 && (nx || nz)) { this.dec.wall('blood', R() < 0.6 ? 7 : 1, x + _b.x * t, y + _b.y * t, z + _b.z * t, nx, nz, q * rnd(0.65, 0.95), r(0.2), c[0], c[1], c[2], 0.2, t / 8); return; } }
    if (R() < (head ? 1 : 0.6)) { const k = q * 0.5 + 0.35 * v; this.dec.add('blood', 3 + (R() * 3 | 0), x + ux * k, floor, z + uz * k, q * 1.5, q, a, c[0], c[1], c[2], 0.16, 1, 0.12, 0.16); }
  }
  // The final blow: more of everything, and a slow pool. main.js places the pool itself through decal().
  kill(x, y, z, dx, dz, head, floor, green, stump) {
    const S = this.S, d = S.d, c = green ? BILE : BLOOD; this.blood(x, y, z, dx * 0.7, dz * 0.7, 9, floor, green); if (!head) return;
    for (let i = 0; i < 14; i++) { const a = R() * 6.283, s = rnd(0.5, 3), o = S.put(T.drop, LIT, 0, x, y, z, Math.cos(a) * s + dx * 2, rnd(1.4, 4.6), Math.sin(a) * s + dz * 2, 1.8, 0.09, 0.07, c[0] * 1.9, c[1] * 1.9, c[2] * 1.9, 1, 10, 0.3); d[o + 12] = floor + 0.03; d[o + 22] = 0.024; d[o + 24] = R() < 0.3 ? 2 : 1; d[o + 25] = 60; d[o + 27] = 20; }
    const o = this.puff(x, y + 0.1, z, dx * 0.7, 0.7, dz * 0.7, 0.55, 0.35, 1.5, c, 2.6, 0.7, 2, 0.5, T.mist); d[o + 25] = 40;
    if (stump) for (let i = 1; i < 9; i++) this.later(i * 0.07, () => { const h = Math.max(0.25, 1.35 - (i * 0.07 / 0.5) ** 2 * 0.75), px = x + dx * i * 0.05, pz = z + dz * i * 0.05; for (let q = 0; q < 3; q++) { const w = rnd(0.05, 0.08), o = S.put(T.drop, LIT, 0, px, floor + h, pz, dx * 0.6 + r(0.5), (2.6 - i * 0.2) * rnd(0.7, 1.1), dz * 0.6 + r(0.5), 1.2, w, w, c[0] * 1.8, c[1] * 1.8, c[2] * 1.8, 1, 10, 0.2); d[o + 12] = floor + 0.03; d[o + 22] = 0.03; d[o + 24] = R() < 0.2 ? 2 : 1; d[o + 27] = 20; } });
  }
  decal(x, y, z, size, shade = 1, col = null) { const c = col ? BILE : [BLOOD[0] * shade * 0.85, BLOOD[1], BLOOD[2]], big = size > 0.8; if (big && this.dec.feed(x, y, z, size, !!col)) return; const o = this.dec.add(big ? 'pool' : 'blood', big ? R() * 3 | 0 : 6, x, y, z, size * rnd(0.8, 1.15), size * rnd(0.65, 1.05), R() * 6.28, c[0], c[1], c[2], 0.1, 1, big ? 4.5 : 0.25, big ? 0.35 : 0); if (big) { o.green = !!col; this.dec.pools[o.i] = o; } }

  // ---------- fire and smoke ----------
  fire(x, y, z, size) { // one lick of flame; callers repeat it every few frames
    const S = this.S, d = S.d, q = size; let o; if (y < this.env.floor(x, y + 0.3, z) + 0.25 && R() < 0.7) { const s = q * rnd(1.3, 2.3); o = S.put(T.bed + (R() * 5 | 0), FIRE, 0.6, x, y + s * 0.36, z, 0.1, 0.12 + R() * 0.2, 0, rnd(0.35, 0.65), s * 0.8, s, 1.9, 1.6, 1.4, 0.75); d[o + 17] = r(0.06) + (R() < 0.5 ? 100 : 0); d[o + 23] = 0.6; d[o + 25] = 7; d[o + 26] = 0.75; d[o + 27] = 3; d[o + 28] = 0.3; }
    else { o = S.put(T.flame + (R() * 4 | 0), FIRE, 0.72, x + r(0.2 * q), y + 0.5 * q, z + r(0.2 * q), r(0.12) + 0.06, 0.55 + R() * 0.8 * Math.sqrt(q), r(0.12), rnd(0.35, 0.7) * Math.min(1, 0.4 + q), 1.25 * q * rnd(0.75, 1.3), 0.85 * q, 2.1, 1.75, 1.5, 0.85); d[o + 17] = r(0.16) + (R() < 0.5 ? 100 : 0); d[o + 18] = r(0.4); d[o + 23] = 1.2; d[o + 25] = 6; d[o + 26] = 0.8; d[o + 27] = 3; d[o + 28] = 0.35; }
    if (R() < 0.16) { o = S.put(T.glow, EM, 1, x, y + 0.45 * q, z, 0, 0.3, 0, 0.5, 3 * q, 3.4 * q, 0.55, 0.16, 0.025, 0.42); d[o + 25] = 3; }
    if (R() < 0.3) { o = this.puff(x + r(0.2 * q), y + 1 * q, z + r(0.2 * q), 0.28 + r(0.15), 1.25 + R() * 0.5, r(0.2), rnd(2, 3.4), 0.55 * q, 2.6 * q, [0.085, 0.08, 0.078], 1, 0.55, 0.22, -0.06); d[o + 23] = 0.5; d[o + 25] = 5; }
    if (R() < 0.16) this.ember(x + r(0.3 * q), y + 0.4 * q, z + r(0.3 * q), 0.6, q);
  }
  ember(x, y, z, sp = 1, up = 1) { const S = this.S, o = S.put(T.dot, EM, 1, x, y, z, r(sp), (1.2 + R() * 2.2) * Math.min(1.3, up + 0.3), r(sp), rnd(0.8, 2.2), rnd(0.03, 0.055), 0.02, 13, 4, 0.8, 1, -0.35, 0.5), d = S.d; d[o + 23] = 5; d[o + 28] = 0.7; }
  steam(x, y, z, l) { const w = R() < 0.4, d = this.S.d, o = this.puff(x + r(0.22), y, z + r(0.22), 0.3 + r(0.15), rnd(0.9, 1.7), r(0.2), rnd(2.4, 4), 0.3, w ? 1.7 : 2.4, [0.75, 0.77, 0.82], 0.6 + l, w ? 0.11 : 0.06, 0.3, 0, w ? T.wisp : T.smoke); if (w) d[o + 17] = r(0.6); d[o + 23] = 0.8; d[o + 25] = 3; d[o + 26] = 0.6; }
  light(x, y, z, col, power, decay, tail = 0) { // tail: below this it dies slowly, like what is left burning
     const l = this.lamp; if (l.intensity > power * 1.5) return; l.position.set(x, y, z); l.color.set(col); l.intensity = power; l.k = decay; l.tail = tail; }
  scorch(x, y, z, size) { this.dec.add('mark', 8 + (R() * 2 | 0), x, y, z, size, size * rnd(0.85, 1.1), R() * 6.28, 0.016, 0.014, 0.013, 0.95, 0.92, 0.12); }
  boom(x, y, z, green, floor = this.env.floor(x, y + 0.3, z), size = 1) {
    if (green) { this.splat(x, y, z, floor); return; } const S = this.S, d = S.d, q = size, Y = floor + 0.1; let o; this.light(x, y + 1.6, z, 0xff9848, 170 * q, 6, 7 * q);
    // flash
    for (let i = 0; i < 3; i++) { o = S.put(T.ball + (i & 1), EM, 0.9, x + r(0.4), y + 0.7, z + r(0.4), 0, 0, 0, 0.075, 1.6 * q, 3.2 * q, 15, 11, 6); d[o + 25] = 99; } o = S.put(T.glow, EM, 1, x, y + 0.8, z, 0, 0, 0, 0.16, 6 * q, 7.5 * q, 1.9, 0.98, 0.32); d[o + 25] = 99; o = S.put(T.glow, EM, 1, x, y + 1, z, 0, 0.5, 0, 0.9, 8 * q, 6 * q, 0.5, 0.16, 0.03, 0.6); d[o + 25] = 99;
    // shockwave: a pressure ring, then dust driven along the ground
    o = S.put(T.ring, EM, 0.9, x, Y, z, 0, 0, 0, 0.17, 1.5, 10.5 * q, 0.34, 0.32, 0.29, 0.12); d[o + 21] = FLAT; d[o + 25] = 40; d[o + 27] = 0.8;
    for (let i = 0; i < 18 * q; i++) { const a = i / 18 / q * 6.283 + r(0.12), v = rnd(7, 11) * Math.sqrt(q); o = this.puff(x + Math.cos(a) * 0.6, Y + 0.12, z + Math.sin(a) * 0.6, Math.cos(a) * v, rnd(0.1, 0.8), Math.sin(a) * v, rnd(1, 2.2), 0.6, rnd(1.6, 2.8) * q, [0.3, 0.27, 0.235], 1.05, 0.55, 3.6); d[o + 25] = 14; }
    // fireball: billows that cool from white to red, then turn into the smoke behind them
    for (let i = 0; i < 20 * q; i++) { const a = R() * 6.283, e = R(), v = rnd(1.5, 5.5) * Math.sqrt(q); o = S.put(T.ball + (R() * 2 | 0), FIRE, 0.45, x + Math.cos(a) * 0.3, y + 0.45 + e * 0.3, z + Math.sin(a) * 0.3, Math.cos(a) * v * (1 - e * 0.5), 0.8 + e * 5, Math.sin(a) * v * (1 - e * 0.5), rnd(0.38, 0.75), 0.8 * q, rnd(1.9, 3.1) * q, 3.9, 3.3, 2.8, 1, -1.2, 3.2); d[o + 17] = R() * 6.28; d[o + 18] = r(1.4); d[o + 25] = 30; d[o + 26] = 0.8; d[o + 27] = 4; d[o + 28] = 0.6; }
    for (let i = 0; i < 22 * q; i++) { const a = R() * 6.283, e = R(), v = rnd(0.5, 3.4); o = this.puff(x + Math.cos(a) * 0.5, y + 0.6 + e, z + Math.sin(a) * 0.5, Math.cos(a) * v, 1.2 + e * 3.4, Math.sin(a) * v, rnd(1.8, 4), 1.1 * q, rnd(2.4, 4.2) * q, e < 0.6 ? [0.1, 0.095, 0.09] : [0.17, 0.16, 0.15], 1, 1, 1.5, -0.25); d[o + 23] = 0.6; d[o + 25] = 3; d[o + 26] = 0.3; }
    // sparks, embers, debris
    for (let i = 0; i < 52 * q; i++) { const a = R() * 6.283, v = 2 + 17 * R() ** 1.5; this.spark(x, y + 0.4, z, Math.cos(a) * v, 1 + 10 * R() ** 1.4, Math.sin(a) * v, rnd(0.3, 1.1), rnd(0.022, 0.05), floor, 0.8); }
    for (let i = 0; i < 26 * q; i++) this.ember(x + r(0.8), y + 0.6 + R(), z + r(0.8), 3, 1.6);
    for (let i = 0; i < 26 * q; i++) { const a = R() * 6.283, v = rnd(1.5, 8), s = rnd(0.05, 0.17), c = rnd(0.05, 0.22); this.bits.add(x, y + 0.3, z, Math.cos(a) * v, rnd(2.5, 9), Math.sin(a) * v, s, s * rnd(0.4, 0.9), s * rnd(0.5, 0.9), c, c * 0.95, c * 0.9, floor, rnd(6, 13), 0.3); }
    for (let i = 0; i < 5 * q; i++) { const a = R() * 6.283, l = rnd(0.4, 2.1) * q, fx = x + Math.cos(a) * l, fz = z + Math.sin(a) * l, n = rnd(14, 40) | 0; for (let k = 0; k < n; k++) this.later(0.35 + k * 0.075, () => this.fire(fx, floor + 0.02, fz, 0.5 * (1 - k / n) + 0.12)); }
    this.scorch(x, floor, z, 5.6 * q); if (q >= 1) this.dec.add('mark', 11, x, floor, z, 2 * q, 2 * q, R() * 6, 0.09, 0.084, 0.078, 0.95, 0.95);
    for (let i = 1; i < 14; i++) this.later(0.25 + i * 0.13, () => { const o = this.puff(x + r(0.7), Y + 0.3, z + r(0.7), 0.25 + r(0.2), 1.1, r(0.25), rnd(1.8, 2.8), 0.6, 2.6 * q, [0.1, 0.095, 0.09], 1, 0.75 * (1 - i / 18), 0.3); d[o + 23] = 0.5; d[o + 25] = 4; });
  }
  splat(x, y, z, floor) { // a bloater bursting: bile, meat and a cloud of gas that hangs about
    const S = this.S, d = S.d; let o; this.light(x, y + 1.2, z, 0xc8c090, 6, 7);
    for (let i = 0; i < 16; i++) { const a = R() * 6.283, v = rnd(0.8, 5.5); o = this.puff(x, y + rnd(0.6, 1.2), z, Math.cos(a) * v, rnd(-0.4, 2.6), Math.sin(a) * v, rnd(0.3, 0.75), 0.4, rnd(1, 2), i % 3 ? BLOOD : BILE, 1.9, 0.9, 3, 2, T.mist); d[o + 25] = 40; d[o + 26] = 0.7; o = S.put(T.spat + (i & 1), LIT, 0, x, y + 1, z, Math.cos(a) * v * 0.9, rnd(0.4, 3), Math.sin(a) * v * 0.9, rnd(0.3, 0.55), 0.25, rnd(0.7, 1.2), i % 3 ? 0.15 : 0.1, i % 3 ? 0.01 : 0.09, i % 3 ? 0.006 : 0.02, 1, 7, 1.6); d[o + 25] = 40; d[o + 26] = 0.5; }
    for (let i = 0; i < 90; i++) { const a = R() * 6.283, v = 0.6 + 8 * R() ** 1.7, w = rnd(0.03, 0.085), c = i % 3 ? BLOOD : BILE, e = R() * 0.75; o = S.put(T.drop, LIT, 0, x + Math.cos(a + r(0.6)) * e, y + rnd(0.3, 1.4), z + Math.sin(a + r(0.6)) * e, Math.cos(a) * v, rnd(0, 5.5) * rnd(0.5, 1), Math.sin(a) * v, 2, w, w, c[0] * 1.9, c[1] * 1.9, c[2] * 1.9, 1, 10, 0.3); d[o + 12] = floor + 0.03; d[o + 22] = 0.008 + 0.03 * R() ** 2; d[o + 24] = R() < 0.35 ? 2 : 1; d[o + 25] = 60; d[o + 27] = 20; }
    for (let i = 0; i < 16; i++) { const a = R() * 6.283, v = rnd(1, 5), s = rnd(0.06, 0.17), q = rnd(0.4, 1); this.bits.add(x, y + 0.9, z, Math.cos(a) * v, rnd(1.5, 5.5), Math.sin(a) * v, s, s * rnd(0.3, 0.7), s * rnd(0.5, 0.9), (i & 1 ? 0.1 : 0.075) * q, (i & 1 ? 0.007 : 0.05) * q, 0.008 * q, floor, 14, 0.12); }
    for (let i = 0; i < 26; i++) { const a = i * 2.4 + r(0.3), v = rnd(0.2, 2.6); o = this.puff(x + Math.cos(a) * 0.3, y + rnd(0.3, 1.1), z + Math.sin(a) * 0.3, Math.cos(a) * v, rnd(0, 0.5), Math.sin(a) * v, rnd(1.8, 4), 0.7, rnd(1.8, 3), [0.2, 0.19, 0.1], 1, 0.34, 1.6, -0.02); d[o + 23] = 0.5; d[o + 25] = 4; }
    for (let i = 0; i < 4; i++) { const a = i * 1.7 + R(), l = rnd(1.1, 1.9); this.dec.add('blood', 3 + i % 3, x + Math.cos(a) * l * 0.5, floor, z + Math.sin(a) * l * 0.5, l, l * 0.8, -a, BILE[0] * 0.55, BILE[1] * 0.45, BILE[2] * 0.5, 0.12, 0.9, 0.15, 0.1); } this.dec.add('pool', 1, x, floor, z, 2.7, 2.4, R() * 6, 0.045, 0.036, 0.011, 0.2, 1, 1.4); this.dec.add('pool', 3, x, floor, z, 2.6, 2, R() * 6, BLOOD[0], BLOOD[1], BLOOD[2], 0.16, 1, 0.2, 0.1);
  }
  // A petrol bottle breaking: a sheet of flame that runs outwards.
  splash(x, y, z) {
    const S = this.S, d = S.d, fl = this.env.floor(x, y + 0.3, z); let o; this.light(x, y + 1.2, z, 0xff8030, 60, 5); this.glass(x, y + 0.25, z, 0, 0, 16); o = S.put(T.glow, EM, 1, x, y + 0.4, z, 0, 0, 0, 0.16, 3, 4.6, 1.6, 0.7, 0.16); d[o + 25] = 99;
    for (let i = 0; i < 26; i++) { const a = R() * 6.283, v = rnd(1.5, 6.5); o = S.put(T.flame + (i & 3), FIRE, 0.65, x, y + 0.4, z, Math.cos(a) * v, rnd(0.5, 2.6), Math.sin(a) * v, rnd(0.35, 0.75), 0.6, rnd(1.1, 1.9), 3.6, 3.1, 2.8, 1, -0.6, 3.4); d[o + 17] = r(0.5); d[o + 25] = 30; d[o + 26] = 0.8; d[o + 27] = 3; } for (let i = 0; i < 6; i++) { const a = R() * 6.283; o = S.put(T.ball, FIRE, 0.5, x, y + 0.5, z, Math.cos(a) * 1.6, 1.6 + R(), Math.sin(a) * 1.6, rnd(0.4, 0.6), 0.8, 2, 3.6, 3.2, 3, 1, -1, 2.6); d[o + 17] = R() * 6; d[o + 25] = 30; d[o + 26] = 0.8; }
    for (let i = 0; i < 16; i++) this.ember(x, y + 0.4, z, 2.4, 1.2); for (let i = 0; i < 8; i++) this.puff(x + r(0.6), y + 0.8, z + r(0.6), r(0.8), rnd(1.2, 2.4), r(0.8), rnd(1.4, 2.4), 0.7, 2.4, [0.07, 0.065, 0.062], 1, 0.55, 1.2); this.scorch(x, fl, z, 4.6);
  }

  // ---------- vehicles ----------
  // Called each frame for every vehicle near the camera.
  car(v) {
    const dt = this.dt, T_ = v.T, s = Math.sin(v.ry), c = Math.cos(v.ry), sp = Math.hypot(v.vx, v.vz), k = v.hp / T_.hp, d = this.S.d; let o;
    if (T_.tank && !v.dead && k < 0.55 && (v.driven || k < 0.3) && !(v.fire > 0)) { const f = T_.L > 2.4 && v.type !== 'pickup' ? 2.1 : T_.L * 0.68, bad = k < 0.3; if (R() < dt * (bad ? 26 : 12)) { o = this.puff(v.x + s * f + r(0.35) * c, T_.open ? 0.6 : 1.02, v.z + c * f - r(0.35) * s, 0.25 + r(0.2), rnd(1, 1.7), r(0.2), rnd(1.4, 2.4), 0.3, bad ? 1.9 : 1.3, bad ? [0.1, 0.097, 0.095] : [0.6, 0.62, 0.65], bad ? rnd(0.6, 2.2) : 1, bad ? 0.55 : 0.22, 0.35); d[o + 23] = 0.5; } if (bad && R() < dt * 2.2) this.sparks(v.x + s * f, 0.9, v.z + c * f, r(0.5), r(0.5), 4); }
    if (sp < 1.5 || v.dead && sp < 3) { v.skA = null; return; } const wet = this.S.live < 2200, B = -(T_.B || T_.L * 0.62), side = T_.open ? [0] : [-1, 1], slip = v.slide > 2 || v.brake && Math.abs(v.sp) > 5 || v.loosen > 0 && sp > 3;
    if (wet && sp > 5 && R() < dt * sp * 2.2) for (const q of side) { const x = v.x + s * B + c * q * (T_.W - 0.1), z = v.z + c * B - s * q * (T_.W - 0.1); o = this.puff(x, 0.18, z, v.vx * 0.25 + r(0.5), rnd(0.5, 1.2), v.vz * 0.25 + r(0.5), rnd(0.4, 0.8), 0.25, rnd(0.8, 1.4) * (T_.open ? 0.6 : 1), [0.55, 0.57, 0.62], 1, 0.13 + sp * 0.006, 1.4, 1.2); d[o + 25] = 10; }
    if (!slip) { v.skA = null; return; } const w = T_.open ? 0.1 : 0.19; // black rubber, laid in short overlapping strips
    if (v.skA) { const dx = v.x - v.skA[0], dz = v.z - v.skA[1], l = Math.hypot(dx, dz), a0 = v.skA[2]; if (l > 0.32) { if (l < 2.5) for (const f of [B, -B]) for (const q of side) { const ox = (S, C) => [S * f + C * q * (T_.W - 0.1), C * f - S * q * (T_.W - 0.1)], [ax, az] = ox(Math.sin(a0), Math.cos(a0)), [bx, bz] = ox(s, c), x0 = v.skA[0] + ax, z0 = v.skA[1] + az, x1 = v.x + bx, z1 = v.z + bz; this.dec.add('skid', 12, (x0 + x1) / 2, -0.008, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) + 0.05, w, Math.atan2(-(z1 - z0), x1 - x0), 0.01, 0.01, 0.011, 0.8, (f > 0 && !v.brake ? 0.4 : 0.92) * Math.min(1, 0.25 + v.skA[3] * 0.2)); } v.skA = [v.x, v.z, v.ry, v.skA[3] + 1]; } } else v.skA = [v.x, v.z, v.ry, 0];
    if (R() < dt * 26) for (const q of side) { o = this.puff(v.x + s * B + c * q * T_.W * 0.9, 0.15, v.z + c * B - s * q * T_.W * 0.9, v.vx * 0.2 + r(0.4), 0.5, v.vz * 0.2 + r(0.4), rnd(0.8, 1.5), 0.35, rnd(1.4, 2.2), [0.55, 0.55, 0.57], 1, 0.3, 1.3); d[o + 23] = 0.4; }
  }
  crash(v, power) {
    const s = Math.sin(v.ry), c = Math.cos(v.ry), L = v.T.L, y = 0.7, k = clamp(power / 9, 0.4, 1.6), d = this.S.d; let x = v.x + s * L, z = v.z + c * L, nx = -s, nz = -c;
    for (const [a, b, l] of [[s, c, L], [-s, -c, L], [c, -s, v.T.W], [-c, s, v.T.W]]) { const [t, p, q] = this.env.hit(_a.set(v.x, y, v.z), _b.set(a, 0, b), l + 0.8); if (p || q) { x = v.x + a * (t - 0.12); z = v.z + b * (t - 0.12); nx = p; nz = q; break; } } // the wall it ran into, if there was one
    // everything is squeezed out sideways along the bumper, and up over the bonnet
    const tx = -nz, tz = nx, w = v.T.W + 0.1, at = f => { const q = R() < 0.5 ? -1 : 1, o = q * w * rnd(0.55, 1), e = rnd(0.35, 1.15), t = q * rnd(1, 7) * k, u = rnd(0.2, 2.4); f(x + tx * o + nx * 0.1, e, z + tz * o + nz * 0.1, tx * t + nx * u, rnd(0.4, 5), tz * t + nz * u); };
    for (const q of [-1, 1]) this.sparks(x + tx * q * w + nx * 0.1, 0.75, z + tz * q * w + nz * 0.1, tx * q * 0.8 + nx * 0.5, tz * q * 0.8 + nz * 0.5, 10 * k, 0);
    for (let i = 0; i < 40 * k; i++) at((x, y, z, a, b, c) => this.spark(x, y, z, a * 1.4, b * 1.2, c * 1.4, rnd(0.3, 0.9), rnd(0.035, 0.065), 0));
    for (let i = 0; i < 26 * k; i++) at((x, y, z, a, b, c) => { const s = rnd(0.03, 0.09); this.bits.add(x, y + 0.2, z, a * 0.7, b, c * 0.7, s, 0.012, s * rnd(0.5, 1), 0.2, 0.27, 0.27, 0, rnd(6, 12), 0.25); });
    for (let i = 0; i < 16 * k; i++) at((x, y, z, a, b, c) => { const s = rnd(0.06, 0.2), g = rnd(0.02, 0.2); this.bits.add(x, y, z, a * 0.7, b * 0.8, c * 0.7, s, s * 0.35, s * 0.7, g, g, g * 1.1, 0, 12, 0.3); });
    for (let i = 0; i < 18 * k; i++) at((x, y, z, a, b, c) => { const o = this.puff(x, y * 0.6, z, a * 0.7, b * 0.25, c * 0.7, rnd(0.7, 1.7), 0.4, rnd(1.2, 2.3), [0.42, 0.4, 0.37], 1, 0.5, 2.6); d[o + 25] = 20; });
    if (k > 0.9) for (let i = 0; i < 16; i++) this.later(i * 0.09, () => { const o = this.puff(x + r(0.5) * tx + nx * 0.4, 1.05, z + r(0.5) * tz + nz * 0.4, 0.2 + r(0.3), rnd(1.2, 2.2), r(0.3), rnd(0.9, 1.7), 0.2, 1.5, [0.62, 0.64, 0.67], 1, 0.4 * (1 - i / 18), 0.8); d[o + 23] = 0.6; }); // a burst radiator
  }

  // ---------- melee ----------
  arcs(scene) {
    const n = 6, K = this.arK = 41, p = this.arP = new THREE.BufferAttribute(new Float32Array(n * K * 6), 3), u = this.arU = new THREE.BufferAttribute(new Float32Array(n * K * 4), 2), ix = []; p.setUsage(THREE.DynamicDrawUsage); u.setUsage(THREE.DynamicDrawUsage); for (let r = 0; r < n; r++) for (let i = 0; i < K - 1; i++) { const a = (r * K + i) * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', p); g.setAttribute('uv', u); g.setIndex(ix); g.setDrawRange(0, 0);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { amb: this.amb = { value: 1 } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float amb; varying vec2 u; void main(){ float n = fract(sin(floor(u.y * 27.) * 12.99) * 43758.5), e = smoothstep(.25, .93, u.y) * smoothstep(1., .95, u.y); gl_FragColor = vec4(vec3(.86, .89, .94) * amb, u.x * e * (.55 + .45 * n) * .26); }' });
    this.arM = new THREE.Mesh(g, m); this.arM.frustumCulled = false; this.arM.renderOrder = 5; scene.add(this.arM); this.arL = [];
  }
  // e: whoever swings (its sw runs from 1 to 0). The trail follows their weapon until the stroke ends.
  swing(e, reach, over, stab) { if (stab || this.arL.length > 5 || this.arL.some(a => a.e === e)) return; this.arL.push({ e, l: Math.max(0.25, (reach - 1.1) * 0.8), h: [] }); }
  trail() { // main.js calls this once the characters are posed: e.wm is where the weapon is now
    const P = this.arP.array, U = this.arU.array, K = this.arK; let n = 0;
    for (let i = this.arL.length - 1; i >= 0; i--) {
      const { e, l, h } = this.arL[i], sw = 1 - e.sw; if (!(e.sw > 0)) { this.arL.splice(i, 1); continue; } if (sw < 0.27 || !e.wm) continue; const w = e.wm.elements; if (sw < 0.8) { h.push([w[12], w[13], w[14], w[8], w[9], w[10], e.sw]); if (h.length > 11) h.shift(); } if (h.length < 2) continue;
      const fade = 1 - ss(0.6, 0.86, sw); for (let k = 0; k < K; k++) {
        const f = Math.min(h.length - 1.0001, k / (K - 1) * (h.length - 1)), A = h[f | 0], B = h[(f | 0) + 1], t = f - (f | 0), th = Math.acos(clamp(A[3] * B[3] + A[4] * B[4] + A[5] * B[5], -1, 1)), s = Math.sin(th), a = s > 0.01 ? Math.sin((1 - t) * th) / s : 1 - t, b = s > 0.01 ? Math.sin(t * th) / s : t, al = clamp(1 - (A[6] + (B[6] - A[6]) * t - e.sw) / 0.21, 0, 1);
        for (let j = 0; j < 2; j++) { const o = (n * K + k) * 2 + j, L = l * (j ? 1.05 : 0.2); for (let c = 0; c < 3; c++) P[o * 3 + c] = A[c] + (B[c] - A[c]) * t + (A[3 + c] * a + B[3 + c] * b) * L; U[o * 2] = al * al * fade; U[o * 2 + 1] = j; } }
      n++;
    }
    this.arM.geometry.setDrawRange(0, n * (K - 1) * 6); if (n) this.arP.needsUpdate = this.arU.needsUpdate = true;
  }
  // Hit-stop: the world nearly halts for a moment. main.js scales its time step by this.
  freeze(t) { this.stop = Math.max(this.stop, t); }
  pace(dt) { if (this.stop <= 0) return 1; this.stop -= dt; return 0.06; }

  // ---------- torch beams ----------
  beams(scene) {
    const n = 6, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('b0', this.bmA = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); g.setAttribute('b1', this.bmB = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); g.setAttribute('b2', this.bmC = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)); g.instanceCount = 0;
    const m = this.bmMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { t: { value: 0 } }, vertexShader: `attribute vec4 b0, b1; attribute vec3 b2; varying vec3 u; varying vec3 c, wp; varying float ln; // origin + tan of the half angle, axis + length
      void main(){ float l = position.x * b1.w; vec3 q = b0.xyz + b1.xyz * l, sd = normalize(cross(b1.xyz, cameraPosition - q)); float hw = .05 + l * b0.w; q += sd * position.y * hw; u = vec3(position.x, position.y * hw, hw); c = b2; wp = q; ln = b1.w; gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); }`,
      fragmentShader: `uniform float t; varying vec3 u, c, wp; varying float ln; float h(vec3 p){ return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.5); } float ns(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
      void main(){ float d = u.x * ln, e = pow(max(0., 1. - abs(u.y / u.z)), 1.4), n = ns(wp * 1.6 + vec3(t * .5, -t * .15, t * .3)) * .65 + ns(wp * 4.1 - vec3(t * .4, 0., t * .7)) * .35; float a = e * smoothstep(0., .35, d) / (1. + d * .55) * smoothstep(1., .55, u.x) * (.35 + n * 1.3); gl_FragColor = vec4(c * a, 0.); }` });
    this.bmM = new THREE.Mesh(g, m); this.bmM.frustumCulled = false; this.bmM.renderOrder = 3; scene.add(this.bmM); this.spotT = 0; this.spots = [];
  }
  drawBeams(dt) {
    this.spotT -= dt; if (this.spotT <= 0) { this.spotT = 0.5; this.spots = this.scene.children.filter(o => o.isSpotLight); } let n = 0;
    for (const s of this.spots) { if (s.intensity < 2 || n > 5 || !s.parent) continue; _b.subVectors(s.target.position, s.position).normalize(); _a.copy(s.position).addScaledVector(_b, -0.7); const wide = Math.tan(s.angle * 0.8), t = this.env.hit(_a, _b, 9.7)[0] - 0.7; if (t < 0.3) continue; _a.copy(s.position); this.bmA.setXYZW(n, _a.x, _a.y, _a.z, wide); this.bmB.setXYZW(n, _b.x, _b.y, _b.z, t); const k = Math.min(1.3, s.intensity / 160) * (0.12 + this.night * 0.2); this.bmC.setXYZ(n, s.color.r * k, s.color.g * k, s.color.b * k); n++; }
    this.bmM.geometry.instanceCount = n; if (n) this.bmA.needsUpdate = this.bmB.needsUpdate = this.bmC.needsUpdate = true; this.bmMat.uniforms.t.value = this.time;
  }

  // ---------- rain, puddles, motes ----------
  weather(scene) {
    // Not under roofs, and not in front of the storey the player is in: a drop is hidden when the floor seen behind it belongs to that building.
    const HIDE = `uniform float uIn, uCur; uniform vec3 uP, uCam; ${CUTFN} float dry(vec3 p){ if (bidAt(p.xz) > .5) return uIn < .4 && abs(bidAt(p.xz) - uCur) < .5 ? 1. : 0.; if (uIn < .02 || uCur < .5) return 1.; vec3 d = p - uCam; float h = 0.; for (int i = 0; i < 3; i++) { vec3 g = uCam + d * ((uP.y + float(i) * 1.1 - uCam.y) / min(d.y, -.1)); if (abs(bidAt(g.xz) - uCur) < .5) h = 1.; } return 1. - h * uIn; }`;
    const n = 3400, a = new Float32Array(n * 6), e = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const x = R(), y = R(), z = R(); a.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 1; }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(a, 3)); rg.setAttribute('e', new THREE.BufferAttribute(e, 1));
    this.rain = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...cut, t: { value: 0 }, c: { value: new THREE.Vector3() }, col: { value: new THREE.Color(0.5, 0.6, 0.75) } },
      vertexShader: `attribute float e; uniform float t; uniform vec3 c; varying float a; ${HIDE} void main(){ vec3 sz = vec3(44., 18., 44.), p = position * sz; p.y -= t * (17. + position.x * 7.); p = mod(p - c, sz) - sz * vec3(.5, .15, .5) + c; p.x += p.y * .05; vec3 tip = vec3(.016, .2 + .14 * position.z, 0.); float k = min(dry(p), dry(p + tip)); p += e * tip; a = k * (e > .5 ? .015 : .1 + .1 * fract(position.x * 37.)); gl_Position = k < .01 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: `uniform vec3 col; varying float a; void main(){ gl_FragColor = vec4(col, a); }` });
    const rl = new THREE.LineSegments(rg, this.rain); rl.frustumCulled = false; rl.renderOrder = 5; scene.add(rl);
    const cv = document.createElement('canvas'); cv.width = cv.height = N; const g2 = cv.getContext('2d', { willReadFrequently: true }), way = p => { g2.beginPath(); for (let i = 0; i < p.length; i += 2) g2.lineTo(p[i], p[i + 1]); }, roads = W.MAP.roads.filter(q => q.k !== 'track'), rub = w => { g2.globalCompositeOperation = 'destination-out'; for (const q of roads) { way(q.p); g2.lineWidth = q.w + w; g2.stroke(); } g2.globalCompositeOperation = 'source-over'; };
    g2.lineJoin = 'round'; if (W.mapId === 'metrotown') { g2.fillRect(0, 0, N, N); rub(11); } for (const p of W.MAP.parks) { way(p); g2.fill(); } rub(3); const gr = g2.getImageData(0, 0, N, N).data; // grass, as groundPlane() in world.js lays it
    const rd = new Uint8Array(N * N); for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) rd[z * N + x] = W.onRoad(x, z) ? 255 : gr[(z * N + x) * 4 + 3] > 127 ? 0 : 128; const rt = new THREE.DataTexture(rd, N, N, THREE.RedFormat); rt.unpackAlignment = 1; rt.needsUpdate = true;
    const sm = this.spl = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...cut, t: this.rain.uniforms.t, c: this.rain.uniforms.c, col: this.rain.uniforms.col, road: { value: rt } },
      vertexShader: `attribute vec3 o; uniform float t; uniform vec3 c; uniform sampler2D road; varying float k, ring; varying vec2 u; ${HIDE}
        float h1(vec2 a){ return fract(sin(dot(a, vec2(12.9898, 78.233))) * 43758.5453); } float vn(vec2 a){ vec2 i = floor(a), f = fract(a); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1., 0.)), f.x), mix(h1(i + vec2(0., 1.)), h1(i + 1.), f.x), f.y); } // as in groundmat.js: where water stands
        void main(){ float q = t * (1.6 + o.x) + o.y * 7.; k = fract(q); float id = floor(q); vec2 r = fract(sin(vec2(id * 12.7 + o.x * 311., id * 7.3 + o.z * 173.)) * 43758.5); vec2 p = mod(r * 34. - c.xz, 34.) - 17. + c.xz; u = uv - .5; float on = texelFetch(road, ivec2(clamp(floor(p), vec2(0.), vec2(uN - 1.))), 0).r; mat2 m = mat2(.8, .6, -.6, .8); ring = vn(p * .11) * .5 + vn(m * p * .43 + 7.) * .34 + vn(m * m * p * 1.7 + 3.) * .09 + vn(m * m * m * p * 5.3) * .03 - .045 * step(on, .9) > .66 ? (on > .9 ? 1. : .6) : 0.;
          bool up = uCur > .5 && uIn < .4 && uP.y > 1.; if (up) ring = 0.; float s = ring > .5 ? .05 + sqrt(k) * (.14 + .3 * o.z * o.z) : .035 + .03 * o.z; if (ring < .5) k = min(1., k * 5.); bool off = k >= 1. || (up ? abs(bidAt(p) - uCur) > .5 : on < .25 || bidAt(p) > .5 || dry(vec3(p.x, .02, p.y)) < .5); vec3 w = vec3(p.x + position.x * s, .014 + (up ? uP.y : 0.), p.y + position.y * s); if (ring < .5) w.y += .03; gl_Position = off ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(w, 1.); }`,
      fragmentShader: `uniform vec3 col, uFwd; varying float k, ring; varying vec2 u; void main(){ float d = length(u) * 2., a; float w = fwidth(d) * 1.1; vec3 c = col; if (ring > .5) a = (smoothstep(w, 0., abs(d - .84)) + .5 * smoothstep(w, 0., abs(d - .5)) * step(.3, k)) * pow(1. - k, 1.4) * smoothstep(0., .35, k); else a = smoothstep(1., .2, d) * (1. - k) * .36; if (ring > .5) { float s = dot(u, normalize(uFwd.xz)) / (length(u) + .001); a *= s > 0. ? .06 + .34 * s : .3 * -s; c *= step(0., s) * 1.15; a += smoothstep(.5, 0., d) * smoothstep(.2, 0., k) * .3 * step(0., s); a *= ring; } gl_FragColor = vec4(c, a); }` }); // a ripple is bright on its far side and dark on the near one
    const sg = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1)), sn = 1500, so = new Float32Array(sn * 3); for (let i = 0; i < so.length; i++) so[i] = R(); sg.setAttribute('o', new THREE.InstancedBufferAttribute(so, 3)); sg.instanceCount = sn; const s = new THREE.Mesh(sg, sm); s.frustumCulled = false; s.renderOrder = 2; scene.add(s);
    // motes: only lamps and torches light them, so they show where a beam passes
    const mn = 1500, mp = new Float32Array(mn * 3); for (let i = 0; i < mp.length; i++) mp[i] = R(); const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
    this.mote = new THREE.ShaderMaterial({ lights: true, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { ...lights(), uBidT: cut.uBidT, uCutT: cut.uCutT, uN: cut.uN, t: this.rain.uniforms.t, c: this.rain.uniforms.c, px: { value: 1000 } }, vertexShader: `#include <common>
      #include <lights_pars_begin>
      uniform float t, px; uniform vec3 c; varying vec3 col; ${CUTFN} ${LIGHTS}
      void main(){ vec3 sz = vec3(24., 3.4, 24.), p = position * sz; p += vec3(t * (.12 + position.y * .2), -t * .05 + sin(t * .6 + position.x * 40.) * .15, sin(t * .4 + position.z * 50.) * .4); p = mod(p - c, sz) - sz * vec3(.5, 0., .5) + vec3(c.x, floor(c.y / 3.2 + .2) * 3.2, c.z); vec4 m = viewMatrix * vec4(p, 1.); col = min(lit(m.xyz, 0., 0.), vec3(3.)) * (.25 + .75 * fract(position.x * 71.)); if (p.y > cutAt(p.xz) || max(col.r, col.g) < .04) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 1.; return; } gl_Position = projectionMatrix * m; gl_PointSize = max(1.6, (.018 + .022 * fract(position.z * 91.)) * px / -m.z); }`,
      fragmentShader: `varying vec3 col; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(col * smoothstep(1., .2, d) * .34, 0.); }` });
    const mt = new THREE.Points(mg, this.mote); mt.frustumCulled = false; mt.renderOrder = 4; scene.add(mt);
  }
  // Breath on the cold night air. l: people and zombies with x, y, z, yaw, vis.
  breath(l, night, dt) {
    this.night = night; this.amb.value = 1.05 - night * 0.72; if (night < 0.3) return;
    for (const e of l) { if (e.dead || e.hid || e.car || e.down > 0 || e.headless || Math.abs(e.x - cut.uP.value.x) > 18 || Math.abs(e.z - cut.uP.value.z) > 18) continue; e.brT = (e.brT ?? R() * 3) - dt * (1 + (e.vis || 0) * 0.22); if (e.brT > 0) continue; e.brT = rnd(2.3, 3.2); const s = Math.sin(e.yaw), c = Math.cos(e.yaw), q = (e.scale || 1), y = e.y + (1.56 - (e.crouch || 0) * 0.4) * q; for (let i = 0; i < 4; i++) { const o = this.puff(e.x + s * 0.24, y, e.z + c * 0.24, s * rnd(0.4, 0.95) + (e.vx || 0) * 0.5, 0.12 + R() * 0.12, c * rnd(0.4, 0.95) + (e.vz || 0) * 0.5, rnd(0.7, 1.5), 0.1, rnd(0.4, 0.75), [0.7, 0.76, 0.85], 0.7, 0.21 * night, 1.5); this.S.d[o + 25] = 4; } }
  }
  update(dt, t, c) {
    this.time = t; this.dt = dt; for (let i = this.jobs.length - 1; i >= 0; i--) { const j = this.jobs[i]; if ((j[0] -= dt) <= 0) { this.jobs.splice(i, 1); j[1](); } }
    this.lamp.intensity *= Math.exp(-dt * (this.lamp.intensity < this.lamp.tail ? 0.9 : this.lamp.k)); if (this.lamp.intensity < 0.05) this.lamp.intensity = 0;
    this.S.update(dt, { p: cut.uCam.value, f: cut.uFwd.value }, t); this.bits.update(dt); this.dec.update(dt); this.drawBeams(dt); this.rain.uniforms.t.value = t; this.rain.uniforms.c.value.copy(c);
  }
  resize(h, fov) { this.mote.uniforms.px.value = h / (2 * Math.tan(fov * Math.PI / 360)); }
}
