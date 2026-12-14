import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { style } from '../../src/mapstyle';

const world = JSON.parse(readFileSync('world.json', 'utf8'));

for (const mode of ['day', 'night'] as const) {
  it(`keeps scenery below roads and out of the simple map by ${mode}`, () => {
    const build = (simple: boolean) => style({ world, mode, simple, glyphs: 'local', attribution: 'credit' });
    const full = build(false), simple = build(true);
    const ids = full.layers.map(l => l.id);
    for (const id of ['garden', 'flowers', 'curb-shadow', 'shallows', 'glints', 'trees-park', 'trees-landcover']) {
      expect(ids).toContain(id);
      expect(ids.indexOf(id)).toBeLessThan(ids.indexOf('major'));
      expect(simple.layers.some(l => l.id === id)).toBe(false);
    }
    for (const map of [simple, full]) {
      const order = map.layers.map(l => l.id);
      expect(order.indexOf('street-stitches')).toBeGreaterThan(order.indexOf('minor'));
      expect(order.indexOf('street-stitches')).toBeLessThan(order.indexOf('centre'));
    }
    expect(full.sources.osm).toEqual(simple.sources.osm);
    expect(full.sources.osm.attribution).toBe('credit');
    expect(JSON.stringify(full.layers)).not.toContain('undefined');
  });
}
