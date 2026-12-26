import {expect,it} from 'vitest';
import {crossing,spans} from '../../src/mapstyle/crossings';
import {Mesh,mercator} from '../../src/mapstyle/mesh';
import {ferry} from '../../src/mapstyle/harbor';
import {projection} from '../../src/mapstyle/diorama';
import {tree,roof} from '../../src/mapstyle/neighborhood';

it('aligns deck axes to the surveyed pier centres and keeps both spans in bounded batches',()=>{
  const models=spans.map(s=>{
    const m=crossing(s);
    const [x,y]=m.local(s.to),len=Math.hypot(x,y);
    expect(len).toBeGreaterThan(430);
    expect(len).toBeLessThan(500);
    expect(m.axis[0]*len).toBeCloseTo(x);
    expect(m.axis[1]*len).toBeCloseTo(y);
    return m;
  });
  for(const m of [...models,ferry()]){
    expect(m.vertices.length%21).toBe(0);
    expect(m.vertices.every(Number.isFinite)).toBe(true);
    expect(m.vertices.length/21).toBeLessThan(15000);
    expect(m.vertices.some((v,i)=>i%7===6&&v===2)).toBe(true);
  }
});
it('keeps camera-relative precision when zoomed all the way in',()=>{
  const m=new Mesh(spans[0].from),[u,v]=mercator(spans[0].from);
  const out=projection(m,[1e7,0,0,0,0,1e7,0,0,0,0,1,0,-u*1e7+.125,-v*1e7+.25,0,1]);
  expect(out[12]).toBeCloseTo(.125,6);
  expect(out[13]).toBeCloseTo(.25,6);
  expect(out[0]).toBeCloseTo(1e7*m.k,6);
});
it('avoids pitched roofs over a courtyard and builds lit and shaded tree crowns',()=>{
  const m=new Mesh([-74,41]);
  roof(m,[[0,0],[17,0],[17,18],[11,18],[11,6],[6,6],[6,18],[0,18],[0,0]],6,.8);
  expect(m.vertices.length).toBe(0);
  roof(m,[[0,0],[18,0],[18,11],[0,11],[0,0]],6,.5);
  expect(m.vertices.length).toBeGreaterThan(0);
  const start=m.vertices.length;
  tree(m,5,7,5,.17);tree(m,9,-12,4,.52);
  expect(m.vertices.length).toBeGreaterThan(start);
  expect(m.vertices.length%21).toBe(0);
  expect(m.vertices.every(Number.isFinite)).toBe(true);
});
