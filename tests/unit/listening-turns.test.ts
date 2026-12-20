import {it,expect} from 'vitest';
import {listeningCounts} from '../../src/voiceplay/listening';
import {detailRequest} from '../../src/voiceplay/followup';

it('separates hearing sound, returning words and matching a guess without keeping text',()=>{
  const count=listeningCounts();
  const heard={why:'understood',silentMic:false,spoke:true,transcript:{provider:'on-device',text:'private',alternatives:[],ms:77}};
  count({...heard,kind:'unclear',transcript:null});
  count({...heard,kind:'unclear',spoke:false,transcript:null});
  count({...heard,kind:'answer',verdict:'wrong',heard:'private',score:0});
  count({...heard,kind:'answer',verdict:'right',heard:'private',score:1});
  expect(count({...heard,kind:'command',command:'more'})).toEqual({words:3,sounds:1,quiet:1,matches:1});
  expect(listeningCounts()({...heard,kind:'unclear',transcript:null})).toEqual({words:0,sounds:1,quiet:0,matches:0});
});
it('only treats supported questions as requests for a card detail',()=>{
  expect(detailRequest('t-82c78ff8','Hey Groo, how do bats find food?')).toBe(true);
  expect(detailRequest('t-82c78ff8','Bats')).toBe(false);
  expect(detailRequest('t-cd99e53e','What are bridge cables made of?')).toBe(true);
  expect(detailRequest('t-1ce62098','What are bridge cables made of?')).toBe(false);
  expect(detailRequest('toString','What are bridge cables made of?')).toBe(false);
});
