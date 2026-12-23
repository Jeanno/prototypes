// Survivors hidden behind something show as an outline. Their bodies are drawn once more into a mask that compares them with the
// depth of the finished picture; the edge of the hidden part is then laid over the screen.
import * as THREE from 'three';

const NEAR = 0.35; // metres something has to be in front of a body before it counts as hiding it, so own gear does not
export class Ghost {
  constructor(r) {
    this.r = r; this.t = new THREE.WebGLRenderTarget(4, 4, { type: THREE.UnsignedByteType }); this.s = new THREE.Scene(); this.s.matrixWorldAutoUpdate = false; this.of = new Map(); this.v = new THREE.Vector3(); this.b = new THREE.Vector4();
    this.m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { d: { value: null }, res: { value: new THREE.Vector2() }, nf: { value: new THREE.Vector2() } }, vertexShader: 'varying float z; void main(){ vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.); z = -p.z; gl_Position = projectionMatrix * p; }',
      fragmentShader: `uniform sampler2D d; uniform vec2 res, nf; varying float z; void main(){ float k = texture2D(d, gl_FragCoord.xy / res).r, s = nf.x * nf.y / (nf.y - k * (nf.y - nf.x)); gl_FragColor = vec4(z > s + ${NEAR} ? 1. : 0., 1., 0., 1.); }` });
    // one quad per survivor. The corners count how much of the body is hidden, so that a post or a door frame in front of it does not light it up.
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { t: { value: this.t.texture }, px: { value: new THREE.Vector2() }, box: { value: new THREE.Vector4() } },
      vertexShader: `uniform sampler2D t; uniform vec4 box; varying vec2 u; varying float on; void main(){ vec2 s = vec2(0.); for (int y = 0; y < 24; y++) for (int x = 0; x < 16; x++) s += textureLod(t, mix(box.xy, box.zw, (vec2(x, y) + .5) / vec2(16., 24.)), 0.).rg; on = smoothstep(.22, .45, s.r / max(s.g, 1.)); u = mix(box.xy, box.zw, uv); gl_Position = vec4(u * 2. - 1., 0., 1.); }`,
      // g: how much of a small disc round the pixel is body, h: how much is hidden body
      fragmentShader: `uniform sampler2D t; uniform vec2 px; varying vec2 u; varying float on; void main(){ if (on < .01) discard; vec2 s = vec2(0.); float w = 0.; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 o = vec2(x, y); float k = max(0., 1.25 - length(o) * .4); s += texture2D(t, u + o * px).rg * k; w += k; } s /= w; if (s.r < .01) discard;
        float g = s.g, edge = smoothstep(.12, .34, g) * (1. - smoothstep(.62, .92, g)), body = smoothstep(.45, .8, g), h = clamp(s.r / g, 0., 1.); gl_FragColor = vec4(vec3(.86, .95, 1.), on * h * max(edge * .85, body * .17)); }` }));
    this.q.frustumCulled = false; this.o = new THREE.Scene(); this.o.add(this.q); this.c = new THREE.Camera();
  }
  // bodies: the instanced meshes of the survivors. who: those who may be hidden, to limit the work to their part of the screen.
  render(cam, bodies, post, who) {
    const r = this.r, w = post.w, h = post.h, b = this.b.set(1e9, 1e9, -1e9, -1e9), boxes = []; cam.updateMatrixWorld();
    for (const p of who) {
      const o = [1e9, 1e9, -1e9, -1e9]; for (const y of [-0.3, 2.2]) for (const s of [-0.9, 0.9]) { this.v.set(p.x + s * cam.matrixWorld.elements[0], p.y + y, p.z + s * cam.matrixWorld.elements[2]).project(cam); const x = (this.v.x * 0.5 + 0.5) * w, z = (this.v.y * 0.5 + 0.5) * h; o[0] = Math.min(o[0], x); o[1] = Math.min(o[1], z); o[2] = Math.max(o[2], x); o[3] = Math.max(o[3], z); }
      o[0] = Math.max(0, Math.floor(o[0])); o[1] = Math.max(0, Math.floor(o[1])); o[2] = Math.min(w, Math.ceil(o[2])); o[3] = Math.min(h, Math.ceil(o[3])); if (o[2] <= o[0] || o[3] <= o[1]) continue; boxes.push(o); b.set(Math.min(b.x, o[0]), Math.min(b.y, o[1]), Math.max(b.z, o[2]), Math.max(b.w, o[3]));
    }
    if (!boxes.length) return;
    for (const k in bodies) { const m = bodies[k]; let g = this.of.get(m); if (!g) { g = new THREE.InstancedMesh(m.geometry, this.m, 1); g.instanceMatrix = m.instanceMatrix; g.frustumCulled = false; this.of.set(m, g); this.s.add(g); } g.count = m.count; g.visible = m.count > 0; }
    if (this.t.width !== w || this.t.height !== h) this.t.setSize(w, h);
    const u = this.m.uniforms; u.d.value = post.scene.depthTexture; u.res.value.set(w, h); u.nf.value.set(cam.near, cam.far); const e = this.q.material.uniforms; e.px.value.set(1 / w, 1 / h).multiplyScalar(Math.max(1, h / 1000));
    this.t.scissor.set(b.x, b.y, b.z - b.x, b.w - b.y); this.t.scissorTest = true; const auto = r.shadowMap.autoUpdate, ac = r.autoClear; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.t); r.render(this.s, cam);
    r.setRenderTarget(null); r.autoClear = false; for (const o of boxes) { e.box.value.set(o[0] / w, o[1] / h, o[2] / w, o[3] / h); r.render(this.o, this.c); } r.autoClear = ac; r.shadowMap.autoUpdate = auto;
  }
}
