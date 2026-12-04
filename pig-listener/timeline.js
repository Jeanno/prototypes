import { SLOT_MS, BANDS, CHUNK } from './rec.js';

const ZOOMS = [1, 2, 5, 10, 20, 40, 80, 160, 320, 640];
const RULER = 16, LANE = 24;
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];

// Horizontally scrolling timeline: ruler, spectrogram overview, detected moments on top, labelled stretches below.
export class Timeline {
  constructor(root, { lut, onSeek, onSelect, onLabel, fmt, specH = 104, pps = 20 }) {
    this.lut = lut; this.fmt = fmt; this.onSeek = onSeek; this.onSelect = onSelect; this.onLabel = onLabel;
    this.SPEC = specH; this.H = RULER + specH + LANE;
    this.zi = Math.max(0, ZOOMS.indexOf(pps)); this.pps = ZOOMS[this.zi]; this.data = null; this.head = null; this.sel = null; this.selecting = false;
    root.innerHTML = '<div class="tl-scroll"><div class="tl-space"><canvas class="tl-cv"></canvas></div></div>';
    this.scroll = root.querySelector('.tl-scroll'); this.space = root.querySelector('.tl-space'); this.cv = root.querySelector('.tl-cv');
    this.space.style.height = this.H + 'px';
    this.scroll.addEventListener('scroll', () => this.draw(), { passive: true });
    new ResizeObserver(() => this.layout()).observe(this.scroll);
    let down = null;
    const tAt = e => { const r = this.cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: this.view0() + (e.clientX - r.left) / this.pps * 1000 }; };
    this.cv.addEventListener('pointerdown', e => {
      down = { ...tAt(e), moved: false };
      if (this.selecting) { this.cv.setPointerCapture(e.pointerId); this.sel = [down.t, down.t]; this.draw(); }
    });
    this.cv.addEventListener('pointermove', e => {
      if (!down) return;
      const p = tAt(e);
      if (Math.abs(p.x - down.x) > 6) down.moved = true;
      if (this.selecting) { this.sel = [Math.min(down.t, p.t), Math.max(down.t, p.t)]; this.draw(); }
    });
    this.cv.addEventListener('pointerup', e => {
      if (!down) return;
      const p = tAt(e), d = down; down = null;
      if (this.selecting && d.moved) { this.onSelect(this.clamp(this.sel[0]), this.clamp(this.sel[1])); return; }
      if (d.moved) return;
      if (this.selecting) { this.sel = null; this.draw(); }
      // Tap: a label in the bottom lane opens it; anywhere else plays from there.
      if (p.y > RULER + this.SPEC) { const l = this.data?.labels.find(l => p.t >= l.t0 && p.t <= l.t1); if (l) { this.onLabel(l); return; } }
      this.onSeek(this.clamp(p.t));
    });
    this.cv.addEventListener('pointercancel', () => { down = null; });
  }

  clamp(t) { return this.data ? Math.max(this.data.t0, Math.min(this.data.t1, t)) : t; }
  view0() { return (this.data?.t0 || 0) + this.scroll.scrollLeft / this.pps * 1000; }
  width() { return this.scroll.clientWidth || 340; }

  setData(d, keepView) {
    const same = this.data && this.data.id === d.id, at = same ? this.view0() : null;
    this.data = d; this.layout();
    if (same && keepView) this.scrollTo(at, false);
  }
  setSelecting(on) { this.selecting = on; this.cv.style.touchAction = on ? 'none' : ''; if (!on) this.sel = null; this.draw(); }
  setSel(sel) { this.sel = sel; this.draw(); }
  setHead(t) { this.head = t; this.draw(); }
  zoom(dir) {
    const mid = this.view0() + this.width() / 2 / this.pps * 1000;
    this.zi = Math.max(0, Math.min(ZOOMS.length - 1, this.zi + dir)); this.pps = ZOOMS[this.zi];
    this.layout(); this.scrollTo(mid);
  }
  layout() {
    if (!this.data) return;
    const W = this.width(), dpr = devicePixelRatio || 1;
    this.space.style.width = Math.max(W, (this.data.t1 - this.data.t0) / 1000 * this.pps) + 'px';
    this.cv.style.width = W + 'px'; this.cv.style.height = this.H + 'px';
    this.cv.width = W * dpr; this.cv.height = this.H * dpr;
    this.draw();
  }
  // Puts t in the middle of the view, or at the given fraction across.
  scrollTo(t, center = true) {
    if (!this.data) return;
    const x = (t - this.data.t0) / 1000 * this.pps - (center === false ? 0 : this.width() * (center === true ? 0.5 : center));
    this.scroll.scrollLeft = Math.max(0, x); this.draw();
  }
  // Keeps the playhead in view while playing.
  follow(t) {
    const x = (t - this.view0()) / 1000 * this.pps;
    if (x < 0 || x > this.width() * 0.85) this.scrollTo(t, 0.2);
  }
  atEnd() { return this.scroll.scrollLeft + this.width() >= this.space.scrollWidth - 4; }

  draw() {
    const d = this.data; if (!d) return;
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = null; this.paint(); });
  }
  paint() {
    const d = this.data, W = this.width(), dpr = devicePixelRatio || 1, pps = this.pps, t0 = this.view0(), msPx = 1000 / pps, SPEC = this.SPEC, H = this.H;
    const g = this.cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#0d0b09'; g.fillRect(0, 0, W, H);

    // Full spectrogram tiles when given ({ms: ms per column, tiles: [{cv, c0}]}), else the 250 ms overview.
    if (d.spec) {
      g.imageSmoothingEnabled = msPx > d.spec.ms; g.imageSmoothingQuality = 'high';
      const c0 = (t0 - d.t0) / d.spec.ms, cw = W * msPx / d.spec.ms;
      for (const tile of d.spec.tiles) {
        const a = Math.max(c0, tile.c0), b = Math.min(c0 + cw, tile.c0 + tile.cv.width);
        if (b <= a) continue;
        g.drawImage(tile.cv, a - tile.c0, 0, b - a, tile.cv.height, (a - c0) / cw * W, RULER, (b - a) / cw * W, SPEC);
      }
    } else {
    // Spectrogram overview, from 250 ms slots.
    const img = g.createImageData(W, SPEC), lut = this.lut;
    for (let x = 0; x < W; x++) {
      const ta = t0 + x * msPx;
      if (ta < d.t0 || ta > d.t1) continue;
      const s0 = Math.floor((ta - d.t0) / SLOT_MS), s1 = Math.max(s0 + 1, Math.floor((ta + msPx - d.t0) / SLOT_MS));
      for (let y = 0; y < SPEC; y++) {
        const b = Math.floor((SPEC - 1 - y) / SPEC * BANDS);
        let v = 0;
        for (let s = s0; s < s1; s++) { const c = d.strips.get(Math.floor(s / CHUNK)); if (c) { const u = c[(s % CHUNK) * BANDS + b]; if (u > v) v = u; } }
        const o = (y * W + x) * 4;
        if (!v) { img.data[o] = img.data[o + 1] = img.data[o + 2] = 22; img.data[o + 3] = 255; continue; }
        const c = lut[v]; img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, RULER * dpr);
    // putImageData ignores the transform, so redraw at device scale when dpr > 1.
    if (dpr !== 1) { const tmp = new OffscreenCanvas(W, SPEC); tmp.getContext('2d').putImageData(img, 0, 0); g.fillStyle = '#0d0b09'; g.fillRect(0, RULER, W, SPEC); g.imageSmoothingEnabled = false; g.drawImage(tmp, 0, RULER); }

    }
    const X = t => (t - t0) / msPx;
    // Moments: a tint over the spectrogram plus a tick on top.
    for (const m of d.markers) {
      const a = X(m.t), b = X(m.t + m.dur * 1000);
      if (b < -2 || a > W + 2) continue;
      g.globalAlpha = d.spec ? 0.05 : 0.16; g.fillStyle = m.color; g.fillRect(a, RULER, Math.max(2, b - a), SPEC);
      g.globalAlpha = m.unsure ? 0.55 : 1; g.fillRect(a, RULER, Math.max(3, b - a), 5);
    }
    g.globalAlpha = 1;
    // Labelled stretches.
    g.fillStyle = '#16130f'; g.fillRect(0, RULER + SPEC, W, LANE);
    g.font = '600 11px Inter, system-ui, sans-serif'; g.textBaseline = 'middle';
    for (const l of d.labels) {
      const a = X(l.t0), b = X(l.t1);
      if (b < 0 || a > W) continue;
      g.fillStyle = l.color; g.globalAlpha = 0.9; g.fillRect(a, RULER + SPEC + 3, Math.max(3, b - a), LANE - 6);
      g.globalAlpha = d.spec ? 0.1 : 0.22; g.fillRect(a, RULER, Math.max(2, b - a), SPEC);
      g.globalAlpha = 1;
      if (b - a > 30) { g.fillStyle = '#14110d'; g.save(); g.beginPath(); g.rect(a, RULER + SPEC, b - a, LANE); g.clip(); g.fillText(l.name, Math.max(a, 0) + 5, RULER + SPEC + LANE / 2); g.restore(); }
    }
    // Frequency marks, as fractions of the height from the bottom.
    if (d.spec?.ticks) {
      g.font = '10px Inter, system-ui, sans-serif'; g.textBaseline = 'middle';
      for (const [f, txt] of d.spec.ticks) { const y = RULER + SPEC * (1 - f); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, y, 6, 1); g.fillStyle = 'rgba(255,255,255,.6)'; g.fillText(txt, 8, y); }
    }
    // Ruler.
    g.fillStyle = '#16130f'; g.fillRect(0, 0, W, RULER);
    const step = STEPS.find(s => s * pps >= 70) || 3600;
    g.fillStyle = '#8a8175'; g.font = '10px Inter, system-ui, sans-serif'; g.textBaseline = 'alphabetic';
    for (let s = Math.ceil(t0 / 1000 / step) * step; s * 1000 < t0 + W * msPx; s += step) {
      const x = X(s * 1000);
      g.fillRect(x, RULER - 4, 1, 4);
      g.fillText(this.fmt ? this.fmt(s * 1000, step) : new Date(s * 1000).toLocaleTimeString([], step < 60 ? { hour: '2-digit', minute: '2-digit', second: '2-digit' } : { hour: '2-digit', minute: '2-digit' }), x + 3, 11);
    }
    // Selection and playhead.
    if (this.sel) {
      const a = X(this.sel[0]), b = X(this.sel[1]);
      g.fillStyle = 'rgba(255,143,60,.18)'; g.fillRect(a, RULER, b - a, SPEC + LANE);
      g.fillStyle = '#ff8f3c'; g.fillRect(a, RULER, 1.5, SPEC + LANE); g.fillRect(b - 1.5, RULER, 1.5, SPEC + LANE);
    }
    if (this.head !== null) { const x = X(this.head); if (x >= 0 && x <= W) { g.fillStyle = '#fff'; g.fillRect(x - 0.75, 0, 1.5, H); } }
  }
}
