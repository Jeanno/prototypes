/**
 * Plays simulated frames on the screen's own clock. The solver makes up to 60 frames a second, at uneven moments; the
 * screen refreshes at its own rate. Each refresh shows a blend of the two frames around the current moment, about one
 * frame behind the newest, so motion is even on any screen. A solver that cannot keep up looks slow, not jerky.
 */
export class Playback {
  /** back(frame): the buffer is no longer needed. */
  constructor(back) { this.back = back; this.queue = []; this.a = this.b = null; this.u = 1; this.mix = null; }
  /** The newest frame, shown or not. */
  get newest() { return this.queue.at(-1)?.m || this.b; }
  /** More to show than what is on screen. */
  get due() { return this.queue.length > 0 || this.u < 1; }

  push(m, lay) {
    this.queue.push({ m, lay });
  }

  /** Moves on by dt milliseconds. Returns what to draw, or null when the picture stays as it is; lay is set when the cloth itself is new. */
  next(dt) {
    if (!this.due) return null; let lay = null;
    // a doll that has just changed shape is shown at once: there is no motion to keep even, only a slider to keep up with
    if (this.b && this.newest.anew && !this.queue.some(q => q.lay)) { for (const m of [this.a, this.b, ...this.queue.slice(0, -1).map(q => q.m)]) if (m && m !== this.newest) this.back(m); this.b = this.newest; this.b.anew = false; this.a = null; this.queue = []; this.u = 1; return { ...this.b, lay }; }
    // as fast as the solver can go, by its own count: measuring arrivals would slow down with a solver that waits for the screen
    const n = this.queue.length; if (this.b) this.u += Math.min(dt, 100) / (Math.max(1000 / 60, this.newest.cost * 1.04) * (this.newest.span || 1)) * (n > 2 ? 1.2 : n > 1 ? 1.04 : n ? 1 : .96); // keeps about one frame in hand
    while (this.queue.length && (!this.b || this.u >= 1)) {
      const q = this.queue.shift(); if (this.a) this.back(this.a); this.a = this.b; this.b = q.m; this.u = this.a ? this.u - 1 : 1;
      if (q.lay || this.a?.f.length !== q.m.f.length) { if (this.a) this.back(this.a); this.a = null; this.u = 1; if (q.lay) { lay = q.lay; break; } }
    }
    if (this.u > 1 || !this.a) this.u = 1; const { a, b, u } = this; if (u === 1) return { ...b, lay };
    if (this.mix?.length !== b.f.length) this.mix = new Float32Array(b.f.length); const f = this.mix, A = a.f, B = b.f; for (let i = 0; i < f.length; i++) f[i] = A[i] + (B[i] - A[i]) * u;
    const lerp = (p, q) => p && q && p.length === q.length ? q.map((x, i) => p[i] + (x - p[i]) * u) : q;
    return { ...b, f, lay, feet: b.feet && a.feet ? b.feet.map((s, i) => ({ M: lerp(a.feet[i].M, s.M), b: a.feet[i].b + (s.b - a.feet[i].b) * u })) : b.feet, head: lerp(a.head, b.head) };
  }
}
