// The map treasures' chests, drawn in the map itself (docs/SURPRISES.md): each chest is a small 3D object made of the
// same extruded shapes as the buildings, anchored to its real spot beside the road, so it tilts, turns, scales and moves
// with the map exactly as the buildings do. Never a screen-space icon, so it can never slide or float.
//
// Each has a soft ground shadow and a glow in its rarity's colour that shimmers slowly (never flashes), brightens as
// the car gets closer, and in the last 50 metres the chest wobbles. On contact it bursts open with a bounce, and gems
// arc out and land around the car. Rare and golden chests show the real place name and a soft beam of light.
//
// Size: a chest is about 24 metres across (a giant toy chest), and never smaller than about 76 pixels on screen, so
// it stays readable from the back seat when the map zooms out to keep several chests in view.
//
// Lighter version (the simple map, a slow screen, or reduced motion): no wobble and no gems drawn in the map; the
// glow and the opening still happen. Without a 3D map at all nothing is drawn, and the rest of the sequence still plays.
import { metres, WOBBLE_M, APPROACH_M, type Rarity, type Treasure } from './treasures';

export const LOOK: Record<Rarity, { body: string; lid: string; band: string; lock: string; glow: string; beam: number }> = {
  common: { body: '#9D352D', lid: '#CD5534', band: '#F4A239', lock: '#FFDB74', glow: '#FFD9A0', beam: 0 },
  rare: { body: '#23458C', lid: '#3C83BB', band: '#73D2DC', lock: '#FFDC79', glow: '#6FB6FF', beam: 6 },
  golden: { body: '#E7B030', lid: '#F7D15C', band: '#B07A12', lock: '#FFF6C8', glow: '#FFD84D', beam: 9 },
};
const GEMS = ['#FFAC18', '#FFD43B', '#FFBC40'];

type LngLat = [number, number];
export interface Part { part: string; color: string; base: number; height: number; ring: LngLat[] }
/** Pixels to metres at a zoom (MapLibre's 512-pixel tiles). */
export const mpp = (lat: number, zoom: number) => 40075016.686 * Math.cos(lat * Math.PI / 180) / (512 * 2 ** zoom);
/** A chest's width in metres: about 24 m, never under 76 px on screen. */
export const chestSize = (lat: number, zoom: number) => Math.max(24, 76 * mpp(lat, zoom));

/** A point some metres east and north of another. */
export function offset(lat: number, lon: number, east: number, north: number): LngLat {
  return [lon + east / (111320 * Math.cos(lat * Math.PI / 180)), lat + north / 110540];
}
function star(lat: number, lon: number, r: number): LngLat[] {
  const ring: LngLat[] = [];
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5, d = i % 2 ? r * 0.48 : r;
    ring.push(offset(lat, lon, -Math.sin(a) * d, Math.cos(a) * d));
  }
  return [...ring, ring[0]];
}
/** A rectangle w × d metres centred (cx, cy) in the chest's own frame (x across, y along), turned to `deg` (clockwise from north). */
function box(lat: number, lon: number, deg: number, cx: number, cy: number, w: number, d: number): LngLat[] {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const pts = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2], [-w / 2, -d / 2]];
  return pts.map(([x, y]) => { const X = cx + x, Y = cy + y; return offset(lat, lon, X * c + Y * s, -X * s + Y * c); });
}
function ellipse(lat: number, lon: number, deg: number, rx: number, ry: number, dx = 0, dy = 0): LngLat[] {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), out: LngLat[] = [];
  for (let i = 0; i <= 20; i++) { const t = i / 20 * Math.PI * 2, X = dx + Math.cos(t) * rx, Y = dy + Math.sin(t) * ry; out.push(offset(lat, lon, X * c + Y * s, -X * s + Y * c)); }
  return out;
}

/**
 * Pure: the shapes of one chest. size in metres; wobble in degrees; open 0 (shut) to 1 (lid flown off); bounce is the
 * body's height factor (1 at rest). The chest sits square to the road it is beside.
 */
export function chestParts(t: { lat: number; lon: number; rarity: Rarity; angle?: number }, size: number, o: { wobble?: number; open?: number; bounce?: number } = {}): Part[] {
  const L = LOOK[t.rarity], W = size, D = size * 0.62, deg = (t.angle ?? 0) + (o.wobble ?? 0), b = o.bounce ?? 1, open = o.open ?? 0;
  const P = (part: string, color: string, base: number, height: number, ring: LngLat[]): Part => ({ part, color, base, height, ring });
  const body = 0.5 * W * b, lift = open * 1.5 * W, lidTop = body + 0.17 * W;
  const parts: Part[] = [
    P('shadow', '#1A1430', 0, 0, ellipse(t.lat, t.lon, deg, W * 0.62, D * 0.72, W * 0.1, -D * 0.1)),
    P('body', L.body, 0, body, box(t.lat, t.lon, deg, 0, 0, W, D)),
    P('band', L.band, 0, body + 0.02 * W, box(t.lat, t.lon, deg, -0.3 * W, 0, 0.11 * W, D * 1.05)),
    P('band', L.band, 0, body + 0.02 * W, box(t.lat, t.lon, deg, 0.3 * W, 0, 0.11 * W, D * 1.05)),
    P('rim', L.lock, body * 0.91, body, box(t.lat, t.lon, deg, 0, 0, W * 1.03, D * 1.1)),
    P('foot',L.band,0,W*.065,box(t.lat,t.lon,deg,0,0,W*1.04,D*1.06)),
  ];
  for(const side of [-1,1]){
    parts.push(P('lock',L.lock,body*.51,body*1.1,box(t.lat,t.lon,deg,0,side*D*.55,W*.235,D*.09)));
    parts.push(P('keyhole','#381D29',body*.62,body*.9,box(t.lat,t.lon,deg,0,side*D*.61,W*.064,D*.05)));
  }
  if(open<1){
    // Stepped curved lid with wraparound brass straps and a recessed lock.
    for(const [lo,hi,depth] of [[-.17,0,1.04],[0,.087,.91],[.087,.138,.67],[.138,.16,.42]]){
      const z=lidTop+lift;
      parts.push(P('lid',L.lid,z+lo*W,z+hi*W,box(t.lat,t.lon,deg,0,0,W*1.025,D*depth)));
      for(const side of [-1,1])parts.push(P('lidband',L.band,z+lo*W,z+(hi+.012)*W,
        box(t.lat,t.lon,deg,side*W*.3,0,W*.115,D*(depth+.045))));
    }
    parts.push(P('badge',L.lock,lidTop+lift+W*.16,lidTop+lift+W*.18,star(t.lat,t.lon,W*.18)));
  }
  if (L.beam) parts.push(P('beam', L.glow, lidTop, lidTop + L.beam * W, box(t.lat, t.lon, deg, 0, 0, W * 0.45, D * 0.45)));
  return parts;
}

/** Pure: where each gem is during the burst (u from 0 to 1): an arc from the open chest to a spot around the car. */
export function gemArc(from: { lat: number; lon: number }, to: { lat: number; lon: number }, u: number, size: number, top: number) {
  const k = Math.min(1, Math.max(0, u)), lat = from.lat + (to.lat - from.lat) * k, lon = from.lon + (to.lon - from.lon) * k;
  const base = top * (1 - k) + size * 2.4 * 4 * k * (1 - k);
  return { lat, lon, base };
}

// ---------------------------------------------------------------- drawing them in MapLibre
const SRC = 'groo-chests', PTS = 'groo-chest-pts';
type Map = any;   // maplibregl.Map, from the page

/** The chests layer on the page's map. Everything is optional: with no map it quietly does nothing. */
export function chestLayer(o: {
  map: () => Map | null;
  /** The lighter version: the simple map, a slow screen or reduced motion. */
  light: () => boolean;
  /** Where the car is now (for the glow, the wobble and where the gems land). */
  car: () => { lat: number; lon: number } | null;
}) {
  let list: Treasure[] = [], dirty = true, lastSize = 0, installedOn: Map | null = null, raf = 0, lastGlow = 0;
  const bursts = new Map<string, { chest:Treasure; t0: number; land: Array<{ lat: number; lon: number }>; done: () => void }>();
  const phase = (id: string) => { let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0; return (h % 628) / 100; };

  function install(map: Map) {
    if (map.getSource(SRC)) return;
    map.addSource(SRC, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addSource(PTS, { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, promoteId: 'id' });
    map.addLayer({ id: 'gc-glow', type: 'circle', source: PTS, paint: {
      'circle-pitch-alignment': 'map', 'circle-pitch-scale': 'map', 'circle-blur': 1, 'circle-color': ['get', 'glow'],
      'circle-radius': ['coalesce', ['feature-state', 'r'], 30], 'circle-opacity': ['coalesce', ['feature-state', 'g'], 0.4] } });
    map.addLayer({ id: 'gc-shadow', type: 'fill', source: SRC, filter: ['==', ['get', 'part'], 'shadow'], paint: { 'fill-color': '#1A1430', 'fill-opacity': 0.22 } });
    map.addLayer({ id: 'gc-body', type: 'fill-extrusion', source: SRC, filter: ['!', ['in', ['get', 'part'], ['literal', ['shadow', 'beam']]]], paint: {
      'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'height'], 'fill-extrusion-opacity': 1 } });
    map.addLayer({ id: 'gc-beam', type: 'fill-extrusion', source: SRC, filter: ['==', ['get', 'part'], 'beam'], paint: {
      'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'height'], 'fill-extrusion-opacity': 0.26 } });
    map.addLayer({ id: 'gc-name', type: 'symbol', source: PTS, filter: ['has', 'name'], layout: {
      'text-field': ['get', 'name'], 'text-font': ['Nunito Bold'], 'text-size': 19, 'text-anchor': 'bottom', 'text-offset': [0, -2.6],
      'text-max-width': 10, 'text-allow-overlap': true, 'text-pitch-alignment': 'viewport', 'text-rotation-alignment': 'viewport' },
      paint: { 'text-color': '#1F2440', 'text-halo-color': '#FFFFFF', 'text-halo-width': 3 } });
    installedOn = map; dirty = true;
  }
  function ready(): Map | null {
    const map = o.map();
    if (!map || !map.isStyleLoaded?.()) return map && map.getSource?.(SRC) ? map : null;
    try { if (installedOn !== map || !map.getSource(SRC)) install(map); } catch { return null; }   // a new style drops our layers: add them again
    return map;
  }

  function draw(now: number) {
    const map = ready(); if (!map) return;
    const at = o.car(), z = map.getZoom(), lat = list[0]?.lat ?? at?.lat ?? 0, size = chestSize(lat, z), light = o.light();
    const wobbling = !light && !!at && list.some(t => !t.found && metres(at, t) <= WOBBLE_M);
    if (Math.abs(size - lastSize) / (lastSize || 1) > 0.04) { lastSize = size; dirty = true; }
    if (dirty || wobbling || bursts.size) {
      const feats: any[] = [], pts: any[] = [];
      for (const t of [...list,...Array.from(bursts.values(),b=>b.chest)]) {
        const b = bursts.get(t.id);
        if (t.found && !b) continue;
        let shape: { wobble?: number; open?: number; bounce?: number } = {};
        if (b) {
          const u = (now - b.t0) / 1000;
          shape = light ? { open: u > 0.25 ? 1 : 0 } : { open: Math.min(1, Math.max(0, (u - 0.12) / 0.45)), bounce: 1 + 0.22 * Math.sin(Math.PI * Math.min(1, u / 0.35)) * (u < 0.35 ? 1 : 0) };
          if (!light) b.land.forEach((p, i) => {
            const g = gemArc(t, p, (u - 0.15 - i * 0.025) / 0.8, size, size * 0.8), s = size * 0.2;
            if (u > 0.15 + i * 0.025 && u < 1.9) feats.push({ type: 'Feature', properties: { part: 'gem', color: GEMS[i % GEMS.length], base: g.base, height: g.base + s }, geometry: { type: 'Polygon', coordinates: [star(g.lat, g.lon, s * 0.72)] } });
          });
          if (now - b.t0 > 2000) { b.done(); continue; }
        } else if (wobbling && at && metres(at, t) <= WOBBLE_M) {
          shape = { wobble: 7 * Math.sin(now / 1000 * Math.PI * 2 * 1.4) };   // a gentle rock, about once a second
        }
        for (const p of chestParts(t, size, shape)) feats.push({ type: 'Feature', properties: { part: p.part, color: p.color, base: p.base, height: p.height }, geometry: { type: 'Polygon', coordinates: [p.ring] } });
        if (!t.found) pts.push({ type: 'Feature', properties: { id: t.id, glow: LOOK[t.rarity].glow, ...(t.rarity !== 'common' && t.name ? { name: t.name } : {}) }, geometry: { type: 'Point', coordinates: [t.lon, t.lat] } });
      }
      map.getSource(SRC)?.setData({ type: 'FeatureCollection', features: feats });
      if (dirty) map.getSource(PTS)?.setData({ type: 'FeatureCollection', features: pts });
      dirty = false;
    }
    // the glow: brighter as the car comes closer, with a slow shimmer (about 2.6 seconds a breath; nothing flashes)
    // On Simple, slow or reduced-motion screens the paint defaults give a
    // static glow. Animating it would redraw the whole map even while parked.
    if (!light && now - lastGlow > 140) {
      lastGlow = now;
      const px = size / mpp(lat, z);
      for (const t of list) if (!t.found) {
        const near = at ? Math.max(0, 1 - metres(at, t) / APPROACH_M) : 0, shimmer = 0.88 + 0.12 * Math.sin(now / 2600 * Math.PI * 2 + phase(t.id));
        try { map.setFeatureState({ source: PTS, id: t.id }, { g: Math.min(0.95, (0.55 + 0.4 * near) * shimmer), r: px * (1.35 + 0.6 * near) }); } catch { /* not drawn yet */ }
      }
      if(list.some(t=>!t.found&&t.rarity!=='common'))try { map.setPaintProperty('gc-beam', 'fill-extrusion-opacity', 0.26 + 0.08 * Math.sin(now / 3200 * Math.PI * 2)); } catch { /* not there */ }
    }
  }
  function loop() { raf = 0; try { draw(performance.now()); } catch { /* the map went away: try next frame */ } if (list.some(t => !t.found) || bursts.size) schedule(); }
  function schedule() { if (!raf) raf = (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (f: FrameRequestCallback) => setTimeout(() => f(performance.now()), 100) as unknown as number)(loop); }

  return {
    /** The chests to draw (the found ones go, unless they are bursting). */
    set(next: Treasure[]) { list = next.filter(t=>!t.found); dirty = true; schedule(); },
    /** The chest bursts open: lid off with a bounce, gems arc out to land around the car. Resolves after about 2 s. */
    burst(t: Treasure, award=0): Promise<void> {
      const at = o.car() ?? t, land: Array<{ lat: number; lon: number }> = [];
      const count=Math.max(0,Math.min(10,Math.floor(award)));
      for (let i = 0; i < count; i++) { const a = i / count * Math.PI * 2 + 0.4, r = 17; const [lon, lat] = offset(at.lat, at.lon, Math.cos(a) * r, Math.sin(a) * r); land.push({ lat, lon }); }
      dirty = true; schedule();
      if (!ready()) return Promise.resolve();
      // Completion must not depend on a future animation frame or GPS fix.
      bursts.get(t.id)?.done();
      return new Promise<void>(resolve=>{
        const done=()=>{
          clearTimeout(timeout);
          bursts.delete(t.id); dirty=true; schedule(); resolve();
        };
        const timeout=setTimeout(done,2100);
        bursts.set(t.id,{chest:t,t0:performance.now(),land,done});
      });
    },
    /** Where a chest is on screen now (for the opening), or null. */
    screen(p: { lat: number; lon: number }): { x: number; y: number } | null { const m = ready(); if (!m) return null; const q = m.project([p.lon, p.lat]); return { x: q.x, y: q.y }; },
    /** How many chest shapes are drawn now (tests). */
    drawn(): number { const m = o.map(); try { return m?.getSource(PTS) ? (m.querySourceFeatures(PTS) ?? []).length : 0; } catch { return 0; } },
  };
}

/**
 * The driving zoom that keeps at least three chests (or all there are, if fewer) on screen: the closest zoom from 17
 * down to 14 at which that many project inside the map, leaving room for the pills at the top. 99 when there are none.
 * Uses the map's own projection: at a zoom Δ higher, a point's offset from the centre grows by 2^Δ.
 */
export function zoomToFit(map: Map, list: Array<{ lat: number; lon: number }>, want = 3): number {
  if (!map || !list.length) return 99;
  const c = map.getCenter(), z = map.getZoom(), el = map.getContainer(), W = el.clientWidth, H = el.clientHeight;
  const need = Math.min(want, list.length);
  let best = 14, bestN = -1;
  for (let zz = 17; zz >= 14 - 1e-9; zz -= 0.25) {
    const k = 2 ** (zz - z);
    let n = 0;
    for (const p of list) {
      const q = map.project([c.lng + (p.lon - c.lng) * k, c.lat + (p.lat - c.lat) * k]);
      if (q.x > 40 && q.x < W - 40 && q.y > H * 0.14 && q.y < H - 30) n++;
    }
    if (n >= need) return zz;
    if (n > bestN) { bestN = n; best = zz; }
  }
  return bestN > 0 ? best : 99;
}
