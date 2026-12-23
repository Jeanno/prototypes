// Menu: choose who you play and what they wear. The portrait uses the game's own renderer and character code, drawn over the city view.
import * as THREE from 'three';
import * as People from './chars.js';

export const LIST = People.SURVIVORS || ['Sam', 'Robin', 'Alex', 'Kit'].map(name => ({ name, note: '' })), DYE = [People.TOPS || [], People.BOTTOMS || []];
export const lookOf = a => People.survivorLook ? People.survivorLook(...a) : People.mateLook(a[0]);
const num = (x, n) => Number.isInteger(x) && x >= 0 && x < n ? x : 0;
export const okPick = a => Array.isArray(a) ? [num(a[0], LIST.length), num(a[1], DYE[0].length || 1), num(a[2], DYE[1].length || 1)] : [0, 0, 0]; // may come from another player
const KEY = 'lastblock_who', $ = i => document.getElementById(i);
let saved = null; try { saved = JSON.parse(localStorage[KEY] || 'null'); } catch { /* a fresh pick instead */ }
export const mine = { pick: saved ? okPick(saved) : [Math.floor(Math.random() * LIST.length), 0, 0] };

const vert = 'uniform vec4 r; varying vec2 u; void main(){ u = uv; gl_Position = vec4(mix(r.xy, r.zw, uv), 0., 1.); }';
const frag = 'uniform sampler2D t; varying vec2 u; vec3 aces(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); } void main(){ vec4 c = texture2D(t, u); if (c.a < .003) discard; gl_FragColor = vec4(pow(aces(c.rgb / c.a), vec3(1. / 2.2)), c.a); }';

export class Picker {
  constructor(renderer, world, at, changed) {
    this.r = renderer; this.world = world; this.changed = changed; this.at = at; this.box = $('stage'); this.spin = 0; this.turn = 0; this.t = 0;
    const s = this.s = new THREE.Scene(); this.chars = new People.Characters(s); this.cam = new THREE.PerspectiveCamera(23, 1, 0.5, 30);
    const key = new THREE.DirectionalLight(0xffdcb4, 3.4), rim = new THREE.DirectionalLight(0x9cc4ff, 4.2), side = new THREE.DirectionalLight(0xff9a50, 1.1); key.position.set(at.x + 2.6, 4.2, at.z + 3.6); rim.position.set(at.x - 2.8, 3.4, at.z - 3.4); side.position.set(at.x - 4, 1.4, at.z + 1.2);
    for (const l of [key, rim, side]) { l.target.position.set(at.x, 1, at.z); s.add(l, l.target); } key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -1.3, right: 1.3, top: 1.5, bottom: -1.3, near: 1, far: 12 }); key.shadow.normalBias = 0.02; key.shadow.radius = 3; s.add(new THREE.HemisphereLight(0xb4c4d8, 0x3a2e24, 0.9));
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d'), f = g.createRadialGradient(64, 64, 4, 64, 64, 64); f.addColorStop(0, '#000d'); f.addColorStop(0.45, '#0008'); f.addColorStop(1, '#0000'); g.fillStyle = f; g.fillRect(0, 0, 128, 128);
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false })); pad.position.set(at.x, 0.004, at.z); s.add(pad);
    this.rt = new THREE.WebGLRenderTarget(4, 4, { samples: 4, type: THREE.HalfFloatType }); this.m = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, transparent: true, depthTest: false, depthWrite: false, uniforms: { t: { value: this.rt.texture }, r: { value: new THREE.Vector4() } } });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.m); q.frustumCulled = false; this.q = new THREE.Scene(); this.q.add(q); this.c = new THREE.Camera();
    this.e = { id: 'portrait', player: true, x: at.x, y: 0, z: at.z, level: 0, yaw: 0, mx: 0, mz: 1, vis: 0, phase: 0, scale: 1, hp: 100, crouch: 0, deadT: 0, fall: 1, flash: 0, reload: 0, sw: 0, atk: 0, draw: 0, thr: 0, use: 0, shove: 0, recoil: 0, down: 0, dodge: 0, gear: {} };
    let x0 = null; this.box.onpointerdown = e => { x0 = e.clientX; this.box.setPointerCapture(e.pointerId); }; this.box.onpointermove = e => { if (x0 === null) return; this.turn += (e.clientX - x0) * 0.011; x0 = e.clientX; this.held = true; }; this.box.onpointerup = this.box.onpointercancel = () => { x0 = null; };
    $('prev').onclick = () => this.step(-1); $('next').onclick = () => this.step(1);
    DYE.forEach((l, k) => { const box = $('dye' + k); box.parentElement.hidden = !l.length; l.forEach((c, i) => { const b = document.createElement('button'); b.type = 'button'; b.title = c.name; b.setAttribute('aria-label', c.name); if (i) b.style.background = typeof c.hex === 'number' ? '#' + c.hex.toString(16).padStart(6, '0') : c.hex; else b.textContent = 'Own'; b.onclick = () => { mine.pick[k + 1] = i; this.show(); }; box.append(b); }); });
    this.show(true);
  }
  step(d) { const n = LIST.length; mine.pick = [(mine.pick[0] + d + n) % n, 0, 0]; this.spin = d * 1.5; this.show(); }
  show(first) {
    const [w, ...dye] = mine.pick; $('whon').textContent = LIST[w].name; $('whot').textContent = LIST[w].note || ''; $('whoi').textContent = `${w + 1} of ${LIST.length}`; dye.forEach((v, k) => [...$('dye' + k).children].forEach((b, i) => b.setAttribute('aria-pressed', i === v)));
    this.e.look = lookOf(mine.pick); if (People.SURVIVORS) for (const d of [1, -1]) People.survivorLook(w + d); /* the next ones start to load */ if (!first) { localStorage[KEY] = JSON.stringify(mine.pick); this.changed(); }
  }
  get on() { return this.box.offsetWidth > 0; } // hidden on narrow windows
  render(dt, time) {
    if (!this.on) return; const r = this.r, b = this.box.getBoundingClientRect(), k = Math.min(2, devicePixelRatio), w = Math.round(b.width * k), h = Math.round(b.height * k); if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    this.t += dt; this.spin *= Math.exp(-dt * 6); const e = this.e; e.yaw = 0.32 + this.turn + this.spin + (this.held ? 0 : Math.sin(this.t * 0.4) * 0.22); this.s.environment = this.world.environment; this.s.environmentIntensity = 0.55;
    const c = this.cam; c.aspect = w / h; c.position.set(this.at.x, 1.3, this.at.z + 5.7); c.lookAt(this.at.x, 0.84, this.at.z); c.updateProjectionMatrix(); this.chars.begin(); this.chars.draw(e, time); this.chars.end();
    const auto = r.autoClear, col = r.getClearColor(new THREE.Color()), a = r.getClearAlpha(); r.setClearColor(0, 0); r.setRenderTarget(this.rt); r.autoClear = true; r.render(this.s, c); r.setRenderTarget(null); r.autoClear = false;
    this.m.uniforms.r.value.set(b.left / innerWidth * 2 - 1, 1 - b.bottom / innerHeight * 2, b.right / innerWidth * 2 - 1, 1 - b.top / innerHeight * 2); r.render(this.q, this.c); r.autoClear = auto; r.setClearColor(col, a);
  }
}
