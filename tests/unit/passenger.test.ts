import {it,expect} from 'vitest';
import {codec,ticket,turnId,valid} from '../../src/passenger/link';

it('only allows quiz IDs and bounded verdicts, never transcripts or passenger data',()=>{
  const turn=turnId();
  expect(valid({kind:'ask',id:'t-12345',ms:11000,turn})).toBe(true);
  expect(valid({kind:'ask',id:'123 Main St',ms:11000,turn})).toBe(false);
  expect(valid({kind:'result',turn,value:'right',text:'hello'})).toBe(false);
  expect(valid({kind:'result',turn,value:'the answer'})).toBe(false);
  expect(valid({kind:'ready',name:'Pat'})).toBe(false);
});
it('encrypts the result, rejects another ride and ignores replay',async()=>{
  const key=ticket(),a=await codec(key),b=await codec(key),c=await codec(ticket());
  const result={kind:'result',turn:turnId(),value:'right'} as const;
  const wire=await a.seal(result);
  expect(wire).not.toContain(result.turn);
  expect(wire.length).toBe((await a.seal({kind:'ready'})).length);
  await expect(c.read(wire)).rejects.toThrow();
  expect(await b.read(wire)).toEqual(result);
  expect(await b.read(wire)).toBeUndefined();
});
