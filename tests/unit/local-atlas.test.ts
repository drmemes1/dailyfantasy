import {it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {findPlaces,mission,separation} from '../../src/navigation/finish';
import {style} from '../../src/mapstyle';

it('uses one identical static file for unrelated fixes, zoom changes and missing tiles',async()=>{
  const fetch=vi.fn(()=>Promise.resolve(new Response(readFileSync('assets/atlas/metro-v1.bin'))));
  const tiles=runInNewContext(readFileSync('tiles.js','utf8')+';Tiles',{
    TextDecoder,Blob,Response,DecompressionStream,fetch,AbortSignal
  });
  expect(tiles.covers(40.65,-74.34)).toBe(true);
  expect(tiles.covers(51,0)).toBe(false);
  const [home,city,other]=await Promise.all([tiles.get(4808,6163),tiles.raw(14,4824,6161),tiles.raw(14,0,0)]);
  expect(home.layers.transportation.features.length).toBeGreaterThan(0);
  expect(city.byteLength).toBeGreaterThan(1000);
  expect(other.byteLength).toBe(0);
  expect(fetch.mock.calls.map((args:unknown[])=>args[0])).toEqual(['assets/atlas/metro-v1.bin']);
});
it('ranks real settlements, uses local distances and awards one three-round bonus',()=>{
  expect(findPlaces([['Brooklyn','art_gallery',1,2],['Brooklyn','suburb',3,4]],'brooklyn')[0].point).toEqual([3,4]);
  expect(separation([0,0],[0,.001])).toBeCloseTo(111.2,1);
  const goal=mission();
  expect([goal.complete(),goal.complete(),goal.complete(),goal.complete()]).toEqual([false,false,true,false]);
  expect(goal.count()).toBe(3);
});
it('keeps terrain under roads and skips the atlas relief on low-power screens',()=>{
  const world=JSON.parse(readFileSync('world.json','utf8'));
  for(const mode of ['day','night'] as const){
    const make=(simple:boolean)=>style({world,simple,mode,attribution:'OSM',glyphs:'local'});
    const ids=make(false).layers.map(l=>l.id);
    expect(ids.indexOf('relief')).toBeGreaterThan(0);
    expect(ids.indexOf('relief')).toBeLessThan(ids.indexOf('water'));
    expect(ids).toContain('stone-pylons');
    expect(make(true).sources).not.toHaveProperty('ridges');
  }
});
