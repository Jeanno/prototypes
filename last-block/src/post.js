// HDR pipeline: MSAA scene -> half-res occlusion from depth -> half-res reflections on wet ground -> bloom chain -> haze and grade.
import * as THREE from 'three';
import { roofs } from './groundmat.js'; import { cut } from './cut.js';
const VS = 'varying vec2 uv_; void main(){ uv_ = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const mk = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 uv_;\n' + fs, uniforms: u, depthTest: false, depthWrite: false });
const U = value => ({ value }), VIEW = 'uniform sampler2D d; uniform mat4 ip; vec3 P(vec2 u){ vec4 p = ip * vec4(vec3(u, texture2D(d, u).r) * 2. - 1., 1.); return p.xyz / p.w; }\n';
// The sky and skyline as seen by reflections and soft light: sunset on one side at dusk, city glow and lit windows at night. Redrawn while dusk falls.
export class Sky {
  constructor(r, scene) {
    this.scene = scene; this.gen = new THREE.PMREMGenerator(r); this.k = -1; this.s = new THREE.Scene();
    this.m = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { k: U(0) }, vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec3 p; uniform float k; float h(vec2 a){ return fract(sin(dot(a, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){ vec3 d = normalize(p); float y = d.y, az = atan(d.x, d.z) / 6.28318 + .5, sun = smoothstep(-.35, 1., dot(normalize(d.xz + 1e-4), vec2(.598, -.801)));
        vec3 day = mix(mix(vec3(.34, .33, .37), vec3(1.25, .66, .34), sun), vec3(.24, .28, .38), smoothstep(0., .6, y)), ngt = mix(mix(vec3(.105, .1, .12), vec3(.21, .13, .085), .5 + .5 * sin(az * 12.566 + 1.)), vec3(.045, .066, .115), smoothstep(0., .5, y)), c = mix(day, ngt, k);
        vec2 g = vec2(az * 48., y * 26.); float id = floor(g.x), top = .06 + .3 * h(vec2(id, 3.)); vec2 w = vec2(g.x * 5., g.y), f = fract(w); float win = step(.2, f.x) * step(f.x, .8) * step(.25, f.y) * step(f.y, .8) * step(.62, h(floor(w) + 11.)), neon = step(.8, h(vec2(id, 17.))) * step(.3, fract(g.x)) * step(fract(g.x), .62) * step(y, top * .7);
        vec3 b = mix(mix(vec3(.1, .092, .096), vec3(.2, .13, .1), sun), vec3(.022, .024, .034), k) + win * mix(vec3(.4, .27, .13), vec3(1.5, .95, .48), k) * (h(floor(w)) * .8 + .2) + neon * mix(.4, 2.2, k) * (h(vec2(id, 5.)) < .5 ? vec3(1., .16, .3) : vec3(.12, .75, 1.));
        c = mix(c, b, step(y, top)); c = mix(mix(vec3(.13, .11, .098), vec3(.055, .046, .044), k), c, smoothstep(-.03, .01, y)); gl_FragColor = vec4(c, 1.); }` });
    this.s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 20), this.m)); this.set(0); this.keep = this.rt;
  }
  set(k) { if (Math.abs(k - this.k) < (k === 0 || k === 1 ? 1e-4 : 0.07)) return; this.k = this.m.uniforms.k.value = k; const o = this.rt; this.rt = this.gen.fromScene(this.s, 0.012); this.scene.environment = this.rt.texture; if (o && o !== this.keep) o.dispose(); }
}
export class Post {
  constructor(r) {
    this.r = r; this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.s = new THREE.Scene(); this.s.add(this.q); this.c = new THREE.Camera();
    const o = { type: THREE.HalfFloatType, depthBuffer: false };
    this.scene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.ao = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }); this.wet = new THREE.WebGLRenderTarget(4, 4, o); this.down = []; this.up = []; for (let i = 0; i < 6; i++) { this.down.push(new THREE.WebGLRenderTarget(4, 4, o)); this.up.push(new THREE.WebGLRenderTarget(4, 4, o)); }
    // two rings: a tight one for contact, a wide one for corners and under things
    this.mAO = mk(VIEW + `uniform vec2 res; uniform float pj;
      void main(){ vec3 p = P(uv_); vec2 e = 1. / res; vec3 a = P(uv_ + vec2(e.x, 0.)) - p, a2 = p - P(uv_ - vec2(e.x, 0.)), b = P(uv_ + vec2(0., e.y)) - p, b2 = p - P(uv_ - vec2(0., e.y));
        vec3 n = normalize(cross(abs(a.z) < abs(a2.z) ? a : a2, abs(b.z) < abs(b2.z) ? b : b2)); float o = 0., ph = fract(52.9829189 * fract(dot(mod(gl_FragCoord.xy, 4.) + .5, vec2(.7548, .5698)))) * 6.283;
        for (int i = 0; i < 16; i++) { bool near = i < 7; float R = near ? .45 : 1.7, k = near ? (float(i) + .5) / 7. : (float(i) - 6.5) / 9., an = ph + float(i) * 2.4; vec3 v = P(uv_ + vec2(cos(an), sin(an) * res.x / res.y) * k * R * pj / -p.z) - p; float vv = dot(v, v), l = sqrt(vv) + .001; o += max(0., dot(v, n) / l - .12) * max(0., 1. - vv / (R * R * 1.8)) * (near ? .1 : .115); }
        gl_FragColor = vec4(vec3(clamp(1. - o * 1.5, 0., 1.)), 1.); }`, { d: U(null), ip: U(null), res: U(new THREE.Vector2()), pj: U(1) });
    // Mirror image of the street, traced through the depth buffer, wherever the ground wrote alpha below 1. Rain rings shake it.
    this.mW = mk(VIEW + `uniform sampler2D t, roof; uniform mat4 pm, cw, vm; uniform float time, night; uniform vec3 sky;
      float h(vec2 a){ return fract(sin(dot(a, vec2(12.9898, 78.233))) * 43758.5453); }
      float vn(vec2 a){ vec2 i = floor(a), f = fract(a); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
      vec2 ring(vec2 w, float s){ vec2 g = floor(w * s), f = fract(w * s) - .5; float r = h(g), k = fract(time * (.8 + r) + r * 7.); vec2 c = f - (vec2(h(g + 3.), h(g + 9.)) - .5) * .5; float l = length(c); return c / (l + .001) * sin((l - k * .5) * 60.) * smoothstep(.09, 0., abs(l - k * .5)) * (1. - k); }
      void main(){ float w = 1. - texture2D(t, uv_).a, z0 = texture2D(d, uv_).r; gl_FragColor = vec4(0.); if (w < .015 || z0 > .99999) return;
        vec3 p = P(uv_), v = normalize(p), wp = (cw * vec4(p, 1.)).xyz; if (wp.y > .2) return; float pool = smoothstep(.25, .5, w), j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), j2 = fract(j * 57.31);
        vec2 b = (ring(wp.xz, 2.1) + ring(wp.xz + 5.3, 3.3)) * .05 * pool + vec2(sin(wp.x * 3. + time * 1.3), cos(wp.z * 3.4 - time * 1.1)) * .004 + (vec2(j, j2) - .5) * mix(.16, .006, pool);
        vec3 r = reflect(v, normalize(mat3(vm) * vec3(b.x, 1., b.y))); float s = .12 + .1 * j, last = 0., a = 0.; vec2 at = uv_;
        for (int i = 0; i < 30; i++) { vec3 q = p + r * s; vec4 c = pm * vec4(q, 1.); vec2 u = c.xy / c.w * .5 + .5; if (u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) break; float dz = P(u).z - q.z; if (dz > 0. && dz < .5 + s * .35) { float lo = last, hi = s, gap = dz; vec2 hit = u; for (int k = 0; k < 5; k++) { float m = (lo + hi) * .5; vec3 e = p + r * m; vec4 f = pm * vec4(e, 1.); vec2 g = f.xy / f.w * .5 + .5; float zz = P(g).z - e.z; if (zz > 0.) { hi = m; hit = g; gap = zz; } else lo = m; }
            if (gap < .15 + s * .04) { at = hit; vec2 e2 = min(at, 1. - at); a = smoothstep(0., .06, min(e2.x, e2.y)); break; } /* else it passed behind something thin, like a lamp */ } last = s; s = s * 1.19 + .02; }
        // where nothing was hit: low cloud, and the dark walls above the picture, found by walking over the map of roof heights
        vec3 wr = mat3(cw) * r; vec2 cl = (wp.xz + wr.xz / max(wr.y, .3) * 90.) / 38. + time * .006; float cd = vn(cl) * .55 + vn(cl * mat2(1.8, 1.4, -1.4, 1.8) + 4.) * .3 + vn(cl * 5.3) * .15;
        vec3 c = sky * mix(.16, .62, smoothstep(.25, .75, cd)) * (1. + .8 * night);
        if (a < .99 && w > .2) { vec2 dr = normalize(wr.xz + 1e-5), ce = floor(wp.xz), st = sign(dr), dd = 1. / max(abs(dr), 1e-4), sd = (st * (ce - wp.xz) + st * .5 + .5) * dd; float up = wr.y / max(length(wr.xz), .05), l = 0.;
          for (int i = 0; i < 48; i++) { bool xs = sd.x < sd.y; if (xs) { l = sd.x; sd.x += dd.x; ce.x += st.x; } else { l = sd.y; sd.y += dd.y; ce.y += st.y; } float y = l * up; if (y > 52.) break;
            if (texelFetch(roof, clamp(ivec2(ce), ivec2(0), textureSize(roof, 0) - 1), 0).r * 255. > y) { float id = xs ? ce.x : ce.y + 91.; vec2 g = vec2((xs ? wp.z + dr.y * l : wp.x + dr.x * l) / 1.6, y / 3.2), f = abs(fract(g) - vec2(.5, .58)); float win = (1. - smoothstep(.28, .36, f.x)) * (1. - smoothstep(.18, .26, f.y)), q = h(floor(g) + id); // floors with windows, some of them lit
              c = sky * (.3 + .25 * night + .012 * y) * mix(1.2, .5, win) + vec3(.034, .022, .012) * night * smoothstep(9., 2., y) + win * step(.77, q) * smoothstep(.02, .06, f.x) * mix(vec3(.95, .56, .25), vec3(.45, .6, .7), step(.95, q)) * mix(.08, .42, night) * (.25 + .75 * fract(q * 37.)); break; } } }
        vec3 hc = min(texture2D(t, at).rgb, vec3(mix(1.8, 7., pool))); if (!(texture2D(t, at).g < 1e4)) hc = vec3(0.); c = mix(c, hc, a); gl_FragColor = vec4(c * w, w); }`, { d: U(null), ip: U(null), t: U(null), pm: U(null), cw: U(null), vm: U(null), time: U(0), night: U(0), roof: roofs, sky: U(new THREE.Vector3()) });
    this.mD = mk(`uniform sampler2D t; uniform vec2 e; uniform float first; vec3 S(float x, float y){ vec3 c = texture2D(t, uv_ + vec2(x, y) * e).rgb; if (first > .5) { if (!(c.r + c.g + c.b < 1e4)) c = vec3(0.); /* a broken pixel must not light up the street */ c = min(c, vec3(30.)); float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.75, 1.7, l); c /= 1. + l * .06; } return c; }
      void main(){ vec3 c = S(0., 0.) * .2 + (S(-1., -1.) + S(1., -1.) + S(-1., 1.) + S(1., 1.)) * .125 + (S(-2., 0.) + S(2., 0.) + S(0., 2.) + S(0., -2.)) * .075; gl_FragColor = vec4(c, 1.); }`, { t: U(null), e: U(new THREE.Vector2()), first: U(0) });
    this.mU = mk(`uniform sampler2D t, b; uniform vec2 e; void main(){ vec3 c = texture2D(t, uv_).rgb * .25; c += (texture2D(t, uv_ + vec2(e.x, 0.)).rgb + texture2D(t, uv_ - vec2(e.x, 0.)).rgb + texture2D(t, uv_ + vec2(0., e.y)).rgb + texture2D(t, uv_ - vec2(0., e.y)).rgb) * .125; c += (texture2D(t, uv_ + e).rgb + texture2D(t, uv_ - e).rgb + texture2D(t, uv_ + vec2(e.x, -e.y)).rgb + texture2D(t, uv_ + vec2(-e.x, e.y)).rgb) * .0625; gl_FragColor = vec4(texture2D(b, uv_).rgb + c * .85, 1.); }`, { t: U(null), b: U(null), e: U(new THREE.Vector2()) });
    this.mF = mk(VIEW + `uniform sampler2D t, ao, bl, wide, mir; uniform mat4 cw; uniform vec2 aoe; uniform vec3 sky, uP; uniform float time, hurt, night, expo, low;
      float h(vec2 a){ return fract(sin(dot(a, vec2(12.9898, 78.233))) * 43758.5453); } float vn(vec2 a){ vec2 i = floor(a), f = fract(a); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
      vec3 aces(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
      void main(){ vec2 q = uv_ - .5; float r2 = dot(q, q); vec2 ca = q * r2 * (.003 + hurt * .03); vec4 c0 = texture2D(t, uv_); vec3 c = vec3(texture2D(t, uv_ + ca).r, c0.g, texture2D(t, uv_ - ca).b);
        float a = 0., mk = 0.; vec4 m = vec4(0.); for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { vec2 o = uv_ + (vec2(x, y) - 1.5) * aoe; a += texture2D(ao, o).r; vec4 e = texture2D(mir, o); float k = 1. / (1. + 3. * max(e.r, max(e.g, e.b))); m += e * k; mk += k; } a /= 16.; m /= mk; /* a few bright samples must not speckle */ float l = dot(c, vec3(.3, .6, .1)); c *= mix(a, 1., smoothstep(.8, 3., l));
        if (m.a > .003) { float w = clamp(1. - c0.a, 0., 1.); c = c * (1. - .4 * w) + m.rgb / m.a * mix(.55, 1., a) * w; }
        float dz = texture2D(d, uv_).r; vec3 p = P(uv_), wp = (cw * vec4(p, 1.)).xyz; float far = length(p), haze = (1. - exp(-far * mix(.0035, .007, night))) * exp(-max(wp.y, 0.) * .16) * (.4 + 1. * vn(wp.xz * .09 + time * .05) * vn(wp.xz * .23 - time * .07)); vec3 glow = texture2D(wide, uv_).rgb;
        c = mix(c, sky * 1.15 + glow * .16, dz > .99999 ? 0. : clamp(haze, 0., .6)); c += texture2D(bl, uv_).rgb * .12; c *= expo; vec3 me = wp - uP; c *= 1. + night * (.9 + 1.3 * exp(-dot(me, me) / 70.)) * exp(-50. * dot(c, vec3(.3, .6, .1))); /* eyes get used to the dark, most of all close by */ c = aces(c); float g = dot(c, vec3(.299, .587, .114));
        c = mix(c, c * mix(vec3(1.04, .985, .92), vec3(.91, 1., 1.08), night), 1. - smoothstep(0., .6, g)); c = mix(vec3(g), c, .94 - low * .5); c = mix(c, c * c * (3. - 2. * c), .26);
        c *= 1. - smoothstep(.18, .66, r2) * .6; c = mix(c, vec3(.45, .01, .01) * (.3 + g), smoothstep(.1, .5, r2) * clamp(hurt + low * .5, 0., 1.));
        c = pow(max(c, 0.), vec3(1. / 2.2)); c += (fract(sin(dot(gl_FragCoord.xy + fract(time) * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5) * .022; gl_FragColor = vec4(c, 1.); }`, { d: U(null), ip: U(null), cw: U(null), t: U(null), ao: U(null), mir: U(null), wide: U(null), bl: U(null), sky: U(new THREE.Vector3()), aoe: U(new THREE.Vector2()), time: U(0), hurt: U(0), night: U(0), expo: U(1), low: U(0), uP: cut.uP });
  }
  size(w, h) { this.w = w; this.h = h; this.scene.setSize(w, h); this.ao.setSize(w >> 1, h >> 1); this.wet.setSize(w >> 1, h >> 1); for (let i = 0; i < 6; i++) { const a = Math.max(2, w >> (i + 1)), b = Math.max(2, h >> (i + 1)); this.down[i].setSize(a, b); this.up[i].setSize(a, b); } }
  pass(m, t) { this.q.material = m; this.r.setRenderTarget(t); this.r.render(this.s, this.c); }
  render(scene, cam, u) {
    const r = this.r; r.setRenderTarget(this.scene); r.render(scene, cam); r.shadowMap.autoUpdate = false;
    let m = this.mAO.uniforms; m.d.value = this.scene.depthTexture; m.ip.value = cam.projectionMatrixInverse; m.res.value.set(this.w >> 1, this.h >> 1); m.pj.value = cam.projectionMatrix.elements[0] * 0.5; this.pass(this.mAO, this.ao);
    const f = scene.fog.color, k = 1.2; m = this.mW.uniforms; m.night.value = u.night; m.d.value = this.scene.depthTexture; m.ip.value = cam.projectionMatrixInverse; m.pm.value = cam.projectionMatrix; m.cw.value = cam.matrixWorld; m.vm.value = cam.matrixWorldInverse; m.t.value = this.scene.texture; m.time.value = u.time; const gl = u.night * 0.05; m.sky.value.set(f.r * k + gl, f.g * k + gl, f.b * k + gl * 1.22); this.pass(this.mW, this.wet); // low cloud lit by the city at night
    let src = this.scene, sw = this.w, sh = this.h; for (let i = 0; i < 6; i++) { m = this.mD.uniforms; m.t.value = src.texture; m.e.value.set(1 / sw, 1 / sh); m.first.value = i ? 0 : 1; this.pass(this.mD, this.down[i]); src = this.down[i]; sw = src.width; sh = src.height; }
    let p = this.down[5]; for (let i = 4; i >= 0; i--) { m = this.mU.uniforms; m.t.value = p.texture; m.b.value = this.down[i].texture; m.e.value.set(1 / p.width, 1 / p.height); this.pass(this.mU, this.up[i]); p = this.up[i]; }
    m = this.mF.uniforms; m.d.value = this.scene.depthTexture; m.ip.value = cam.projectionMatrixInverse; m.cw.value = cam.matrixWorld; m.t.value = this.scene.texture; m.ao.value = this.ao.texture; m.mir.value = this.wet.texture; m.wide.value = this.up[3].texture; m.bl.value = p.texture; m.sky.value.set(f.r, f.g, f.b); m.aoe.value.set(1 / this.ao.width, 1 / this.ao.height); for (const n in u) if (m[n]) m[n].value = u[n]; this.pass(this.mF, null); r.shadowMap.autoUpdate = true;
  }
}
