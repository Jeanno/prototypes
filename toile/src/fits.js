import { GARMENTS } from './garments.js?v=a3f99ee2bb';
import { HATS } from './hats.js?v=a3f99ee2bb';

/**
 * One-tap cuts. Each garment has a few rows, such as Fit, Length and Sleeves. A choice lists the Cut sliders it moves;
 * a slider it leaves out goes back to the garment's own value, so {} is the garment as designed. Rows of one garment never share a slider.
 */
const row = (key, list) => Object.fromEntries(Object.entries(list).map(([name, v]) => [name, v === null ? {} : typeof v === 'object' ? v : { [key]: v }]));
const ease = list => row('ease', list), long = list => row('length', list), arms = list => row('sleeve', list), skirt = list => row('skirt', list), turn = list => row('turn', list), gather = list => row('gather', list), flare = list => row('flare', list);
const LONG_ARMS = arms({ Short: 22, Elbow: 34, Long: null }), TILT = row('tilt', { Forward: -8, Level: null, 'Tipped back': 18 });
const PLEATS = (few, many) => row('pleats', { Wide: few, Regular: null, Narrow: many }), DEPTH = row('fullness', { Shallow: 2.4, Deep: null });

const WORN = row('undone', { Buttoned: null, 'Half open': 3, Open: 8 });

export const FITS = {
  tee: { Fit: ease({ Slim: 3, Regular: null, Relaxed: 24, Oversized: 42 }), Length: long({ Cropped: 46, Regular: null, Long: 74 }), Sleeves: arms({ Cap: 11, Short: null, Elbow: 34, Long: 58 }) },
  tank: { Fit: ease({ Fitted: null, Regular: 12, Loose: 26 }), Length: long({ Cropped: 42, Regular: null, Long: 74 }) },
  shirt: { Fit: ease({ Slim: 8, Regular: null, Relaxed: 31, Oversized: 44 }), Length: long({ Cropped: 48, Regular: null, Long: 84 }), Sleeves: LONG_ARMS },
  flannel: { Fit: ease({ Slim: 9, Regular: 18, Relaxed: null, Oversized: 46 }), Length: long({ Cropped: 50, Regular: null, Long: 86 }), Sleeves: LONG_ARMS },
  fitted: { Fit: ease({ Tight: 2, Slim: null, Regular: 14, Relaxed: 23 }), Length: long({ Cropped: 47, Regular: null, Long: 76 }), Sleeves: LONG_ARMS },
  camp: { Fit: ease({ Slim: 10, Regular: null, Oversized: 42 }), Length: long({ Cropped: 47, Regular: null, Long: 76 }), Sleeves: arms({ Cap: 13, Short: null, Elbow: 34 }) },
  grandad: { Fit: ease({ Slim: 10, Regular: null, Oversized: 42 }), Length: long({ Cropped: 50, Regular: null, Tunic: 94 }), Sleeves: LONG_ARMS },
  shirtdress: { Fit: ease({ Slim: 5, Regular: null, Relaxed: 26, Oversized: 42 }), Length: long({ Mini: 79, Knee: 89, Midi: null, Maxi: 126 }), Sleeves: arms({ Short: null, Elbow: 36, Long: 59 }) },
  sweater: { Fit: ease({ Slim: 7, Regular: null, Relaxed: 32, Oversized: 46 }), Length: long({ Cropped: 46, Regular: null, Long: 76 }), Neck: row('stand', { Crew: 2, Regular: null, High: 7 }) },
  hoodie: { Fit: ease({ Slim: 11, Regular: null, Oversized: 44 }), Length: long({ Cropped: 48, Regular: null, Long: 76 }) },
  blouse: { Fit: ease({ Slim: 10, Regular: null, Loose: 40 }), Length: long({ Cropped: 49, Regular: null, Long: 84 }), Sleeves: { Slim: { sleeveFlare: 8, puff: 1.1 }, Full: {}, Billowing: { sleeveFlare: 54, puff: 1.62 } } },
  gi: { Fit: ease({ Slim: 12, Regular: null, Loose: 40 }), Length: long({ Short: 58, Regular: null, Long: 90 }), Sleeves: arms({ Short: 22, Regular: null, Long: 62 }) },
  slip: { Fit: ease({ Slim: null, Regular: 12, Loose: 26 }), Shape: flare({ Straight: 10, 'A-line': null, Full: 130 }), Length: long({ Mini: 77, Knee: 89, Midi: null, Maxi: 130 }) },
  dress: { Shape: turn({ 'A-line': .35, Full: null, 'Extra full': 1.4 }), Length: skirt({ Mini: 38, Knee: null, Midi: 74, Maxi: 92 }), Sleeves: arms({ None: 0, Short: null, Elbow: 34, Long: 58 }) },
  empire: { Shape: gather({ Slim: 1.1, Regular: null, Full: 2.2 }), Length: skirt({ Knee: 66, Midi: 86, Floor: null }), Sleeves: arms({ Short: null, Elbow: 34, Long: 58 }) },
  gown: { Shape: turn({ Slim: .4, Full: null, Ballgown: 1.2 }), Train: row('train', { None: 0, Short: 25, Long: null, Cathedral: 90 }) },
  tiered: { Shape: gather({ Slim: 1.2, Regular: null, Full: 2.3 }), Length: skirt({ Mini: 40, Knee: 56, Midi: null, Maxi: 92 }), Sleeves: arms({ None: 0, Short: null, Long: 56 }) },
  mermaid: { 'Flare starts': { High: { rise: -30, skirt: 70 }, Middle: {}, Low: { rise: -54, skirt: 47 } }, Flare: turn({ Slight: .4, Regular: null, Wide: 1.3 }) },
  qipao: { Fit: ease({ Slim: null, Regular: 12, Loose: 24 }), Length: { Mini: { length: 78, slit: 12 }, Knee: { length: 92, slit: 20 }, 'Mid-calf': {}, Long: { length: 126, slit: 46 } }, Sleeves: arms({ Cap: null, Short: 20, Elbow: 34, Long: 56 }) },
  schoolqipao: { Fit: ease({ Slim: 8, Regular: null, Loose: 26 }), Length: long({ 'Above knee': 84, Knee: null, Midi: 106 }), Sleeves: arms({ Cap: 12, Short: null, Elbow: 34, Long: 57 }) },
  wrapdress: { Shape: flare({ Straight: 5, 'A-line': null, Full: 140 }), Length: long({ Knee: 90, Midi: null, Maxi: 130 }), Sleeves: arms({ Short: 16, 'Three-quarter': null, Long: 60 }) },
  robe: { Fit: ease({ Slim: 12, Regular: null, Oversized: 44 }), Length: long({ Knee: 90, Midi: 108, Long: null }), Sleeves: row('sleeveFlare', { Narrow: 10, Wide: null, 'Very wide': 86 }) },
  kimono: { Fit: ease({ Slim: 8, Regular: null, Loose: 30 }), Length: long({ Short: 94, Long: null }), Sleeves: row('sleeveFlare', { Narrow: 25, Regular: null, Deep: 105 }) },
  hanfu: { Fit: ease({ Slim: 8, Regular: null, Loose: 32 }), Length: long({ Midi: 106, Long: null }), Sleeves: row('sleeveFlare', { Narrow: 35, Wide: null, 'Very wide': 135 }) },
  kurta: { Fit: ease({ Slim: 6, Regular: null, Loose: 32 }), Length: { Short: { length: 74, slit: 14 }, Knee: {}, Long: { length: 122, slit: 54 } }, Sleeves: arms({ Short: 22, Elbow: 36, Long: null }) },
  chiton: { Width: row('width', { Narrow: 42, Regular: null, Wide: 76 }), Length: long({ Knee: 90, Midi: 110, Floor: null }) },
  kaftan: { Width: row('width', { Narrow: 48, Regular: null, Wide: 76 }), Length: long({ Knee: 92, Midi: 110, Floor: null }) },
  trousers: { Fit: { Slim: { ease: 3, hem: 28 }, Regular: {}, Relaxed: { ease: 16, hem: 46 }, Baggy: { ease: 26, hem: 60 } }, Length: long({ Cropped: 80, Ankle: 91, Full: null }), Rise: row('riseAt', { Low: .3, Mid: .6, High: null }) },
  jeans: { Fit: { Skinny: { ease: 0, hem: 25 }, Slim: {}, Straight: { ease: 6, hem: 41 }, Baggy: { ease: 16, hem: 58 } }, Length: long({ Cropped: 78, Full: null, Long: 106 }), Rise: row('riseAt', { Low: .3, Mid: null, High: .95 }) },
  wide: { Fit: { Straight: { hem: 54 }, Wide: {}, Palazzo: { ease: 12, hem: 120 } }, Length: long({ Cropped: 78, Ankle: 91, Full: null }) },
  shorts: { Fit: { Slim: { ease: 2, hem: 55 }, Regular: {}, Baggy: { ease: 18, hem: 84 } }, Length: long({ Short: 31, Regular: null, Knee: 54 }) },
  leggings: { Length: long({ Shorts: 38, Cropped: 74, Full: null }), Rise: row('riseAt', { Low: .3, Mid: .6, High: null }) },
  joggers: { Fit: { Slim: { ease: 6, hem: 30 }, Regular: {}, Baggy: { ease: 26, hem: 56 } }, Length: long({ Cropped: 78, Full: null }) },
  harem: { Fit: { Slim: { ease: 18, hem: 46, dropCrotch: 4 }, Regular: {}, Full: { ease: 46, hem: 86, dropCrotch: 26 } }, Length: long({ Cropped: 82, Full: null }) },
  bell: { Fit: ease({ Slim: null, Relaxed: 11 }), Flare: row('hem', { Bootcut: 46, Flared: null, Wide: 94 }), Length: long({ Cropped: 84, Full: null }) },
  hakama: { Fit: { Slim: { ease: 18, hem: 100 }, Regular: {}, Full: { ease: 42, hem: 180 } }, Length: long({ Ankle: 84, Full: null }) },
  circle: { Shape: turn({ 'A-line': .3, 'Half circle': .5, 'Full circle': null, 'Extra full': 1.6 }), Length: long({ Mini: 34, Knee: null, Midi: 72, Maxi: 92 }) },
  pencil: { Fit: ease({ Tight: 1, Regular: null, Easy: 12 }), Shape: flare({ Tapered: -5, Straight: null, 'A-line': 40 }), Length: long({ Mini: 38, Knee: null, Midi: 76 }) },
  pleats: { Length: long({ Mini: 32, Short: null, Knee: 55, Midi: 74 }), Pleats: PLEATS(14, 28), Folds: DEPTH },
  boxpleats: { Length: long({ Mini: 32, Short: null, Knee: 56, Midi: 74 }), Pleats: PLEATS(8, 18), Folds: DEPTH },
  invpleats: { Length: long({ Mini: 32, Knee: null, Midi: 74 }), Pleats: PLEATS(6, 16), Folds: DEPTH },
  accordion: { Length: long({ Mini: 34, Knee: 52, Midi: null, Maxi: 88 }), Pleats: PLEATS(30, 50) },
  gathered: { Shape: gather({ Slight: 1.4, Regular: null, Full: 2.8 }), Length: long({ Mini: 34, Knee: 54, Midi: null, Maxi: 92 }) },
  tiers: { Shape: gather({ Slight: 1.15, Regular: null, Full: 1.8 }), Length: long({ Knee: 54, Midi: 74, Maxi: null }) },
  points: { Shape: turn({ Slim: .5, Full: null, 'Extra full': 1.5 }), Length: long({ Short: 36, Knee: null, Long: 70 }) },
  hilow: { Shape: turn({ Slim: .5, Full: null, 'Extra full': 1.4 }), Length: long({ Knee: 60, Long: null }), 'Front hem': row('dip', { Slight: 20, Regular: null, High: 60 }) },
  coat: { Fit: ease({ Slim: 14, Regular: null, Oversized: 46 }), Shape: flare({ Straight: 0, 'A-line': null, Swing: 110 }), Length: long({ Short: 72, Knee: 88, Midi: null, Maxi: 124 }) },
  jacket: { Fit: ease({ Slim: 7, Regular: null, Oversized: 38 }), Length: long({ Cropped: 43, Regular: null, Long: 66 }) },
  blazer: { Fit: ease({ Slim: 8, Regular: null, Oversized: 36 }), Length: long({ Short: 55, Regular: null, Long: 82 }), Lapels: row('lapel', { Slim: 5, Regular: null, Wide: 10.5 }) },
  waistcoat: { Fit: ease({ Slim: 5, Regular: null, Loose: 24 }), Length: long({ Short: 49, Regular: null, Long: 70 }) },
  labcoat: { Fit: ease({ Slim: 11, Regular: null, Oversized: 42 }), Length: long({ Short: 78, Regular: null, Long: 118 }) },
  puffer: { Fit: ease({ Slim: 13, Regular: null, Oversized: 42 }), Length: long({ Cropped: 47, Regular: null, Long: 90 }), Filling: row('loft', { Light: .8, Regular: null, Puffy: 3 }), Sleeves: arms({ None: 0, Long: null }) },
  cardigan: { Fit: ease({ Slim: 7, Regular: null, Relaxed: 28, Oversized: 42 }), Length: long({ Short: 52, Regular: null, Long: 80 }), Neckline: row('neck', { High: 14, Regular: null, Deep: 31 }), Front: WORN },
  cropknit: { Fit: ease({ Slim: 2, Regular: null, Relaxed: 20 }), Length: long({ 'Very short': 39, Cropped: null, Waist: 52 }), Neckline: row('neck', { Round: null, Scoop: 16 }), Sleeves: arms({ Short: 20, Elbow: 34, Long: null }), Front: WORN },
  cableknit: { Fit: ease({ Regular: 18, Chunky: null, Oversized: 46 }), Length: long({ Short: 55, Regular: null, Long: 86 }), Neckline: row('neck', { High: 13, Regular: null, Deep: 31 }), Front: WORN },
  longknit: { Fit: ease({ Slim: 10, Regular: null, Oversized: 44 }), Length: long({ Hip: 76, Knee: 90, Midi: null, Maxi: 124 }), Shape: flare({ Straight: 0, Regular: null, Swing: 70 }) },
  shawlknit: { Fit: ease({ Slim: 12, Regular: null, Oversized: 44 }), Length: long({ Short: 56, Regular: null, Long: 88 }), Collar: row('lapel', { Slim: 6, Regular: null, Wide: 11 }), Front: WORN },
  trench: { Fit: ease({ Slim: 14, Regular: null, Oversized: 42 }), Shape: flare({ Straight: 0, 'A-line': null, Swing: 95 }), Length: long({ Knee: 86, Midi: null, Maxi: 124 }) },
  gownrobe: { Fit: ease({ Slim: 14, Regular: null, Oversized: 44 }), Length: long({ Short: 78, Midi: null, Long: 130 }) },
  haori: { Fit: ease({ Slim: 14, Regular: null, Loose: 44 }), Length: long({ Short: 62, Regular: null, Long: 108 }), Sleeves: row('sleeveFlare', { Narrow: 20, Regular: null, Deep: 85 }) },
  poncho: { Width: row('width', { Narrow: 48, Regular: null, Wide: 76 }), Length: long({ Short: 48, Regular: null, Long: 100 }), Hem: row('point', { Straight: null, Pointed: 30 }) },
  tabard: { Width: row('width', { Narrow: 15, Regular: null, Wide: 34 }), Length: long({ Short: 66, Regular: null, Long: 120 }) },
  cape: { Shape: turn({ Narrow: .2, Regular: null, Full: .6 }), Length: long({ Hip: 60, Knee: 92, Floor: null, Trailing: 148 }) },
  cloak: { Shape: turn({ Narrow: .45, Regular: null, Full: 1 }), Length: long({ Hip: 58, Knee: 84, Midi: null, Floor: 126 }) },
  tatters: { Shape: turn({ Narrow: .45, Regular: null, Full: 1 }), Length: long({ Hip: 60, Knee: 86, Midi: null, Floor: 128 }), Tearing: row('ragged', { Slight: 10, Regular: null, Ragged: 50 }) },
  belt: { Width: row('width', { Thin: 2.5, Regular: null, Wide: 9 }), Fit: ease({ Tight: -2, Regular: null, Loose: 6 }) },
  sash: { Width: row('width', { Narrow: 8, Regular: null, Wide: 23 }), Fit: ease({ Tight: -2, Regular: null, Loose: 5 }) },
  apron: { Length: long({ Short: 32, Regular: null, Long: 78 }), Shape: flare({ Straight: 0, Regular: null, Flared: 20 }) },
  scarf: { Length: long({ Short: 150, Regular: null, Long: 250 }), Width: row('width', { Narrow: 14, Regular: null, Wide: 36 }) },
  'hat-sun': { Brim: row('brim', { Narrow: 8, Regular: null, Wide: 18 }), Worn: TILT }, 'hat-fedora': { Brim: row('brim', { Narrow: 3.5, Regular: null, Wide: 10 }), Worn: TILT }, 'hat-bucket': { Brim: row('brim', { Narrow: 3.5, Regular: null, Wide: 8.5 }), Worn: TILT },
  'hat-cap': { Peak: row('brim', { Short: 5, Regular: null, Long: 9.5 }), Worn: TILT }, 'hat-newsboy': { Crown: row('full', { Trim: 1.5, Regular: null, Full: 5 }), Peak: row('brim', { Short: 4, Regular: null, Long: 7.5 }), Worn: TILT }, 'hat-beanie': { Crown: row('height', { Close: 10, Regular: null, Slouchy: 19 }), Worn: TILT },
};

export const cutOf = key => key.startsWith('hat-') ? HATS[key.slice(4)] : GARMENTS[key];
/** The sliders a row moves. */
export const moves = choices => [...new Set(Object.values(choices).flatMap(v => Object.keys(v)))];
/** The choice a garment's sliders match right now, or null when they were set by hand. */
export function chosen(key, row, params) {
  const c = FITS[key][row], { def } = cutOf(key), keys = moves(c);
  return Object.keys(c).find(n => keys.every(k => Math.abs((params[k] ?? def[k]) - (c[n][k] ?? def[k])) < 1e-6)) ?? null;
}
/** Moves one row's sliders, and leaves the others as they are. */
export function choose(key, row, name, params) { const c = FITS[key][row]; for (const k of moves(c)) delete params[k]; Object.assign(params, c[name]); }
