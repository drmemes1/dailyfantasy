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
