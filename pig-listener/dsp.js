export const FRAME = 2048, HOP = 512;

export function makeFFT(n) {
  const bits = Math.log2(n) | 0, rev = new Uint32Array(n);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  const cos = new Float32Array(n / 2), sin = new Float32Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
  return (re, im) => {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) for (let j = 0, k = 0; j < half; j++, k += step) {
        const a = i + j, b = a + half;
        const tr = re[b] * cos[k] + im[b] * sin[k], ti = im[b] * cos[k] - re[b] * sin[k];
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  };
}

export const hann = n => Float32Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)));
const hz2mel = f => 2595 * Math.log10(1 + f / 700), mel2hz = m => 700 * (10 ** (m / 2595) - 1);

// Triangular bands; weights normalised so a band reads as mean power per bin, comparable to the broadband level.
export function melBank(nb, n, sr, lo, hi) {
  const mlo = hz2mel(lo), mhi = hz2mel(hi);
  const pts = Array.from({ length: nb + 2 }, (_, i) => mel2hz(mlo + (mhi - mlo) * i / (nb + 1)) * n / sr);
  return Array.from({ length: nb }, (_, b) => {
    const l = pts[b], c = pts[b + 1], r = pts[b + 2];
    const s = Math.max(1, Math.floor(l)), e = Math.min(n / 2, Math.ceil(r));
    const w = new Float32Array(e - s + 1);
    let sum = 0;
    for (let k = s; k <= e; k++) { const v = Math.max(0, k < c ? (k - l) / (c - l) : (r - k) / (r - c)); w[k - s] = v; sum += v; }
    if (!sum) { w[Math.min(w.length - 1, Math.round(c) - s)] = 1; sum = 1; }
    for (let i = 0; i < w.length; i++) w[i] /= sum;
    return { s, w };
  });
}

const applyBank = (bank, pow, out) => {
  for (let b = 0; b < bank.length; b++) { const { s, w } = bank[b]; let acc = 0; for (let i = 0; i < w.length; i++) acc += pow[s + i] * w[i]; out[b] = acc; }
};

const NMEL = 40, NMFCC = 13, NDISP = 96;

export class Analyzer {
  constructor(sr, { onFrame, onEvent, sensitivity = 12 } = {}) {
    this.sr = sr; this.onFrame = onFrame; this.onEvent = onEvent; this.sens = sensitivity;
    this.fps = sr / HOP;
    this.fft = makeFFT(FRAME);
    this.win = hann(FRAME);
    this.re = new Float32Array(FRAME); this.im = new Float32Array(FRAME);
    this.pow = new Float32Array(FRAME / 2 + 1);
    this.hi = Math.min(16000, sr / 2 * 0.95);
    this.mel = melBank(NMEL, FRAME, sr, 100, this.hi);
    this.disp = melBank(NDISP, FRAME, sr, 100, this.hi);
    this.melE = new Float32Array(NMEL); this.dispE = new Float32Array(NDISP);
    this.dct = Array.from({ length: NMFCC }, (_, i) => Float32Array.from({ length: NMEL }, (_, j) => Math.cos(Math.PI * i * (j + 0.5) / NMEL)));
    this.k0 = Math.ceil(150 * FRAME / sr); this.k1 = Math.floor(this.hi * FRAME / sr);
    this.ringLen = Math.ceil(sr * 6); this.ring = new Float32Array(this.ringLen);
    this.written = 0; this.nextAt = FRAME; this.idx = 0;
    this.floor = null; this.ev = null; this.above = 0; this.recent = []; this.muteUntil = 0; this.pending = []; this.dropHold = 0;
    this.hang = Math.round(0.18 * this.fps);
    this.back = Math.round(0.3 * this.fps);
    this.pre = Math.round(0.3 * sr); this.post = Math.round(0.3 * sr);
    this.maxFrames = Math.round(4 * this.fps);
    this.minFrames = Math.max(2, Math.round(0.04 * this.fps));
  }

  mute(seconds) { this.muteUntil = Math.max(this.muteUntil, this.idx + Math.round(seconds * this.fps)); if (this.ev) this.ev = null; }

  push(x) {
    let off = 0;
    while (off < x.length) {
      const pos = this.written % this.ringLen, n = Math.min(x.length - off, this.ringLen - pos);
      this.ring.set(x.subarray(off, off + n), pos);
      off += n; this.written += n;
    }
    while (this.written >= this.nextAt) { this.frame(this.nextAt - FRAME); this.nextAt += HOP; }
    while (this.pending.length && this.written >= this.pending[0].due) this.finish(this.pending.shift());
  }

  // End of a file: emit sounds still waiting for their trailing padding.
  flush() { while (this.pending.length) this.finish(this.pending.shift()); }

  read(s0, s1) {
    s0 = Math.max(s0, this.written - this.ringLen, 0); s1 = Math.min(s1, this.written);
    const out = new Float32Array(Math.max(0, s1 - s0));
    for (let i = 0; i < out.length; i++) out[i] = this.ring[(s0 + i) % this.ringLen];
    return out;
  }

  frame(start) {
    const { re, im, pow, win, k0, k1, sr } = this;
    for (let i = 0; i < FRAME; i++) { re[i] = this.ring[(start + i) % this.ringLen] * win[i]; im[i] = 0; }
    this.fft(re, im);
    for (let k = 0; k <= FRAME / 2; k++) pow[k] = re[k] * re[k] + im[k] * im[k];

    let sum = 0, csum = 0, lsum = 0, pk = k0, pv = 0;
    for (let k = k0; k <= k1; k++) { const p = pow[k]; sum += p; csum += p * k; lsum += Math.log(p + 1e-20); if (p > pv) { pv = p; pk = k; } }
    const nb = k1 - k0 + 1, mean = sum / nb;
    const db = 10 * Math.log10(mean + 1e-20);
    const cb = sum ? csum / sum : 0;
    let ssum = 0; for (let k = k0; k <= k1; k++) ssum += pow[k] * (k - cb) ** 2;
    const bin = sr / FRAME;
    let peak = pk;
    if (pk > k0 && pk < k1) {
      const a = Math.log(pow[pk - 1] + 1e-20), b = Math.log(pow[pk] + 1e-20), c = Math.log(pow[pk + 1] + 1e-20), d = a - 2 * b + c;
      if (d) peak += 0.5 * (a - c) / d;
    }
    applyBank(this.mel, pow, this.melE);
    for (let i = 0; i < NMEL; i++) this.melE[i] = Math.log(this.melE[i] + 1e-20);
    const m = new Float32Array(NMFCC);
    for (let i = 0; i < NMFCC; i++) { let acc = 0; const row = this.dct[i]; for (let j = 0; j < NMEL; j++) acc += row[j] * this.melE[j]; m[i] = acc; }
    const st = { db, c: cb * bin, s: Math.sqrt(sum ? ssum / sum : 0) * bin, f: mean ? Math.exp(lsum / nb) / mean : 1, p: peak * bin, m };

    const muted = this.idx < this.muteUntil;
    // Exact or near-zero input is a mic dropout (start-up, iOS interruption), far below any real room. Never learn from it.
    let dropout = db < -100;
    // Frames whose window still overlaps the dropout read falsely low too.
    if (dropout) this.dropHold = FRAME / HOP; else if (this.dropHold > 0) { this.dropHold--; dropout = true; }
    if (this.floor === null) {
      if (dropout) { this.onFrame?.({ db: 0, thr: this.sens, col: this.dispE.fill(-99), active: false, muted, dropout }); this.idx++; return; }
      this.floor = db;
    }
    if (!this.ev && !muted && !dropout) this.floor += (db - this.floor) * (db < this.floor ? 0.02 : 0.001);
    this.floor = Math.max(this.floor, -100);
    const thr = this.floor + this.sens, above = db > thr;
    // Triggered at thr, but a sound's soft start and fading tail count down to this lower level.
    const low = this.floor + Math.max(3, this.sens / 2);

    if (this.onFrame) {
      applyBank(this.disp, pow, this.dispE);
      for (let i = 0; i < NDISP; i++) this.dispE[i] = 10 * Math.log10(this.dispE[i] + 1e-20) - this.floor;
      this.onFrame({ db: dropout ? 0 : db - this.floor, thr: this.sens, col: this.dispE, active: !!this.ev, muted, dropout });
    }

    this.recent.push(st); if (this.recent.length > this.back + 4) this.recent.shift();
    if (muted || dropout) { this.idx++; return; }
    if (!this.ev) {
      this.above = above ? this.above + 1 : 0;
      if (this.above >= 2) {
        let n = this.above;
        const max = Math.min(this.recent.length, this.above + this.back);
        while (n < max && this.recent[this.recent.length - 1 - n].db > low) n++;
        this.ev = { start: this.idx - n + 1, frames: this.recent.slice(-n), last: this.idx, peak: db - this.floor, floor: this.floor };
        this.above = 0;
      }
    } else {
      const ev = this.ev;
      ev.frames.push(st);
      if (db > low) ev.last = this.idx;
      if (above) ev.peak = Math.max(ev.peak, db - ev.floor);
      if (this.idx - ev.last > this.hang || ev.frames.length >= this.maxFrames) this.close();
    }
    this.idx++;
  }

  close() {
    const ev = this.ev; this.ev = null;
    const frames = ev.frames.slice(0, ev.last - ev.start + 1);
    // A sound that runs to the 4 s cap is most likely steady noise (TV, vacuum): make it the new background.
    if (frames.length >= this.maxFrames) {
      const dbs = frames.map(f => f.db).sort((a, b) => a - b);
      this.floor = Math.max(this.floor, dbs[Math.floor(dbs.length * 0.2)]);
    }
    if (frames.length < this.minFrames) return;
    // Calls in quick succession, or from several pigs, rarely fall back to the background between them: split at clear dips.
    for (const [a, b] of splitAtDips(frames.map(f => f.db), Math.round(0.08 * this.fps), Math.max(3, Math.round(0.15 * this.fps)))) {
      const part = frames.slice(a, b + 1);
      if (part.length < this.minFrames) continue;
      const s0 = (ev.start + a) * HOP, s1 = (ev.start + b) * HOP + FRAME;
      this.pending.push({ frames: part, s0, s1, peak: Math.max(...part.map(f => f.db)) - ev.floor, due: s1 + this.post });
    }
  }

  finish({ frames, s0, s1, peak }) {
    const core = this.read(s0, s1), clip = this.read(s0 - this.pre, s1 + this.post);
    this.onEvent?.({ ...summarize(frames, this.fps, core, this.sr), loud: peak, clip, sr: this.sr, endSample: s1 });
  }
}

// A split needs a dip at least `depth` dB deep and `gap` frames wide, so the pulses of a purr or rumble stay one sound.
export function splitAtDips(db, minLen, gap, depth = 8) {
  const n = db.length, sm = db.map((_, i) => { let s = 0, c = 0; for (let j = Math.max(0, i - 1); j <= Math.min(n - 1, i + 1); j++) { s += db[j]; c++; } return s / c; });
  const out = [];
  const rec = (a, b, cutL, cutR) => {
    let best = -1;
    if (b - a + 1 >= 2 * minLen) {
      const lmax = [], rmax = [], cand = [];
      for (let i = a, m = -Infinity; i <= b; i++) lmax[i] = m = Math.max(m, sm[i]);
      for (let i = b, m = -Infinity; i >= a; i--) rmax[i] = m = Math.max(m, sm[i]);
      for (let i = a + minLen; i <= b - minLen; i++) { const d = Math.min(lmax[i], rmax[i]) - sm[i]; if (d >= depth) cand.push([d, i]); }
      for (const [, i] of cand.sort((x, y) => y[0] - x[0])) {
        const lim = Math.min(lmax[i], rmax[i]) - depth / 2;
        let l = i, r = i; while (l > a && sm[l - 1] < lim) l--; while (r < b && sm[r + 1] < lim) r++;
        if (r - l + 1 >= gap) { best = i; break; }
      }
    }
    if (best < 0) {
      // Trim the dip's low frames, but only on sides that were cut, so a sound's own fading tail stays.
      const top = Math.max(...sm.slice(a, b + 1));
      if (cutL) while (a < b && sm[a] < top - depth) a++;
      if (cutR) while (b > a && sm[b] < top - depth) b--;
      out.push([a, b]); return;
    }
    rec(a, best - 1, cutL, true); rec(best + 1, b, true, cutR);
  };
  rec(0, n - 1, false, false);
  return out;
}

const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const std = (a, m = mean(a)) => Math.sqrt(mean(a.map(x => (x - m) ** 2)));

// Pulse rate from a 2 ms envelope, so fast purr/chatter pulses survive the 43 ms analysis window.
export function pulse(x, sr) {
  const hop = Math.round(sr * 0.002), win = hop * 2, n = Math.floor((x.length - win) / hop);
  if (n < 40) return { rate: 0, str: 0 };
  const env = new Float32Array(n);
  for (let i = 0; i < n; i++) { let a = 0; for (let j = 0; j < win; j++) { const v = x[i * hop + j]; a += v * v; } env[i] = Math.sqrt(a / win); }
  const m = mean(env); for (let i = 0; i < n; i++) env[i] -= m;
  let ac0 = 0; for (let i = 0; i < n; i++) ac0 += env[i] * env[i];
  if (!ac0) return { rate: 0, str: 0 };
  const lo = Math.round(1 / 60 / 0.002), hi = Math.min(Math.floor(n / 2), Math.round(1 / 4 / 0.002));
  const ac = new Float32Array(hi + 2);
  for (let l = lo - 1; l <= hi + 1; l++) { let a = 0; for (let i = 0; i + l < n; i++) a += env[i] * env[i + l]; ac[l] = a / ac0 * n / (n - l); }
  const peaks = [];
  for (let l = lo; l <= hi; l++) if (ac[l] > ac[l - 1] && ac[l] >= ac[l + 1] && ac[l] > 0) peaks.push(l);
  if (!peaks.length) return { rate: 0, str: 0 };
  const best = Math.max(...peaks.map(l => ac[l]));
  // Multiples of the true period also peak; take the shortest lag that is nearly as strong.
  const bl = peaks.find(l => ac[l] >= best * 0.85);
  return { rate: 1 / (bl * 0.002), str: Math.min(1, ac[bl]) };
}

export const FEATURES = ['logdur', ...Array.from({ length: 12 }, (_, i) => `m${i + 1}`), ...Array.from({ length: 12 }, (_, i) => `s${i + 1}`),
  'cent', 'centSd', 'spread', 'flat', 'tonal', 'peak', 'peakSd', 'slope', 'pulseRate', 'pulseStr'];
// MFCC dims are many and correlated; down-weight them so the descriptors still count in distances.
export const WEIGHTS = FEATURES.map(f => /^[ms]\d/.test(f) ? 0.45 : 1);

export function summarize(frames, fps, core, sr) {
  const n = frames.length, dur = n / fps;
  // Describe the sound by its loud frames; quiet gaps (between purr pulses, soft tails) are mostly room noise.
  const top = Math.max(...frames.map(f => f.db));
  const isLoud = frames.map(f => f.db >= top - 15);
  const loud = frames.filter((_, i) => isLoud[i]);
  const mm = [], ms = [];
  for (let i = 1; i < 13; i++) { const v = loud.map(f => f.m[i]); const mu = mean(v); mm.push(mu); ms.push(std(v, mu)); }
  const cent = loud.map(f => f.c / 1000), spread = mean(loud.map(f => f.s / 1000));
  const flat = mean(loud.map(f => Math.log10(f.f + 1e-6)));
  const tonalIdx = frames.map((f, i) => isLoud[i] && f.f < 0.12 ? i : -1).filter(i => i >= 0);
  const tonal = tonalIdx.length / loud.length;
  const use = tonalIdx.length >= 3 ? tonalIdx : frames.map((_, i) => i).filter(i => isLoud[i]);
  const pk = use.map(i => frames[i].p / 1000), pkM = mean(pk);
  let slope = 0;
  if (tonalIdx.length >= 3) {
    const ts = use.map(i => i / fps), tm = mean(ts);
    const den = ts.reduce((a, t) => a + (t - tm) ** 2, 0);
    slope = den ? ts.reduce((a, t, j) => a + (t - tm) * (pk[j] - pkM), 0) / den : 0;
    slope = Math.max(-20, Math.min(20, slope));
  }
  const p = pulse(core, sr);
  const pr = p.str > 0.25 ? p.rate : 0;
  const d = { dur, cent: mean(cent), spread, flat, tonal, peak: pkM, slope, pulseRate: pr, pulseStr: p.str };
  const vec = [Math.log(dur), ...mm, ...ms, d.cent, std(cent), spread, flat, tonal, pkM, std(pk), slope, pr / 10, p.str];
  return { dur, d, vec: vec.map(v => isFinite(v) ? +v.toFixed(4) : 0) };
}

// Halve the rate for storage; 31-tap windowed-sinc low-pass first.
export function toClip(x, sr) {
  const dec = sr >= 32000 ? 2 : 1;
  if (dec === 1) return { sr, pcm: Int16Array.from(x, v => Math.max(-32768, Math.min(32767, v * 32767))) };
  const taps = 31, h = new Float32Array(taps), fc = 0.45 / dec;
  let hs = 0;
  for (let i = 0; i < taps; i++) { const k = i - (taps - 1) / 2; h[i] = (k ? Math.sin(2 * Math.PI * fc * k) / (Math.PI * k) : 2 * fc) * (0.54 - 0.46 * Math.cos(2 * Math.PI * i / (taps - 1))); hs += h[i]; }
  const out = new Int16Array(Math.floor(x.length / dec));
  for (let o = 0; o < out.length; o++) {
    let a = 0; const c = o * dec;
    for (let i = 0; i < taps; i++) { const j = c + i - 15; if (j >= 0 && j < x.length) a += x[j] * h[i]; }
    out[o] = Math.max(-32768, Math.min(32767, a / hs * 32767));
  }
  return { sr: sr / dec, pcm: out };
}

// Spectrogram of a stored clip for the detail sheet: returns columns of dB values over NDISP mel bands.
export function clipSpectrogram(pcm, sr) {
  const n = 1024, hop = 256, fft = makeFFT(n), win = hann(n), bank = melBank(64, n, sr, 100, Math.min(16000, sr / 2 * 0.95));
  const re = new Float32Array(n), im = new Float32Array(n), pow = new Float32Array(n / 2 + 1), e = new Float32Array(64);
  const cols = [];
  for (let s = 0; s + n <= pcm.length; s += hop) {
    for (let i = 0; i < n; i++) { re[i] = pcm[s + i] / 32768 * win[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k <= n / 2; k++) pow[k] = re[k] * re[k] + im[k] * im[k];
    applyBank(bank, pow, e);
    cols.push(Float32Array.from(e, v => 10 * Math.log10(v + 1e-20)));
  }
  return cols;
}
