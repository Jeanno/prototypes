// Photoscanned CC0 props from polyhaven.com (models/*.glb, made by tools/fetch_models.mjs).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patch } from './cut.js';

const files = new Map(), loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const F = (a, n) => { const o = new Float32Array(a.count * n), g = ['getX', 'getY', 'getZ']; for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) o[i * n + k] = a[g[k]](i); return new THREE.BufferAttribute(o, n); };
// See-through glass (transmission) makes three.js draw the whole scene once more: dark glossy glass instead, and no liquid behind it.
const glass = new Map(), plain = m => { if (!(m.transmission > 0)) return m; if (!m.map) return null; let c = glass.get(m); if (!c) { glass.set(m, c = new THREE.MeshStandardMaterial().copy(m)); c.color.multiply(new THREE.Color(0.11, 0.17, 0.08)); c.roughness = 0.4; } return c; };
export async function loadModels(names, tick) {
  let n = 0; await Promise.all(names.map(async name => {
    const g = await loader.loadAsync(new URL(`../models/${name}.glb`, import.meta.url).href), parts = []; g.scene.updateMatrixWorld(true);
    g.scene.traverse(o => { const m = o.isMesh && plain(o.material); if (!m) return; const b = new THREE.BufferGeometry(), s = o.geometry; b.setAttribute('position', F(s.attributes.position, 3)); b.setAttribute('normal', F(s.attributes.normal, 3)); b.setAttribute('uv', s.attributes.uv ? F(s.attributes.uv, 2) : new THREE.BufferAttribute(new Float32Array(s.attributes.position.count * 2), 2)); b.setIndex([...s.index.array]); b.applyMatrix4(o.matrixWorld); parts.push({ n: o.name + '|' + (o.parent?.name || ''), g: b, m }); });
    files.set(name, parts); tick?.(++n / names.length);
  }));
}
const mats = new Map(), bare = new Map();
const cutMat = m => { let c = mats.get(m); if (!c) { c = m.clone(); c.metalness = Math.min(1, m.metalness); patch(c, { solid: false, byPos: true }); mats.set(m, c); bare.set(c, m); } return c; };
const worn = new Map();
export const wornMat = m => { let c = worn.get(m); if (!c) { c = patch(bare.get(m).clone(), { solid: false, byPos: true, veil: false }); c.metalness = m.metalness; worn.set(m, c); } return c; }; // in someone's hands or on their body
// model('machete', { pick, not, r: turn, fit: length of the longest side, or [axis, metres], at: 'base' | 'centre' | [fx, fy, fz] })
const made = new Map();
export function model(name, { pick, not, r = [0, 0, 0], spin = 0, fit, at = 'base', off = [0, 0, 0], keep = 0 } = {}) {
  const key = name + pick + not + r + spin + fit + at + off + keep; if (made.has(key)) return made.get(key);
  let ps = files.get(name); if (!ps) throw Error('model not loaded: ' + name); if (pick) ps = ps.filter(p => pick.test(p.n)); if (not) ps = ps.filter(p => !not.test(p.n)); if (!ps.length) throw Error(name + ' has no part ' + pick);
  const by = new Map(); for (const p of ps) { if (!by.has(p.m)) by.set(p.m, []); by.get(p.m).push(p.g.clone()); }
  const out = [...by].map(([m, gs]) => ({ geo: gs.length > 1 ? mergeGeometries(gs) : gs[0], mat: cutMat(m) })), M = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...r, 'YXZ')).multiply(new THREE.Matrix4().makeRotationY(spin)), box = new THREE.Box3(), v = new THREE.Vector3(), size = new THREE.Vector3();
  for (const p of out) { p.geo.applyMatrix4(M); p.geo.computeBoundingBox(); if (keep) { top(p.geo, keep); p.geo = p.geo.toNonIndexed(); p.geo.computeBoundingBox(); } box.union(p.geo.boundingBox); } box.getSize(size); const s = !fit ? 1 : Array.isArray(fit) ? fit[1] / size.getComponent(fit[0]) : fit / Math.max(size.x, size.y, size.z), f = at === 'base' ? [0.5, 0, 0.5] : at === 'centre' ? [0.5, 0.5, 0.5] : at;
  v.set(...f).multiply(size).add(box.min); M.makeScale(s, s, s).multiply(new THREE.Matrix4().makeTranslation(-v.x, -v.y, -v.z)).premultiply(new THREE.Matrix4().makeTranslation(...off)); for (const p of out) { p.geo.applyMatrix4(M); p.geo.computeBoundingBox(); p.geo.computeBoundingSphere(); }
  const res = { parts: out, size: size.multiplyScalar(s) }; made.set(key, res); return res;
}
function top(g, f) { // keep only the upper part of a model
  const b = g.boundingBox, y = b.min.y + (b.max.y - b.min.y) * f, P = g.attributes.position, o = [], m = new Map(), v = new THREE.Vector3(); for (let i = 0; i < g.index.count; i += 3) { const t = [0, 1, 2].map(k => g.index.getX(i + k)); if (t.every(k => P.getY(k) > y)) o.push(...t); } g.setIndex(o); b.makeEmpty(); for (const k of o) b.expandByPoint(v.fromBufferAttribute(P, k)); void m;
}
export function meshOf(m, { cast = true, icon = false } = {}) { const g = new THREE.Group(); for (const p of m.parts) { const q = new THREE.Mesh(p.geo, icon ? bare.get(p.mat) || p.mat : p.mat); q.castShadow = cast; q.receiveShadow = true; g.add(q); } return g; }
// Many copies of the same model: put(model, matrix, colour), then flush(parent).
export class Copies {
  constructor() { this.m = new Map(); }
  put(m, matrix, tint, ref) { let a = this.m.get(m); if (!a) this.m.set(m, a = []); a.push([matrix, tint, ref]); }
  flush(parent) { for (const [m, a] of this.m) for (const p of m.parts) { const q = new THREE.InstancedMesh(p.geo, p.mat, a.length); a.forEach(([x, t, ref], i) => { q.setMatrixAt(i, x); ref?.at.push([q, i]); if (t) q.setColorAt(i, t); else if (a.some(b => b[1])) q.setColorAt(i, new THREE.Color(1, 1, 1)); }); q.castShadow = q.receiveShadow = true; q.computeBoundingSphere(); parent.add(q); } this.m.clear(); }
}
export const names = 'antique_katana_01 ArmChair_01 Barrel_01 Barrel_02 CashRegister_01 CheeseBox_01 SchoolChair_01 SchoolDesk_01 Sofa_01 Television_01 WetFloorSign_01 WoodenTable_02 ammo_box bananas baseball_bat binoculars bleach_bottle bolt_action_rifle_7_62 boombox brass_pan_01 can_rusted cardboard_box_01 carrot_cake classic_laptop concrete_road_barrier_02 covered_car croissant cross_pein_hammer crowbar_01 desk_lamp_arm_01 electric_stove exterior_aircon_unit fire_hydrant fish_knife food_apple_01 food_lychee_01 food_pomegranate_01 garden_gloves_01 hamburger_buns hatchet industrial_storage_cart kite_shield korean_fire_extinguisher_01 life_jacket long_life_food lubricant_spray machete medical_box medical_tape metal_jerrycan metal_office_desk metal_stool_02 metal_toolbox metal_trash_can modern_wooden_cabinet old_gas_mask old_military_crate old_tyre outdoor_table_chair_set_01 painted_wooden_cabinet painted_wooden_nightstand painted_wooden_shelves painted_wooden_sofa painted_wooden_table pastic_torch_6v pipe_wrench plastic_bottle_gallon plastic_crate_02 plastic_monobloc_chair_01 plastic_thermos potted_plant_04 propane_tank russian_food_cans_01 screwdriver service_pistol sledgehammer_01 small_oil_can_01 small_plastic_torch sofa_02 spray_paint_bottles steel_frame_shelves_01 stick_grenade strawberry_chocolate_cake sweet_potato trashbag utility_box_01 vintage_day_bed vintage_flashlight vintage_lighter vintage_microwave vintage_oil_lamp vintage_suitcase wheelchair_01 wine_bottles_01 wooden_axe_03 wooden_crate_01 worn_metal_rack yellow_onion'.split(' ');
