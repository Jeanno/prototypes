// Street surface: scanned asphalt, slabs and grass blended from the masks world.js draws, with dirt, wear and rain water.
// Alpha carries 1 - how mirror-like the spot is; post.js reads it and adds the reflections.
import * as THREE from 'three';
import { textures } from './tex.js';

export function wallShade(own, N) { // soft darkness along the foot of every building
  const S = N * 2, a = new Float32Array(S * S), b = new Float32Array(S * S), r = 3; for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) a[z * S + x] = own[(z >> 1) * N + (x >> 1)] ? 1 : 0;
  for (const [s, d, st] of [[a, b, 1], [b, a, S], [a, b, 1], [b, a, S]]) for (let i = 0; i < S * S; i++) { let t = 0; for (let k = -r; k <= r; k++) t += s[Math.min(S * S - 1, Math.max(0, i + k * st))]; d[i] = t / (2 * r + 1); }
  const t = new THREE.DataTexture(Uint8Array.from(a, v => v * 255), S, S, THREE.RedFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
export const roofs = { value: null }; // roof height of every cell in metres; puddles mirror walls that are outside the picture
export function groundMaterial(A, D, own, N, tall) {
  roofs.value = new THREE.DataTexture(tall, N, N, THREE.RedFormat); roofs.value.needsUpdate = true;
  const P = textures.paving(), S = textures.asphalt(), G = textures.grass(), m = new THREE.MeshStandardMaterial({ map: P.map, normalMap: P.normalMap, roughnessMap: P.roughnessMap, roughness: 1, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { mA: { value: A }, mD: { value: D }, mW: { value: wallShade(own, N) }, sM: { value: S.map }, sN: { value: S.normalMap }, sR: { value: S.roughnessMap }, gM: { value: G.map }, gN: { value: G.normalMap }, uSize: { value: N } });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D mA, mD, mW, sM, sN, sR, gM, gN; uniform float uSize;
      float h1(vec2 a){ return fract(sin(dot(a, vec2(12.9898, 78.233))) * 43758.5453); }
      float vn(vec2 a){ vec2 i = floor(a), f = fract(a); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1., 0.)), f.x), mix(h1(i + vec2(0., 1.)), h1(i + 1.), f.x), f.y); }`)
      .replace('#include <map_fragment>', `
        vec2 wp = vMapUv * 2.7, mu = wp / uSize, uS = wp / 3.6, uG = wp / 2.6; vec3 ma = texture2D(mA, mu).rgb, md = texture2D(mD, mu).rgb; float wall = texture2D(mW, mu).r;
        mat2 rt = mat2(.8, .6, -.6, .8); float n1 = vn(wp * .11), n2 = vn(rt * wp * .43 + 7.), n3 = vn(rt * rt * wp * 1.7 + 3.), n4 = vn(rt * rt * rt * wp * 5.3), road = smoothstep(.4, .6, ma.r), grass = 0.;
        // asphalt: two scales hide the repeat; darker rectangles are old repairs, lighter bands are worn by tyres
        vec3 cS = mix(texture2D(sM, uS).rgb, texture2D(sM, uS.yx * .43 + .3).rgb, smoothstep(.38, .62, n2)); float grit = cS.g; vec2 q = wp / vec2(5.2, 3.7), qf = abs(fract(q) - .5); float mend = step(.93, h1(floor(q))) * step(max(qf.x, qf.y), .43), seam = mend * smoothstep(.41, .425, max(qf.x, qf.y));
        cS *= (.78 + .5 * n1) * (1. - .2 * mend) * (1. - .5 * seam); cS = mix(cS, cS * vec3(.55, .52, .5), smoothstep(.72, .9, n3) * .7);
        vec3 slab = texture2D(map, vMapUv).rgb, cP = slab * vec3(.37, .365, .35) * (.62 + .42 * n1 + .22 * n2); cP = mix(cP, texture2D(map, vMapUv * 1.6).rgb * vec3(.4, .29, .235) * (.7 + .4 * n2), md.b); cP *= 1. - .5 * smoothstep(.62, .95, n3 * .6 + n4 * .4) * (.5 + n2);
        cP = mix(cP, vec3(.33, .325, .31) * (.55 + cS.g * 3.2), md.g); vec3 cG = mix(texture2D(gM, uG).rgb, texture2D(gM, uG.yx * .37).rgb, n2) * (.55 + .75 * n1); grass = smoothstep(.3, .7, md.r + (cG.g * 2.2 - .3) * .5) * (1. - road); cP = mix(cP, cG * vec3(.86, 1.05, .74), grass);
        float worn = smoothstep(.25, .75, n4 * .5 + n3 * .3 + grit * 1.3), paint = smoothstep(.35, .65, max(ma.g, ma.b)) * (.22 + .66 * worn); vec3 cR = mix(cS, ma.b > ma.g ? vec3(.5, .31, .07) : vec3(.46, .45, .42), paint);
        float gutter = smoothstep(.05, .45, md.g) * road; diffuseColor.rgb = mix(cP, cR, road) * (1. - .5 * gutter) * (1. - .75 * smoothstep(.08, .62, wall));
        // rain: everything darkens, water stands in the low spots and along the kerb
        float low = n1 * .5 + n2 * .34 + n3 * .09 + n4 * .03 + gutter * .12 - (grit - .05) * .3 * road, pool = smoothstep(.648, .668, low + (1. - road) * -.045) * (1. - grass) * (1. - smoothstep(.2, .5, wall)), damp = smoothstep(.45, .65, low);
        diffuseColor.rgb *= mix(mix(.88, .58, damp), mix(.56, .46, road), pool); float wet = (1. - grass) * mix(mix(.05, .17, damp) * (.55 + .45 * road), .5, pool);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(texture2D(roughnessMap, vMapUv).g, texture2D(sR, uS).g, road) * mix(.92, .5, damp), .07, pool); roughnessFactor = mix(roughnessFactor, .95, grass);')
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replaceAll('texture2D( normalMap, vNormalMapUv ).xyz', 'mix(mix(mix(texture2D(normalMap, vNormalMapUv).xyz, texture2D(gN, uG).xyz, grass), texture2D(sN, uS).xyz, road), vec3(.5, .5, 1.), pool)'))
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.a = 1. - wet;');
  };
  return m;
}
