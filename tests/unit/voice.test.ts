// The voice engine (src/engine/voice): the privacy gate, listening windows and falling back to loudness.
import { describe, expect, test } from 'vitest';
import { createBus } from '../../src/engine/events';
import { createGate, createVoice, scriptedSpeech, type SpeechToText, type Microphone } from '../../src/engine/voice';

const flags = (...on: string[]) => (f: string) => on.includes(f);
const gate = (on: string[], consent = false, online = true) => createGate({ flag: flags(...on), consent: () => consent, online: () => online });
const grownups = { bands: ['grown-up', 'grown-up'], known: true }, kids = { bands: ['grown-up', '4-6'], known: true }, guest = { bands: [], known: false };

describe('the privacy gate', () => {
  test('everything off by default', () => expect(gate([]).cloud(grownups).ok).toBe(false));
  test('grown-ups only: allowed once voice and cloud speech are on', () => expect(gate(['voice', 'voiceCloud']).cloud(grownups)).toEqual({ ok: true, why: 'allowed' }));
  test('a child listening: not without the child flag', () => expect(gate(['voice', 'voiceCloud']).cloud(kids)).toEqual({ ok: false, why: 'a child is listening' }));
  test('a child listening: not without consent, even with the flag', () => expect(gate(['voice', 'voiceCloud', 'childVoiceCloud']).cloud(kids).ok).toBe(false));
  test('a child listening: allowed with the flag and consent', () => expect(gate(['voice', 'voiceCloud', 'childVoiceCloud'], true).cloud(kids).ok).toBe(true));
  test('unknown listeners count as children', () => expect(gate(['voice', 'voiceCloud']).cloud(guest)).toEqual({ ok: false, why: 'who is listening is unknown' }));
  test('offline: never', () => expect(gate(['voice', 'voiceCloud', 'childVoiceCloud'], true, false).cloud(grownups).ok).toBe(false));
});

const clip = { audio: new Blob(['x']), mime: 'audio/webm', ms: 2000 };
const mic = (spoke = true) => {
  const asked: boolean[] = [];
  const m: Microphone = async ({ record }) => { asked.push(record); return { spoke, clip: record && spoke ? clip : null }; };
  return Object.assign(m, { asked });
};
const cloudStt = (text: string, calls: string[] = []): SpeechToText => ({ name: 'cloud', onDevice: false, async transcribe() { calls.push(text); return { text, alternatives: [], provider: 'cloud', ms: 300 }; } });

describe('listening windows', () => {
  test('sound with an empty transcript never counts as a recognized guess', async () => {
    const bus = createBus();
    const voice = createVoice({bus, mic: mic(), stt: scriptedSpeech(['  ']), gate: gate([]), now: () => 1});
    const r = await voice.listen({maxMs: 4000, expect: {answer: 'elephant'}, audience: kids});
    expect(r).toMatchObject({kind:'unclear', transcript:null, why:'no words recognized'});
    expect(bus.log().map(e=>e.type)).not.toContain('VOICE_UNDERSTOOD');
  });
  test('a window opens and closes the indicator, and the event never holds the words', async () => {
    const bus = createBus(), m = mic();
    const v = createVoice({ bus, mic: m, stt: cloudStt('I think it is a dinosaur'), gate: gate(['voice', 'voiceCloud']), now: () => 1 });
    const r = await v.listen({ maxMs: 5000, expect: { answer: 'A dinosaur' }, audience: grownups, encounterId: 'e1' });
    expect(r).toMatchObject({ kind: 'answer', verdict: 'right', spoke: true });
    expect(bus.log().map(e => e.type)).toEqual(['VOICE_LISTENING', 'VOICE_LISTENING', 'VOICE_UNDERSTOOD']);
    expect(JSON.stringify(bus.log())).not.toContain('dinosaur');
  });
  test('when the gate says no, nothing is recorded and nothing is sent: loudness only', async () => {
    const calls: string[] = [], m = mic();
    const v = createVoice({ bus: createBus(), mic: m, stt: cloudStt('a frog', calls), gate: gate(['voice', 'voiceCloud']), now: () => 1 });
    const r = await v.listen({ maxMs: 5000, expect: { answer: 'A frog' }, audience: kids });
    expect(m.asked).toEqual([false]);
    expect(calls).toEqual([]);
    expect(r).toMatchObject({ kind: 'unclear', spoke: true, why: 'a child is listening' });
  });
  test('an on-device provider may hear children: nothing leaves the device', async () => {
    const v = createVoice({ bus: createBus(), mic: mic(), stt: scriptedSpeech(['can you give me a hint']), gate: gate([]), now: () => 1 });
    expect(await v.listen({ maxMs: 5000, audience: kids })).toMatchObject({ kind: 'command', command: 'hint' });
  });
  test('a slow or failing provider falls back to loudness', async () => {
    const slow: SpeechToText = { name: 'slow', onDevice: false, transcribe: () => new Promise(() => {}) };
    const v = createVoice({ bus: createBus(), mic: mic(), stt: slow, gate: gate(['voice', 'voiceCloud']), now: () => 1, timeoutMs: 20 });
    expect(await v.listen({ maxMs: 5000, audience: grownups })).toMatchObject({ kind: 'unclear', spoke: true, why: 'speech-to-text failed' });
  });
  test('silence sends nothing', async () => {
    const calls: string[] = [];
    const v = createVoice({ bus: createBus(), mic: mic(false), stt: cloudStt('x', calls), gate: gate(['voice', 'voiceCloud']), now: () => 1 });
    expect(await v.listen({ maxMs: 5000, audience: grownups })).toMatchObject({ kind: 'unclear', spoke: false });
    expect(calls).toEqual([]);
  });
});

test('local speech gets extra startup time for the first successful recognition only',async()=>{
  const stt:SpeechToText={...scriptedSpeech([]),async transcribe(){
    await new Promise(resolve=>setTimeout(resolve,25));
    return {text:'elephant',alternatives:[],provider:'on-device',ms:25};
  }};
  const voice=createVoice({bus:createBus(),mic:mic(),gate:gate([]),stt,now:()=>0,timeoutMs:2,firstTimeoutMs:1000});
  const options={maxMs:1000,expect:{answer:'elephant'},audience:kids};
  expect(await voice.listen(options)).toMatchObject({kind:'answer',verdict:'right'});
  expect(await voice.listen(options)).toMatchObject({kind:'unclear',why:'speech-to-text failed'});
});

test('short replies keep thinking time without extending continuous noise into a story turn',async()=>{
  const limits: Array<[number,number|undefined]>=[];
  const voice=createVoice({bus:createBus(),now:()=>0,stt:null,gate:gate([]),mic:async o=>{
    limits.push([o.maxMs,o.maxSpeechMs]);
    return {spoke:false,clip:null};
  }});
  await voice.listen({maxMs:11000,expect:{answer:'moon'},audience:kids});
  await voice.listen({maxMs:6500,maxSpeechMs:6000,audience:kids});
  await voice.listen({maxMs:11000,audience:kids});
  expect(limits).toEqual([[11000,8000],[6500,6000],[11000,undefined]]);
});

test('sustained noise with no transcript does not request a second capture',async()=>{
  const voice=createVoice({bus:createBus(),now:()=>0,gate:gate([]),stt:scriptedSpeech(['']),
    mic:async()=>({spoke:true,clip:{...clip,ms:8300}})});
  expect(await voice.listen({maxMs:11000,expect:{answer:'moon'},audience:kids}))
    .toMatchObject({kind:'unclear',transcript:null,why:'long window without words'});
});
