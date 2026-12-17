import {test,expect} from 'vitest';
import {advanceCup,startCup,commentary,track} from '../../src/minigames/orbit';
import {communityRow} from '../../src/contribute/draft';
test('five turns close the cup, hits boost and a shield absorbs a miss once',()=>{
  const play=(hits:boolean[])=>hits.reduce(advanceCup,startCup());
  const perfect=play([true,true,true,true,true]);
  expect(perfect).toEqual({round:5,crew:15,pip:10,shield:false});
  expect(advanceCup(perfect,true)).toBe(perfect);
  expect(track(perfect)).toContain('Gate 5 of five');
  expect(commentary(perfect)).toContain('champions');
  expect(play([true,true,false,false,false]).crew).toBe(10);
  expect(play([false,false,false,false,false]).crew).toBe(5);
});
const pack={format:'groo-question-v1',author:'City Museum',source:'https://example.org/facts',prompt:'Which animal has a trunk?',answer:'Elephant',level:'easy',explanation:'It breathes through its trunk.'};
test('a contributor can never supply permissions, reviews, status or identifiers',()=>{
  const row=communityRow({...pack,status:'published',id:'existing',origin:'team',reviewed:['ai','human']});
  expect(row).toMatchObject({status:'draft',origin:'community',reviewed:[],sources:[pack.source,pack.author]});
  expect(row).not.toHaveProperty('id');
});
test('reject unsafe fields, untrusted URLs and malformed drafts',()=>{
  for(const change of [{author:'<script>'},{prompt:'Call 1234567890'},{source:'javascript:alert(1)'},{level:'none'},{format:'old'},{prompt:'Drive faster to get points'}])
    expect(()=>communityRow({...pack,...change})).toThrow();
});
