// Crude synthetic guinea pig calls, for trying the app without pigs. Not acoustically faithful.
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function bandpass(x, sr, f, q) {
  const w = 2 * Math.PI * f / sr, a = Math.sin(w) / (2 * q), b0 = a, b2 = -a, a0 = 1 + a, a1 = -2 * Math.cos(w), a2 = 1 - a;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x.map(v => { const y = (b0 * v + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = v; y2 = y1; y1 = y; return y; });
}

const env = (i, n, att, rel) => Math.min(1, i / att, (n - i) / rel);

function tone(sr, dur, freq, harm, amp, r) {
  const n = Math.round(dur * sr), out = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr; ph += 2 * Math.PI * freq(t / dur) / sr;
    let v = 0; harm.forEach((h, k) => { v += h * Math.sin(ph * (k + 1)); });
    out[i] = v * amp(t / dur) * env(i, n, sr * 0.015, sr * 0.03) + (r() - 0.5) * 0.004;
  }
  return out;
}

function pulsed(sr, dur, rate, f0, harm, gain, r) {
  const n = Math.round(dur * sr), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr, p = (t * rate) % 1, g = p < 0.45 ? Math.sin(Math.PI * p / 0.45) ** 2 : 0;
    let v = 0; for (let k = 1; k <= harm; k++) v += Math.sin(2 * Math.PI * f0 * k * t) / k;
    out[i] = (v * 0.7 + (r() - 0.5) * 0.6) * g * gain * env(i, n, sr * 0.05, sr * 0.08);
  }
  return out;
}

export const CALLS = {
  wheek: (sr, r) => tone(sr, 0.25 + r() * 0.2, u => 1200 + 1500 * Math.min(1, u * 1.4) - 300 * Math.max(0, u - 0.8) * 5, [1, 0.5, 0.25, 0.1], u => 0.22 * (0.6 + 0.4 * Math.sin(Math.PI * u)), r),
  purr: (sr, r) => pulsed(sr, 1.2 + r() * 0.8, 14 + r() * 3, 150, 10, 0.12, r),
  rumble: (sr, r) => pulsed(sr, 2 + r() * 0.5, 8 + r() * 1.5, 95, 14, 0.2, r),
  chut: (sr, r) => { const n = Math.round(sr * (0.045 + r() * 0.03)), x = Float32Array.from({ length: n }, () => r() - 0.5); return bandpass(x, sr, 1800, 1.5).map((v, i) => v * 0.6 * env(i, n, sr * 0.005, sr * 0.02)); },
  squeal: (sr, r) => tone(sr, 0.9 + r() * 0.5, u => 3000 + 250 * Math.sin(2 * Math.PI * 8 * u) + 400 * u, [1, 0.7, 0.5, 0.3, 0.2], () => 0.28, r),
  chatter: (sr, r) => {
    const n = Math.round(sr * (0.7 + r() * 0.4)), out = new Float32Array(n), period = Math.round(sr / (17 + r() * 4)), click = Math.round(sr * 0.003);
    for (let s = 0; s < n; s += period) for (let i = 0; i < click && s + i < n; i++) out[s + i] = (r() - 0.5) * 0.9 * (1 - i / click);
    return bandpass(out, sr, 5000, 0.8);
  },
};

export function demo(sr, seconds = 50, seed = 7) {
  const r = rng(seed), n = Math.round(sr * seconds), out = new Float32Array(n);
  let lp = 0;
  for (let i = 0; i < n; i++) { lp += ((r() - 0.5) - lp) * 0.05; out[i] = lp * 0.01; }
  const add = (x, at) => { for (let i = 0; i < x.length && at + i < n; i++) out[at + i] += x[i]; };
  const plan = ['wheek', 'wheek', 'wheek', 'purr', 'chut', 'chut', 'wheek', 'rumble', 'chatter', 'chut', 'wheek', 'wheek', 'purr', 'squeal', 'chut', 'wheek', 'purr', 'rumble', 'chut', 'wheek'];
  let t = sr * 1;
  for (const k of plan) {
    const x = CALLS[k](sr, r);
    if (t + x.length >= n) break;
    add(x, t);
    t += x.length + Math.round(sr * (k === 'wheek' ? 0.35 + r() * 0.3 : 0.9 + r() * 1.6));
  }
  return out;
}
