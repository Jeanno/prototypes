import { t, fill, inside, words, attribute } from './i18n.js?v=0cd454fef7';

/** h('button.big', {id, onclick, ...}, children): a small element builder. Text, titles and aria-labels are given in English and shown in the page's language; where: see t() in i18n.js. */
export function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.'), e = document.createElement(name), { where } = props; if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) { if (v === undefined || v === null || v === false || k === 'where') continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'style') e.style.cssText = v; else if (k === 'title' || k === 'aria-label') attribute(e, k, v, where); else if (k in e && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v); }
  e.append(...kids.flat(3).filter(k => k !== null && k !== undefined && k !== false).map(k => typeof k === 'string' ? words(k, where) : k)); return e;
}

const P = {
  undo: 'M9 7 4.5 11.5 9 16M5 11.5h9a5 5 0 0 1 0 10h-3', redo: 'M15 7l4.5 4.5L15 16m4-4.5h-9a5 5 0 0 0 0 10h3', save: 'M12 3.5v11m-4.5-4L12 15l4.5-4.5M4.5 16.5v4h15v-4',
  turn: 'M12 6c5 0 9 2 9 4.8 0 2.4-3 4.2-7 4.7M12 6c-5 0-9 2-9 4.8 0 2 2 3.6 5 4.4M16.500 12.500 13.500 15.700l3.300 2.800', pull: 'M8 12.500V6.200a1.600 1.600 0 0 1 3.200 0V11m0-1V4.600a1.600 1.600 0 0 1 3.200 0V11m0-4.200a1.600 1.600 0 0 1 3.200 0V15a6 6 0 0 1-6 6c-3 0-4.200-1.300-5.700-3.900L3.700 13.500a1.600 1.600 0 0 1 2.700-1.700L8 14',
  pose: 'M12 3.200a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM12 8.500v6M4.500 6.500 12 10l7.500-1M12 14.500l-4 6.500M12 14.500l5 2.500 0 4.500', pause: 'M8.500 5v14M15.500 5v14', play: 'M8 5l11 7-11 7z', wind: 'M3 9h10.500a2.500 2.500 0 1 0-2.400-3.200M3 13h15a2.800 2.800 0 1 1-2.700 3.600M3 17h7.500a2 2 0 1 1-1.900 2.600', shake: 'M7 5v14M17 5v14M3.500 9v6M20.500 9v6M12 3.500v17',
  clothes: 'M8.500 4 3.500 7l1.700 4L8 10v10h8V10l2.800 1 1.700-4-5-3c-.6 1.500-1.800 2.300-3.500 2.300S9.100 5.500 8.500 4Z', fabric: 'M4 6c2.700-2 5.300 2 8 0s5.300 2 8 0v12c-2.700 2-5.300-2-8 0s-5.300-2-8 0zM8 5.800v12M12 6v12M16 6.200v12M4 10c2.700-2 5.300 2 8 0s5.300 2 8 0M4 14c2.700-2 5.300 2 8 0s5.300 2 8 0', fit: 'M3 9h18v6.500H3zM6.500 9v3M10 9v4M13.500 9v3M17 9v4',
  doll: 'M12 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6ZM9 9.800c-1.500 2-.5 3.500-.5 5.200 0 2-1.500 3-1.500 6M15 9.800c1.500 2 .5 3.500.5 5.200 0 2 1.500 3 1.500 6', draw: 'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8ZM12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300 7 7M17 17l1.700 1.700M18.700 5.300 17 7M7 17l-1.700 1.700', dice: 'M5 5h14v14H5zM9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01', close: 'M6 6l12 12M18 6 6 18', chevron: 'M6 9.500l6 6 6-6', globe: 'M12 3.500a8.500 8.500 0 1 1 0 17 8.500 8.500 0 0 1 0-17ZM3.500 12h17M12 3.500c5 5 5 12 0 17M12 3.500c-5 5-5 12 0 17', mirror: 'M12 3.500v17M9 7 3.500 17H9zM15 7l5.500 10H15z',
};
export function icon(n) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', P[n]); s.append(p); return s; }

/** Greys a button out but keeps it a live one: Safari zooms the page on a double tap over a button that is really disabled. */
export const off = (b, no) => { b.setAttribute('aria-disabled', String(!!no)); return b; };

/** The small button that puts one setting back. to: what gets the focus, as the button goes away. */
export const back = (id, name, f, to, label = fill('Reset {x}', { x: inside(t(name, id)) })) => h('button.back', { type: 'button', id: 'back-' + id, title: label, 'aria-label': label, onclick: () => { document.getElementById(to || id)?.focus({ preventScroll: true }); f(); } }, icon('undo'));

/** A slider that pulls out like a tape measure. to/from map the stored value onto the slider. base: the value it starts with; reset: puts it back. */
export function tape({ id, label, min, max, step = 'any', value, show = v => v, log, on, done, base, reset }) {
  const to = log ? Math.log : x => x, from = log ? Math.exp : x => x, a = to(min); let b = to(max), want = to(value); const gap = step === 'any' || log ? (b - a) / 200 : step, home = base === undefined ? null : Math.min(b, Math.max(a, to(base))), undo = reset && back(id, label, reset), out = h('output', { for: id });
  const inp = h('input', { id, type: 'range', min: String(a), max: String(b), step: String(log ? (b - a) / 200 : step === 'any' ? (b - a) / 200 : step), value: String(to(value)), oninput: () => { want = +inp.value; paint(); on(from(want)); }, onchange: () => { if (touched) inp.blur(); done?.(); } });
  // Safari on iPhone does not drag the knob of a slider that has the focus (WebKit bug 266283), so a finger never leaves it focused
  let touched = false; inp.addEventListener('touchstart', () => { touched = true; inp.blur(); }, { passive: true }); inp.addEventListener('keydown', () => { touched = false; });
  // a swipe that turns out to scroll the panel must not leave the slider moved
  let start = inp.value; inp.addEventListener('pointerdown', () => { start = inp.value; }); inp.addEventListener('pointercancel', () => { if (inp.value !== start) { inp.value = start; want = +start; paint(); on(from(want)); } });
  const paint = () => { const v = from(+inp.value); inp.style.setProperty('--p', (+inp.value - a) / (b - a)); const s = t(show(v), id); out.textContent = s; inp.setAttribute('aria-valuetext', s); if (undo) undo.classList.toggle('off', home === null || Math.abs(+inp.value - home) < gap * .51); };
  paint(); inp.limit = m => { if (to(m) === b) return; b = to(m); inp.max = String(b); inp.value = String(Math.min(b, want)); paint(); }; // the end of the tape can move
  return h('div.tape', {}, h('label', { for: id, where: id }, label), undo, out, inp);
}
export const chips = (name, list, current, pick, cls = '') => h('div.chips' + (cls && '.' + cls), { role: 'group', 'aria-label': name.replace(/^fit-/, ''), where: name.startsWith('fit-') ? 'row' : 'group' }, list.map(([k, label, extra]) => h('button.chip', { type: 'button', id: `${name}-${k}`.replace(/\W+/g, '-'), where: name, 'aria-pressed': String(k === current), onclick: () => pick(k) }, extra, label)));
export const swatch = (id, label, value, on, done, base, reset) => h('div.swatch', {}, h('label', { for: id }, h('input', { type: 'color', id, value, oninput: e => on(e.target.value), onchange: () => done() }), h('span', { where: id }, label)), reset && value !== base && back(id, fill('{x} colour', { x: t(label, id) }), reset));
