// Map treasures (surprise stage e, docs/SURPRISES.md): mystery objects scattered on the real map around the car, at real
// public places (parks, playgrounds, libraries, museums). Families spot them and decide for themselves whether to go and
// get one. Juniper never directs anyone: no arrow, no route, no countdown, no "turn left". At most she remarks once when a
// rare one comes into view. Objects stay put for the whole trip; missing one costs nothing.
//
// Only with a real position (world.status().usable): without one, nothing is placed and nothing is collected.
// Nothing about where the car has been is kept: the objects live in memory for this trip only.

export type Rarity = 'common' | 'rare' | 'golden';
export interface TreasureConfig {
  /** Kinds of public place a treasure may sit at (places.json type ids). */
  places: string[];
  /** How many to keep around the car. */
  count: [number, number];
  /** How far out they go, in miles: Everywhere, and Nearby only. */
  radiusMiles: number;
  nearbyMiles: number;
  /** Collected when the car is this close, moving or parked. */
  collectMetres: number;
  /** Rarer ones sit further away: rare from this far, golden from this far (miles). */
  rareFrom: number;
  goldenFrom: number;
  /** Chances once far enough (0 to 1). */
  rareChance: number;
  goldenChance: number;
  /** Gems for each rarity. */
  gems: Record<Rarity, number>;
}
export const DEFAULTS: TreasureConfig = {
  places: ['park', 'playground', 'library', 'museum'], count: [6, 10], radiusMiles: 2, nearbyMiles: 0.5, collectMetres: 50,
  rareFrom: 0.4, goldenFrom: 0.9, rareChance: 0.25, goldenChance: 0.08, gems: { common: 2, rare: 5, golden: 10 },
};
export type Setting = 'off' | 'nearby' | 'everywhere';

export interface Place { lat: number; lon: number; type: string; name?: string | null }
export interface Treasure { id: string; lat: number; lon: number; type: string; name: string | null; rarity: Rarity; found: boolean; told: boolean }

const R = 3958.8, rad = Math.PI / 180;
export function miles(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const x = (b.lon - a.lon) * rad * Math.cos((a.lat + b.lat) / 2 * rad), y = (b.lat - a.lat) * rad;
  return R * Math.hypot(x, y);
}
export const cfg = (c: Partial<TreasureConfig> | null | undefined): TreasureConfig => ({ ...DEFAULTS, ...(c || {}), gems: { ...DEFAULTS.gems, ...(c?.gems || {}) } });

/** Pure: which new treasures to place, given the places nearby and the ones already out. */
export function scatter(o: { at: { lat: number; lon: number }; places: Place[]; have: Treasure[]; setting: Setting; config: TreasureConfig; rand: () => number }): Treasure[] {
  const c = o.config;
  if (o.setting === 'off') return [];
  const reach = o.setting === 'nearby' ? c.nearbyMiles : c.radiusMiles;
  const around = o.have.filter(t => !t.found && miles(o.at, t) <= reach).length;
  const want = Math.round(c.count[0] + (c.count[1] - c.count[0]) * o.rand()) - around;
  if (want <= 0) return [];
  const taken = (p: Place) => o.have.some(t => miles(t, p) < 0.1);   // one per place, spaced out
  const pool = o.places.filter(p => c.places.includes(p.type) && miles(o.at, p) <= reach && miles(o.at, p) > 0.05 && !taken(p));
  const out: Treasure[] = [];
  while (out.length < want && pool.length) {
    const p = pool.splice(Math.floor(o.rand() * pool.length), 1)[0];
    if (out.some(t => miles(t, p) < 0.1)) continue;
    const d = miles(o.at, p), r = o.rand();
    // rare and golden ones show the real place name, so only a named place can be one
    const rarity: Rarity = !p.name ? 'common' : d >= c.goldenFrom && r < c.goldenChance ? 'golden' : d >= c.rareFrom && r < c.goldenChance + c.rareChance ? 'rare' : 'common';
    out.push({ id: `${p.type}:${p.lat.toFixed(4)},${p.lon.toFixed(4)}`, lat: p.lat, lon: p.lon, type: p.type, name: p.name || null, rarity, found: false, told: false });
  }
  return out;
}

/** Pure: the first treasure the car has reached, if any. Moving or parked; speed plays no part. */
export function reached(at: { lat: number; lon: number }, list: Treasure[], metres: number): Treasure | null {
  return list.find(t => !t.found && miles(at, t) * 1609.34 <= metres) || null;
}
/** Pure: a rare or golden one that has just come into view (close enough to notice) and has not been mentioned yet. */
export function spotted(at: { lat: number; lon: number }, list: Treasure[], viewMiles = 0.35): Treasure | null {
  return list.find(t => !t.found && !t.told && t.rarity !== 'common' && miles(at, t) <= viewMiles) || null;
}

export const CSS = `
.mt{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;font-size:19px;background:#fff;box-shadow:0 2px 6px rgba(20,24,50,.3);
  border:2px solid #fff;position:relative;pointer-events:none}
.mt.rare{border:3px solid #1F5FD0;width:38px;height:38px}
.mt.golden{border:3px solid #F2B544;outline:3px solid #F2B544;outline-offset:3px;width:40px;height:40px}
.mt b{position:absolute;top:100%;left:50%;transform:translateX(-50%);margin-top:6px;white-space:nowrap;font:700 12px/1.2 Figtree,system-ui,sans-serif;
  color:#1F2440;background:rgba(255,255,255,.92);padding:2px 7px;border-radius:8px}
.mt.found{opacity:.35;filter:grayscale(1)}
`;
export const ICON: Record<Rarity, string> = { common: '🧰', rare: '💎', golden: '⭐' };
