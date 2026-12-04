// Spectrograms for template matching: node mspec.mjs
// dB above each band's noise floor, sharpened across frequency so tonal calls stand out from broadband noise, then pooled to 20 ms × 32 bands.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { BANDS, HOP_MS, fft } from './spec-common.js';

const sr = 48000, N = 1024, hop = sr * HOP_MS / 1000, F0 = 150, F1 = 16000;
const recs = JSON.parse(readFileSync('data/recordings.json', 'utf8'));
const win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
const lo = [], hi = [];
for (let b = 0; b < BANDS; b++) {
  lo[b] = Math.round(F0 * (F1 / F0) ** (b / BANDS) / sr * N);
  hi[b] = Math.max(lo[b] + 1, Math.round(F0 * (F1 / F0) ** ((b + 1) / BANDS) / sr * N));
}
for (const r of recs) {
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', `raw/${r.id}.mp3`, '-ac', '1', '-ar', String(sr), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  const x = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 4);
  const n = Math.max(0, Math.floor((x.length - N) / hop) + 1);
  const db = new Float32Array(n * BANDS), re = new Float32Array(N), im = new Float32Array(N);
  for (let f = 0; f < n; f++) {
    for (let i = 0; i < N; i++) { re[i] = x[f * hop + i] * win[i]; im[i] = 0; }
    fft(re, im);
    for (let b = 0; b < BANDS; b++) { let s = 0; for (let k = lo[b]; k < hi[b]; k++) s += re[k] * re[k] + im[k] * im[k]; db[f * BANDS + b] = 10 * Math.log10(s / (hi[b] - lo[b]) + 1e-12); }
  }
  // Subtracting each band's floor takes out most of the mic and room, which otherwise dominate the match.
  const out = new Uint8Array(n * BANDS);
  for (let b = 0; b < BANDS; b++) {
    const col = []; for (let f = 0; f < n; f++) col.push(db[f * BANDS + b]);
    col.sort((a, c) => a - c);
    const floor = col[Math.floor(col.length * 0.2)] ?? 0;
    for (let f = 0; f < n; f++) out[f * BANDS + b] = Math.max(0, Math.min(255, Math.round((db[f * BANDS + b] - floor - 3) * 5)));
  }
  const sharp = new Uint8Array(out.length), nb = new Uint8Array(7);
  for (let f = 0; f < n; f++) for (let b = 0; b < BANDS; b++) {
    let c = 0; for (let j = Math.max(0, b - 3); j <= Math.min(BANDS - 1, b + 3); j++) nb[c++] = out[f * BANDS + j];
    const m = nb.subarray(0, c).sort()[c >> 1];
    sharp[f * BANDS + b] = Math.max(0, out[f * BANDS + b] - m);
  }
  const n2 = n >> 1, B2 = BANDS / 2, pooled = new Uint8Array(n2 * B2);
  for (let f = 0; f < n2; f++) for (let b = 0; b < B2; b++) {
    const o = 2 * f * BANDS + 2 * b;
    pooled[f * B2 + b] = Math.max(sharp[o], sharp[o + 1], sharp[o + BANDS], sharp[o + BANDS + 1]);
  }
  writeFileSync(`data/${r.id}.mspec`, pooled);
  console.log(r.id.padEnd(7), n2, 'frames');
}
