import {expect,it} from 'vitest';
import {boostMeter} from '../../src/surprises/boost';
import {focusChest} from '../../src/surprises/missions';
import {scatter,DEFAULTS,type Treasure} from '../../src/surprises/treasures';

it('charges each distinct activity once and pays only on each third activity',()=>{
  const paid:string[]=[];
  const finish=boostMeter(key=>{paid.push(key);return true;});
  expect(finish('')).toBeUndefined();
  expect(finish('a')).toEqual({charge:1,won:false});
  expect(finish('b')).toEqual({charge:2,won:false});
  expect(finish('a')).toBeUndefined();
  expect(finish('c')).toEqual({charge:0,won:true});
  expect(finish('c')).toBeUndefined();
  for(const id of ['d','e','f'])finish(id);
  expect(paid).toEqual(['boost:c','boost:f']);
});
it('never celebrates a bonus rejected by the wallet',()=>{
  const finish=boostMeter(()=>false);
  finish('a');finish('b');
  expect(finish('c')?.won).toBe(false);
});

const at={lat:40,lon:-74};
function chest(id:string,m:number):Treasure{
  return {...at,lat:at.lat+m/111000,id,type:'park',rarity:'common',found:false,told:false,name:null};
}
it('keeps a chest through GPS jitter but lets a closer option or the family take priority',()=>{
  const a=chest('a',220),b=chest('b',235),c=chest('c',600);
  expect(focusChest(at,[a,b,c],'b','')).toBe(b);
  expect(focusChest(at,[a,b,c],'c','')).toBe(a);
  expect(focusChest(at,[a,b,c],'a','c')).toBe(c);
  expect(focusChest(at,[],'a','')).toBeUndefined();
});
it('reserves a nearby chest even when the random selection favors distant ones',()=>{
  const places=[chest('a',250),chest('b',560),chest('c',800)];
  const made=scatter({at,places,have:[],setting:'everywhere',config:{...DEFAULTS,count:[1,1]},rand:()=>.99});
  expect(made[0].lat).toBe(places[0].lat);
});
