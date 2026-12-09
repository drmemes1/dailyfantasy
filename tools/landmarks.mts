// The landmark finder (Stage 2, docs/LANDMARKS.md).
//   node tools/landmarks.mts area [id]   add the best-known public places of one area (content/landmark_areas.json; with no
//                                         id, the first area not done yet) to content/landmarks.json, as drafts tagged
//                                         with the area. Places already there are never removed or changed. With
//                                         "towns" (their English names on Wikidata), only places inside those towns.
//   node tools/landmarks.mts area [id] --dry   the same, printing only
//   node tools/landmarks.mts find [N]     the first area again: the N most notable places near "home"
// Places already in the file keep their status, brief, art and facts; new ones arrive as drafts. Needs query.wikidata.org
// (with the proxy: NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt). The art is drawn by hand
// (assets/landmarks/src, tools/landmark_art.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';

register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) {
  try { return await next(s, c); } catch (e) { if (s.startsWith('.') && s.endsWith('.js')) return next(s.slice(0, -3) + '.ts', c); throw e; } }`));
const { pick } = await import('../src/landmarks/pick.ts');
type WikiRow = import('../src/landmarks/pick.ts').WikiRow;

const root = path.join(import.meta.dirname, '..');
const file = path.join(root, 'content', 'landmarks.json');

const query = (lat: number, lon: number, km: number, minLinks = 12, towns: string[] = []) => `
SELECT ?item ?itemLabel ?itemDescription ?coord ?links (GROUP_CONCAT(DISTINCT ?cLabel; separator="|") AS ?types)
  (SAMPLE(?h) AS ?height) (SAMPLE(?colLabel) AS ?colour) (MIN(YEAR(?inc)) AS ?year) (SAMPLE(?osmRel) AS ?rel) (SAMPLE(?osmWay) AS ?way) WHERE {
  SERVICE wikibase:around { ?item wdt:P625 ?coord. bd:serviceParam wikibase:center "Point(${lon} ${lat})"^^geo:wktLiteral. bd:serviceParam wikibase:radius "${km}". }
  ?item wikibase:sitelinks ?links. FILTER(?links >= ${minLinks})${towns.length ? `
  VALUES ?townLabel { ${towns.map(t => JSON.stringify(t) + '@en').join(' ')} }
  ?town rdfs:label ?townLabel; wdt:P625 ?tc. FILTER(geof:distance(?tc, "Point(${lon} ${lat})"^^geo:wktLiteral) < ${km + 10})
  ?item wdt:P131+ ?town.` : ''}
  ?item wdt:P31 ?c. ?c rdfs:label ?cLabel. FILTER(LANG(?cLabel)="en")
  OPTIONAL { ?item p:P2048/psn:P2048/wikibase:quantityAmount ?h. }
  OPTIONAL { ?item wdt:P462 ?col. ?col rdfs:label ?colLabel. FILTER(LANG(?colLabel)="en") }
  OPTIONAL { ?item wdt:P571 ?inc. }
  OPTIONAL { ?item wdt:P402 ?osmRel. }
  OPTIONAL { ?item wdt:P10689 ?osmWay. }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
} GROUP BY ?item ?itemLabel ?itemDescription ?coord ?links ORDER BY DESC(?links) LIMIT 2000`;

type Binding = Record<string, { value: string } | undefined>;
export function rowsFrom(bindings: Binding[]): WikiRow[] {
  return bindings.flatMap(b => {
    const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(b.coord?.value ?? '');
    if (!m || !b.item || !b.itemLabel || !b.links) return [];
    return [{
      qid: b.item.value.split('/').pop()!, name: b.itemLabel.value, description: b.itemDescription?.value, lat: +m[2], lon: +m[1],
      links: +b.links.value, types: (b.types?.value ?? '').split('|').filter(Boolean),
      height: b.height ? +b.height.value : undefined, colour: b.colour?.value, year: b.year ? +b.year.value : undefined,
      osm: b.rel ? 'relation/' + b.rel.value : b.way ? 'way/' + b.way.value : undefined,
    }];
  });
}

const [cmd, nArg] = process.argv.slice(2).filter(a => a !== '--dry');
if (cmd === 'find') {
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  const { lat, lon, radiusKm } = doc.home;
  const url = 'https://query.wikidata.org/sparql?query=' + encodeURIComponent(query(lat, lon, radiusKm));
  const r = await fetch(url, { headers: { accept: 'application/sparql-results+json', 'user-agent': 'groo-landmarks/0.1 (family game tooling)' } });
  if (!r.ok) { console.log(`Wikidata answered ${r.status}`); process.exit(1); }
  const { kept, left } = pick(rowsFrom((await r.json()).results.bindings), { lat, lon }, radiusKm, Number(nArg) || 30);
  const old = new Map<string, Record<string, unknown>>((doc.places ?? []).map((p: { qid: string }) => [p.qid, p]));
  const today = new Date().toISOString().slice(0, 10);
  doc.places = kept.map(l => {
    const was = old.get(l.qid);
    return was ? { ...l, ...pickKeys(was, ['id', 'rot', 'status', 'brief', 'art', 'reviewed', 'created', 'kid', 'area']), updated: today }
               : { ...l, status: 'draft', brief: null, art: null, reviewed: [], created: today, updated: today };
  });
  doc.found = { on: today, kept: kept.length, left: left.slice(0, 80) };
  fs.writeFileSync(file, JSON.stringify(doc, null, 2) + '\n');
  console.log(`${kept.length} landmarks written to content/landmarks.json (${left.length} places left out)`);
} else if (cmd === 'area') {
  const areasFile = path.join(root, 'content', 'landmark_areas.json');
  const areas = JSON.parse(fs.readFileSync(areasFile, 'utf8'));
  const a = nArg ? areas.areas.find((x: { id: string }) => x.id === nArg) : areas.areas.find((x: { done: string | null }) => !x.done);
  if (!a) { console.log(nArg ? `no area ${nArg}` : 'every area is done: add the next ring of neighbouring towns to content/landmark_areas.json'); process.exit(1); }
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  const url = 'https://query.wikidata.org/sparql?query=' + encodeURIComponent(query(a.lat, a.lon, a.radiusKm, a.minLinks ?? 3, a.towns ?? []));
  const r = await fetch(url, { headers: { accept: 'application/sparql-results+json', 'user-agent': 'groo-landmarks/0.1 (family game tooling)' } });
  if (!r.ok) { console.log(`Wikidata answered ${r.status}`); process.exit(1); }
  const have = doc.places ?? [];
  const qids = new Set(have.map((p: { qid: string }) => p.qid)), ids = new Set(have.map((p: { id: string }) => p.id));
  const near = (l: { lat: number; lon: number }) => have.find((p: { lat: number; lon: number }) => Math.hypot((p.lat - l.lat) * 111, (p.lon - l.lon) * 111 * Math.cos(l.lat * Math.PI / 180)) < 0.12);
  // Pick from places not already on the map, so an area next to Manhattan still gets its own.
  const rows = rowsFrom((await r.json()).results.bindings).filter(row => !qids.has(row.qid) && !near(row));
  const { kept, left } = pick(rows, { lat: a.lat, lon: a.lon }, a.radiusKm, a.n ?? 10);
  const today = new Date().toISOString().slice(0, 10);
  const added = kept.map(l => ({ ...l, id: ids.has(l.id) ? `${l.id}-${a.id}`.slice(0, 49) : l.id, area: a.id,
    status: 'draft', brief: null, art: null, reviewed: [], created: today, updated: today }));
  doc.places = [...have, ...added];
  if (!process.argv.includes('--dry')) fs.writeFileSync(file, JSON.stringify(doc, null, 2) + '\n');
  console.log(`${a.name}: ${added.length} new places added as drafts (${left.length} left out)`);
  for (const l of added) console.log(`  ${l.id}  ${l.name}  (${l.kind}; ${l.qid}; ${l.lat}, ${l.lon}; ${l.facts.description ?? ''})`);
  for (const l of left.slice(0, 15)) console.log(`  left out: ${l.name} (${l.why})`);
} else {
  console.log('usage: node tools/landmarks.mts area [id] | find [N]');
  process.exit(2);
}

function pickKeys(o: Record<string, unknown>, keys: string[]) {
  return Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
}
