import {test,expect} from 'vitest';
import manifest from '../../src/admin/ride-scripts.json';
test('ride list has 253 unique ids and excludes unrelated queue items',()=>{
  expect(new Set(manifest.keys).size).toBe(253);
  expect(manifest.keys.filter(k=>k.startsWith('mg_'))).toHaveLength(214);
  expect(manifest.keys.some(k=>k.includes('name:'))).toBe(false);
});
