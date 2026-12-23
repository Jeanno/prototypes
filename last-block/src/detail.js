// What makes a wall look like a building: window frames, sills, hoods, cages, bays, balconies, shopfronts, cornices, pipes, dirt.
// Only drawn geometry; world.js owns the walls, openings and colliders. Everything goes through its batches, so the cutaway works.
import * as THREE from 'three';
import { hash, PANE, DECAL, cellUv, paneAtlas, decalAtlas, leafAtlas, boardAtlas, paintAtlas } from './tex.js';

// ---------- glass and dirt ----------
const also = (m, key, f) => { const g = m.onBeforeCompile, k = m.customProgramCacheKey(); m.onBeforeCompile = s => { g(s); f(s); }; m.customProgramCacheKey = () => k + key; return m; };
// Seen from above, a window would only mirror dark ground, so its reflection is turned up to the skyline. k: how much stronger, less so edge-on.
const SHEEN = k => `#include <lights_fragment_maps>
  #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
  { vec3 rv = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix); rv.y = abs(rv.y) * .4; radiance = textureCubeUV(envMap, normalize(rv), .1).rgb * envMapIntensity * mix(.5, ${k}, smoothstep(0., .5, abs(dot(geometryNormal, geometryViewDir)))); }
  #endif`;
export function cityMaterials(patch, HK) {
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
  const decal = also(patch(new THREE.MeshStandardMaterial({ map: decalAtlas(HK), vertexColors: true, roughness: 0.95, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide, forceSinglePass: true }), { solid: false }), 'decal', s => {
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'vec2 dc = floor(vMapUv * 4.); if (!gl_FrontFacing && !(dc.x == 2. && dc.y < 2.)) discard; // only bars and mesh have a back\n#include <map_fragment>');
  });
  const glass = also(patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.36, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }), { solid: false, window: true }), 'glass', s => {
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', SHEEN('1.8')).replace('vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;', 'vec3 outgoingLight = totalDiffuse * diffuseColor.a + totalSpecular;').replace('#include <premultiplied_alpha_fragment>', '');
  });
  // Leaves are cards shaded as one round crown, so both sides use the normal they were given.
  const leaf = also(patch(new THREE.MeshStandardMaterial({ map: leafAtlas(), vertexColors: true, roughness: 0.75, alphaTest: 0.4, side: THREE.DoubleSide }), { solid: false }), 'leaf', s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = nonPerturbedNormal = normalize(vNormal);') });
  // Printed signs; vertex red is how clean the board is, green how bright its tubes still are.
  const board = also(patch(new THREE.MeshStandardMaterial({ map: boardAtlas(HK), vertexColors: true, roughness: 0.45 }), { solid: false }), 'board', s => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'vec3 tube = diffuseColor.rgb * vColor.g; diffuseColor.rgb *= vColor.r;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += tube;'); });
  const paint = patch(new THREE.MeshStandardMaterial({ map: paintAtlas(HK), vertexColors: true, roughness: 0.75, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { solid: false });
  return { pane, decal, glass, leaf, board, paint };
}

let n = 1; const Q = () => hash(n++, 29, 11), of = a => a[Math.floor(Q() * a.length)]; // own sequence, so the look never changes the layout
const WARM = [0xffb45e, 0xffc983, 0xffd9a0, 0xffa24a], COOL = [0xb4dcff, 0xd8ecff];
// What kind of building it is. main: the part that stands on the ground, not a tower on top of it.
export function lookOf(b, HK, main = true) {
  if (!main) return HK ? 'bay' : 'tower'; if (b.look) return b.look; const k = hash(b.id, 3, 71);
  return b.look = HK ? b.l > 9 ? k < 0.5 ? 'bay' : 'flat' : k < 0.66 ? 'tong' : k < 0.86 ? 'flat' : 'bay'
    : b.station ? 'station' : b.kind === 'mall' ? 'mall' : b.l >= 18 ? 'tower' : b.towers.length ? 'podium' : b.l < 3 ? 'strip' : b.kind === 'home' ? 'walkup' : 'office';
}

export function detailer(X) { // X: helpers and constants from world.js; X.B is the batch set of the current chunk
  const { HK, H, C, put, outQ, topQ, sideQ, sideBox, along, M4, cyl } = X, flip = r => r.s === 'n' || r.s === 'e', plus = r => r.s === 's' || r.s === 'e';
  // ---------- colours and cladding that place the city; storeys and openings stay as plan() settled them ----------
  function style(b) {
    const s = b.style, look = lookOf(b, HK), k = i => hash(b.id, i, 73), p = (i, ...l) => l[Math.floor(k(i) * l.length)], white = 0xeceae4;
    if (HK) {
      s.mat = k(1) < (look === 'tong' ? 0.45 : 0.75) ? 'mosaic' : 'plaster'; s.trim = p(3, 0x9a9484, 0xaaa595, 0x868c86); s.ac = 0.72;
      s.col = s.mat === 'mosaic' ? p(2, 0x9fd0bb, 0xe3aca4, 0x9cc4dc, 0xe6d28e, 0x7fc4bc, 0xe2d9c0, 0xd0a893, 0xb4cb98) : p(2, 0xcfc0a0, 0xb3c4b2, 0xd6a698, 0xa5bac6, 0xdccb98, 0xc4bcaa, 0xc9b1b5);
    } else if (look === 'tower') Object.assign(s, { mat: 'plaster', col: white, base: p(2, 0x8d8478, 0x77706a, 0xa39a8c), trim: 0xf2f1ec });
    else if (look === 'podium') Object.assign(s, { mat: 'brick', col: p(2, 0xecdcc4, 0xe2c9ae), base: 0xd6c4ac, trim: 0xe4e0d6 });
    else if (look === 'walkup') Object.assign(s, { mat: 'plaster', col: p(2, 0xdccfae, 0xd8b4a2, 0xb7cbb6, 0xaebfca, 0xd2bd92, 0xd9d4c6), trim: p(3, 0xe6e2d8, 0x6d5442), panel: p(4, 0x7a5c44, 0x8f7356, 0x5f6a5c), rail: p(5, 'panel', 'bars', 'panel'), roof: k(6) < 0.6 });
    else if (look === 'strip') Object.assign(s, { mat: k(1) < 0.7 ? 'plaster' : 'brick', col: k(1) < 0.7 ? p(2, 0xd8cdb6, 0xc7b8a2, 0xbfc3bd, 0xcdb091) : p(2, 0xe8d6bc, 0xdcb8a0), trim: p(3, 0x3f6a72, 0x8a4438, 0x4e5a62, 0x6d5a3c) });
    else if (look === 'office') Object.assign(s, { mat: 'concrete', col: p(2, 0xd2c8b4, 0xc4c2b8), trim: 0xb5ad9c });
    else s.ac = 0;
    if (!HK && b.towers.length) s.up = { ...s, mat: 'plaster', col: white, base: white, trim: 0xf2f1ec, p: 5, sill: 0.3 };
  }
  const SASH = { tower: [0xc4c9c8, 0x3a4246], podium: [0xd8d8d2, 0x3d4246], walkup: [0xe9e7e0], strip: [0xa4a7a5, 0xd8d6cf], office: [0x43382f], mall: [0x2b2f33, 0xb8b9b4], station: [0xb8bcbc], hk: [0x8f9694, 0x4f7a6a, 0xb9b8b0, 0x5f8a9a, 0x5a4a3e] };
  const at3 = (r, a, y, o) => r.s === 's' ? [a, y, r.c + o] : r.s === 'n' ? [a, y, r.c - o] : r.s === 'e' ? [r.c + o, y, a] : [r.c - o, y, a], N3 = { s: [0, 0, 1], n: [0, 0, -1], e: [1, 0, 0], w: [-1, 0, 0] };
  function raw(bt, pts, nor, uv, col) { // quad with its own uv: [u0, v0, u1, v1]
    const o = bt.p.length / 3, k = [[0, 1], [2, 1], [2, 3], [0, 3]], f = X.bid(); pts.forEach((p, i) => { bt.p.push(...p); bt.n.push(...nor); bt.u.push(uv[k[i][0]], uv[k[i][1]]); bt.c.push(...col); bt.b.push(f); }); bt.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const face = (bt, r, a0, a1, o, y0, y1, uv, col, tilt = 0) => { const [p, q] = flip(r) ? [a1, a0] : [a0, a1], m = N3[r.s].slice(); if (tilt) { m[1] += (Q() - 0.5) * tilt; m[along(r) ? 0 : 2] += (Q() - 0.5) * tilt; } raw(bt, [at3(r, p, y0, o), at3(r, q, y0, o), at3(r, q, y1, o), at3(r, p, y1, o)], m, uv, col); };
  const cheek = (bt, r, a, dir, o0, o1, y0, y1, uv, col) => { const [p, q] = (dir > 0) === flip(r) ? [o0, o1] : [o1, o0], m = along(r) ? [dir, 0, 0] : [0, 0, dir]; raw(bt, [at3(r, a, y0, p), at3(r, a, y0, q), at3(r, a, y1, q), at3(r, a, y1, p)], m, uv, col); };
  const under = (bt, r, a0, a1, o0, o1, y, col) => { const q = sideBox(r, a0, a1, o0, o1); bt.quad([q[0], y, q[1]], [q[2], y, q[1]], [q[2], y, q[3]], [q[0], y, q[3]], 0, -1, 0, col, 1); };
  // A block standing out from the wall; its back is never drawn.
  const slab = (bt, r, a0, a1, o, y0, y1, col, low = true) => { outQ(bt, r, a0, a1, o, y0, y1, col); topQ(bt, sideBox(r, a0, a1, 0, o), y1, col); if (low) under(bt, r, a0, a1, 0, o, y0, col); sideQ(bt, r, a0, -1, 0, o, y0, y1, col); sideQ(bt, r, a1, 1, 0, o, y0, y1, col); };
  // A sheet sloping down and outwards from the wall, with a turned-down edge.
  const slope = (bt, r, a0, a1, o0, y1, o1, y0, col, lip = 0.06) => { const l = Math.hypot(o1 - o0, y1 - y0), m = N3[r.s].map(v => v * (y1 - y0) / l); m[1] = (o1 - o0) / l; const [p, q] = flip(r) ? [a1, a0] : [a0, a1]; raw(bt, [at3(r, p, y0, o1), at3(r, q, y0, o1), at3(r, q, y1, o0), at3(r, p, y1, o0)], m, [p / 2, 0, q / 2, l / 2], col); outQ(bt, r, a0, a1, o1, y0 - lip, y0, col.map(v => v * 0.8)); };
  const pane = (r, a0, a1, o, y0, y1, kind, light) => face(X.B.pane, r, a0, a1, o, y0, y1, cellUv(typeof kind === 'number' ? kind : of(PANE[kind])), light, 0.05);
  const sticker = (r, a0, a1, y0, y1, cell, m = 1, o = 0.012) => { let uv = cellUv(cell); if (cell < 4 && Q() < 0.5) uv = [uv[2], uv[1], uv[0], uv[3]]; face(X.B.decal, r, a0, a1, o, y0, y1, uv, [m, m, m]); };
  const lightOf = p => Q() < p ? C(Q() < 0.8 ? of(WARM) : of(COOL), 0.25 + Q() ** 2 * 1.15) : [0, 0, 0];
  const bars = (r, a0, a1, o, y0, y1, w, uv = cellUv(DECAL.bars), k = [0.5, 0.52, 0.52]) => { face(X.B.decal, r, a0, a1, o, y0, y1, uv, k); cheek(X.B.decal, r, a0, -1, o - w, o, y0, y1, uv, k); cheek(X.B.decal, r, a1, 1, o - w, o, y0, y1, uv, k); };
  const rail = (r, a0, a1, o, y, h, col) => { const B = X.B; outQ(B.metal, r, a0, a1, o, y + h - 0.05, y + h, col); topQ(B.metal, sideBox(r, a0, a1, o - 0.05, o), y + h, col); };
  // Does the front turn an outward corner at this end, with open air on the other side too?
  const turns = (r, runs, end) => runs.some(q => !q.nb && q.s === (along(r) ? end ? 'e' : 'w' : end ? 's' : 'n') && q.c === (end ? r.a1 : r.a0) && (plus(r) ? q.a1 : q.a0) === r.c);
  // The wall line of the upper storeys where they stand out over the pavement (r.out metres); round a corner both sides meet.
  function upper(r, runs) { if (!r.out) return r; const x = end => turns(r, runs.filter(q => q.out), end) ? r.out : 0; return { ...r, c: r.c + (plus(r) ? r.out : -r.out), a0: r.a0 - x(0), a1: r.a1 + x(1) }; }
  function jut(bt, r, U, top, col, tr) { // closes the gap between the two wall lines
    topQ(X.B.concrete, sideBox(r, U.a0, U.a1, 0, r.out), top * H, tr); if (U.a0 === r.a0) sideQ(bt, r, r.a0, -1, 0, r.out, H, top * H, col); if (U.a1 === r.a1) sideQ(bt, r, r.a1, 1, 0, r.out, H, top * H, col); slab(X.B.concrete, U, U.a0, U.a1, 0.05, H - 0.02, H + 0.2, tr);
  }
  // Where upright signs hang: on the solid piers of a front, about one every 8 m.
  const wrapped = (b, r, top) => HK && !r.nb && r.a1 - r.a0 > 5 && top > 3 && hash(b.id, r.c, 77) < 0.2; // covered in bamboo
  function hang(b, r, p, door, top) { const o = []; if (wrapped(b, r, top)) return o; for (let a = r.a0 + 0.5, last = -9; a < r.a1 - 0.4; a += p) if (a - last > 5 && !door(a - 0.6, a + 0.6) && Q() < 0.55) { o.push(a); last = a; } return o; }

  function frame(r, a, e, y0, y1, col, split, trans, o = -0.12) { // casing, uprights and a transom standing in front of the glass
    const B = X.B, w = 0.055, bt = B.prop; outQ(bt, r, a, a + w, o, y0, y1, col); outQ(bt, r, e - w, e, o, y0, y1, col); outQ(bt, r, a, e, o, y1 - w, y1, col); outQ(bt, r, a, e, o, y0, y0 + w, col); topQ(bt, sideBox(r, a, e, -0.2, o), y0 + w, col);
    for (let k = 1; k < split; k++) { const m = a + (e - a) * k / split; outQ(bt, r, m - w / 2, m + w / 2, o, y0, y1, col); } if (trans) outQ(bt, r, a, e, o + 0.002, y0 + (y1 - y0) * trans, y0 + (y1 - y0) * trans + 0.045, col);
  }
  function boards(r, a, e, y0, y1) { for (let k = 0, m = 2 + Math.floor(Q() * 3); k < m; k++) { const y = y0 + (k + 0.5) * (y1 - y0) / m + (Q() - 0.5) * 0.12, w = e - a + 0.25, q = at3(r, (a + e) / 2, y, 0.04); X.B.wood.geo(X.box(w, 0.2, 0.045), M4(...q, 0, along(r) ? 0 : Math.PI / 2, (Q() - 0.5) * 0.2), C(of([0x9a7a54, 0x7d6143, 0xa88a62]), 0.8 + Q() * 0.3)); } }
  function cooler(r, a, y) { // air conditioner on brackets
    const B = X.B, c = C(0xb9b8ae, 0.65 + Q() * 0.35), w = 0.78; slab(B.metal, r, a, a + w, 0.44, y, y + 0.5, c, false); face(B.decal, r, a + 0.02, a + w - 0.02, 0.452, y + 0.02, y + 0.48, cellUv(DECAL.ac), [0.8, 0.8, 0.8]); for (const k of [0.08, w - 0.12]) slab(B.metal, r, a + k, a + k + 0.04, 0.46, y - 0.06, y, C(0x55504a), false); if (Q() < 0.8) sticker(r, a - 0.2, a + w + 0.2, y - 1.5, y, 1);
  }
  function plant(r, a, o, y) { const B = X.B, s = 0.12 + Q() * 0.06, c = C(of([0x5f7f3a, 0x55753c, 0x7a8a48]), 0.8 + Q() * 0.4), [x, , z] = at3(r, a, 0, o); put(B.prop, [x - s, z - s, x + s, z + s], y, y + 0.26, C(of([0x9a5a3c, 0xd8d4c8, 0x4a4d4c]))); for (let i = 0; i < 3; i++) { const t = i * 1.05 + Q(), w = 0.26 + Q() * 0.12; card(V(x, y + 0.26 + w * 0.7, z), V(Math.cos(t) * w, 0, Math.sin(t) * w), V(0, w, 0), [Math.sin(t) * 0.5, 0.8, Math.cos(t) * 0.5], 2, c); } }
  function cage(r, a, e, y0, y1) { // window cage with things kept in it
    const B = X.B, o = 0.5, m = C(of([0x6d6a62, 0x8d9a96, 0x7a5a48])); bars(r, a - 0.05, e + 0.05, o, y0 - 0.12, y1, o); slab(B.metal, r, a - 0.05, e + 0.05, o, y0 - 0.16, y0 - 0.12, m, false); slope(B.shutter, r, a - 0.12, e + 0.12, 0, y1 + 0.16, o + 0.14, y1 + 0.02, C(of([0x9fb0a8, 0xa9a598, 0x8a6a54, 0x7fa0a8])));
    for (let k = a + 0.08; k < e - 0.3; k += 0.4) { const v = Q(); if (v < 0.3) plant(r, k + 0.15, 0.28, y0 - 0.12); else if (v < 0.62) put(B.prop, sideBox(r, k, k + 0.22 + Q() * 0.12, 0.12, 0.4), y0 - 0.12, y0 + 0.04 + Q() * 0.3, C(of([0xd8d4c8, 0x9a5a3c, 0x4a6a86, 0xb8b2a0, 0x8a3a34]))); }
  }
  // Shirts, trousers and sheets on a line in front of the windows.
  const trap = (r, m, w0, w1, x, o, y0, y1, col) => { const P = [[m + x - w0, y0], [m + x + w0, y0], [m + x + w1, y1], [m + x - w1, y1]].map(([a, y]) => at3(r, a, y, o)), n = N3[r.s].slice(); n[1] = 0.25; raw(X.B.prop, flip(r) ? [P[1], P[0], P[3], P[2]] : P, n, [0.1, 0, 0.4, 0.4], col); };
  function washing(r, a, e, y, o0 = 0.5) {
    const B = X.B, m = C(0x9a9f9f); for (const k of [a + 0.05, e - 0.08]) slab(B.metal, r, k, k + 0.03, o0 + 0.45, y, y + 0.03, m, false);
    for (const o of [o0, o0 + 0.4]) { put(B.metal, sideBox(r, a, e, o, o + 0.025), y, y + 0.025, m); for (let k = a + 0.24; k < e - 0.2; k += 0.4 + Q() * 0.12) { const j = Q(), c = C(of(WEAR), 0.9 + Q() * 0.3), q = o + 0.03; if (j < 0.18) continue;
      if (j < 0.62) { trap(r, k, 0.15, 0.13, 0, q, y - 0.55 - Q() * 0.12, y, c); for (const s of [-1, 1]) trap(r, k, 0.05, 0.045, s * (0.19 + Q() * 0.02), q - 0.004, y - 0.24, y - 0.01, c); } else if (j < 0.82) for (const s of [-1, 1]) trap(r, k, 0.055, 0.075, s * 0.075, q, y - 0.8, y, c); else trap(r, k, 0.19, 0.19, 0, q, y - 0.6 - Q() * 0.3, y, c); } }
  }
  function bay(r, a, e, y, out, col, tr, o, sash) { // closed bay or built-in balcony, one storey of a stack
    const B = X.B, y0 = y + 0.95, y1 = y + 2.62, dim = col.map(v => v * 0.86); outQ(out, r, a, e, o, y, y0, col); sideQ(out, r, a, -1, 0, o, y, y0, dim); sideQ(out, r, e, 1, 0, o, y, y0, dim); outQ(out, r, a, e, o, y1, y + H, col); sideQ(out, r, a, -1, 0, o, y1, y + H, dim); sideQ(out, r, e, 1, 0, o, y1, y + H, dim);
    slab(B.concrete, r, a - 0.05, e + 0.05, o + 0.06, y - 0.1, y + 0.04, tr); slab(B.concrete, r, a - 0.03, e + 0.03, o + 0.07, y0 - 0.06, y0, tr); topQ(B.concrete, sideBox(r, a, e, 0, o - 0.1), y0, tr); topQ(B.concrete, sideBox(r, a, e, 0, o), y + H, tr);
    const l = lightOf(0.3), kind = l[0] ? of(['curtain', 'blind', 'room']) : Q() < 0.14 ? 'broken' : of(['curtain', 'dark', 'dark', 'blind', 'frost']); pane(r, a, e, o - 0.1, y0, y1, kind, l); for (const d of [-1, 1]) cheek(B.pane, r, d < 0 ? a + 0.06 : e - 0.06, d, 0, o - 0.1, y0, y1, cellUv(PANE.dark[0]), l.map(v => v * 0.6));
    frame(r, a, e, y0, y1, sash, 4, 0.7, o - 0.03); for (const d of [-1, 1]) for (const q of [0, o - 0.09]) sideQ(B.prop, r, d < 0 ? a : e, d, q, q + 0.06, y0, y1, sash); if (Q() < 0.3) sticker(r, a, e, y - 0.9, y0, of(DECAL.drip), 1, o + 0.012);
  }
  function balcony(r, a, e, y, o, tr, guard = 'bars') {
    const B = X.B, glass = guard === 'glass', m = C(glass ? 0xc9cecd : 0x4a4d4c), t = y + 1.05; slab(B.plaster, r, a, e, o, y - 0.16, y + 0.03, tr, false);
    if (guard === 'panel') { for (const q of [sideBox(r, a, e, o - 0.05, o), sideBox(r, a, a + 0.05, 0, o - 0.05), sideBox(r, e - 0.05, e, 0, o - 0.05)]) put(tr[0] > 0.5 ? B.plaster : B.wood, q, y + 0.1, t, tr); put(B.prop, sideBox(r, a - 0.02, e + 0.02, o - 0.07, o + 0.02), t, t + 0.05, tr); }
    else { if (glass) { const u = cellUv(PANE.frost[0]); face(B.glass, r, a, e, o - 0.04, y + 0.08, t, u, [0.15, 0.27, 0.29]); for (const d of [-1, 1]) cheek(B.glass, r, d < 0 ? a + 0.04 : e - 0.04, d, 0, o - 0.04, y + 0.08, t, u, [0.12, 0.22, 0.24]); } else bars(r, a + 0.03, e - 0.03, o - 0.03, y + 0.02, t, o - 0.03); rail(r, a, e, o, y, 1.08, m); for (const d of [0, 1]) put(B.metal, sideBox(r, d ? e - 0.05 : a, d ? e : a + 0.05, 0, o), t - 0.02, t + 0.03, m); if (glass) for (let k = a; k < e + 0.1; k += (e - a) / Math.max(1, Math.round((e - a) / 1.3))) put(B.metal, sideBox(r, Math.min(k, e - 0.05), Math.min(k, e - 0.05) + 0.05, o - 0.05, o), y, t, m); }
    for (let k = a + 0.3; k < e - 0.3; k += 0.55) { const v = Q(); if (v < 0.16) plant(r, k, o - 0.3, y + 0.03); else if (v < 0.3) put(B.prop, sideBox(r, k - 0.2, k + 0.2, 0.15, 0.6), y + 0.03, y + 0.4 + Q() * 0.5, C(of([0x7a5a42, 0x5a6a72, 0x9a9488, 0x8a3a34]))); }
  }

  // One opening. L0 windows of a shop are the shopfront; `open` ones can be seen and shot through.
  function window_(b, r, a, e, y, L, sill, head, o) { // o: look, st, i (cells from the end of the run), shop, open, rich, out, col, top, floors, sign, bay
    const B = X.B, { look = lookOf(b, HK), st = b.style } = o, y0 = y + sill, y1 = y + head, tr = C(st.trim), sash = st.sash ??= C(of(SASH[HK ? 'hk' : look])), far = !o.rich;
    if (o.shop) return shopfront(b, r, a, e, y, y0, y1, sash, tr, o);
    if (HK && L && !far && o.bay && look === 'bay') return bay(r, a - 0.18, e + 0.18, y, o.out, o.col, tr, 0.55, sash);
    const tower = look === 'tower', g = tower ? 0.1 : look === 'walkup' || look === 'strip' ? 0.13 : 0.19, lit = lightOf(tower || look === 'office' ? 0.24 : 0.3), on = lit[0] > 0, dead = !on && Q() < (tower ? 0.05 : 0.13), kind = dead ? 'broken' : b.kind === 'office' || look === 'mall' || look === 'station' ? on ? 'office' : of(['blind', 'dark', 'office']) : on ? of(['curtain', 'curtain', 'blind', 'room']) : of(['curtain', 'dark', 'dark', 'blind', L ? 'dark' : 'paper']);
    pane(r, a, e, -g, y0, y1, kind, on || !tower ? lit : [0.015, 0.035, 0.04]); if (far && L > 7 && !tower) { outQ(B.prop, r, (a + e) / 2 - 0.03, (a + e) / 2 + 0.03, -0.12, y0, y1, sash); topQ(B.concrete, sideBox(r, a, e, -g, 0), y0, tr); return; }
    frame(r, a, e, y0, y1, sash, HK ? 3 : 2, tower ? (L && hash(o.i, r.c, 5) < 0.5 ? 0.27 : 0) : look === 'office' ? 0.72 : HK ? 0.68 : 0, 0.07 - g); if (look === 'station') return topQ(B.concrete, sideBox(r, a, e, -g, 0), y0, tr);
    if (tower) { // window wall: glass from slab to slab, with solid panels above and below, and stacks of balconies
      const c = [0.05, 0.075, 0.08]; topQ(B.concrete, sideBox(r, a, e, -g, 0), y0, tr); if (y + H < o.top) { pane(r, a, e, 0.012, y1, y + H - 0.15, 'spandrel', c); pane(r, a, e, 0.012, y + H + 0.08, y + H + sill, 'spandrel', c); } if (L && o.bay && !far && L < 9 && o.i % st.p === 1) balcony(r, a - 0.2, o.pair ? e + 2.2 : e + 0.2, y, 1.4, tr, 'glass'); return;
    }
    if (look === 'walkup') { // stucco with white sliding windows, siding between the storeys and wide balconies
      const w = C(0xe9e6dc), s = 0.09; for (const [p, q, u, v] of [[a - s, a, y0 - s, y1 + s], [e, e + s, y0 - s, y1 + s], [a, e, y1, y1 + s], [a, e, y0 - s, y0]]) outQ(B.prop, r, p, q, 0.03, u, v, w); topQ(B.prop, sideBox(r, a, e, -g, 0.05), y0, w); topQ(B.prop, sideBox(r, a - s, e + s, 0, 0.03), y1 + s, w);
      if (far) return; if (L) outQ(B.wood, r, a - s, e + s, 0.022, y - H + head + s, y0 - s, C(st.panel)); if (L && o.bay) balcony(r, a - 0.5, e + 0.5, y, 1.3, C(st.trim), st.rail);
    } else if (look !== 'office') { slab(B.concrete, r, a - 0.08, e + 0.08, 0.1, y0 - 0.1, y0, tr); topQ(B.concrete, sideBox(r, a, e, -g, 0), y0, tr); } else topQ(B.metal, sideBox(r, a, e, -g, 0.012), y0, sash);
    if (far) return;
    if (look === 'podium') { slab(B.concrete, r, a - 0.14, e + 0.14, 0.05, y1, y1 + 0.24, tr); if (L && o.bay) balcony(r, a - 0.35, e + 0.35, y, 1.2, tr, 'glass'); }
    else if (HK && L) tenement(r, a, e, y, y0, y1, o, tr, st.ac); else if (L && Q() < st.ac) cooler(r, a + 0.6, y0);
    if (L < 2 && Q() < 0.14 || dead && Q() < 0.4) boards(r, a, e, y0, y1); if (Q() < (look === 'walkup' ? 0.2 : 0.5) && !o.sign) sticker(r, a - 0.25, e + 0.25, Math.max(y0 - 1.9, y - (L && !r.out ? 0.9 : 0)), y0 - 0.1, of(DECAL.drip), 0.9, 0.024);
  }
  // Everybody in an old tenement has caged, closed in or hung out their window in their own way. o.flat: a sign hangs here, keep it clear.
  function tenement(r, a, e, y, y0, y1, o, tr, ac) {
    const B = X.B, j = Q(), free = !o.flat && !o.sign; if (free && o.bay) { balcony(r, a - 0.35, e + 0.35, y, 0.8, tr, Q() < 0.7 ? 'bars' : 'panel'); if (Q() < 0.6) washing(r, a - 0.25, e + 0.25, y1 + 0.12, 0.3); return; }
    if (free && j < 0.34) cage(r, a, e, y0, y1);
    else if (free && j < 0.5) { // closed in with painted sheet metal
      const c = C(of([0xa6c0ae, 0xc6bb9c, 0xa3b8c6, 0xcfc0a8, 0xb58f80])), q = 0.34; slab(B.shutter, r, a - 0.14, e + 0.14, q, y0 - 0.85, y0, c, false); slab(B.shutter, r, a - 0.14, e + 0.14, q, y1 - 0.1, y1 + 0.24, c, false); for (const s of [a - 0.14, (a + e) / 2 - 0.04, e + 0.06]) put(B.prop, sideBox(r, s, s + 0.08, q - 0.06, q), y0, y1 - 0.1, c); face(B.glass, r, a - 0.1, e + 0.1, q - 0.04, y0, y1 - 0.1, [0, 0, 1, 1], [0.2, 0.25, 0.26]); sticker(r, a - 0.14, e + 0.14, y0 - 0.85, y0, 1, 1, q + 0.01);
    } else { if (o.flat || Q() < 0.4) slab(B.concrete, r, a - 0.15, e + 0.15, o.flat ? 0.1 : 0.42, y1 + 0.06, y1 + 0.14, tr, false); else slope(B.shutter, r, a - 0.16, e + 0.16, 0, y1 + 0.32, 0.6, y1 + 0.1, C(of([0x9fb0a8, 0xa9a598, 0x8a6a54, 0x6f9a92]))); if (free && j < 0.72) washing(r, a, e, y1 - 0.05, 0.45); }
    if (free && Q() < ac) cooler(r, Q() < 0.5 ? a - 0.35 : e - 0.45, y0 - (j < 0.5 ? 1.45 : 0.74));
  }
  const PAINT = [0x7a8a86, 0x8a3a32, 0x3f6a5a, 0x46607c, 0x9a958a, 0xa07a3a];
  function shopfront(b, r, a, e, y, y0, y1, sash, tr, o) {
    const B = X.B, j = Q(), col = C(of(PAINT)); outQ(B.mosaic, r, a, e, 0.006, y + 0.02, y0 - 0.05, C(of([0x9a8f80, 0x6f7f7c, 0xa8a296]))); slab(B.metal, r, a, e, 0.07, y0 - 0.05, y0, C(0x8a8d8b));
    const down = j < (HK ? 0.42 : 0.26) ? 1 : j < 0.6 ? 0.15 + Q() * 0.4 : 0, ys = y1 - (y1 - y0) * down;
    if (down < 1) { if (Q() < 0.45) { pane(r, a, e, -0.2, y0, y1, 'shop', lightOf(0.6)); } else { face(B.glass, r, a, e, -0.12, y0, y1, [0, 0, 1, 1], C(0x24303c, 0.35)); if (Q() < 0.4) face(B.pane, r, a, e, -0.2, y0, y0 + 0.75, cellUv(of(PANE.shop)), lightOf(0.3)); } frame(r, a, e, y0, y1, sash, Q() < 0.5 ? 2 : 1, 0, -0.08); }
    if (down) { outQ(B.shutter, r, a, e, -0.03, ys, y1, col); outQ(B.metal, r, a, e, -0.02, ys, ys + 0.07, col); if (down > 0.9) { if (Q() < (HK ? 0.25 : 0.4)) sticker(r, a + 0.05, e - 0.05, y0 + 0.3, Math.min(y1, y0 + 0.3 + (e - a) * 0.55), of(DECAL.tag), 0.9, -0.018); else for (let k = Math.floor(Q() * (HK ? 8 : 3)); k--;) { const w = 0.3 + Q() * 0.24, x = a + 0.05 + Q() * (e - a - w - 0.1), v = y0 + 0.35 + Q() * 0.95; sticker(r, x, x + w, v, Math.min(y1, v + w * 1.35), of(DECAL.poster), 0.95, -0.02 + k * 0.003); } } if (Q() < 0.7) sticker(r, a, e, ys, y1, of([1, 1, 2, 15]), 1, -0.024); }
    slab(B.metal, r, a - 0.05, e + 0.05, 0.1, y1, y1 + 0.2, C(0x6d706e)); if (Q() < 0.12) boards(r, a, e, y0, y1);
  }

  // Everything that belongs to a whole wall rather than one opening.
  const stop = { p: [], i: [] };
  // Sun that came in through a window must not leave through the far wall. Seen by the sun's shadow pass only: the torch still shines out.
  function sunStop() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(stop.p, 3)); g.setIndex(stop.i); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); m.material.shadowSide = THREE.FrontSide; m.castShadow = true;
    m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.onBeforeShadow = (R, o, c, s, G, d) => { d.colorWrite = d.depthWrite = !!s.isOrthographicCamera; }; return m;
  }
  function wall(b, r, { ...T }) { T.r ??= r; T.runs ??= b.runs; T.cap ??= T.top > 1 || !r.out; // T: look, st, r (the same run on the ground), runs, from, top, cap (it ends in the roof), out, col, tr, rich, main, hid, door
    const B = X.B, { look = lookOf(b, HK, T.main), st = b.style } = T, A = T.r.a0, E = T.r.a1, len = E - A, y0 = T.from * H, top = T.top * H, p = st.p, foot = T.main && !T.from, ground = foot && !r.nb, clear = Math.max(T.hid, T.from) * H, white = C(0xefeee8); if (foot && b.open) { const [p, q] = flip(r) ? [A, E] : [E, A], k = stop.p.length / 3; for (const [a, y] of [[p, 0], [q, 0], [q, b.floors * H], [p, b.floors * H]]) stop.p.push(...at3(T.r, a, y, -0.24)); stop.i.push(k, k + 1, k + 2, k, k + 2, k + 3); } if (top <= clear) return;
    const shut = Math.max(clear, T.main && b.open ? b.floors * H : 0); if (top > shut) outQ(B.prop, r, r.a0, r.a1, -0.215, shut, top, [0.01, 0.01, 0.012]); // stops the sun from shining through closed storeys
    if (look === 'station') return; // landmarks.js dresses it
    const line = (o, u, v, col, bt = B.concrete, low = false) => slab(bt, r, r.a0 - o, r.a1 + o, o, u, v, col, low);
    for (let L = T.from; L < T.top; L++) if (L >= T.hid) { // floor lines
      const y = L * H + H, last = L === T.top - 1; if (look === 'tower') { if (T.rich || L % 2) line(0.14, y - 0.17, y + 0.09, white, B.plaster); continue; } if (last || look === 'mall' || look === 'strip') continue;
      if (look === 'walkup') line(0.045, y - 0.3, y - 0.02, C(st.trim), st.trim > 0xd00000 ? B.plaster : B.wood); else if (look === 'podium') line(0.12, y - 0.26, y, T.tr);
      else if (look === 'office') line(0.07, y - 0.62, y + 0.8, T.col); else if (look === 'bay' ? L % 3 === 0 : true) { const o = L === 0 && T.main ? 0.16 : 0.07; line(o, y - 0.2, y - 0.04, T.tr); if (L === 0 && T.main) line(0.09, y - 0.34, y - 0.2, T.tr); }
    }
    if (!T.cap); else if (look === 'walkup' && st.roof) mansard(r, T.runs, top, C(0x6b5444), white);
    else if (look === 'strip') { line(0.12, top - 0.55, top + 0.05, T.tr, B.metal); line(0.16, top + 0.05, top + 0.12, T.tr, B.metal); }
    else { const o = look === 'tower' ? 0.35 : look === 'podium' || look === 'tong' ? 0.32 : look === 'walkup' ? 0.4 : 0.14; line(o, top - 0.2, top + 0.02, look === 'tower' ? white : T.tr); if (look === 'tong' || look === 'podium') line(o * 0.55, top - 0.4, top - 0.2, T.tr); if (look === 'tong' && T.rich) for (let k = r.a0 + 0.2; k < r.a1 - 0.2; k += 0.5) { outQ(B.concrete, r, k, k + 0.2, o * 0.8, top - 0.34, top - 0.2, T.tr); sideQ(B.concrete, r, k, -1, o * 0.5, o * 0.8, top - 0.34, top - 0.2, T.tr); sideQ(B.concrete, r, k + 0.2, 1, o * 0.5, o * 0.8, top - 0.34, top - 0.2, T.tr); } }
    const piers = [], piered = look === 'podium' || look === 'mall' || look === 'tong' && foot; for (let i = 0; i < len; i += p) piers.push(A + i); // solid cells between openings
    if (look === 'tower') { // white fins between the windows; neighbours join up and meet round the corners
      if ((len - 1) % p) piers.push(E - 1); for (const [u, v, o, c] of [[clear, Math.min(top, T.main ? H : clear), 0.09, C(st.base, 0.84)], [Math.max(clear, T.main ? H : 0), top, 0.19, white]]) if (v > u) { const l = []; for (const a of piers) if (u >= H || !T.main || !T.door(a, a + 1)) { const q = l[l.length - 1]; if (q && q[1] === a) q[1]++; else l.push([a, a + 1]); }
        for (const [s, e] of l) { const x = s > A ? s + 0.08 : turns(r, T.runs, 0) ? s - o : s, z = e < E ? e - 0.08 : turns(r, T.runs, 1) ? e + o : e; outQ(B.plaster, r, x, z, o, u, v, c); if (x >= s) sideQ(B.plaster, r, x, -1, 0, o, u, v, c); if (z <= e) sideQ(B.plaster, r, z, 1, 0, o, u, v, c); } } }
    else if (piered) for (const a of piers) if (!T.door(a, a + 1) && clear < top) { const c = T.col.map(v => v * 1.04), t = T.cap ? top - 0.16 : top; outQ(T.out, r, a + 0.14, a + 0.86, 0.09, clear, t, c); sideQ(T.out, r, a + 0.14, -1, 0, 0.09, clear, t, c); sideQ(T.out, r, a + 0.86, 1, 0, 0.09, clear, t, c); }
    else if (look === 'office') for (const a of piers) for (let L = Math.max(T.from, T.hid); L < T.top; L++) if (!T.door(a, a + 1) || L) outQ(B.metal, r, a, a + 1, 0.012, L * H + st.sill, L * H + 2.45, C(0x4a3f36, 0.8)); // dark panels join the windows into bands
    if (look !== 'tower' && look !== 'mall') for (const a of piers) if (Q() < (HK ? 0.6 : 0.16) && !T.door(a, a + 1)) { // drain pipes, within 0.1 m of the wall; next to a pilaster they stand in its corner
      const m = 1 + Math.floor(Q() * (HK ? piered ? 2 : 3 : 1)), c = C(of(HK ? [0xb4b0a4, 0x8a8f8c, 0x9a6a50] : [0xb9b4a8, 0x6a6d6c])), px = k => piered ? k ? a + 0.92 : a + 0.08 : a + 0.3 + k * 0.17; for (let k = 0; k < m; k++) { const rad = 0.032 + Q() * 0.014, q = at3(r, px(k), (clear + top) / 2, 0.052); B.metal.geo(cyl(rad, rad, top - clear, 6, true), M4(...q), c); for (let y = clear + 1.6; y < top; y += H) slab(B.metal, r, px(k) - 0.06, px(k) + 0.06, 0.1, y, y + 0.05, C(0x55524c)); }
      if (Q() < 0.6 && top - clear > 3) sticker(r, a - 0.1, a + 1.1, Math.max(clear, top - 4), top - 0.4, 1);
    }
    const lip = { walkup: 0.3, podium: 0.26, office: 0.62 }[look] ?? 0.2, crown = look === 'strip' ? 0.55 : look === 'tong' || look === 'podium' ? 0.4 : look === 'walkup' && st.roof ? 0.78 : 0.2, dirty = HK ? 0.75 : look === 'tower' ? 0 : look === 'walkup' ? 0.35 : 0.6; for (let a = A; a < E; a += 3) { const e = Math.min(E, a + 3); if (e - a < 0.9) break; if (foot && !T.hid) sticker(r, a, e, 0, 1.25, DECAL.base[0], 1, 0.007); if (T.cap && Q() < dirty) sticker(r, a, e, Math.max(clear, top - crown - 1 - Q() * 2.4), top - crown, of(DECAL.drip), HK ? 1 : 0.7); if (dirty && T.rich) for (let L = Math.max(T.from, T.hid); L < Math.min(7, T.top); L++) { if (Q() < dirty * 0.4) { const m = a + Q() * 1.5, y = L * H + Q() * 1.4; sticker(r, m, Math.min(E, m + 1 + Q() * 1.6), y, y + 1.2 + Q(), of(HK ? [2, 2, 12, 15] : [2, 2, 15]), 1, 0.009); } if (L > T.from && look !== 'strip' && look !== 'mall' && (look !== 'bay' || L % 3 === 1) && Q() < dirty * 0.5) { const t = L * H - (HK && L === 1 && T.main ? 0.34 : lip); sticker(r, a, e, t - 1.3, t, of(DECAL.drip), 0.8); } } }
    if (T.main && T.cap && T.rich && wrapped(b, T.r, T.top)) scaffold(r, A + 0.3, E - 0.3, H + 0.2, Math.min(top + 1, H * (3 + Math.floor(Q() * 4))), T.door);
    if (!ground || !T.rich) return;
    for (const a of piers) { if (T.door(a, a + 1) || a + 1 > E) continue; const j = Q(), o = piered || look === 'tower' ? 0.1 : 0.012; if (j < (HK ? 0.5 : look === 'tower' ? 0.12 : 0.3)) { for (let k = 0, m = HK ? 1 + Math.floor(Q() * 3) : 1; k < m; k++) { const w = 0.42 + Q() * 0.26, x = a + 0.5 + (m > 1 ? (Q() - 0.5) * 0.3 : 0), y = 0.55 + Q() * 1.05; sticker(r, x - w / 2, x + w / 2, y, y + w * 1.35, of(DECAL.poster), 0.95, o + k * 0.003); } } else if (HK && j < 0.62) sticker(r, a + 0.1, a + 0.9, 1.3, 1.9, DECAL.stencil, 1, o); else if (j < 0.66) slab(B.metal, r, a + 0.3, a + 0.68, 0.1, 1.1, 1.65, C(of([0x7d8280, 0x8a3a30, 0x5a6a62]))); }
    if (Q() < 0.45 && len > 4 && !(b.ground !== 'home' && b.open)) { const a = A + 0.4 + Q() * (len - 3.6), h = Math.min(1.3, st.sill - 0.2); if (h > 0.5 && !T.door(a, a + 3)) sticker(r, a, a + h * 1.8, 0.1, 0.1 + h, of(DECAL.tag), 0.9, piered ? 0.095 : 0.012); }
  }
  // A shingled skirt round the top storey, as on the low blocks of the seventies.
  function mansard(r, runs, y, col, white) {
    const o = 0.55, y0 = y - 0.62, y1 = y + 0.94, m = [0, 1].map(k => turns(r, runs, k) ? o : 0), a0 = r.a0, a1 = r.a1, l = Math.hypot(o, y1 - y0); cloth(X.B.wood, 1, 1, (u, v) => { const p = o - 0.02 - u * (o - 0.04), k = 1 - u; return at3(r, a0 - m[0] * k + (a1 - a0 + (m[0] + m[1]) * k) * v, y0 + (y1 - y0) * u, p); }, N3[r.s], l, a1 - a0, () => col);
    slab(X.B.prop, r, a0 - m[0], a1 + m[1], o + 0.04, y0 - 0.16, y0 + 0.02, white, false); for (const k of [0, 1]) if (!m[k]) { const a = k ? a1 : a0, d = k ? 1 : -1, P = [at3(r, a, y0, o), at3(r, a, y0, 0), at3(r, a, y1, 0), at3(r, a, y1, 0.02)]; raw(X.B.plaster, (d > 0) === flip(r) ? [P[1], P[0], P[3], P[2]] : P, along(r) ? [d, 0, 0] : [0, 0, d], [0, 0, 0.3, 0.5], white); }
  }
  // Bamboo tied to the upper storeys, partly wrapped in green net.
  function scaffold(r, a0, a1, y0, y1, door) {
    const B = X.B, o = 0.92, n = Math.max(2, Math.round((a1 - a0) / 1.35)), w = (a1 - a0) / n, m = Math.max(1, Math.round((y1 - y0) / 1.75)), h = (y1 - y0) / m, c = () => C(of([0xd2c48c, 0xb8ac74, 0xc9bd96]), 0.95 + Q() * 0.35);
    for (let i = 0; i <= n; i++) { const u = y0 - Q() * 0.3, v = y1 + 0.2 + Q() * 0.7; B.wood.geo(cyl(0.034, 0.042, v - u, 5, true), M4(...at3(r, a0 + i * w, (u + v) / 2, o + 0.03), (Q() - 0.5) * 0.02, 0, (Q() - 0.5) * 0.02), c()); if (i % 2 === 0) for (let k = 0; k <= m; k += 2) put(B.wood, sideBox(r, a0 + i * w - 0.025, a0 + i * w + 0.025, 0, o + 0.12), y0 + k * h, y0 + k * h + 0.05, c()); }
    const bar = (p, u, q, v, d) => { const [x0, , z0] = at3(r, p, 0, d), [x1, , z1] = at3(r, q, 0, d), l = Math.hypot(q - p, v - u), t = Math.atan2(v - u, q - p) - Math.PI / 2; B.wood.geo(cyl(0.032, 0.038, l, 5, true), M4((x0 + x1) / 2, (u + v) / 2, (z0 + z1) / 2, 0, along(r) ? 0 : -Math.PI / 2, t), c()); };
    for (let k = 0; k <= m; k++) bar(a0 - 0.3, y0 + k * h + (Q() - 0.5) * 0.06, a1 + 0.3, y0 + k * h + (Q() - 0.5) * 0.06, o - 0.03); for (let i = 0; i + 3 <= n; i += 4) bar(a0 + i * w, y0, a0 + (i + 3) * w, Math.min(y1, y0 + 3 * w), o + 0.08);
    for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) if (hash(i >> 1, k + r.c, 83) < 0.6 && !(k < 1 && door(a0 + i * w - 1.5, a0 + (i + 1) * w + 1.5))) face(B.decal, r, a0 + i * w, a0 + (i + 1) * w, o + 0.1 + Q() * 0.02, y0 + k * h, y0 + (k + 1) * h, cellUv(DECAL.mesh), [0.12, 0.4, 0.27]);
  }
  // Printed lightboxes: the name in the middle, plain board on both sides. lit: how bright its tubes still are.
  const boardUv = i => [(i % 4) / 4 + 0.002, 1 - ((i >> 2) + 1) / 8 + 0.004, (i % 4 + 1) / 4 - 0.002, 1 - (i >> 2) / 8 - 0.004];
  function lightbox(r, a0, a1, y0, y1, i, lit, o, deep = 0.22) {
    const B = X.B, w = Math.min(a1 - a0, (y1 - y0) * 4.3), m = (a0 + a1) / 2, c = [0.95, lit, 0], u = boardUv(i), x = u[0] + 0.006, z = u[3] - 0.016, d = [x, z, x + 0.002, z + 0.002], e = C(0x6a6d6b); face(B.board, r, m - w / 2, m + w / 2, o, y0, y1, u, c);
    if (w < a1 - a0 - 0.02) { face(B.board, r, a0, m - w / 2, o, y0, y1, d, c); face(B.board, r, m + w / 2, a1, o, y0, y1, d, c); } topQ(B.metal, sideBox(r, a0, a1, o - deep, o), y1, e); sideQ(B.metal, r, a0, -1, o - deep, o, y0, y1, e); sideQ(B.metal, r, a1, 1, o - deep, o, y0, y1, e); if (Q() < 0.5) sticker(r, a0, a1, y0, y1, of([1, 1, 0]), 0.8, o + 0.006);
  }
  // Boards and awnings over the openings of a ground floor. list: [a, e] of each opening; all above head height.
  function shops(b, r, list, door, deep, signs = []) {
    const jut = r.out || 0; for (let i = 0; i < list.length; i++) {
      const [a] = list[i]; let e = list[i][1]; if (i + 1 < list.length && list[i + 1][0] - e < 1.1 && Q() < (HK ? 0.45 : 0.6)) e = list[++i][1]; const near = door(a - 1.4, e + 1.4); if (near && !HK) continue;
      let x0 = near && door(a - 1.4, a) ? a - 0.1 : a - 0.47, x1 = near && door(e, e + 1.4) ? e + 0.1 : e + 0.47; for (const s of signs) { const u = s.c - s.w / 2 - 0.1, v = s.c + s.w / 2 + 0.1; if (v > x0 && u < x1) if (s.c > (x0 + x1) / 2) x1 = u; else x0 = v; } if (x1 - x0 < 1.2) continue; const h = HK ? 0.72 + Q() * 0.2 : 0.66, y = HK ? 2.62 : 2.66, lit = Q() < (HK ? 0.5 : 0.3) ? 0.32 + Q() * 0.33 : 0;
      lightbox(r, x0, x1, y, y + h, Math.floor(Q() * 32), lit, jut + (HK ? 0.2 + Q() * 0.06 : 0.16), HK ? 0.2 : 0.16); if (deep && !near && Q() < (HK ? 0.4 : 0.5)) awning(r, a - 0.15, e + 0.15, jut + 0.18, 1.0, of(X.cloth), y - 0.02);
    }
  }
  function awning(r, a, e, i0, o, [c0, c1], y1 = 2.92) { // striped cloth on a slope from i0 out to i0 + o, with a hanging edge
    const B = X.B, m = Math.max(2, Math.round((e - a) / 0.36)), w = (e - a) / m, y0 = y1 - 0.28, t = i0 + o, nor = N3[r.s].map(v => v * 0.25); nor[1] = 0.97; const quad = (p, q, col) => { const [f, g] = flip(r) ? [q, p] : [p, q]; raw(B.prop, [at3(r, f, y0, t), at3(r, g, y0, t), at3(r, g, y1, i0), at3(r, f, y1, i0)], nor, [p / 1.7, 0, q / 1.7, 0.7], col); raw(B.prop, [at3(r, g, y0 - 0.01, t), at3(r, f, y0 - 0.01, t), at3(r, f, y1 - 0.01, i0), at3(r, g, y1 - 0.01, i0)], nor.map(v => -v), [0, 0, 0.3, 0.6], col.map(v => v * 0.5)); };
    for (let i = 0; i < m; i++) { const c = C(i & 1 ? c1 : c0, 0.8), p = a + i * w; quad(p, p + w, c); outQ(B.prop, r, p, p + w, t + 0.004, y0 - 0.12 - (i & 1) * 0.03, y0, c); }
    for (const p of [a, e]) { slab(B.metal, r, p - 0.015, p + 0.015, t, y0 - 0.02, y0 + 0.01, C(0x555a5a)); }
  }
  // Over a door: cloth for shops, steel and glass for offices and towers, a concrete lid for homes. All above 2.4 m.
  function canopy(b, r, a, e) {
    const B = X.B, look = lookOf(b, HK); if (look === 'station') return; if (b.ground === 'shop' || b.ground === 'diner') return awning(r, a - 0.35, e + 0.35, 0.14, 1.05, X.cloth[b.id % X.cloth.length]);
    const q = sideBox(r, a - 0.3, e + 0.3, 0, 1.15); if (look === 'tower' || look === 'office' || look === 'mall' || look === 'podium') { const c = C(0x747d80); for (const k of [a - 0.3, (a + e) / 2 - 0.03, e + 0.24]) put(B.metal, sideBox(r, k, k + 0.06, 0, 1.15), 2.56, 2.65, c); put(B.metal, sideBox(r, a - 0.3, e + 0.3, 1.1, 1.18), 2.54, 2.67, c); topQ(B.glass, q, 2.655, [0.3, 0.35, 0.37]); }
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
  // Lies flat on the road; (dx, dz) is up in the picture.
  function mark(x, z, dx, dz, w, h, cell) { const p = (a, b) => [x - dz * a * w / 2 + dx * b * h / 2, 0.012, z + dx * a * w / 2 + dz * b * h / 2]; raw(X.B.paint, [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)], [0, 1, 0], cellUv(cell, 0.002), [1, 1, 1]); }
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
  return { style, window: window_, wall, upper, jut, hang, shops, awning, canopy, roof, slab, sunStop, tree, stall, mark, Q };
}
