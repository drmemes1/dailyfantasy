import {test,expect} from 'vitest';
import manifest from '../../src/admin/ride-scripts.json';
test('ride list has 253 unique ids and excludes unrelated queue items',()=>{
  expect(new Set(manifest.keys).size).toBe(253);
  expect(manifest.keys.filter(k=>k.startsWith('mg_'))).toHaveLength(214);
  expect(manifest.keys.some(k=>k.includes('name:'))).toBe(false);
});

import road from '../../src/admin/road-scripts.json';
test('road discoveries contain only 69 complete trivia pairs and 23 map lines',()=>{
  const ids=new Set(road.keys);
  expect(ids.size).toBe(161);
  expect(road.keys.length).toBe(ids.size);
  const questions=road.keys.filter(k=>/^t-[a-z0-9]+_q$/.test(k));
  expect(questions).toHaveLength(69);
  for(const k of questions)expect(ids.has(k.slice(0,-1)+'a')).toBe(true);
  expect(road.keys.filter(k=>/^(near|spy)_/.test(k))).toHaveLength(23);
  expect(road.keys.some(k=>manifest.keys.includes(k))).toBe(false);
});
