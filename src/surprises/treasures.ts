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
  /** Collected when the car comes this close (metres), at any speed: the whole stretch driven since the last fix counts,
   *  so a fast car never skips one, and it forgives GPS drift. */
  collectMetres: number;
  /** Rarer ones sit further away: rare from this far, golden from this far (miles). */
  rareFrom: number;
  goldenFrom: number;
  /** rareChance: the chance of a second rare one (there is one when a named place is far enough). goldenChance: the
   *  chance a golden one is out when none is (never more than one). Both 0 to 1. */
  rareChance: number;
  goldenChance: number;
  /** Common ones prefer places within this many miles. */
  nearMiles: number;
  /** Gems for each rarity. */
  gems: Record<Rarity, number>;
}
export const DEFAULTS: TreasureConfig = {
  places: ['park', 'playground', 'library', 'museum'], count: [6, 10], radiusMiles: 2, nearbyMiles: 0.5, collectMetres: 30,
  rareFrom: 0.4, goldenFrom: 0.9, rareChance: 0.5, goldenChance: 0.6, nearMiles: 0.8, gems: { common: 2, rare: 5, golden: 10 },
};
/** The approach: sparkles and Juniper noticing it from this far (metres); the chest wobbles in the last WOBBLE metres. */
export const APPROACH_M = 300, WOBBLE_M = 50;
export type Setting = 'off' | 'nearby' | 'everywhere';

export interface Place { lat: number; lon: number; type: string; name?: string | null; angle?: number }
export interface Treasure { id: string; lat: number; lon: number; type: string; name: string | null; rarity: Rarity; found: boolean; told: boolean;
  /** Which way the road runs here (degrees), so the chest sits square to it. */
  angle?: number;
  /** Juniper has noticed it on the approach. */
  near?: boolean;
  /** Reached, and still being opened on the map. */
  opening?: boolean }

const R = 3958.8, rad = Math.PI / 180;
export function miles(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const x = (b.lon - a.lon) * rad * Math.cos((a.lat + b.lat) / 2 * rad), y = (b.lat - a.lat) * rad;
  return R * Math.hypot(x, y);
}
export const metres = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => miles(a, b) * 1609.34;

type Point = { lat: number; lon: number };
/** Stage a test chest ahead of the simulated car. The sample bridge spans
 * 1.5 km between vertices, so the closest vertex may be far behind us. */
export function driveSpot(at: Point, route: Point[], ahead = 420) {
  const scale = Math.cos(at.lat * rad);
  let closest = Infinity, start = 0, left = ahead;
  for (let i = 1; i < route.length; i++) {
    const a = route[i-1], b = route[i];
    const x = (b.lon-a.lon)*scale, y = b.lat-a.lat;
    const d2 = x*x+y*y;
    if (!d2) continue;
    const u = (at.lon-a.lon)*scale, v = at.lat-a.lat;
    const f = Math.max(0, Math.min(1, (x*u+y*v)/d2));
    const gap = Math.hypot(u-f*x, v-f*y);
    if (gap < closest) {
      closest = gap;
      start = i-1;
      left = ahead + f*metres(a,b);
    }
  }
  for (let i = start; i+1 < route.length; i++) {
    const a = route[i], b = route[i+1], length = metres(a,b);
    if (length > 0 && length >= left) {
      const f = left/length;
      return { lat: a.lat+(b.lat-a.lat)*f, lon: a.lon+(b.lon-a.lon)*f, angle: bearing(a,b) };
    }
    left -= length;
  }
  return null;
}
export const cfg = (c: Partial<TreasureConfig> | null | undefined): TreasureConfig => ({ ...DEFAULTS, ...(c || {}), gems: { ...DEFAULTS.gems, ...(c?.gems || {}) } });

/**
 * Pure: which new treasures to place, given the places nearby and the ones already out. Mostly common ones close by,
 * a rare one or two further off (rareFrom and beyond), and at most one golden one, far enough to be a real detour.
 * Rare and golden ones only at a place the map names: they show its name.
 */
export function scatter(o: { at: { lat: number; lon: number }; places: Place[]; have: Treasure[]; setting: Setting; config: TreasureConfig; rand: () => number }): Treasure[] {
  const c = o.config;
  if (o.setting === 'off') return [];
  const reach = o.setting === 'nearby' ? c.nearbyMiles : c.radiusMiles;
  const out_ = o.have.filter(t => !t.found && miles(o.at, t) <= reach);
  let want = Math.round(c.count[0] + (c.count[1] - c.count[0]) * o.rand()) - out_.length;
  if (want <= 0) return [];
  const taken = (p: Place) => o.have.some(t => miles(t, p) < 0.1);   // one per place, spaced out
  const pool = o.places.filter(p => c.places.includes(p.type) && miles(o.at, p) <= reach && miles(o.at, p) > 0.05 && !taken(p));
  const out: Treasure[] = [];
  const free = (p: Place) => !out.some(t => miles(t, p) < 0.1);
  const add = (p: Place, rarity: Rarity) => {
    pool.splice(pool.indexOf(p), 1);
    out.push({ id: `${p.type}:${p.lat.toFixed(4)},${p.lon.toFixed(4)}`, lat: p.lat, lon: p.lon, type: p.type, name: p.name || null, rarity, found: false, told: false, ...(p.angle != null ? { angle: p.angle } : {}) });
    want--;
  };
  const pick = (list: Place[]) => list.length ? list[Math.floor(o.rand() * list.length)] : null;
  const count = (r: Rarity) => out_.filter(t => t.rarity === r).length + out.filter(t => t.rarity === r).length;
  // golden: at most one out at a time, a real detour away
  if (want > 0 && count('golden') === 0 && o.rand() < c.goldenChance) {
    const p = pick(pool.filter(p => p.name && miles(o.at, p) >= c.goldenFrom && free(p)));
    if (p) add(p, 'golden');
  }
  // rare: one, sometimes two, further off
  const total = out_.length + want, second = o.rand() < c.rareChance && total - count('golden') - 2 > total / 2;   // common ones stay the most
  const rares = Math.max(0, 1 + (second ? 1 : 0) - count('rare'));
  for (let i = 0; i < rares && want > 0; i++) {
    const p = pick(pool.filter(p => p.name && miles(o.at, p) >= c.rareFrom && free(p)));
    if (p) add(p, 'rare');
  }
  // Reserve a slot for the closest eligible place, even if a large park
  // or many far-away places would otherwise dominate a random draw.
  if(want>0&&!out_.some(t=>miles(o.at,t)<.2)){
    const first=pool.filter(free).sort((a,b)=>miles(o.at,a)-miles(o.at,b))[0];
    if(first&&miles(o.at,first)<=c.nearMiles)add(first,'common');
  }
  // the rest are common, close places first
  while (want > 0 && pool.length) {
    const near = pool.filter(p => miles(o.at, p) <= Math.min(reach, c.nearMiles) && free(p));
    const p = pick(near.length ? near : pool.filter(free));
    if (!p) break;
    add(p, 'common');
  }
  return out;
}

/** Pure: the first treasure the car has reached, if any. Moving or parked; speed plays no part. */
export function reached(at: { lat: number; lon: number }, list: Treasure[], m: number): Treasure | null {
  return list.find(t => !t.found && metres(at, t) <= m) || null;
}
/** Pure: the first treasure within m metres of the stretch driven from `from` to `to` (so a fast car never skips one). */
export function reachedAlong(from: { lat: number; lon: number } | null, to: { lat: number; lon: number }, list: Treasure[], m: number): Treasure | null {
  if (!from || metres(from, to) > 2000) return reached(to, list, m);   // a jump (a tunnel, a lost fix): only where the car is now
  const k = Math.cos(to.lat * rad) * 111320, ax = from.lon * k, ay = from.lat * 110540, bx = to.lon * k, by = to.lat * 110540;
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1;
  return list.find(t => {
    if (t.found) return false;
    const px = t.lon * k, py = t.lat * 110540, f = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l));
    return Math.hypot(px - (ax + f * dx), py - (ay + f * dy)) <= m;
  }) || null;
}
/** Pure: a rare or golden one that has just come into view (close enough to notice) and has not been mentioned yet. */
export function spotted(at: { lat: number; lon: number }, list: Treasure[], viewMiles = 0.35): Treasure | null {
  return list.find(t => !t.found && !t.told && t.rarity !== 'common' && miles(at, t) <= viewMiles) || null;
}
/** Pure: a chest the car is now approaching (within APPROACH_M, getting closer) that Juniper has not noticed yet. */
export function approaching(at: { lat: number; lon: number }, prev: { lat: number; lon: number } | null, list: Treasure[]): Treasure | null {
  return list.find(t => !t.found && !t.near && metres(at, t) <= APPROACH_M && (!prev || metres(prev, t) > metres(at, t))) || null;
}

export function bearing(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const y = Math.sin((b.lon - a.lon) * rad) * Math.cos(b.lat * rad);
  const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lon - a.lon) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}
/** A rough side, never a direction to drive: "just ahead of us", "a little to our left", "behind us". */
export function side(at: { lat: number; lon: number }, heading: number | null, t: { lat: number; lon: number }): string {
  if (heading == null) return 'somewhere near us';
  const rel = ((bearing(at, t) - heading + 540) % 360) - 180, a = Math.abs(rel), lr = rel < 0 ? 'left' : 'right';
  return a < 20 ? 'just ahead of us' : a < 60 ? `a little to our ${lr}` : a < 125 ? `over to our ${lr}` : 'behind us';
}
const PLAIN: Record<string, string> = { park: 'a park', playground: 'a playground', library: 'a library', museum: 'a museum' };
const WHERE = /\b(where|which|find)\b.*\b(chests?|treasures?|golden|gold (one|chest|treasure)|rare (one|chest|treasure)|shiny (one|chest|treasure))\b|\b(nearest|closest) (chest|treasure)/i;
/**
 * Pure: a rider asked "Where's the golden one?" or "Where's the nearest chest?". Juniper answers with the place and a
 * rough side ("near Maple Park, a little to our left"), never turn-by-turn. null when the words are not that question.
 */
export function whereIs(text: string, at: { lat: number; lon: number } | null, heading: number | null, list: Treasure[]):
  { text: string; clip?: string } | null {
  if (!WHERE.test(text)) return null;
  const want: Rarity | null = /gold/i.test(text) ? 'golden' : /\b(rare|shiny)\b/i.test(text) ? 'rare' : null;
  const live = list.filter(t => !t.found && (!want || t.rarity === want));
  if (!at || !live.length) return want === 'golden' ? { text: 'I can\'t see a golden one right now. Keep your eyes peeled!', clip: 'chest_where_none_golden' }
    : { text: 'I can\'t see a chest right now. Keep watching the map!', clip: 'chest_where_none' };
  const t = live.reduce((a, b) => (miles(at, b) < miles(at, a) ? b : a));
  const d = miles(at, t), how = d < 0.25 ? 'very close' : d < 1 ? 'not far' : 'quite far away';
  const who = want === 'golden' ? 'The golden one' : want === 'rare' ? 'The blue one' : 'The nearest chest';
  const where = t.name ? `near ${t.name}` : `by ${PLAIN[t.type] ?? 'a public place'}`;
  return { text: `${who} is ${where}, ${side(at, heading, t)}, ${how}.` };
}

export const ICON: Record<Rarity, string> = { common: '🧰', rare: '💎', golden: '⭐' };
