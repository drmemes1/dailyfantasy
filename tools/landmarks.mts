// The landmark finder (Stage 2, docs/LANDMARKS.md).
//   node tools/landmarks.mts find [N]     ask Wikidata for the N most notable public landmarks near the home area
//                                          (content/landmarks.json "home") and write them into content/landmarks.json
// Places already in the file keep their status, brief and art; new ones arrive as drafts. Needs query.wikidata.org.
// The art itself is drawn on the server (api/landmarks), started from the Studio's Landmarks page, never here.
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';

register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) {
  try { return await next(s, c); } catch (e) { if (s.startsWith('.') && s.endsWith('.js')) return next(s.slice(0, -3) + '.ts', c); throw e; } }`));
const { pick } = await import('../src/landmarks/pick.ts');
type WikiRow = import('../src/landmarks/pick.ts').WikiRow;

const root = path.join(import.meta.dirname, '..');
const file = path.join(root, 'content', 'landmarks.json');

const query = (lat: number, lon: number, km: number) => `
SELECT ?item ?itemLabel ?itemDescription ?coord ?links (GROUP_CONCAT(DISTINCT ?cLabel; separator="|") AS ?types)
  (SAMPLE(?h) AS ?height) (SAMPLE(?colLabel) AS ?colour) (MIN(YEAR(?inc)) AS ?year) (SAMPLE(?osmRel) AS ?rel) (SAMPLE(?osmWay) AS ?way) WHERE {
  SERVICE wikibase:around { ?item wdt:P625 ?coord. bd:serviceParam wikibase:center "Point(${lon} ${lat})"^^geo:wktLiteral. bd:serviceParam wikibase:radius "${km}". }
  ?item wikibase:sitelinks ?links. FILTER(?links >= 12)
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

const [cmd, nArg] = process.argv.slice(2);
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
    return was ? { ...l, ...pickKeys(was, ['id', 'rot', 'status', 'brief', 'art', 'reviewed', 'created']), updated: today }
               : { ...l, status: 'draft', brief: null, art: null, reviewed: [], created: today, updated: today };
  });
  doc.found = { on: today, kept: kept.length, left: left.slice(0, 80) };
  fs.writeFileSync(file, JSON.stringify(doc, null, 2) + '\n');
  console.log(`${kept.length} landmarks written to content/landmarks.json (${left.length} places left out)`);
} else {
  console.log('usage: node tools/landmarks.mts find [N]');
  process.exit(2);
}

function pickKeys(o: Record<string, unknown>, keys: string[]) {
  return Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
}
