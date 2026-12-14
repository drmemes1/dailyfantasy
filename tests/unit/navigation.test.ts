import { test, expect } from 'vitest';
import { match, parseRoute, instruction } from '../../src/navigation/route';

const r = parseRoute('Park', [
  {maneuver:{type:'depart'},name:'A',duration:30,geometry:{coordinates:[[0,0],[0,.002]]}},
  {maneuver:{type:'turn',modifier:'right'},name:'B',duration:50,geometry:{coordinates:[[0,.002],[.003,.002]]}},
  {maneuver:{type:'arrive'},name:'',duration:0,geometry:{coordinates:[[.003,.002]]}},
]);
test('route progress follows road distance and remaining time',()=>{
  const a=match(r,[0,.001])!;
  expect(a.instruction).toBe('Turn right onto B');
  expect(a.seconds).toBeCloseTo(65);
  expect(match(r,[.0015,.002])!.seconds).toBeCloseTo(25);
  expect(match(r,[.003,.002])!.left).toBeCloseTo(0);
});
test('no directions off route or past a large jump',()=>{
  expect(match(r,[.005,.005])).toBeNull();
  expect(match(r,[.003,.002],0,100)).toBeNull();
  expect(()=>parseRoute('Empty',[])).toThrow();
});
test('roundabouts and ramps',()=>{
  expect(instruction({type:'roundabout',exit:2},'Main')).toContain('exit 2');
  expect(instruction({type:'off ramp',modifier:'slight right'},'')).toBe('Take the exit right');
});

import {cue, speaker} from '../../src/navigation/cues';
import { vi } from 'vitest';
test('two local announcements per maneuver at most and never use a remote voice',()=>{
  const words:string[]=[];
  const voices=[{lang:'en-US',localService:false}];
  vi.stubGlobal('window',{speechSynthesis:{getVoices:()=>voices,speak:(u:{text:string})=>words.push(u.text),cancel:()=>{}}});
  vi.stubGlobal('SpeechSynthesisUtterance',class {constructor(public text:string){}});
  try {
    const voice=speaker(true);
    voice.announce(1,'No voice');
    voices.push({lang:'en-US',localService:true});
    voice.announce(1,'Turn right');voice.announce(1,'Repeat');
    voice.announce(2,'Right now');voice.announce(1,'Old');
    voice.announce(4,'Turn left');
    expect(words).toEqual(['Turn right','Right now','Turn left']);
    expect([cue(650,50),cue(250,50),cue(48,50)]).toEqual([0,1,2]);
  } finally {vi.unstubAllGlobals();}
});
