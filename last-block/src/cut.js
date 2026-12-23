// What hides the player gets out of the way whole; nothing is cut to half height.
// Outdoors a building in front of the player dissolves down to its footprint. Indoors the storeys above are gone, and so are the walls
// between the camera and the room the player is in (uWallT, see panels() in world.js). Every id has a height and how far it has dissolved above that.
// The bid attribute is the id: a building or tower, 501 lamps on a ceiling, 512 and up single covers such as trees. +0.25 marks what stays when a wall goes: furniture, stairs, door frames.
import * as THREE from 'three';

export const IDS = 2048, cutData = new Float32Array(IDS).fill(1e4), faded = new Float32Array(IDS); // height, 0 whole .. 1 gone
const both = new Float32Array(IDS * 2), cutTex = new THREE.DataTexture(both, IDS, 1, THREE.RGFormat, THREE.FloatType);
export const flushCut = () => { for (let i = 0; i < IDS; i++) { both[i * 2] = cutData[i]; both[i * 2 + 1] = faded[i]; } cutTex.needsUpdate = true; }; flushCut();
export const cut = {
  uCutT: { value: cutTex }, uBidT: { value: null }, uWallT: { value: null }, uN: { value: 1 }, uCur: { value: -1 }, uIn: { value: 0 }, uFloor: { value: 0 }, uCam: { value: new THREE.Vector3() },
  uP: { value: new THREE.Vector3() }, uFwd: { value: new THREE.Vector3() }, // the player and the way the camera looks, for effects
};
// Two faces in the same plane would blink, because rounding decides which one is drawn. So every face moves a hair towards the camera, by an amount that
// differs per material (mat.tie, see TIE) and per colour, and the dark inside of a cut wall (uBack, 2 mm) wins over whatever touches it. In depth steps: 60 are about 1 mm at 24 m.
export const TIE = { brick: 0, plaster: 0, mosaic: 0, roof: 0, tile: 0, grass: 0, concrete: 16, pane: 16, glass: -16, wood: 32, shutter: 32, prop: 48, metal: 64, leaf: 64, board: 80, emit: 80, neon: 80, mark: 80 };
// byPos: the mesh has no building attribute, so look the building up from the world position. veil: false for people, what they carry and vehicles, which are never cut.
export function patch(mat, { solid = true, window: win = false, byPos = false, veil = true } = {}) {
  if (!veil) return mat; mat.tie = { value: 0 }; const back = { value: solid ? 40 : -40 };
  if (solid) { mat.side = THREE.DoubleSide; mat.shadowSide = THREE.FrontSide; }
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, cut, { uTie: mat.tie, uBack: back });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; uniform float uTie, uBack; ${byPos ? '' : 'varying vec3 vB, vNw; attribute float bid; uniform sampler2D uCutT; uniform float uCur;'}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
      vec4 wpp = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
      wpp = instanceMatrix * wpp;
      #endif
      vWP = (modelMatrix * wpp).xyz;
      vec3 tn = mat3(modelMatrix) *
      #ifdef USE_INSTANCING
      mat3(instanceMatrix) *
      #endif
      normal; float tie = uTie + (dot(tn, cameraPosition - vWP) < 0. ? uBack * max(1., 1700. / (gl_Position.w * gl_Position.w)) : 0.);
      #ifdef USE_COLOR
      tie += fract(dot(color.rgb, vec3(7.31, 31.7, 17.93))) * 12.;
      #endif
      ${byPos ? '' : 'tie += bid > 500. ? fract(bid * .71828) * 40. : fract(bid * 2.62) * 10.;'}
      gl_Position.z -= tie * 1.2e-7 * gl_Position.w;
      ${byPos ? '' : 'vB = vec3(texelFetch(uCutT, ivec2(int(bid + .5), 0), 0).rg, abs(bid - uCur) < .5 ? (fract(bid) > .1 ? .6 : 1.) : 0.); vNw = normal;'}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWP; ${byPos ? '' : 'varying vec3 vB, vNw;'} uniform sampler2D uCutT, uBidT, uWallT; uniform float uIn, uCur, uN, uFloor; uniform vec3 uCam;
      float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
      vec4 cell(sampler2D t, vec2 q){ return texelFetch(t, ivec2(clamp(floor(q), vec2(0.), vec2(uN - 1.))), 0); }
      ${byPos ? '' : `float gone(){ // how far the wall this belongs to has dissolved
        vec2 n = vNw.xz, q = vWP.xz - n * .05, d = abs(q - floor(q + .5)); if (abs(cell(uBidT, q).r - uCur) > .5) return cell(uWallT, q).b;
        return (abs(vNw.y) > .5 ? d.x < d.y : abs(n.x) > abs(n.y)) ? cell(uWallT, q + vec2(.5, 0.)).r : cell(uWallT, q + vec2(0., .5)).g;
      }`}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      ${byPos ? 'float bd = cell(uBidT, vWP.xz).r; vec2 cutY = texelFetch(uCutT, ivec2(int(bd + .5), 0), 0).rg; bool cur = abs(bd - uCur) < .5;' : 'vec2 cutY = vB.xy; bool cur = vB.z > .5;'}
      if (vWP.y > cutY.x && cutY.y > ign(gl_FragCoord.xy)) discard;
      ${byPos ? '' : 'if (vB.z > .8 && vWP.y > uFloor + .09 && gone() > ign(gl_FragCoord.xy)) discard;'}`);
    if (solid) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
      if (!gl_FrontFacing) gl_FragColor.rgb = vec3(.006, .007, .01);`);
    if (win) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
      if (cur) outgoingLight *= 1. - .93 * uIn;
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'cut' + solid + win + byPos;
  return mat;
}
