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

test('extra facts belong to their exact card and never borrow a loosely related recording',()=>{
  const piano={id:'t-897a903a',q:'How many keys does a standard piano have?',s:'White and black keys.',va:'piano'};
  const snow={q:'What white stuff covers tall mountains in winter?',s:'Snow!',va:'snow'};
  const line=(id:string)=>id==='mg_extra_897a903a'?'Hammers hit strings.':undefined;
  for(const words of ['Groo, tell me more!', 'Why?', 'I have a question','Can you tell us more?', 'How does that work?', 'Hey Groo, explain that please', 'What else do you know?']){
    expect(followup(words,piano,[snow],line)).toEqual({text:'Hammers hit strings.',clip:'mg_extra_897a903a'});
  }
  expect(followup('more',piano,[snow])?.clip).toBeUndefined();
  expect(followup('say it again',piano,[snow],line)?.clip).toBe('piano');
});

test('topical follow-ups open the matching recording without treating unrelated speech as a request',()=>{
  const moon={id:'t-f86f00ca',q:'What shines in the night sky and changes shape over the month?',a:'The moon',s:'The moon!',va:'moon'};
  const line=()=> 'Half the Moon is usually lit by the Sun.';
  for(const words of ['Groo, why does the moon change shape?', 'How does it change shape over the month?', 'Tell me more. Tell me more.','More please more please']){
    expect(followup(words,moon,[],line)?.clip).toBe('mg_extra_f86f00ca');
  }
  for(const words of ['Why does my dog bark?', 'I can see the moon','How do I play?']){
    expect(followup(words,moon,[],line)?.clip).toBeUndefined();
  }
});
