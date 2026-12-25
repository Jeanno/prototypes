// every text of the page in every language of src/words.js: draws all panels for every garment, outfit and setting on a stand-in page, and reads the texts written into main.js and index.html.
// node toile/tools/check/words.mjs; "list" also prints the texts without an entry as lines for words.js
import { registerHooks } from 'module'; import { readFileSync } from 'fs';
registerHooks({ resolve: (s, c, next) => s === 'three' ? { url: 'data:text/javascript,export class Vector3{};export class Vector4{};export class Color{}', shortCircuit: true } : next(s, c) });
class El { // just enough of an element for ui.js
  constructor(tag) { this.tagName = tag; this.childNodes = []; this.at = {}; this.style = { setProperty() {} }; this.classList = { toggle() {}, add() {} }; this.on = {}; }
  append(...k) { this.childNodes.push(...k); } replaceChildren(...k) { this.childNodes = k; } setAttribute(n, v) { this.at[n] = v; if (n === 'value' || n === 'min' || n === 'max') this[n] = v; } addEventListener(n, f) { (this.on[n] ||= []).push(f); } querySelectorAll() { return this.childNodes.flatMap(k => k instanceof El ? [k, ...k.querySelectorAll()] : []); }
}
globalThis.document = { createElement: t => new El(t), createElementNS: (_, t) => new El(t), createTextNode: s => ({ data: s }), getElementById: () => null };
const S = '../../src/', file = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const load = f => import(S + f + V), V = file('src/ui.js').match(/\?v=\w+/)[0]; // the same copies that the page's files share
const { WORDS } = await load('words.js'), { LANGS, setLanguage, t, missing } = await load('i18n.js'), P = await load('panels.js'), L = await load('looks.js'), { GARMENTS } = await load('garments.js'), { HATS } = await load('hats.js'), { SHOES } = await load('shoes.js'), { POSES, MOTIONS } = await load('poses.js'), { GRIPS } = await load('posing.js'), { VIEWS } = await load('stage.js'), { engine } = await import('./lib.mjs');
let wrong = 0; const no = s => { wrong++; console.log('!! ' + s); }, used = new Set(), langs = LANGS.length - 1;
// what each entry is looked up by, seen through a list that notes its readers
const seen = new Set(), has = Object.hasOwn; Object.hasOwn = (o, k) => { const y = has(o, k); if (o === WORDS && y) seen.add(k); return y; };
setLanguage('zh-Hant'); // in Chinese, any Latin word left in a text stands out, also one put together from parts

// ---- all panels
const base = { shape: { sex: 0, weight: 0, muscle: 0, legs: 1, head: 1, shoulders: 1 }, wear: { top: 'shirt', bottom: 'circle', over: 'coat', waist: 'belt', neck: 'scarf', hat: 'cap', shoes: 'walk' }, view: 'outfit', solo: Object.fromEntries(L.ITEMS.filter(v => v.slot).map(v => [v.key, v.first])), tuck: true, make: {}, pose: 'contrapposto', motion: null, pace: 1, wind: { w: 0, from: 60, gust: .5 }, style: { mode: 0, ink: 1, width: 1.2, tones: 4, ghost: .35 }, light: { az: -1.05, el: .78, soft: .4, key: 1.3, fill: .16, warm: .15 }, lens: 85, ground: 'auto', guides: false }, copy = x => JSON.parse(JSON.stringify(x));
const app = { S: copy(base), start: copy(base), sel: 'shirt', kind: null, joint: null, make: k => app.S.make[k] ||= L.fresh(k), worn: () => { const W = L.wearing(app.S); return Object.keys(W).filter(s => W[s]).map(s => L.keyIn(s, W[s])); }, changed: () => true, heads: () => '', stance: () => 'rest', grip: () => .3, curl: () => .3, edit() {}, change() {}, commit() {}, turn() {}, setCurl() {} };
const draw = tab => { for (const top of P.panels[tab](app).flat(4)) if (top instanceof El) for (const e of [top, ...top.querySelectorAll()]) if (e.tagName === 'input' && e.at.type === 'range') for (let i = 0; i <= 40; i++) { e.value = +e.at.min + (e.at.max - e.at.min) * i / 40; for (const f of e.on.input || []) f(); } };
for (const key of [null, ...L.KINDS.map(k => k.key)]) { app.kind = key; draw('clothes'); }
for (const k of [...Object.keys(GARMENTS), ...Object.keys(HATS).map(h => 'hat-' + h), ...Object.keys(SHOES).map(s => 'shoe-' + s)]) for (const other of [false, true]) {
  app.sel = k; app.S.make = {}; const m = app.make(k); if (GARMENTS[k]?.slot === 'top') app.S.wear.top = k; if (GARMENTS[k]?.slot === 'bottom') { app.S.wear.bottom = k; app.S.wear.top = 'tee'; }
  if (other && !k.startsWith('shoe-')) { m.fabric = m.fabric === 'linen' ? 'wool' : 'linen'; m.look.weave = 'cable'; m.skin.print = m.skin.print ? 0 : 1; m.skin.hems = 2; m.skin.stitch = 3 - m.skin.stitch; } app.S.tuck = !other; draw('fabric'); draw('fit');
}
for (const s in SHOES) t(SHOES[s].name); t('size', 'group'); app.sel = null; draw('fabric'); app.sel = 'shirt'; for (const v of L.ITEMS) { app.S.view = v.key; draw('clothes'); }
for (const j of [null, ...Object.keys(GRIPS)]) { app.joint = j && { key: j, v: [0, 0, 0] }; app.S.motion = j === 'head' ? 'walk' : null; app.S.pose = j ? {} : 'rest'; draw('pose'); }
draw('doll'); app.S.guides = true; draw('doll'); for (app.S.style.mode = 0; app.S.style.mode < 5; app.S.style.mode++) draw('draw'); app.S.light.az = 0; app.S.lens = 35; app.S.ground = 'dark'; draw('draw');
for (const g in GRIPS) t(GRIPS[g][0], 'joint'); for (const v in VIEWS) t(VIEWS[v][0], 'view');
// ---- pattern pieces, which the solver names
{ const E = engine(); E.setShape({}); E.setPose(E.rig.build(POSES.rest)); for (const type in GARMENTS) { E.dress([{ type, params: {} }], false, 'normal'); for (const { mesh } of E.list) for (const p of mesh.panels) t(p.label || p.name, 'piece'); } }
// ---- texts written into the page itself: whatever starts with a capital letter and is not a name of the browser's
const plain = s => s.replace(/&amp;/g, '&'), html = file('index.html').replace(/<head>[^]*<\/head>/, '').replace(/<(\w+)[^>]*translate="no"[^>]*>[^<]*<\/\1>/g, '');
for (const [, a, b] of html.matchAll(/(?:aria-label|title|alt)="([^"]+)"|>([^<>]*[A-Za-z][^<>]*)</g)) t(plain(a || b).trim());
const OWN = /^(Arrow\w+|Home|End|Escape|Enter|Delete|Backspace|INPUT.*|DELETE|Left|Right|Lapel|Front[LR])$/;
for (const f of ['main.js', 'panels.js', 'ui.js', 'stage.js', 'posing.js', 'looks.js']) for (const [, q] of file('src/' + f).replace(/\/\*[^]*?\*\/|^\s*\/\/.*$/gm, '').matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) if ((/^[A-Z{][a-z ]*[^]*[a-z]/.test(q) && !/^M?[\d\s.A-Za-z-]*\d/.test(q)) && !OWN.test(q) && (has(WORDS, q) || ![...seen].some(k => k.endsWith('/' + q)))) t(q);

// ---- the table
for (const [k, w] of Object.entries(WORDS)) {
  if (w.length !== langs || w.some(x => typeof x !== 'string' || !x.trim())) { no(`${k}: needs ${langs} translations`); continue; } if (!seen.has(k)) no(`${k}: no longer used`);
  const gaps = s => (s.match(/\{\w+\}/g) || []).sort().join(); w.forEach((x, i) => { if (gaps(x) !== gaps(k)) no(`${k}: ${LANGS[i + 1][0]} has other gaps`); });
}
for (const k of missing) no(`${k}: no entry in words.js`); if (process.argv[2] === 'list') for (const k of missing) console.log(`  ${JSON.stringify(k)}: [],`);
console.log(`words: ${Object.keys(WORDS).length} entries, ${langs + 1} languages, wrong ${wrong}`); process.exit(wrong ? 1 : 0);
