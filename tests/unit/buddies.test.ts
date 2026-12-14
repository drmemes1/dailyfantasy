import { expect, it } from 'vitest';
import {normalize, progressAfterFind} from '../../src/surprises/buddies';
import { check } from '../../src/engine/saved';

const start=()=>normalize({finds:0,selected:-1,bonds:[],gear:[]});
it('carries partial eggs over to the next ride without saving locations',()=>{
  const partial=progressAfterFind(progressAfterFind(start()));
  const stored=check('buddies',{...partial,place:'a park',lat:43})!;
  expect(stored).toEqual(partial);
  expect(progressAfterFind(stored)).toEqual({...start(),finds:3,selected:0});
  expect(stored.finds).toBe(2);
});
it('only the riding buddy gains a find, including after the last hatch',()=>{
  let p=start();
  for(let i=0;i<9;i++)p=progressAfterFind(p);
  expect(p).toMatchObject({finds:9,selected:2,bonds:[3,3,0]});
  for(let i=0;i<10;i++)p=progressAfterFind(p);
  expect(p).toMatchObject({finds:9,selected:2,bonds:[3,3,3]});
});
it('caps damaged progress and rejects unknown accessories and locked friends',()=>{
  expect(normalize({finds:4,selected:2,bonds:[6,2,-1],gear:['__proto__','pilot','scarf']}))
    .toEqual({finds:4,selected:0,bonds:[3,0,0],gear:['','','']});
  expect(check('buddies',{finds:8})).toBeUndefined();
});
