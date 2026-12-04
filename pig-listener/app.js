import { Analyzer, toClip, clipSpectrogram } from './dsp.js';
import { TYPES, TYPE, LABELABLE, DEFAULT_CONTEXTS, Classifier, typeOf } from './classify.js';
import * as db from './store.js';
import { demo } from './synth.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const pad2 = n => String(n).padStart(2, '0');
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const fmtTime = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const fmtDur = ms => { const m = Math.floor(ms / 60000); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${pad2(m % 60)}m`; };
const ago = t => { const s = (Date.now() - t) / 1000; return s < 10 ? 'just now' : s < 60 ? `${s | 0}s ago` : s < 3600 ? `${s / 60 | 0}m ago` : fmtTime(t); };
const frame = () => new Promise(r => requestAnimationFrame(r));
const PLAY = '<svg class="i" viewBox="0 0 24 24" style="width:14px;height:14px;fill:currentColor;stroke:none"><path d="M7 4.5v15l13-7.5z"/></svg>';
const CTX_COLORS = ['#ffb547', '#6fd08c', '#4fc1e8', '#a98bff', '#ff7eb6', '#f2e35b', '#c9a27e', '#ff5a52'];

const S = {
  events: [], byId: new Map(), clf: new Classifier(), ledger: new Map(), dirty: new Set(),
  settings: { sens: 12, keepDays: 7, dropNotPig: true, ...load('ww.settings', {}) },
  contexts: load('ww.contexts', DEFAULT_CONTEXTS),
  ctx: load('ww.ctx', null),
  run: null, map: load('ww.map', null), view: 'live',
  hDay: new Date(new Date().setHours(0, 0, 0, 0)).getTime(), hType: null, hHour: null,
  lasso: false, sinceFit: 0,
};
const ctxName = id => S.contexts.find(c => c.id === id)?.name || id;
const activeCtx = () => S.ctx && Date.now() < S.ctx.until ? S.ctx.id : null;

// ---------- Audio ----------
async function start(kind) {
  audioSession(kind === 'mic' ? 'play-and-record' : 'playback');
  const ac = new (window.AudioContext || window.webkitAudioContext)();
  const resumed = ac.resume();
  if (S.run) await stop();
  await resumed;
  let src, stream;
  try {
    if (kind === 'mic') {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
      src = ac.createMediaStreamSource(stream);
    } else {
      const x = demo(ac.sampleRate), buf = ac.createBuffer(1, x.length, ac.sampleRate);
      buf.copyToChannel(x, 0);
      src = ac.createBufferSource(); src.buffer = buf; src.connect(ac.destination);
      src.onended = () => { if (S.run?.src === src) stop(); };
    }
  } catch (err) {
    ac.close();
    toast(err.name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it in the browser settings.' : `Couldn't start: ${err.message}`);
    return;
  }
  const an = new Analyzer(ac.sampleRate, { sensitivity: S.settings.sens, onFrame: drawColumn, onEvent: e => addEvent(e, kind, Date.now() - (an.written - e.endSample) / an.sr * 1000 - e.dur * 1000) });
  let node;
  if (ac.audioWorklet) {
    await ac.audioWorklet.addModule('worklet.js');
    node = new AudioWorkletNode(ac, 'tap', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    node.port.onmessage = m => an.push(m.data);
  } else {
    node = ac.createScriptProcessor(2048, 1, 1);
    node.onaudioprocess = ev => an.push(new Float32Array(ev.inputBuffer.getChannelData(0)));
  }
  const silent = ac.createGain(); silent.gain.value = 0;
  src.connect(node); node.connect(silent); silent.connect(ac.destination);
  if (kind === 'demo') src.start();
  ac.onstatechange = renderStatus;
  S.run = { kind, ac, src, stream, node, an, started: Date.now() };
  if (kind === 'mic') { save('ww.wantListen', true); wakeLock(); }
  renderStatus(); renderResume(); renderDemoNote(); poke();
}

async function stop(userAction) {
  const r = S.run; if (!r) return;
  S.run = null;
  try { r.kind === 'demo' && r.src.stop(); } catch {}
  r.stream?.getTracks().forEach(t => t.stop());
  r.node.port && (r.node.port.onmessage = null);
  await r.ac.close().catch(() => {});
  if (userAction) save('ww.wantListen', false);
  flushLedger(); releaseWake();
  renderStatus(); renderDemoNote();
  document.body.classList.remove('dim');
}

let wl;
async function wakeLock() { try { wl = await navigator.wakeLock?.request('screen'); } catch {} }
function releaseWake() { wl?.release?.().catch(() => {}); wl = null; }

document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !S.run) return;
  if (S.run.kind === 'mic') wakeLock();
  if (S.run.ac.state !== 'running') { try { await S.run.ac.resume(); } catch {} }
  const dead = S.run.stream?.getAudioTracks().some(t => t.readyState === 'ended');
  if (dead || S.run.ac.state !== 'running') { await stop(); renderResume(); toast('Listening stopped while the screen was off. Tap Resume.'); }
});

// ---------- Events ----------
async function addEvent(e, src, t) {
  const id = Math.round(t).toString(36) + Math.random().toString(36).slice(2, 6);
  const ev = { id, t: Math.round(t), dur: +e.dur.toFixed(3), d: e.d, vec: e.vec, loud: +e.loud.toFixed(1), ctx: src === 'file' ? null : activeCtx(), src, label: null };
  const p = S.clf.predict(ev);
  Object.assign(ev, { pred: p.type, conf: +p.conf.toFixed(2), guess: !!p.guess, hint: p.hint || null });
  const keep = !(ev.pred === 'notpig' && S.settings.dropNotPig);
  ev.clip = keep;
  S.events.push(ev); S.byId.set(id, ev);
  if (src === 'file') S.events.sort((a, b) => a.t - b.t);
  db.put('events', ev);
  if (keep) db.put('clips', { id, ...toClip(e.clip, e.sr) });
  if (++S.sinceFit >= 50) { S.sinceFit = 0; S.clf.fit(S.events); }
  if (src !== 'file') { caption(ev); renderFeed(); if (S.view !== 'live') renderView(); }
  return ev;
}

let rcT;
function scheduleRefit() { clearTimeout(rcT); rcT = setTimeout(refit, 600); }
async function refit() {
  S.clf.fit(S.events);
  const changed = [];
  const pool = S.events.filter(e => !e.label).slice(-6000);
  for (const e of pool) {
    const p = S.clf.predict(e), conf = +p.conf.toFixed(2);
    if (p.type !== e.pred || Math.abs(conf - e.conf) > 0.04 || !!p.guess !== !!e.guess) { Object.assign(e, { pred: p.type, conf, guess: !!p.guess, hint: p.hint || null }); changed.push(e); }
  }
  if (changed.length) await db.putMany('events', changed);
  renderFeed(); renderView();
}

async function setLabel(ids, label) {
  const evs = ids.map(id => S.byId.get(id)).filter(Boolean);
  for (const e of evs) e.label = label;
  await db.putMany('events', evs);
  if (label === 'notpig' && S.settings.dropNotPig) {
    const withClip = evs.filter(e => e.clip);
    withClip.forEach(e => { e.clip = false; });
    await db.delMany('clips', withClip.map(e => e.id)); await db.putMany('events', withClip);
  }
  scheduleRefit();
}

async function deleteEvents(ids) {
  await db.delMany('events', ids); await db.delMany('clips', ids);
  const set = new Set(ids);
  S.events = S.events.filter(e => !set.has(e.id)); ids.forEach(id => S.byId.delete(id));
  scheduleRefit();
}

async function purgeAudio() {
  if (!S.settings.keepDays) return;
  const cutoff = Date.now() - S.settings.keepDays * 864e5;
  const old = S.events.filter(e => e.clip && !e.label && e.t < cutoff);
  if (!old.length) return;
  old.forEach(e => { e.clip = false; });
  await db.delMany('clips', old.map(e => e.id)); await db.putMany('events', old);
}

// ---------- Ledger: minutes listened per day, hour and context ----------
const ledgerKey = (t, ctx) => `${dayKey(t)}|${new Date(t).getHours()}|${ctx || ''}`;
function addMinutes(t, ctx, m) {
  const k = ledgerKey(t, ctx);
  S.ledger.set(k, (S.ledger.get(k) || 0) + m); S.dirty.add(k);
}
function flushLedger() {
  if (!S.dirty.size) return;
  db.putMany('ledger', [...S.dirty].map(k => ({ k, m: +S.ledger.get(k).toFixed(3) }))); S.dirty.clear();
}
setInterval(() => {
  if (S.run?.kind === 'mic' && S.run.ac.state === 'running' && document.visibilityState === 'visible') addMinutes(Date.now(), activeCtx(), 10 / 60);
  renderStatus(); renderCtx();
  const cap = $('capMeta').querySelector('[data-ago]'); if (cap) cap.textContent = ago(+cap.dataset.ago);
}, 10000);
setInterval(flushLedger, 60000);
setInterval(purgeAudio, 3600e3);
addEventListener('pagehide', flushLedger);

// ---------- Playback ----------
let playing = null;
function stopPlay() { try { playing?.src.stop(); } catch {} playing?.btn?.classList.remove('on'); playing = null; }
// Must run inside the tap, before any await: iOS only unlocks audio within the user gesture.
function playbackContext() {
  if (S.run?.ac.state === 'running') return S.run.ac;
  audioSession('playback');
  const ac = S.pac ||= new (window.AudioContext || window.webkitAudioContext)();
  ac.resume().catch(() => {});
  return ac;
}

// 'playback' ignores the iPhone silent switch; Web Audio is muted by it otherwise.
function audioSession(type) { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch {} }

async function play(id, btn) {
  stopPlay();
  const ac = playbackContext();
  const c = await db.get('clips', id);
  if (!c) { toast("This sound's audio wasn't kept"); return; }
  if (ac.state !== 'running') await ac.resume().catch(() => {});
  if (ac.state !== 'running') { toast('Audio is blocked. Tap play again.'); return; }
  const buf = ac.createBuffer(1, c.pcm.length, c.sr);
  buf.copyToChannel(Float32Array.from(c.pcm, v => v / 32768), 0);
  const src = ac.createBufferSource(); src.buffer = buf; src.connect(ac.destination);
  if (S.run?.kind === 'mic') S.run.an.mute(buf.duration + 0.4);
  btn?.classList.add('on'); playing = { src, btn };
  const done = new Promise(r => { src.onended = () => { btn?.classList.remove('on'); if (playing?.src === src) playing = null; r(); }; });
  src.start();
  return done;
}

// ---------- Live view ----------
const LUT = (() => {
  const stops = [[0, [11, 10, 9]], [0.22, [48, 12, 92]], [0.45, [150, 38, 110]], [0.68, [240, 100, 60]], [0.86, [252, 190, 70]], [1, [252, 250, 200]]];
  return Array.from({ length: 256 }, (_, i) => {
    const v = i / 255, j = stops.findIndex(s => s[0] >= v), [a, ca] = stops[Math.max(0, j - 1)], [b, cb] = stops[j];
    const f = b > a ? (v - a) / (b - a) : 0;
    return ca.map((c, k) => Math.round(c + (cb[k] - c) * f));
  });
})();

const spec = $('spec'), sctx = spec.getContext('2d');
sctx.fillStyle = '#0b0a09'; sctx.fillRect(0, 0, spec.width, spec.height);
const col = sctx.createImageData(1, spec.height);
let lastMeter = 0;
function drawColumn({ db: lvl, thr, col: bands, active, muted, dropout }) {
  if (document.hidden || document.body.classList.contains('dim')) return;
  sctx.drawImage(spec, -1, 0);
  const H = spec.height;
  for (let y = 0; y < H; y++) {
    const v = Math.max(0, Math.min(255, (bands[H - 1 - y] + 6) / 46 * 255 | 0)), c = LUT[v], o = y * 4;
    col.data[o] = c[0]; col.data[o + 1] = c[1]; col.data[o + 2] = c[2]; col.data[o + 3] = 255;
  }
  if (active) for (let y = 0; y < 3; y++) { const o = y * 4; col.data[o] = 255; col.data[o + 1] = 143; col.data[o + 2] = 60; }
  if (muted) for (let y = 0; y < 3; y++) { const o = y * 4; col.data[o] = 90; col.data[o + 1] = 90; col.data[o + 2] = 90; }
  sctx.putImageData(col, spec.width - 1, 0);
  const now = performance.now();
  if (now - lastMeter > 60) {
    lastMeter = now;
    const range = 40;
    $('lvl').style.width = `${Math.max(0, Math.min(100, (lvl + 5) / range * 100))}%`;
    $('thr').style.left = `${(thr + 5) / range * 100}%`;
    $('lvlTxt').textContent = dropout ? 'no input' : `${lvl >= 0 ? '+' : ''}${lvl.toFixed(0)} dB`;
  }
}

let cap = { type: null, n: 0, t: 0 };
function caption(e) {
  const tid = typeOf(e);
  if (tid === 'notpig') return;
  cap = cap.type === tid && e.t - cap.t < 5000 ? { type: tid, n: cap.n + 1, t: e.t, e } : { type: tid, n: 1, t: e.t, e };
  renderCaption();
  const el = $('caption');
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  if (tid === 'squeal') navigator.vibrate?.([200, 100, 200]);
}
function renderCaption() {
  const e = cap.e; if (!e) return;
  const tid = typeOf(e), ty = TYPE[tid], unsure = !e.label && (e.guess || e.conf < 0.5);
  const el = $('caption');
  el.style.setProperty('--glow', ty.color);
  el.classList.toggle('alert', tid === 'squeal');
  $('capKick').innerHTML = `<span style="color:${ty.color}">●</span> ${e.src === 'demo' ? 'Demo · ' : ''}Latest call`;
  $('capType').innerHTML = `${esc(ty.name)}${cap.n > 1 ? `<small>×${cap.n}</small>` : ''}`;
  $('capMean').innerHTML = tid === 'unknown' ? `<i>New sound.</i> ${e.hint ? `Closest to ${esc(TYPE[e.hint].name)}. ` : ''}Tap it below to label it.` : `${unsure ? '<i>maybe</i> ' : ''}${esc(ty.short)}`;
  const conf = e.label ? 'labelled by you' : e.guess ? 'rule-of-thumb guess' : `${Math.round(e.conf * 100)}% sure`;
  $('capMeta').innerHTML = `<span style="color:${ty.color}"><span class="conf"><b style="width:${e.label ? 100 : Math.round(e.conf * 100)}%"></b></span></span><span>${conf}</span><span data-ago="${e.t}">${ago(e.t)}</span>${e.ctx ? `<span>${esc(ctxName(e.ctx))}</span>` : ''}`;
  $('dimLast').innerHTML = `${esc(ty.name)}${cap.n > 1 ? ` ×${cap.n}` : ''}<small>${fmtTime(e.t)}</small>`;
}

function evRow(e) {
  const ty = TYPE[typeOf(e)], unsure = !e.label && (e.guess || e.conf < 0.5);
  const sub = typeOf(e) === 'unknown' && e.hint ? `closest to ${TYPE[e.hint].name}` : ty.short;
  return `<div class="ev" role="button" tabindex="0" data-id="${e.id}"><i class="bar" style="background:${ty.color}"></i>
    <div class="main"><div class="t1">${esc(ty.name)}${unsure ? '<span class="q">?</span>' : ''}${e.label ? '<span class="lab">LABELLED</span>' : ''}${e.src === 'demo' ? '<span class="lab">DEMO</span>' : ''}</div>
    <div class="t2">${esc(sub)}${e.ctx ? ` · ${esc(ctxName(e.ctx))}` : ''}</div></div>
    <div class="tm">${fmtTime(e.t)}<br>${e.dur.toFixed(2)} s</div>
    ${e.clip ? `<button class="play" data-play="${e.id}" aria-label="Play">${PLAY}</button>` : ''}</div>`;
}

function renderFeed() {
  const recent = S.events.filter(e => e.src !== 'file').slice(-40).reverse();
  $('feed').innerHTML = recent.length ? recent.map(evRow).join('') : '<div class="empty">No sounds yet. Calls appear here as they happen.</div>';
  const today = S.events.filter(e => e.t >= S.hDayToday()).length;
  $('feedCount').textContent = today ? `${today} today` : '';
}
S.hDayToday = () => new Date(new Date().setHours(0, 0, 0, 0)).getTime();

function renderStatus() {
  const r = S.run, el = $('status');
  el.className = 'pill' + (r ? r.kind === 'mic' ? ' on' : ' demo' : '');
  el.lastElementChild.textContent = !r ? 'Off' : r.kind === 'demo' ? 'Demo' : r.ac.state !== 'running' ? 'Paused' : `Listening · ${fmtDur(Date.now() - r.started)}`;
  const b = $('btnListen');
  b.classList.toggle('stop', r?.kind === 'mic');
  b.lastElementChild.textContent = r?.kind === 'mic' ? 'Stop listening' : 'Start listening';
  $('btnDemo').textContent = r?.kind === 'demo' ? 'Stop demo' : 'Demo sounds';
}

function renderResume() {
  const want = load('ww.wantListen', false) && !S.run;
  $('resume').innerHTML = want ? '<div class="banner"><span>Wheekwatch was listening before this page reloaded.</span><button class="btn sm" id="btnResume">Resume</button></div>' : '';
  $('btnResume')?.addEventListener('click', () => start('mic'));
}

function renderDemoNote() {
  const n = S.events.filter(e => e.src === 'demo').length;
  $('demoNote').innerHTML = n && S.run?.kind !== 'demo' ? `<div class="banner"><span>${n} demo sounds are mixed into your history.</span><button class="btn sm" id="btnDropDemo">Remove</button></div>` : '';
  $('btnDropDemo')?.addEventListener('click', dropDemo);
}
async function dropDemo() {
  await deleteEvents(S.events.filter(e => e.src === 'demo').map(e => e.id));
  cap = { type: null, n: 0, t: 0 }; renderAll(); toast('Demo sounds removed');
}

function renderCtx() {
  const a = activeCtx();
  $('ctxChips').innerHTML = S.contexts.map(c => {
    const left = a === c.id ? Math.ceil((S.ctx.until - Date.now()) / 60000) : 0;
    return `<button class="chip${a === c.id ? ' on' : ''}" data-ctx="${c.id}">${esc(c.name)}${left ? ` <small>${left < 90 ? left + 'm' : Math.round(left / 60) + 'h'}</small>` : ''}</button>`;
  }).join('') + '<button class="chip" data-ctx="+">+ Add</button>';
}
$('ctxChips').addEventListener('click', e => {
  const id = e.target.closest('[data-ctx]')?.dataset.ctx; if (!id) return;
  if (id === '+') {
    const name = prompt('Name a situation (e.g. "Vet visit", "New hay")');
    if (!name?.trim()) return;
    S.contexts.push({ id: 'c' + Date.now().toString(36), name: name.trim() }); save('ww.contexts', S.contexts); renderCtx(); return;
  }
  const mins = id === 'night' ? 600 : 20;
  S.ctx = activeCtx() === id ? null : { id, until: Date.now() + mins * 60000 };
  save('ww.ctx', S.ctx); renderCtx();
  if (S.ctx) toast(`Tagging new sounds as ${ctxName(id)} for ${mins < 60 ? mins + ' min' : mins / 60 + ' h'}`);
});

$('btnListen').addEventListener('click', () => S.run?.kind === 'mic' ? stop(true) : start('mic'));
$('btnDemo').addEventListener('click', () => S.run?.kind === 'demo' ? stop() : start('demo'));
$('fileIn').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (f) analyzeFile(f); });

async function analyzeFile(file) {
  toast(`Reading ${file.name}…`);
  let buf;
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    buf = await ac.decodeAudioData(await file.arrayBuffer()); ac.close();
  } catch { toast("Couldn't read that file's audio"); return; }
  const sr = buf.sampleRate, n = buf.length, x = new Float32Array(n);
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) x[i] += d[i] / buf.numberOfChannels; }
  const t0 = (file.lastModified || Date.now()) - buf.duration * 1000;
  const found = [];
  const an = new Analyzer(sr, { sensitivity: S.settings.sens, onEvent: e => found.push(e) });
  for (let i = 0; i < n; i += sr) {
    an.push(x.subarray(i, i + sr));
    if (i % (sr * 15) === 0) { $('status').lastElementChild.textContent = `Analyzing ${Math.round(i / n * 100)}%`; await frame(); }
  }
  an.push(new Float32Array(sr));
  an.flush();
  for (const e of found) await addEvent(e, 'file', t0 + (e.endSample / sr - e.dur) * 1000);
  addMinutes(t0, null, buf.duration / 60); flushLedger();
  renderStatus(); renderFeed(); renderView();
  toast(`Found ${found.length} sound${found.length === 1 ? '' : 's'} in ${file.name}. See History or Map.`);
}

// ---------- Sheets ----------
function openSheet(html, mount) {
  $('sheetBody').innerHTML = html; mount?.($('sheetBody'));
  $('sheet').classList.add('on'); $('scrim').classList.add('on'); $('sheet').scrollTop = 0;
}
function closeSheet() { $('sheet').classList.remove('on'); $('scrim').classList.remove('on'); stopPlay(); }
$('scrim').addEventListener('click', closeSheet);

const typeGrid = sel => `<div class="typegrid">${LABELABLE.map(t => `<button data-label="${t.id}" class="${sel === t.id ? 'on' : ''}" style="--c:${t.color}"><i class="dot" style="background:${t.color}"></i>${esc(t.name)}</button>`).join('')}</div>`;

async function openEvent(id) {
  const e = S.byId.get(id); if (!e) return;
  const tid = typeOf(e), ty = TYPE[tid];
  const conf = e.label ? 'Labelled by you' : e.guess ? 'Rule-of-thumb guess' : tid === 'unknown' ? `New sound${e.hint ? `, closest to ${TYPE[e.hint].name}` : ''}` : `${Math.round(e.conf * 100)}% sure`;
  openSheet(`<div class="sh-h"><i class="dot" style="background:${ty.color}"></i><b>${esc(ty.name)}</b>${e.clip ? `<button class="play" id="shPlay" aria-label="Play">${PLAY}</button>` : ''}</div>
    ${e.clip ? '<canvas class="spec" id="shSpec"></canvas>' : '<div class="empty">Audio not kept for this sound.</div>'}
    <div class="meta"><span>${new Date(e.t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'medium' })}</span><span>${e.dur.toFixed(2)} s</span><span>${conf}</span>
      ${e.ctx ? `<span>${esc(ctxName(e.ctx))}</span>` : ''}<span>pitch ~${(e.d.peak * 1000).toFixed(0)} Hz</span>${e.d.pulseRate ? `<span>${e.d.pulseRate.toFixed(0)} pulses/s</span>` : ''}</div>
    <p class="sub" style="margin:0">${esc(ty.meaning)}</p>
    <div class="lbl">What is it?</div>${typeGrid(e.label)}
    <div class="row" style="margin-top:16px;justify-content:space-between"><button class="btn sm ghost danger" id="shDel">Delete sound</button>${e.label ? '<button class="btn sm ghost" id="shUnlabel">Clear label</button>' : ''}</div>`, async root => {
    root.querySelector('#shPlay')?.addEventListener('click', ev => play(id, ev.currentTarget));
    root.querySelectorAll('[data-label]').forEach(b => b.addEventListener('click', async () => {
      await setLabel([id], b.dataset.label); closeSheet(); renderFeed(); renderView(); if (cap.e?.id === id) renderCaption();
      toast(`Labelled as ${TYPE[b.dataset.label].name}`);
    }));
    root.querySelector('#shUnlabel')?.addEventListener('click', async () => { await setLabel([id], null); closeSheet(); renderFeed(); renderView(); });
    root.querySelector('#shDel').addEventListener('click', async () => { if (!confirm('Delete this sound?')) return; await deleteEvents([id]); closeSheet(); renderFeed(); renderView(); });
    if (e.clip) {
      const c = await db.get('clips', id);
      if (c) drawClipSpec(root.querySelector('#shSpec'), c);
    }
  });
}

function drawClipSpec(cv, c) {
  const cols = clipSpectrogram(c.pcm, c.sr); if (!cols.length) return;
  const H = cols[0].length, img = new ImageData(cols.length, H);
  let mx = -Infinity; cols.forEach(cl => cl.forEach(v => { if (v > mx) mx = v; }));
  cols.forEach((cl, x) => cl.forEach((v, y) => {
    const c2 = LUT[Math.max(0, Math.min(255, (v - mx + 60) / 60 * 255 | 0))], o = ((H - 1 - y) * cols.length + x) * 4;
    img.data[o] = c2[0]; img.data[o + 1] = c2[1]; img.data[o + 2] = c2[2]; img.data[o + 3] = 255;
  }));
  const off = new OffscreenCanvas(cols.length, H); off.getContext('2d').putImageData(img, 0, 0);
  const dpr = devicePixelRatio || 1; cv.width = cv.clientWidth * dpr; cv.height = cv.clientHeight * dpr;
  const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(off, 0, 0, cv.width, cv.height);
}

function openLasso(ids) {
  const counts = {};
  ids.forEach(id => { const t = typeOf(S.byId.get(id)); counts[t] = (counts[t] || 0) + 1; });
  const mix = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([t, n]) => `${n} ${TYPE[t].name}`).join(', ');
  openSheet(`<div class="sh-h"><b>${ids.length} sounds</b><button class="btn sm" id="lsPlay">${PLAY} Play 5</button></div>
    <p class="sub">Currently: ${esc(mix)}. Listen to a few, then label the whole group.</p>
    <div class="lbl">Label all as</div>${typeGrid(null)}
    <div class="row" style="margin-top:16px"><button class="btn sm ghost" id="lsClear">Clear their labels</button></div>`, root => {
    root.querySelector('#lsPlay').addEventListener('click', async ev => {
      const pick = ids.filter(id => S.byId.get(id)?.clip).sort(() => Math.random() - 0.5).slice(0, 5);
      for (const id of pick) { if (!$('sheet').classList.contains('on')) break; await play(id, ev.currentTarget); await new Promise(r => setTimeout(r, 250)); }
    });
    root.querySelectorAll('[data-label]').forEach(b => b.addEventListener('click', async () => {
      await setLabel(ids, b.dataset.label); closeSheet(); S.sel = null; drawMap(); toast(`Labelled ${ids.length} sounds as ${TYPE[b.dataset.label].name}`);
    }));
    root.querySelector('#lsClear').addEventListener('click', async () => { await setLabel(ids, null); closeSheet(); S.sel = null; drawMap(); });
  });
}

document.addEventListener('click', e => {
  const p = e.target.closest('[data-play]');
  if (p) { e.stopPropagation(); playing?.btn === p ? stopPlay() : play(p.dataset.play, p); return; }
  const row = e.target.closest('.ev[data-id]');
  if (row) openEvent(row.dataset.id);
});

// ---------- History ----------
function dayEvents() {
  const end = new Date(S.hDay); end.setDate(end.getDate() + 1);
  return S.events.filter(e => e.t >= S.hDay && e.t < end.getTime());
}
const needsReview = e => !e.label && (typeOf(e) === 'unknown' || e.guess || e.conf < 0.5);

function renderHistory() {
  const today = S.hDayToday(), d = new Date(S.hDay);
  $('dayTitle').textContent = S.hDay === today ? 'Today' : S.hDay === today - 864e5 ? 'Yesterday' : d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  $('dayNext').disabled = S.hDay >= today; $('dayNext').style.opacity = S.hDay >= today ? .3 : 1;
  const evs = dayEvents();
  const exp = new Array(24).fill(0), dk = dayKey(S.hDay);
  for (const [k, m] of S.ledger) { const [day, h] = k.split('|'); if (day === dk) exp[+h] += m; }
  drawHourChart(evs, exp);

  const counts = {};
  evs.forEach(e => { const t = typeOf(e); counts[t] = (counts[t] || 0) + 1; });
  const review = evs.filter(needsReview).length;
  $('totals').innerHTML = TYPES.filter(t => counts[t.id]).map(t => `<button class="chip${S.hType === t.id ? ' on' : ''}" data-ht="${t.id}"><i class="dot" style="background:${t.color}"></i>${esc(t.name)} <small>${counts[t.id]}</small></button>`).join('')
    + (review ? `<button class="chip${S.hType === 'review' ? ' on' : ''}" data-ht="review">Needs review <small>${review}</small></button>` : '');

  let list = evs.filter(e => !S.hType ? typeOf(e) !== 'notpig' : S.hType === 'review' ? needsReview(e) : typeOf(e) === S.hType);
  if (S.hHour !== null) list = list.filter(e => new Date(e.t).getHours() === S.hHour);
  list = list.reverse();
  const listened = exp.reduce((a, b) => a + b, 0);
  $('listTitle').textContent = S.hHour !== null ? `${pad2(S.hHour)}:00 – ${pad2(S.hHour + 1)}:00` : S.hType === 'review' ? 'Needs review' : S.hType ? TYPE[S.hType].name : 'Sounds';
  $('listCount').textContent = `${list.length} sound${list.length === 1 ? '' : 's'}${listened ? ` · ${fmtDur(listened * 60000)} listened` : ''}`;
  $('dayList').innerHTML = list.length ? list.slice(0, S.hMore || 150).map(evRow).join('') + (list.length > (S.hMore || 150) ? '<button class="btn sm" id="hMore" style="margin-top:6px">Show more</button>' : '') : '<div class="empty">Nothing recorded for this filter.</div>';
  $('hMore')?.addEventListener('click', () => { S.hMore = (S.hMore || 150) + 300; renderHistory(); });
}

function drawHourChart(evs, exp) {
  const cv = $('hourChart'), dpr = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const order = TYPES.filter(t => t.id !== 'notpig').map(t => t.id);
  const bins = Array.from({ length: 24 }, () => ({}));
  evs.forEach(e => { const t = typeOf(e); if (t !== 'notpig') { const b = bins[new Date(e.t).getHours()]; b[t] = (b[t] || 0) + 1; } });
  const tot = bins.map(b => Object.values(b).reduce((a, c) => a + c, 0)), mx = Math.max(4, ...tot);
  const L = 26, B = 20, cw = (W - L) / 24, ch = H - B - 6;
  g.font = '10px Inter, sans-serif'; g.fillStyle = '#6f675c'; g.textAlign = 'right';
  [0, 0.5, 1].forEach(f => { const y = 6 + ch * (1 - f); g.fillText(Math.round(mx * f), L - 6, y + 3); g.fillStyle = 'rgba(255,236,210,.06)'; g.fillRect(L, y, W - L, 1); g.fillStyle = '#6f675c'; });
  g.textAlign = 'center';
  for (let h = 0; h < 24; h++) {
    const x = L + h * cw;
    if (exp[h] > 0) { g.fillStyle = `rgba(255,236,210,${0.025 + 0.05 * Math.min(1, exp[h] / 60)})`; g.fillRect(x + 1, 6, cw - 2, ch); }
    if (S.hHour === h) { g.strokeStyle = 'rgba(255,143,60,.7)'; g.strokeRect(x + 0.5, 6.5, cw - 1, ch - 1); }
    let y = 6 + ch;
    for (const t of order) {
      const n = bins[h][t]; if (!n) continue;
      const bh = n / mx * ch; g.fillStyle = TYPE[t].color; g.fillRect(x + cw * 0.18, y - bh, cw * 0.64, bh); y -= bh;
    }
    if (h % 6 === 0) { g.fillStyle = '#6f675c'; g.fillText(pad2(h), x + cw / 2, H - 5); }
  }
  cv.onclick = ev => {
    const h = Math.floor((ev.clientX - cv.getBoundingClientRect().left - L) / cw); if (h < 0 || h > 23) return;
    S.hHour = S.hHour === h ? null : h; renderHistory();
  };
}
$('dayPrev').addEventListener('click', () => { const d = new Date(S.hDay); d.setDate(d.getDate() - 1); S.hDay = d.getTime(); S.hHour = null; renderHistory(); });
$('dayNext').addEventListener('click', () => { if (S.hDay >= S.hDayToday()) return; const d = new Date(S.hDay); d.setDate(d.getDate() + 1); S.hDay = d.getTime(); S.hHour = null; renderHistory(); });
$('totals').addEventListener('click', e => { const t = e.target.closest('[data-ht]')?.dataset.ht; if (!t) return; S.hType = S.hType === t ? null : t; renderHistory(); });

// ---------- Map ----------
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const normXY = Y => {
  const xs = Y.map(p => p[0]), ys = Y.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return Y.map(([x, y]) => [+((x - x0) / (x1 - x0 || 1)).toFixed(4), +((y - y0) / (y1 - y0 || 1)).toFixed(4)]);
};

let building = false;
async function buildMap() {
  if (building) return;
  const pool = S.events.slice(-3000);
  if (pool.length < 12) { toast('The map needs at least 12 sounds. Try the demo or listen for a while.'); return; }
  building = true; $('btnBuild').textContent = 'Building…'; $('mapOver').innerHTML = '';
  try {
    S.clf.fit(S.events);
    const data = pool.map(e => Array.from(S.clf.z(e.vec)));
    const { UMAP } = await import('https://cdn.jsdelivr.net/npm/umap-js@1.4.0/+esm');
    const umap = new UMAP({ nComponents: 2, nNeighbors: Math.min(15, pool.length - 1), minDist: 0.12, random: mulberry(42) });
    const epochs = umap.initializeFit(data), ids = pool.map(e => e.id);
    for (let i = 0; i < epochs; i++) {
      umap.step();
      if (i % 15 === 0) { S.map = { ids, xy: normXY(umap.getEmbedding()), t: Date.now() }; $('btnBuild').textContent = `Building ${Math.round(i / epochs * 100)}%`; drawMap(); await new Promise(r => setTimeout(r)); }
    }
    S.map = { ids, xy: normXY(umap.getEmbedding()), t: Date.now() };
    save('ww.map', S.map);
  } catch (err) { toast(`Map failed: ${err.message}`); }
  building = false; $('btnBuild').textContent = 'Rebuild map';
  renderMap();
}

const lerpHex = (stops, v) => {
  const j = Math.max(1, stops.findIndex(s => s[0] >= v)), [a, ca] = stops[j - 1] || stops[0], [b, cb] = stops[j] || stops.at(-1);
  if (v <= stops[0][0]) return stops[0][1]; if (v >= stops.at(-1)[0]) return stops.at(-1)[1];
  const f = (v - a) / (b - a), p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const A = p(ca), Bc = p(cb); return `rgb(${A.map((c, i) => Math.round(c + (Bc[i] - c) * f)).join(',')})`;
};
const SPREAD = [[0, '#2433ff'], [0.4, '#6a2cf0'], [0.8, '#d02090'], [1.1, '#ff2020'], [1.5, '#ff8a00'], [2.1, '#3bd84a'], [3.3, '#fff23a']];
function colorFor(e, mode) {
  if (mode === 'hour') { const d = new Date(e.t); return `hsl(${(d.getHours() + d.getMinutes() / 60) / 24 * 360},75%,62%)`; }
  if (mode === 'ctx') { const i = S.contexts.findIndex(c => c.id === e.ctx); return i < 0 ? '#4a443d' : CTX_COLORS[i % CTX_COLORS.length]; }
  if (mode === 'spread') return lerpHex(SPREAD, e.d.spread);
  return TYPE[typeOf(e)].color;
}

const mapCv = $('map');
function drawMap() {
  const dpr = devicePixelRatio || 1, W = mapCv.clientWidth || 340, H = Math.round(Math.min(innerHeight * 0.6, W * 1.05));
  mapCv.style.height = H + 'px'; mapCv.width = W * dpr; mapCv.height = H * dpr;
  const g = mapCv.getContext('2d'); g.scale(dpr, dpr);
  g.fillStyle = '#0d0b09'; g.fillRect(0, 0, W, H);
  S.pts = [];
  if (!S.map) return;
  const mode = $('colorBy').value, P = 22, sel = new Set(S.sel || []);
  const order = S.map.ids.map((id, i) => [S.byId.get(id), S.map.xy[i]]).filter(([e]) => e);
  order.sort((a, b) => (a[0].label ? 1 : 0) - (b[0].label ? 1 : 0));
  for (const [e, [x, y]] of order) {
    const px = P + x * (W - 2 * P), py = P + (1 - y) * (H - 2 * P), r = 2.6 + Math.max(0, Math.min(4, e.loud / 10));
    S.pts.push({ id: e.id, x: px, y: py });
    g.globalAlpha = sel.size && !sel.has(e.id) ? 0.25 : (mode === 'type' && !e.label && (e.guess || e.conf < 0.5) ? 0.55 : 0.92);
    g.fillStyle = colorFor(e, mode);
    g.beginPath(); g.arc(px, py, r, 0, 7); g.fill();
    if (e.label) { g.globalAlpha = 0.9; g.strokeStyle = '#fff'; g.lineWidth = 1; g.stroke(); }
    if (sel.has(e.id)) { g.globalAlpha = 1; g.strokeStyle = '#ff8f3c'; g.lineWidth = 1.5; g.beginPath(); g.arc(px, py, r + 2.5, 0, 7); g.stroke(); }
  }
  g.globalAlpha = 1;
  if (S.path?.length > 1) {
    g.strokeStyle = '#ff8f3c'; g.fillStyle = 'rgba(255,143,60,.08)'; g.lineWidth = 1.5; g.setLineDash([5, 4]);
    g.beginPath(); S.path.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill(); g.stroke(); g.setLineDash([]);
  }
}

function renderMap() {
  const fresh = S.map ? S.events.filter(e => e.t > S.map.t).length : 0;
  $('mapOver').innerHTML = S.map ? '' : `<div>${S.events.length < 12 ? `The map needs at least 12 sounds (you have ${S.events.length}).<br>Try <b>Demo sounds</b> on the Live tab, or analyze a recording.` : 'Tap <b>Build map</b> to lay out your sounds.'}</div>`;
  $('btnBuild').textContent = building ? $('btnBuild').textContent : S.map ? `Rebuild map${fresh ? ` (+${fresh})` : ''}` : 'Build map';
  $('btnLasso').classList.toggle('primary', S.lasso); $('btnLasso').style.flex = 'none'; $('btnLasso').style.minWidth = '0';
  $('btnLasso').textContent = S.lasso ? 'Drawing: on' : 'Draw to label';
  $('mapHint').textContent = S.map ? `${S.map.ids.length} sounds · ${S.lasso ? 'draw a loop around a group' : 'tap a dot to hear it'}${fresh ? ` · ${fresh} newer not shown` : ''}` : '';
  const mode = $('colorBy').value;
  $('legend').innerHTML = mode === 'type' ? TYPES.map(t => `<span><i style="background:${t.color}"></i>${esc(t.name)}</span>`).join('') + '<span><i style="background:transparent;border:1px solid #fff"></i>labelled</span>'
    : mode === 'hour' ? `<span>00</span><span class="grad" style="background:linear-gradient(90deg,${[0, 4, 8, 12, 16, 20, 24].map(h => `hsl(${h / 24 * 360},75%,62%)`).join(',')})"></span><span>24h</span>`
    : mode === 'ctx' ? S.contexts.map((c, i) => `<span><i style="background:${CTX_COLORS[i % CTX_COLORS.length]}"></i>${esc(c.name)}</span>`).join('') + '<span><i style="background:#4a443d"></i>untagged</span>'
    : `<span>0 kHz</span><span class="grad" style="background:linear-gradient(90deg,${SPREAD.map(([v, c]) => `${c} ${v / 3.3 * 100}%`).join(',')})"></span><span>3.3 kHz spread</span>`;
  drawMap();
}

const inPoly = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
let down = null;
const at = e => { const r = mapCv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
mapCv.addEventListener('pointerdown', e => {
  const [x, y] = at(e); down = { x, y };
  if (S.lasso && S.map) { S.path = [[x, y]]; try { mapCv.setPointerCapture(e.pointerId); } catch {} }
});
mapCv.addEventListener('pointermove', e => { if (S.path) { S.path.push(at(e)); drawMap(); } });
mapCv.addEventListener('pointerup', e => {
  if (S.path) {
    const poly = S.path; S.path = null;
    const ids = poly.length > 5 ? S.pts.filter(p => inPoly(p.x, p.y, poly)).map(p => p.id) : [];
    S.sel = ids.length ? ids : null; drawMap();
    if (ids.length) openLasso(ids);
  }
});
mapCv.addEventListener('click', e => {
  const [x, y] = at(e);
  if (S.lasso || (down && Math.hypot(x - down.x, y - down.y) > 8)) return;
  let best = null, bd = 22;
  for (const p of S.pts || []) { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = p; } }
  if (best) openEvent(best.id);
});
$('btnBuild').addEventListener('click', buildMap);
$('btnLasso').addEventListener('click', () => { S.lasso = !S.lasso; S.sel = null; renderMap(); });
$('colorBy').addEventListener('change', renderMap);
addEventListener('resize', () => { if (S.view === 'map') drawMap(); if (S.view === 'history') renderHistory(); });

// ---------- Dictionary ----------
function renderDict() {
  const exCtx = {}, exHour = new Array(24).fill(0);
  let total = 0;
  for (const [k, m] of S.ledger) { const [, h, c] = k.split('|'); exCtx[c] = (exCtx[c] || 0) + m; exHour[+h] += m; total += m; }
  const by = {};
  S.events.forEach(e => (by[typeOf(e)] ||= []).push(e));
  const labelled = S.events.filter(e => e.label).length;
  $('dictSub').innerHTML = `Common guidance for each call, plus what <b>your</b> recordings say. ${S.events.length} sounds · ${labelled} labelled · ${fmtDur(total * 60000)} listened.`;
  const order = [...TYPES].sort((a, b) => (a.id === 'unknown') - (b.id === 'unknown') || (by[b.id]?.length || 0) - (by[a.id]?.length || 0));
  $('dict').innerHTML = order.filter(t => t.id !== 'unknown' || by.unknown).map(t => {
    const evs = by[t.id] || [], mic = evs.filter(e => e.src === 'mic'), n = evs.length, nl = evs.filter(e => e.label).length;
    const lines = [];
    if (!n) lines.push('Not heard yet.');
    else {
      let best = null;
      for (const c of S.contexts) {
        const k = mic.filter(e => e.ctx === c.id).length, m = exCtx[c.id] || 0;
        if (k < 3 || m < 3 || !total) continue;
        const lift = (k / m) / (mic.length / total);
        if (lift >= 1.5 && (!best || lift > best.lift)) best = { c, lift, k };
      }
      if (best) lines.push(`Most often during <b>${esc(best.c.name)}</b>: ${best.lift.toFixed(1)}× its usual rate (${best.k} times).`);
      else if (mic.length >= 5) lines.push('No clear link to a situation yet. Tag what\'s happening on the Live tab.');
      const hours = new Array(24).fill(0);
      (mic.length ? mic : evs).forEach(e => hours[new Date(e.t).getHours()]++);
      const rate = hours.map((c, h) => mic.length && exHour[h] >= 1 ? c / exHour[h] : mic.length ? 0 : c);
      const peak = rate.indexOf(Math.max(...rate));
      if (Math.max(...rate) > 0 && n >= 3) lines.push(`Busiest around ${pad2(peak)}:00.`);
      if (nl) lines.push(`${nl} labelled by you.`);
      const mx = Math.max(...rate) || 1;
      lines.push(`<div class="spark">${rate.map(v => `<i style="height:${Math.max(6, v / mx * 100)}%;background:${v ? t.color : 'var(--s3)'}"></i>`).join('')}</div><div class="spark-ax"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>`);
    }
    const ex = evs.filter(e => e.clip).sort((a, b) => (b.label ? 2 : 0) + b.conf - ((a.label ? 2 : 0) + a.conf))[0];
    return `<div class="card word"><div class="hd"><i class="dot" style="background:${t.color}"></i><b>${esc(t.name)}</b><span class="n">${n || ''}</span>${ex ? `<button class="play" data-play="${ex.id}" aria-label="Play example">${PLAY}</button>` : ''}</div>
      <p>${esc(t.meaning)}</p>${n ? `<div class="yours">${lines.join(' ')}</div>` : `<p style="color:var(--faint)">${lines[0]}</p>`}</div>`;
  }).join('');
}

// ---------- Settings ----------
function openSettings() {
  const s = S.settings;
  openSheet(`<div class="sh-h"><b>Settings</b></div>
    <div class="field"><span>Trigger level<small>How far above the room's background noise a sound must rise. Lower catches quieter calls.</small></span><input type="range" min="6" max="24" step="1" value="${s.sens}" id="stSens"><b id="stSensV" style="width:48px;text-align:right">${s.sens} dB</b></div>
    <div class="field"><span>Keep audio for<small>Labelled sounds keep their audio forever. Everything else keeps its features and label.</small></span><select id="stKeep">${[[1, '1 day'], [3, '3 days'], [7, '7 days'], [30, '30 days'], [0, 'Forever']].map(([v, l]) => `<option value="${v}"${+s.keepDays === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="field"><span>Drop audio of "Not a pig" sounds<small>Voices and household noise are not kept once recognised.</small></span><input type="checkbox" id="stDrop"${s.dropNotPig ? ' checked' : ''}></div>
    <div class="lbl">Situations</div>
    <div class="chips" id="stCtx">${S.contexts.map(c => `<button class="chip" data-rm="${c.id}">${esc(c.name)} <small>×</small></button>`).join('')}</div>
    <div class="lbl">Data</div>
    <div class="row"><button class="btn sm" id="stExport">Export</button><label class="btn sm">Import<input type="file" accept="application/json" hidden id="stImport"></label><button class="btn sm" id="stDemo">Remove demo sounds</button><button class="btn sm danger" id="stWipe">Delete everything</button></div>
    <p class="note" id="stStore"></p>
    <p class="note">Everything stays on this phone: nothing is uploaded. Keep the phone plugged in near the cage with this page open; the screen dims itself but must stay on, because phones stop the microphone when they lock. Call meanings are common pet-care guidance, not science about your pigs; the Dictionary's highlighted lines come from your own recordings.</p>`, root => {
    root.querySelector('#stSens').addEventListener('input', e => { s.sens = +e.target.value; root.querySelector('#stSensV').textContent = s.sens + ' dB'; if (S.run) S.run.an.sens = s.sens; save('ww.settings', s); });
    root.querySelector('#stKeep').addEventListener('change', e => { s.keepDays = +e.target.value; save('ww.settings', s); purgeAudio(); });
    root.querySelector('#stDrop').addEventListener('change', e => { s.dropNotPig = e.target.checked; save('ww.settings', s); });
    root.querySelector('#stCtx').addEventListener('click', e => {
      const id = e.target.closest('[data-rm]')?.dataset.rm; if (!id) return;
      S.contexts = S.contexts.filter(c => c.id !== id); save('ww.contexts', S.contexts); e.target.closest('[data-rm]').remove(); renderCtx();
    });
    root.querySelector('#stExport').addEventListener('click', exportData);
    root.querySelector('#stImport').addEventListener('change', async e => { const f = e.target.files[0]; if (f) await importData(f); closeSheet(); });
    root.querySelector('#stDemo').addEventListener('click', async () => { await dropDemo(); closeSheet(); });
    root.querySelector('#stWipe').addEventListener('click', async () => {
      if (!confirm('Delete every recorded sound, label and listening history on this phone? This cannot be undone.')) return;
      await stop(); await Promise.all(['events', 'clips', 'ledger'].map(db.clear));
      S.events = []; S.byId.clear(); S.ledger.clear(); S.map = null; localStorage.removeItem('ww.map'); cap = { type: null, n: 0, t: 0 };
      S.clf.fit([]); closeSheet(); renderAll(); toast('Everything deleted');
    });
    navigator.storage?.estimate?.().then(({ usage }) => { root.querySelector('#stStore').textContent = `${S.events.length} sounds stored · about ${(usage / 1e6).toFixed(1)} MB used.`; });
  });
}
$('btnSettings').addEventListener('click', openSettings);

function exportData() {
  const blob = new Blob([JSON.stringify({ app: 'wheekwatch', v: 1, exported: new Date().toISOString(), events: S.events, ledger: [...S.ledger].map(([k, m]) => ({ k, m })), contexts: S.contexts })], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `wheekwatch-${dayKey(Date.now())}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('Exported sounds and labels (audio clips stay on the phone)');
}
async function importData(f) {
  try {
    const d = JSON.parse(await f.text());
    if (d.app !== 'wheekwatch') throw new Error('not a Wheekwatch export');
    const evs = d.events.filter(e => !S.byId.has(e.id)).map(e => ({ ...e, clip: false }));
    await db.putMany('events', evs); evs.forEach(e => { S.events.push(e); S.byId.set(e.id, e); });
    S.events.sort((a, b) => a.t - b.t);
    for (const { k, m } of d.ledger || []) if (!S.ledger.has(k)) { S.ledger.set(k, m); S.dirty.add(k); }
    flushLedger();
    for (const c of d.contexts || []) if (!S.contexts.some(x => x.id === c.id)) S.contexts.push(c);
    save('ww.contexts', S.contexts);
    scheduleRefit(); toast(`Imported ${evs.length} sounds`);
  } catch (err) { toast(`Import failed: ${err.message}`); }
}

// ---------- Shell ----------
let toastT;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200); }

function renderView() {
  if (S.view === 'history') renderHistory();
  else if (S.view === 'map') renderMap();
  else if (S.view === 'dict') renderDict();
}
function renderAll() { renderFeed(); renderCtx(); renderStatus(); renderDemoNote(); renderResume(); renderView(); if (cap.e && S.byId.has(cap.e.id)) renderCaption(); }

document.querySelector('nav.tabs').addEventListener('click', e => {
  const b = e.target.closest('[data-v]'); if (!b) return;
  S.view = b.dataset.v;
  document.querySelectorAll('nav.tabs button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + S.view));
  scrollTo(0, 0); renderView();
});

let idleT;
function poke() {
  document.body.classList.remove('dim'); clearTimeout(idleT);
  idleT = setTimeout(() => { if (S.run?.kind === 'mic' && !$('sheet').classList.contains('on')) document.body.classList.add('dim'); }, 90000);
}
['pointerdown', 'keydown'].forEach(t => addEventListener(t, poke, true));
setInterval(() => { $('dimClock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }, 1000);

async function init() {
  await db.open();
  S.events = (await db.all('events')).sort((a, b) => a.t - b.t);
  S.events.forEach(e => S.byId.set(e.id, e));
  (await db.all('ledger')).forEach(({ k, m }) => S.ledger.set(k, m));
  navigator.storage?.persist?.();
  // Re-predict on load so stored predictions follow classifier fixes.
  await refit();
  renderAll();
  purgeAudio();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  window.__ww = S;
}
init();
