// Named public places in an area from OpenStreetMap, read from the same OpenFreeMap tiles the game draws, with the
// game's own tile reader (tiles.js). For towns too small for Wikidata (tools/landmarks.mts area finds little there).
//   node tools/osm_places.mjs list <area id>                    print the candidates near the area's centre
//   node tools/osm_places.mjs add <area id> "<name>" <kind>     add one candidate to content/landmarks.json as a draft
// <kind> is a Tier B kind (src/landmarks/pick.ts KINDS), e.g. park, museum, zoo, nature_reserve, theatre.
// Needs tiles.openfreemap.org (with the proxy: NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.join(import.meta.dirname, '..');
const areas = JSON.parse(fs.readFileSync(path.join(root, 'content', 'landmark_areas.json'), 'utf8')).areas;
const [cmd, areaId, name, kind] = process.argv.slice(2);
const a = areas.find(x => x.id === areaId);
if (!a || !['list', 'add'].includes(cmd)) { console.log('usage: node tools/osm_places.mjs list <area id> | add <area id> "<name>" <kind>'); process.exit(2); }

// The OpenMapTiles poi classes worth a landmark: public, drawable and something a family would point at.
const CLASSES = ['park', 'museum', 'zoo', 'aquarium', 'attraction', 'theme_park', 'stadium', 'castle', 'monument', 'theatre', 'art_gallery',
  'library', 'town_hall', 'garden', 'nature_reserve', 'water_park', 'playground', 'lighthouse', 'golf', 'pitch', 'viewpoint', 'swimming', 'ice_rink'];
const ctx = { console, fetch, URL, TextDecoder, AbortController, setTimeout, clearTimeout, Response, Math, Promise };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'tiles.js'), 'utf8') + '\nwindow.Tiles = Tiles;', ctx);
const Tiles = ctx.Tiles;
const worldFile = [path.join(root, 'world.json'), path.join(root, 'public', 'world.json')].find(f => fs.existsSync(f));
Tiles.init(JSON.parse(fs.readFileSync(worldFile, 'utf8')));
Tiles.setPlaces({ types: CLASSES.map(c => ({ id: c, match: [{ layer: 'poi', where: { class: [c] } }] })) });

// tilesAround covers about one z14 tile each way; walk a grid so the whole area is read.
const found = new Map();
const step = 0.03, r = a.radiusKm / 111;
for (let la = a.lat - r; la <= a.lat + r + 1e-9; la += step) for (let lo = a.lon - r / Math.cos(a.lat * Math.PI / 180); lo <= a.lon + r / Math.cos(a.lat * Math.PI / 180) + 1e-9; lo += step) {
  for (const p of await Tiles.poisNear(la, lo, 3000)) {
    if (!p.name) continue;
    const d = Math.hypot((p.lat - a.lat) * 111, (p.lon - a.lon) * 111 * Math.cos(a.lat * Math.PI / 180));
    if (d > a.radiusKm) continue;
    const key = p.name + '|' + p.type;
    if (!found.has(key)) found.set(key, { name: p.name, cls: p.type, lat: +p.lat.toFixed(5), lon: +p.lon.toFixed(5), km: +d.toFixed(2) });
  }
}
const list = [...found.values()].sort((x, y) => x.cls.localeCompare(y.cls) || x.km - y.km);

if (cmd === 'list') {
  console.log(`${a.name}: ${list.length} named places within ${a.radiusKm} km`);
  for (const p of list) console.log(`  ${p.cls.padEnd(14)} ${p.name}  (${p.km} km; ${p.lat}, ${p.lon})`);
} else {
  const p = list.find(x => x.name === name);
  if (!p) { console.log(`no "${name}" in ${a.name}: run list and copy the name exactly`); process.exit(1); }
  if (!kind || !/^[a-z][a-z_]{1,31}$/.test(kind)) { console.log('give a kind, e.g. park'); process.exit(1); }
  const file = path.join(root, 'content', 'landmarks.json');
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  let id = p.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  if (doc.places.some(x => x.id === id)) id = `${id}-${a.id}`.slice(0, 49);
  if (doc.places.some(x => x.name === p.name && Math.abs(x.lat - p.lat) < 0.005)) { console.log(`${p.name} is already there`); process.exit(0); }
  const today = new Date().toISOString().slice(0, 10);
  // OpenStreetMap places have no Wikidata id: "osm" stands in, and notability is modest so famous places stay on top.
  doc.places.push({ id, qid: null, osm: true, name: p.name, kind, lat: p.lat, lon: p.lon, rot: null, notability: 0.3, links: 0,
    facts: { description: `${p.cls} in ${a.name}` }, area: a.id, status: 'draft', brief: null, art: null, reviewed: [], created: today, updated: today });
  fs.writeFileSync(file, JSON.stringify(doc, null, 2) + '\n');
  console.log(`added ${id}: ${p.name} (${kind}) at ${p.lat}, ${p.lon}`);
}
