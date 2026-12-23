// Inventory model and its screen. Cells 0-5 are the hotbar, 6-11 the pockets. A waist bag and a back bag add their own cells after those.
import { ITEMS, CAT, RECIPES, make } from './items.js';

const $ = i => document.getElementById(i), HOT = 6, POCKETS = 6, BASE = 18; // BASE: kg carried without strain
const COOK = [['hotmeal', 1, { beans: 1 }], ['hotmeal', 1, { oldcan: 1 }], ['hotmeal', 1, { noodles: 1, water: 1 }], ['hotmeal', 1, { potato: 2 }], ['hotmeal', 1, { tomatoes: 1, sardines: 1 }], ['water', 1, { dirty: 1 }]];
export const WEAR = [['head', 'Head'], ['face', 'Face'], ['body', 'Body'], ['hands', 'Hands'], ['back', 'Back'], ['waist', 'Waist'], ['light', 'Light']];
export const GEAR = ['head', 'face', 'body', 'hands', 'back', 'waist']; // worn things others can see
const BAGS = ['waist', 'back'], same = (a, b) => a && b && a.id === b.id && ITEMS[a.id].s > 1, room = id => ITEMS[id]?.slots || 0;
export const weightOf = it => { if (!it) return 0; const t = ITEMS[it.id]; let w = t.w * (it.uses ? 0.2 + 0.8 * it.uses / t.uses : it.n); if (it.ammo && t.ammo) w += it.ammo * ITEMS[t.ammo].w; for (const i of it.items || []) w += weightOf(i); return w; };

// Worn bags keep their things in this.bag. A bag that is not worn carries them in its own .items.
export class Inventory {
  constructor() { this.bag = Array(HOT + POCKETS).fill(null); this.worn = {}; }
  room(s) { return room(this.worn[s]?.id); }
  first(s) { return HOT + POCKETS + (s === 'back' ? this.room('waist') : 0); } // where a bag's cells start
  get parts() { return [['Pockets', HOT, POCKETS], ...BAGS.filter(s => this.room(s)).map(s => [ITEMS[this.worn[s].id].n, this.first(s), this.room(s)])]; }
  get cap() { return BASE + BAGS.reduce((n, s) => n + (ITEMS[this.worn[s]?.id]?.carry || 0), 0); }
  get weight() { let w = 0; for (const i of this.bag) w += weightOf(i); for (const k in this.worn) w += weightOf(this.worn[k]) * 0.5; return w; } // worn things weigh half
  count(id) { let n = 0; for (const i of this.bag) if (i?.id === id) n += i.n; return n; }
  take(id, n = 1) { let left = n; for (let k = this.bag.length - 1; k >= 0 && left; k--) { const i = this.bag[k]; if (i?.id !== id) continue; const t = Math.min(left, i.n); i.n -= t; left -= t; if (!i.n) this.bag[k] = null; } return n - left; }
  equip(it) { // puts it on and returns what was there
    const s = ITEMS[it.id].slot, old = this.unequip(s), n = room(it.id), l = (it.items || []).slice(0, n); this.worn[s] = it; delete it.items; if (n) this.bag.splice(this.first(s), 0, ...l, ...Array(n - l.length).fill(null)); return old;
  }
  unequip(s) { const it = this.worn[s]; if (!it) return null; const l = this.bag.splice(this.first(s), this.room(s)).filter(Boolean); delete this.worn[s]; if (l.length) it.items = l; return it; }
  stow(it, from = ['gun', 'bow', 'melee', 'med', 'throw'].includes(ITEMS[it.id].c) ? 0 : HOT) { // into free cells. Returns what did not fit
    if (it.items) return it; // a packed bag goes on your back, on the ground or in a box, never inside a bag
    const max = ITEMS[it.id].s; if (max > 1) for (const i of this.bag) if (same(i, it)) { const t = Math.min(it.n, max - i.n); i.n += t; it.n -= t; if (!it.n) return null; }
    let k = this.bag.findIndex((q, j) => !q && j >= from); if (k < 0) k = this.bag.indexOf(null); if (k < 0) return it; this.bag[k] = it; return null;
  }
  swap(it) { // a new bag over the old one: things move across, what does not fit stays in the old one, which is returned
    const old = this.equip(it); if (!old?.items) return old; const from = this.first(ITEMS[it.id].slot), rest = old.items.map(i => this.stow(i, from)).filter(Boolean); if (rest.length) old.items = rest; else delete old.items; return old;
  }
  wears(it) { const t = ITEMS[it.id]; return !!t.slot && (!this.worn[t.slot] || t.slots > this.room(t.slot)); } // would picking it up put it on?
  // Picks something up: on the body if that place is free, bags also if they are bigger than yours, else into the pack.
  // Returns { on: worn now, off: the bag it replaced, left: what stays behind, got: things taken out of a bag that stays behind }.
  gain(it) {
    if (this.wears(it)) return { on: true, off: this.swap(it) };
    if (!it.items) return { left: this.stow(it) };
    const n = it.items.length, rest = it.items.map(i => this.stow(i)).filter(Boolean); if (rest.length) it.items = rest; else delete it.items; return { left: it, got: n - rest.length };
  }
  add(it) { const r = this.gain(it); if (r.off) { const l = this.stow(r.off); if (l) return l; } return r.left || null; }
  wear(k) { // puts on what is in cell k. Returns a bag that has to be put down
    const it = this.bag[k]; this.bag[k] = null; const old = this.swap(it); if (!old) return null; if (!room(old.id)) { this.bag[k] = old; return null; } return this.stow(old);
  }
  takeOff(s) { // worn thing into the pack, if it and everything in it fits
    const a = this.first(s), b = a + this.room(s); if (this.bag.filter((q, k) => !q && (k < a || k >= b)).length <= this.bag.slice(a, b).filter(Boolean).length) return false; const it = this.unequip(s), l = it.items || []; delete it.items; for (const i of [...l, it]) this.stow(i); return true;
  }
  sort() { const o = Object.keys(CAT), l = this.bag.splice(HOT), n = l.length; this.bag.push(...Array(n).fill(null)); for (const it of l.filter(Boolean).sort((x, y) => o.indexOf(ITEMS[x.id].c) - o.indexOf(ITEMS[y.id].c) || x.id.localeCompare(y.id))) this.stow(it, HOT); }
  empty() { const l = [...BAGS.map(s => this.unequip(s)), ...this.bag, ...Object.values(this.worn)].filter(Boolean); this.bag.fill(null); this.worn = {}; return l; }
  has(needs) { for (const id in needs) if (this.count(id) < Math.max(1, needs[id])) return false; return true; }
  flame(use) { const l = this.bag.find(i => i?.id === 'lighter' && i.dur > 0); if (l) { if (use) { l.dur -= ITEMS.lighter.wear; if (l.dur <= 0) this.bag[this.bag.indexOf(l)] = null; } return true; } if (!this.count('matches')) return false; if (use) this.take('matches'); return true; }
}

// ---------- screen ----------
// api: { inv(), icon(id), use(item, cell), drop(item), msg(text), stats(), close(), sound(name) }
export function inventoryUI(api) {
  let box = null, fire = false, tab = 'near', drag = null, hover = null; const root = $('inv');
  const get = (z, k) => (z === 'bag' ? api.inv().bag : z === 'worn' ? api.inv().worn : box.items)[k], things = n => `${n} thing${n > 1 ? 's' : ''}`;
  const cell = (zone, k, it, hint = '') => { const t = it && ITEMS[it.id], bar = it && (it.dur !== undefined ? it.dur : it.charge !== undefined ? it.charge : null); return `<div class="slot${it ? ' has c-' + t.c : ''}" data-z="${zone}" data-k="${k}">${it ? api.icon(it.id) + (it.items ? `<b>${it.items.length} in</b>` : it.n > 1 ? `<b>${it.n}</b>` : it.uses ? `<b>${it.uses}×</b>` : t.mag ? `<b>${it.ammo}</b>` : '') + (bar !== null ? `<u style="width:${Math.max(4, bar)}%" class="${bar < 25 ? 'low' : ''}"></u>` : '') : hint ? `<em>${hint}</em>` : ''}</div>`; };
  const recipe = ([id, n, needs], i, src) => { const I = api.inv(), ok = I.has(needs); return `<button class="rec" data-r="${src}${i}" ${ok ? '' : 'disabled'}>${api.icon(id)}<span><b>${ITEMS[id].n}${n > 1 ? ' ×' + n : ''}</b><small>${Object.entries(needs).map(([k, v]) => `<i class="${I.count(k) >= Math.max(1, v) ? '' : 'no'}">${v ? v + ' ' : 'any '}${ITEMS[k].n.toLowerCase()}</i>`).join(', ')}</small></span></button>`; };
  const part = ([n, a, len]) => { const l = api.inv().bag.slice(a, a + len); return `<h4>${n}<span class="num">${l.filter(Boolean).length}/${len}</span></h4><div class="grid">${l.map((it, k) => cell('bag', a + k, it)).join('')}</div>`; };
  function render() {
    const I = api.inv(), w = I.weight, c = I.cap, r = w / c;
    $('iworn').innerHTML = WEAR.map(([k, n]) => cell('worn', k, I.worn[k], n)).join(''); $('ihot').innerHTML = I.bag.slice(0, HOT).map((it, k) => cell('bag', k, it, k + 1)).join(''); $('ibag').innerHTML = I.parts.map(part).join('') + (I.worn.back ? '' : '<p>A bag on your back gives you more room.</p>');
    $('iw').innerHTML = `<div class="wbar"><i style="width:${Math.min(100, r * 100)}%" class="${r > 1 ? 'over' : r > 0.7 ? 'mid' : ''}"></i></div><span class="num">${w.toFixed(1)} / ${c} kg</span><span>${r > 1 ? 'Overloaded: slow, and stamina drains even when walking' : r > 0.7 ? 'Heavy: stamina drains much faster' : r > 0.4 ? 'Stamina drains a little faster' : 'Light: full stamina'}</span>`; $('istat').innerHTML = api.stats();
    if (tab === 'near' && !box) tab = 'craft'; for (const b of root.querySelectorAll('[data-tab]')) { b.setAttribute('aria-pressed', b.dataset.tab === tab); if (b.dataset.tab === 'near') { b.hidden = !box; b.textContent = box?.title || ''; } if (b.dataset.tab === 'cook') b.hidden = !fire; }
    $('ibox').innerHTML = tab === 'near' ? (box.items.some(Boolean) ? '' : '<p>Empty. Drag things here to leave them.</p>') + `<div class="grid">${[...box.items, ...Array(Math.max(0, 12 - box.items.length)).fill(null)].map((it, k) => cell('box', k, it)).join('')}</div>${box.items.some(Boolean) ? '<button id="iall">Take all <kbd>E</kbd></button>' : ''}` : (tab === 'cook' ? COOK : RECIPES).map((x, i) => recipe(x, i, tab === 'cook' ? 'c' : 'r')).join('');
  }
  const put = (z, k, it) => { if (z === 'bag') api.inv().bag[k] = it; else box.items[k] = it; }, free = () => { const n = box.items.findIndex(i => !i); return n < 0 ? box.items.length : n; };
  const worn = it => { api.sound('cloth'); api.msg(`${ITEMS[it.id].n} on`); };
  function take(k) { // box cell k to the player. True if something you wanted stays behind
    const it = box.items[k]; if (!it) return false; const r = api.inv().gain(it); box.items[k] = r.left || r.off || null; if (r.on) worn(it); return !!r.left && (r.got === undefined || !!r.left.items);
  }
  function wear(k) { const it = api.inv().bag[k], off = api.inv().wear(k); if (off) api.drop(off); worn(it); render(); }
  function takeOff(s) { if (!api.inv().takeOff(s)) { api.msg(api.inv().room(s) ? 'Empty it first, or drag it out to put it down' : 'No room in your pack'); return; } api.sound('cloth'); render(); }
  function move(a, ak, b, bk, half) {
    const I = api.inv(), it = get(a, ak), to = get(b, bk); if (!it || a === b && String(ak) === String(bk)) return; const t = ITEMS[it.id];
    if (b === 'worn') { if (t.slot !== bk) { api.msg('That does not go there'); return; } if (a === 'bag') { wear(ak); return; } box.items[ak] = I.swap(it); worn(it); render(); return; }
    if (a === 'worn') { if (b === 'bag') { to && ITEMS[to.id].slot === ak ? wear(bk) : takeOff(ak); return; } if (to && ITEMS[to.id].slot !== ak) bk = free(); const on = box.items[bk]; box.items[bk] = on ? I.swap(on) : I.unequip(ak); api.sound('cloth'); render(); return; }
    if (a === 'box' && b === 'bag' && (it.items || I.wears(it))) { send(a, ak); return; } if (to?.items && a === 'bag') { api.msg('Put that bag on, or take the things out first'); return; }
    if (half && it.n > 1 && (!to || same(it, to))) { const n = Math.min(Math.ceil(it.n / 2), to ? t.s - to.n : 99); it.n -= n; if (to) to.n += n; else put(b, bk, { ...it, n }); }
    else if (same(it, to)) { const n = Math.min(it.n, t.s - to.n); to.n += n; it.n -= n; if (!it.n) put(a, ak, null); } else { put(a, ak, to || null); put(b, bk, it); }
    api.sound('click'); render();
  }
  function send(z, k) { // shift-click: to the other side
    const it = get(z, k); if (!it) return; if (z === 'box') { if (take(k)) api.msg('No room for that'); api.sound('loot'); }
    else if (box && tab === 'near') { box.items[free()] = z === 'worn' ? api.inv().unequip(k) : it; if (z === 'bag') put(z, k, null); api.sound('click'); } else if (z === 'worn') { takeOff(k); return; } else if (ITEMS[it.id].slot) { wear(k); return; } else if (k >= HOT) { const n = api.inv().bag.findIndex((i, j) => !i && j < HOT); if (n >= 0) move('bag', k, 'bag', n); return; } render();
  }
  function takeAll() { const o = box.items.map((it, k) => k).sort((a, b) => room(box.items[b]?.id) - room(box.items[a]?.id)), left = o.map(take).some(Boolean); if (left) api.msg('Your pack is full'); api.sound('loot'); render(); if (!left) api.close(); } // bags first, they make room
  function use(z, k) { const it = get(z, k); if (!it) return; if (z !== 'bag') return send(z, k); if (ITEMS[it.id].slot) return wear(k); api.use(it, k); render(); }
  function drop(z, k) { const it = z === 'worn' ? api.inv().unequip(k) : get(z, k); if (!it) return; if (z !== 'worn') put(z, k, null); api.drop(it); render(); }
  function tip(it, x, y) { const e = $('itip'); if (!it) { e.hidden = true; return; } const t = ITEMS[it.id], r = [];
    if (t.dmg) r.push(`Damage ${t.pellets ? t.dmg + ' × ' + t.pellets : t.dmg}`); if (t.ammo) r.push(`Uses ${ITEMS[t.ammo].n.toLowerCase()}`); if (t.noise) r.push(`Heard from ${t.noise} m`); if (t.reach) r.push(`Reach ${t.reach} m`); if (t.f) r.push(`Food +${t.f}`); if (t.h) r.push(`Water ${t.h > 0 ? '+' : '−'}${Math.abs(t.h)}`); if (t.hp) r.push(`Health +${t.hp}`); if (t.stam) r.push(`Stamina +${t.stam}`); if (t.ar) r.push(`Stops ${Math.round(t.ar * 100)}% of damage`); if (t.bite) r.push(`Bites ${Math.round((1 - t.bite) * 100)}% less likely`); if (t.slots) r.push(`${t.slots} slots, ${t.carry} kg more without strain`); if (it.items) r.push(`${things(it.items.length)} inside`); if (it.dur !== undefined) r.push(`Condition ${Math.ceil(it.dur)}%`); if (it.charge !== undefined) r.push(`Charge ${Math.ceil(it.charge)}%`);
    e.innerHTML = `<b>${t.n}</b><small>${t.slots ? 'Bag' : CAT[t.c]} · ${weightOf(it).toFixed(2)} kg</small>${r.map(q => `<div>${q}</div>`).join('')}${t.d ? `<p>${t.d}</p>` : ''}`; e.hidden = false; const b = e.getBoundingClientRect(); e.style.left = Math.min(x + 18, innerWidth - b.width - 8) + 'px'; e.style.top = Math.min(y + 14, innerHeight - b.height - 8) + 'px'; }
  const at = e => { const s = e.target.closest?.('.slot'); return s && { z: s.dataset.z, k: s.dataset.z === 'worn' ? s.dataset.k : +s.dataset.k }; };
  root.addEventListener('pointerdown', e => { const s = at(e); if (!s || !get(s.z, s.k)) return; if (e.button === 2) { tip(null); use(s.z, s.k); return; } if (e.shiftKey) { send(s.z, s.k); return; } drag = { ...s, x: e.clientX, y: e.clientY, on: false }; });
  root.addEventListener('pointermove', e => { const g = $('ighost'); if (drag) { if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) { drag.on = true; g.innerHTML = api.icon(get(drag.z, drag.k).id); g.hidden = false; tip(null); } if (drag.on) { g.style.left = e.clientX + 'px'; g.style.top = e.clientY + 'px'; } return; } const s = at(e); hover = s; tip(s && get(s.z, s.k), e.clientX, e.clientY); });
  addEventListener('pointerup', e => { if (!drag) return; const d = drag; drag = null; $('ighost').hidden = true; if (!d.on) return; const el = document.elementFromPoint(e.clientX, e.clientY), s = el && at({ target: el }); if (s) move(d.z, d.k, s.z, s.k, e.altKey || e.ctrlKey); else if (!el?.closest('.ipan')) drop(d.z, d.k); });
  root.addEventListener('dblclick', e => { const s = at(e); if (s) use(s.z, s.k); });
  root.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.tab) { tab = b.dataset.tab; render(); } else if (b.id === 'iall') takeAll(); else if (b.id === 'isort') { api.inv().sort(); render(); }
    else if (b.dataset.r) { const [id, n, needs] = (b.dataset.r[0] === 'c' ? COOK : RECIPES)[+b.dataset.r.slice(1)], I = api.inv(); if (!I.has(needs)) return; for (const k in needs) if (needs[k]) I.take(k, needs[k]); const r = I.gain(make(id, n)); for (const l of [r.left, r.off]) if (l) api.drop(l); api.sound(b.dataset.r[0] === 'c' ? 'fire' : 'wood'); api.msg(`Made ${ITEMS[id].n.toLowerCase()}${r.on ? ' and put it on' : ''}`); render(); } });
  return {
    open(b, f) { box = b; fire = !!f; tab = f ? 'cook' : b ? 'near' : 'craft'; root.hidden = false; render(); }, close() { root.hidden = true; tip(null); drag = null; $('ighost').hidden = true; if (box) { box.items = box.items.filter(Boolean); box.done?.(box.items); } box = null; }, render,
    key(code) { if (code === 'KeyE') { if (box?.items.some(Boolean) && tab === 'near') takeAll(); else api.close(); } else if (hover && code === 'KeyX') drop(hover.z, hover.k); else if (hover?.z === 'bag' && /^Digit[1-6]$/.test(code)) move('bag', hover.k, 'bag', +code[5] - 1); },
  };
}
