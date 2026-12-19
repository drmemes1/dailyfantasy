import {test,expect} from 'vitest';
import {crewGames,crewProgress,earnStamp} from '../../src/minigames/crew';
import {director} from '../../src/minigames/director';

test('a family invitation opens with five different activities and resumes the normal director',()=>{
  const d=director(()=>0,crewGames);
  d.ask('teach Groo');
  const seen=crewGames.map((_,i)=>{
    const id=d.next(i*90000,()=>true)!;
    d.note(id,i*90000);
    return id;
  });
  expect(seen).toEqual(crewGames);
  expect(d.next(460000,()=>true)).not.toBe('guardian');
  expect(d.next(470000,()=>true)).toBeDefined();
});
test('a passenger request can move a game earlier and disabled games are passed over',()=>{
  const d=director(()=>0,crewGames);
  d.ask('play bingo');
  const next=()=>{
    const id=d.next(0,id=>id!=='rather')!;
    d.note(id,0);
    return id;
  };
  expect([next(),next(),next(),next()]).toEqual(['bingo','alien','box','guardian']);
});
test('the patch accepts only unique in-game accomplishments',()=>{
  expect(crewProgress(['alien','alien','other'])).toEqual(['alien']);
  expect(earnStamp(['box'],'box')).toBeUndefined();
  expect(earnStamp([], 'other')).toBeUndefined();
});

test('an alien encounter cannot be followed by another alien conversation',()=>{
  const d=director(()=>0,crewGames);
  d.note('alien',0);
  expect(d.canChat('alien')).toBe(false);
  expect(d.canChat('rather')).toBe(false);
  expect(d.canChat('chat')).toBe(true);
  d.note('bingo',50000);
  expect(d.canChat('alien')).toBe(true);
});
