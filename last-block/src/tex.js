// Photoscanned CC0 textures (textures/*.webp, made by tools/fetch_textures.mjs), with procedural stand-ins for any that fail to load.
// Procedural ones: every texel returns [r, g, b, height, roughness].
import * as THREE from 'three';

export function hash(x, y, s) {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y, per, s) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = xi % per, b = (xi + 1) % per, c = yi % per, d = (yi + 1) % per;
  const p = hash(a, c, s), q = hash(b, c, s), r = hash(a, d, s), t = hash(b, d, s);
  return p + (q - p) * fx + (r - p) * fy + (p - q - r + t) * fx * fy;
}
export function fbm(u, v, f, oct, s) {
  let sum = 0, amp = 0.5, tot = 0;
  for (let o = 0; o < oct; o++) { sum += amp * noise(u * f, v * f, f, s + o); tot += amp; amp *= 0.5; f *= 2; }
  return sum / tot;
}
const mix = (a, b, t) => a + (b - a) * t;
const step = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

function make(size, bump, fn) {
  const col = new Uint8ClampedArray(size * size * 4), nor = new Uint8Array(size * size * 4), rgh = new Uint8Array(size * size * 4);
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, r = fn(x / size, y / size);
    col[i * 4] = r[0] * 255; col[i * 4 + 1] = r[1] * 255; col[i * 4 + 2] = r[2] * 255; col[i * 4 + 3] = 255;
    h[i] = r[3]; rgh[i * 4 + 1] = Math.min(1, Math.max(0.03, r[4])) * 255; rgh[i * 4 + 3] = 255;
  }
  const w = size - 1;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    const dx = (h[y * size + ((x - 1) & w)] - h[y * size + ((x + 1) & w)]) * bump;
    const dy = (h[((y - 1) & w) * size + x] - h[((y + 1) & w) * size + x]) * bump;
    const l = 1 / Math.hypot(dx, dy, 1);
    nor[i * 4] = (dx * l * 0.5 + 0.5) * 255; nor[i * 4 + 1] = (dy * l * 0.5 + 0.5) * 255; nor[i * 4 + 2] = (l * 0.5 + 0.5) * 255; nor[i * 4 + 3] = 255;
  }
  const T = (d, srgb) => {
    d = new Uint8Array(d.buffer);
    const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
  };
  return { map: T(col, true), normalMap: T(nor), roughnessMap: T(rgh) };
}

// Colours are kept near white where the mesh tints them through vertex colour.
const painted = {
  brick: () => make(512, 5, (u, v) => {
    const row = Math.floor(v * 24), uu = u * 8 + (row & 1) * 0.5, cx = Math.floor(uu) % 8;
    const fx = uu - Math.floor(uu), fy = v * 24 - row;
    const e = Math.min(step(0, 0.05, fx) * step(1, 0.95, fx), step(0, 0.13, fy) * step(1, 0.87, fy));
    const t = 0.62 + hash(cx, row, 3) * 0.38, g = fbm(u, v, 16, 4, 9), soot = 0.7 + 0.3 * fbm(u, v, 3, 3, 21);
    const b = t * (0.75 + 0.35 * g) * soot, m = 0.42 * soot;
    return [mix(m, b, e), mix(m, b * 0.97, e), mix(m, b * 0.94, e), e * 0.8 + g * 0.35, mix(0.95, 0.78, e)];
  }),
  plaster: () => make(256, 2, (u, v) => {
    const g = fbm(u, v, 4, 5, 31), st = step(0.56, 0.75, fbm(u, v, 3, 4, 41)), c = 0.8 + 0.2 * g - st * 0.22;
    return [c, c * (1 - st * 0.05), c * (1 - st * 0.14), g * 0.5, 0.9];
  }),
  concrete: () => make(512, 3, (u, v) => {
    const g = fbm(u, v, 6, 5, 51), f = fbm(u, v, 64, 2, 57), cr = step(0.018, 0, Math.abs(fbm(u, v, 5, 4, 61) - 0.5));
    const seam = Math.min(step(0, 0.006, u % 0.5), step(0, 0.006, v % 0.5));
    const c = (0.62 + 0.3 * g + 0.1 * f - cr * 0.22) * (0.65 + 0.35 * seam);
    return [c, c, c * 0.98, g * 0.3 + f * 0.25 - cr * 0.5 + seam * 0.6, 0.85 - 0.25 * step(0.5, 0.7, g)];
  }),
  asphalt: () => make(1024, 1.7, (u, v) => {
    const f = fbm(u, v, 256, 2, 71), g = fbm(u, v, 5, 5, 73), cr = step(0.012, 0, Math.abs(fbm(u, v, 6, 5, 77) - 0.5));
    const p = step(0.53, 0.6, fbm(u, v, 3, 4, 79)), patch = hash(Math.floor(u * 4), Math.floor(v * 4), 5) * 0.03;
    const c = (0.2 + 0.1 * f + 0.08 * g + patch - cr * 0.13 * (1 - p)) * (1 - p * 0.45);
    return [c, c * 1.01, c * 1.05, (f * 0.6 - cr * 0.7) * (1 - p), mix(0.72 - 0.25 * g, 0.05, p)];
  }),
  paving: () => make(1024, 3, (u, v) => {
    const a = u * 12, b = v * 12, fx = a % 1, fy = b % 1;
    const e = Math.min(step(0, 0.04, fx) * step(1, 0.96, fx), step(0, 0.04, fy) * step(1, 0.96, fy));
    const t = 0.55 + hash(a | 0, b | 0, 7) * 0.16, g = fbm(u, v, 24, 4, 81), w = step(0.48, 0.74, fbm(u, v, 3, 4, 83));
    const c = (t + g * 0.2) * mix(0.4, 1, e) * (1 - w * 0.3);
    return [c, c * 0.99, c * 0.96, e * 0.6 + g * 0.3, mix(0.85, 0.36, w)];
  }),
  wood: () => make(512, 3, (u, v) => {
    const pl = Math.floor(v * 10), off = hash(pl, 1, 2), uu = (u + off) % 1, seg = Math.floor(uu * 2), fy = v * 10 - pl, fx = (uu * 2) % 1;
    const e = Math.min(step(0, 0.05, fy) * step(1, 0.95, fy), step(0, 0.008, fx) * step(1, 0.992, fx));
    const gr = fbm(u, v * 1, 4, 2, 91) * 0.4 + noise(u * 8, v * 128, 128, 93) * 0.3, t = 0.6 + hash(pl, seg, 11) * 0.25;
    const c = (t + gr * 0.35) * mix(0.3, 1, e);
    return [c, c * 0.93, c * 0.84, e * 0.6 + gr * 0.4, 0.62];
  }),
  tile: () => make(256, 3, (u, v) => {
    const a = u * 4, b = v * 4, fx = a % 1, fy = b % 1, k = ((a | 0) + (b | 0)) & 1;
    const e = Math.min(step(0, 0.03, fx) * step(1, 0.97, fx), step(0, 0.03, fy) * step(1, 0.97, fy)), g = fbm(u, v, 5, 4, 101);
    const c = (k ? 0.88 : 0.5) * (0.65 + 0.42 * g) * mix(0.45, 1, e);
    return [c, c, c * 0.97, e * 0.5, 0.2 + 0.55 * g];
  }),
  roof: () => make(512, 3, (u, v) => {
    const f = fbm(u, v, 96, 2, 111), g = fbm(u, v, 4, 5, 113), s = step(0, 0.012, v % 0.25), w = step(0.55, 0.66, fbm(u, v, 3, 3, 117));
    const c = (0.42 + 0.25 * f + 0.2 * g) * (0.6 + 0.4 * s) * (1 - w * 0.4);
    return [c, c, c, (f * 0.5 + s * 0.3) * (1 - w * 0.9), mix(0.9, 0.24, w)];
  }),
  grass: () => make(512, 5, (u, v) => {
    const f = fbm(u, v, 90, 3, 121), g = fbm(u, v, 5, 4, 123), d = step(0.5, 0.68, fbm(u, v, 4, 4, 127));
    const c = 0.35 + 0.55 * f;
    return [mix(c * 0.42, c * 0.5, d) * (0.7 + g * 0.5), mix(c * 0.5, c * 0.38, d) * (0.7 + g * 0.5), mix(c * 0.24, c * 0.27, d), f, 0.95];
  }),
  prop: () => make(256, 1.5, (u, v) => {
    const g = fbm(u, v, 6, 5, 131), sc = step(0.7, 0.78, fbm(u, v, 40, 2, 133)), c = 0.76 + 0.26 * g - sc * 0.08 + (hash(u * 256, v * 256, 137) - 0.5) * 0.03;
    return [c, c * 0.985, c * 0.96, g * 0.5 - sc * 0.12, 0.6 + 0.3 * g];
  }),
  // Clothing with dirt and dried blood; characters multiply it by their own colours.
  gore: () => make(256, 2.5, (u, v) => {
    const g = fbm(u, v, 5, 5, 141), w = noise(u * 64, v * 64, 64, 143), b = step(0.55, 0.62, fbm(u, v, 4, 4, 147)), c = 0.66 + 0.4 * g - w * 0.1;
    return [mix(c, 0.4, b), mix(c, 0.06, b), mix(c, 0.05, b), g * 0.3 + w * 0.3, mix(0.88, 0.35, b)];
  }),
};

// ---------- photoscans: colour, normal, and one map holding occlusion (R) and roughness (G) ----------
const STAND_IN = { asphalt: 'asphalt', paving: 'paving', brick: 'brick', plaster: 'plaster', concrete: 'concrete', roof: 'roof', wood: 'wood', tile: 'tile', grass: 'grass', metal: 'prop', mosaic: 'plaster', shutter: 'prop' };
const scans = {}, done = {};
await Promise.all(Object.keys(STAND_IN).map(async name => {
  try {
    const [map, normalMap, rough] = await Promise.all(['c', 'n', 'r'].map(async k => {
      const r = await fetch(new URL(`../textures/${name}_${k}.webp`, import.meta.url)); if (!r.ok) throw Error(r.status);
      const t = new THREE.Texture(await createImageBitmap(await r.blob(), { imageOrientation: 'flipY', colorSpaceConversion: 'none' }));
      t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (k === 'c') t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
    })); scans[name] = { map, normalMap, roughnessMap: rough, aoMap: rough };
  } catch (e) { console.warn('texture', name, e.message); }
}));
export const textures = Object.fromEntries([...new Set([...Object.keys(painted), ...Object.keys(STAND_IN)])].map(k => [k, () => done[k] ??= scans[k] || painted[STAND_IN[k] || k]()]));

export function spriteTex(draw, w = 128, h = w) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// ---------- atlases, 4 x 4 cells ----------
function atlas4(size, cells, base) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), S = size / 4; if (base) { g.fillStyle = base; g.fillRect(0, 0, size, size); }
  cells.forEach((f, n) => { let k = n * 997; const r = () => hash(k++, 3, 19); g.save(); g.translate((n % 4) * S, (n >> 2) * S); g.beginPath(); g.rect(1, 1, S - 2, S - 2); g.clip(); g.scale(S / 256, S / 256); f(g, r); g.restore(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
// uv corners of a cell, with a margin so neighbours do not bleed in: [u0, v0, u1, v1]
export const cellUv = (n, m = 0.006) => [(n % 4) / 4 + m, 1 - ((n >> 2) + 1) / 4 + m, (n % 4 + 1) / 4 - m, 1 - (n >> 2) / 4 - m];
const grad = (g, x0, y0, x1, y1, ...st) => { const q = g.createLinearGradient(x0, y0, x1, y1); st.forEach((c, i) => q.addColorStop(i / (st.length - 1), c)); return q; };
const box = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const room = (g, wall = '#c9b79c', side = '#8f7f69') => { // a room in perspective
  box(g, side, 0, 0, 256, 256); const p = (c, ...a) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < a.length; i += 2) g.lineTo(a[i], a[i + 1]); g.fill(); };
  p('#e8dcc4', 0, 0, 256, 0, 196, 60, 60, 60); p('#4c3d2e', 0, 256, 256, 256, 196, 190, 60, 190); box(g, wall, 60, 60, 136, 130); g.fillStyle = grad(g, 0, 60, 0, 190, 'rgba(255,240,200,.35)', 'rgba(0,0,0,.35)'); g.fillRect(60, 60, 136, 130);
};
const drape = (g, r, x, w, hue, light = 62, h = 256) => { for (let a = x; a < x + w;) { const s = 5 + r() * 12, l = light - 14 + r() * 22; g.fillStyle = grad(g, a, 0, a + s, 0, `hsl(${hue},24%,${l * 0.62}%)`, `hsl(${hue},26%,${l}%)`, `hsl(${hue},22%,${l * 0.55}%)`); g.fillRect(a, 0, Math.min(s, x + w - a) + 0.5, h - r() * 5); a += s; } };
const goods = (g, r, y0, n) => { for (let k = 0; k < n; k++) { const y = y0 + k * (236 - y0) / n; for (let x = 6; x < 250;) { const w = 7 + r() * 16, h = 14 + r() * 24; g.fillStyle = `hsl(${r() * 360},${20 + r() * 45}%,${30 + r() * 35}%)`; g.fillRect(x, y + 42 - h, w, h); x += w + 1 + r() * 5; } box(g, '#3a3530', 0, y + 42, 256, 5); } };
// What stands behind each pane. World.js multiplies it by the light in the room.
export const PANE = { curtain: [0, 1, 2], blind: [3], room: [4, 5, 6], dark: [7], office: [8], shop: [9, 10, 11], paper: [12], broken: [13], spandrel: [14], frost: [15] };
export const paneAtlas = () => atlas4(1024, [
  (g, r) => { room(g); drape(g, r, 0, 86, 34); drape(g, r, 170, 86, 34); }, (g, r) => drape(g, r, 0, 256, 12, 52), (g, r) => { room(g, '#a9b0a4', '#7a7f74'); drape(g, r, 0, 128, 205, 48); drape(g, r, 226, 30, 205, 48); },
  (g, r) => { box(g, '#3a342c', 0, 0, 256, 256); const y1 = 190; for (let y = 0; y < y1; y += 9) { g.fillStyle = grad(g, 0, y, 0, y + 8, '#efe6d2', '#a99f8c'); g.fillRect(0, y, 256, 7); } for (const x of [50, 200]) box(g, '#857c6c', x, 0, 2, y1); },
  (g, r) => { room(g); box(g, '#5a4636', 74, 110, 44, 80); box(g, '#8a4a3a', 130, 150, 62, 40); g.fillStyle = '#fff8dc'; g.beginPath(); g.arc(128, 46, 13, 0, 7); g.fill(); drape(g, r, 0, 28, 28); },
  (g, r) => { room(g, '#b8c0b0', '#7f877a'); box(g, '#6a4c38', 70, 78, 50, 112); box(g, '#23282c', 136, 104, 52, 34); g.fillStyle = '#4d6a3c'; for (let i = 0; i < 40; i++) { g.beginPath(); g.ellipse(214 + (r() - 0.5) * 60, 170 + (r() - 0.5) * 90, 5, 14, r() * 6, 0, 7); g.fill(); } },
  (g, r) => { room(g, '#c7a78e', '#8d7360'); drape(g, r, 0, 256, 40, 68, 96); for (let i = 0; i < 5; i++) box(g, `hsl(${r() * 360},25%,45%)`, 70 + i * 24, 140 - r() * 20, 20, 60); },
  g => { g.fillStyle = grad(g, 0, 0, 0, 256, '#1c2126', '#0c0e11'); g.fillRect(0, 0, 256, 256); },
  (g, r) => { room(g, '#b9bfc2', '#84898c'); g.fillStyle = '#fffaf0'; for (const [a, c, w, h] of [[96, 14, 64, 12], [108, 40, 40, 6]]) { g.beginPath(); g.moveTo(a - 6, c); g.lineTo(a + w + 6, c); g.lineTo(a + w, c + h); g.lineTo(a, c + h); g.fill(); } for (let i = 0; i < 4; i++) { box(g, '#59606a', 24 + i * 56, 176, 46, 60); box(g, '#1b2733', 32 + i * 56, 150, 28, 22); } },
  (g, r) => { box(g, '#8a8172', 0, 0, 256, 256); goods(g, r, 8, 4); g.fillStyle = grad(g, 0, 0, 0, 256, 'rgba(255,250,230,.4)', 'rgba(0,0,0,.35)'); g.fillRect(0, 0, 256, 256); },
  (g, r) => { box(g, '#b4aa98', 0, 0, 256, 256); for (const x of [58, 132, 202]) { g.fillStyle = `hsl(${r() * 360},30%,42%)`; g.beginPath(); g.moveTo(x - 20, 70); g.lineTo(x + 20, 70); g.lineTo(x + 27, 180); g.lineTo(x - 27, 180); g.fill(); g.fillStyle = '#d9c4ae'; g.beginPath(); g.ellipse(x, 48, 10, 14, 0, 0, 7); g.fill(); box(g, '#3a3c44', x - 14, 180, 11, 60); box(g, '#3a3c44', x + 3, 180, 11, 60); } g.fillStyle = grad(g, 0, 0, 0, 256, 'rgba(255,255,240,.3)', 'rgba(0,0,0,.4)'); g.fillRect(0, 0, 256, 256); },
  (g, r) => { box(g, '#4b4640', 0, 0, 256, 256); goods(g, r, 120, 2); for (let i = 0; i < 6; i++) { g.save(); g.translate(20 + r() * 200, 20 + r() * 80); g.rotate((r() - 0.5) * 0.2); box(g, `hsl(${r() * 60},70%,${50 + r() * 25}%)`, -22, -16, 48, 34); box(g, '#222', -16, -8, 34, 4); box(g, '#222', -16, 2, 24, 4); g.restore(); } },
  (g, r) => { for (let i = 0; i < 40; i++) { g.save(); g.translate(r() * 256, r() * 256); g.rotate((r() - 0.5) * 0.5); box(g, `hsl(42,${12 + r() * 10}%,${48 + r() * 18}%)`, -45, -34, 90, 68); g.globalAlpha = 0.35; for (let y = -26; y < 28; y += 6) for (let x = -38; x < 30; x += 26) box(g, '#333', x, y, 20, 2.5); g.restore(); } },
  (g, r) => { box(g, '#6d7a80', 0, 0, 256, 256); g.fillStyle = '#07090b'; g.beginPath(); for (let i = 0; i < 22; i++) { const a = i / 22 * 6.283, d = i & 1 ? 45 + r() * 30 : 85 + r() * 55; g.lineTo(128 + Math.cos(a) * d, 130 + Math.sin(a) * d); } g.fill(); g.strokeStyle = 'rgba(225,238,245,.55)'; g.lineWidth = 1.2; for (let i = 0; i < 20; i++) { const a = r() * 6.283; g.beginPath(); g.moveTo(128 + Math.cos(a) * 70, 130 + Math.sin(a) * 70); g.lineTo(128 + Math.cos(a + r() * 0.3) * 190, 130 + Math.sin(a) * 190); g.stroke(); } },
  g => { g.fillStyle = grad(g, 0, 0, 0, 256, '#46565e', '#38454c'); g.fillRect(0, 0, 256, 256); },
  (g, r) => { box(g, '#b9c4c0', 0, 0, 256, 256); for (let i = 0; i < 900; i++) box(g, r() < 0.5 ? 'rgba(255,255,255,.14)' : 'rgba(40,60,60,.12)', r() * 256, r() * 256, 12, 5); },
], '#111');

// Buildings beyond the map: a picture of a wall, 10 windows across and 8 storeys high (25.6 m square), and one of its lights.
export function farWall(HK) {
  const S = 1024, [a, e] = [0, 0].map(() => { const c = document.createElement('canvas'); c.width = c.height = S; return c; }), g = a.getContext('2d'), l = e.getContext('2d'); let n = HK ? 5000 : 9000; const r = () => hash(n++, 23, 7);
  box(g, '#a8a498', 0, 0, S, S); box(l, '#000', 0, 0, S, S); for (let i = 0; i < 170; i++) box(g, `rgba(${r() < 0.65 ? '40,36,32' : '225,220,208'},${0.03 + r() * 0.07})`, r() * S, 0, 6 + r() * 40, S);
  for (let f = 0; f < 8; f++) { const y = f * 128; box(g, '#bdb9ad', 0, y, S, 9); box(g, 'rgba(0,0,0,.45)', 0, y + 9, S, 5);
    for (let k = 0; k < 10; k++) { const w = HK ? 64 : 76, h = HK ? 58 : 70, x = k * 102.4 + (102.4 - w) / 2, t = y + 28, m = HK ? 3 : 2, lit = r() < 0.25, i = 0.25 + r() * 0.75, warm = r() < 0.78;
      box(g, '#24221f', x - 4, t - 4, w + 8, h + 8); g.fillStyle = grad(g, 0, t, 0, t + h, '#141a20', '#3d4a56'); g.fillRect(x, t, w, h); if (!lit && r() < 0.4) box(g, `hsl(${20 + r() * 30},14%,${22 + r() * 16}%)`, x, t, w * (0.3 + r() * 0.7), h); box(g, 'rgba(0,0,0,.5)', x, t, w, 7);
      if (lit) { l.globalAlpha = i; l.fillStyle = warm ? grad(l, 0, t, 0, t + h, '#ffd79a', '#e08a3c') : grad(l, 0, t, 0, t + h, '#dcecff', '#7fa6cc'); l.fillRect(x, t, w, h); box(l, 'rgba(60,24,6,.7)', x + (r() < 0.5 ? 0 : w * 0.62), t, w * 0.38, h); if (r() < 0.4) box(l, 'rgba(20,10,4,.8)', x + w * 0.4, t + h * 0.45, 9, h * 0.55); l.globalAlpha = 1; }
      for (const q of [g, l]) { const c = q === g ? '#8d8f8a' : '#000'; for (let j = 0; j <= m; j++) box(q, c, x + j * w / m - 1.5, t, 3, h); box(q, c, x, t + h * 0.3, w, 2.5); }
      box(g, '#cbc6b9', x - 7, t + h + 4, w + 14, 5); box(g, 'rgba(0,0,0,.4)', x - 7, t + h + 9, w + 14, 4); for (let j = 0; j < 3; j++) { const s = x + r() * w, d = 20 + r() * 40; g.fillStyle = grad(g, 0, t + h + 9, 0, t + h + 9 + d, 'rgba(30,24,18,.35)', 'rgba(30,24,18,0)'); g.fillRect(s, t + h + 9, 3 + r() * 9, d); }
      if (r() < (HK ? 0.5 : 0.12)) { const q = x + r() * (w - 30); box(g, 'rgba(0,0,0,.45)', q + 3, t + h + 16, 32, 20); box(g, '#b4b2a8', q, t + h + 12, 32, 20); box(g, '#3a3d3e', q + 4, t + h + 15, 17, 14); }
    } }
  return Object.fromEntries([['map', a], ['emissiveMap', e]].map(([k, c]) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return [k, t]; }));
}

// Shop signs, 4 x 8 cells of 512 x 128: [name, small print, board, ink]. The names are made up.
const SIGNS = { hk: [
  ['金興藥房', 'KAM HING DISPENSARY', '#f4f1e6', '#c4161c'], ['永發電器', 'WING FAT ELECTRICAL', '#c8201c', '#ffe14a'], ['新光眼鏡', 'SUN KWONG OPTICAL', '#1f5fae', '#ffffff'], ['富記金行', 'FU KEE JEWELLERY', '#8e1118', '#f6c945'],
  ['祥記茶餐廳', 'CHEUNG KEE CAFE', '#157a4a', '#fff6c8'], ['大時代手機', 'MOBILE PHONES · REPAIR', '#f3c515', '#1a1a1a'], ['發記燒味', 'FAT KEE ROAST MEAT', '#d8281e', '#ffffff'], ['好運便利店', 'OPEN 24 HOURS', '#f2f2ec', '#157a4a'],
  ['德仁補習社', 'TUTORIAL CENTRE 3/F', '#f6d53a', '#b3141a'], ['旺角藥材', 'CHINESE MEDICINE', '#174f35', '#f4d774'], ['榮華麵家', 'NOODLES · CONGEE', '#fff3d0', '#a3201a'], ['雅麗美容', 'BEAUTY · NAILS 2/F', '#e4679a', '#ffffff'],
  ['恒運找換', 'MONEY EXCHANGE', '#f5c61c', '#b0101a'], ['百寶海味', 'DRIED SEAFOOD', '#c21d20', '#ffe9a8'], ['波鞋專門店', 'SNEAKERS & SPORTS', '#101317', '#ffd11a'], ['大旺地產', 'PROPERTY AGENCY', '#0f7f86', '#ffffff'],
  ['旺記五金', 'HARDWARE · LOCKS', '#e9e4d2', '#1c3f8f'], ['蘭香冰室', 'LAN HEUNG ICE CAFE', '#2b8c86', '#fff4d8'], ['魚蛋大王', 'FISH BALLS · SIU MAI', '#f28a1c', '#ffffff'], ['影音數碼', 'CAMERA · AUDIO · VIDEO', '#1d2f86', '#ffe14a'],
  ['時運時裝', 'FASHION OUTLET', '#f4f4f0', '#111111'], ['涼茶龜苓膏', 'HERBAL TEA', '#6a3a1c', '#f7d98a'], ['珍珠奶茶', 'BUBBLE TEA', '#f7b8c8', '#7a2036'], ['足浴按摩', 'FOOT MASSAGE 1/F', '#5a2a86', '#ffe9ff'],
  ['文具印刷', 'STATIONERY · PRINT', '#1f7fc0', '#ffffff'], ['麻雀耍樂', 'MAHJONG PARLOUR', '#a8141c', '#ffd84a'], ['四方火鍋', 'HOT POT RESTAURANT', '#b91c14', '#fff0c0'], ['動漫模型', 'TOYS & MODELS', '#3b3fa8', '#8ff0ff'],
  ['港光書店', 'BOOKS UPSTAIRS', '#efe6cc', '#3a2a18'], ['跌打醫館', 'BONE SETTER', '#ffffff', '#b3141a'], ['生果大王', 'FRESH FRUIT', '#2f9a3a', '#ffee5a'], ['押', 'PAWN SHOP', '#0f6a3c', '#ff3b2a'],
], bc: [
  ['KIN’S PHARMACY', 'PRESCRIPTIONS', '#f2f1ea', '#1b7a3e'], ['PHO SAIGON', 'VIETNAMESE NOODLE HOUSE', '#f3d23a', '#b3141a'], ['CEDAR COFFEE', 'ROASTED DAILY', '#33231a', '#f2e4c8'], ['LUCKY NAIL & SPA', 'WALK-INS WELCOME', '#f0a8c0', '#6a1836'],
  ['CROWN DENTAL', 'NEW PATIENTS WELCOME', '#f6f8f8', '#1f6fae'], ['INSURANCE · NOTARY', 'AUTO PLAN · HOME · TRAVEL', '#1f4f9a', '#ffffff'], ['CHEQUE CASHING', 'LOANS TO $1500', '#f5cf1a', '#111111'], ['SUNRISE BUBBLE TEA', 'SLUSH · WAFFLES', '#7cc6b8', '#ffffff'],
  ['DAI CHEONG FOODS', 'ASIAN GROCERY', '#c61c1c', '#ffe04a'], ['HAN RIVER BBQ', 'KOREAN CHARCOAL GRILL', '#141414', '#ff7a2a'], ['SUSHI TOWN', 'TAKE OUT · PARTY TRAYS', '#f4efe2', '#b8201c'], ['PACIFIC CLEANERS', 'ALTERATIONS · SAME DAY', '#e8eef2', '#1a4f9f'],
  ['ORIENT TRAVEL', 'TOURS · TICKETS · VISAS', '#0f6f8f', '#ffffff'], ['GOLDEN WOK', 'CHINESE RESTAURANT', '#8e1118', '#f6cf52'], ['COIN LAUNDRY', 'OPEN 7 DAYS', '#2f86c8', '#ffffff'], ['HAIR STUDIO', 'CUTS · COLOUR · PERMS', '#1c1c20', '#f2f2f2'],
  ['VAPE & CONVENIENCE', 'LOTTERY · ATM', '#3aa04a', '#ffffff'], ['PIZZA & DONAIR', 'SLICES FROM $2', '#d8321e', '#ffffff'], ['CORNER MART', 'MILK · BREAD · EGGS', '#e8462a', '#ffffff'], ['PIXEL PHONES', 'REPAIR · UNLOCK', '#f4f4f4', '#d81f6a'],
  ['NORTH SHORE OUTFITTERS', 'CAMP · HIKE · CLIMB', '#23452e', '#f0e6c8'], ['MAPLE GROCER', 'LOCAL PRODUCE', '#f3ead2', '#a3301c'], ['KEUNG KEE CAFE', 'HONG KONG STYLE', '#176f4a', '#fff2c0'], ['REALTY GROUP', 'SALES · RENTALS', '#b08a3a', '#ffffff'],
  ['TUTORING CENTRE', 'MATH · ENGLISH · K TO 12', '#f7dc4a', '#1d3f8f'], ['OPTOMETRIST', 'EYE EXAMS', '#e9f1f1', '#117a84'], ['WALK-IN CLINIC', 'NO APPOINTMENT', '#ffffff', '#c41f28'], ['BAKERY & CAKES', 'FRESH EVERY MORNING', '#f8e3c0', '#8a4a1c'],
  ['TAX & ACCOUNTING', 'FAST REFUNDS', '#1c6b45', '#ffffff'], ['PAWN · BUY · SELL', 'GOLD · TOOLS · GUITARS', '#f2c21a', '#a3141a'], ['PET SUPPLIES', 'FOOD · GROOMING', '#6fae3a', '#ffffff'], ['DOLLAR DEPOT', 'EVERYTHING FROM $1', '#f3e21a', '#1c7a3a'],
] };
export function boardAtlas(HK) {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 1024; const g = c.getContext('2d'), F = '"Avenir Next Condensed","PingFang HK","Apple SD Gothic Neo","Noto Sans TC","Microsoft JhengHei","Arial Narrow",sans-serif'; let q = 7000; const r = () => hash(q++, 11, 61);
  SIGNS[HK ? 'hk' : 'bc'].forEach(([big, small, bg, ink], n) => {
    g.save(); g.translate(n % 4 * 512, (n >> 2) * 128); g.beginPath(); g.rect(0, 0, 512, 128); g.clip(); box(g, bg, 0, 0, 512, 128); g.textAlign = 'center'; g.textBaseline = 'middle'; const logo = r() < 0.4, m = logo ? 292 : 256, w = logo ? 392 : 472;
    if (HK) { g.fillStyle = ink; g.font = `900 80px ${F}`; const l = [...big].length, s = Math.min(w / l, 92); [...big].forEach((t, i) => g.fillText(t, m + (i - (l - 1) / 2) * s, 50, s + 6)); g.font = `800 27px ${F}`; g.fillText(small, m, 106, w); }
    else { g.fillStyle = ink; g.font = `900 ${r() < 0.5 ? 'italic ' : ''}68px ${F}`.replace(/^900 italic/, 'italic 900'); g.fillText(big, m, 52, w); g.font = `700 27px ${F}`; g.globalAlpha = 0.9; g.fillText(small, m, 102, w); g.globalAlpha = 1; }
    if (logo) { g.beginPath(); g.arc(54, 64, 40, 0, 7); g.fill(); g.fillStyle = bg; g.font = `900 54px ${F}`; g.fillText([...big][0], 54, 68, 62); } if (r() < 0.45) { g.strokeStyle = ink; g.lineWidth = 4; g.strokeRect(6, 6, 500, 116); }
    for (let x = 0; x < 512; x += 128) { g.fillStyle = grad(g, x, 0, x + 128, 0, 'rgba(0,0,0,.13)', 'rgba(255,255,255,.1)', 'rgba(0,0,0,.13)'); g.fillRect(x, 0, 128, 128); } g.fillStyle = grad(g, 0, 0, 0, 128, 'rgba(0,0,0,.22)', 'rgba(0,0,0,0)', 'rgba(20,14,8,.25)'); g.fillRect(0, 0, 512, 128); // tubes behind the board, dust on it
    for (let i = 0; i < 26; i++) box(g, `rgba(30,24,16,${0.02 + r() * 0.06})`, r() * 512, 0, 1 + r() * 9, 40 + r() * 88); g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// Twigs with leaves, 2 x 2 cells: two for autumn, one evergreen, and leaves lying on the ground. Tinted by the vertex colour.
export function leafAtlas() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); let n = 3000; const r = () => hash(n++, 5, 43); g.fillStyle = 'rgba(150,138,112,.05)'; g.fillRect(0, 0, 512, 512);
  const leaf = (x, y, s, maple) => { const l = 52 + r() * 34; g.save(); g.translate(x, y); g.rotate(r() * 6.28); g.scale(1, 0.55 + r() * 0.45); g.fillStyle = `hsl(${28 + r() * 30},${8 + r() * 16}%,${l}%)`; g.beginPath(); if (maple) for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, d = s * (i & 1 ? 0.5 : i === 5 ? 0.6 : 1); g.lineTo(Math.cos(a) * d, Math.sin(a) * d); } else g.ellipse(0, 0, s, s * 0.45, 0, 0, 7); g.fill(); g.strokeStyle = `hsl(35,14%,${l * 0.7}%)`; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-s * 0.9, 0); g.lineTo(s * 0.8, 0); g.stroke(); g.restore(); };
  for (const [k, count, size, maple] of [[0, 24, 17, 1], [1, 17, 19, 1], [2, 60, 17, 0], [3, 22, 9, 1]]) { g.save(); g.translate(k % 2 * 256, (k >> 1) * 256); g.beginPath(); g.rect(2, 2, 252, 252); g.clip();
    if (k < 3) { g.strokeStyle = '#6a5a48'; g.lineWidth = 3.5; for (let i = 0; i < 6; i++) { const a = i + r(); g.beginPath(); g.moveTo(128, 128); g.quadraticCurveTo(128 + Math.cos(a) * 50, 128 + Math.sin(a) * 50, 128 + Math.cos(a + 0.4) * 104, 128 + Math.sin(a + 0.4) * 104); g.stroke(); } }
    for (let i = 0; i < count; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 104; leaf(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, size * (0.75 + r() * 0.5), maple); } g.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// Dirt and paper stuck on walls, plus things drawn as cut-outs.
export const DECAL = { drip: [0, 1], blotch: [2], base: [3], poster: [4, 5, 6, 7], tag: [8, 9], bars: 10, ac: 11, crack: 12, stencil: 13, mesh: 14, moss: 15 };
const drips = (g, r, n, col) => { for (let i = 0; i < n; i++) { const x = 14 + r() * 228, w = 2 + r() ** 2 * 26, h = 70 + r() * 180, a = 0.08 + r() * 0.24; g.fillStyle = grad(g, 0, 0, 0, h, `rgba(${col},${a})`, `rgba(${col},${a * 0.55})`, `rgba(${col},0)`); g.beginPath(); g.moveTo(x - w / 2, 0); g.lineTo(x + w / 2, 0); g.quadraticCurveTo(x + w / 3, h * 0.7, x, h); g.quadraticCurveTo(x - w / 3, h * 0.7, x - w / 2, 0); g.fill(); } };
const cloud = (g, r, n, col, y0, y1, a = 0.07) => { for (let i = 0; i < n; i++) { const x = r() * 256, y = y0 + r() * (y1 - y0), s = 10 + r() * 40, q = g.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, `rgba(${col},${a})`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.fillRect(x - s, y - s, s * 2, s * 2); } };
const poster = (bg, ink, big, small) => (g, r) => { box(g, bg, 8, 6, 240, 244); g.fillStyle = grad(g, 0, 0, 256, 256, 'rgba(255,255,255,.14)', 'rgba(60,40,10,.35)'); g.fillRect(8, 6, 240, 244); g.fillStyle = ink; g.textAlign = 'center'; g.font = '900 74px "Avenir Next Condensed","PingFang HK","Noto Sans TC","Arial Narrow",sans-serif'; g.fillText(big, 128, 96, 220); g.font = '700 26px "Avenir Next Condensed","PingFang HK","Noto Sans TC","Arial Narrow",sans-serif'; small.forEach((s, i) => g.fillText(s, 128, 142 + i * 32, 220)); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 9; i++) { const c = r() * 4 | 0, x = c & 1 ? 250 : 6, y = c & 2 ? 250 : 4; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) g.lineTo(x + (r() - 0.5) * 90, y + (r() - 0.5) * 90); g.fill(); } g.globalCompositeOperation = 'source-over'; };
const tag = (word, c1, c2) => (g, r) => { g.translate(128, 140); g.rotate(-0.09); g.textAlign = 'center'; g.font = 'italic 900 92px "Marker Felt","Chalkduster","Arial Black",sans-serif'; g.lineJoin = 'round'; g.strokeStyle = c2; g.lineWidth = 14; g.globalAlpha = 0.85; g.strokeText(word, 0, 0, 230); g.fillStyle = c1; g.fillText(word, 0, 0, 230); for (let i = 0; i < 6; i++) box(g, c1, -90 + r() * 180, 0, 3, 20 + r() * 50); };
export const decalAtlas = HK => atlas4(1024, [
  (g, r) => drips(g, r, 34, '26,22,18'), (g, r) => { drips(g, r, 16, '92,52,24'); drips(g, r, 12, '24,22,20'); }, (g, r) => { cloud(g, r, 60, '40,32,24', 60, 190, 0.09); g.globalCompositeOperation = 'destination-in'; const q = g.createRadialGradient(128, 128, 30, 128, 128, 126); q.addColorStop(0, '#000'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 256, 256); },
  (g, r) => { g.fillStyle = grad(g, 0, 0, 0, 256, 'rgba(18,15,12,0)', 'rgba(18,15,12,.18)', 'rgba(14,12,10,.72)'); g.fillRect(0, 0, 256, 256); cloud(g, r, 60, '20,17,13', 120, 256, 0.09); },
  poster('#c9bfa6', '#8d1f1a', 'MISSING', ['HAVE YOU SEEN', 'THIS PERSON?', '2 3 9 4  · ·']), HK ? poster('#b8322a', '#f4e7c4', '大減價', ['最後三天', '全場五折']) : poster('#b8322a', '#f4e7c4', 'CLOSING', ['EVERYTHING', 'MUST GO', '50 – 70% OFF']), poster('#d8c24a', '#1e1c18', 'EVACUATE', ['ALL RESIDENTS', 'FOLLOW MARKED', 'ROUTES']), HK ? poster('#3d5f86', '#eef0ea', '招租', ['LET / SALE', '2 8 1 1  · ·', '免佣']) : poster('#3d5f86', '#eef0ea', 'FOR LEASE', ['RETAIL · OFFICE', '6 0 4  · · ·', 'CALL TODAY']),
  tag('NOWAY', '#d8d4cc', '#1c1a1e'), tag('RUN', '#b3281f', 'rgba(40,6,4,.5)'),
  g => { g.strokeStyle = '#5a5d5c'; g.lineWidth = 5; for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(4 + i * 31, 0); g.lineTo(4 + i * 31, 256); g.stroke(); } g.lineWidth = 7; for (const y of [4, 86, 170, 252]) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); } },
  (g, r) => { box(g, '#b9b8ae', 0, 0, 256, 256); box(g, '#23282a', 20, 34, 150, 190); g.strokeStyle = '#8d8f8a'; g.lineWidth = 4; for (let y = 44; y < 222; y += 12) { g.beginPath(); g.moveTo(20, y); g.lineTo(170, y); g.stroke(); } g.beginPath(); g.arc(95, 129, 70, 0, 7); g.stroke(); box(g, '#94938a', 188, 30, 50, 196); drips(g, r, 8, '110,66,30'); },
  (g, r) => { g.strokeStyle = 'rgba(14,12,10,.75)'; for (let k = 0; k < 4; k++) { let x = 128 + (r() - 0.5) * 90, y = 6; g.lineWidth = 2.6; g.beginPath(); g.moveTo(x, y); while (y < 248) { x += (r() - 0.5) * 30; y += 8 + r() * 14; g.lineTo(x, y); g.lineWidth *= 0.97; } g.stroke(); } },
  g => { g.fillStyle = 'rgba(24,40,92,.75)'; g.textAlign = 'center'; g.font = '800 62px "PingFang HK","Noto Sans TC",sans-serif'; g.fillText('通渠', 128, 110, 220); g.font = '800 40px "Avenir Next Condensed","Arial Narrow",sans-serif'; g.fillText('9 1 3 · · · ·', 128, 164, 220); },
  (g, r) => { // builders' net: seams, folds and a few tears
    box(g, 'rgba(225,235,228,.62)', 0, 0, 256, 256); for (let i = 0; i < 256; i += 4) { box(g, 'rgba(120,140,130,.35)', i, 0, 1.5, 256); box(g, 'rgba(120,140,130,.35)', 0, i, 256, 1.5); } for (let i = 0; i < 9; i++) { const x = r() * 256, w = 14 + r() * 40; g.fillStyle = grad(g, x, 0, x + w, 0, 'rgba(0,0,0,0)', `rgba(${r() < 0.5 ? '10,20,14' : '255,255,255'},.28)`, 'rgba(0,0,0,0)'); g.fillRect(x, 0, w, 256); }
    g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 4; i++) { const x = r() * 256, y = r() * 256; g.beginPath(); for (let k = 0; k < 7; k++) { const a = k / 7 * 6.28, d = 8 + r() * 26; g.lineTo(x + Math.cos(a) * d * 0.5, y + Math.sin(a) * d * 1.6); } g.fill(); } g.globalCompositeOperation = 'source-over'; box(g, 'rgba(240,244,240,.9)', 0, 0, 256, 5); box(g, 'rgba(240,244,240,.9)', 0, 251, 256, 5);
  },
  (g, r) => { cloud(g, r, 70, '34,44,22', 130, 256, 0.12); drips(g, r, 10, '34,42,24'); },
]);

// ---------- what is painted on the road, and the iron set into it ----------
export const ROAD = { right: 0, left: 1, tactile: 2, ahead: 3, turnL: 4, turnR: 5, word: 6, cover: 7, grate: 8, bike: 9 };
export function paintAtlas(HK) {
  const F = '"Avenir Next Condensed","PingFang HK","Noto Sans TC","Microsoft JhengHei","Arial Narrow",sans-serif', W = '#d2d0c6', Y = '#c99a3a';
  const wear = (g, r, n = 260) => { g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < n; i++) { g.globalAlpha = 0.25 + r() * 0.7; g.beginPath(); g.ellipse(r() * 256, r() * 256, 0.6 + r() ** 3 * 9, 0.6 + r() ** 3 * 5, r() * 3, 0, 7); g.fill(); } g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; };
  const text = (t, y, px, w = 244) => g => { g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 ${px}px ${F}`; g.fillText(t, 128, y, w); };
  const look = (a, b, d) => (g, r) => { g.fillStyle = W; text(a, 58, 104)(g); text('LOOK ' + b, 146, 58)(g); g.fillRect(40, 208, 176, 14); g.beginPath(); const x = d > 0 ? 246 : 10; g.moveTo(x, 215); g.lineTo(x - d * 48, 190); g.lineTo(x - d * 48, 240); g.fill(); wear(g, r); };
  const head = (g, x, y, a) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, -52); g.lineTo(34, 14); g.lineTo(-34, 14); g.fill(); g.restore(); };
  const arrow = side => (g, r) => { g.fillStyle = g.strokeStyle = W; g.fillRect(118, 60, 20, 190); head(g, 128, 56, 0); if (side) { g.lineWidth = 20; g.beginPath(); g.moveTo(128, 214); g.quadraticCurveTo(128, 150, 128 + side * 44, 150); g.stroke(); head(g, 128 + side * 62, 150, side * Math.PI / 2); } wear(g, r); };
  const dots = (g, r) => { box(g, Y, 2, 2, 252, 252); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const a = 18 + x * 31.5, b = 18 + y * 31.5; g.fillStyle = 'rgba(40,24,4,.4)'; g.beginPath(); g.arc(a + 2, b + 2, 9, 0, 7); g.fill(); g.fillStyle = 'rgba(255,225,150,.5)'; g.beginPath(); g.arc(a - 1, b - 1, 7, 0, 7); g.fill(); } g.strokeStyle = 'rgba(30,20,8,.5)'; g.lineWidth = 3; for (const k of [2, 128, 254]) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 256); g.moveTo(0, k); g.lineTo(256, k); g.stroke(); } cloud(g, r, 40, '30,22,12', 0, 256, 0.16); };
  const cover = (g, r) => { const iron = grad(g, 0, 0, 256, 256, '#5a5b5a', '#3b3c3c'); if (HK) { box(g, '#77756d', 0, 0, 256, 256); box(g, '#161616', 18, 18, 220, 220); g.fillStyle = iron; g.fillRect(24, 24, 101, 208); g.fillRect(131, 24, 101, 208); g.fillStyle = 'rgba(0,0,0,.45)'; for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) if (x !== 6) g.fillRect(30 + x * 15.6 + (y & 1) * 5, 31 + y * 15.6, 8, 4); } else { g.fillStyle = '#6c6a64'; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill(); g.fillStyle = '#151515'; g.beginPath(); g.arc(128, 128, 110, 0, 7); g.fill(); g.fillStyle = iron; g.beginPath(); g.arc(128, 128, 105, 0, 7); g.fill(); g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 5; for (const k of [24, 48, 72, 92]) { g.setLineDash([k / 3, 7]); g.beginPath(); g.arc(128, 128, k, 0, 7); g.stroke(); } g.setLineDash([]); } cloud(g, r, 24, '40,24,12', 0, 256, 0.12); };
  const grate = (g, r) => { box(g, '#6b6962', 0, 0, 256, 256); box(g, '#454645', 14, 14, 228, 228); for (let i = 0; i < 9; i++) for (const x of [26, 134]) box(g, '#050505', x, 26 + i * 23.5, 96, 13); cloud(g, r, 20, '50,34,18', 0, 256, 0.12); };
  const bike = (g, r) => { g.strokeStyle = g.fillStyle = W; g.lineWidth = 13; for (const y of [40, 78]) { g.beginPath(); g.moveTo(52, y + 34); g.lineTo(128, y - 18); g.lineTo(204, y + 34); g.stroke(); } g.lineWidth = 8; for (const x of [72, 184]) { g.beginPath(); g.arc(x, 204, 38, 0, 7); g.stroke(); } g.beginPath(); g.moveTo(72, 204); g.lineTo(104, 150); g.lineTo(162, 150); g.lineTo(184, 204); g.moveTo(104, 150); g.lineTo(126, 204); g.lineTo(162, 150); g.moveTo(72, 204); g.lineTo(126, 204); g.moveTo(98, 138); g.lineTo(84, 138); g.moveTo(158, 136); g.lineTo(178, 136); g.stroke(); wear(g, r); };
  const words = HK ? ['慢', 'SLOW'] : ['BUS', 'ONLY']; return atlas4(1024, [look('望右', 'RIGHT', 1), look('望左', 'LEFT', -1), dots, arrow(0), arrow(-1), arrow(1), (g, r) => { g.fillStyle = W; text(words[0], 76, HK ? 140 : 118)(g); text(words[1], 196, 104)(g); wear(g, r); }, cover, grate, bike]);
}
