import { describe, it, expect } from 'vitest';
import { driveSpot, metres, scatter, reached, spotted, miles, cfg, DEFAULTS, type Place, type Treasure } from '../../src/surprises/treasures';
import { createRng } from '../../src/engine/rng';

const at = { lat: 37.8044, lon: -122.2712 };
// A grid of places around the car, about 0.15 miles apart, out to about 2.5 miles.
const places: Place[] = [];
const kinds = ['park', 'playground', 'library', 'museum', 'school', 'fire_station'];
for (let i = -16; i <= 16; i++) for (let j = -16; j <= 16; j++) places.push({ lat: at.lat + i * 0.0022, lon: at.lon + j * 0.0027, type: kinds[(i * 7 + j * 13 + 400) % kinds.length], name: `Place ${i},${j}` });

describe('map treasures', () => {
  it('places 6 to 10 at allowed public places within reach, spaced out', () => {
    const t = scatter({ at, places, have: [], setting: 'everywhere', config: DEFAULTS, rand: createRng(3).next });
    expect(t.length).toBeGreaterThanOrEqual(6); expect(t.length).toBeLessThanOrEqual(10);
    for (const x of t) {
      expect(DEFAULTS.places).toContain(x.type);
      expect(miles(at, x)).toBeLessThanOrEqual(2);
      for (const y of t) if (y !== x) expect(miles(x, y)).toBeGreaterThanOrEqual(0.1);
    }
  });
  it('never at a school, a fire station or anywhere not on the list', () => {
    for (let s = 1; s < 20; s++) for (const x of scatter({ at, places, have: [], setting: 'everywhere', config: DEFAULTS, rand: createRng(s).next })) expect(['school', 'fire_station']).not.toContain(x.type);
  });
  it('rarer ones sit further away', () => {
    const all: Treasure[] = [];
    for (let s = 1; s < 80; s++) all.push(...scatter({ at, places, have: [], setting: 'everywhere', config: DEFAULTS, rand: createRng(s).next }));
    for (const x of all.filter(x => x.rarity === 'rare')) expect(miles(at, x)).toBeGreaterThanOrEqual(DEFAULTS.rareFrom);
    for (const x of all.filter(x => x.rarity === 'golden')) expect(miles(at, x)).toBeGreaterThanOrEqual(DEFAULTS.goldenFrom);
    expect(all.some(x => x.rarity === 'rare')).toBe(true);
    expect(all.filter(x => x.rarity === 'common').length).toBeGreaterThan(all.length / 2);
  });
  it('a place with no name on the map is only ever a common one (rare and golden show the real name)', () => {
    const unnamed = places.map(p => ({ ...p, name: null }));
    for (let s = 1; s < 40; s++) expect(scatter({ at, places: unnamed, have: [], setting: 'everywhere', config: DEFAULTS, rand: createRng(s).next }).every(x => x.rarity === 'common')).toBe(true);
  });
  it('Nearby only keeps them close; Off places none', () => {
    const near = scatter({ at, places, have: [], setting: 'nearby', config: DEFAULTS, rand: createRng(4).next });
    expect(near.length).toBeGreaterThan(0);
    for (const x of near) expect(miles(at, x)).toBeLessThanOrEqual(DEFAULTS.nearbyMiles);
    expect(scatter({ at, places, have: [], setting: 'off', config: DEFAULTS, rand: createRng(4).next })).toEqual([]);
  });
  it('tops up only to the count, and never twice at one place', () => {
    const rand = createRng(5).next, first = scatter({ at, places, have: [], setting: 'everywhere', config: cfg({ count: [8, 8] }), rand });
    expect(scatter({ at, places, have: first, setting: 'everywhere', config: cfg({ count: [8, 8] }), rand })).toEqual([]);
    const more = scatter({ at, places, have: first, setting: 'everywhere', config: cfg({ count: [12, 12] }), rand });
    expect(more.length).toBe(4);
    for (const m of more) for (const f of first) expect(miles(m, f)).toBeGreaterThanOrEqual(0.1);
  });
  it('collected within 50 metres, moving or parked; never twice', () => {
    const t: Treasure = { id: 'x', lat: at.lat + 0.0003, lon: at.lon, type: 'park', name: null, rarity: 'common', found: false, told: false };
    expect(reached(at, [t], 50)).toBe(t);
    expect(reached({ lat: at.lat - 0.001, lon: at.lon }, [t], 50)).toBeNull();
    t.found = true;
    expect(reached(at, [t], 50)).toBeNull();
  });
  it('Juniper mentions a rare one once, when it comes into view; never a common one', () => {
    const r: Treasure = { id: 'r', lat: at.lat + 0.004, lon: at.lon, type: 'park', name: 'Lake Park', rarity: 'rare', found: false, told: false };
    const c: Treasure = { ...r, id: 'c', rarity: 'common' };
    expect(spotted(at, [c])).toBeNull();
    expect(spotted(at, [r])).toBe(r);
    r.told = true;
    expect(spotted(at, [r])).toBeNull();
  });
});

describe('staged drive chests', () => {
  const a = {lat:37.81,lon:-122.48}, b = {...a,lat:37.824};
  it('stays 420 metres ahead on either side of the midpoint of a long bridge', () => {
    for (const lat of [37.815,37.8169,37.8171,37.818]) {
      const car = {...a,lat};
      const spot = driveSpot(car,[a,a,b])!;
      expect(spot.lat).toBeGreaterThan(lat);
      expect(metres(car,spot)).toBeCloseTo(420,2);
    }
  });
  it('carries the remaining distance around a bend and ignores duplicate points', () => {
    const car = {...a,lat:37.822};
    const spot = driveSpot(car,[a,b,b,{...b,lon:-122.47}])!;
    expect(spot.lat).toBe(b.lat);
    expect(spot.lon).toBeGreaterThan(b.lon);
    expect(metres(car,b)+metres(b,spot)).toBeCloseTo(420,2);
    expect(driveSpot(car,[a,b])).toBeNull();
  });
});
