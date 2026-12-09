// The sharper map joins a bridge drawn as two carriageways into one deck (src/mapstyle/bridges.ts).
import { describe, it, expect } from 'vitest';
import { bridgesFrom, stitch } from '../../src/mapstyle/bridges';

const LAT = 37.82, kx = 111320 * Math.cos(LAT * Math.PI / 180), ky = 110540;
// A line north from (x, 0) in metres, as [lon, lat], in pieces of `step` metres.
const north = (x: number, metres: number, step = 50): [number, number][] =>
  Array.from({ length: Math.floor(metres / step) + 1 }, (_, i) => [-122.478 + x / kx, LAT + (i * step) / ky]);
// Only the bridges themselves (long bridges also get tower points).
const decks = (...a: Parameters<typeof bridgesFrom>) => bridgesFrom(...a).filter(f => f.geometry.type === 'LineString') as (ReturnType<typeof bridgesFrom>[number] & { geometry: { type: 'LineString'; coordinates: [number, number][] } })[];

describe('bridges on the sharper map', () => {
  it('two carriageways side by side become one bridge along their middle', () => {
    const out = decks([{ coords: north(0, 2000), cls: 'motorway' }, { coords: north(25, 2000), cls: 'motorway' }], LAT);
    expect(out).toHaveLength(1);
    expect(out[0].properties.merged).toBe(true);
    const mid = out[0].geometry.coordinates[5][0];
    expect((mid - -122.478) * kx).toBeCloseTo(12.5, 0);   // halfway between the two
    const mpp17 = 40075016.686 * Math.cos(LAT * Math.PI / 180) / (512 * 2 ** 17);
    expect(out[0].properties.sep17).toBeCloseTo(25 / mpp17, 0);   // the gap in pixels at zoom 17, so the deck covers both
  });
  it('a bridge with one line stays as it is', () => {
    const out = decks([{ coords: north(0, 600), cls: 'primary' }], LAT);
    expect(out).toHaveLength(1);
    expect(out[0].properties).toMatchObject({ merged: false, sep17: 0, class: 'primary' });
  });
  it('two bridges further apart than 40 m stay two bridges', () => {
    expect(decks([{ coords: north(0, 800), cls: 'primary' }, { coords: north(90, 800), cls: 'primary' }], LAT)).toHaveLength(2);
  });
  it('lines that cross, rather than run beside each other, are not joined', () => {
    const across: [number, number][] = [[-122.478 - 300 / kx, LAT + 300 / ky], [-122.478 + 300 / kx, LAT + 300 / ky]];
    expect(decks([{ coords: north(0, 600), cls: 'primary' }, { coords: across, cls: 'minor' }], LAT)).toHaveLength(2);
  });
  it('pieces cut at tile edges, and pieces seen twice, join back into one line', () => {
    const whole = north(0, 1000);
    const lines = stitch([{ coords: whole.slice(0, 12), cls: 'motorway' }, { coords: whole.slice(11), cls: 'motorway' }, { coords: whole.slice(4, 9), cls: 'motorway' }], LAT);
    expect(lines).toHaveLength(1);
    expect(lines[0].coords).toHaveLength(whole.length);
  });
  it('a two-carriageway bridge cut by a tile edge is still one bridge', () => {
    const a = north(0, 2000), b = north(25, 2000);
    const out = decks([{ coords: a.slice(0, 20), cls: 'motorway' }, { coords: a.slice(19), cls: 'motorway' }, { coords: b.slice(0, 25), cls: 'motorway' }, { coords: b.slice(24), cls: 'motorway' }], LAT);
    expect(out).toHaveLength(1);
  });
});

describe('bridge towers on the sharper map', () => {
  const pts = (out: ReturnType<typeof bridgesFrom>) => out.filter(f => f.geometry.type === 'Point');
  it('a long bridge, even as two carriageways, gets one pair of towers across the whole deck', () => {
    const t = pts(bridgesFrom([{ coords: north(0, 2000), cls: 'motorway' }, { coords: north(25, 2000), cls: 'motorway' }], LAT));
    expect(t).toHaveLength(2);
    expect(t.every(f => f.properties.merged && f.properties.sep17 > 0)).toBe(true);
    expect(t[0].properties.rot).toBe(90);   // the deck runs north, so the tower lies east to west
  });
  it('a short bridge (an overpass) gets no towers', () => {
    expect(pts(bridgesFrom([{ coords: north(0, 150), cls: 'motorway' }], LAT))).toHaveLength(0);
  });
});
