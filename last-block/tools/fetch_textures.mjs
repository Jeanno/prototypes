// Downloads CC0 photoscanned textures from polyhaven.com and prepares them for the web.
// Usage: npm i sharp (anywhere), then run a copy of this file from that folder:  node fetch_textures.mjs <cache dir> <out dir>
// Writes <name>_c.webp (colour), <name>_n.webp (normal, OpenGL) and <name>_r.webp (R ambient occlusion, G roughness).
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import sharp from 'sharp';
const [cache, out] = process.argv.slice(2), SIZE = 1024;
// name: [asset, saturation kept, mean brightness (sRGB 0..1), contrast]. The mesh tints most of these, so they are kept near neutral.
const LIST = {
  asphalt: ['asphalt_02', 0.35, 0.27, 1], paving: ['concrete_pavement_02', 0.3, 0.68, 1], brick: ['red_brick', 0.3, 0.68, 1], plaster: ['painted_plaster_wall', 0.3, 0.84, 1.5],
  concrete: ['dirty_concrete', 0.5, 0.74, 0.55], roof: ['tarred_gravel', 0.5, 0.58, 1], wood: ['wood_floor_worn', 0.24, 0.72, 1], tile: ['floor_tiles_06', 0.3, 0.68, 1.1],
  grass: ['leafy_grass', 0.9, 0.38, 1], metal: ['rusty_metal_sheet', 0.4, 0.8, 0.9], mosaic: ['rounded_square_tiled_wall', 0.3, 0.78, 0.7], shutter: ['painted_metal_shutter', 0.4, 0.8, 1],
};
const get = async u => { for (let i = 0; ; i++) try { const r = await fetch(u, { headers: { 'user-agent': 'game-asset-fetch/1.0' } }); if (!r.ok) throw Error(r.status + ' ' + u); return Buffer.from(await r.arrayBuffer()); } catch (e) { if (i > 3) throw e; await new Promise(r => setTimeout(r, 1000 * 2 ** i)); } };
const load = async (f, o) => { if (!fs.existsSync(f)) { const b = await get(o.url); if (crypto.createHash('md5').update(b).digest('hex') !== o.md5) throw Error('checksum ' + f); fs.writeFileSync(f, b); } return f; };
const lin = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4, srgb = v => v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
fs.mkdirSync(cache, { recursive: true }); fs.mkdirSync(out, { recursive: true }); let total = 0;
for (const [name, [asset, sat, mean, con]] of Object.entries(LIST)) {
  const j = JSON.parse(await get('https://api.polyhaven.com/files/' + asset)), file = k => load(path.join(cache, `${asset}_${k}.jpg`), j[k]['1k'].jpg);
  const { data, info } = await sharp(await file('Diffuse')).resize(SIZE, SIZE).removeAlpha().raw().toBuffer({ resolveWithObject: true }), n = SIZE * SIZE, px = new Float32Array(n * 3); let m = 0;
  if (info.channels !== 3) throw Error(name + ' channels');
  for (let i = 0; i < n; i++) { const c = [0, 1, 2].map(k => lin(data[i * 3 + k] / 255)), l = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722; m += l / n; for (let k = 0; k < 3; k++) px[i * 3 + k] = l + (c[k] - l) * sat; }
  for (let i = 0; i < n * 3; i++) data[i] = Math.round(srgb(Math.min(1, Math.max(0, lin(mean) * Math.max(0, px[i] / m) ** con))) * 255);
  const w = { effort: 6, smartSubsample: true }, to = k => path.join(out, `${name}_${k}.webp`);
  await sharp(data, { raw: { width: SIZE, height: SIZE, channels: 3 } }).webp({ ...w, quality: 80 }).toFile(to('c'));
  await sharp(await file('nor_gl')).resize(SIZE, SIZE).removeAlpha().webp({ ...w, quality: 82 }).toFile(to('n'));
  await sharp(await file('arm')).resize(SIZE / 2, SIZE / 2).removeAlpha().webp({ ...w, quality: 80 }).toFile(to('r'));
  const s = ['c', 'n', 'r'].map(k => fs.statSync(to(k)).size); total += s.reduce((a, b) => a + b); console.log(name, asset, s.map(v => (v / 1024 | 0) + 'K').join(' '));
}
console.log('total', (total / 1048576).toFixed(1), 'MB');
