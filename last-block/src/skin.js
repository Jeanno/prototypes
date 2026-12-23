// Bodies: skinned people drawn as instances. Every person drawn this frame has one row in a float texture: three texels per bone, then a few for looks.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { skull } from './outfit.js';

export const url = f => new URL('../people/' + f, import.meta.url).href;
const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), bmp = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
const picture = async (f, srgb) => { const t = new THREE.Texture(await bmp.loadAsync(url(f))); t.flipY = false; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
export const bodies = new Map(), EXTRA = 4; // texels after the bones: cloth tint + flash, eye glow + gore, jacket + gloves + hem + shoulders, helmet rim
const asked = new Map();
export const load = id => { let p = asked.get(id); if (!p) asked.set(id, p = fetchBody(id)); return p; };
async function fetchBody(id) {
  const [g, map, nrm] = await Promise.all([gltf.loadAsync(url(id + '.glb')), picture(id + '_c.webp', true), picture(id + '_n.webp')]); let m; g.scene.updateMatrixWorld(true); g.scene.traverse(o => { if (o.isSkinnedMesh) m = o; });
  const at = m.geometry.attributes, sk = m.skeleton, n = sk.bones.length, b = { id, n, map, nrm, eye: m.userData.eye || [0, 0, 1, 1], box: m.userData.skull, attr: { position: at.position, normal: at.normal, uv: at.uv, aJ: at.skinIndex, aW: at.skinWeight }, index: m.geometry.index, inv: new Float32Array(n * 12), off: new Float32Array(n * 3), rest: new Float32Array(n * 4), bind: new Float32Array(n * 7) };
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); sk.bones.forEach((o, i) => { o.position.toArray(b.off, i * 3); o.quaternion.toArray(b.rest, i * 4); o.matrixWorld.decompose(p, q, s); p.toArray(b.bind, i * 7); q.toArray(b.bind, i * 7 + 3); const e = sk.boneInverses[i].elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) b.inv[i * 12 + r * 4 + c] = e[c * 4 + r]; });
  b.hip = b.bind[1]; bodies.set(id, b); return b;
}

// ---------- shaders ----------
export const SKIN = `uniform highp sampler2D uBones; attribute vec4 aJ, aW; attribute float aRow;
  mat4 bone(float j){ int x = int(j + .5) * 3, y = int(aRow + .5); vec4 a = texelFetch(uBones, ivec2(x, y), 0), b = texelFetch(uBones, ivec2(x + 1, y), 0), c = texelFetch(uBones, ivec2(x + 2, y), 0); return mat4(a.x, b.x, c.x, 0., a.y, b.y, c.y, 0., a.z, b.z, c.z, 0., a.w, b.w, c.w, 1.); }
  mat4 skin(){ mat4 m = bone(aJ.x) * aW.x; if (aW.y > 0.) m += bone(aJ.y) * aW.y; if (aW.z > 0.) m += bone(aJ.z) * aW.z; if (aW.w > 0.) m += bone(aJ.w) * aW.w; return m; }\n`;
const WEAR = `uniform vec3 uSk, uHf; float part(float a, float b){ return dot(step(vec4(a - .5), aJ) * step(aJ, vec4(b + .5)), aW); } varying vec2 vW;
  vec3 worn(vec3 p, vec3 n){ vec4 j = ex(2), h = ex(3); vec3 r = p * 2.2 + vec3(0., 1., 0.), q = (r - uSk) / uHf; float l = length(q); vW = vec2(part(0., 3.) + part(6., 8.) + part(10., 12.), part(9., 9.) + part(13., 13.) + part(22., 60.));
    if (h.x > 0. && l > 1. && part(5., 5.) > .3) p -= (r - uSk) * (1. - 1. / l) * smoothstep(h.x - .03, h.x + .01, r.y) / 2.2; // hair goes under a helmet
    return p + n * (j.x * .012 * smoothstep(.35, .7, vW.x) * smoothstep(j.z, j.z + .03, r.y) + j.y * .003 * vW.y) / 2.2; }
`;
const extra = 'vec4 ex(int k){ return texelFetch(uBones, ivec2(textureSize(uBones, 0).x - ' + EXTRA + ' + k, int(aRow + .5)), 0); }\n';
// hair is cut out of its cards. Small mip levels thin it out, so the threshold follows them.
const CUTOUT = 'float mipA(sampler2D t, vec2 u){ vec2 a = dFdx(u) * vec2(textureSize(t, 0)), b = dFdy(u) * vec2(textureSize(t, 0)); return max(0., .5 * log2(max(dot(a, a), dot(b, b)))); }\n';
const under = (s, b) => { const h = skull(b); s.uniforms.uSk = { value: new THREE.Vector3(...h.p) }; s.uniforms.uHf = { value: new THREE.Vector3(h.half[0], h.top - h.p[1], h.half[1]) }; };
// hair cards keep one normal on both sides, or their backs show as dark patches
const NORMAL = THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing', '(gl_FrontFacing || hair > .5)');
export function material(b, bones) {
  const m = new THREE.MeshStandardMaterial({ map: b.map, normalMap: b.nrm, roughness: 1, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.38 });
  m.onBeforeCompile = s => {
    s.uniforms.uBones = { value: bones }; s.uniforms.uEye = { value: new THREE.Vector4(...b.eye) }; under(s, b);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + SKIN + extra + WEAR + 'varying vec4 vT, vE, vJ; varying vec3 vB;').replace('#include <beginnormal_vertex>', 'mat4 sk = skin(); vec3 objectNormal = mat3(sk) * normal;')
      .replace('#include <begin_vertex>', `vec3 transformed = (sk * vec4(worn(position, normal), 1.)).xyz; vT = ex(0); vE = ex(1); vJ = ex(2); vB = position * 2.2 + vec3(0., 1., 0.); vE.w *= aJ.x == 5. ? aW.x : aJ.y == 5. ? aW.y : aJ.z == 5. ? aW.z : 0.;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uEye; uniform vec3 uSk; varying vec4 vT, vE, vJ; varying vec3 vB; varying vec2 vW; float cloth, hair, jk, gk;\n' + CUTOUT)
      .replace('#include <map_fragment>', `vec4 tx = texture2D(map, vMapUv); cloth = smoothstep(.87, .95, tx.a); hair = 1. - step(.82, tx.a); tx.a *= 1. + mipA(map, vMapUv) * .22; diffuseColor *= tx;
        diffuseColor.rgb *= mix(vec3(1.), vT.rgb, cloth); float lum = clamp(dot(tx.rgb, vec3(.3, .6, .1)) * 2.5, 0., 1.);
        jk = vJ.x * cloth * smoothstep(.45, .5, vW.x) * step(vJ.z, vB.y); { float open = mix(.022, .07, smoothstep(vJ.w - .24, vJ.w + .04, vB.y)), a = abs(vB.x) - open; if (vB.z > uSk.z && a < 0.) jk = 0.; diffuseColor.rgb = mix(diffuseColor.rgb, vB.z > uSk.z && a < .006 ? vec3(.2) : vec3(.05, .019, .0095) * (.8 + .45 * lum), jk); } // an open leather jacket over what is there
        gk = vJ.y * cloth * smoothstep(.45, .55, vW.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.3, .19, .09) * (.75 + .4 * lum), gk);
        if (vE.w > .02) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.09, .006, .005), min(1., vE.w * 3.));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(roughness * texture2D(normalMap, vNormalMapUv).b, .5, jk), .8, gk);')
      .replace('#include <normal_fragment_begin>', NORMAL)
      .replace('#include <normal_fragment_maps>', 'vec3 mapN; mapN.xy = texture2D(normalMap, vNormalMapUv).xy * 2. - 1.; mapN.xy *= normalScale; mapN.z = sqrt(max(0., 1. - dot(mapN.xy, mapN.xy))); normal = normalize(tbn * mapN);')
      .replace('#include <emissivemap_fragment>', `vec2 ey = (vMapUv - uEye.xy) / uEye.zw; totalEmissiveRadiance += vE.rgb * smoothstep(.62, .2, length(ey)) + vec3(.55, .16, .12) * vT.w;`);
  };
  m.customProgramCacheKey = () => 'people'; return m;
}
function shadow(b, bones) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: b.map, alphaTest: 0.38, side: THREE.DoubleSide });
  m.onBeforeCompile = s => { s.uniforms.uBones = { value: bones }; under(s, b); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + SKIN + extra + WEAR).replace('#include <begin_vertex>', 'vec3 transformed = (skin() * vec4(worn(position, normal), 1.)).xyz;'); }; m.customProgramCacheKey = () => 'peopleShadow'; return m;
}

function webbing(bones) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide });
  m.onBeforeCompile = s => { s.uniforms.uBones = { value: bones }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + SKIN).replace('#include <beginnormal_vertex>', 'mat4 sk = skin(); vec3 objectNormal = mat3(sk) * normal;').replace('#include <begin_vertex>', 'vec3 transformed = (sk * vec4(position, 1.)).xyz;'); };
  m.customProgramCacheKey = () => 'peopleStraps'; return m;
}

// ---------- a crowd: the rows, and one instanced mesh per body in use ----------
export class Crowd {
  constructor(scene, bones, max) {
    this.scene = scene; this.n = bones; this.max = max; this.w = bones * 3 + EXTRA; this.d = new Float32Array(this.w * 4 * max); this.t = new THREE.DataTexture(this.d, this.w, max, THREE.RGBAFormat, THREE.FloatType); this.m = new Map(); this.rows = 0;
  }
  mesh(b) { return this.m.get(b.id) || this.put(b.id, b, material(b, this.t), shadow(b, this.t)); }
  put(id, { attr, index }, mat, depth) {
    const g = new THREE.InstancedBufferGeometry(); for (const k in attr) g.setAttribute(k, attr[k]); g.setIndex(index); const r = new THREE.InstancedBufferAttribute(new Float32Array(this.max), 1); r.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aRow', r); g.instanceCount = 0;
    const m = new THREE.Mesh(g, mat); if (depth) m.customDepthMaterial = depth; m.castShadow = !!depth; m.receiveShadow = true; m.frustumCulled = false; m.rows = r; m.count = 0; m.warm = depth ? 2 : 0; this.scene.add(m); this.m.set(id, m); return m;
  }
  // straps and belts: a second mesh on the bones of the person in this row
  strap(id, make, row) { let m = this.m.get(id); if (!m) m = this.put(id, make(), this.webbing ??= webbing(this.t)); m.rows.array[m.count++] = row; }
  begin() { this.rows = 0; for (const m of this.m.values()) m.count = 0; }
  row(b) { if (this.rows >= this.max) return -1; const m = this.mesh(b); m.rows.array[m.count++] = this.rows; return this.rows++ * this.w * 4; } // where this person's data starts
  end() {
    if (this.rows) this.t.needsUpdate = true;
    for (const m of this.m.values()) { if (!m.count && m.warm > 0) { m.warm--; m.rows.array[0] = this.max - 1; m.geometry.instanceCount = 1; m.rows.needsUpdate = true; m.visible = true; continue; } // drawn once as nothing, so that its first real appearance does not stall
      m.visible = m.count > 0; m.geometry.instanceCount = m.count; m.rows.needsUpdate = true; }
  }
}
