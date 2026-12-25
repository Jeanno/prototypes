import * as THREE from 'three';
import { smooth, lerp } from './math.js?v=d4bf8e8cf0';
import { Shoe, SHOES } from './shoes.js?v=d4bf8e8cf0';
import { Hat } from './hats.js?v=d4bf8e8cf0';
import { SKY, VERT, DEPTH_VERT, DEPTH_FRAG, CLOTH, DOLL, SHOE, PLAIN, FLOOR, QUAD, COMPOSE, SHOW } from './shaders.js?v=d4bf8e8cf0';

const V3 = THREE.Vector3, rgb = h => new THREE.Color(h); // three stores colours linear
const WEAVES = { none: 0, plain: 1, slub: 2, twill: 3, knit: 4, felt: 5, grain: 6, chunky: 7, cable: 8 };
export const PRINTS = ['Plain', 'Stripes', 'Breton', 'Pinstripe', 'Gingham', 'Plaid', 'Windowpane', 'Dots', 'Argyle', 'Herringbone'];
const CLOTH_U = () => ({ c1: rgb('#888'), c2: rgb('#fff'), c3: rgb('#a33'), cTrim: rgb('#444'), cThread: rgb('#ccc'), uPrint: 0, uWeave: 1, uScale: .1, uShift: 0, uRough: .8, uSheen: .1, uGloss: 0, uDepth: .5, uAlpha: 1, uSide: 1, uStitch: 1, uCon: 1, cHem: rgb('#fff'), uHem: 0, uPlacket: 0, uPocket: new THREE.Vector4(), uPockets: 0, uSlant: new THREE.Vector4(), uPiping: 0, uPressed: 0, uBand: 0, uRib: .005 });
function trimming(kind, r) {
  const P = [], N = [], part = [], add = (g, k) => { const q = g.index ? g.toNonIndexed() : g; P.push(...q.attributes.position.array); N.push(...q.attributes.normal.array); for (let i = 0; i < q.attributes.position.count; i++) part.push(k); }, disc = (x, y, z, a, b) => new THREE.CircleGeometry(1, 14).scale(a, b, 1).translate(x, y, z);
  if (kind === 'frog') { // two rolled cords side by side and a knot in the middle
    for (const x of [-.0017, .0017]) add(new THREE.CapsuleGeometry(.0017, r * 2, 4, 8).translate(x, 0, .0012), 0); add(new THREE.SphereGeometry(.0042, 14, 10).scale(1, 1, .8).translate(0, 0, .003), 0);
  } else if (kind === 'hole') { const l = r * 1.32; add(disc(0, 0, .0003, .0013, l), 2); add(disc(0, 0, .0005, .00045, l * .84), 1); }
  else {
    add(new THREE.LatheGeometry([[1, 0], [1, .22], [.9, .34], [.72, .32], [.6, .22], [0, .24]].map(([x, y]) => new THREE.Vector2(x * r, y * r)), 22).rotateX(Math.PI / 2), 0);
    const q = r * .24, z = q + .0002; for (const x of [-q, q]) { for (const y of [-q, q]) add(disc(x, y, z, r * .13, r * .13), 1); add(new THREE.PlaneGeometry(r * .13, q * 2).translate(x, 0, z + .0002), 2); }
  }
  const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', P, 3], ['normal', N, 3], ['part', part, 1]]) g.setAttribute(k, new THREE.BufferAttribute(Float32Array.from(a), n)); return g;
}
const R2 = i => [(.5 + i * .7548776662) % 1, (.5 + i * .5698402910) % 1];

/** The stool's seat, its edge rounded. The cloth rests on a sharp one 5 mm wider (`stool.r` in engine.js): between two points of cloth that corner would show through. */
function seat(r, h, b) {
  const P = [[0, 0]]; for (const [y, a] of [[-b, 0], [b - h, 1]]) for (let i = 0; i <= 6; i++) { const t = (a + i / 6) * Math.PI / 2; P.push([r - b + b * Math.sin(t), y + b * Math.cos(t)]); }
  return new THREE.LatheGeometry(P.concat([[0, -h]]).reverse().map(p => new THREE.Vector2(...p)), 64);
}
/**
 * Draws the doll and its clothes. While things move, light is estimated from a
 * few shadow maps; once still, frames with shifted lights are averaged, which
 * converges to soft shadows and smooth edges.
 */
export class View {
  constructor(canvas, body) {
    this.canvas = canvas; this.body = body;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    r.autoClear = false; r.setPixelRatio(1); r.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(24, 1, .1, 40);
    this.G = []; this.old = []; this.acc = 0; this.deep = r.getContext().getExtension('EXT_float_blend') ? THREE.FloatType : THREE.HalfFloatType; this.fine = r.getContext().getExtension('OES_texture_float_linear') || this.deep === THREE.HalfFloatType ? THREE.LinearFilter : THREE.NearestFilter; this.limit = 96; this.jitter = true;
    const depth = (w, h) => { const t = new THREE.WebGLRenderTarget(w, h, { depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType), format: THREE.RedFormat }); t.depthTexture.compareFunction = THREE.LessEqualCompare; t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.LinearFilter; return t; };
    this.keyRT = depth(2048, 2048); this.skyRT = depth(4096, 2048); this.lightCam = new THREE.OrthographicCamera(-1, 1, 1, -1, .01, 10);
    const U = this.U = {
      keyMap: { value: this.keyRT.depthTexture }, skyMap: { value: this.skyRT.depthTexture }, keyM: { value: new THREE.Matrix4() }, skyM: { value: Array.from({ length: SKY }, () => new THREE.Matrix4()) },
      keyDir: { value: new V3(0, 1, 0) }, skyDir: { value: Array.from({ length: SKY }, () => new V3(0, 1, 0)) }, keyCol: { value: new V3() }, skyCol: { value: new V3() }, gndCol: { value: new V3() }, keyBlur: { value: .002 }, skyBlur: { value: .001 }, uFill: { value: .2 },
      uLift: { value: .5 }, uMode: { value: 0 }, uTones: { value: 4 }, uSeed: { value: 0 }, uRange: { value: new THREE.Vector2(4, 1) },
    };
    this.depthMat = push => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: DEPTH_VERT, fragmentShader: DEPTH_FRAG, side: THREE.DoubleSide, uniforms: { uPush: { value: push } }, colorWrite: false });
    this.shadowMat = this.depthMat(0);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quadCam = new THREE.Camera(); this.quadScene = new THREE.Scene().add(this.quad); this.quad.frustumCulled = false;
    this.compose = this.pass(COMPOSE, { tCol: null, tGeo: null, tDoll: null, tDollGeo: null, uGhost: .35, px: new THREE.Vector2(), uInk: 1, uWide: 1, uFull: 0, bg0: rgb('#dfe5ee'), bg1: rgb('#fbfcfd'), inkCol: rgb('#14161f'), uClear: 0 }); this.compose.uniforms.uRange = U.uRange;
    this.compose.transparent = true; this.compose.blending = THREE.CustomBlending; this.compose.blendSrc = this.compose.blendSrcAlpha = THREE.ConstantAlphaFactor; this.compose.blendDst = this.compose.blendDstAlpha = THREE.OneMinusConstantAlphaFactor;
    this.show = this.pass(SHOW, { tAcc: null, tWas: null, uFade: 0, uSoft: 0, px: new THREE.Vector2() });

    const g = this.bodyGeo = new THREE.BufferGeometry(), n = body.n, tex = new Float32Array(n * 2), part = new Float32Array(n), deep = new Float32Array(n);
    for (let i = 0; i < n; i++) { const b = body.meta.bones[body.a.skinIndex[i * 4]]; deep[i] = b.startsWith('finger') ? .009 : b.startsWith('wrist') ? .004 : 0; // most of the room cloth keeps from a hand (Cloth.pad): a fingertip may graze through, a hand in front stays in front
       tex[i * 2 + 1] = i >= body.meta.bodyVerts ? 1 : 0; tex[i * 2] = /foot|toes/.test(body.meta.bones[body.a.skinIndex[i * 4]]) && body.rest[i * 3 + 1] < .06 ? 1 : 0; part[i] = body.region[i] === 1 || /foot|toes/.test(body.meta.bones[body.a.skinIndex[i * 4]]) || body.region[i] === 5 ? -1 : 0; }
    this.attr(g, 'position', new Float32Array(n * 3), 3, true); this.attr(g, 'normal', new Float32Array(n * 3), 3, true); this.attr(g, 'tex', tex, 2); this.attr(g, 'part', part, 1); this.attr(g, 'deep', deep, 1); g.setIndex(new THREE.BufferAttribute(Uint32Array.from(body.tris), 1));
    this.dollMat = this.mat(DOLL, { c1: rgb('#dcdfe6'), c3: rgb('#f2efe9'), uRough: .7, uSheen: .1, uBack: .006, uId: 1, uShod: 0 });
    this.doll = new THREE.Mesh(g, this.dollMat); this.doll.frustumCulled = false; this.figure = new THREE.Group().add(this.doll); this.scene.add(this.figure);
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(2, 48).rotateX(-Math.PI / 2), this.mat(FLOOR, { uId: 0 })); this.floor.material.depthWrite = false; this.floor.renderOrder = -1; this.scene.add(this.floor);
    this.clothes = new THREE.Group(); this.scene.add(this.clothes);
    this.extras = new THREE.Group(); this.scene.add(this.extras);
    const st = this.stool = new THREE.Group(), sm = this.plain('#c9b79d', { uRough: .6, uId: 14 });
    st.add(new THREE.Mesh(seat(.165, .035, .012), sm)); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .6, l = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, 1, 12), sm); l.userData.a = a; st.add(l); } st.visible = false; this.scene.add(st);
    this.light = { az: -1.05, el: .78, soft: .4, key: 1.3, fill: .16, warm: .15 }; this.style = { mode: 0, ink: 1, width: 1.2, tones: 4, ghost: .35 };
    this.centre = new V3(0, .85, 0); this.radius = 1.25;
  }

  attr(g, k, a, n, dyn) { const t = new THREE.BufferAttribute(a, n); if (dyn) t.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, t); return t; }
  pass(f, u) { return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: QUAD, fragmentShader: f, depthTest: false, depthWrite: false, uniforms: Object.fromEntries(Object.entries(u).map(([k, value]) => [k, { value }])) }); }
  mat(f, u, o = {}) { return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: f, uniforms: { ...this.U, uPush: { value: 0 }, uBack: { value: 0 }, uUnder: { value: 0 }, ...Object.fromEntries(Object.entries(u).map(([k, value]) => [k, { value }])) }, ...o }); }
  plain(col, u = {}, o) { return this.mat(PLAIN, { c1: rgb(col), c2: rgb('#fff'), uRough: .7, uSheen: 0, uGloss: 0, uSide: 1, uId: 12, ...u }, o); }

  /** New garment meshes from the worker. */
  layout(list) {
    for (const q of this.G) { q.group.removeFromParent(); q.geo.dispose(); q.rimGeo.dispose(); this.old.push(q); }
    const top = Math.max(0, ...list.map(l => l.layer)); this.G = [];
    list.forEach((l, i) => {
      const geo = new THREE.BufferGeometry(), n = l.count;
      this.attr(geo, 'position', new Float32Array(n * 3), 3, true); this.attr(geo, 'normal', new Float32Array(n * 3), 3, true); this.attr(geo, 'strain', new Float32Array(n), 1, true);
      this.attr(geo, 'uv', l.uv, 2); this.attr(geo, 'tex', l.tex, 2); this.attr(geo, 'edge', l.edge, 2); this.attr(geo, 'hem', l.hem, 1); this.attr(geo, 'gather', l.gather || new Float32Array(n * 4), 4); this.attr(geo, 'trim', Float32Array.from(l.trim), 1); geo.setIndex(new THREE.BufferAttribute(l.index, 1));
      const u = { ...CLOTH_U(), uId: 2 + i }; if (l.shirt) { u.uPlacket = l.shirt.placket; if (l.shirt.pocket) { u.uPocket.set(...l.shirt.pocket); u.uPockets = l.shirt.pocket[4]; } }
      if (l.knit) { u.uBand = l.knit.band; u.uRib = l.knit.rib; if (l.knit.pocket) { u.uPocket.set(...l.knit.pocket); u.uPockets = 2; } }
      if (l.slant) u.uSlant.set(...l.slant); u.uPiping = l.piping || 0; u.uPressed = l.pressed ? 1 : 0;
      const t = l.thick, back = (top - l.layer) * .0012, under = (top - l.layer) * .005;
      const f = this.mat(CLOTH, { ...u, uPush: l.creased ? 0 : t / 2, uBack: back, uUnder: under }), b = this.mat(CLOTH, { ...u, uPush: l.creased ? -.0003 : -t / 2, uBack: back, uUnder: under, uSide: -1 }, { side: THREE.BackSide });
      for (const k in u) if (k !== 'uSide') b.uniforms[k] = f.uniforms[k];
      // the rim joins outer and inner faces, so hems read as folded cloth
      const m = l.rim.length, rimGeo = new THREE.BufferGeometry(), idx = [], take = k => { const s = geo.getAttribute(k), o = new Float32Array(m * 2 * s.itemSize); for (let j = 0; j < m; j++) for (let c = 0; c < s.itemSize; c++) o[j * s.itemSize + c] = o[(m + j) * s.itemSize + c] = s.array[l.rim[j] * s.itemSize + c]; return o; };
      this.attr(rimGeo, 'position', new Float32Array(m * 6), 3, true); this.attr(rimGeo, 'normal', new Float32Array(m * 6), 3, true); for (const k of ['uv', 'tex', 'edge', 'hem', 'gather', 'trim']) this.attr(rimGeo, k, take(k), geo.getAttribute(k).itemSize);
      for (let j = 0; j < m; j += 2) idx.push(j, m + j, j + 1, j + 1, m + j, m + j + 1); rimGeo.setIndex(idx);
      const r = this.mat(CLOTH, { ...u, uBack: back, uUnder: under }, { side: THREE.DoubleSide }); for (const k in u) if (k !== 'uSide') r.uniforms[k] = f.uniforms[k];
      const group = new THREE.Group(), front = new THREE.Mesh(geo, f); group.add(front, new THREE.Mesh(geo, b), new THREE.Mesh(rimGeo, r)); group.children.forEach(o => { o.frustumCulled = false; });
      const trims = {}, marks = l.marks.map(k => { const g = this.fitting(k, trims); g.matrixAutoUpdate = false; group.add(g); return g; });
      this.clothes.add(group); this.G.push({ ...l, group, geo, rimGeo, rimIds: l.rim, front, mats: [f, b, r], u: f.uniforms, marks, trims, m });
    });
    this.dollMat.uniforms.uUnder.value = Math.max(0, ...list.map(l => (top - l.layer) * .005)); this.touch();
  }

  /** Puts a pair of shoes on the current body, or takes them off. */
  shoes(type, skin) {
    const same = this.pair?.type === type && this.pair; // a new fit of the same shoes keeps its material: making another holds the page up while its shader is built
    if (this.pair) for (const q of this.pair) { q.mesh.removeFromParent(); q.geo.dispose(); if (!same) q.mesh.material.dispose(); }
    this.dollMat.uniforms.uShod.value = type ? 1 : 0; this.pair = type ? ['L', 'R'].map((s, i) => {
      const shoe = new Shoe(this.body, s, type), geo = new THREE.BufferGeometry(); this.attr(geo, 'position', shoe.pos, 3, true); this.attr(geo, 'normal', shoe.nrm, 3, true); for (const [k, n] of [['uv', 2], ['tex', 2], ['edge', 2], ['part', 1], ['trim', 1]]) this.attr(geo, k, shoe[k], n); geo.setIndex(new THREE.BufferAttribute(shoe.index, 1));
      const c = { ...SHOES[type].skin, ...skin }, mesh = new THREE.Mesh(geo, same ? same[i].mesh.material : this.mat(SHOE, { c1: rgb(c.c1), c2: rgb(c.c2), c3: rgb(c.c3), c4: rgb(c.c4), cLace: rgb(c.lace), cLining: rgb(c.lining), uLeather: SHOES[type].leather ? 1 : 0, uCon: 1, uBack: .014, uId: 20 + i * 4 }, { side: THREE.DoubleSide })); mesh.frustumCulled = false; this.scene.add(mesh); return { shoe, geo, mesh };
    }) : null; if (this.pair) this.pair.type = type; if (same) this.dye({ ...SHOES[type].skin, ...skin }); if (this.feet) this.step(this.feet); this.touch();
  }
  /** Puts a hat on the current body, or takes it off. Drawn as cloth, so it takes the same fabrics and prints. */
  hat(type, params) {
    const same = this.cap?.type === type && this.cap.group.children.map(m => m.material);
    if (this.cap) { if (!same) for (const m of this.cap.group.children) m.material.dispose(); this.cap.group.removeFromParent(); this.cap.geo.dispose(); this.cap = null; } if (!type) { this.touch(); return; }
    const hat = new Hat(this.body, type, params), geo = new THREE.BufferGeometry(); this.attr(geo, 'position', hat.pos, 3, true); this.attr(geo, 'normal', hat.nrm, 3, true); for (const [k, n] of [['uv', 2], ['tex', 2], ['edge', 2], ['trim', 1]]) this.attr(geo, k, hat[k], n); geo.setIndex(new THREE.BufferAttribute(hat.index, 1));
    const [f, b] = same || [this.mat(CLOTH, { ...CLOTH_U(), uId: 40 }), this.mat(CLOTH, { ...CLOTH_U(), uSide: -1, uId: 40 }, { side: THREE.BackSide })]; if (!same) for (const k in CLOTH_U()) if (k !== 'uSide') b.uniforms[k] = f.uniforms[k];
    const group = new THREE.Group().add(new THREE.Mesh(geo, f), new THREE.Mesh(geo, b)); for (const m of group.children) m.frustumCulled = false; this.extras.add(group); this.cap = { type, hat, geo, group, u: f.uniforms }; if (this.headM) this.nod(this.headM); this.touch();
  }
  nod(M) { this.headM = M; if (!this.cap) return; const { hat, geo } = this.cap; hat.pose(M); geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true; }
  dyeHat(m) { if (this.cap) this.paint(this.cap.u, m); }
  step(feet) {
    this.feet = feet; if (this.pair) this.pair.forEach(({ shoe, geo }, i) => { const { M, b } = feet[i], k = M.join() + b; if (shoe.key === k) return; shoe.key = k; shoe.pose(M, b); geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true; });
  }

  fitting({ kind, r }, mats) {
    if (kind === 'hole' || kind === 'shirt' || kind === 'frog') return this.shirting(kind, r, mats);
    const g = new THREE.Group(), brass = this.plain(kind === 'button' ? '#a8782e' : '#b9b9bf', { uRough: .34, uGloss: 1, uId: 13 }); brass.userData.fitting = 1;
    const p = [[0, .22], [.72, .2], [.8, .3], [.93, .3], [1, .16], [1, 0]].map(([x, y]) => new THREE.Vector2(x * r, y * r)); const m = new THREE.Mesh(new THREE.LatheGeometry(p.reverse(), 28).rotateX(Math.PI / 2), brass); m.frustumCulled = false; brass.side = THREE.DoubleSide; g.add(m); return g;
  }

  /** A shirt button with four holes and its thread, or a stitched buttonhole, whose long side is the second axis. One mesh each, colours by part: 0 main, 1 dark, 2 thread. */
  shirting(kind, r, mats) {
    const g = new THREE.Group(), key = kind + r, geo = (this.trims ||= new Map()).get(key) || this.trims.set(key, trimming(kind, r)).get(key), m = mats[kind] ||= this.mat(PLAIN, { c1: rgb('#eee'), c2: rgb('#ccc'), uRough: kind === 'shirt' ? .35 : .9, uSheen: 0, uGloss: kind === 'shirt' ? .5 : 0, uSide: 1, uId: 13 }, { side: THREE.DoubleSide });
    m.userData.fitting = 1; const o = new THREE.Mesh(geo, m); o.frustumCulled = false; return g.add(o);
  }

  frame(f, { stool, feet, head }) {
    const n = this.G.reduce((s, q) => s + q.count, 0), N = this.body.n; let at = 0, k = n * 7 + N * 6; const box = new THREE.Box3(), v = new V3();
    for (const q of this.G) {
      const c = q.count, P = q.geo.attributes.position, Q = q.geo.attributes.normal, S = q.geo.attributes.strain;
      P.array.set(f.subarray(at * 3, (at + c) * 3)); Q.array.set(f.subarray((n + at) * 3, (n + at + c) * 3)); S.array.set(f.subarray(n * 6 + at, n * 6 + at + c)); P.needsUpdate = Q.needsUpdate = S.needsUpdate = true;
      const rp = q.rimGeo.attributes.position, rn = q.rimGeo.attributes.normal, m = q.m, h = q.thick / 2;
      for (let j = 0; j < m; j++) { const s = q.rimIds[j] * 3, mate = q.rimIds[j ^ 1] * 3, a = j & 1 ? -1 : 1; let tx = (P.array[mate] - P.array[s]) * a, ty = (P.array[mate + 1] - P.array[s + 1]) * a, tz = (P.array[mate + 2] - P.array[s + 2]) * a; const nx = Q.array[s], ny = Q.array[s + 1], nz = Q.array[s + 2];
        let ox = ty * nz - tz * ny, oy = tz * nx - tx * nz, oz = tx * ny - ty * nx; const l = 1 / (Math.hypot(ox, oy, oz) || 1);
        for (let o = 0; o < 2; o++) { const d = (o * m + j) * 3, z = o ? -h : h; rp.array[d] = P.array[s] + nx * z; rp.array[d + 1] = P.array[s + 1] + ny * z; rp.array[d + 2] = P.array[s + 2] + nz * z; rn.array[d] = ox * l; rn.array[d + 1] = oy * l; rn.array[d + 2] = oz * l; } }
      rp.needsUpdate = rn.needsUpdate = true;
      for (let j = 0; j < c; j += 17) box.expandByPoint(v.fromArray(P.array, j * 3)); at += c;
      for (const g of q.marks) { const p = f.subarray(k, k + 3), z = new V3(...f.subarray(k + 3, k + 6)).normalize(), x = new V3(...f.subarray(k + 6, k + 9)).addScaledVector(z, -z.dot(new V3(...f.subarray(k + 6, k + 9)))).normalize(), y = new V3().crossVectors(z, x); k += 9; g.matrix.makeBasis(y.negate(), x, z).setPosition(p[0] + z.x * q.thick * .5, p[1] + z.y * q.thick * .5, p[2] + z.z * q.thick * .5); g.matrixWorldNeedsUpdate = true; }
    }
    const b = this.bodyGeo.attributes; b.position.array.set(f.subarray(n * 7, n * 7 + N * 3)); b.normal.array.set(f.subarray(n * 7 + N * 3, n * 7 + N * 6));
b.position.needsUpdate = b.normal.needsUpdate = true;
    for (let j = 0; j < N; j += 23) box.expandByPoint(v.fromArray(b.position.array, j * 3));
    if (feet) this.step(feet); if (head) this.nod(head); if (this.cap) for (let j = 0, a = this.cap.hat.pos; j < a.length; j += 51) box.expandByPoint(v.fromArray(a, j));
    this.stool.visible = !!stool; if (stool) { this.stool.position.set(stool.x, stool.y, stool.z); for (const l of this.stool.children) if (l.userData.a !== undefined) { const h = stool.y - .03; l.scale.y = h; l.position.set(Math.cos(l.userData.a) * .125, -.03 - h / 2, Math.sin(l.userData.a) * .125); } box.expandByPoint(v.set(stool.x + .2, 0, stool.z + .2)); box.expandByPoint(v.set(stool.x - .2, 0, stool.z - .2)); }
    box.getCenter(this.centre); this.radius = Math.min(1.7, box.getSize(v).length() / 2 + .03); this.floor.position.set(this.centre.x, 0, this.centre.z);
    this.touch();
  }

  /** Colours and surface of garment i. */
  dressUp(i, m) {
    const q = this.G[i]; if (!q) return; this.paint(q.u, m);
    for (const k in q.trims) { const u = q.trims[k].uniforms; u.c1.value.set(k === 'hole' ? m.c1 : k.startsWith('frog') ? m.trim : m.button || m.thread); u.c2.value.set(m.thread); }
  }
  paint(u, m) {
    const L = m.look;
    u.c1.value.set(m.c1); u.c2.value.set(m.c2); u.c3.value.set(m.c3); u.cTrim.value.set(m.trim); u.cThread.value.set(m.thread); u.cHem.value.set(m.hem || '#ffffff'); u.uHem.value = m.hems || 0; u.uPrint.value = m.print; u.uScale.value = m.scale; u.uShift.value = m.shift || 0;
    u.uWeave.value = WEAVES[L.weave]; u.uDepth.value = L.depth; u.uRough.value = L.rough; u.uSheen.value = L.sheen; u.uGloss.value = L.gloss || 0; u.uAlpha.value = L.alpha ?? 1; u.uStitch.value = m.stitch ?? 1; u.uCon.value = m.seams ?? 1; this.touch();
  }
  dye(skin) { if (this.pair) for (const { mesh } of this.pair) for (const [u, k] of [['c1', 'c1'], ['c2', 'c2'], ['c3', 'c3'], ['c4', 'c4'], ['cLace', 'lace'], ['cLining', 'lining']]) mesh.material.uniforms[u].value.set(skin[k]); this.touch(true); }
  paper(edge, middle) { this.compose.uniforms.bg0.value.set(edge); this.compose.uniforms.bg1.value.set(middle); this.touch(true); }
  look(k, v) { Object.assign(this[k], v); this.touch(); }
  /** The picture is out of date; a camera move leaves the shadows valid. */
  /** Keeps the picture on screen and lets the next one fade in over it. */
  dissolve(ms) { if (!this.accRT || this.acc < 1) return; this.wasRT?.dispose(); this.wasRT = this.accRT; this.accRT = this.accRT.clone(); this.fadeAt = performance.now(); this.fadeMs = ms; }
  fading() { if (!this.wasRT) return 0; const t = (performance.now() - this.fadeAt) / this.fadeMs; if (t < 1) return 1 - t * t * (3 - 2 * t); this.wasRT.dispose(); this.wasRT = null; return 0; }
  present() { const { r, show } = this, U = show.uniforms, f = U.uFade.value = this.fading(); U.tWas.value = f ? this.wasRT.texture : null; U.tAcc.value = this.accRT.texture; U.uSoft.value = this.acc < 6 ? 1 : 0; U.px.value.set(1 / this.W, 1 / this.H); this.quad.material = show; r.setRenderTarget(null); r.clear(); r.render(this.quadScene, this.quadCam); }
  touch(camera) { if (camera && this.wasRT) this.fadeAt = -1e9; this.acc = 0; if (!camera) this.stale = true; }

  size(w, h, dpr) {
    if (this.w === w && this.h === h && this.dpr === dpr) return; this.w = w; this.h = h; this.dpr = dpr; const W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(h * dpr)); this.W = W; this.H = H; this.r.setSize(W, H, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.targets(W, H);
  }
  targets(W, H) {
    const mk = () => new THREE.WebGLRenderTarget(W, H, { count: 2, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    for (const t of [this.rt, this.dollRT, this.accRT]) t?.dispose(); this.rt = mk(); this.dollRT = mk();
    this.accRT = new THREE.WebGLRenderTarget(W, H, { type: this.deep, depthBuffer: false, minFilter: this.fine, magFilter: this.fine }); this.touch();
  }

  aim(dir, M) {
    const c = this.lightCam, R = this.radius; c.left = c.bottom = -R; c.right = c.top = R; c.near = .01; c.far = R * 2 + .02; c.updateProjectionMatrix();
    c.up.set(0, 1, 0); if (Math.abs(dir.y) > .97) c.up.set(0, 0, 1); c.position.copy(this.centre).addScaledVector(dir, R + .01); c.lookAt(this.centre); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    M.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
  }
  casters(rt, x, y, w) { const r = this.r; rt.viewport.set(x, y, w, w); rt.scissor.set(x, y, w, w); rt.scissorTest = true; r.setRenderTarget(rt); r.clear(true, true, false); r.render(this.scene, this.lightCam); }

  shadows(i, still) {
    const U = this.U, L = this.light, key = U.keyDir.value, k = Math.PI, s = this.scene; key.set(Math.cos(L.el) * Math.sin(L.az), Math.sin(L.el), Math.cos(L.el) * Math.cos(L.az));
    if (still) { const [a, b] = R2(i), r = Math.sqrt(a) * L.soft * .34, t = b * 2 * k, x = new V3(-key.z, 0, key.x).normalize(), y = new V3().crossVectors(key, x); key.addScaledVector(x, Math.cos(t) * r).addScaledVector(y, Math.sin(t) * r).normalize(); }
    U.keyBlur.value = still ? .0012 : .0012 + L.soft * .008; U.skyBlur.value = still ? .0015 : .016;
    const warm = L.warm; U.keyCol.value.set(1 + warm * .25, 1, 1 - warm * .3).multiplyScalar(L.key * .82); const f = .32 + L.fill * .5; U.skyCol.value.set(1 - warm * .12, 1, 1 + warm * .18).multiplyScalar(f); U.gndCol.value.set(1.02, 1, .96).multiplyScalar(f * .7); U.uFill.value = .12 + L.fill * .3;
    const g = this.style.ghost; this.figure.visible = g > .97 || (still ? (i * .618034) % 1 < g : g > .6); // a fainter doll casts a fainter shadow
    s.overrideMaterial = this.shadowMat; this.floor.visible = false; this.aim(key, U.keyM.value); this.casters(this.keyRT, 0, 0, 2048);
    const [ja, je] = still ? R2(i) : [0, .5];
    for (let n = 0; n < SKY; n++) { const y = .06 + .94 * ((n + je) / SKY), a = (n * .618034 + ja) * 2 * k, q = Math.sqrt(1 - y * y), d = U.skyDir.value[n].set(Math.cos(a) * q, y, Math.sin(a) * q); this.aim(d, U.skyM.value[n]); this.casters(this.skyRT, n % 4 * 1024, (n >> 2) * 1024, 1024); }
    s.overrideMaterial = null; this.floor.visible = this.catcher !== false; this.figure.visible = true;
  }

  /**
   * One frame. Returns true while the picture is still improving. hold: something is still moving, so
   * draw only what changed; single jittered light samples between cloth frames would show as flicker.
   */
  render(hold) {
    if (!this.rt) return false; if (this.acc >= (hold ? 1 : this.limit)) { if (this.wasRT) this.present(); return false; }
    const r = this.r, i = this.acc, c = this.cam, S = this.style, C = this.compose.uniforms, still = i > 0;
    if (still || this.stale || this.jig) { this.shadows(i, still); this.jig = still; this.stale = false; }
    this.U.uMode.value = S.mode; this.U.uLift.value = lerp(.62, .12, smooth(.6, 1, S.ghost)); this.U.uTones.value = S.tones; this.U.uSeed.value = i * 7.13;
    this.U.uRange.value.set(this.centre.clone().applyMatrix4(c.matrixWorldInverse).z * -1, this.radius * 1.5); const [jx, jy] = still ? R2(i) : [.5, .5]; c.setViewOffset(this.W, this.H, jx - .5, jy - .5, this.W, this.H);
    r.setRenderTarget(this.rt); r.setClearColor(0, 0); r.clear(true, true, false);
    const veil = S.ghost < .995, show = S.ghost > .004; this.figure.visible = !veil; r.render(this.scene, c);
    r.setRenderTarget(this.dollRT); r.clear(true, true, false);
    if (veil && show) {
      const f = this.floor.visible, s = this.scene; this.floor.visible = false; s.overrideMaterial = this.shadowMat; r.render(s, c); s.overrideMaterial = null; // cloth in front still hides the doll
      this.figure.visible = true; this.clothes.visible = this.extras.visible = false; for (const q of this.pair || []) q.mesh.visible = false; const st = this.stool.visible; this.stool.visible = false; r.render(s, c); this.clothes.visible = this.extras.visible = true; for (const q of this.pair || []) q.mesh.visible = true; this.stool.visible = st; this.floor.visible = f;
    }
    this.figure.visible = true; c.clearViewOffset(); C.uGhost.value = S.ghost; C.tDoll.value = this.dollRT.textures[0]; C.tDollGeo.value = this.dollRT.textures[1];
    C.tCol.value = this.rt.textures[0]; C.tGeo.value = this.rt.textures[1]; C.px.value.set(1 / this.W, 1 / this.H); C.uInk.value = S.mode === 3 ? 1 : S.ink; C.uWide.value = Math.max(.75, S.width * this.H / 1100) * (S.mode === 3 ? 1.2 : 1); C.uFull.value = S.mode === 3 ? 1 : S.mode ? .55 : 0;
    // later samples weigh more, so the coarse estimate fades into the settled picture without a jump
    this.compose.blendAlpha = still ? 2 * i / (i * i + i + 60) : 1; this.compose.blendColor = new THREE.Color(1, 1, 1);
    this.quad.material = this.compose; r.setRenderTarget(this.accRT); r.render(this.quadScene, this.quadCam);
    this.present();
    for (const q of this.old.splice(0)) for (const m of [...q.mats, ...Object.values(q.trims)]) m.dispose(); // kept until now so their programs are reused
    this.acc++; return this.acc < this.limit;
  }

  /** Nearest hit under normalised screen coordinates: {i: garment or -1 for skin, p}. */
  pick(x, y, cloth = true) {
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(x, y), this.cam); this.scene.updateMatrixWorld(); let best = null;
    const test = (o, i) => { o.geometry.boundingSphere = new THREE.Sphere(this.centre.clone(), 3); const s = o.material.side; o.material.side = THREE.DoubleSide; const h = ray.intersectObject(o, false)[0]; o.material.side = s; if (h && (!best || h.distance < best.d)) best = { i, p: h.point, d: h.distance }; };
    if (cloth) this.G.forEach((q, i) => test(q.front, i)); test(this.doll, -1); return best;
  }

  /** Renders at another size to a canvas; clear drops the backdrop. */
  async still(w, h, passes = 64, clear = false) {
    this.fadeAt = -1e9; const old = [this.w, this.h, this.dpr], lim = this.limit; this.limit = 1e9; this.size(w, h, 1); this.compose.uniforms.uClear.value = clear ? 1 : 0; this.catcher = !clear;
    for (let i = 0; i < passes; i++) { this.render(); if (i % 8 === 7) await new Promise(f => setTimeout(f)); }
    const out = document.createElement('canvas'); out.width = w; out.height = h; this.quad.material = this.show; this.r.setRenderTarget(null); this.r.render(this.quadScene, this.quadCam); out.getContext('2d').drawImage(this.canvas, 0, 0);
    this.compose.uniforms.uClear.value = 0; this.catcher = true; this.limit = lim; this.size(...old); return out;
  }
}
