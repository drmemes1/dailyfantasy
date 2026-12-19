import {it,expect,vi} from 'vitest';
import {classify,crossings,skyline} from '../../src/surprises/crossings';
import {packRide,unpackRide,clearRide,postcard} from '../../src/minigames/postcard';
import type {TilesApi} from '../../src/surprises/roadside';

const line=(y:number,brunnel='',road='primary')=>({type:2,props:{class:road,brunnel},geo:()=>[[[0,y],[900,y]]]});
const tile=(...features:ReturnType<typeof line>[])=>({x:0,y:0,layers:{transportation:{features}}});
const bridge=tile(line(100,'bridge'));
const tiles:TilesApi={toG:(a,b)=>[b,a],fromG:(a,b)=>[b,a],metresPerG:()=>1,cached:async()=>bridge,get:async()=>{throw Error('No tile requests');}};
const fix=(at:number,lon:number)=>({lat:100,lon,heading:90,at,accuracy:5,mph:32});

it('rejects surface streets, perpendicular traffic, rail and parallel ambiguity',()=>{
  expect(classify(bridge,200,100,1,0)).toBeNull();
  expect(classify(bridge,200,117,1,90)).toBeNull();
  expect(classify(tile(line(100,'tunnel','rail')),200,100,1,90)).toBeNull();
  expect(classify(tile(line(100,'bridge'),line(105)),200,102,1,90)).toBeNull();
  expect(classify(tile(line(100,'tunnel')),200,100,1,270)).toBe('tunnel');
});
it('requires two good moving fixes and only offers each stamp once',async()=>{
  const road=crossings();
  await road.update(fix(10,10),tiles);
  await road.update({...fix(1000,30),accuracy:45},tiles);
  await road.update(fix(2000,50),tiles);
  expect(road.due(2000)).toBeUndefined();
  await road.update(fix(4000,130),tiles);
  expect(road.due(4100)).toBe('bridge');
  road.take('bridge',4100);
  await road.update(fix(90100,200),tiles);
  await road.update(fix(92100,280),tiles);
  expect(road.due(92100)).toBeUndefined();
});
it('no guessed crossing during GPS loss or delayed announcement after expiry',async()=>{
  const road=crossings();
  await road.update(fix(0,20),tiles);
  await road.update(null,tiles);
  await road.update(fix(2000,50),tiles);
  expect(road.due(2000)).toBeUndefined();
  await road.update(fix(4000,130),tiles);
  expect(road.due(125000)).toBeUndefined();
});
it('requires a cluster of mapped high rises nearby',()=>{
  const towers={x:0,y:0,layers:{building:{features:Array.from({length:5},(_,i)=>({...line(30*i),props:{render_height:40}}))}}};
  expect(skyline(towers,10,10,1)).toBe(true);
  expect(skyline(towers,600,10,1)).toBe(false);
});
it('keeps only approved counters and stamp types on the postcard',()=>{
  let stored='';
  vi.stubGlobal('sessionStorage',{getItem:()=>stored,setItem:(_:string,s:string)=>stored=s,removeItem:()=>stored=''});
  try{
    const r={stars:5,games:3,questions:2,cards:1,earned:['bridge' as const]};
    packRide(r);expect(unpackRide()).toEqual(r);
    stored=JSON.stringify({...r,earned:['bridge','<script>','bridge'],trip:'private'});
    expect(unpackRide()).toEqual(r);
    expect(postcard(unpackRide()!)).not.toContain('script');
    stored='broken';expect(unpackRide()).toBeNull();
    clearRide();expect(stored).toBe('');
  }finally{vi.unstubAllGlobals();}
});

it('skips brief overpasses and sideways GPS drift',async()=>{
  const road=crossings();
  await road.update(fix(0,10),tiles);
  await road.update(fix(2000,45),tiles);
  expect(road.due(2000)).toBeUndefined();
  await road.update({...fix(4000,95),heading:270},tiles);
  expect(road.due(4000)).toBeUndefined();
});
