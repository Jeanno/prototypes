import { WORDS } from './words.js?v=717b153da3';

/** The languages of the page, each named in itself. Every entry in words.js lists its translations in this order, without English. */
export const LANGS = [['en', 'English'], ['zh-Hant', '繁體中文'], ['zh-Hans', '简体中文'], ['ja', '日本語'], ['ko', '한국어'], ['es', 'Español']];
const KEY = 'toile-lang', known = k => LANGS.some(l => l[0] === k);
let lang = 'en', at = -1; const made = new Set();
/** Texts that were shown but are not in words.js. tools/check/words.mjs fails if there are any. */
export const missing = new Set();
export const language = () => lang;
export function setLanguage(k) { lang = known(k) ? k : 'en'; at = LANGS.findIndex(l => l[0] === lang) - 1; }

/**
 * The text in the page's language. where: the control it belongs to, for words that mean different things in different places:
 * 'print/Plain' in words.js goes before 'Plain'. English is the key, so it shows wherever a translation is missing.
 */
export function t(text, where) {
  if (at < 0) return text; const own = where + '/' + text, w = Object.hasOwn(WORDS, own) ? WORDS[own] : Object.hasOwn(WORDS, text) ? WORDS[text] : null;
  if (w) { made.add(w[at]); return w[at]; }
  if ((/\d/.test(text) ? /[A-Za-z]{4}/ : /[A-Za-z]{2}/).test(text) && !made.has(text)) missing.add(where ? own : text); return text;
}
/** A sentence with gaps: fill('Reset to {x}', { x }). What goes in the gaps is translated by the caller. */
export function fill(text, gaps) { const s = t(text).replace(/\{(\w+)\}/g, (_, k) => gaps[k]); made.add(s); return s; }
/** English puts names inside a sentence in small letters. */
export const inside = s => lang === 'en' || lang === 'es' ? s.toLowerCase() : s;

/** A text node that remembers its English, so relabel() can change its language later. */
export function words(text, where) { const n = document.createTextNode(t(text, where)); n.en = text; n.where = where; return n; }
export function attribute(e, name, text, where) { (e.en ||= {})[name] = text; e.where = where; e.setAttribute(name, t(text, where)); }
const every = root => [root, ...root.querySelectorAll('*')];
/** Notes the English of everything written in index.html. */
export function adopt(root) {
  for (const e of every(root)) {
    if (e.closest('[translate=no]')) continue; for (const a of ['title', 'aria-label', 'alt']) if (e.hasAttribute(a)) (e.en ||= {})[a] = e.getAttribute(a);
    for (const c of e.childNodes) if (c.nodeType === 3 && /[A-Za-z]/.test(c.data)) c.en = c.data.trim();
  }
}
/** Puts everything that remembers its English into the current language. */
export function relabel(root) { for (const e of every(root)) { for (const a in e.en) e.setAttribute(a, t(e.en[a], e.where)); for (const c of e.childNodes) if (c.en) c.data = t(c.en, c.where); } }

/** One of the page's languages for a browser's language tag, or nothing. */
export function match(tag) {
  const p = String(tag).toLowerCase().split(/[-_]/); if (p[0] === 'yue') return p.includes('hans') ? 'zh-Hans' : 'zh-Hant';
  if (p[0] === 'zh') return p.includes('hant') || !p.includes('hans') && ['tw', 'hk', 'mo'].some(r => p.includes(r)) ? 'zh-Hant' : 'zh-Hans'; return known(p[0]) ? p[0] : null;
}
/** What the visitor chose here before, else the first of the browser's languages that the page has, else English. */
export function preferred() { try { const k = localStorage.getItem(KEY); if (known(k)) return k; } catch {} return (navigator.languages?.length ? navigator.languages : [navigator.language]).map(match).find(Boolean) || 'en'; }
export function remember(k) { try { localStorage.setItem(KEY, k); } catch {} }
