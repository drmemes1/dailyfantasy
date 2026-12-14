import {test,expect} from 'vitest';
import {familyGaps,conversationDeck} from '../../src/surprises/flow';
test('shorter defaults leave custom Studio settings and Calm alone',()=>{
  expect(familyGaps({})).toEqual({lively:[8,13],nonstop:[5,8],calm:[40,60]});
  expect(familyGaps({lively:[22,31]}).lively).toEqual([22,31]);
});
test('play only complete enabled conversations and exhaust the deck before repeating',()=>{
  const draw=conversationDeck(()=>0);
  const next=()=>draw(id=>id!=='mg_rather_1b',game=>game!=='alien');
  const all=Array.from({length:13},next);
  expect(new Set(all.map(x=>x?.id)).size).toBe(13);
  expect(all[0]?.id).toBe('mg_rather_2');
  expect(all[1]?.game).toBe('fact');
  expect(next()).toBeDefined();
  expect(draw(()=>false,()=>true)).toBeUndefined();
});
