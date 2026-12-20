import {it,expect} from 'vitest';
import crew from '../../src/minigames/crew-voice.json';
import {lines} from '../../content/minigames.json';
import {rideAudio} from '../../src/voiceplay/rideAudio';
import {scenes} from '../../src/surprises/crossings';

it('keeps every crew caption in sync with a unique Studio script',()=>{
  expect(new Set(Object.values(crew)).size).toBe(28);
  for(const [id,text] of Object.entries(crew)){
    expect(lines[id as keyof typeof lines]).toEqual({card:text,say:text});
  }
});
it('prepares every deployed crossing intro without downloading answers based on conversation',async()=>{
  const ids=Object.keys(crew);
  const calls:string[]=[];
  const pack=rideAudio(new Set(ids),'mp3',async url=>{
    calls.push(String(url));
    return new Response(new Uint8Array([1]));
  });
  await pack.prepare();
  expect(calls).toHaveLength(3);
  for(const [kind,scene] of Object.entries(scenes)){
    const id='mg_crew_'+kind;
    expect(crew[id as keyof typeof crew]).toBe(scene.intro);
    expect(calls.some(url=>url.endsWith(id+'.mp3'))).toBe(true);
  }
});
