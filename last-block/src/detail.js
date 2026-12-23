// What makes a wall look like a building: window frames, sills, hoods, cages, bays, balconies, shopfronts, cornices, pipes, dirt.
// Only drawn geometry; world.js owns the walls, openings and colliders. Everything goes through its batches, so the cutaway works.
import * as THREE from 'three';
import { hash, PANE, DECAL, cellUv, paneAtlas, decalAtlas, leafAtlas } from './tex.js';

// ---------- glass and dirt ----------
const also = (m, key, f) => { const g = m.onBeforeCompile, k = m.customProgramCacheKey(); m.onBeforeCompile = s => { g(s); f(s); }; m.customProgramCacheKey = () => k + key; return m; };
// Seen from above, a window would only mirror dark ground, so its reflection is turned up to the skyline.
const SHEEN = k => `#include <lights_fragment_maps>
  #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
  { vec3 rv = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix); rv.y = abs(rv.y) * .4; radiance = textureCubeUV(envMap, normalize(rv), .1).rgb * envMapIntensity * ${k}; }
  #endif`;
export function cityMaterials(patch) {
  // Panes: a picture of the room, lit by the vertex colour, slides behind the glass as the camera moves.
  const pane = also(patch(new THREE.MeshStandardMaterial({ map: paneAtlas(), vertexColors: true, roughness: 0.12, metalness: 0 }), { window: true }), 'pane', s => {
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `vec2 pc = floor(vMapUv * 4.), pf = fract(vMapUv * 4.); { vec3 gn = inverseTransformDirection(normalize(vNormal), viewMatrix), gv = normalize(vWP - uCam); vec2 sl = vec2(dot(gv, vec3(gn.z, 0., -gn.x)), gv.y) / max(abs(dot(gv, gn)), .3); diffuseColor *= textureGrad(map, (pc + clamp(pf * .84 + .08 + clamp(sl, -1.4, 1.4) * .05, .015, .985)) / 4., dFdx(vMapUv), dFdy(vMapUv)); }`)
      .replace('#include <color_fragment>', 'vec3 inRoom = diffuseColor.rgb * vColor; diffuseColor.rgb *= .16;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += inRoom * 1.25;').replace('#include <lights_fragment_maps>', SHEEN('3.'))
      // from inside: the glow of the street, crossed by the frame
      .replace('gl_FragColor.rgb = vec3(.006, .007, .01);', `{ gl_FragColor.rgb = vec3(.01);
        #ifdef USE_ENVMAP
        if (!cur) return; vec3 od = vWP - uCam; od.y = length(od) * .22; float bar = step(.05, pf.x) * step(pf.x, .95) * step(.05, pf.y) * step(pf.y, .95) * step(.025, abs(pf.x - .5)); gl_FragColor.rgb = textureCubeUV(envMap, normalize(od), .3).rgb * envMapIntensity * (.55 + .45 * pf.y) * mix(.08, .42, bar);
        #endif
      }`);
  });
  const decal = also(patch(new THREE.MeshStandardMaterial({ map: decalAtlas(), vertexColors: true, roughness: 0.95, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide, forceSinglePass: true }), { solid: false }), 'decal', s => {
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'vec2 dc = floor(vMapUv * 4.); if (!gl_FrontFacing && !(dc.x == 2. && dc.y < 2.)) discard; // only bars and mesh have a back\n#include <map_fragment>');
  });
  const glass = also(patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.36, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }), { solid: false, window: true }), 'glass', s => {
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', SHEEN('1.8')).replace('vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;', 'vec3 outgoingLight = totalDiffuse * diffuseColor.a + totalSpecular;').replace('#include <premultiplied_alpha_fragment>', '');
  });
  // Leaves are cards shaded as one round crown, so both sides use the normal they were given.
  const leaf = also(patch(new THREE.MeshStandardMaterial({ map: leafAtlas(), vertexColors: true, roughness: 0.75, alphaTest: 0.4, side: THREE.DoubleSide }), { solid: false }), 'leaf', s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = nonPerturbedNormal = normalize(vNormal);'); });
  return { pane, decal, glass, leaf };
}

let n = 1; const Q = () => hash(n++, 29, 11), of = a => a[Math.floor(Q() * a.length)]; // own sequence, so the look never changes the layout
const WARM = [0xffb45e, 0xffc983, 0xffd9a0, 0xffa24a], COOL = [0xb4dcff, 0xd8ecff];
export const lookOf = (b, HK) => b.look ??= HK ? ['tong', 'flat', 'bay'][Math.floor(hash(b.id, 3, 71) * 3)] : b.kind === 'mall' || b.station ? 'mall' : b.l >= 18 ? 'tower' : b.style.mat === 'brick' ? 'brick' : b.style.mat === 'wood' ? 'house' : 'office';

export function detailer(X) { // X: helpers and constants from world.js; X.B is the batch set of the current chunk
  const { HK, H, C, put, outQ, topQ, sideQ, sideBox, along, signArt, signQuad, FACE, M4, cyl, names } = X, flip = r => r.s === 'n' || r.s === 'e';
  const at3 = (r, a, y, o) => r.s === 's' ? [a, y, r.c + o] : r.s === 'n' ? [a, y, r.c - o] : r.s === 'e' ? [r.c + o, y, a] : [r.c - o, y, a], N3 = { s: [0, 0, 1], n: [0, 0, -1], e: [1, 0, 0], w: [-1, 0, 0] };
  function raw(bt, pts, nor, uv, col) { // quad with its own uv: [u0, v0, u1, v1]
    const o = bt.p.length / 3, k = [[0, 1], [2, 1], [2, 3], [0, 3]], f = X.bid(); pts.forEach((p, i) => { bt.p.push(...p); bt.n.push(...nor); bt.u.push(uv[k[i][0]], uv[k[i][1]]); bt.c.push(...col); bt.b.push(f); }); bt.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const face = (bt, r, a0, a1, o, y0, y1, uv, col, tilt = 0) => { const [p, q] = flip(r) ? [a1, a0] : [a0, a1], m = N3[r.s].slice(); if (tilt) { m[1] += (Q() - 0.5) * tilt; m[along(r) ? 0 : 2] += (Q() - 0.5) * tilt; } raw(bt, [at3(r, p, y0, o), at3(r, q, y0, o), at3(r, q, y1, o), at3(r, p, y1, o)], m, uv, col); };
  const cheek = (bt, r, a, dir, o0, o1, y0, y1, uv, col) => { const [p, q] = (dir > 0) === flip(r) ? [o0, o1] : [o1, o0], m = along(r) ? [dir, 0, 0] : [0, 0, dir]; raw(bt, [at3(r, a, y0, p), at3(r, a, y0, q), at3(r, a, y1, q), at3(r, a, y1, p)], m, uv, col); };
  const under = (bt, r, a0, a1, o0, o1, y, col) => { const q = sideBox(r, a0, a1, o0, o1); bt.quad([q[0], y, q[1]], [q[2], y, q[1]], [q[2], y, q[3]], [q[0], y, q[3]], 0, -1, 0, col, 1); };
  // A block standing out from the wall; its back is never drawn.
  const slab = (bt, r, a0, a1, o, y0, y1, col, low = true) => { outQ(bt, r, a0, a1, o, y0, y1, col); topQ(bt, sideBox(r, a0, a1, 0, o), y1, col); if (low) under(bt, r, a0, a1, 0, o, y0, col); sideQ(bt, r, a0, -1, 0, o, y0, y1, col); sideQ(bt, r, a1, 1, 0, o, y0, y1, col); };
  const pane = (r, a0, a1, o, y0, y1, kind, light) => face(X.B.pane, r, a0, a1, o, y0, y1, cellUv(typeof kind === 'number' ? kind : of(PANE[kind])), light, 0.05);
  const sticker = (r, a0, a1, y0, y1, cell, m = 1, o = 0.012) => { let uv = cellUv(cell); if (cell < 4 && Q() < 0.5) uv = [uv[2], uv[1], uv[0], uv[3]]; face(X.B.decal, r, a0, a1, o, y0, y1, uv, [m, m, m]); };
  const lightOf = p => Q() < p ? C(Q() < 0.8 ? of(WARM) : of(COOL), 0.25 + Q() ** 2 * 1.15) : [0, 0, 0];
  const bars = (r, a0, a1, o, y0, y1, w, uv = cellUv(DECAL.bars)) => { const k = [0.5, 0.52, 0.52]; face(X.B.decal, r, a0, a1, o, y0, y1, uv, k); cheek(X.B.decal, r, a0, -1, o - w, o, y0, y1, uv, k); cheek(X.B.decal, r, a1, 1, o - w, o, y0, y1, uv, k); };
  const rail = (r, a0, a1, o, y, h, col) => { const B = X.B; outQ(B.metal, r, a0, a1, o, y + h - 0.05, y + h, col); topQ(B.metal, sideBox(r, a0, a1, o - 0.05, o), y + h, col); };

  function frame(r, a, e, y0, y1, col, split, trans, o = -0.12) { // casing, uprights and a transom standing in front of the glass
    const B = X.B, w = 0.055, bt = B.prop; outQ(bt, r, a, a + w, o, y0, y1, col); outQ(bt, r, e - w, e, o, y0, y1, col); outQ(bt, r, a, e, o, y1 - w, y1, col); outQ(bt, r, a, e, o, y0, y0 + w, col); topQ(bt, sideBox(r, a, e, -0.2, o), y0 + w, col);
    for (let k = 1; k < split; k++) { const m = a + (e - a) * k / split; outQ(bt, r, m - w / 2, m + w / 2, o, y0, y1, col); } if (trans) outQ(bt, r, a, e, o + 0.002, y0 + (y1 - y0) * trans, y0 + (y1 - y0) * trans + 0.045, col);
  }
  function boards(r, a, e, y0, y1) { for (let k = 0, m = 2 + Math.floor(Q() * 3); k < m; k++) { const y = y0 + (k + 0.5) * (y1 - y0) / m + (Q() - 0.5) * 0.12, w = e - a + 0.25, q = at3(r, (a + e) / 2, y, 0.04); X.B.wood.geo(X.box(w, 0.2, 0.045), M4(...q, 0, along(r) ? 0 : Math.PI / 2, (Q() - 0.5) * 0.2), C(of([0x9a7a54, 0x7d6143, 0xa88a62]), 0.8 + Q() * 0.3)); } }
  function cooler(r, a, y) { // air conditioner on brackets
    const B = X.B, c = C(0xb9b8ae, 0.65 + Q() * 0.35), w = 0.78; slab(B.metal, r, a, a + w, 0.44, y, y + 0.5, c); face(B.decal, r, a + 0.02, a + w - 0.02, 0.452, y + 0.02, y + 0.48, cellUv(DECAL.ac), [0.8, 0.8, 0.8]); for (const k of [0.08, w - 0.12]) slab(B.metal, r, a + k, a + k + 0.04, 0.46, y - 0.06, y, C(0x55504a)); if (Q() < 0.8) sticker(r, a - 0.2, a + w + 0.2, y - 1.5, y, 1);
  }
  function cage(r, a, e, y0, y1) { // window cage with things kept in it
    const B = X.B, o = 0.5; bars(r, a - 0.05, e + 0.05, o, y0 - 0.12, y1, o); slab(B.metal, r, a - 0.05, e + 0.05, o, y0 - 0.16, y0 - 0.12, C(0x6d6a62)); topQ(B.metal, sideBox(r, a - 0.1, e + 0.1, 0, o + 0.08), y1 + 0.02, C(0x7d8a86)); outQ(B.metal, r, a - 0.1, e + 0.1, o + 0.08, y1 - 0.05, y1 + 0.02, C(0x7d8a86));
    for (let k = a + 0.08; k < e - 0.3; k += 0.4) if (Q() < 0.6) { const h = 0.16 + Q() * 0.3; put(Q() < 0.5 ? B.grass : B.prop, sideBox(r, k, k + 0.22 + Q() * 0.12, 0.12, 0.4), y0 - 0.12, y0 - 0.12 + h, C(of([0xffffff, 0x9a5a3c, 0x4a6a86, 0xb8b2a0, 0x6a7a4a]))); }
  }
  function washing(r, a, e, y) { const B = X.B; for (const k of [a + 0.05, e - 0.08]) slab(B.metal, r, k, k + 0.03, 0.95, y, y + 0.03, C(0x8a8f90)); for (const o of [0.5, 0.9]) { put(B.metal, sideBox(r, a, e, o, o + 0.025), y, y + 0.025, C(0x9a9f9f)); for (let k = a + 0.1; k < e - 0.3;) { const w = 0.3 + Q() * 0.3; if (Q() < 0.7) put(B.prop, sideBox(r, k, Math.min(e, k + w), o, o + 0.03), y - 0.4 - Q() * 0.45, y + 0.01, C(of([0xd8d3c6, 0x9a4a44, 0x4a6a96, 0x8a9a5a, 0x3a3e46, 0xc08a9a, 0xd0b46a]))); k += w + 0.06; } } }
  function bay(r, a, e, y, out, col, tr, o, sash) { // closed bay or built-in balcony, one storey of a stack
    const B = X.B, y0 = y + 0.95, y1 = y + 2.62, dim = col.map(v => v * 0.86); outQ(out, r, a, e, o, y, y0, col); sideQ(out, r, a, -1, 0, o, y, y0, dim); sideQ(out, r, e, 1, 0, o, y, y0, dim); outQ(out, r, a, e, o, y1, y + H, col); sideQ(out, r, a, -1, 0, o, y1, y + H, dim); sideQ(out, r, e, 1, 0, o, y1, y + H, dim);
    slab(B.concrete, r, a - 0.05, e + 0.05, o + 0.06, y - 0.1, y + 0.04, tr); slab(B.concrete, r, a - 0.03, e + 0.03, o + 0.07, y0 - 0.06, y0, tr); under(B.concrete, r, a, e, 0, o - 0.1, y1, tr); topQ(B.concrete, sideBox(r, a, e, 0, o - 0.1), y0, tr);
    const l = lightOf(0.3), kind = l[0] ? of(['curtain', 'blind', 'room']) : Q() < 0.14 ? 'broken' : of(['curtain', 'dark', 'dark', 'blind', 'frost']); pane(r, a, e, o - 0.1, y0, y1, kind, l); for (const d of [-1, 1]) cheek(B.pane, r, d < 0 ? a + 0.06 : e - 0.06, d, 0, o - 0.1, y0, y1, cellUv(PANE.dark[0]), l.map(v => v * 0.6));
    frame(r, a, e, y0, y1, sash, 4, 0.7, o - 0.03); for (const d of [-1, 1]) for (const q of [0, o - 0.09]) sideQ(B.prop, r, d < 0 ? a : e, d, q, q + 0.06, y0, y1, sash); if (Q() < 0.3) sticker(r, a, e, y - 0.9, y0, of(DECAL.drip), 1, o + 0.012);
  }
  function balcony(r, a, e, y, o, tr, glass) { const B = X.B; slab(B.concrete, r, a, e, o, y - 0.14, y + 0.02, tr); if (glass) { const u = cellUv(PANE.frost[0]); face(B.glass, r, a, e, o - 0.04, y + 0.06, y + 1.02, u, [0.2, 0.25, 0.27]); for (const d of [-1, 1]) cheek(B.glass, r, d < 0 ? a + 0.04 : e - 0.04, d, 0, o - 0.04, y + 0.06, y + 1.02, u, [0.16, 0.2, 0.22]); } else bars(r, a + 0.03, e - 0.03, o - 0.03, y + 0.02, y + 1.04, o - 0.03); rail(r, a, e, o, y, 1.06, C(glass ? 0x8b9396 : 0x4a4d4c)); for (const d of [0, 1]) put(B.metal, sideBox(r, d ? e - 0.05 : a, d ? e : a + 0.05, 0, o), y + 1.01, y + 1.06, C(glass ? 0x8b9396 : 0x4a4d4c)); if (Q() < 0.5) put(B.prop, sideBox(r, a + 0.15, a + 0.55, 0.15, 0.6), y + 0.02, y + 0.4 + Q() * 0.5, C(of([0x7a5a42, 0x5a6a72, 0x9a9488]))); }

  // One opening. L0 windows of a shop are the shopfront; `open` ones can be seen and shot through.
  function window_(b, r, a, e, y, L, sill, head, o) {
    const B = X.B, look = lookOf(b, HK), y0 = y + sill, y1 = y + head, tr = C(b.style.trim), sash = b.sash ??= C(of(HK ? [0x8f9694, 0x4f7a6a, 0xb9b8b0, 0x5a4a3e] : [0x2b2f33, 0xb8b9b4, 0x3d3a36])), far = !o.rich;
    if (o.shop) return shopfront(b, r, a, e, y, y0, y1, sash, tr, o);
    if (HK && L && o.rich && o.bay && !o.open) return bay(r, a - 0.18, e + 0.18, y, o.out, look === 'tong' ? C(of([0x9fb3a6, 0xb4a48c, 0x9aa9b4]), 0.95) : o.col, tr, look === 'tong' ? 0.95 : 0.55, sash);
    const lit = lightOf(look === 'tower' || look === 'office' ? 0.24 : 0.3), on = lit[0] > 0, dead = !on && Q() < 0.13, kind = dead ? 'broken' : b.kind === 'office' || look === 'mall' ? on ? 'office' : of(['blind', 'dark', 'office']) : on ? of(['curtain', 'curtain', 'blind', 'room']) : of(['curtain', 'dark', 'dark', 'blind', L ? 'dark' : 'paper']);
    pane(r, a, e, -0.19, y0, y1, kind, lit); if (far && L > 7) { outQ(B.prop, r, (a + e) / 2 - 0.03, (a + e) / 2 + 0.03, -0.12, y0, y1, sash); topQ(B.concrete, sideBox(r, a, e, -0.19, 0), y0, tr); return; }
    frame(r, a, e, y0, y1, sash, look === 'tower' ? 2 : look === 'brick' || look === 'house' ? 2 : HK ? 3 : 2, look === 'tower' ? 0 : look === 'brick' ? 0.5 : look === 'mall' ? 0 : 0.68);
    if (look === 'tower') { // curtain wall: dark glass over the slab edges
      if (y + H < o.top) face(B.pane, r, a, e, 0.012, y1, y + H + sill, cellUv(PANE.spandrel[0]), [0, 0, 0], 0.03); topQ(B.concrete, sideBox(r, a, e, -0.19, 0.01), y0, tr); if (L && o.bay && o.rich) balcony(r, a - 0.5, e + 0.5, y, 1.25, C(0xb9bcba), true); return;
    }
    slab(B.concrete, r, a - 0.08, e + 0.08, 0.1, y0 - 0.1, y0, tr); topQ(B.concrete, sideBox(r, a, e, -0.19, 0), y0, tr); if (far) return;
    if (look === 'brick') { slab(B.concrete, r, a - 0.14, e + 0.14, 0.05, y1, y1 + 0.24, tr); if (L && o.bay && L < o.floors) { balcony(r, a - 0.35, e + 0.35, y, 0.95, C(0x3a3c3c), false); const d = L & 1, u = cellUv(DECAL.bars), p = [at3(r, d ? a : e, y, 0.55), at3(r, d ? a : e, y, 0.9), at3(r, d ? e : a, y - H + 0.1, 0.9), at3(r, d ? e : a, y - H + 0.1, 0.55)]; if (L > 1) raw(B.decal, p, [0, 1, 0], u, [0.4, 0.4, 0.4]); } }
    else if (look === 'house') { for (const [p, q] of [[a - 0.12, a], [e, e + 0.12]]) slab(B.prop, r, p, q, 0.04, y0, y1 + 0.12, C(0xd6d3c8)); slab(B.prop, r, a - 0.16, e + 0.16, 0.07, y1, y1 + 0.13, C(0xd6d3c8)); }
    else if (HK && look !== 'bay') slab(B.concrete, r, a - 0.15, e + 0.15, 0.42, y1 + 0.06, y1 + 0.14, tr); // rain hood
    const j = Q(); if (HK && L) { if (o.bay) balcony(r, a - 0.2, e + 0.2, y, 0.9, tr, false); else if (j < 0.3 && !o.sign) cage(r, a, e, y0, y1); else if (j < 0.42) washing(r, a, e, y1 - 0.1); if (Q() < b.style.ac * (j < 0.3 ? 0.5 : 1.3) && !o.sign) cooler(r, Q() < 0.5 ? a - 0.3 : e - 0.5, y0 - 0.72); } else if (L && Q() < b.style.ac) cooler(r, a + 0.6, y0);
    if (L < 2 && Q() < 0.14 || dead && Q() < 0.4) boards(r, a, e, y0, y1); if (Q() < 0.5 && !o.sign) sticker(r, a - 0.25, e + 0.25, Math.max(y0 - 1.9, y - (L ? 0.9 : 0)), y0 - 0.1, of(DECAL.drip), 0.9);
  }
  const PAINT = [0x7a8a86, 0x8a3a32, 0x3f6a5a, 0x46607c, 0x9a958a, 0xa07a3a];
  function shopfront(b, r, a, e, y, y0, y1, sash, tr, o) {
    const B = X.B, j = Q(), col = C(of(PAINT)); outQ(B.mosaic, r, a, e, 0.006, y + 0.02, y0 - 0.05, C(of([0x9a8f80, 0x6f7f7c, 0xa8a296]))); slab(B.metal, r, a, e, 0.07, y0 - 0.05, y0, C(0x8a8d8b));
    const down = j < 0.34 ? 1 : j < 0.58 ? 0.15 + Q() * 0.4 : 0, ys = y1 - (y1 - y0) * down;
    if (down < 1) { if (Q() < 0.45) { pane(r, a, e, -0.2, y0, y1, 'shop', lightOf(0.6)); } else { face(B.glass, r, a, e, -0.12, y0, y1, [0, 0, 1, 1], C(0x24303c, 0.35)); if (Q() < 0.4) face(B.pane, r, a, e, -0.2, y0, y0 + 0.75, cellUv(of(PANE.shop)), lightOf(0.3)); } frame(r, a, e, y0, y1, sash, Q() < 0.5 ? 2 : 1, 0, -0.08); }
    if (down) { outQ(B.shutter, r, a, e, -0.03, ys, y1, col); outQ(B.metal, r, a, e, -0.02, ys, ys + 0.07, col); if (down > 0.9) { if (Q() < 0.35) sticker(r, a + 0.05, e - 0.05, y0 + 0.3, Math.min(y1, y0 + 0.3 + (e - a) * 0.55), of(DECAL.tag), 0.9, -0.018); else for (let k = Math.floor(Q() * 3.4); k--;) { const w = 0.34 + Q() * 0.26, x = a + 0.08 + Q() * (e - a - w - 0.16), v = y0 + 0.5 + Q() * 0.5; sticker(r, x, x + w, v, v + w * 1.35, of(DECAL.poster), 0.95, -0.02 + k * 0.003); } } if (Q() < 0.7) sticker(r, a, e, ys, y1, of([1, 1, 2, 15]), 1, -0.024); }
    slab(B.metal, r, a - 0.05, e + 0.05, 0.1, y1, y1 + 0.2, C(0x6d706e)); if (Q() < 0.12) boards(r, a, e, y0, y1);
  }

  // Everything that belongs to a whole wall rather than one opening.
  const stop = { p: [], i: [] };
  // Sun that came in through a window must not leave through the far wall. Seen by the sun's shadow pass only: the torch still shines out.
  function sunStop() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(stop.p, 3)); g.setIndex(stop.i); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); m.material.shadowSide = THREE.FrontSide; m.castShadow = true;
    m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.onBeforeShadow = (R, o, c, s, G, d) => { d.colorWrite = d.depthWrite = !!s.isOrthographicCamera; }; return m;
  }
  function wall(b, r, T) { // T: from, top, out, col, tr, rich, main, hid, door
    const B = X.B, look = lookOf(b, HK), len = r.a1 - r.a0, y0 = T.from * H, top = T.top * H, p = b.style.p, ground = T.main && !r.nb, clear = Math.max(T.hid, T.from) * H; if (T.main && b.open) { const [p, q] = flip(r) ? [r.a0, r.a1] : [r.a1, r.a0], k = stop.p.length / 3; for (const [a, y] of [[p, 0], [q, 0], [q, b.floors * H], [p, b.floors * H]]) stop.p.push(...at3(r, a, y, -0.24)); stop.i.push(k, k + 1, k + 2, k, k + 2, k + 3); } if (top <= clear) return;
    const shut = Math.max(clear, T.main && b.open ? b.floors * H : 0); if (top > shut) outQ(B.prop, r, r.a0, r.a1, -0.215, shut, top, [0.01, 0.01, 0.012]); // stops the sun from shining through closed storeys
    for (let L = T.from; L < T.top; L++) if (L >= T.hid) { // floor lines
      const y = L * H + H, lastL = L === T.top - 1; if (look === 'tower') { if (T.rich || L % 2) slab(B.concrete, r, r.a0, r.a1, 0.05, y - 0.14, y, C(0xa9adab), false); continue; } if (lastL || look === 'mall' || look === 'house') continue;
      if (look === 'brick' ? L === 0 || L === T.top - 2 : look === 'bay' ? L % 3 === 0 : true) { const o = L === 0 && T.main ? 0.16 : 0.07; slab(B.concrete, r, r.a0 - o, r.a1 + o, o, y - 0.2, y - 0.04, T.tr, L < 5); if (L === 0 && T.main) slab(B.concrete, r, r.a0 - 0.09, r.a1 + 0.09, 0.09, y - 0.34, y - 0.2, T.tr); }
    }
    { const o = look === 'brick' ? 0.42 : look === 'tower' || look === 'mall' ? 0.12 : look === 'house' ? 0.5 : 0.2; slab(B.concrete, r, r.a0 - o, r.a1 + o, o, top - 0.16, top + 0.02, T.tr); if (look === 'brick' || look === 'tong') { slab(B.concrete, r, r.a0 - o * 0.55, r.a1 + o * 0.55, o * 0.55, top - 0.36, top - 0.16, T.tr); if (T.rich) for (let k = r.a0 + 0.2; k < r.a1 - 0.2; k += 0.5) { outQ(B.concrete, r, k, k + 0.2, o * 0.8, top - 0.3, top - 0.16, T.tr); sideQ(B.concrete, r, k, -1, o * 0.5, o * 0.8, top - 0.3, top - 0.16, T.tr); sideQ(B.concrete, r, k + 0.2, 1, o * 0.5, o * 0.8, top - 0.3, top - 0.16, T.tr); } } }
    const piers = [], piered = look === 'brick' || look === 'mall' || look === 'tong' || look === 'office' && b.id & 1; for (let i = 0; i < len; i += p) piers.push(r.a0 + i); // solid cells between openings
    if (look === 'tower') for (let i = 0; i <= len; i++) { const a = Math.min(r.a1 - 0.03, Math.max(r.a0 + 0.03, r.a0 + i)); if (i % p > 1 && !T.rich) continue; const y = T.main ? H : y0; if (top > Math.max(y, clear)) { outQ(B.metal, r, a - 0.03, a + 0.03, 0.09, Math.max(y, clear), top, C(0x7d8688)); sideQ(B.metal, r, a - 0.03, -1, 0, 0.09, Math.max(y, clear), top, C(0x6d7678)); sideQ(B.metal, r, a + 0.03, 1, 0, 0.09, Math.max(y, clear), top, C(0x6d7678)); } }
    else if (piered) for (const a of piers) if (!T.door(a, a + 1) && clear < top) { const c = T.col.map(v => v * 1.04); outQ(T.out, r, a + 0.14, a + 0.86, 0.09, clear, top - 0.16, c); sideQ(T.out, r, a + 0.14, -1, 0, 0.09, clear, top - 0.16, c); sideQ(T.out, r, a + 0.86, 1, 0, 0.09, clear, top - 0.16, c); }
    if (look !== 'tower' && look !== 'mall') for (const a of piers) if (Q() < (HK ? 0.5 : 0.16) && !T.door(a, a + 1)) { // drain pipes, within 0.1 m of the wall; next to a pilaster they stand in its corner
      const m = 1 + Math.floor(Q() * (HK ? piered ? 2 : 3 : 1)), c = C(of(HK ? [0xb4b0a4, 0x8a8f8c, 0x9a6a50] : [0x4a4d4c])), px = k => piered ? k ? a + 0.92 : a + 0.08 : a + 0.3 + k * 0.17; for (let k = 0; k < m; k++) { const rad = 0.032 + Q() * 0.014, q = at3(r, px(k), (clear + top) / 2, 0.052); B.metal.geo(cyl(rad, rad, top - clear, 6, true), M4(...q), c); for (let y = clear + 1.6; y < top; y += H) slab(B.metal, r, px(k) - 0.06, px(k) + 0.06, 0.1, y, y + 0.05, C(0x55524c)); }
      if (Q() < 0.6) sticker(r, a - 0.1, a + 1.1, Math.max(clear, top - 4), top - 0.4, 1);
    }
    for (let a = r.a0; a < r.a1; a += 3) { const e = Math.min(r.a1, a + 3); if (e - a < 0.9) break; if (T.main && !T.hid) sticker(r, a, e, 0, 1.25, DECAL.base[0], 1, 0.007); if (look !== 'tower' && Q() < 0.75) sticker(r, a, e, top - 1.2 - Q() * 2.4, top - 0.2, of(DECAL.drip)); if (look !== 'tower' && T.rich) for (let L = Math.max(T.from, T.hid); L < Math.min(7, T.top); L++) { if (Q() < 0.3) { const m = a + Q() * 1.5, y = L * H + Q() * 1.4; sticker(r, m, Math.min(r.a1, m + 1 + Q() * 1.6), y, y + 1.2 + Q(), of([2, 2, 12, 15]), 1, 0.009); } if (L && Q() < 0.35) sticker(r, a, e, L * H - 1.5, L * H - 0.2, of(DECAL.drip), 0.8); } }
    if (!ground || !T.rich) return;
    for (const a of piers) { if (T.door(a, a + 1) || a + 1 > r.a1) continue; const j = Q(), o = piered ? 0.1 : 0.012; if (j < 0.4) { const w = 0.5 + Q() * 0.22, y = 0.95 + Q() * 0.5; sticker(r, a + 0.5 - w / 2, a + 0.5 + w / 2, y, y + w * 1.35, of(DECAL.poster), 0.95, o); if (Q() < 0.4) sticker(r, a + 0.2, a + 0.65, y - 0.55, y - 0.05, of(DECAL.poster), 0.95, o + 0.003); } else if (HK && j < 0.55) sticker(r, a + 0.1, a + 0.9, 1.3, 1.9, DECAL.stencil, 1, o); else if (j < 0.62) slab(B.metal, r, a + 0.3, a + 0.68, 0.1, 1.1, 1.65, C(of([0x7d8280, 0x8a3a30, 0x5a6a62]))); }
    if (Q() < 0.45 && len > 4 && !(b.ground !== 'home' && b.open)) { const a = r.a0 + 0.4 + Q() * (len - 3.6), h = Math.min(1.3, b.style.sill - 0.2); if (h > 0.5 && !T.door(a, a + 3)) sticker(r, a, a + h * 1.8, 0.1, 0.1 + h, of(DECAL.tag), 0.9, piered ? 0.095 : 0.012); }
  }
  // Shop signs and awnings over the openings of a ground floor. at: [a, e] of each opening, all above head height.
  function shops(b, r, list, door, deep) {
    const B = X.B; for (let i = 0; i < list.length; i++) {
      const [a] = list[i]; let e = list[i][1]; if (i + 1 < list.length && list[i + 1][0] - e < 1.1 && Q() < 0.6) e = list[++i][1]; if (door(a - 1.4, e + 1.4)) continue; const j = Q(), text = of(names[Q() < 0.6 ? 'shop' : 'diner']), neon = HK && Q() < 0.35, c = X.neon[text.length % X.neon.length], w = e - a + 0.5, m = (a + e) / 2;
      const s = neon ? signArt(text, c, false) : signArt(text, [0xf4ecd8, 0x1b1b1b, 0xf2d23c][text.length % 3], false, [0x8d2a24, 0xc9b03a, 0x23456a][text.length % 3]), h = Math.min(0.56, w / s.ratio), sw = Math.min(w, h * s.ratio), y = 2.96;
      slab(neon ? B.metal : B.prop, r, a - 0.25, e + 0.25, 0.13, 2.68, 3.24, neon ? C(0x16191c) : C([0x8d2a24, 0xc9b03a, 0x23456a][text.length % 3], 0.8)); const q = sideBox(r, m, m, 0.145, 0.145); if (j < 0.85) signQuad(s, q[0], y, q[1], sw, h * 0.96, FACE[r.s], neon ? 1.6 : 0.34); if (Q() < 0.5) sticker(r, a - 0.2, e + 0.2, 2.68, 3.24, 1, 0.8, 0.15);
      if (deep && Q() < 0.6) awning(r, a - 0.15, e + 0.15, 1.15, of(X.cloth));
    }
  }
  function awning(r, a, e, o, [c0, c1]) { // striped cloth on a slope, with a hanging edge
    const B = X.B, m = Math.max(2, Math.round((e - a) / 0.36)), w = (e - a) / m, y1 = 2.92, y0 = 2.62, nor = N3[r.s].map(v => v * 0.25); nor[1] = 0.97; const quad = (p, q, col) => { const [f, g] = flip(r) ? [q, p] : [p, q]; raw(B.prop, [at3(r, f, y0, o), at3(r, g, y0, o), at3(r, g, y1, 0.14), at3(r, f, y1, 0.14)], nor, [p / 1.7, 0, q / 1.7, 0.7], col); raw(B.prop, [at3(r, g, y0 - 0.01, o), at3(r, f, y0 - 0.01, o), at3(r, f, y1 - 0.01, 0.14), at3(r, g, y1 - 0.01, 0.14)], nor.map(v => -v), [0, 0, 0.3, 0.6], col.map(v => v * 0.5)); };
    for (let i = 0; i < m; i++) { const c = C(i & 1 ? c1 : c0, 0.8), p = a + i * w; quad(p, p + w, c); outQ(B.prop, r, p, p + w, o + 0.004, y0 - 0.14 - (i & 1) * 0.03, y0, c); }
    for (const p of [a, e]) { slab(B.metal, r, p - 0.015, p + 0.015, o, y0 - 0.02, y0 + 0.01, C(0x555a5a)); }
  }
  // Over a door: cloth for shops, steel and glass for offices and towers, a concrete lid for homes. All above 2.4 m.
  function canopy(b, r, a, e) {
    const B = X.B, look = lookOf(b, HK); if (b.ground === 'shop' || b.ground === 'diner') return awning(r, a - 0.35, e + 0.35, 1.15, X.cloth[b.id % X.cloth.length]);
    const q = sideBox(r, a - 0.3, e + 0.3, 0, 1.15); if (look === 'tower' || look === 'office' || look === 'mall') { const c = C(0x747d80); for (const k of [a - 0.3, (a + e) / 2 - 0.03, e + 0.24]) put(B.metal, sideBox(r, k, k + 0.06, 0, 1.15), 2.56, 2.65, c); put(B.metal, sideBox(r, a - 0.3, e + 0.3, 1.1, 1.18), 2.54, 2.67, c); topQ(B.glass, q, 2.655, [0.3, 0.35, 0.37]); }
    else { put(B.concrete, q, 2.56, 2.7, C(b.style.trim)); put(B.metal, sideBox(r, a - 0.32, e + 0.32, 1.13, 1.17), 2.52, 2.73, C(0x5d605d)); }
  }
  // Clutter on roofs nobody can reach.
  function roof(rects, y, rnd) {
    const B = X.B; for (const [x0, z0, x1, z1] of rects) { const w = x1 - x0, d = z1 - z0; if (w < 4 || d < 4) continue;
      if (w > 6 && d > 6) { const x = x0 + 1 + rnd() * (w - 6), z = z0 + 1 + rnd() * (d - 6); B.concrete.box(x, y, z, x + 4, y + 2.5, z + 3.6, C(0x8f8d84)); B.concrete.box(x - 0.15, y + 2.5, z - 0.15, x + 4.15, y + 2.65, z + 3.75, C(0x6f6e68)); B.metal.box(x + 1.4, y, z + 3.6, x + 2.4, y + 2.05, z + 3.63, C(0x4a5a5c)); if (HK) for (const q of [0.4, 2.2]) B.metal.geo(cyl(0.75, 0.75, 1.3, 14), M4(x + q + 0.6, y + 3.35, z + 1.8), C(0x9aa4a4)); }
      for (let i = 0; i < Math.min(9, w * d / 24); i++) { const x = x0 + 0.7 + rnd() * (w - 2.4), z = z0 + 0.7 + rnd() * (d - 2.4), k = rnd(); if (k < 0.4) { B.metal.box(x, y + 0.12, z, x + 0.95, y + 0.85, z + 0.4, C(0xa8aaa4)); } else if (k < 0.6) { B.metal.geo(cyl(0.12, 0.12, 0.9, 8), M4(x, y + 0.45, z), C(0x7d8280)); B.metal.geo(cyl(0.22, 0.22, 0.16, 8), M4(x, y + 0.95, z), C(0x6a6e6c)); } else if (k < 0.75 && HK) { B.metal.box(x, y, z, x + 0.04, y + 3, z + 0.04, C(0x777b7a)); for (let q = 0; q < 5; q++) B.metal.box(x - 0.5 + q * 0.06, y + 2 + q * 0.2, z, x + 0.54 - q * 0.06, y + 2.02 + q * 0.2, z + 0.03, C(0x777b7a)); } else if (HK) { const c = C(of([0x5f7a82, 0x7a5a48, 0x6a6f6a])); B.shutter.box(x, y, z, x + 1.5, y + 1.9, z + 1.6, c); B.metal.box(x - 0.15, y + 1.9, z - 0.15, x + 1.7, y + 1.96, z + 1.8, C(0x6b4a3c)); } else B.metal.box(x, y + 0.1, z, x + 1.5, y + 1.1, z + 1.5, C(0x8f9698)); }
      if (w > 5) B.metal.box(x0 + 0.6, y + 0.12, z0 + d / 2, x1 - 0.6, y + 0.2, z0 + d / 2 + 0.08, C(0x8a5a40));
    }
  }
  // ---------- on the street ----------
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  function tube(bt, pts, r0, r1, k, col, flare = 1) { // smooth and tapering, through the points
    const n = pts.length - 1, w = pts[n].clone().sub(pts[0]), ref = Math.abs(w.z) > Math.abs(w.x) + Math.abs(w.y) ? V(1, 0, 0) : V(0, 0, 1), o = bt.p.length / 3, id = X.bid(); let s = 0;
    for (let i = 0; i <= n; i++) {
      const d = pts[Math.min(n, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize(), u = d.clone().cross(ref).normalize(), v = d.clone().cross(u), r = (r0 + (r1 - r0) * i / n) * (i ? 1 : flare); if (i) s += pts[i].distanceTo(pts[i - 1]);
      for (let j = 0; j <= k; j++) { const a = j / k * 6.2832, c = Math.cos(a), q = Math.sin(a), m = [u.x * c + v.x * q, u.y * c + v.y * q, u.z * c + v.z * q]; bt.p.push(pts[i].x + m[0] * r, pts[i].y + m[1] * r, pts[i].z + m[2] * r); bt.n.push(...m); bt.u.push(j / k * 0.5, s / 1.5); bt.c.push(...col); bt.b.push(id); }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const a = o + i * (k + 1) + j, d = a + k + 1; bt.i.push(a, a + 1, d + 1, a, d + 1, d); }
  }
  const card = (p, u, v, nor, cell, col) => { const h = 0.004, c = [cell % 2 / 2 + h, 0.5 - (cell >> 1) / 2 + h, cell % 2 / 2 + 0.5 - h, 1 - (cell >> 1) / 2 - h]; raw(X.B.leaf, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [p.x + u.x * a + v.x * b, p.y + u.y * a + v.y * b, p.z + u.z * a + v.z * b]), nor, c, col); };
  // A street tree: bent limbs and twigs, with what the autumn has left on them.
  function tree(x, z) {
    const B = X.B, bark = C(of([0x6b5a4a, 0x7a6a58, 0x584a3e]), 0.8 + Q() * 0.3), full = HK ? 0.9 : Q() < 0.28 ? 0 : 0.3 + Q() * 0.45, tint = of(HK ? [0x5f7f3a, 0x6f8a44, 0x4f7038] : [0xc98a30, 0xb0521f, 0xc2a240, 0x8a6430, 0x9a3a20]), tips = [];
    const limb = (p, d, len, r, dep) => {
      const n = dep > 1 ? 4 : dep + 2, pts = [p]; d = d.clone(); for (let i = 0; i < n; i++) { d.x += (Q() - 0.5) * 0.42; d.z += (Q() - 0.5) * 0.42; d.y += 0.08; d.normalize(); pts.push(pts[i].clone().addScaledVector(d, len / n)); }
      tube(B.wood, pts, r, r * (dep ? 0.55 : 0.3), [3, 4, 5, 7][dep], bark, dep > 2 ? 1.6 : 1); if (!dep) { tips.push(pts[1], pts[n]); return; }
      const m = dep > 2 ? 4 : dep + 1, a0 = Q() * 6.28; for (let i = 0; i <= m; i++) { // the last one carries on from the end
        const t = i === m ? 1 : (dep > 2 ? 0.55 : 0.35) + 0.6 * i / m, k = Math.min(n - 1, Math.floor(t * n)), q = pts[k].clone().lerp(pts[k + 1], t * n - k), a = a0 + i * 2.4, s = i === m ? 0.25 : 0.75 + Q() * 0.4;
        limb(q, d.clone().multiplyScalar(Math.cos(s)).add(V(Math.cos(a), 0.15, Math.sin(a)).multiplyScalar(Math.sin(s))).normalize(), len * 0.58 * (0.8 + Q() * 0.4), r * (1 - 0.45 * t) * 0.64, dep - 1);
      }
    };
    limb(V(x, -0.05, z), V((Q() - 0.5) * 0.2, 1, (Q() - 0.5) * 0.2), 2.6, 0.17, 3);
    const lay = (cell, p, s, nor) => { const a = Q() * 6.28, b = nor[1] > 0.99 ? Math.PI / 2 : 0.3 + Q() * 1.2, c = C(tint, 0.7 + Q() * 0.5), u = V(Math.cos(a), 0, Math.sin(a)), v = V(-Math.sin(a) * Math.sin(b), Math.cos(b), Math.cos(a) * Math.sin(b)); card(p, u.multiplyScalar(s), v.multiplyScalar(s), nor, cell, c); };
    for (const p of tips) if (Q() < full) lay(HK ? 2 : Q() < 0.5 ? 0 : 1, p, 0.3 + Q() * 0.24, V(p.x - x, p.y - 3, p.z - z).normalize().add(V(0, 0.4, 0)).normalize().toArray());
    if (full) for (let i = 0; i < (HK ? 2 : 6); i++) { const a = Q() * 6.28, r = 0.5 + Q() * 2; lay(3, V(x + Math.cos(a) * r, 0.014 + i * 0.002, z + Math.sin(a) * r), 0.6 + Q() * 0.5, [0, 1, 0]); }
  }
  // Points f(u, v) with u and v from 0 to 1; the sheet faces the way `out` points.
  function cloth(bt, nu, nv, f, out, w, h, col) {
    const id = X.bid(), e = 1e-3, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const c = col(i, j), o = bt.p.length / 3, P = []; for (const [a, b] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]) { const u = a / nu, v = b / nv, p = f(u, v); let n = cross(sub(f(u + e, v), p), sub(f(u, v + e), p)); const l = Math.hypot(...n) * (dot(n, out) < 0 ? -1 : 1) || 1; P.push(p); bt.p.push(...p); bt.n.push(n[0] / l, n[1] / l, n[2] / l); bt.u.push(u * w / 1.7, v * h / 1.7); bt.c.push(...c); bt.b.push(id); }
      if (dot(cross(sub(P[1], P[0]), sub(P[2], P[0])), out) > 0) bt.i.push(o, o + 1, o + 2, o, o + 2, o + 3); else bt.i.push(o, o + 2, o + 1, o, o + 3, o + 2);
    }
  }
  const WEAR = [0x2f3a4e, 0xd2cdc0, 0x7d2f33, 0x3a3a3c, 0x8a8f94, 0xb98f3e, 0x4f6a52, 0xb06a78, 0x5a6f93, 0x9a5a34];
  // Street market: a sagging tarpaulin, clothes on a rail and goods laid out on the table.
  function stall(x, z, alongZ) {
    const B = X.B, at = (p, y, q) => alongZ ? [x + q, y, z + p] : [x + p, y, z + q], dir = (p, y, q) => alongZ ? [q, y, p] : [p, y, q], bx = (bt, p, y0, q, P, y1, Z, c) => alongZ ? bt.box(x + q, y0, z + p, x + Z, y1, z + P, c) : bt.box(x + p, y0, z + q, x + P, y1, z + Z, c);
    const j = Q(), k0 = Q() * 6, k1 = Q() * 6, cl = of([0x9a3a34, 0x2f5f8a, 0x3a7a56, 0x3a7a56, 0xa88436, 0x8f9692]), set = j < 0.5 ? [cl] : j < 0.75 ? [cl, 0xd2ccbe] : [0xb23a32, 0xd8d4c8, 0x35588c, 0xd8d4c8], n = 14, col = i => C(set[i % set.length], 0.78 + hash(i, n, Math.floor(k0 * 99)) * 0.12);
    const top = (p, q) => 2.17 + 0.15 * (1 - (q / 1.02) ** 2) - 0.09 * (1 - (p / 1.32) ** 2) * (q / 1.02) ** 2 + 0.016 * Math.sin(p * 7 + k0) * Math.sin(q * 6 + k1);
    cloth(B.prop, n, 6, (u, v) => { const p = (u - 0.5) * 2.64, q = (v - 0.5) * 2.04; return at(p, top(p, q), q); }, [0, 1, 0], 2.64, 2.04, col);
    for (const s of [-1, 1]) { cloth(B.prop, n, 1, (u, v) => { const p = (u - 0.5) * 2.64; return at(p, top(p, 1.02) - v * (0.2 + 0.035 * Math.sin(p * 9 + k1 * s)), s * (1.02 + 0.03 * v)); }, dir(0, 0, s), 2.64, 0.2, col); cloth(B.prop, 6, 1, (u, v) => { const q = (u - 0.5) * 2.04; return at(s * (1.32 + 0.03 * v), top(1.32, q) - v * (0.2 + 0.03 * Math.sin(q * 9 + k0)), q); }, dir(s, 0, 0), 2.04, 0.2, () => col(s > 0 ? n - 1 : 0));
      const dim = i => col(i).map(v => v * 0.45); cloth(B.prop, n, 1, (u, v) => { const p = (u - 0.5) * 2.62; return at(p, top(p, 1.02) - 0.01 - v * 0.17, s * 1); }, dir(0, 0, -s), 2.64, 0.2, dim); cloth(B.prop, 1, 1, (u, v) => { const q = (u - 0.5) * 2; return at(s * 1.3, top(1.32, q) - 0.01 - v * 0.17, q); }, dir(-s, 0, 0), 2, 0.2, () => dim(s > 0 ? n - 1 : 0)); } // the inside of the hem
    const skirt = C(of([0x3a4048, 0x4a4038, 0x5a2f30, 0x2f4a44]), 0.9); for (const s of [-1, 1]) { cloth(B.prop, 10, 1, (u, v) => { const p = (u - 0.5) * 2.2; return at(p, 0.64 - v * 0.54, s * (0.71 + 0.02 * v * Math.sin(p * 16 + k0))); }, dir(0, 0, s), 2.2, 0.54, () => skirt); cloth(B.prop, 5, 1, (u, v) => { const q = (u - 0.5) * 1.42; return at(s * (1.11 + 0.02 * v * Math.sin(q * 16 + k1)), 0.64 - v * 0.54, q); }, dir(s, 0, 0), 1.42, 0.54, () => skirt); }
    bx(B.wood, -1.09, 0.3, -0.69, 1.09, 0.38, 0.69, C(0x4a3828)); const kind = Q(); for (let i = 0; i < 7; i++) for (let k = 0; k < 4; k++) { if (Q() < 0.12) continue; const p = -1.02 + i * 0.3 + Q() * 0.03, q = -0.62 + k * 0.32 + Q() * 0.03; let y = 0.7;
      if (kind < 0.5) for (let m = 1 + Math.floor(Q() * 4); m--;) { const h = 0.03 + Q() * 0.03, d = Q() * 0.02; bx(B.prop, p + d, y, q + d, p + 0.23 + d, y + h, q + 0.27, C(of(WEAR), 0.95)); y += h; } // folded
      else if (kind < 0.8) { const h = 0.14 + Q() * 0.12, c = C(of([0x3a2a20, 0x1f2022, 0x8a5a34, 0x6a2428, 0x2f3a52, 0xa08a6a])); bx(B.prop, p, y, q, p + 0.22, y + h, q + 0.13, c); bx(B.prop, p + 0.07, y + h, q + 0.05, p + 0.15, y + h + 0.05, q + 0.07, c); } // bags
      else for (const [a, b] of [[0, 0], [0.13, 0], [0, 0.15], [0.13, 0.15]]) { const c = C(of([0xb0aca0, 0x3a6a9a, 0xb04a3a, 0xc0a040, 0x4a8a6a, 0x28292c, 0x8a5a9a]), 0.8); bx(B.prop, p + a, y, q + b, p + a + 0.11, y + 0.03 + Q() * 0.05, q + b + 0.13, c); } } // small boxes
    if (Q() < 0.65) { const s = Q() < 0.5 ? -1 : 1, q = s * 0.78; bx(B.metal, -1.1, 1.98, q - 0.012, 1.1, 2, q + 0.012, C(0x8a8f90)); for (let p = -0.95; p < 0.95; p += 0.34 + Q() * 0.08) { if (Q() < 0.15) continue; const c = C(of(WEAR)), h = 0.5 + Q() * 0.16, y = 1.94, pr = Q() < 0.4 ? C(of(WEAR)) : null;
      for (const f of [-1, 1]) { const g = (a, b, d, e, y0, y1, o, k) => cloth(B.prop, 1, 1, (u, v) => { const l = a + (d - a) * v, r = b + (e - b) * v; return at(p + l + (r - l) * u, y1 + (y0 - y1) * v, q + f * o); }, dir(0, 0, f), 0.4, h, () => k); g(-0.13, 0.13, -0.15, 0.15, y - h, y, 0.012, c); g(-0.13, -0.05, -0.25, -0.15, y - 0.2, y, 0.01, c); g(0.05, 0.13, 0.15, 0.25, y - 0.2, y, 0.01, c); if (pr && f === s) g(-0.08, 0.08, -0.08, 0.08, y - 0.32, y - 0.14, 0.016, pr); } } }
  }
  return { window: window_, wall, shops, awning, canopy, roof, slab, sunStop, tree, stall, Q };
}
