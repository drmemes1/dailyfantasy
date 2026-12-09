// Finding landmarks (Stage 2, docs/LANDMARKS.md). Pure: it takes Wikidata rows and returns landmark records.
// Notability is the number of encyclopedia articles that link to the place (Wikidata sitelinks).
// Public landmarks only: no homes, no shops, offices or brands known mainly by a logo, nothing sensitive
// (places of worship, memorials and the sites of attacks or disasters, hospitals, police, prisons, schools).

/** One Wikidata result row, already flattened. */
export interface WikiRow {
  qid: string; name: string; description?: string; lat: number; lon: number; links: number;
  types: string[]; height?: number; colour?: string; year?: number; osm?: string;
}

/** The Tier B place types: each has one shared illustration, shown with the real name. */
export const KINDS = [
  'suspension_bridge', 'arch_bridge', 'bridge', 'statue', 'skyscraper', 'tower', 'castle', 'lighthouse', 'fort',
  'museum', 'library', 'concert_hall', 'theatre', 'opera_house', 'stadium', 'arena', 'station', 'ferry_terminal',
  'airport', 'pier', 'island', 'park', 'garden', 'zoo', 'aquarium', 'square', 'fountain', 'monument', 'obelisk',
  'observation_deck', 'market_hall', 'city_hall', 'courthouse', 'palace', 'planetarium', 'carousel', 'boardwalk',
  'beach', 'waterfall', 'landmark_building',
] as const;
export type Kind = typeof KINDS[number];

export interface Landmark {
  id: string; qid: string; name: string; kind: Kind; lat: number; lon: number;
  /** Footprint orientation in degrees, or null: the game takes it from the building or bridge in the map tiles. */
  rot: number | null;
  notability: number; links: number;
  facts: { height?: number; colour?: string; year?: number; osm?: string; description?: string };
}

// Checked in order; the first that matches a Wikidata type names the kind.
const RULES: [Kind, RegExp][] = [
  ['suspension_bridge', /suspension bridge/],
  ['arch_bridge', /arch bridge/],
  ['bridge', /\bbridge\b/],
  ['statue', /\bstatue\b/],
  ['lighthouse', /lighthouse/],
  ['castle', /\bcastle\b/],
  ['fort', /\bfort(ification|ress)?\b/],
  ['observation_deck', /observation (deck|tower)/],
  ['planetarium', /planetarium/],
  ['aquarium', /aquarium/],
  ['zoo', /\bzoo\b/],
  ['museum', /museum/],
  ['library', /library/],
  ['opera_house', /opera house/],
  ['concert_hall', /concert hall|performing arts|music venue/],
  ['theatre', /theat(re|er) building/],
  ['stadium', /stadium|baseball venue|tennis venue|football venue/],
  ['arena', /\barena\b|indoor arena|multi-purpose hall/],
  ['ferry_terminal', /ferry terminal/],
  ['station', /railway station|union station|station building|railway terminal|bus terminal/],
  ['airport', /\bairport\b/],
  ['pier', /\bpier\b/],
  ['boardwalk', /boardwalk/],
  ['carousel', /carousel/],
  ['market_hall', /market hall|covered market/],
  ['city_hall', /city hall/],
  ['courthouse', /courthouse/],
  ['palace', /\bpalace\b/],
  ['obelisk', /obelisk/],
  ['fountain', /fountain/],
  ['monument', /\bmonument\b|sculpture|triumphal arch/],
  ['skyscraper', /skyscraper|tower block/],
  ['tower', /\btower\b/],
  ['garden', /botanical garden|\bgarden\b/],
  ['park', /\bpark\b|urban park|elevated park|national park|state park/],
  ['island', /\bisland\b/],
  ['square', /\bsquare\b|\bplaza\b/],
  ['beach', /\bbeach\b/],
  ['waterfall', /waterfall/],
  ['landmark_building', /building complex|office building|built structure|museum building|bank building/],
];

// Anything with one of these types is left out, whatever else it is.
const SENSITIVE = /destroyed|proposed|demolished|former|defunct|attack|murder|accident|disaster|explosion|conflagration|battle|riot|protest|memorial|cemetery|grave|burial|mausoleum|church|cathedral|synagogue|mosque|temple|place of worship|diocese|chapel|basilica|hospital|prison|jail|police|military|embassy|consulate|school|university|college|campus|institute|academy|residential|apartment|^house$|(private|row|town|detached|family) ?house|mansion|hotel|restaurant|nightclub|\bbar\b|jazz club|\bstore\b|\bshop\b|shopping street|casino|political/;
// Organisation tags a public building often carries too (a museum is also a "publishing house"): they leave a place out
// only when nothing else says what it is.
const COMMERCIAL = /company|business|enterprise|corporation|headquarters|production|publishing|shopping|organi[sz]ation|foundation|exchange/;
// Places that are cities, districts or streets, events, organisations or works are not landmarks to draw.
const NOT_A_PLACE = /city|borough|neighbo(u)?rhood|district|county|metropol|settlement|community|village|town\b|township|street|avenue|thoroughfare|road\b|highway|tunnel|river|strait|bay\b|estuary|cove|subway|rapid transit|metro station|underground station|organization|organisation|foundation|festival|tournament|event|edition|exhibition|world's fair|photograph|film|television|series|language|company|network|society|agency|group|orchestra|draft/;
// Names known mainly as a brand or a person's business, and anything political.
const DENY_NAME = /\btrump\b|\bapple\b|\bgoogle\b|\bamazon\b|\bmacy|\bnike\b|\bdisney\b|\btimes building\b|\bhearst\b|\bbloomberg\b|\bcitigroup\b|\bbank of america\b/i;

export function kindOf(types: string[]): Kind | null {
  const t = types.map(s => s.toLowerCase());
  if (t.some(s => SENSITIVE.test(s))) return null;
  for (const [kind, re] of RULES) if (t.some(s => re.test(s))) return kind;
  return null;
}

/** Why a row is left out, or null if it is a landmark we may draw. */
export function excluded(r: WikiRow): string | null {
  const t = r.types.map(s => s.toLowerCase());
  if (DENY_NAME.test(r.name)) return 'brand, business or political name';
  if (/^Q\d+$/.test(r.name)) return 'no English name';
  if (t.some(s => /network|system$/.test(s))) return 'a network of places, not one place';
  if (Math.abs(r.lat - 40.7127753) < 1e-6 && Math.abs(r.lon + 74.0059728) < 1e-6) return "only the city's own coordinates";
  const bad = t.find(s => SENSITIVE.test(s));
  if (bad) return `sensitive or private (${bad})`;
  if (!kindOf(r.types)) {
    const why = t.find(s => COMMERCIAL.test(s) || NOT_A_PLACE.test(s));
    return why ? `not a single place to draw (${why})` : 'no drawable kind';
  }
  return null;
}

export const slug = (name: string) => name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 44) || 'place';

/** Distance in km between two points (haversine). */
export function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** The most notable landmarks within radiusKm of home, best first, with what was left out and why. */
export function pick(rows: WikiRow[], home: { lat: number; lon: number }, radiusKm: number, n: number) {
  const seen = new Map<string, WikiRow>();
  for (const r of rows) {               // one row per item: a place with two coordinates comes back twice
    const prev = seen.get(r.qid);
    if (!prev) seen.set(r.qid, { ...r });
    else prev.types = [...new Set([...prev.types, ...r.types])];
  }
  const kept: Landmark[] = [], left: { qid: string; name: string; why: string }[] = [], ids = new Set<string>();
  const top = Math.max(1, ...[...seen.values()].map(r => r.links));
  for (const r of [...seen.values()].sort((a, b) => b.links - a.links || a.name.localeCompare(b.name))) {
    // The Statue of Liberty and Liberty Island are one place on the map; Grand Central and the Chrysler Building, 200 m apart, are two.
    const big = kindOf(r.types) === 'island';
    const twin = kept.find(k => km(k, r) < (big || k.kind === 'island' ? 0.6 : 0.12));
    const why = km(home, r) > radiusKm ? 'too far' : excluded(r) ?? (twin ? `same spot as ${twin.name}` : null);
    if (why) { left.push({ qid: r.qid, name: r.name, why }); continue; }
    if (kept.length >= n) continue;
    let id = slug(r.name);
    if (ids.has(id)) id = `${id}-${r.qid.toLowerCase()}`.slice(0, 49);
    ids.add(id);
    const facts: Landmark['facts'] = {};
    if (r.height && r.height > 0 && r.height < 1000) facts.height = Math.round(r.height);
    if (r.colour) facts.colour = r.colour;
    if (r.year && r.year > 1000 && r.year <= 2100) facts.year = r.year;
    if (r.osm) facts.osm = r.osm;
    if (r.description) facts.description = r.description.slice(0, 160);
    kept.push({ id, qid: r.qid, name: r.name, kind: kindOf(r.types)!, lat: +r.lat.toFixed(5), lon: +r.lon.toFixed(5), rot: null,
      notability: +(Math.log(1 + r.links) / Math.log(1 + top)).toFixed(3), links: r.links, facts });
  }
  return { kept, left };
}
