import {test,expect} from 'vitest';
import {familyGaps,conversationDeck,quizText} from '../../src/surprises/flow';
test('shorter defaults leave custom Studio settings and Calm alone',()=>{
  expect(familyGaps({})).toEqual({lively:[5,8],nonstop:[3,5],calm:[40,60]});
  expect(familyGaps({lively:[22,31]}).lively).toEqual([22,31]);
});
test('play only complete enabled conversations and exhaust the deck without repeating',()=>{
  const draw=conversationDeck(()=>0);
  const next=()=>draw(id=>id!=='mg_rather_1b',game=>game!=='alien'&&game!=='chat');
  const all=Array.from({length:25},next);
  expect(new Set(all.map(x=>x?.id)).size).toBe(25);
  expect(all[0]?.id).toBe('mg_rather_2');
  expect(all[1]?.game).toBe('fact');
  expect(next()).toBeUndefined();
  expect(draw(()=>false,()=>true)).toBeUndefined();
});

test('True or False also updates cached Studio lines without changing unrelated games',()=>{
  expect(quizText('mg_fact_1a','One heart. Fact or fiction?')).toBe('One heart. True or false?');
  expect(quizText('mg_fact_1b','Fact! It is.')).toBe('True! It is.');
  expect(quizText('mg_fact_2b','Fiction!')).toBe('False!');
  expect(quizText('mg_other','Fact!')).toBe('Fact!');
});

import {createDeck} from '../../src/engine/beats/scheduler';
test('reshuffling a full deck avoids the last thing played',()=>{
  let n=0;
  const d=createDeck(()=>++n<3?0:0.99);
  const draw=()=>d.draw([{id:'a'},{id:'b'}])?.id;
  expect([draw(),draw(),draw()]).toEqual(['a','b','a']);
});

test('a family story plays only with its follow-up, once per ride',()=>{
  const draw=conversationDeck(()=>0),allow=(id:string)=>id==='chat';
  expect(draw(id=>id==='mg_chat_q3',allow)).toBeUndefined();
  const ready=(id:string)=>['mg_chat_q3','mg_chat_more3'].includes(id);
  expect(draw(ready,allow)?.id).toBe('mg_chat_3');
  expect(draw(ready,allow)).toBeUndefined();
});

import {rotation} from '../../src/surprises/rotation';
test('separate rides exhaust complete family pairs before replaying old prompts',()=>{
  let ids:string[]=[];
  const ride=()=>conversationDeck(()=>0,new Set(),rotation(ids,next=>ids=next))(
    id=>id!=='mg_chat_more4',game=>game==='chat')?.id;
  const first=Array.from({length:23},ride);
  expect(new Set(first).size).toBe(23);
  expect(first).not.toContain('mg_chat_4');
  expect(ids).toEqual(first);
  expect(ride()).toBe(first[0]);
  const history=rotation(ids,next=>ids=next);
  history.mark('private answer');
  expect(ids.length).toBe(23);
});
