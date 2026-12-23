// Extracts one district from OpenStreetMap into maps/<id>.json.   node tools/fetch_map.mjs [id] [--cached dir]
// To add a district: centre, size in metres, and the bearing of its street grid (degrees anticlockwise from east),
// so that walls line up with the game's 1 m nav grid.
import fs from 'node:fs';
const DISTRICTS = {
  metrotown: { title: 'Metrotown', city: 'Metro Vancouver', at: [49.22577, -123.00375], n: 280, turn: -34, levels: 3 },
  mongkok: { title: 'Mong Kok', city: 'Hong Kong', local: '旺角', at: [22.31830, 114.17040], n: 180, turn: 11, levels: 8 },
};
// Multipolygon rings arrive as loose ways; chain them end to end.
function join(e, role) {
  const parts = e.members.filter(m => m.role === role && m.geometry).map(m => [...m.geometry]), out = [], same = (a, b) => a.lat === b.lat && a.lon === b.lon;
  while (parts.length) { let r = parts.shift(); for (let hit = true; hit && !same(r[0], r.at(-1));) { hit = false; for (let i = 0; i < parts.length; i++) { const q = parts[i]; if (same(q.at(-1), r.at(-1))) q.reverse(); if (same(q[0], r.at(-1))) { r = r.concat(q.slice(1)); parts.splice(i, 1); hit = true; break; } } } out.push(r); }
  return out;
}
const only = process.argv[2]?.startsWith('--') ? null : process.argv[2], ci = process.argv.indexOf('--cached'), cached = ci > 0 && process.argv[ci + 1];
for (const [id, d] of Object.entries(DISTRICTS)) {
  if (only && only !== id) continue;
  const [la, lo] = d.at, kx = 111320 * Math.cos(la * Math.PI / 180), kz = 111320, c = Math.cos(d.turn * Math.PI / 180), s = Math.sin(d.turn * Math.PI / 180), h = d.n / 2, r = d.n * 0.95;
  const bb = [la - r / kz, lo - r / kx, la + r / kz, lo + r / kx].join(',');
  let raw;
  if (cached) raw = JSON.parse(fs.readFileSync(`${cached}/${id}.json`)); else {
    const q = `[out:json][timeout:60];(way["building"](${bb});relation["building"](${bb});way["highway"](${bb});node["natural"="tree"](${bb});way["leisure"~"park|garden|playground"](${bb});way["railway"~"subway|light_rail"](${bb}););out geom;`;
    const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'osm-extract/1.0' } });
    if (!res.ok) throw new Error(`Overpass ${res.status}; it is often busy, try again in a minute`); raw = await res.json();
  }
  const rd = v => Math.round(v * 10) / 10;
  const P = g => { const x = (g.lon - lo) * kx, z = -(g.lat - la) * kz; return [rd(x * c - z * s + h), rd(x * s + z * c + h)]; };
  const near = pts => pts.some(([x, z]) => x > -45 && z > -45 && x < d.n + 45 && z < d.n + 45);
  const out = { id, title: d.title, city: d.city, local: d.local, n: d.n, turn: d.turn, source: '© OpenStreetMap contributors, ODbL', buildings: [], roads: [], parks: [], trees: [], rails: [] };
  for (const e of raw.elements) {
    const t = e.tags || {};
    if (t.building && t.building !== 'roof') {
      const lv = parseInt(t['building:levels']) || Math.round(parseFloat(t.height) / 3.3) || d.levels, rings = e.type === 'way' ? [e.geometry] : join(e, 'outer'), holes = e.type === 'way' ? [] : join(e, 'inner').map(g => g.map(P).flat());
      for (const g of rings) { const p = g.map(P); if (p.length > 3 && near(p)) out.buildings.push({ l: Math.max(1, lv), p: p.flat(), h: holes.length ? holes : undefined, station: t.building === 'train_station' || t.railway === 'station' || undefined }); }
    } else if (t.highway && e.geometry && !/steps|corridor|elevator|platform|construction/.test(t.highway) && !(t.tunnel && t.tunnel !== 'no') && !(parseInt(t.layer) > 0) && t.bridge !== 'yes') {
      const foot = /footway|path|cycleway/.test(t.highway), p = e.geometry.map(P); if (foot || !near(p)) continue;
      const w = parseFloat(t.width) || { primary: 3.3, secondary: 3.3, tertiary: 3.3 }[t.highway] * (parseInt(t.lanes) || 2) + 1.6 || (t.highway === 'service' ? 4 : t.highway === 'pedestrian' ? 7 : (parseInt(t.lanes) || 2) * 3 + 2);
      out.roads.push({ k: t.highway, name: t['name:en'] || t.name, local: t['name:zh'], w: rd(w), one: t.oneway === 'yes' || undefined, p: p.flat() });
    } else if (t.leisure && e.geometry) out.parks.push(e.geometry.map(P).flat()); else if (t.natural === 'tree') out.trees.push(...P(e));
    else if (/subway|light_rail/.test(t.railway || '') && parseInt(t.layer) > 0 && near(e.geometry.map(P))) out.rails.push(e.geometry.map(P).flat()); // elevated track
  }
  fs.writeFileSync(new URL(`../maps/${id}.json`, import.meta.url), JSON.stringify(out)); console.log(id, out.buildings.length, 'buildings,', out.roads.length, 'roads,', out.trees.length / 2, 'trees', out.rails.length, 'elevated tracks', (JSON.stringify(out).length / 1024 | 0) + ' KB');
}
