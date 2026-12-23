// Downloads CC0 models from polyhaven.com and shrinks them for the web.
// Usage: npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer sharp (anywhere), then
//   NODE_PATH-style: run a copy of this file from that folder:  node fetch_models.mjs <cache dir> <out dir>
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, join, weld, simplify, textureCompress, prune, meshopt, unpartition, getBounds } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'; import sharp from 'sharp';
const [cache, out] = process.argv.slice(2);
// name: [triangle budget, texture size]
const small = 'baseball_bat machete crowbar_01 antique_katana_01 wooden_axe_03 hatchet pipe_wrench fish_knife brass_pan_01 cross_pein_hammer stick_grenade small_plastic_torch vintage_flashlight pastic_torch_6v vintage_lighter vintage_oil_lamp old_gas_mask garden_gloves_01 medical_box medical_tape can_rusted food_apple_01 croissant bananas long_life_food CheeseBox_01 carrot_cake food_pomegranate_01 sweet_potato yellow_onion plastic_bottle_gallon plastic_thermos bleach_bottle small_oil_can_01 spray_paint_bottles strawberry_chocolate_cake russian_food_cans_01 wine_bottles_01 screwdriver binoculars lubricant_spray hamburger_buns food_lychee_01'.split(' ');
const mid = 'service_pistol bolt_action_rifle_7_62 sledgehammer_01 metal_jerrycan metal_toolbox life_jacket kite_shield CashRegister_01 classic_laptop Television_01 vintage_microwave boombox metal_trash_can trashbag old_tyre exterior_aircon_unit potted_plant_04 cardboard_box_01 plastic_crate_02 SchoolChair_01 plastic_monobloc_chair_01 metal_stool_02 fire_hydrant ammo_box old_military_crate WetFloorSign_01 wheelchair_01 desk_lamp_arm_01 vintage_suitcase propane_tank korean_fire_extinguisher_01'.split(' ');
const big = 'Sofa_01 sofa_02 painted_wooden_sofa ArmChair_01 WoodenTable_02 painted_wooden_table SchoolDesk_01 metal_office_desk painted_wooden_cabinet painted_wooden_nightstand painted_wooden_shelves steel_frame_shelves_01 worn_metal_rack modern_wooden_cabinet vintage_day_bed electric_stove Barrel_01 Barrel_02 concrete_road_barrier_02 utility_box_01 covered_car wooden_crate_01 industrial_storage_cart outdoor_table_chair_set_01'.split(' ');
const LIST = [...small.map(n => [n, 1400, 256]), ...mid.map(n => [n, 2200, 256]), ...big.map(n => [n, 1500, 512])];
const get = async u => { for (let i = 0; ; i++) try { const r = await fetch(u, { headers: { 'user-agent': 'game-asset-fetch/1.0' } }); if (!r.ok) throw Error(r.status + ' ' + u); return Buffer.from(await r.arrayBuffer()); } catch (e) { if (i > 3) throw e; await new Promise(r => setTimeout(r, 1000 * 2 ** i)); } };
const save = async (f, o) => { if (fs.existsSync(f)) return; const b = await get(o.url); if (crypto.createHash('md5').update(b).digest('hex') !== o.md5) throw Error('checksum ' + f); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); };
await MeshoptEncoder.ready; await MeshoptSimplifier.ready; fs.mkdirSync(out, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }); let total = 0;
const one = async ([name, tris, tex]) => {
  const to = path.join(out, name + '.glb'), dir = path.join(cache, name); if (fs.existsSync(to)) { total += fs.statSync(to).size; return; }
  const g = JSON.parse(await get('https://api.polyhaven.com/files/' + name)).gltf['1k'].gltf; await save(path.join(dir, 'm.gltf'), g);
  for (const [k, o] of Object.entries(g.include)) { const f = path.resolve(dir, k); if (!f.startsWith(path.resolve(dir) + path.sep)) throw Error('bad path ' + k); await save(f, o); }
  const doc = await io.read(path.join(dir, 'm.gltf')), root = doc.getRoot(); const count = () => root.listMeshes().flatMap(m => m.listPrimitives()).reduce((s, p) => s + (p.getIndices() || p.getAttribute('POSITION')).getCount() / 3, 0);
  await doc.transform(dedup(), flatten(), weld()); const was = count(), nodes = root.listNodes().filter(n => n.getMesh()).map(n => n.getName()); const ratio = Math.min(1, tris * Math.max(1, nodes.length ** 0.6) / was);
  if (ratio < 1) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.02 }));
  await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [tex, tex], quality: 82 }), prune(), unpartition(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(to, doc); const b = getBounds(root.listScenes()[0]), size = fs.statSync(to).size; total += size; console.log(name, `${was | 0}>${count() | 0}`, (size / 1024 | 0) + 'K', b.min.map(v => v.toFixed(2)).join(','), b.max.map(v => v.toFixed(2)).join(','), nodes.length > 1 ? nodes.join('|') : '');
};
const q = [...LIST]; await Promise.all(Array.from({ length: 6 }, async () => { while (q.length) { const j = q.shift(); try { await one(j); } catch (e) { console.log('FAILED', j[0], e.message.slice(0, 200)); } } })); console.log('total', (total / 1048576).toFixed(1), 'MB');
