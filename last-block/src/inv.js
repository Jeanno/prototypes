// Inventory model and its screen. Slots 0-5 are the hotbar; the rest is the pack.
import { ITEMS, CAT, RECIPES, make } from './items.js';

const $ = i => document.getElementById(i), HOT = 6, PACK = 18, BASE = 18; // kg carried without strain
const COOK = [['hotmeal', 1, { beans: 1 }], ['hotmeal', 1, { oldcan: 1 }], ['hotmeal', 1, { noodles: 1, water: 1 }], ['hotmeal', 1, { potato: 2 }], ['hotmeal', 1, { tomatoes: 1, sardines: 1 }], ['water', 1, { dirty: 1 }]];
export const WEAR = [['head', 'Head'], ['face', 'Face'], ['body', 'Body'], ['hands', 'Hands'], ['back', 'Back'], ['light', 'Light']];
const same = (a, b) => a && b && a.id === b.id && ITEMS[a.id].s > 1;
export const weightOf = it => { if (!it) return 0; const t = ITEMS[it.id]; let w = t.w * (it.uses ? 0.2 + 0.8 * it.uses / t.uses : it.n); if (it.ammo && t.ammo) w += it.ammo * ITEMS[t.ammo].w; return w; };

export class Inventory {
  constructor() { this.bag = []; this.worn = {}; this.fit(); }
  get size() { return HOT + PACK + (this.worn.back ? ITEMS[this.worn.back.id].slots : 0); }
  get cap() { return BASE + (this.worn.back ? ITEMS[this.worn.back.id].carry : 0); }
  get weight() { let w = 0; for (const i of this.bag) w += weightOf(i); for (const k in this.worn) w += weightOf(this.worn[k]) * 0.5; return w; } // worn things weigh half
  fit() { const over = this.bag.splice(this.size).filter(Boolean); while (this.bag.length < this.size) this.bag.push(null); return over; }
  count(id) { let n = 0; for (const i of this.bag) if (i?.id === id) n += i.n; return n; }
  take(id, n = 1) { let left = n; for (let k = this.bag.length - 1; k >= 0 && left; k--) { const i = this.bag[k]; if (i?.id !== id) continue; const t = Math.min(left, i.n); i.n -= t; left -= t; if (!i.n) this.bag[k] = null; } return n - left; }
  add(it) { // returns what did not fit
    if (ITEMS[it.id].s > 1) for (const i of this.bag) if (same(i, it)) { const t = Math.min(it.n, ITEMS[it.id].s - i.n); i.n += t; it.n -= t; if (!it.n) return null; }
    const c = ITEMS[it.id].c, hot = ['gun', 'bow', 'melee', 'med', 'throw'].includes(c), from = hot ? 0 : HOT; let k = -1; for (let j = from; j < this.bag.length; j++) if (!this.bag[j]) { k = j; break; } if (k < 0) k = this.bag.indexOf(null);
    if (k < 0) return it; this.bag[k] = { ...it, n: it.n }; return null;
  }
  has(needs) { for (const id in needs) if (this.count(id) < Math.max(1, needs[id])) return false; return true; }
  flame(use) { const l = this.bag.find(i => i?.id === 'lighter' && i.dur > 0); if (l) { if (use) { l.dur -= ITEMS.lighter.wear; if (l.dur <= 0) this.bag[this.bag.indexOf(l)] = null; } return true; } if (!this.count('matches')) return false; if (use) this.take('matches'); return true; }
}

// ---------- screen ----------
// api: { inv(), icon(id), use(item, where), drop(item), equip(slot), msg(text), stats(), close(), sound(name) }
export function inventoryUI(api) {
  let box = null, fire = false, tab = 'near', drag = null, hover = null; const root = $('inv');
  const list = z => z === 'bag' ? api.inv().bag : z === 'worn' ? api.inv().worn : box.items;
  const cell = (zone, k, it, hint = '') => { const t = it && ITEMS[it.id], bar = it && (it.dur !== undefined ? it.dur : it.charge !== undefined ? it.charge : null); return `<div class="slot${it ? ' has c-' + t.c : ''}" data-z="${zone}" data-k="${k}">${it ? api.icon(it.id) + (it.n > 1 ? `<b>${it.n}</b>` : it.uses ? `<b>${it.uses}×</b>` : t.mag ? `<b>${it.ammo}</b>` : '') + (bar !== null ? `<u style="width:${Math.max(4, bar)}%" class="${bar < 25 ? 'low' : ''}"></u>` : '') : hint ? `<em>${hint}</em>` : ''}</div>`; };
  const recipe = ([id, n, needs], i, src) => { const I = api.inv(), ok = I.has(needs); return `<button class="rec" data-r="${src}${i}" ${ok ? '' : 'disabled'}>${api.icon(id)}<span><b>${ITEMS[id].n}${n > 1 ? ' ×' + n : ''}</b><small>${Object.entries(needs).map(([k, v]) => `<i class="${I.count(k) >= Math.max(1, v) ? '' : 'no'}">${v ? v + ' ' : 'any '}${ITEMS[k].n.toLowerCase()}</i>`).join(', ')}</small></span></button>`; };
  function render() {
    const I = api.inv(), w = I.weight, c = I.cap, r = w / c;
    $('iworn').innerHTML = WEAR.map(([k, n]) => cell('worn', k, I.worn[k], n)).join(''); $('ihot').innerHTML = I.bag.slice(0, HOT).map((it, k) => cell('bag', k, it, k + 1)).join(''); $('ibag').innerHTML = I.bag.slice(HOT).map((it, k) => cell('bag', k + HOT, it)).join('');
    $('iw').innerHTML = `<div class="wbar"><i style="width:${Math.min(100, r * 100)}%" class="${r > 1 ? 'over' : r > 0.7 ? 'mid' : ''}"></i></div><span class="num">${w.toFixed(1)} / ${c} kg</span><span>${r > 1 ? 'Overloaded: slow, and stamina drains even when walking' : r > 0.7 ? 'Heavy: stamina drains much faster' : r > 0.4 ? 'Stamina drains a little faster' : 'Light: full stamina'}</span>`; $('istat').innerHTML = api.stats();
    if (tab === 'near' && !box) tab = 'craft'; for (const b of root.querySelectorAll('[data-tab]')) { b.setAttribute('aria-pressed', b.dataset.tab === tab); if (b.dataset.tab === 'near') { b.hidden = !box; b.textContent = box?.title || ''; } if (b.dataset.tab === 'cook') b.hidden = !fire; }
    $('ibox').innerHTML = tab === 'near' ? (box.items.some(Boolean) ? '' : '<p>Empty. Drag things here to leave them.</p>') + `<div class="grid">${[...box.items, ...Array(Math.max(0, 12 - box.items.length)).fill(null)].map((it, k) => cell('box', k, it)).join('')}</div>${box.items.some(Boolean) ? '<button id="iall">Take all <kbd>E</kbd></button>' : ''}` : (tab === 'cook' ? COOK : RECIPES).map((x, i) => recipe(x, i, tab === 'cook' ? 'c' : 'r')).join('');
  }
  const put = (z, k, it) => { if (z === 'bag') api.inv().bag[k] = it; else if (z === 'worn') { if (it) api.inv().worn[k] = it; else delete api.inv().worn[k]; } else box.items[k] = it; };
  const spill = () => { for (const i of api.inv().fit()) api.drop(i); };
  function move(a, ak, b, bk, half) {
    const it = list(a)[ak]; if (!it || a === b && String(ak) === String(bk)) return; const to = list(b)[bk], t = ITEMS[it.id];
    if (b === 'worn' && t.slot !== bk || a === 'worn' && to && ITEMS[to.id].slot !== ak) { api.msg(b === 'worn' ? 'That does not go there' : 'Swap it for something you can wear'); return; }
    if (half && it.n > 1 && (!to || same(it, to))) { const n = Math.min(Math.ceil(it.n / 2), to ? t.s - to.n : 99); it.n -= n; if (to) to.n += n; else put(b, bk, { ...it, n }); }
    else if (same(it, to)) { const n = Math.min(it.n, t.s - to.n); to.n += n; it.n -= n; if (!it.n) put(a, ak, null); } else { put(a, ak, to || null); put(b, bk, it); }
    api.sound('click'); spill(); render();
  }
  function send(z, k) { // shift-click: to the other side
    const it = list(z)[k]; if (!it) return; if (z === 'box') { const left = api.inv().add({ ...it }); put('box', k, left); if (left) api.msg('No room for that'); api.sound('loot'); }
    else if (box && tab === 'near') { let n = box.items.findIndex(i => !i); if (n < 0) n = box.items.length; box.items[n] = it; put(z, k, null); api.sound('click'); } else if (z === 'worn') { put(z, k, null); const l = api.inv().add(it); if (l) put(z, k, l); } else if (ITEMS[it.id].slot) wear(k); else if (k >= HOT) { const n = api.inv().bag.findIndex((i, j) => !i && j < HOT); if (n >= 0) move('bag', k, 'bag', n); return; } spill(); render();
  }
  function wear(k) { const I = api.inv(), it = I.bag[k], s = ITEMS[it.id].slot, old = I.worn[s]; I.worn[s] = it; I.bag[k] = old || null; spill(); api.sound('cloth'); render(); }
  const takeAll = () => { box.items = box.items.map(i => i && api.inv().add({ ...i })); if (box.items.some(Boolean)) api.msg('Your pack is full'); api.sound('loot'); render(); if (!box.items.some(Boolean)) api.close(); };
  function use(z, k) { const it = list(z)[k]; if (!it) return; if (z === 'box') return send(z, k); if (z === 'worn') return send(z, k); if (ITEMS[it.id].slot) return wear(k); api.use(it, k); render(); }
  function tip(it, x, y) { const e = $('itip'); if (!it) { e.hidden = true; return; } const t = ITEMS[it.id], r = [];
    if (t.dmg) r.push(`Damage ${t.pellets ? t.dmg + ' × ' + t.pellets : t.dmg}`); if (t.ammo) r.push(`Uses ${ITEMS[t.ammo].n.toLowerCase()}`); if (t.noise) r.push(`Heard from ${t.noise} m`); if (t.reach) r.push(`Reach ${t.reach} m`); if (t.f) r.push(`Food +${t.f}`); if (t.h) r.push(`Water ${t.h > 0 ? '+' : '−'}${Math.abs(t.h)}`); if (t.hp) r.push(`Health +${t.hp}`); if (t.stam) r.push(`Stamina +${t.stam}`); if (t.ar) r.push(`Stops ${Math.round(t.ar * 100)}% of damage`); if (t.bite) r.push(`Bites ${Math.round((1 - t.bite) * 100)}% less likely`); if (t.slots) r.push(`+${t.slots} slots, +${t.carry} kg`); if (it.dur !== undefined) r.push(`Condition ${Math.ceil(it.dur)}%`); if (it.charge !== undefined) r.push(`Charge ${Math.ceil(it.charge)}%`);
    e.innerHTML = `<b>${t.n}</b><small>${CAT[t.c]} · ${weightOf(it).toFixed(2)} kg</small>${r.map(q => `<div>${q}</div>`).join('')}${t.d ? `<p>${t.d}</p>` : ''}`; e.hidden = false; const b = e.getBoundingClientRect(); e.style.left = Math.min(x + 18, innerWidth - b.width - 8) + 'px'; e.style.top = Math.min(y + 14, innerHeight - b.height - 8) + 'px'; }
  const at = e => { const s = e.target.closest?.('.slot'); return s && { z: s.dataset.z, k: s.dataset.z === 'worn' ? s.dataset.k : +s.dataset.k }; };
  root.addEventListener('pointerdown', e => { const s = at(e); if (!s || !list(s.z)[s.k]) return; if (e.button === 2) { tip(null); use(s.z, s.k); return; } if (e.shiftKey) { send(s.z, s.k); return; } drag = { ...s, x: e.clientX, y: e.clientY, on: false }; });
  root.addEventListener('pointermove', e => { const g = $('ighost'); if (drag) { if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) { drag.on = true; g.innerHTML = api.icon(list(drag.z)[drag.k].id); g.hidden = false; tip(null); } if (drag.on) { g.style.left = e.clientX + 'px'; g.style.top = e.clientY + 'px'; } return; } const s = at(e); hover = s; tip(s && list(s.z)[s.k], e.clientX, e.clientY); });
  addEventListener('pointerup', e => { if (!drag) return; const d = drag; drag = null; $('ighost').hidden = true; if (!d.on) return; const el = document.elementFromPoint(e.clientX, e.clientY), s = el && at({ target: el }); if (s) move(d.z, d.k, s.z, s.k, e.altKey || e.ctrlKey); else if (!el?.closest('.ipan')) { const it = list(d.z)[d.k]; put(d.z, d.k, null); api.drop(it); spill(); render(); } });
  root.addEventListener('dblclick', e => { const s = at(e); if (s) use(s.z, s.k); });
  root.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.tab) { tab = b.dataset.tab; render(); } else if (b.id === 'iall') takeAll(); else if (b.id === 'isort') { const I = api.inv(), o = Object.keys(CAT), p = I.bag.splice(HOT).filter(Boolean); while (I.bag.length < I.size) I.bag.push(null); p.sort((x, y) => o.indexOf(ITEMS[x.id].c) - o.indexOf(ITEMS[y.id].c) || x.id.localeCompare(y.id)); const over = []; let n = HOT; for (const it of p) { const l = I.bag.slice(HOT).find(q => same(q, it) && q.n < ITEMS[it.id].s); if (l) { const t = Math.min(it.n, ITEMS[it.id].s - l.n); l.n += t; it.n -= t; if (!it.n) continue; } if (n < I.bag.length) I.bag[n++] = it; else over.push(it); } over.forEach(api.drop); render(); }
    else if (b.dataset.r) { const [id, n, needs] = (b.dataset.r[0] === 'c' ? COOK : RECIPES)[+b.dataset.r.slice(1)], I = api.inv(); if (!I.has(needs)) return; for (const k in needs) if (needs[k]) I.take(k, needs[k]); const l = I.add(make(id, n)); if (l) api.drop(l); api.sound(b.dataset.r[0] === 'c' ? 'fire' : 'wood'); api.msg(`Made ${ITEMS[id].n.toLowerCase()}`); render(); } });
  return {
    open(b, f) { box = b; fire = !!f; tab = f ? 'cook' : b ? 'near' : 'craft'; root.hidden = false; render(); }, close() { root.hidden = true; tip(null); drag = null; $('ighost').hidden = true; if (box) { box.items = box.items.filter(Boolean); box.done?.(box.items); } box = null; }, render,
    key(code) { if (code === 'KeyE') { if (box?.items.some(Boolean) && tab === 'near') takeAll(); else api.close(); } else if (hover && code === 'KeyX') { const it = list(hover.z)[hover.k]; if (it) { put(hover.z, hover.k, null); api.drop(it); spill(); render(); } } else if (hover?.z === 'bag' && /^Digit[1-6]$/.test(code)) move('bag', hover.k, 'bag', +code[5] - 1); },
  };
}
