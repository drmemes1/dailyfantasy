import {expect,test,vi} from 'vitest';
import {director,metrics} from '../../src/minigames/director';
import {guardian} from '../../src/minigames/games/guardians';
import {investigate} from '../../src/minigames/games/adventures';
import {readPrompt} from '../../src/minigames/audio';
import {artFor} from '../../src/minigames/presentation';

test('varied opening, cooldown, a family request and disabled games',()=>{
  const d=director(()=>0);
  for(const id of ['box','alien','fact','mystery','guardian']){
    expect(d.next(0,()=>true)).toBe(id);d.note(id,0);
  }
  expect(d.ask('Can we meet a guardian?')).toBe(true);
  expect(d.next(479999,()=>true)).not.toBe('guardian');
  expect(d.next(480000,()=>true)).toBe('guardian');
  expect(d.ask("Let's play bingo!")).toBe(true);
  expect(d.next(500000,()=>false)).toBeUndefined();
  expect(d.next(500000,()=>true)).toBe('bingo');
});
test('only session totals escape the counters',()=>{
  const m=metrics();m.start('alien');m.listen(500,true);m.end(true);m.start('alien');m.listen(900,false);m.end(false);
  expect(m.read()).toEqual({started:2,finished:1,skips:1,repeats:1,attempts:2,failures:1,latency:700,completion:50});
});
test('distinct guardian stages, challenges and medals',()=>{
  for(const [i,icon] of ['leaf','track','planet'].entries()){
    const ctx={results:[{}],players:[{level:'hard'}]} as any;
    expect(guardian.round(i,null as never,ctx)?.prompt).toBe('mg_guardian_'+i+'hard');
    ctx.players[0].level='easy';
    expect(guardian.round(i,null as never,ctx)?.prompt).toBe('mg_guardian_'+i+'b');
    expect(guardian.prize?.(i,ctx)).toBeNull();
    ctx.results.push({},{});
    expect(guardian.prize?.(i,ctx)).toMatchObject({set:'guardians',of:3});
    expect(artFor('guardian',i+'finish')).toBe(icon);
  }
});
test('questions handle synonyms and decline ambiguous answers',()=>{
  expect(investigate('whale','Does it live in the sea?')).toBe('yes');
  expect(investigate('frog','Can it fly or jump?')).toBe('unknown');
  expect(investigate('plane','Is it an airplane?')).toBe('right');
});
test('a network voice is never selected as fallback',async()=>{
  const speak=vi.fn();
  vi.stubGlobal('speechSynthesis',{speak,getVoices:()=>[{lang:'en',localService:false}]});
  try{expect(await readPrompt('Hello',()=>true)).toBe(false);expect(speak).not.toHaveBeenCalled();}
  finally{vi.unstubAllGlobals();}
});

test('scenery shapes one fresh turn without overriding the family or scheduling noise',()=>{
  const d=director(()=>0);
  d.inspire('forest',0);
  expect(d.ask('play a sound')).toBe(true);
  expect(d.next(1,()=>true)).toBe('sound');
  expect(d.next(2,()=>true)).toBe('rather');
  expect(d.takeRound()).toBe(3);
  expect(d.takeRound()).toBeUndefined();
  d.inspire('forest',3);
  expect(d.next(4,()=>true,new Set(['mg_rather_3']))).toBe('bingo');
  expect(d.takeRound()).toBe(2);
  d.inspire('library',5);
  d.next(80000,()=>true);
  expect(d.takeRound()).toBeUndefined();
  for(let n=0;n<40;n++)expect(d.next(n*100000,()=>true)).not.toBe('sound');
});

import {reaction,remaining} from '../../src/minigames/companion';
test('connect a passing detail once, respecting family requests, availability and expiration',()=>{
  const d=director(()=>0);
  d.connect('my puppy',0,'finish');
  d.ask('play bingo');
  expect(d.next(1000,()=>true)).toBe('bingo');
  expect(d.next(2000,()=>true)).toBe('alien');
  expect(d.takeRound()).toBe(5);
  d.next(3000,()=>true);
  expect(d.takeRound()).toBeUndefined();
  d.connect('puppy',5000,'finish');
  d.next(6000,()=>true,new Set(['mg_alien_5']));
  expect(d.takeRound()).toBeUndefined();
  d.connect('a pizza',7000,'invent');
  d.next(8000,id=>id!=='alien');
  expect(d.takeRound()).toBeUndefined();
  d.connect('a pizza',9000,'invent');
  d.next(250000,()=>true);
  expect(d.takeRound()).toBeUndefined();
});
test('use spoken choices only if clear, and never infer a vote on silence',()=>{
  expect(reaction('rather',1,'my own space ship').reply).toBe('mg_rather_right');
  expect(reaction('rather',3,'A tree house').reply).toBe('mg_rather_left');
  expect(reaction('rather',3,'treehouse or sea')).toEqual({});
  expect(reaction('fact',1,'not true')).toEqual({});
  expect(reaction('alien',1,'pepperoni').reply).toBe('mg_alien_food');
  expect(reaction('alien',3,'a dog')).toEqual({});
  expect(reaction('rather',1,'')).toEqual({});
  expect(remaining(16000,2500,'')).toBe(13500);
  expect(remaining(16000,2500,'a spaceship')).toBe(4200);
  expect(remaining(9000,9200,'true')).toBe(0);
});
