// Landmark art on the map (Stage 2, flag landmark_art, docs/LANDMARKS.md). For each place the game shows the best
// art there is:
//   Tier A  a famous landmark's own sprite (approved in the Studio, published, shipped in content/landmarks.json)
//   Tier B  the illustration for its kind (about 40 kinds), with the place's real name
//   Tier C  the map style itself (Stage 1): nothing is added
// The pack comes with the build and is cached with the content, so it works offline.

export interface PackPlace { id: string; name: string; kind: string; lat: number; lon: number; rot: number | null; notability: number; anchor: number[]; day: string; night: string;
  fact?: string; spot?: string; more?: string; clips?: { fact?: string; spot?: string; more?: string } }
export interface PackKind { kind: string; art: { day: string; night: string; anchor?: number[] } }
export interface Pack { places: PackPlace[]; kinds: PackKind[] }
export type Tier = { tier: 'A'; place: PackPlace } | { tier: 'B'; kind: PackKind; name: string } | { tier: 'C' };

const R = Math.PI / 180;
const CACHE = 'groo-landmarks-1';

/** Network first, kept in the Cache API; without a network the last copy is used (the art works offline). */
export async function cachedFetch(url: string): Promise<Response> {
  try {
    const r = await fetch(url, { cache: 'no-cache', redirect: 'error' });
    if (r.ok) { try { (await caches.open(CACHE)).put(url, r.clone()); } catch { /* private mode: no cache */ } return r; }
    throw new Error(String(r.status));
  } catch (e) {
    const hit = await caches.open(CACHE).then(c => c.match(url)).catch(() => undefined);
    if (hit) return hit;
    throw e;
  }
}
export const loadPack = (url = 'content/landmarks.json'): Promise<Pack | null> => cachedFetch(url).then(r => r.json()).catch(() => null);
const metres = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
  Math.hypot((b.lat - a.lat) * 111_320, (b.lon - a.lon) * 111_320 * Math.cos(a.lat * R));
const same = (a: string, b: string) => a.toLowerCase().replace(/[^a-z0-9]/g, '') === b.toLowerCase().replace(/[^a-z0-9]/g, '');

// The map's own place classes (OpenMapTiles poi layer) that match a Tier B kind.
export const KIND_OF_CLASS: Record<string, string> = {
  museum: 'museum', library: 'library', theatre: 'theatre', stadium: 'stadium', attraction: 'landmark_building', castle: 'castle',
  monument: 'monument', zoo: 'zoo', aquarium: 'aquarium', lighthouse: 'lighthouse', railway: 'station', ferry_terminal: 'ferry_terminal',
  aerodrome: 'airport', park: 'park', garden: 'garden', fountain: 'fountain', beach: 'beach', waterfall: 'waterfall', town_hall: 'city_hall',
};

/** The best art for a place on the map: its own sprite if it is a published landmark (by name within 400 m, or within 60 m), else its kind's. */
export function tierFor(p: { name?: string; kind?: string; lat: number; lon: number }, pack: Pack): Tier {
  const near = pack.places.filter(l => metres(l, p) < 400);
  const a = near.find(l => (p.name && same(l.name, p.name)) || metres(l, p) < 60);
  if (a) return { tier: 'A', place: a };
  const k = p.kind && pack.kinds.find(x => x.kind === p.kind);
  if (k && p.name) return { tier: 'B', kind: k, name: p.name };
  return { tier: 'C' };
}

/** Tier A landmarks within reach of the view, most notable first, at most n. */
export function inView(pack: Pack, centre: { lat: number; lon: number }, radiusM: number, n = 12): PackPlace[] {
  return pack.places.filter(l => metres(l, centre) < radiusM).sort((a, b) => b.notability - a.notability).slice(0, n);
}

let shown: Pack | null = null;

/** The landmark drawn on the map nearest to a point, within `metres` (a landmark is discovered by driving past it). */
export function near(lat: number, lon: number, within = 500): PackPlace | null {
  let best: PackPlace | null = null, bd = within;
  for (const l of shown?.places ?? []) { const d = metres({ lat, lon }, l); if (d <= bd) { bd = d; best = l; } }
  return best;
}

/**
 * Adds the landmark layers: Tier A sprites standing on their spot with a name pill, Tier B illustrations on the map's
 * own places of a known kind. Sprites switch with day and night. Labels never cover the answer card (Stage 1 keeps
 * cards clear of labels already; these use the same collision as other labels).
 */
export function attachLandmarks(map: any, o: { mode: () => 'day' | 'night'; pack: Pack; base?: string }) {
  const { pack } = o, base = o.base ?? '';
  if (!pack.places.length && !pack.kinds.length) return;
  shown = pack;
  // Sprites load only when the map needs one (a landmark in view), so hundreds of landmarks cost nothing up front.
  const byId = new Map(pack.places.map(p => [p.id, p]));
  map.on('styleimagemissing', (e: { id: string }) => {
    const m = /^m2lm-(.+)-(day|night)$/.exec(e.id), l = m && byId.get(m[1]);
    if (l) void ensure(e.id, m![2] === 'night' ? l.night : l.day);
  });
  // A tap on a sprite opens its fact; index.html sets window.lmTap and allows it only while parked.
  map.on('click', 'landmark-art', (e: any) => {
    const l = pack.places.find(p => p.id === e.features?.[0]?.properties?.id);
    if (l) (window as any).lmTap?.(l);
  });
  const loaded = new Set<string>();
  const ensure = async (id: string, url: string) => {
    if (loaded.has(id) || map.hasImage(id)) return;
    loaded.add(id);
    try {
      if (new URL(base + url, location.href).origin !== location.origin) return;
      const bmp = await createImageBitmap(await (await cachedFetch(base + url)).blob());
      if (!map.hasImage(id)) map.addImage(id, bmp, { pixelRatio: 2 });
    } catch { loaded.delete(id); }
  };
  const layers = () => {
    const mode = o.mode();
    if (map.getSource('m2landmarks')) return;
    map.addSource('m2landmarks', { type: 'geojson', data: { type: 'FeatureCollection', features: pack.places.map(l => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: [l.lon, l.lat] },
      properties: { id: l.id, name: l.name, icon: `m2lm-${l.id}-${mode}`, rank: Math.round((1 - l.notability) * 100), off: [0, Math.round(128 * (1 - (l.anchor?.[1] ?? 0.86)))] } })) } });
    map.addLayer({ id: 'landmark-art', type: 'symbol', source: 'm2landmarks', minzoom: 12,
      layout: { 'icon-image': ['get', 'icon'], 'icon-anchor': 'bottom', 'icon-offset': ['get', 'off'], 'icon-allow-overlap': true,
        'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.35, 15, 0.7, 17, 1], 'symbol-sort-key': ['get', 'rank'],
        'icon-pitch-alignment': 'viewport', 'icon-rotation-alignment': 'viewport',
        'text-field': ['get', 'name'], 'text-font': ['Nunito Bold'], 'text-size': 12, 'text-anchor': 'top', 'text-offset': [0, 0.4], 'text-optional': true } ,
      paint: { 'text-color': mode === 'night' ? '#F3EEDF' : '#3B4A5A', 'text-halo-color': mode === 'night' ? '#16284A' : '#FFFDF6', 'text-halo-width': 2 } });
    if (pack.kinds.length && map.getLayer('poi-label')) {
      for (const k of pack.kinds) void ensure(`m2kind-${k.kind}-${mode}`, mode === 'night' ? k.art.night : k.art.day);
      const classes = Object.entries(KIND_OF_CLASS).filter(([, kind]) => pack.kinds.some(k => k.kind === kind));
      map.addLayer({ id: 'landmark-kinds', type: 'symbol', source: 'osm', 'source-layer': 'poi', minzoom: 15,
        filter: ['all', ['has', 'name'], ['in', ['get', 'class'], ['literal', classes.map(c => c[0])]]],
        layout: { 'icon-image': ['concat', 'm2kind-', ['match', ['get', 'class'], ...classes.flat(), 'none'], `-${mode}`], 'icon-anchor': 'bottom', 'icon-size': 0.55,
          'text-field': ['get', 'name'], 'text-font': ['Nunito Bold'], 'text-size': 11, 'text-anchor': 'top', 'text-optional': true },
        paint: { 'text-color': mode === 'night' ? '#F3EEDF' : '#3B4A5A', 'text-halo-color': mode === 'night' ? '#16284A' : '#FFFDF6', 'text-halo-width': 2 } });
    }
  };
  // The pack can arrive before or after the style loads, and a day/night switch replaces the style. A map that follows
  // the car is never idle, so check on load, on style changes and once a second until the layers are there.
  // Landmarks within 40 km of the middle of the map are fetched ahead, so they are there before they come into view.
  let lastNear = 0;
  const nearby = () => {
    if (Date.now() - lastNear < 5000) return;
    lastNear = Date.now();
    const c = map.getCenter?.(), mode = o.mode();
    if (c) for (const l of pack.places) if (metres({ lat: c.lat, lon: c.lng }, l) < 40000) void ensure(`m2lm-${l.id}-${mode}`, mode === 'night' ? l.night : l.day);
  };
  const add = () => { if (map.isStyleLoaded() && !map.getSource('m2landmarks')) { layers(); lastNear = 0; } nearby(); };
  add();
  map.on('load', add);
  map.on('moveend', nearby);
  map.on('styledata', () => setTimeout(add, 0));
  setInterval(add, 1000);
}
