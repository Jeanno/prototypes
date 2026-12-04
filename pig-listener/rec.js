// Recording: compressed audio pieces, plus a small spectrogram overview for drawing long timelines.

export const SEG_MS = 30000;
const OVERLAP_MS = 600;

export function pickMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  return ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(m => MediaRecorder.isTypeSupported(m)) || '';
}

// Back-to-back recorders, each a file that decodes on its own. The next starts before the last stops, so nothing falls in a gap.
export class SegRecorder {
  constructor(stream, onSegment) { this.stream = stream; this.onSegment = onSegment; this.mime = pickMime(); this.live = new Set(); this.on = false; }
  start() { this.on = true; this.next(); }
  next() {
    if (!this.on) return;
    const opts = { audioBitsPerSecond: 32000 };
    if (this.mime) opts.mimeType = this.mime;
    let r;
    try { r = new MediaRecorder(this.stream, opts); } catch { r = new MediaRecorder(this.stream); }
    const parts = [];
    r.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    r.onstart = () => { r.t0 = Date.now(); };
    r.onstop = () => {
      this.live.delete(r);
      const type = r.mimeType || this.mime || parts[0]?.type || 'audio/mp4';
      if (parts.length && r.t0) this.onSegment({ t0: r.t0, t1: r.t1 || Date.now(), mime: type, blob: new Blob(parts, { type }) });
    };
    r.start(); this.live.add(r);
    r.timer = setTimeout(() => { this.next(); setTimeout(() => this.end(r), OVERLAP_MS); }, SEG_MS);
  }
  end(r) { clearTimeout(r.timer); if (r.state !== 'inactive') { r.t1 = Date.now(); r.stop(); } }
  stop() { this.on = false; [...this.live].forEach(r => this.end(r)); }
}

// For browsers without MediaRecorder, and for the demo: 16 kHz WAV pieces.
export class PcmRecorder {
  constructor(sr, onSegment) { this.sr = sr; this.onSegment = onSegment; this.buf = []; this.n = 0; this.t0 = null; }
  push(x) {
    if (this.t0 === null) this.t0 = Date.now() - x.length / this.sr * 1000;
    this.buf.push(x); this.n += x.length;
    if (this.n >= this.sr * SEG_MS / 1000) this.flush();
  }
  flush() {
    if (!this.n) return;
    const x = new Float32Array(this.n); let o = 0;
    for (const b of this.buf) { x.set(b, o); o += b.length; }
    const t0 = this.t0, t1 = t0 + this.n / this.sr * 1000;
    this.buf = []; this.n = 0; this.t0 = t1;
    this.onSegment({ t0, t1, mime: 'audio/wav', blob: wavBlob(x, this.sr) });
  }
}

export function wavBlob(x, srIn, srOut = 16000) {
  const ratio = srIn / srOut, n = Math.floor(x.length / ratio), w = Math.max(1, Math.round(ratio));
  const b = new DataView(new ArrayBuffer(44 + n * 2));
  const str = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, srOut, true); b.setUint32(28, srOut * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); str(36, 'data'); b.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    // Box average before picking every ratio-th sample keeps the worst aliasing out.
    const c = Math.floor(i * ratio); let s = 0, k = 0;
    for (let j = c; j < c + w && j < x.length; j++) { s += x[j]; k++; }
    b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s / k)) * 32767, true);
  }
  return new Blob([b], { type: 'audio/wav' });
}

// Overview: per 250 ms slot, the loudest level in each of 32 bands. 0 means no data.
export const SLOT_MS = 250, BANDS = 32, CHUNK = 240;
export class StripWriter {
  constructor(sess, t0, onChunk) { this.sess = sess; this.t0 = t0; this.onChunk = onChunk; this.chunks = new Map(); this.dirty = new Set(); this.slot = -1; this.acc = new Float32Array(BANDS).fill(-99); this.n = 0; }
  add(t, col) {
    const slot = Math.floor((t - this.t0) / SLOT_MS); if (slot < 0) return;
    if (slot !== this.slot) { this.commit(); this.slot = slot; }
    const g = col.length / BANDS;
    for (let b = 0; b < BANDS; b++) { let m = -99; for (let j = Math.floor(b * g); j < Math.floor((b + 1) * g); j++) if (col[j] > m) m = col[j]; if (m > this.acc[b]) this.acc[b] = m; }
    this.n++;
  }
  commit() {
    if (!this.n) return;
    const ci = Math.floor(this.slot / CHUNK);
    let c = this.chunks.get(ci);
    if (!c) { c = { id: `${this.sess}:${ci}`, sess: this.sess, ci, data: new Uint8Array(CHUNK * BANDS) }; this.chunks.set(ci, c); }
    const o = (this.slot % CHUNK) * BANDS;
    for (let b = 0; b < BANDS; b++) c.data[o + b] = Math.max(1, Math.min(255, (this.acc[b] + 6) / 46 * 255 | 0));
    this.dirty.add(c); this.acc.fill(-99); this.n = 0;
  }
  save() { this.commit(); if (this.dirty.size) { this.onChunk([...this.dirty]); this.dirty.clear(); } }
}
