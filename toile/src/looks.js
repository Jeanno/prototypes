import { FABRICS } from './fabrics.js?v=e669e24a1b';
import { GARMENTS } from './garments.js?v=e669e24a1b';
import { SHOES } from './shoes.js?v=e669e24a1b';
import { HATS } from './hats.js?v=e669e24a1b';

export const SLOTS = [['top', 'Tops and dresses'], ['bottom', 'Skirts and trousers'], ['over', 'Outer layer'], ['waist', 'Waist'], ['neck', 'Neck'], ['hat', 'Hats'], ['shoes', 'Shoes']];
export const inSlot = slot => slot === 'shoes' ? Object.keys(SHOES) : slot === 'hat' ? Object.keys(HATS) : Object.keys(GARMENTS).filter(k => GARMENTS[k].slot === slot);
/** Shoes and hats are stored beside garments under these keys. */
export const shoeKey = k => 'shoe-' + k, hatKey = k => 'hat-' + k, keyIn = (slot, k) => slot === 'shoes' ? shoeKey(k) : slot === 'hat' ? hatKey(k) : k;
export const nameOf = k => k.startsWith('shoe-') ? SHOES[k.slice(5)].name : k.startsWith('hat-') ? HATS[k.slice(4)].name : GARMENTS[k].name;

const NONE = { top: null, bottom: null, over: null, waist: null, neck: null, hat: null, shoes: null }, SKIRTS = new Set('circle pencil pleats boxpleats invpleats accordion gathered tiers points hilow'.split(' ')), all = () => true;
/**
 * The views: one kind of item each, alone on the doll, which is how the page opens, and the whole outfit last. first: what the view opens with.
 * frame: the joint the camera looks at, how far above it, and how much it takes in, as shares of the doll's height.
 */
export const ITEMS = [
  { key: 'dress', name: 'Dress', title: 'Dresses', slot: 'top', has: k => !!GARMENTS[k].dress, first: 'dress', frame: ['pelvis', -.045, 1.14] },
  { key: 'top', name: 'Top', title: 'Tops', slot: 'top', has: k => !GARMENTS[k].dress, first: 'shirt', frame: ['neck', -.17, .68] },
  { key: 'skirt', name: 'Skirt', title: 'Skirts', slot: 'bottom', has: k => SKIRTS.has(k), first: 'circle', frame: ['pelvis', -.18, .84] },
  { key: 'trousers', name: 'Trousers', title: 'Trousers', slot: 'bottom', has: k => !SKIRTS.has(k), first: 'jeans', frame: ['pelvis', -.24, .86] },
  { key: 'coat', name: 'Coat', title: 'Coats, cardigans and capes', slot: 'over', has: all, first: 'coat', frame: ['pelvis', -.045, 1.14] },
  { key: 'belt', name: 'Belt', title: 'Belts and aprons', slot: 'waist', has: all, first: 'belt', frame: ['pelvis', 0, .56] },
  { key: 'scarf', name: 'Scarf', title: 'Scarves', slot: 'neck', has: all, first: 'scarf', frame: ['neck', -.2, .86] },
  { key: 'hat', name: 'Hat', title: 'Hats', slot: 'hat', has: all, first: 'fedora', frame: ['head', .045, .34] },
  { key: 'shoes', name: 'Shoes', title: 'Shoes', slot: 'shoes', has: all, first: 'walk', frame: ['foot', .01, .36] },
  { key: 'outfit', name: 'Full outfit' },
];
export const itemOf = S => ITEMS.find(v => v.key === S.view), inView = v => inSlot(v.slot).filter(v.has);
export const isSkirt = k => SKIRTS.has(k);
/** The view an item belongs to. */
export const homeOf = (slot, k) => ITEMS.find(v => v.slot === slot && v.has(k));
/** What the doll has on in the view that is open. */
export const wearing = S => { const v = itemOf(S); return v.slot ? { ...NONE, [v.slot]: S.solo[v.key] } : S.wear; };

const base = { c1: '#8c93a0', c2: '#eef0f4', c3: '#b5404c', trim: '#8c93a0', thread: '#c8ccd6', print: 0, scale: .09, shift: 0, stitch: 1, hems: 0, hem: '#f4f3ee' };
const dye = (c1, o = {}) => ({ ...base, c1, trim: c1, ...o });
const WOOL = { stitch: 0 };
const SKINS = {
  tee: dye('#f3f1ea', { print: 2, c2: '#2b3a63', thread: '#d2cec2' }), tank: dye('#c8473f', { thread: '#e08a80' }), shirt: dye('#f5f6f8', { c2: '#9fb2d6', thread: '#cdd2de', button: '#e9e4da' }), flannel: dye('#a8352c', { c2: '#25262e', c3: '#e9d9b8', print: 5, scale: .13, thread: '#d98f80', button: '#3a2c26' }), fitted: dye('#8fb4d9', { c2: '#f2f6fa', thread: '#c4daee', button: '#f6f7f9' }),
  camp: dye('#2f6a63', { c2: '#e9dcc0', thread: '#7fa9a2', button: '#d9c49a' }), grandad: dye('#e6dac2', { c2: '#a88f66', thread: '#c2b08e', button: '#7a5b3c' }), shirtdress: dye('#3f5f86', { c2: '#e9e4d6', thread: '#9cb3cd', button: '#efe9dc' }), sweater: dye('#d3a045', { c2: '#8a5a24', thread: '#e6c98f' }), hoodie: dye('#7e8794', { thread: '#aab1bb' }),
  slip: dye('#8b2f45', { thread: '#b06a7a' }), dress: dye('#c43c33', { c2: '#f4e6d8', thread: '#e08e84' }), robe: dye('#3f5f86', { c2: '#e9e4d6', thread: '#8ca6c4' }),
  trousers: dye('#c0ab8a', { c2: '#8b7552', thread: '#a08c6b' }), jeans: dye('#3f5c88', { thread: '#d99a4a', stitch: 2 }), wide: dye('#dcd3c0', { c2: '#a5977b', thread: '#bdb196' }), shorts: dye('#2e3c56', { thread: '#6d7a94' }),
  circle: dye('#d4603a', { c2: '#fbe9d6', thread: '#f0a586' }), pencil: dye('#4a4e59', { c2: '#8d93a1', thread: '#7d8290' }), pleats: dye('#24523f', { c2: '#8fb09b', c3: '#dcb760', print: 5, shift: .36, trim: '#1f4636', thread: '#b3cbbd' }),
  boxpleats: dye('#7a2f36', { c2: '#d9b9a6', thread: '#b27a7c' }), invpleats: dye('#5a6270', { c2: '#a9b1bf', thread: '#8c94a3' }), accordion: dye('#c7a9b8', { c2: '#f5ebf0', thread: '#e0cbd6' }),
  coat: dye('#b48e60', { c2: '#7b5c37', thread: '#8d6d45' }), jacket: dye('#3b2b27', { thread: '#6b534c' }), cape: dye('#5d2140', { thread: '#8f4d6e' }), cloak: dye('#37484f', { c2: '#71858c', thread: '#667a82' }),
  blouse: dye('#f4efe4', { c2: '#b9a37c', thread: '#d6cbb4' }), gi: dye('#f1efe8', { c2: '#9aa3b5', thread: '#cfcabc' }), empire: dye('#eef0ec', { c2: '#a9bcc9', thread: '#cdd2cb' }), gown: dye('#8f1f33', { c2: '#e7c98d', thread: '#b8586a' }),
  tiered: dye('#e3c25c', { c2: '#fbf3da', thread: '#f0dc9c' }), mermaid: dye('#1f4a46', { c2: '#6fa39a', thread: '#4c7d77' }), qipao: dye('#b3202f', { c2: '#e9c06a', trim: '#e0b45c', thread: '#c4505c', stitch: 0 }), schoolqipao: dye('#86abe4', { c2: '#f2f6fa', thread: '#a6c2ef' }), wrapdress: dye('#3a6b5a', { c2: '#e6dcc2', thread: '#7fa796' }),
  kimono: dye('#33507f', { c2: '#e8e0cf', trim: '#efe7d6', thread: '#7f97bd' }), hanfu: dye('#c7d9d4', { c2: '#4f8076', trim: '#2f5f5a', thread: '#a3bfb8' }), kurta: dye('#e9dcc3', { c2: '#a9793c', thread: '#c9a873' }), chiton: dye('#f3efe5', { c2: '#b08d4c', thread: '#d8cfba' }), kaftan: dye('#d9793b', { c2: '#fbe6c6', thread: '#efb084' }),
  leggings: dye('#25272e', { c2: '#5b606d', thread: '#565b68' }), joggers: dye('#9aa1ac', { thread: '#c1c6ce' }), harem: dye('#7b2f4a', { c2: '#e2b659', thread: '#ab6a81' }), bell: dye('#5b7ca6', { thread: '#dca55a', stitch: 2 }), hakama: dye('#2c2f3c', { c2: '#6c7183', thread: '#555a6c' }),
  gathered: dye('#6d8f5f', { c2: '#eaf0dc', thread: '#a3bd97' }), tiers: dye('#c98a94', { c2: '#fbeeee', thread: '#e2b8be' }), points: dye('#4b3a72', { c2: '#b9a5dd', thread: '#8574ad' }), hilow: dye('#25584f', { c2: '#9cc7bb', thread: '#5e8f85' }),
  blazer: dye('#39435c', { c2: '#8b96b3', thread: '#6a7593' }), waistcoat: dye('#6b5a48', { c2: '#b59f82', print: 3, thread: '#97836c' }), labcoat: dye('#f7f8fa', { c2: '#b6c2d6', thread: '#d3d9e4' }), puffer: dye('#d8582f', { c2: '#2b2f3c', trim: '#2f3340', thread: '#ee9474' }), cardigan: dye('#7d9272', { c2: '#e7e3cf', thread: '#a8b89f', button: '#5d4a38', ...WOOL }), cropknit: dye('#e3a9ad', { c2: '#fbeee9', thread: '#f0cccd', button: '#f7f1e8', ...WOOL }), cableknit: dye('#e9dfc9', { c2: '#b59a6e', thread: '#cbbd9d', button: '#6b4a30', ...WOOL }), longknit: dye('#8a7f78', { c2: '#d9d0c6', thread: '#aca29b', ...WOOL }), shawlknit: dye('#3a4a63', { c2: '#c9b48a', thread: '#6c7d97', button: '#7a5636', ...WOOL }), trench: dye('#c9b189', { c2: '#8f7646', thread: '#a58d62', stitch: 2 }),
  gownrobe: dye('#4d6a93', { c2: '#dfe6f0', thread: '#8aa1c2' }), haori: dye('#6a3346', { c2: '#e6c47d', trim: '#4f2434', thread: '#a06a7e' }), poncho: dye('#b4552f', { c2: '#efd9ae', c3: '#2f4a5b', print: 1, thread: '#de9a78' }), tabard: dye('#2e4d85', { c2: '#e6bf5a', thread: '#6f8abb' }), tatters: dye('#54504c', { c2: '#8e877e', thread: '#7a746c' }),
  apron: dye('#d9c7a5', { c2: '#8c5a35', trim: '#c9b48d', thread: '#a88f66' }), scarf: dye('#b63a35', { c2: '#f0dfc0', c3: '#2b3a63', print: 5, thread: '#dc8f86' }),
  belt: dye('#6d452c', { thread: '#c79b6a' }), sash: dye('#d8a53f', { c2: '#8a4a2b', thread: '#f0cf85' }),
};
const HAT_SKINS = { sun: dye('#dcc28e', { trim: '#3a2f2a', thread: '#b99a62', stitch: 0 }), fedora: dye('#5f4a3c', { trim: '#2a2422', thread: '#8a6f5c', stitch: 0 }), bucket: dye('#7d8a5c', { thread: '#b3bd95' }), cap: dye('#2b3a63', { thread: '#8d9ab5' }), newsboy: dye('#46474b', { c2: '#94918a', print: 9, scale: .026, thread: '#77767a' }), beanie: dye('#c4583a', { thread: '#e09a84', stitch: 0 }) };
export const fresh = type => type.startsWith('hat-') ? { params: {}, fabric: HATS[type.slice(4)].fabric, mat: {}, look: {}, skin: { ...HAT_SKINS[type.slice(4)] } } : type.startsWith('shoe-') ? { skin: { ...SHOES[type.slice(5)].skin } } : { params: {}, fabric: GARMENTS[type].fabric, mat: {}, look: {}, skin: { ...SKINS[type] } };
export const lookOf = m => ({ ...FABRICS[m.fabric].look, ...m.look });

const plain = (c, thread) => ({ c1: c, trim: c, thread, print: 0 });
/** Ways to browse: what each kind of clothing is good for drawing, and the pieces in it. */
export const KINDS = [
  ['daily', 'Everyday', 'tee tank shirt flannel camp fitted grandad shirtdress schoolqipao sweater hoodie dress trousers jeans bell wide shorts circle pleats boxpleats invpleats cardigan cropknit cableknit longknit shawlknit belt scarf'], ['tailored', 'Tailored', 'shirt fitted shirtdress blazer waistcoat trousers pencil boxpleats invpleats trench coat belt'], ['gathered', 'Gathers and tiers', 'blouse empire tiered gathered tiers harem apron'],
  ['gowns', 'Gowns', 'gown mermaid slip dress empire hilow accordion cape'], ['draped', 'Draped and wrapped', 'wrapdress chiton kaftan points hilow poncho scarf sash'], ['asia', 'East and South Asian', 'kimono haori hakama gi hanfu qipao schoolqipao kurta sash'],
  ['past', 'Historical', 'chiton empire blouse tabard waistcoat cape tiers'], ['hoods', 'Hoods and scarves', 'hoodie scarf poncho cloak'], ['sport', 'Sport and stretch', 'tee tank leggings joggers shorts gi hoodie puffer'],
  ['work', 'Workwear', 'labcoat apron shirt flannel trousers jeans jacket tee'], ['outer', 'Outerwear', 'coat trench puffer jacket poncho cape cloak cardigan cableknit longknit shawlknit scarf'], ['lounge', 'Sleep and lounge', 'gownrobe slip robe camp grandad wide kaftan joggers cardigan longknit shawlknit'], ['fantasy', 'Fantasy', 'tatters cloak tabard robe hanfu cape harem hilow sash belt'],
].map(([key, name, list]) => ({ key, name, has: new Set(list.split(' ')) }));

export const OUTFITS = [
  { name: 'Circle skirt', star: 1, kind: 'daily', wear: { top: 'shirt', bottom: 'circle', shoes: 'walk' }, tuck: true },
  { name: 'Plaid skirt', star: 1, kind: 'daily', wear: { top: 'shirt', bottom: 'pleats', shoes: 'walk' }, tuck: true },
  { name: 'Weekend', star: 1, kind: 'daily hoods', wear: { top: 'hoodie', bottom: 'jeans', shoes: 'run' } },
  { name: 'Flannel and jeans', star: 1, kind: 'daily work', wear: { top: 'flannel', bottom: 'jeans', shoes: 'walk' } },
  { name: 'Camp shirt', kind: 'daily lounge', wear: { top: 'camp', bottom: 'shorts', shoes: 'run' } },
  { name: 'Office', kind: 'tailored', wear: { top: 'fitted', bottom: 'pencil', shoes: 'walk' }, tuck: true },
  { name: 'Shirt dress and belt', kind: 'daily tailored', wear: { top: 'shirtdress', waist: 'belt', shoes: 'walk' } },
  { name: 'Red dress', kind: 'daily gowns', wear: { top: 'dress' } },
  { name: 'Linen summer', kind: 'daily', wear: { top: 'tank', bottom: 'wide' }, tuck: true, make: { tank: { skin: plain('#2f4a6b', '#6f88a6') } } },
  { name: 'Three-piece suit', star: 1, kind: 'tailored', wear: { top: 'shirt', bottom: 'trousers', over: 'waistcoat', shoes: 'walk' }, tuck: true, make: { trousers: { fabric: 'wool', skin: { ...plain('#6b5a48', '#97836c'), c2: '#b59f82', print: 3 } } } },
  { name: 'Blazer', kind: 'tailored', wear: { top: 'tee', bottom: 'trousers', over: 'blazer', shoes: 'walk' }, make: { tee: { skin: plain('#f3f1ea', '#d2cec2') }, trousers: { fabric: 'wool', skin: plain('#39435c', '#6a7593') } } },
  { name: 'Trench coat', kind: 'tailored outer', wear: { top: 'sweater', bottom: 'trousers', over: 'trench', shoes: 'walk' }, make: { sweater: { skin: plain('#33353d', '#666a76') }, trousers: { fabric: 'wool', skin: plain('#4b4f5c', '#6c7180') } } },
  { name: 'Poet', kind: 'gathered past', wear: { top: 'blouse', bottom: 'trousers', shoes: 'walk' }, tuck: true, make: { trousers: { fabric: 'wool', skin: plain('#33302f', '#605b58') } } },
  { name: 'Smock dress', kind: 'gathered', wear: { top: 'tiered', shoes: 'walk' } },
  { name: 'Tiered skirt', star: 1, kind: 'gathered', wear: { top: 'tank', bottom: 'tiers' }, tuck: true, make: { tank: { skin: plain('#f4efe4', '#d6cbb4') } } },
  { name: 'Ballgown', star: 1, kind: 'gowns', wear: { top: 'gown' } },
  { name: 'Mermaid gown', kind: 'gowns', wear: { top: 'mermaid' } },
  { name: 'Slip', kind: 'gowns lounge', wear: { top: 'slip' } },
  { name: 'Wrap dress', kind: 'draped', wear: { top: 'wrapdress', shoes: 'walk' } },
  { name: 'Handkerchief skirt', kind: 'draped', wear: { top: 'tank', bottom: 'points' }, tuck: true, make: { tank: { skin: plain('#25272e', '#565b68') } } },
  { name: 'Kaftan', kind: 'draped lounge', wear: { top: 'kaftan' } },
  { name: 'Kimono and obi', star: 1, kind: 'asia', wear: { top: 'kimono', waist: 'sash' }, make: { sash: { fabric: 'brocade' } } },
  { name: 'Gi and hakama', kind: 'asia sport', wear: { top: 'gi', bottom: 'hakama' }, tuck: true },
  { name: 'Hanfu', star: 1, kind: 'asia fantasy', wear: { top: 'hanfu', waist: 'sash' }, make: { sash: { params: { width: 9 }, skin: plain('#2f5f5a', '#6b9a92') } } },
  { name: 'Qipao', kind: 'asia gowns', wear: { top: 'qipao' } },
  { name: 'School qipao', kind: 'asia daily', wear: { top: 'schoolqipao', shoes: 'walk' }, make: { 'shoe-walk': { skin: { c1: '#24252a', c2: '#1b1c20', c3: '#2e2f35', c4: '#17181b', lace: '#24252a', lining: '#5b5d66' } } } },
  { name: 'Kurta', kind: 'asia', wear: { top: 'kurta', bottom: 'wide' }, make: { wide: { skin: plain('#f1ebdc', '#cfc6af') } } },
  { name: 'Chiton', star: 1, kind: 'past draped', wear: { top: 'chiton', waist: 'belt' }, make: { belt: { params: { width: 3 } } } },
  { name: 'Regency gown', kind: 'past gathered', wear: { top: 'empire' } },
  { name: 'Tabard', kind: 'past fantasy', wear: { top: 'sweater', bottom: 'leggings', over: 'tabard', shoes: 'walk' }, make: { sweater: { fabric: 'linen', skin: plain('#cbbd9f', '#a3946f') } } },
  { name: 'Scarf and coat', star: 1, kind: 'hoods outer', wear: { top: 'sweater', bottom: 'trousers', over: 'coat', neck: 'scarf', shoes: 'walk' }, make: { trousers: { fabric: 'wool', skin: plain('#4b4f5c', '#6c7180') } } },
  { name: 'Morning run', star: 1, kind: 'sport', wear: { top: 'tee', bottom: 'shorts', shoes: 'run' }, make: { tee: { skin: plain('#e8573f', '#f39a87') } } },
  { name: 'Warm-up', kind: 'sport', wear: { top: 'tank', bottom: 'leggings', shoes: 'run' }, make: { tank: { fabric: 'lycra', skin: plain('#4fb0a5', '#93d3cb') } } },
  { name: 'Joggers', kind: 'sport lounge', wear: { top: 'tee', bottom: 'joggers', shoes: 'run' }, make: { tee: { skin: plain('#2e3c56', '#6d7a94') } } },
  { name: 'Lab coat', kind: 'work', wear: { top: 'shirt', bottom: 'trousers', over: 'labcoat', shoes: 'walk' }, tuck: true, make: { shirt: { skin: plain('#a9c3dd', '#d2e0ee') }, trousers: { skin: plain('#4b4f5c', '#6c7180') } } },
  { name: 'Baker', kind: 'work', wear: { top: 'tee', bottom: 'jeans', waist: 'apron', shoes: 'run' }, make: { tee: { skin: plain('#f3f1ea', '#d2cec2') } } },
  { name: 'Puffer', star: 1, kind: 'outer sport', wear: { top: 'tee', bottom: 'jeans', over: 'puffer', shoes: 'run' }, make: { tee: { skin: plain('#f3f1ea', '#d2cec2') } } },
  { name: 'Rider', kind: 'outer work', wear: { top: 'tee', bottom: 'jeans', over: 'jacket', shoes: 'walk' }, make: { tee: { skin: plain('#f3f1ea', '#d2cec2') } } },
  { name: 'Poncho', kind: 'outer hoods', wear: { top: 'shirt', bottom: 'jeans', over: 'poncho', shoes: 'walk' } },
  { name: 'Dressing gown', kind: 'lounge', wear: { top: 'tee', bottom: 'wide', over: 'gownrobe' }, make: { tee: { skin: plain('#e9e4d6', '#cfc6af') } } },
  { name: 'Robe and sash', kind: 'fantasy lounge', wear: { top: 'robe', waist: 'sash' } },
  { name: 'Traveller', kind: 'fantasy hoods', wear: { top: 'shirt', bottom: 'trousers', over: 'cloak', shoes: 'walk' }, tuck: true },
  { name: 'Wanderer', star: 1, kind: 'fantasy', wear: { top: 'robe', waist: 'belt', over: 'tatters' }, make: { robe: { params: { length: 104 }, skin: plain('#7c6a52', '#a8977d') } } },
];

/** Dye sets: main, second, line, trim, thread. */
export const DYES = [
  ['Navy', '#2b3a63', '#8d9ab5', '#b5404c', '#2b3658', '#b9c2d6'], ['Madder', '#a8352c', '#f0d9c4', '#2d2a35', '#8f2a24', '#dd8f84'], ['Ochre', '#d2a03f', '#7a4d22', '#f6ead0', '#c08f33', '#eed08d'], ['Ecru', '#efe6d3', '#b7a580', '#8a4636', '#e4d8bf', '#c6b793'],
  ['Forest', '#2f5445', '#c9b26a', '#a33b34', '#284a3c', '#7fa08f'], ['Charcoal', '#3b3d45', '#8b8f9b', '#d6d8de', '#33353c', '#74777f'], ['Rose', '#dc9aa4', '#f8e9ea', '#94404f', '#d38b96', '#f1cad0'], ['White', '#f6f7f9', '#9fb2d6', '#b5404c', '#f6f7f9', '#cdd2de'],
  ['Sky', '#7fa9cf', '#f2f6fa', '#28456b', '#749fc6', '#c4daee'], ['Plum', '#5a2647', '#c99ab4', '#e6c56b', '#4e203d', '#94607f'], ['Rust', '#b9592c', '#f3dcc0', '#3d2a22', '#aa4f26', '#e3a27f'], ['Black', '#1f2026', '#6d707b', '#c9cbd2', '#1c1d22', '#4d5059'],
];
export const dyed = d => ({ c1: d[1], c2: d[2], c3: d[3], trim: d[4], thread: d[5] });

const CLOTHS = { top: ['cotton', 'linen', 'jersey', 'silk', 'wool'], bottom: ['cotton', 'linen', 'wool', 'denim'], over: ['melton', 'wool', 'tweed'], waist: ['leather', 'satin'], neck: ['wool', 'silk', 'linen'] };
export function shuffle(rnd = Math.random) {
  const one = a => a[Math.floor(rnd() * a.length)], full = rnd() < .3, wear = { top: one(inSlot('top').filter(k => !!GARMENTS[k].dress === full)), bottom: full ? null : one(inSlot('bottom')), over: rnd() < .35 ? one(inSlot('over')) : null, waist: rnd() < .25 ? one(inSlot('waist')) : null, neck: rnd() < .15 ? 'scarf' : null, hat: rnd() < .2 ? one(inSlot('hat')) : null, shoes: rnd() < .75 ? one(inSlot('shoes')) : null }, make = {};
  for (const slot of ['top', 'bottom', 'over', 'waist', 'neck']) { const k = wear[slot]; if (!k) continue; const m = make[k] = fresh(k); Object.assign(m.skin, dyed(one(DYES))); if (rnd() < .5 && slot !== 'waist' && !['leggings', 'puffer', 'qipao', 'mermaid'].includes(k)) m.fabric = one(CLOTHS[slot]); if (slot !== 'waist' && slot !== 'over' && rnd() < .4) { m.skin.print = 1 + Math.floor(rnd() * 8); m.skin.shift = 0; } }
  return { wear, make, tuck: !full && rnd() < .5 };
}
