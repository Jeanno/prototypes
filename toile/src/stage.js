import * as THREE from 'three';
import { clamp, lerp } from './math.js?v=095b66b6ad';

export const LENSES = [24, 35, 50, 85, 135];
export const VIEWS = { front: ['Front', 0, .04], three: ['Three-quarter', .62, .08], side: ['Side', Math.PI / 2, .04], back: ['Back', Math.PI, .04], low: ['From below', .5, -.32], high: ['From above', .5, .75] };

/** Camera, pointer input and the handles that float over the drawing. */
export class Stage {
  constructor(el, view, on) {
    this.el = el; this.view = view; this.on = on; this.mode = 'look'; this.cam = { az: .5, el: .06, span: 2.3, x: 0, y: .82, z: 0, lens: 85 }; this.home = { x: 0, y: .82, z: 0, span: 2.3 }; this.dots = new Map(); this.ptr = new Map();
    this.layer = el.querySelector('#dots'); const c = this.canvas = view.canvas;
    c.addEventListener('pointerdown', e => this.down(e)); c.addEventListener('pointermove', e => this.move(e)); for (const k of ['pointerup', 'pointercancel']) c.addEventListener(k, e => this.up(e));
    // Safari on iPad zooms the page on a double tap here in spite of touch-action. Only the drawing and its dots cancel touches; they work by pointer events
    for (const t of [c, this.layer]) t.addEventListener('touchstart', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    c.addEventListener('contextmenu', e => e.preventDefault()); c.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(clamp(e.deltaY, -120, 120) * (e.ctrlKey ? .008 : .0016))); }, { passive: false });
    this.apply();
  }

  zoom(k) { this.follow = false; this.cam.span = clamp(this.cam.span * k, .18, 5); this.fly = null; this.apply(); this.on.camera(); }
  apply() {
    const { az, el, span, x, y, z, lens } = this.cam, k = this.view.cam, f = 2 * Math.atan(12 / lens); // span: metres of doll seen from top to bottom, whatever the lens
    const wide = Math.min(1, (k.aspect || 1) / .52), d = span / wide / 2 / Math.tan(f / 2); k.fov = f * 180 / Math.PI; k.near = Math.max(.05, d - 3); k.far = d + 4; k.updateProjectionMatrix();
    k.position.set(x + Math.sin(az) * Math.cos(el) * d, Math.max(.02, y + Math.sin(el) * d), z + Math.cos(az) * Math.cos(el) * d); k.lookAt(x, y, z); k.updateMatrixWorld(); this.view.touch(true); this.moved = true;
  }
  look(name) { const [, az, el] = VIEWS[name], c = this.cam, a = az + Math.round((c.az - az) / (2 * Math.PI)) * 2 * Math.PI; this.fly = { t: 0, from: { ...c }, to: { ...c, ...this.home, az: a, el, span: Math.max(c.span, this.home.span) } }; }
  /** Share of the height that the buttons along the bottom cover, in the middle where the doll stands. */
  covered() { const r = this.el.getBoundingClientRect(), f = this.el.querySelector('footer')?.getBoundingClientRect(), x = r.left + r.width / 2; return f && r.height && f.left < x && f.right > x ? clamp((r.bottom - f.top) / r.height, 0, .4) : 0; }
  /** The view of want that keeps it clear of those buttons. room: shares of want's height that are empty under and over the subject. */
  clear(want, [low, high] = [.04, 0]) { const b = this.covered(); if (b <= low) return want; const span = want.span * (1 - low - high) / (1 - b); return { ...want, span: Math.max(want.span, span), y: want.y + want.span * (low - .5) - Math.max(want.span, span) * (b - .5) }; }
  /** Flies to a new subject: {x, y, z, span}. The viewing angle stays unless turn gives one. */
  frame(want, turn = {}, room) { this.want = want; this.room = room; const home = this.home = this.clear(want, room); this.follow = true; const c = this.cam; if (turn.az !== undefined) turn.az += Math.round((c.az - turn.az) / (2 * Math.PI)) * 2 * Math.PI; this.fly = { t: 0, from: { ...c }, to: { ...c, ...home, ...turn } }; }
  /** The drawing has changed size, so the buttons cover another share of it. */
  refit() { if (this.follow) Object.assign(this.fly ? this.fly.to : this.cam, this.home = this.clear(this.want, this.room)); }
  land() { if (this.fly) { Object.assign(this.cam, this.fly.to); this.fly = null; this.apply(); } }
  /** Advances a camera move. True while one is running. */
  tick() { const f = this.fly; if (!f) return false; f.t = Math.min(1, f.t + (matchMedia('(prefers-reduced-motion:reduce)').matches ? 1 : .055)); const k = 1 - (1 - f.t) ** 3; for (const n of ['az', 'el', 'span', 'x', 'y', 'z']) this.cam[n] = lerp(f.from[n], f.to[n], k); this.apply(); if (f.t >= 1) { this.fly = null; this.on.camera(); } return true; }

  at(e) { const r = this.canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2]; }
  /** Where the pointer's ray meets the plane through p that faces the camera. */
  drag(e, p) { const [x, y] = this.at(e), ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(x, y), this.view.cam); const n = this.view.cam.getWorldDirection(new THREE.Vector3()), t = ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, new THREE.Vector3(...p)), new THREE.Vector3()); return t ? t.toArray() : p; }

  down(e) {
    if (this.mode === 'look' || e.button > 0 || e.shiftKey) this.follow = false; // the camera is the user's from here on
    this.canvas.setPointerCapture(e.pointerId); this.ptr.set(e.pointerId, [e.clientX, e.clientY]); this.fly = null;
    if (this.ptr.size === 1 && e.button === 0 && this.mode === 'pull') { const h = this.view.pick(...this.at(e)); if (h && h.i >= 0) { this.pulling = { id: this.on.grab(h.i, h.p.toArray()), p: h.p.toArray(), pid: e.pointerId }; return; } }
    if (this.ptr.size > 1 && this.pulling) { this.on.drop(this.pulling.id); this.pulling = null; }
    this.start = [e.clientX, e.clientY]; this.pan = e.button > 0 || e.shiftKey;
  }
  move(e) {
    const o = this.ptr.get(e.pointerId); if (!o) return; const dx = e.clientX - o[0], dy = e.clientY - o[1], c = this.cam;
    if (this.pulling?.pid === e.pointerId) { this.pulling.far = (this.pulling.far || 0) + Math.hypot(dx, dy); this.ptr.set(e.pointerId, [e.clientX, e.clientY]); this.on.pull(this.pulling.id, this.drag(e, this.pulling.p)); return; }
    const all = [...this.ptr.values()], old = all.map(p => p.slice()); this.ptr.set(e.pointerId, [e.clientX, e.clientY]); const H = this.canvas.clientHeight;
    if (this.ptr.size > 1) {
      const now = [...this.ptr.values()], gap = p => Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) || 1, mid = p => [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2], a = mid(old), b = mid(now);
      c.span = clamp(c.span * gap(old) / gap(now), .18, 5); this.slide(b[0] - a[0], b[1] - a[1], H);
    } else if (this.pan) this.slide(dx, dy, H);
    else { c.az -= dx * .0075; c.el = clamp(c.el + dy * .006, -.6, 1.45); }
    this.apply();
  }
  slide(dx, dy, H) { const c = this.cam, k = c.span / H, m = this.view.cam.matrixWorld.elements; for (const [n, i] of [['x', 0], ['y', 1], ['z', 2]]) c[n] = clamp(c[n] - m[i] * dx * k + m[4 + i] * dy * k, -1.5, 2.4); }
  up(e) {
    if (!this.ptr.delete(e.pointerId)) return; if (this.pulling?.pid === e.pointerId) { this.on.held(this.pulling.id); this.pulling = null; return; } if (!this.ptr.size) this.on.camera();
  }

  /** list: [{id, p, kind, label, sel}]. Keeps one button per handle and follows them on screen. */
  handles(list) {
    const seen = new Set(), W = this.canvas.clientWidth, H = this.canvas.clientHeight, v = new THREE.Vector3();
    for (const h of list) {
      seen.add(h.id); let b = this.dots.get(h.id);
      if (!b) { b = document.createElement('button'); b.className = 'dot ' + h.kind; b.type = 'button'; this.layer.append(b); this.dots.set(h.id, b); this.wire(b, h.id); }
      if (b.title !== h.label) { b.title = h.label; b.setAttribute('aria-label', h.label); } b.p = h.p; b.classList.toggle('sel', !!h.sel); v.set(...h.p).project(this.view.cam); b.style.transform = `translate(${((v.x + 1) / 2 * W).toFixed(1)}px,${((1 - v.y) / 2 * H).toFixed(1)}px)`; b.hidden = Math.abs(v.x) > 1.02 || Math.abs(v.y) > 1.02;
    }
    for (const [id, b] of this.dots) if (!seen.has(id)) { b.remove(); this.dots.delete(id); }
  }
  /** The handle whose middle is nearest the pointer: on a small screen their touch areas overlap. */
  nearest(e) { let best, d = Infinity; for (const [id, b] of this.dots) { if (b.hidden) continue; const r = b.getBoundingClientRect(), q = Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2); if (q < d) { d = q; best = [id, b]; } } return best; }
  wire(b, own) {
    let on = null, id = own, slop = 4; b.addEventListener('pointerdown', e => { e.preventDefault(); if (on) return; let to; [id, to] = this.nearest(e); slop = e.pointerType === 'touch' ? 8 : 4; b.setPointerCapture(e.pointerId); to.focus({ preventScroll: true }); const q = this.drag(e, to.p); on = { pid: e.pointerId, p: to.p.slice(), off: to.p.map((x, k) => x - q[k]), far: 0, x: e.clientX, y: e.clientY }; this.on.handle('down', id, on.p); });
    b.addEventListener('pointermove', e => { if (on?.pid !== e.pointerId) return; on.far = Math.max(on.far, Math.hypot(e.clientX - on.x, e.clientY - on.y)); if (on.far < slop) return; const q = this.drag(e, on.p); this.on.handle('move', id, q.map((x, k) => x + on.off[k])); });
    for (const k of ['pointerup', 'pointercancel']) b.addEventListener(k, e => { if (on?.pid !== e.pointerId) return; const tap = on.far < slop; on = null; this.on.handle(tap ? 'tap' : 'up', id); });
    b.addEventListener('keydown', e => { const s = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (s) { e.preventDefault(); const m = this.view.cam.matrixWorld.elements, d = .02; this.on.handle('down', own, b.p); this.on.handle('move', own, b.p.map((x, k) => x + (m[k] * s[0] + m[4 + k] * s[1]) * d)); this.on.handle('up', own); } else if (e.key === 'Delete' || e.key === 'Backspace' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.on.handle('tap', own); } });
  }
}
