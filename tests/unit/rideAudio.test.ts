import {it,expect,vi} from 'vitest';
import {rideAudio} from '../../src/voiceplay/rideAudio';

const q={vq:'t-82c78ff8_q',va:'t-82c78ff8_a'};
const extra='mg_extra_82c78ff8';
const manifest=new Set([q.vq,q.va,extra,'unrelated']);
it('shares in-flight downloads and never reuses a detached Web Audio buffer',async()=>{
  const request=vi.fn(async()=>new Response(new Uint8Array([5,8,9])));
  const pack=rideAudio(manifest,'mp3',request);
  const warming=pack.prepare();
  const first=await pack.read(q.vq);
  await warming;
  expect(pack.ready(q)).toBe(true);
  structuredClone(first,{transfer:[first!]});
  expect((await pack.read(q.vq))?.byteLength).toBe(3);
  expect((await pack.read(extra))?.byteLength).toBe(3);
  expect(await pack.read('unrelated')).toBeUndefined();
  expect(request).toHaveBeenCalledTimes(3);
  pack.forget(q.va);
  expect(pack.ready(q)).toBe(false);
});
it('excludes partial pairs and retries a failed asset on demand',async()=>{
  let down=true;
  const pack=rideAudio(manifest,'mp3',async url=>{
    if(down&&String(url).includes(q.va))throw Error('offline');
    return new Response(new Uint8Array([5]));
  });
  await pack.prepare();
  expect(pack.ready(q)).toBe(false);
  down=false;
  await pack.read(q.va);
  expect(pack.ready(q)).toBe(true);
});
it('limits retained bytes and skips unavailable recordings',async()=>{
  const fetcher=vi.fn(async()=>new Response(new Uint8Array(2*1024*1024)));
  const pack=rideAudio(new Set([q.vq,q.va]),'mp3',fetcher);
  await pack.prepare();
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(pack.ready(q)).toBe(false);
  expect(await pack.read(extra)).toBeUndefined();
});

import {followup} from '../../src/voiceplay/followup';

it('answers family phrasing and specific questions only on matching cards',()=>{
  const bats={id:'t-82c78ff8',q:'Animals active at night?',s:'Nocturnal',va:q.va};
  const line=()=> 'Echoes help bats find insects.';
  for(const words of ['Groo, how do bats find food in the dark?', 'What is echolocation?', 'How do bats find food in the garden?', 'Could you please tell me a little bit more more?',
      'Could you please tell us a little bit more?', 'Can we hear more?', 'Tell me one more fact']){
    expect(followup(words,bats,[],line)?.clip).toBe(extra);
  }
  expect(followup('I like bats',bats,[],line)?.clip).toBeUndefined();
  expect(followup('How do bats hunt?',{...bats,id:'t-cd99e53e'},[],line)?.clip).toBeUndefined();
});
