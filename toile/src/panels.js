import { h, icon, tape, chips, swatch, back, off } from './ui.js?v=095b66b6ad';
import { t, fill, inside } from './i18n.js?v=095b66b6ad';
import { FABRICS } from './fabrics.js?v=095b66b6ad';
import { GARMENTS } from './garments.js?v=095b66b6ad';
import { SHOES } from './shoes.js?v=095b66b6ad';
import { POSES, MOTIONS } from './poses.js?v=095b66b6ad';
import { PRINTS } from './view.js?v=095b66b6ad';
import { GRIPS } from './posing.js?v=095b66b6ad';
import { LENSES, VIEWS } from './stage.js?v=095b66b6ad';
import { THUMBS } from './thumbs.js?v=095b66b6ad';
import { FITS, chosen, choose } from './fits.js?v=095b66b6ad';
import { HATS } from './hats.js?v=095b66b6ad';
import { SLOTS, KINDS, ITEMS, inSlot, inView, itemOf, keyIn, nameOf, wearing, OUTFITS, DYES, dyed, fresh, lookOf, isSkirt } from './looks.js?v=095b66b6ad';

export const TABS = [['clothes', 'Clothes'], ['pose', 'Pose'], ['doll', 'Doll'], ['draw', 'Light & style']];
/** The parts of the Clothes tab: choosing a garment, then working on it. The first has the tab's own key. */
export const PARTS = [['clothes', 'Choose'], ['fabric', 'Fabric'], ['fit', 'Fit']];
export const WEAVES = [['none', 'Smooth'], ['plain', 'Plain'], ['slub', 'Slub'], ['twill', 'Twill'], ['knit', 'Knit'], ['chunky', 'Chunky knit'], ['cable', 'Cable knit'], ['felt', 'Felt'], ['grain', 'Grain']];
const MODES = [['Colour', 0], ['Clay', 1], ['Tones', 2], ['Line', 3], ['Tension', 4]], GROUNDS = [['auto', 'Paper'], ['warm', 'Warm'], ['grey', 'Grey'], ['dark', 'Slate']];
const pct = v => Math.round(v * 100) + '%', sec = (title, ...kids) => h('section', {}, h('h2', {}, title), ...kids);
/** A heading over a row of buttons, with a reset beside it once the choice is not the one the page starts with. */
const head = (tag, id, title, changed, f, name = title) => h('div.head', {}, h(tag, {}, title), changed && back(id, name, f, 'body'));
/** On every tab with settings. */
const all = app => off(h('button.all', { type: 'button', id: 'reset-all', onclick: () => app.changed() && app.resetAll() }, icon('undo'), 'Reset all'), !app.changed());

function tile(key, label, on, pick, id) {
  const i = THUMBS.indexOf(key), rows = Math.ceil(THUMBS.length / 8);
  return h('button.tile', { type: 'button', id, 'aria-pressed': String(on), onclick: pick }, i < 0 ? h('i.plain', {}, icon('clothes')) : h('i', { style: `background-size:800% ${rows * 100}%;background-position:${i % 8 / 7 * 100}% ${Math.floor(i / 8) / (rows - 1) * 100}%` }), h('span', { where: 'tile' }, label));
}

const pick = (slot, k, on, f) => { const key = keyIn(slot, k); return tile(key, nameOf(key).replace(' shoes', ''), on, f, 'wear-' + key); };

/** Each function returns the contents of one tab, or of one part of the Clothes tab. app: state plus the ways to change it. */
export const panels = {
  clothes(app) {
    const S = app.S, K = KINDS.find(k => k.key === app.kind), shows = (slot, k) => !K || (slot === 'shoes' || slot === 'hat' ? ['daily', 'sport', 'work', 'tailored'].includes(K.key) : K.has.has(k)), v = itemOf(S);
    // one garment: everything there is, by kind; a tap shows that garment alone
    if (v.slot) return ITEMS.filter(i => i.slot).map(i => h('section', { id: 'shelf-' + i.key }, h('h2', {}, i.title), h('div.tiles', {}, inView(i).map(k => pick(i.slot, k, i === v && S.solo[i.key] === k, () => app.wear(i.slot, k)))), i === v && h('button.wide', { type: 'button', id: 'to-outfit', onclick: app.toOutfit }, icon('clothes'), 'Add it to the full outfit')));
    return [
      app.worn().length > 0 && sec('Show one on its own', chips('focus', app.worn().map(k => [k, nameOf(k), h('i.dab', { style: `background:${app.make(k).skin.c1}` })]), null, app.focus)),
      sec('Kind', chips('kind', [[null, 'All'], ...KINDS.map(k => [k.key, k.name])], app.kind, k => { app.kind = k; app.draw(); }, 'kinds')),
      sec('Outfits', chips('outfit', OUTFITS.map((o, i) => [i, o.name]).filter(([i]) => K ? OUTFITS[i].kind.split(' ').includes(K.key) : OUTFITS[i].star), -1, i => app.outfit(OUTFITS[i])), h('button.wide', { type: 'button', id: 'shuffle', onclick: app.shuffle }, icon('dice'), 'Shuffle an outfit')),
      SLOTS.filter(([slot]) => inSlot(slot).some(k => shows(slot, k))).map(([slot, title]) => sec(title, h('div.tiles', {}, inSlot(slot).filter(k => shows(slot, k)).map(k => pick(slot, k, S.wear[slot] === k, () => app.wear(slot, S.wear[slot] === k ? null : k)))))),
    ];
  },

  fabric(app) {
    const S = app.S, sel = app.sel; if (!sel) return [bare(app)];
    const m = app.make(sel), D = fresh(sel), skin = (k, v) => app.edit(() => { m.skin[k] = v; }), sw = list => h('div.swatches', {}, list.map(([k, l]) => swatch('c-' + k, l, m.skin[k], v => skin(k, v), app.commit, D.skin[k], () => dress(k)))), dress = k => app.change(() => { m.skin[k] = D.skin[k]; });
    if (sel.startsWith('shoe-')) return [all(app), picker(app), sec('Colours', sw([['c1', 'Upper'], ['c2', 'Overlays'], ['c3', 'Midsole'], ['c4', 'Outsole'], ['lace', 'Laces'], ['lining', 'Lining']])), reset(app, () => { m.skin = { ...SHOES[sel.slice(5)].skin }; }, 'Reset colours')];
    const F = FABRICS[m.fabric], v = { ...F, ...m.mat }, L = lookOf(m), L0 = lookOf({ fabric: m.fabric, look: {} }), mat = k => x => app.edit(() => { m.mat[k] = x; }), look = k => x => app.edit(() => { m.look[k] = x; });
    const T = (id, label, value, min, max, show, on, log, base, reset) => tape({ id, label, value, min, max, show, on, done: app.commit, log, base, reset }), drop = (o, k) => () => app.change(() => { delete m[o][k]; });
    const M = (id, label, k, min, max, show, to = x => x, from = to, log = true) => T(id, label, to(v[k] ?? 0), min, max, show, x => mat(k)(from(x)), log, to(F[k] ?? 0), drop('mat', k)), K = (id, label, k, min, max, show, to = x => x) => T(id, label, to(L[k] ?? (k === 'alpha' ? 1 : 0)), min, max, show, x => look(k)(to(x)), false, to(L0[k] ?? (k === 'alpha' ? 1 : 0)), drop('look', k)), Q = (id, label, k, min, max, show, by, log) => T(id, label, m.skin[k] * by, min, max, show, x => skin(k, x / by), log, D.skin[k] * by, () => dress(k));
    const changed = Object.keys(m.mat).length + Object.keys(m.look).length;
    const hat = sel.startsWith('hat-');
    return [
      all(app), picker(app),
      h('section', {}, head('h2', 'fabric', 'Start from', m.fabric !== D.fabric, () => app.change(() => { m.fabric = D.fabric; m.mat = {}; m.look = {}; }), 'fabric'), chips('fabric', Object.entries(FABRICS).map(([k, f]) => [k, f.name]), m.fabric, k => app.change(() => { m.fabric = k; m.mat = {}; m.look = {}; }))),
      !hat && sec('How it moves',
        M('m-weight', 'Weight', 'density', 25, 900, x => Math.round(x) + ' g/m²', x => x * 1000, x => x / 1000),
        M('m-bend', 'Stiffness', 'bend', .4, 500, x => (x < 10 ? x.toFixed(1) : Math.round(x)) + ' µN·m', x => x * 1e6, x => x / 1e6),
        M('m-stretch', 'Stretch', 'stretch', .6, 40, x => (x < 10 ? x.toFixed(1) : Math.round(x)) + '%', x => 2000 / x),
        M('m-shear', 'Give on the bias', 'shear', .5, 60, x => (x < 10 ? x.toFixed(1) : Math.round(x)) + '%', x => 500 / x),
        M('m-thick', 'Thickness', 'thick', .4, 7, x => x.toFixed(1) + ' mm', x => x * 1000, x => x / 1000),
        M('m-mu', 'Grip', 'mu', .02, 1, x => x.toFixed(2), x => x, x => x, false)),
      sec('How it looks',
        !hat && M('m-crease', 'Worn creases', 'crease', 0, 2, x => x < .01 ? 'Pressed' : pct(x), x => x, x => x, false),
        K('l-shine', 'Shine', 'rough', 0, .8, pct, x => 1 - x),
        K('l-gloss', 'Highlights', 'gloss', 0, 1, pct),
        K('l-sheen', 'Soft edge glow', 'sheen', 0, 1.6, x => pct(x / 1.6)),
        K('l-alpha', 'Opacity', 'alpha', .15, 1, pct),
        head('h3', 'weave', 'Weave', L.weave !== L0.weave, drop('look', 'weave')), chips('weave', WEAVES, L.weave, k => app.change(() => { m.look.weave = k; if (!L.depth) m.look.depth = .5; })), K('l-depth', 'Weave strength', 'depth', 0, 1, pct)),
      sec('Colour and pattern',
        h('div.dyes', {}, DYES.map((d, i) => h('button.dye', { type: 'button', id: 'dye-' + i, title: d[0], 'aria-label': d[0], style: `background:linear-gradient(135deg,${d[1]} 62%,${d[2]} 62%)`, onclick: () => app.change(() => Object.assign(m.skin, dyed(d))) }))),
        sw([['c1', 'Main'], ['c2', 'Second'], ['c3', 'Line'], ['trim', 'Trim'], ['thread', 'Thread'], ...(m.skin.button ? [['button', 'Buttons']] : []), ...(isSkirt(sel) && m.skin.hems > 0 ? [['hem', 'Hem']] : [])]),
        head('h3', 'print', 'Pattern', m.skin.print !== D.skin.print, () => dress('print')), chips('print', PRINTS.map((p, i) => [i, p]), m.skin.print, k => app.change(() => { m.skin.print = k; })),
        m.skin.print > 0 && Q('s-scale', 'Pattern repeat', 'scale', 2, 30, x => x.toFixed(1) + ' cm', 100, true),
        m.skin.print > 0 && Q('s-shift', 'Pattern position', 'shift', 0, 1, pct, 1, false),
        isSkirt(sel) && [head('h3', 'hems', 'Hem stripes', m.skin.hems !== D.skin.hems, () => dress('hems')), chips('hems', [[0, 'None'], [2, 'Two stripes']], m.skin.hems, k => app.change(() => { m.skin.hems = k; }))],
        head('h3', 'stitch', 'Stitching', m.skin.stitch !== D.skin.stitch, () => dress('stitch')), chips('stitch', [[0, 'Hidden'], [1, 'Fine'], [2, 'Bold']], m.skin.stitch, k => app.change(() => { m.skin.stitch = k; }))),
      reset(app, () => { m.mat = {}; m.look = {}; }, fill('Reset to {x}', { x: inside(t(F.name)) }), !changed),
    ];
  },

  fit(app) {
    const S = app.S, sel = app.sel; if (!sel) return [bare(app)]; const shoe = sel.startsWith('shoe-'), hat = sel.startsWith('hat-'), m = app.make(sel), G = hat ? HATS[sel.slice(4)] : GARMENTS[sel], W = wearing(S), top = GARMENTS[W.top], tuck = W.bottom && top && !top.dress && (sel === W.top || sel === W.bottom);
    if (shoe) return [all(app), picker(app), h('p.note', {}, 'Shoes are made to the doll’s feet. Raise a heel in Pose, or play Walk or Run, to see the sole bend and the upper crease.'), h('button.wide', { type: 'button', id: 'to-pose', onclick: () => app.tab('pose') }, icon('pose'), 'Go to Pose')];
    const rows = Object.entries(FITS[sel] || {}).filter(([r]) => !(r === 'Length' && tuck && S.tuck && sel === W.top && !G.loose)); // a tucked top ends at the waistband whatever its length
    return [
      all(app), picker(app),
      h('section.fits', {}, rows.map(([r, c]) => [h('h2', { where: 'row' }, r), chips('fit-' + r, Object.keys(c).map(n => [n, n]), chosen(sel, r, m.params), n => app.change(() => choose(sel, r, n, m.params)))])),
      sec('Fine tuning', G.params.map(p => tape({ id: 'p-' + p.key, label: p.label, min: p.min, max: p.max, step: p.step, value: m.params[p.key] ?? G.def[p.key], show: x => (p.step < 1 ? (+x).toFixed(p.step < .1 ? 2 : 1) : Math.round(x)) + (p.unit === 'x' ? '×' : p.unit ? ' ' + t(p.unit, 'unit') : ''), on: x => app.edit(() => { m.params[p.key] = x; }), done: app.commit, base: G.def[p.key], reset: () => app.change(() => { delete m.params[p.key]; }) }))),
      tuck && h('section', {}, head('h2', 'tuck', 'Worn', S.tuck !== app.start.tuck, () => app.change(() => { S.tuck = app.start.tuck; }), 'tucked in or not'), chips('tuck', [[true, 'Tucked in'], [false, 'Untucked']], S.tuck, k => app.change(() => { S.tuck = k; }))),
      reset(app, () => { m.params = {}; }, 'Reset the cut', !Object.keys(m.params).length),
      !hat && sec('Pattern pieces', h('p.note', {}, 'The flat pieces this garment is sewn from, in centimetres.'), h('div', { id: 'pieces' })),
    ];
  },

  pose(app) {
    const S = app.S, j = app.joint, W = S.wind, A = app.start, own = S.motion ? null : app.stance(), wind = k => ({ base: A.wind[k], reset: () => app.change(() => { W[k] = A.wind[k]; }) }), turn = i => x => app.turn(i, x), deg = x => Math.round(x) + '°';
    return [
      all(app),
      h('section', {}, head('h2', 'pose', 'Poses', !!S.motion || S.pose !== A.pose, () => app.change(() => { S.pose = A.pose; S.motion = null; }), 'pose'), h('div.tiles', {}, Object.entries(POSES).map(([k, p]) => tile('pose:' + k, p.name, !S.motion && S.pose === k, () => app.change(() => { S.pose = k; S.motion = null; }), 'pose-' + k)))),
      sec('Moving', h('div.tiles', {}, Object.entries(MOTIONS).map(([k, p]) => tile('move:' + k, p.name, S.motion === k, () => app.change(() => { S.motion = S.motion === k ? null : k; }), 'move-' + k))),
        S.motion && tape({ id: 'pace', label: 'Speed', min: .2, max: 1.6, value: S.pace, show: pct, on: x => app.edit(() => { S.pace = x; }), done: app.commit, base: A.pace, reset: () => app.change(() => { S.pace = A.pace; }) }), S.motion && h('button.wide', { type: 'button', id: 'hold', onclick: app.hold }, icon('pause'), 'Hold this moment as a pose')),
      sec('Wind', chips('gale', [[0, 'Still'], [2.5, 'Breeze'], [5, 'Wind'], [8, 'Gale']], W.w, k => app.change(() => { W.w = k; })), tape({ id: 'wind', label: 'Strength', min: 0, max: 9, value: W.w, show: x => x < .05 ? 'Still' : x.toFixed(1) + ' m/s', on: x => app.edit(() => { W.w = x < .05 ? 0 : x; }), done: app.commit, ...wind('w') }),
        tape({ id: 'wind-from', label: 'Blows from', min: 0, max: 360, step: 5, value: W.from, show: x => ['Front', 'Front left', 'Left', 'Back left', 'Back', 'Back right', 'Right', 'Front right'][Math.round(x / 45) % 8], on: x => app.edit(() => { W.from = x; }), done: app.commit, ...wind('from') }),
        tape({ id: 'wind-gust', label: 'Gusts', min: 0, max: 1, value: W.gust, show: pct, on: x => app.edit(() => { W.gust = x; }), done: app.commit, ...wind('gust') })),
      h('section', {}, head('h2', 'joints', 'Joints', own && typeof S.pose !== 'string', () => app.change(() => { S.pose = own; app.joint = null; }), 'all joints'), h('p.note', {}, 'Pick a joint here, or drag the dots on the doll.'), chips('joint', Object.entries(GRIPS).map(([k, g]) => [k, g[0]]), j?.key, app.pick),
        j && ['Bend', 'Turn', 'Tilt'].map((l, i) => tape({ id: 'turn-' + i, label: l, min: -90, max: 90, step: 1, value: j.v[i], show: deg, on: turn(i), done: app.turned, base: 0, reset: () => { app.turn(i, 0); app.turned(); } })),
        ['L', 'R'].map(s => tape({ id: 'curl' + s, label: s === 'L' ? 'Left hand grip' : 'Right hand grip', min: 0, max: 1, value: app.curl(s), show: pct, on: x => app.setCurl(s, x), done: app.turned, base: own ? app.grip(own, s) : undefined, reset: () => { app.setCurl(s, app.grip(own, s)); app.turned(); } })),
        h('button.wide', { type: 'button', id: 'mirror', onclick: app.mirror }, icon('mirror'), 'Mirror left and right')),
    ];
  },

  doll(app) {
    const S = app.S, B = S.shape, A = app.start, T = (id, label, k, min, max, show) => tape({ id, label, min, max, value: B[k], show, on: x => app.edit(() => { B[k] = x; }), done: app.commit, base: A.shape[k], reset: () => app.change(() => { B[k] = A.shape[k]; }) }), side = (a, b) => x => Math.abs(x) < .03 ? 'Average' : t(x < 0 ? a : b) + ' ' + Math.round(Math.abs(x) * 100) + '%';
    return [
      all(app), sec('See-through', tape({ id: 'ghost', label: 'Doll opacity', min: 0, max: 1, value: S.style.ghost, show: x => x < .01 ? 'Hidden' : x > .99 ? 'Solid' : pct(x), on: x => app.edit(() => { S.style.ghost = x < .01 ? 0 : x > .99 ? 1 : x; }), done: app.commit, base: A.style.ghost, reset: () => app.change(() => { S.style.ghost = A.style.ghost; }) })),
      sec('Body', T('b-sex', 'Feminine to masculine', 'sex', 0, 1, pct), T('b-weight', 'Weight', 'weight', -1, 1, side('Lighter', 'Heavier')), T('b-muscle', 'Muscle', 'muscle', -1, 1, side('Softer', 'Stronger')), T('b-shoulders', 'Shoulder width', 'shoulders', .88, 1.2, pct), T('b-legs', 'Leg length', 'legs', .85, 1.3, pct), T('b-head', 'Head size', 'head', .75, 1.35, pct),
        h('p.note', { id: 'heads' }, app.heads()), chips('proportion', [['real', 'Lifelike'], ['hero', 'Heroic'], ['fashion', 'Fashion figure'], ['stylised', 'Stylised']], '', k => app.change(() => Object.assign(B, { real: { legs: 1, head: 1 }, hero: { legs: 1.07, head: .92 }, fashion: { legs: 1.2, head: .94 }, stylised: { legs: 1, head: 1.28 } }[k])))),
      h('section', {}, plain(app, 'guides', 'Proportion guide'), chips('guides', [[false, 'Off'], [true, 'Head heights']], S.guides, k => app.change(() => { S.guides = k; }))),
    ];
  },

  draw(app) {
    const S = app.S, Y = S.style, L = S.light, A = app.start, T = (o, id, label, k, min, max, show = pct, step) => { const d = (o === Y ? A.style : A.light)[k]; return tape({ id, label, min, max, step, value: o[k], show, on: x => app.edit(() => { o[k] = x; }), done: app.commit, base: d, reset: () => app.change(() => { o[k] = d; }) }); };
    return [
      all(app), h('section', {}, head('h2', 'mode', 'Style', Y.mode !== A.style.mode, () => app.change(() => { Y.mode = A.style.mode; })), chips('mode', MODES.map(([l, k]) => [k, l]), Y.mode, k => app.change(() => { Y.mode = k; })), Y.mode === 2 && T(Y, 'tones', 'Tones', 'tones', 2, 7, x => String(x), 1), Y.mode === 4 && h('p.note', {}, 'Red cloth is stretched, blue cloth is slack.'), T(Y, 'ink', 'Outline strength', 'ink', 0, 1), T(Y, 'width', 'Outline width', 'width', .5, 3, x => x.toFixed(1))),
      h('section', {}, head('h2', 'lamp', 'Light', L.az !== A.light.az || L.el !== A.light.el, () => app.change(() => { L.az = A.light.az; L.el = A.light.el; }), 'light direction'), lamp(app), T(L, 'soft', 'Softness', 'soft', 0, 1), T(L, 'key', 'Main light', 'key', 0, 1.6), T(L, 'fill', 'Shadow fill', 'fill', 0, 1.2), T(L, 'warm', 'Warmth', 'warm', -.6, 1, x => (x > 0 ? '+' : '') + Math.round(x * 100))),
      sec('View', chips('view', Object.entries(VIEWS).map(([k, v]) => [k, v[0]]), '', app.view), plain(app, 'lens', 'Lens', 'h3'), chips('lens', LENSES.map(l => [l, l + ' mm']), S.lens, k => app.change(() => { S.lens = k; }))),
      h('section', {}, plain(app, 'ground', 'Backdrop'), chips('ground', GROUNDS, S.ground, k => app.change(() => { S.ground = k; }))),
    ];
  },
};

/** The heading of a choice that is one value of the state. */
const plain = (app, k, title, tag = 'h2') => head(tag, k, title, app.S[k] !== app.start[k], () => app.change(() => { app.S[k] = app.start[k]; }));
const bare = app => h('div.empty', {}, h('p', {}, 'Nothing is worn yet.'), h('button.wide', { type: 'button', id: 'go-clothes', onclick: () => app.tab('clothes') }, icon('clothes'), 'Choose clothes'));
const picker = app => itemOf(app.S).slot ? h('p.now', {}, h('i.dab', { style: `background:${app.make(app.sel).skin.c1}` }), nameOf(app.sel)) : chips('worn', app.worn().map(k => [k, nameOf(k), h('i.dab', { style: `background:${app.make(k).skin.c1}` })]), app.sel, k => { app.sel = k; app.draw(); }, 'worn');
const reset = (app, f, label, no) => off(h('button.wide', { type: 'button', id: 'reset', onclick: () => no || app.change(f) }, icon('undo'), label), no);

/** The sky seen from above the doll: the sun's place sets where light comes from. */
function lamp(app) {
  const L = app.S.light, sun = h('i.sun'), pad = h('div.lamp', { id: 'lamp', tabindex: '0', role: 'group', 'aria-label': 'Light direction. Arrow keys move the light.' }, h('span', {}, 'Front'), h('b'), sun);
  const paint = () => { const r = (1 - L.el / (Math.PI / 2)) * 46; sun.style.left = 50 + Math.sin(L.az) * r + '%'; sun.style.top = 50 + Math.cos(L.az) * r + '%'; };
  const set = (az, el) => { app.edit(() => { L.az = az; L.el = Math.min(1.5, Math.max(.12, el)); }); paint(); }, at = e => { const r = pad.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1; set(Math.atan2(x, y), (1 - Math.min(1, Math.hypot(x, y) / .92)) * Math.PI / 2); };
  pad.addEventListener('pointerdown', e => { pad.setPointerCapture(e.pointerId); at(e); }); pad.addEventListener('pointermove', e => { if (e.buttons) at(e); }); pad.addEventListener('pointerup', app.commit);
  pad.addEventListener('keydown', e => { const k = { ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, .08], ArrowDown: [0, -.08] }[e.key]; if (k) { e.preventDefault(); set(L.az + k[0], L.el + k[1]); app.commit(); } }); paint(); return pad;
}

/** Flat pattern pieces, laid out to one scale. */
export function pieces(box, list) {
  const W = 320, gap = 14, P = list.filter(p => p.outline?.length).map(p => { const X = p.outline.map(q => q[0]), Y = p.outline.map(q => q[1]), x = Math.min(...X), y = Math.max(...Y); return { ...p, x, y, w: Math.max(...X) - x, h: y - Math.min(...Y) }; }).sort((a, b) => b.h - a.h); if (!P.length) return;
  const k = Math.min(150 / Math.max(...P.map(p => p.h)), (W - gap) / Math.max(...P.map(p => p.w)), 260), NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'); let x = 0, y = 0, row = 0;
  for (const p of P) {
    const w = Math.max(p.w * k, 62, [...t(p.label, 'piece')].reduce((n, c) => n + (c > '\u2e7f' ? 11.5 : 6), 0)), hh = p.h * k + 30; if (x && x + w > W) { x = 0; y += row + gap; row = 0; }
    const e = document.createElementNS(NS, 'path'); e.setAttribute('d', 'M' + p.outline.map(q => `${(x + (q[0] - p.x) * k).toFixed(1)} ${(y + (p.y - q[1]) * k).toFixed(1)}`).join('L') + 'Z'); svg.append(e);
    for (const [i, text] of [t(p.label, 'piece'), `${Math.round(p.w * 100)} × ${Math.round(p.h * 100)}`].entries()) { const n = document.createElementNS(NS, 'text'); n.setAttribute('x', x); n.setAttribute('y', y + p.h * k + 13 + i * 13); n.textContent = text; if (i) n.setAttribute('class', 'dim'); svg.append(n); }
    x += w + gap; row = Math.max(row, hh);
  }
  svg.setAttribute('viewBox', `-2 -2 ${W + 4} ${y + row + 6}`); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', fill('Pattern pieces: {x}', { x: P.map(p => t(p.label, 'piece')).join(', ') })); box.replaceChildren(svg);
}
