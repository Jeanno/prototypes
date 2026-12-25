import { Body } from './body.js?v=75ac712c34';
import { Rig, ANCHOR, clonePose } from './pose.js?v=75ac712c34';
import { POSES, MOTIONS } from './poses.js?v=75ac712c34';
import { GARMENTS } from './garments.js?v=75ac712c34';
import { FABRICS } from './fabrics.js?v=75ac712c34';
import { SHOES } from './shoes.js?v=75ac712c34';
import { HATS } from './hats.js?v=75ac712c34';
import { View, PRINTS } from './view.js?v=75ac712c34';
import { Playback } from './playback.js?v=75ac712c34';
import { Stage, LENSES, VIEWS } from './stage.js?v=75ac712c34';
import { Posing, GRIPS } from './posing.js?v=75ac712c34';
import { panels, pieces, TABS, PARTS, WEAVES } from './panels.js?v=75ac712c34';
import { fresh, lookOf, shoeKey, hatKey, keyIn, shuffle, ITEMS, itemOf, homeOf, inView, wearing } from './looks.js?v=75ac712c34';
import { h, icon, chips, off } from './ui.js?v=75ac712c34';
import { t, fill, inside, LANGS, language, setLanguage, preferred, remember, adopt, relabel, attribute } from './i18n.js?v=75ac712c34';
import { clamp } from './math.js?v=75ac712c34';

const $ = id => document.getElementById(id), copy = x => JSON.parse(JSON.stringify(x)), same = (a, b) => JSON.stringify(a) === JSON.stringify(b), KEY = 'toile-1', V = new URL(import.meta.url).search; // the version tools/stamp.mjs gave this file
const START = {
  shape: { sex: 0, weight: 0, muscle: 0, legs: 1, head: 1, shoulders: 1 }, wear: { top: 'shirt', bottom: 'circle', over: null, waist: null, neck: null, hat: null, shoes: 'walk' }, view: 'dress', alone: 'dress', solo: Object.fromEntries(ITEMS.filter(v => v.slot).map(v => [v.key, v.first])), tuck: true, make: {}, pose: 'contrapposto', motion: null, pace: 1,
  wind: { w: 0, from: 60, gust: .5 }, style: { mode: 0, ink: 1, width: 1.2, tones: 4, ghost: .35 }, light: { az: -1.05, el: .78, soft: .4, key: 1.3, fill: .16, warm: .15 }, lens: 85, ground: 'auto', guides: false,
};
/** The parts of the state that the settings tabs change, besides each garment's own in make. */
const SETTINGS = ['shape', 'wind', 'style', 'light', 'tuck', 'pose', 'motion', 'pace', 'lens', 'ground', 'guides'];
const PAPER = { auto: ['#dfe5ee', '#fbfcfd'], warm: ['#e6dac6', '#faf5ea'], grey: ['#9a9da6', '#c3c5cb'], dark: ['#3a3f4a', '#5d6370'] };

/** What a stored value may be: [lowest, highest, whole], a list of words, or a pattern. */
const DYE = /^#[0-9a-f]{6}$/i, RULES = {
  shape: { sex: [0, 1], weight: [-1, 1], muscle: [-1, 1], legs: [.85, 1.3], head: [.75, 1.35], shoulders: [.88, 1.2] }, wind: { w: [0, 9], from: [0, 360], gust: [0, 1] },
  style: { mode: [0, 4, 1], ink: [0, 1], width: [.5, 3], tones: [2, 7, 1], ghost: [0, 1] }, light: { az: [-99, 99], el: [.1, 1.5], soft: [0, 1], key: [0, 1.6], fill: [0, 1.2], warm: [-.6, 1] },
  mat: { density: [.02, 1], bend: [3e-7, 6e-4], stretch: [40, 4000], shear: [8, 1100], thick: [3e-4, .008], mu: [.01, 1], crease: [0, 2] }, look: { rough: [0, 1], gloss: [0, 1], sheen: [0, 1.6], alpha: [.1, 1], depth: [0, 1], weave: WEAVES.map(w => w[0]) },
  skin: { c1: DYE, c2: DYE, c3: DYE, c4: DYE, lace: DYE, lining: DYE, trim: DYE, thread: DYE, button: DYE, print: [0, PRINTS.length - 1, 1], scale: [.01, .4], shift: [0, 1], stitch: [0, 2, 1], hems: [0, 2, 1], hem: DYE }, cam: { az: [-999, 999], el: [-.6, 1.45], span: [.18, 5], x: [-1.5, 2.4], y: [-1.5, 2.4], z: [-1.5, 2.4] },
};
const has = Object.hasOwn, nums = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
/** Copies the values that pass their rule from one object to another. */
function sift(to, from, rules) {
  for (const n in from) { if (!has(rules, n)) continue; const r = rules[n], x = from[n]; if (r instanceof RegExp ? r.test(x) : Number.isFinite(r[0]) ? Number.isFinite(x) : r.includes(x)) to[n] = Number.isFinite(r[0]) ? clamp(r[2] ? Math.round(x) : x, r[0], r[1]) : x; } return to;
}
function remake(k, m) {
  const o = fresh(k); sift(o.skin, m?.skin, RULES.skin); const G = k.startsWith('hat-') ? HATS[k.slice(4)] : GARMENTS[k]; if (!G) return o; if (has(FABRICS, m?.fabric)) o.fabric = m.fabric;
  sift(o.params, m?.params, Object.fromEntries(G.params.map(p => [p.key, [p.min, p.max]]))); sift(o.mat, m?.mat, RULES.mat); sift(o.look, m?.look, RULES.look); return o;
}
const standing = p => typeof p === 'string' ? has(POSES, p) : !!p?.q && nums(p.offset, 3) && nums([p.curlL, p.curlR], 2) && Object.values(p.q).every(q => nums(q, 4));
/** The pleated skirt's first colours, navy. Opening the Fabric tab stores a garment's colours, so an unchanged copy may still be kept in the browser. */
const NAVY = { c1: '#2b3a63', c2: '#8d9ab5', c3: '#b5404c', trim: '#2b3658', thread: '#b9c2d6' };
/** Fills gaps in a stored state, and drops anything this version does not know. */
function mend(s) {
  const dyed = s?.make?.pleats?.skin; if (dyed && Object.keys(NAVY).every(k => dyed[k] === NAVY[k])) for (const k in NAVY) dyed[k] = fresh('pleats').skin[k];
  // someone who never changed the first version's outfit or light gets today's
  if (s?.wear?.top === 'shirt' && s.wear.bottom === 'pleats' && !s.wear.over && !s.wear.waist && !s.wear.neck && ['shirt', 'pleats'].every(k => !s.make?.[k] || same(remake(k, s.make[k]), fresh(k)))) s.wear = START.wear;
  if (s?.light?.az === -.7 && s.light.el === .85 && s.light.key === 1 && s.light.fill === .5) s.light = START.light;
  const o = copy(START); for (const k of ['shape', 'wind', 'style', 'light']) sift(o[k], s?.[k], RULES[k]);
  if (typeof s?.wear === 'object' && s.wear) for (const k in o.wear) { const w = s.wear[k]; o.wear[k] = (k === 'shoes' ? has(SHOES, w) : k === 'hat' ? has(HATS, w) : has(GARMENTS, w) && GARMENTS[w].slot === k) ? w : null; }
  if (ITEMS.some(v => v.key === s?.view)) o.view = s.view; if (ITEMS.some(v => v.slot && v.key === s?.alone)) o.alone = s.alone; if (itemOf(o).slot) o.alone = o.view; for (const v of ITEMS) if (v.slot && inView(v).includes(s?.solo?.[v.key])) o.solo[v.key] = s.solo[v.key];
  for (const k in s?.make) if (has(GARMENTS, k) || (k.startsWith('hat-') && has(HATS, k.slice(4))) || (k.startsWith('shoe-') && has(SHOES, k.slice(5)))) o.make[k] = remake(k, s.make[k]);
  if (standing(s?.pose)) o.pose = s.pose; if (has(POSES, s?.stance)) o.stance = s.stance; if (has(MOTIONS, s?.motion)) o.motion = s.motion; if (LENSES.includes(s?.lens)) o.lens = s.lens; if (has(PAPER, s?.ground)) o.ground = s.ground;
  for (const k of ['tuck', 'guides']) if (typeof s?.[k] === 'boolean') o[k] = s[k]; return sift(o, s, { pace: [.2, 1.6] });
}
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }, keep = () => { try { localStorage.setItem(KEY, JSON.stringify({ ...app.S, cam: stage.cam, follow: !!stage.follow, tab })); } catch {} };

const isPart = t => PARTS.some(p => p[0] === t), tabOf = t => isPart(t) ? 'clothes' : t; // tab holds the open part when the Clothes tab is open, part the one it was last left on
let body, rig, view, stage, posing, post, sent = null, tab = 'clothes', part = 'clothes', last = null, laid = null, shown = -1, frozen = false, past = [], future = [], pieceLists = [], busy = false;

const app = {
  S: null, sel: null, joint: null, kind: null, start: START,
  make: k => app.S.make[k] ||= fresh(k),
  worn: () => { const W = wearing(app.S); return ['top', 'bottom', 'over', 'waist', 'neck', 'hat', 'shoes'].filter(s => W[s]).map(s => keyIn(s, W[s])); },
  /** A slider is moving: show it, but leave the panel and the undo list alone. */
  edit(f) { f(); sync(); },
  commit() { const now = JSON.stringify(app.S); if (now !== past.at(-1)) { past.push(now); if (past.length > 120) past.shift(); future = []; } keep(); app.draw(); },
  change(f) { f(); sync(true); app.commit(); },
  /** Everything the settings tabs hold goes back to how the page first shows it. What the doll has on, and the camera, stay. */
  resetAll() { app.change(() => { const s = app.S, o = copy(START); for (const k of SETTINGS) s[k] = o[k]; s.make = {}; delete s.stance; app.joint = null; }); say('All settings are reset. Undo brings yours back.'); },
  changed() { const s = app.S; return SETTINGS.some(k => !same(s[k], START[k])) || Object.keys(s.make).some(k => !same(s.make[k], fresh(k))); },
  draw() { drawPanel(); }, tab(t) { tab = t; if (isPart(t)) part = t; keep(); app.draw(); shelf(); },
  wear(slot, k) {
    const S = app.S; if (itemOf(S).slot) { const v = homeOf(slot, k), moved = v.key !== S.view; S.solo[v.key] = k; S.view = S.alone = v.key; app.sel = keyIn(slot, k); app.change(() => {}); if (moved) aim(); return; }
    const W = app.S.wear; W[slot] = k; if (slot === 'top' && GARMENTS[k]?.dress) W.bottom = null; if (slot === 'bottom' && k && GARMENTS[W.top]?.dress) W.top = 'tee';
    app.sel = k ? keyIn(slot, k) : app.sel; app.change(() => {});
  },
  /** Opens the view of one kind of item, or of the whole outfit. Not a step to undo: it changes what is looked at, not what was made. */
  open(k) { if (k === app.S.view) return; app.S.view = k; if (itemOf(app.S).slot) app.S.alone = k; const l = app.worn(); app.sel = l[0] || null; app.joint = null; sync(); past[past.length - 1] = JSON.stringify(app.S); aim(); keep(); app.draw(); shelf(); },
  /** From the outfit to one of the things in it. */
  focus(key) { const W = wearing(app.S), slot = Object.keys(W).find(s => W[s] && keyIn(s, W[s]) === key), v = homeOf(slot, W[slot]); app.S.solo[v.key] = W[slot]; app.open(v.key); },
  toOutfit() { const v = itemOf(app.S), k = app.S.solo[v.key]; app.S.view = 'outfit'; app.wear(v.slot, k); aim(); },
  outfit(o) {
    const S = app.S; S.wear = { top: null, bottom: null, over: null, waist: null, neck: null, hat: null, shoes: null, ...o.wear }; S.tuck = !!o.tuck; const list = app.worn(); for (const k of list) { const e = o.make?.[k], f = fresh(k); S.make[k] = { ...f, ...e, skin: { ...f.skin, ...e?.skin } }; }
    app.sel = list[0]; app.change(() => {});
  },
  shuffle: () => app.outfit(shuffle()),
  heads() { return fill('{cm} cm tall, {n} heads.', { cm: (body.height * 100).toFixed(0), n: (body.height / headUnit()).toFixed(1) }); },
  view(k) { stage.look(k); },

  // ---- posing
  current: () => last?.pose ? clonePose(last.pose) : poseOf(app.S),
  /** The pose the doll is heading for, which it may not have reached yet. */
  aim: () => app.S.motion ? app.current() : poseOf(app.S),
  /** The named pose that the doll's own pose started from. */
  stance: () => typeof app.S.pose === 'string' ? app.S.pose : app.S.stance || START.pose,
  grip: (k, s) => rig.build(POSES[k])['curl' + s] ?? .3,
  settle(P) { const k = app.S.stance = app.stance(); app.S.pose = alike(P, rig.build(POSES[k])) ? k : P; app.S.motion = null; sent.pose = copy(app.S.pose); sent.motion = null; },
  pick(k) { posing.begin(app.aim()); app.joint = { key: k, v: [0, 0, 0] }; setMode('pose'); app.draw(); },
  turn(i, x) { const j = app.joint; j.v[i] = x; app.live(posing.turn(GRIPS[j.key][1], j.v)); },
  live(P) { thaw(); app.next = P; send('pose', () => post({ t: 'pose', pose: P, live: true })); },
  turned() { const j = app.joint; if (app.next) { app.settle(app.next); app.next = null; } app.commit(); app.joint = j; app.draw(); },
  curl: s => app.aim()['curl' + s] ?? .3,
  setCurl(s, x) { const P = app.next ||= app.aim(); P['curl' + s] = x; app.live(P); if (app.joint) { posing.begin(P); app.joint.v = [0, 0, 0]; } },
  mirror() { const P = posing.mirror(app.aim()); app.joint = null; app.change(() => { app.S.stance = app.stance(); app.S.pose = P; app.S.motion = null; }); },
  hold() { const P = app.current(); app.change(() => { app.S.stance = app.stance(); app.S.pose = P; app.S.motion = null; }); },
};
const alike = (a, b) => { const near = (x, y) => x === y || Math.abs((x ?? 0) - (y ?? 0)) < 1e-4; return Object.keys({ ...a.q, ...b.q }).every(k => a.q[k] && b.q[k] && a.q[k].every((x, i) => near(x, b.q[k][i]))) && ['curlL', 'curlR'].every(k => near(a[k], b[k])); };
const poseOf = s => typeof s.pose === 'string' ? rig.build(POSES[s.pose]) : clonePose(s.pose);

/** Sends the worker at most one message of a kind every 90 ms while a slider moves, or as often as every says. */
const queue = {}; function send(kind, f, every = 90) { const q = queue[kind] ||= { t: 0, id: 0 }; clearTimeout(q.id); const wait = q.t + every - performance.now(); if (wait <= 0) { q.t = performance.now(); f(); } else q.id = setTimeout(() => { q.t = performance.now(); f(); }, wait); }
const drop = kind => clearTimeout(queue[kind]?.id);

const items = s => ['bottom', 'top', 'waist', 'over', 'neck'].map(k => wearing(s)[k]).filter(Boolean).map(type => { const m = app.make(type); return { type, params: m.params, fabric: m.fabric, mat: m.mat }; });
const gale = w => { const a = w.from * Math.PI / 180; return { w: [Math.sin(a) * w.w, 0, -Math.cos(a) * w.w], gust: w.gust }; };
function thaw() { if (frozen) { frozen = false; post({ t: 'freeze', on: false }); bar(); } }

/** Compares the state with what was last sent, and sends the difference. jump: not a slider on its way, so new sizes may be far from the old ones; the clothes are then put on afresh, as cloth cut much smaller in place can end up tangled. */
function sync(jump) {
  const s = app.S, o = sent, W = wearing(s), list = items(s), now = { ...copy(s), wear: { ...W }, list: copy(list), skins: copy(app.worn().map(k => [k, app.make(k).skin, app.make(k).look, app.make(k).fabric])) };
  if (!app.worn().includes(app.sel)) app.sel = app.worn()[0] || null;
  if (!o) { reshape(s.shape); post({ t: 'set', shape: s.shape, items: list, tuck: s.tuck, quality: 'normal', pose: poseOf(s), motion: s.motion, pace: s.pace, wind: gale(s.wind), detail: true, shoes: W.shoes }); shoe(); }
  else {
    if (!same(s.shape, o.shape)) { thaw(); reshape(s.shape); send('shape', () => { const S = app.S; post({ t: 'shape', shape: copy(S.shape) }); if (typeof S.pose === 'string' && !S.motion) post({ t: 'pose', pose: poseOf(S), live: true }); }, 16); // a named pose holds the arms to suit the shoulders
      clearTimeout(app.cobbler); app.cobbler = setTimeout(shoe, 160); const e = $('heads'); if (e) e.textContent = app.heads(); }
    if (!same(list.map(i => i.type), o.list.map(i => i.type)) || s.tuck !== o.tuck || jump && !same(list.map(i => i.params), o.list.map(i => i.params))) { thaw(); drop('alter'); post({ t: 'dress', items: list, tuck: s.tuck }); } else if (!same(list, o.list)) { thaw(); send('alter', () => post({ t: 'alter', items: items(app.S) })); }
    if (W.shoes !== o.wear.shoes) { thaw(); post({ t: 'shoes', type: W.shoes }); shoe(); } else if (W.hat !== o.wear.hat || !same(hatOf(W), o.hat)) hat();
    if (!same(s.pose, o.pose) || s.motion !== o.motion) { thaw(); drop('pose'); app.joint = null; s.motion ? post({ t: 'motion', name: s.motion, pace: s.pace }) : post({ t: 'pose', pose: poseOf(s) }); } else if (s.pace !== o.pace) post({ t: 'motion', pace: s.pace });
    if (!same(s.wind, o.wind)) { thaw(); post({ t: 'wind', ...gale(s.wind) }); }
    if (!same(now.skins, o.skins)) { paint(); const k = W.shoes && shoeKey(W.shoes); if (k && W.shoes === o.wear.shoes) view.dye(app.make(k).skin); }
  }
  if (!same(s.style, o?.style)) view.look('style', s.style); if (!same(s.light, o?.light)) view.look('light', s.light);
  if (s.lens !== o?.lens) { stage.cam.lens = s.lens; stage.apply(); } if (s.ground !== o?.ground) ground(); if (s.guides !== o?.guides) stage.moved = true;
  now.hat = copy(hatOf(W)); sent = now;
}
function reshape(shape) { body.shape(shape); rig ? rig.refresh() : rig = new Rig(body); posing ||= new Posing(rig); unit = 0; stage.moved = true; }
const hatOf = W => W.hat ? app.make(hatKey(W.hat)).params : null;
/** Shoes and hats are built on the doll as it is now, so both are made again when it changes shape. */
function shoe() { const t = wearing(app.S).shoes; view.shoes(t, t && app.make(shoeKey(t)).skin); hat(); }
function hat() { const W = wearing(app.S); view.hat(W.hat, hatOf(W)); paint(); }
/** Brings the open kind of item to the top of the Clothes tab. */
function shelf() { const e = tab === 'clothes' && $('shelf-' + app.S.view); $('body').scrollTop = e ? e.offsetTop - $('body').offsetTop : 0; }
/** Turns the camera to what the open view shows; again: only keeps up with a doll that has changed its pose. */
function aim(again) {
  const v = itemOf(app.S), H = body.height, J = last?.joints, at = k => J?.[k] || body.joint(ANCHOR[k]); if (!v.slot) { stage.frame({ x: 0, y: .82, z: 0, span: 2.3 }, {}, [.12, .08]); return; }
  const [k, up, span] = v.frame, p = k === 'foot' ? at('footL').map((x, i) => (x + at('footR')[i]) / 2) : at(k); stage.frame({ x: p[0], y: p[1] + up * H, z: p[2], span: span * H }, again ? {} : v.key === 'shoes' ? { az: .9, el: .3 } : v.key === 'hat' ? { el: .12 } : {});
}
function paint() { view.G.forEach((g, i) => { const m = app.make(g.type); view.dressUp(i, { ...m.skin, look: lookOf(m) }); }); const t = wearing(app.S).hat; if (t) { const m = app.make(hatKey(t)); view.dyeHat({ ...m.skin, look: lookOf(m) }); } }
function ground() { const [a, b] = PAPER[app.S.ground]; view.paper(a, b); document.documentElement.dataset.ground = app.S.ground; }
let unit = 0; function headUnit() { if (unit) return unit; let lo = 9, hi = 0; const H = body.bi.head, { skinIndex: I, skinWeight: W } = body.a; for (let i = 0; i < body.meta.bodyVerts; i++) { const y = body.rest[i * 3 + 1]; if (y > hi) hi = y; if (I[i * 4] === H && W[i * 4] > 235 && y < lo) lo = y; } return unit = hi - lo; }

// ---- page
function drawPanel() {
  const at = document.activeElement?.id, box = $('body'), y = box.scrollTop, rows = () => [...box.querySelectorAll('.tiles,.chips')].map(e => [e.firstChild?.id, e]), side = new Map(rows().map(([k, e]) => [k, e.scrollLeft]));
  const alone = !!itemOf(app.S).slot; $('kinds').hidden = !alone; $('mode-one').setAttribute('aria-pressed', String(alone)); $('mode-all').setAttribute('aria-pressed', String(!alone));
  for (const b of $('kinds').children) { const on = b.id === 'view-' + app.S.view; if (on && b.getAttribute('aria-current') !== 'page') b.scrollIntoView({ block: 'nearest', inline: 'center' }); on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); }
  for (const b of $('tabs').children) { const on = b.id === 'tab-' + tabOf(tab); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; } $('body').setAttribute('aria-labelledby', 'tab-' + tabOf(tab));
  $('parts').hidden = !isPart(tab); for (const b of $('parts').children) b.setAttribute('aria-pressed', String(b.id === 'part-' + tab));
  const was = box.dataset.tab === tab; box.dataset.tab = tab; box.replaceChildren(...panels[tab](app).flat(3).filter(Boolean)); if (was) { box.scrollTop = y; for (const [k, e] of rows()) e.scrollLeft = side.get(k) || 0; }
  for (const e of box.querySelectorAll(was ? '.kinds,.worn' : '.kinds,.worn,.tiles')) { const c = e.querySelector('[aria-pressed=true]'); if (c && (c.offsetLeft < e.scrollLeft || c.offsetLeft + c.offsetWidth > e.scrollLeft + e.clientWidth)) e.scrollLeft = c.offsetLeft - 40; }
  if (at && document.activeElement?.id !== at) ($(at) || box).focus({ preventScroll: true }); if (tab === 'fit') cutting(); bar();
}
function cutting() { const i = pieceLists.findIndex(g => g.type === app.sel), n = pieceLists[i]?.shirt?.count; if (n) $('p-undone')?.limit(n); // no more to undo than there are buttons
  if ($('pieces') && i >= 0) pieces($('pieces'), pieceLists[i].panels); }
function bar() { off($('undo'), past.length < 2); off($('redo'), !future.length); const f = $('freeze'); f.replaceChildren(icon(frozen ? 'play' : 'pause'), h('span', {}, frozen ? 'Play' : 'Freeze')); attribute(f, 'title', frozen ? 'Play' : 'Freeze'); f.setAttribute('aria-pressed', String(frozen)); $('gust').setAttribute('aria-pressed', String(app.S.wind.w > 0)); if (app.S.wind.w) gale.last = app.S.wind.w; }
function step(from, to) { if (!from.length || (from === past && past.length < 2)) return; const was = app.S.view; if (from === past) { to.push(past.pop()); app.S = mend(JSON.parse(past.at(-1))); } else { const s = from.pop(); to.push(s); app.S = mend(JSON.parse(s)); } app.joint = null; sync(true); const moved = app.S.view !== was; if (moved) { app.sel = app.worn()[0] || null; aim(); } keep(); app.draw(); if (moved) shelf(); }
function setMode(m) { stage.mode = m; $('stage').dataset.mode = m; for (const b of $('modes').children) b.setAttribute('aria-pressed', String(b.id === 'mode-' + m)); if (m !== 'pose' && app.joint) { app.joint = null; app.draw(); } $('tip').textContent = t({ look: 'Drag to turn. Pinch or scroll to zoom. Drag with two fingers or Shift to move.', pull: 'Drag the cloth to pull it. Tap an orange dot to let go.', pose: 'Drag a dot to move that part of the doll.' }[m]); stage.moved = true; }

const status = m => busy ? '' : frozen ? 'Frozen' : m.k < 1 ? 'Putting the clothes on' : app.S.motion || app.S.wind.w ? '' : m.detail === 1 ? 'Working out the fine folds' : m.idle ? '' : 'Settling';
function dots() {
  const m = last, list = []; if (!m || !stage) return; for (const [id, x, y, z] of m.grabs) list.push({ id: 'g' + id, p: [x, y, z], kind: 'pin', label: t('Pulled point. Drag to move, tap to let go.') });
  if (stage.mode === 'pose') { const J = m.joints, up = (a, b, d) => { const v = a.map((x, k) => x - b[k]), l = Math.hypot(...v) || 1; return a.map((x, k) => x + v[k] / l * d); }; for (const k in GRIPS) list.push({ id: k, p: k === 'head' ? up(J.head, J.neck, .1) : k === 'chest' ? J.neck : J[k], kind: 'joint', label: t(GRIPS[k][0], 'joint'), sel: app.joint?.key === k }); }
  stage.handles(list); guides();
}
function guides() {
  const g = $('guides'), on = app.S.guides; g.style.display = on ? '' : 'none'; if (!on) return; const u = headUnit(), H = body.height, c = view.cam, W = view.canvas.clientWidth, T = view.canvas.clientHeight, m = c.matrixWorld.elements, L = [m[0], m[2]].map(x => x / Math.hypot(m[0], m[2])), p = (s, y) => { const v = c.position.clone().set(L[0] * s, y, L[1] * s).project(c); return [+((v.x + 1) / 2 * W).toFixed(1), +((1 - v.y) / 2 * T).toFixed(1)]; };
  let s = '', low = -99; for (let k = 0; H - k * u > -.02 * u; k++) { const a = p(-.62, H - k * u), b = p(.62, H - k * u); s += `<path d="M${a} L${b}"/>`; if (b[1] - low > 17) { low = b[1]; s += `<text x="${Math.min(W - 8, b[0])}" y="${b[1] - 5}">${k ? fill(k > 1 ? '{n} heads' : '{n} head', { n: k }) : t('Crown', 'guides')}</text>`; } } if ((H / u) % 1 > .03) { const a = p(-.62, 0), b = p(.62, 0); s += `<path d="M${a} L${b}"/>`; } g.innerHTML = s;
}

// ---- drawing loop: full sharpness at rest, less while moving on slow machines
const play = new Playback(m => post({ t: 'back', f: m.f }, [m.f.buffer]));
let level = 1, slow = 0, steady = 0, tried = 0, before = 1, stuck = false, tick = 0, moved = 0;
function fit(q) { const c = view.canvas, w = c.clientWidth, hh = c.clientHeight; if (!w || !hh) return; const d = Math.min(devicePixelRatio || 1, 2, Math.sqrt(12e6 / (w * hh))) * q; if (view.w !== w || view.h !== hh || view.dpr !== d) { const a = view.w / view.h; view.size(w, hh, d); if (a !== w / hh) { stage.refit(); stage.apply(); } } }
/** Lowers the sharpness of moving pictures when the screen falls behind, and takes it back if that did not help. */
function pace(gap) {
  if (!gap || gap > 400) return; slow = slow * .96 + Math.min(gap, 60) * .04; if (++steady < 60) return;
  if (tried) { const helped = slow < tried * .92; if (!helped) { level = before; stuck = true; } tried = 0; steady = 0; return; }
  if (slow > 22 && level > .56 && !stuck) { tried = slow; before = level; level = Math.max(.55, level * .8); steady = 0; }
}
function loop(time) {
  requestAnimationFrame(loop); if (busy) return; const gap = time - tick; tick = time; let live = stage.tick() || stage.ptr.size > 0 || stage.moved;
  const m = play.next(gap);
  if (m) {
    const { lay } = m; if (lay) { if (lay.fade) view.dissolve(lay.fade); view.layout(lay.g); pieceLists = lay.g; paint(); if (tab === 'fit') cutting(); } m.worn.forEach((w, i) => { if (view.G[i]) view.G[i].group.visible = w; }); view.frame(m.f, m);
    const was = last?.busy, now = last !== play.b; last = play.b; if (was && !m.busy && stage.follow && itemOf(app.S).slot) aim(true); if (now) $('status').textContent = t(status(last)); stage.moved = true; live = true;
  }
  if (live) { moved = time; pace(m?.lay ? 0 : gap); }
  const hold = !last?.idle || play.due || time - moved < 160; fit(hold ? level : 1); view.render(hold); if (stage.moved) { stage.moved = false; dots(); }
}
function receive(m) {
  if (m.t === 'layout') { laid = m; return; } if (m.t === 'detail') { const q = play.newest; if (q) { q.idle = true; q.detail = 1; $('status').textContent = t(status(q)); } return; }
  if (m.t === 'rest') { const q = play.newest; if (q) { q.idle = true; $('status').textContent = t(status(q)); } return; }
  const lay = laid && laid.v === m.v ? laid : null; if (lay) { laid = null; shown = m.v; } if (m.v !== shown) { post({ t: 'back', f: m.f }, [m.f.buffer]); return; } play.push(m, lay);
}

// ---- pictures
/** How far the doll and its clothes stick out from the upright line through p. */
function reach(p) { let r = 0; for (const { attributes: { position: { array: a } } } of [view.bodyGeo, ...view.G.filter(g => g.group.visible).map(g => g.geo)]) for (let i = 0; i < a.length; i += 51) r = Math.max(r, Math.hypot(a[i] - p[0], a[i + 2] - p[2])); return r; }
async function picture(kind, long) {
  busy = true; $('veil').hidden = false; menu(false, true); const cam = { ...stage.cam }; await new Promise(f => setTimeout(f, 60));
  try {
    let out; if (kind === 'sheet') {
      const V = ['front', 'three', 'side', 'back'], H = Math.round(long / 4 / .5), W = Math.round(long / 4), ctx = (out = Object.assign(document.createElement('canvas'), { width: W * 4, height: H })).getContext('2d'), [a, b] = PAPER[app.S.ground], g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, b); g.addColorStop(1, a); ctx.fillStyle = g; ctx.fillRect(0, 0, W * 4, H);
      const P = last?.joints.pelvis || [0, .9, 0], span = Math.max(1.95, view.radius * 2.05, reach(P) * 4.1); for (const [i, k] of V.entries()) { $('veil-text').textContent = fill('Drawing {view} view, {n} of 4', { view: inside(t(VIEWS[k][0], 'view')), n: i + 1 }); Object.assign(stage.cam, { az: VIEWS[k][1], el: .04, x: P[0], y: view.centre.y, z: P[2], span }); view.w = 0; view.cam.aspect = W / H; stage.apply(); const c = await view.still(W, H, 48, true); ctx.drawImage(c, i * W, 0); }
    } else { $('veil-text').textContent = t('Drawing your picture'); const a = view.w / view.h, W = Math.round(a > 1 ? long : long * a), H = Math.round(a > 1 ? long / a : long); if (stage.follow) { Object.assign(stage.cam, stage.want); stage.apply(); } out = await view.still(W, H, 64, kind === 'clear'); } // no buttons to keep clear of
    await deliver(out, { png: 'toile.png', clear: 'toile-no-background.png', sheet: 'toile-turnaround.png' }[kind]);
  } catch (e) { console.error(e); say('The picture could not be made. Try a smaller size.'); }
  finally { Object.assign(stage.cam, cam); view.w = 0; busy = false; fit(1); stage.apply(); $('veil').hidden = true; }
}
async function deliver(canvas, filename) {
  const blob = await new Promise(f => canvas.toBlob(f, 'image/png')); const d = await saver;
  if (d) { try { await d.save({ filename, data: blob }); say('Picture saved.'); return; } catch (e) { if (/declin|cancel|denied|abort/i.test(`${e?.code} ${e?.message}`)) return; } }
  else if (!window.claude) { const a = h('a', { href: URL.createObjectURL(blob), download: filename }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2e4); return; }
  const img = $('shot-img'); URL.revokeObjectURL(img.src); img.src = URL.createObjectURL(blob); $('shot').showModal();
}
const saver = (async () => { try { return await window.claude?.use?.('downloads'); } catch { return null; } })();
let hush; function say(text) { const e = $('toast'); e.textContent = t(text); e.hidden = false; clearTimeout(hush); hush = setTimeout(() => { e.hidden = true; }, 3200); }

// ---- start
async function bytes(url, on) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); if (!r.body) return r.arrayBuffer(); const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; on(n); } const o = new Uint8Array(n); let at = 0; for (const p of parts) { o.set(p, at); at += p.length; } return o.buffer;
}
async function start(hot) {
  const old = hot?.S ? hot : load(), meta = await (await fetch('data/body.json' + V)).json(), total = 1103292, buf = await bytes('data/body.bin' + V, n => { $('load-bar').style.width = Math.min(100, n / total * 100) + '%'; $('load-text').textContent = fill('Fetching the doll, {n} of {all} MB', { n: (n / 1e6).toFixed(1), all: (total / 1e6).toFixed(1) }); });
  $('load-text').textContent = t('Cutting the cloth'); await new Promise(f => setTimeout(f, 30));
  body = new Body(meta, buf); app.S = mend(hot?.S || old); body.shape(app.S.shape); view = new View($('view'), body);
  let id = 0; stage = new Stage($('stage'), view, {
    camera: keep, grab(garment, at) { thaw(); post({ t: 'grab', id: ++id, garment, at }); return id; }, pull(i, to) { send('pull', () => post({ t: 'pull', id: i, to })); }, held() {}, drop(i) { drop('pull'); post({ t: 'drop', id: i }); },
    handle(what, k, p) {
      const pin = /^g(\d+)$/.exec(k); if (pin) { const n = +pin[1]; if (what === 'tap') { thaw(); drop('pull'); post({ t: 'drop', id: n }); } else if (what === 'move') { thaw(); send('pull', () => post({ t: 'pull', id: n, to: p })); } return; }
      if (what === 'down') { app.next = null; posing.begin(app.current()); } else if (what === 'move') app.live(posing.move(k, p)); else if (what === 'tap') app.pick(k); else { if (app.next) { app.settle(app.next); app.next = null; app.joint = null; app.commit(); } }
    },
  });
  sift(stage.cam, old?.cam, RULES.cam); if ([...TABS, ...PARTS].some(t => t[0] === old?.tab)) tab = old.tab; if (isPart(tab)) part = tab; const outfit = !hot?.S && !itemOf(app.S).slot; if (outfit) app.S.view = app.S.alone; // a visit starts with one garment
  if (outfit || !old?.cam || old.follow !== false || !old.S?.view && !old.view) { aim(); stage.land(); }
  post = await solver(); post({ t: 'init', meta, buf: buf.slice(0) }); fit(1); stage.apply(); sync(); past = [JSON.stringify(app.S)]; app.sel ||= app.worn()[0] || null;
  { const W = wearing(app.S); if (W.bottom && app.sel === W.top) app.sel = W.bottom; } setMode('look'); app.draw(); shelf(); $('load').hidden = true; requestAnimationFrame(loop);
  window.claude?.hot?.snapshot?.(() => ({ S: app.S, cam: stage.cam, follow: !!stage.follow, tab })); window.toile = { app, stage, play, get view() { return view; }, get last() { return last; } };
}
/** The solver runs in a worker, or on the page itself where workers are blocked. */
async function solver() {
  const here = async () => { const { host } = await import('./worker.js?v=75ac712c34'), take = host(m => setTimeout(() => receive(m))); return m => { const c = m.t === 'back' ? m : structuredClone(m); setTimeout(() => take(c)); }; };
  try { const w = new Worker(new URL('./worker.js?v=75ac712c34', import.meta.url), { type: 'module' }); const ok = await new Promise(f => { w.onmessage = e => { if (e.data.t === 'ready') f(true); }; w.onerror = () => f(false); setTimeout(() => f(false), 6000); }); if (!ok) { w.terminate(); return here(); } w.onmessage = e => receive(e.data); w.onerror = e => console.error(e.message); return (m, t) => w.postMessage(m, t); } catch { return here(); }
}

// ---- language: the page is written in English and put into the chosen language, see i18n.js
adopt(document.body); $('lang').append(...LANGS.map(([k, name]) => Object.assign(document.createElement('option'), { value: k, lang: k, textContent: name })));
$('lang-name').before(icon('globe')); $('lang').onchange = e => { remember(e.target.value); speak(e.target.value); };
function speak(k) {
  setLanguage(k); document.documentElement.lang = $('lang').value = language(); $('lang-name').textContent = LANGS.find(l => l[0] === language())[1]; relabel(document.body);
  if (last) { setMode(stage.mode); $('status').textContent = t(status(last)); app.draw(); $('kinds').querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }
}
speak(preferred());

$('mode-one').onclick = () => app.open(app.S.alone); $('mode-all').onclick = () => app.open('outfit');
$('kinds').append(...ITEMS.filter(v => v.slot).map(v => h('button', { type: 'button', id: 'view-' + v.key, onclick: () => app.open(v.key) }, v.name)));
$('tabs').append(...TABS.map(([k, l]) => h('button', { type: 'button', role: 'tab', id: 'tab-' + k, 'aria-controls': 'body', onclick: () => { if ($('app').classList.contains('low')) lower(false); app.tab(k === 'clothes' && !isPart(tab) ? part : k); } }, icon(k), h('span', {}, l))));
$('parts').append(...PARTS.map(([k, l]) => h('button', { type: 'button', id: 'part-' + k, onclick: () => app.tab(k) }, l)));
$('tabs').onkeydown = e => { const n = TABS.length, i = TABS.findIndex(t => t[0] === tabOf(tab)), to = { ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key]; if (to === undefined) return; e.preventDefault(); const b = $('tab-' + TABS[to][0]); b.click(); b.focus(); };
$('modes').append(...[['look', 'turn', 'Turn'], ['pull', 'pull', 'Pull cloth'], ['pose', 'pose', 'Pose']].map(([k, i, l]) => h('button', { type: 'button', id: 'mode-' + k, onclick: () => setMode(k) }, icon(i), h('span', {}, l))));
for (const [k, f] of [['undo', () => step(past, future)], ['redo', () => step(future, past)]]) { $(k).append(icon(k)); $(k).onclick = f; }
$('gust').append(icon('wind'), h('span', {}, 'Wind')); $('gust').onclick = () => app.change(() => { app.S.wind.w = app.S.wind.w ? 0 : gale.last || 5; });
$('freeze').onclick = () => { frozen = !frozen; post({ t: 'freeze', on: frozen }); if (last) $('status').textContent = t(status(last)); bar(); }; $('shake').append(icon('shake'), h('span', {}, 'Shake out')); $('shake').onclick = () => { thaw(); post({ t: 'shake' }); };
$('save').prepend(icon('save')); $('save').onclick = () => menu($('save-menu').hidden);
function menu(on, back) { const m = $('save-menu'); m.hidden = !on; $('save').setAttribute('aria-expanded', String(on)); if (on) m.querySelector('button').focus(); else if (back) $('save').focus(); }
let size = 2000; const sizes = () => $('save-size').replaceChildren(chips('size', [[1200, 'Small'], [2000, 'Medium'], [3600, 'Large']], size, k => { size = k; sizes(); $('size-' + k).focus(); })); sizes();
for (const [k, t, d] of [['png', 'Picture', 'What you see, with the backdrop'], ['clear', 'No background', 'Doll and clothes on transparency'], ['sheet', 'Turnaround', 'Front, three-quarter, side and back']]) $('save-list').append(h('button', { type: 'button', id: 'save-' + k, onclick: () => picture(k, size) }, h('b', {}, t), h('span', {}, d)));
document.addEventListener('pointerdown', e => { if (!$('save-menu').hidden && !e.target.closest('#save-menu,#save')) menu(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('save-menu').hidden) menu(false, true); if (/INPUT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'range') return; if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? step(future, past) : step(past, future); } });
function lower(on) { $('app').classList.toggle('low', on); $('fold').setAttribute('aria-expanded', String(!on)); attribute($('fold'), 'aria-label', on ? 'Show the controls' : 'Hide the controls'); } $('fold').append(icon('chevron')); $('fold').onclick = () => lower(!$('app').classList.contains('low'));
$('shot-close').onclick = () => $('shot').close();
const boot = d => start(d).catch(e => { console.error(e); $('load-text').textContent = t(document.createElement('canvas').getContext('webgl2') ? 'Something stopped the studio from opening. Reload to try again.' : 'This browser can’t draw 3D (WebGL 2 is off), so the studio can’t open here.'); });
window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data);
