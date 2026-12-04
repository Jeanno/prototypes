import { WEIGHTS } from './dsp.js';

// Meanings are common pet-care guidance; the app's own data (Dictionary) is what confirms them for your pigs.
export const TYPES = [
  { id: 'wheek', name: 'Wheek', color: '#ffb547', short: 'excited, expecting food?', meaning: 'Loud, rising whistle. Excitement or anticipation, classically "food is coming".' },
  { id: 'purr', name: 'Purr', color: '#6fd08c', short: 'content', meaning: 'Soft, low, steady pulses. Contentment, often while being stroked. A short, abrupt purr can mean annoyance.' },
  { id: 'rumble', name: 'Rumble', color: '#a98bff', short: 'dominance or courting', meaning: 'Deep, vibrating, often with a swaying "rumblestrut". Dominance or courtship.' },
  { id: 'chut', name: 'Chut', color: '#4fc1e8', short: 'calm, exploring', meaning: 'Short soft clucks while exploring. Calm and curious.' },
  { id: 'chirp', name: 'Chirp', color: '#ff7eb6', short: 'rare, meaning unclear', meaning: 'Bird-like repeated chirping. Rare; its meaning is still debated.' },
  { id: 'squeal', name: 'Squeal', color: '#ff5a52', short: 'pain or fear, check on them', meaning: 'High, sharp, piercing. Pain, fear or a fight. Worth checking on them.' },
  { id: 'chatter', name: 'Teeth chatter', color: '#f2e35b', short: 'agitated, back off', meaning: 'Rapid teeth clicking. Agitation or a warning to back off.' },
  { id: 'whine', name: 'Whine', color: '#c9a27e', short: 'annoyed', meaning: 'Moaning or whining. Annoyance, "stop that".' },
  { id: 'notpig', name: 'Not a pig', color: '#6d675f', short: 'household sound', meaning: 'Voices, doors, chewing, cage rattle. Labelling these teaches the app to ignore them.' },
  { id: 'unknown', name: 'Unknown', color: '#e8e2d8', short: 'new sound, label it', meaning: 'Sounds unlike anything labelled so far. Review and label them to grow the dictionary.' },
];
export const TYPE = Object.fromEntries(TYPES.map(t => [t.id, t]));
export const LABELABLE = TYPES.filter(t => t.id !== 'unknown');

export const DEFAULT_CONTEXTS = [
  { id: 'feeding', name: '🥬 Feeding' }, { id: 'handling', name: '🤲 Handling' }, { id: 'floor', name: '🏃 Floor time' },
  { id: 'cleaning', name: '🧹 Cleaning' }, { id: 'people', name: '🗣 People around' }, { id: 'night', name: '🌙 Night' },
];

// Rule of thumb for before anything is labelled: deliberately low confidence.
export function guess(d) {
  if (d.pulseStr > 0.35 && d.pulseRate >= 12 && d.cent > 2.5 && d.tonal < 0.3) return ['chatter', 0.3];
  if (d.pulseStr > 0.3 && d.pulseRate > 0 && d.cent < 1.8 && d.dur > 0.35) return [d.dur > 1.6 && d.pulseRate < 11 ? 'rumble' : 'purr', 0.3];
  if (d.tonal > 0.35 && d.peak > 2.6 && d.dur > 0.6) return ['squeal', 0.3];
  if (d.tonal > 0.35 && d.peak > 0.9 && d.dur >= 0.08 && d.dur <= 1.2) return ['wheek', 0.35];
  if (d.dur < 0.15 && d.tonal < 0.35) return ['chut', 0.25];
  return ['unknown', 0];
}

export class Classifier {
  constructor() { this.mu = null; this.sd = null; this.L = []; this.R = 2; }

  fit(events) {
    const src = events.length >= 10 ? events : events.filter(e => e.label);
    const dim = WEIGHTS.length;
    this.mu = new Float32Array(dim); this.sd = new Float32Array(dim).fill(1);
    if (src.length) {
      for (const e of src) for (let i = 0; i < dim; i++) this.mu[i] += e.vec[i] / src.length;
      const v = new Float32Array(dim);
      for (const e of src) for (let i = 0; i < dim; i++) v[i] += (e.vec[i] - this.mu[i]) ** 2 / src.length;
      for (let i = 0; i < dim; i++) this.sd[i] = Math.max(Math.sqrt(v[i]), 1e-3);
    }
    let L = events.filter(e => e.label);
    if (L.length > 1500) L = L.slice(-1500);
    this.L = L.map(e => ({ z: this.z(e.vec), type: e.label, id: e.id }));
    // A label only reaches sounds about as close as its own examples are to each other; otherwise one label (often "Not a pig") swallows everything.
    const nn = this.L.map((a, i) => { let m = Infinity; this.L.forEach((b, j) => { if (i !== j && a.type === b.type) m = Math.min(m, dist(a.z, b.z)); }); return m; }).filter(isFinite).sort((a, b) => a - b);
    this.R = nn.length >= 3 ? Math.min(2.5, Math.max(1, 1.5 * nn[nn.length >> 1])) : 2;
  }

  z(vec) { return Float32Array.from(vec, (v, i) => (v - this.mu[i]) / this.sd[i] * WEIGHTS[i]); }

  get trained() { return this.L.length >= 3; }

  predict(e) {
    const fallback = () => { const [type, conf] = guess(e.d); return { type, conf, guess: true }; };
    if (!this.trained) return fallback();
    const z = this.z(e.vec);
    const all = this.L.map(l => [dist(z, l.z), l.type]).sort((a, b) => a[0] - b[0]);
    const near = all.filter(([d]) => d <= this.R).slice(0, 7);
    if (!near.length) { const g = fallback(); return g.type === 'unknown' ? { ...g, hint: all[0][1] } : g; }
    const votes = {};
    let tot = 0;
    for (const [d, t] of near) { const w = 1 / (d + 0.05); votes[t] = (votes[t] || 0) + w; tot += w; }
    const [type, w] = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
    return { type, conf: w / tot };
  }
}

function dist(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s); }

export const typeOf = e => e.label || e.pred || 'unknown';
