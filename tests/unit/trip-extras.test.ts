import {test,expect} from 'vitest';
import {followup} from '../../src/voiceplay/followup';
import {routeChests} from '../../src/surprises/missions';
import type {Route} from '../../src/navigation/route';

test('chests stay fixed around a bend, expire behind the car and reset on reroute',()=>{
  const route:Route={points:[],steps:[],label:'',metres:2000,seconds:120,segments:[
    {a:[0,0],b:[0,.005],at:0,length:500,step:0},
    {a:[0,.005],b:[.015,.005],at:500,length:1500,step:1}
  ]};
  const first=routeChests(route,0,1);
  expect(first).toHaveLength(1);
  expect(first[0].lat).toBe(.005);
  expect(first[0].lon).toBeCloseTo(.0005,6);
  expect(routeChests(route,500,1)[0]).toEqual(first[0]);
  expect(routeChests(route,500,2)[0].id).not.toBe(first[0].id);
  expect(routeChests(route,700,1)).toHaveLength(1);
  expect(routeChests(route,1800,1)).toEqual([]);
});
test('local follow-ups never echo private input or invent the answer',()=>{
  const cow={q:'What sound does a cow make?',s:'Moo!',va:'moo'};
  expect(followup('Hey Groo, tell me more!',cow,[])?.text).toContain('calf');
  expect(followup('what sound does a cow make',cow,[cow])?.clip).toBe('moo');
  expect(followup('secret name',cow,[])?.text).not.toContain('secret');
  expect(followup('skip',cow,[])).toBeUndefined();
  expect(followup('',cow,[])).toBeUndefined();
});
