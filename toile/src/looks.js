import { FABRICS } from './fabrics.js';
import { GARMENTS } from './garments.js';
import { SHOES } from './shoes.js';

export const SLOTS = [['top', 'Tops and dresses'], ['bottom', 'Skirts and trousers'], ['over', 'Outer layer'], ['waist', 'Waist'], ['shoes', 'Shoes']];
export const inSlot = slot => slot === 'shoes' ? Object.keys(SHOES) : Object.keys(GARMENTS).filter(k => GARMENTS[k].slot === slot);
/** Shoes are stored beside garments under these keys. */
export const shoeKey = k => 'shoe-' + k;

const base = { c1: '#8c93a0', c2: '#eef0f4', c3: '#b5404c', trim: '#8c93a0', thread: '#c8ccd6', print: 0, scale: .09, shift: 0, stitch: 1 };
const dye = (c1, o = {}) => ({ ...base, c1, trim: c1, ...o });
const SKINS = {
  tee: dye('#f3f1ea', { print: 2, c2: '#2b3a63', thread: '#d2cec2' }), tank: dye('#c8473f', { thread: '#e08a80' }), shirt: dye('#f5f6f8', { c2: '#9fb2d6', thread: '#cdd2de' }), sweater: dye('#d3a045', { c2: '#8a5a24', thread: '#e6c98f' }), hoodie: dye('#7e8794', { thread: '#aab1bb' }),
  slip: dye('#8b2f45', { thread: '#b06a7a' }), dress: dye('#c43c33', { c2: '#f4e6d8', thread: '#e08e84' }), robe: dye('#3f5f86', { c2: '#e9e4d6', thread: '#8ca6c4' }),
  trousers: dye('#c0ab8a', { c2: '#8b7552', thread: '#a08c6b' }), jeans: dye('#3f5c88', { thread: '#d99a4a', stitch: 2 }), wide: dye('#dcd3c0', { c2: '#a5977b', thread: '#bdb196' }), shorts: dye('#2e3c56', { thread: '#6d7a94' }),
  circle: dye('#d4603a', { c2: '#fbe9d6', thread: '#f0a586' }), pencil: dye('#4a4e59', { c2: '#8d93a1', thread: '#7d8290' }), pleats: dye('#2b3a63', { c2: '#8d9ab5', print: 5, shift: .36, trim: '#2b3658', thread: '#b9c2d6' }),
  coat: dye('#b48e60', { c2: '#7b5c37', thread: '#8d6d45' }), jacket: dye('#3b2b27', { thread: '#6b534c' }), cape: dye('#5d2140', { thread: '#8f4d6e' }), cloak: dye('#37484f', { c2: '#71858c', thread: '#667a82' }),
  belt: dye('#6d452c', { thread: '#c79b6a' }), sash: dye('#d8a53f', { c2: '#8a4a2b', thread: '#f0cf85' }),
};
export const fresh = type => type.startsWith('shoe-') ? { skin: { ...SHOES[type.slice(5)].skin } } : { params: {}, fabric: GARMENTS[type].fabric, mat: {}, look: {}, skin: { ...SKINS[type] } };
export const lookOf = m => ({ ...FABRICS[m.fabric].look, ...m.look });

export const OUTFITS = [
  { name: 'Plaid skirt', wear: { top: 'shirt', bottom: 'pleats', shoes: 'walk' }, tuck: true },
  { name: 'Morning run', wear: { top: 'tee', bottom: 'shorts', shoes: 'run' }, make: { tee: { skin: { print: 0, c1: '#e8573f', trim: '#e8573f', thread: '#f39a87' } } } },
  { name: 'Winter coat', wear: { top: 'sweater', bottom: 'trousers', over: 'coat', shoes: 'walk' }, make: { trousers: { fabric: 'wool', skin: { c1: '#4b4f5c', trim: '#4b4f5c', thread: '#6c7180' } } } },
  { name: 'Red dress', wear: { top: 'dress' } },
  { name: 'Weekend', wear: { top: 'hoodie', bottom: 'jeans', shoes: 'run' } },
  { name: 'Slip', wear: { top: 'slip' } },
  { name: 'Robe and sash', wear: { top: 'robe', waist: 'sash' } },
  { name: 'Rider', wear: { top: 'tee', bottom: 'jeans', over: 'jacket', shoes: 'walk' }, make: { tee: { skin: { print: 0 } } } },
  { name: 'Linen summer', wear: { top: 'tank', bottom: 'wide' }, tuck: true, make: { tank: { skin: { c1: '#2f4a6b', trim: '#2f4a6b', thread: '#6f88a6' } } } },
  { name: 'Traveller', wear: { top: 'shirt', bottom: 'trousers', over: 'cloak', shoes: 'walk' }, tuck: true },
];

/** Dye sets: main, second, line, trim, thread. */
export const DYES = [
  ['Navy', '#2b3a63', '#8d9ab5', '#b5404c', '#2b3658', '#b9c2d6'], ['Madder', '#a8352c', '#f0d9c4', '#2d2a35', '#8f2a24', '#dd8f84'], ['Ochre', '#d2a03f', '#7a4d22', '#f6ead0', '#c08f33', '#eed08d'], ['Ecru', '#efe6d3', '#b7a580', '#8a4636', '#e4d8bf', '#c6b793'],
  ['Forest', '#2f5445', '#c9b26a', '#a33b34', '#284a3c', '#7fa08f'], ['Charcoal', '#3b3d45', '#8b8f9b', '#d6d8de', '#33353c', '#74777f'], ['Rose', '#dc9aa4', '#f8e9ea', '#94404f', '#d38b96', '#f1cad0'], ['White', '#f6f7f9', '#9fb2d6', '#b5404c', '#f6f7f9', '#cdd2de'],
  ['Sky', '#7fa9cf', '#f2f6fa', '#28456b', '#749fc6', '#c4daee'], ['Plum', '#5a2647', '#c99ab4', '#e6c56b', '#4e203d', '#94607f'], ['Rust', '#b9592c', '#f3dcc0', '#3d2a22', '#aa4f26', '#e3a27f'], ['Black', '#1f2026', '#6d707b', '#c9cbd2', '#1c1d22', '#4d5059'],
];
export const dyed = d => ({ c1: d[1], c2: d[2], c3: d[3], trim: d[4], thread: d[5] });

const CLOTHS = { top: ['cotton', 'linen', 'jersey', 'silk', 'wool'], bottom: ['cotton', 'linen', 'wool', 'denim'], over: ['melton', 'wool', 'leather'], waist: ['leather', 'satin'] };
export function shuffle(rnd = Math.random) {
  const one = a => a[Math.floor(rnd() * a.length)], full = rnd() < .3, wear = { top: one(inSlot('top').filter(k => !!GARMENTS[k].dress === full)), bottom: full ? null : one(inSlot('bottom')), over: rnd() < .35 ? one(inSlot('over')) : null, waist: rnd() < .25 ? one(inSlot('waist')) : null, shoes: rnd() < .75 ? one(inSlot('shoes')) : null }, make = {};
  for (const slot of ['top', 'bottom', 'over', 'waist']) { const k = wear[slot]; if (!k) continue; const m = make[k] = fresh(k); Object.assign(m.skin, dyed(one(DYES))); if (rnd() < .5 && slot !== 'waist') m.fabric = one(CLOTHS[slot]); if (slot !== 'waist' && slot !== 'over' && rnd() < .4) { m.skin.print = 1 + Math.floor(rnd() * 8); m.skin.shift = 0; } }
  return { wear, make, tuck: !full && rnd() < .5 };
}
