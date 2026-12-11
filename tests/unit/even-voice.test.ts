// Even recorded lines (owner, December 2026): the same voice settings and seed for every clip, the neighbouring lines
// as context, and every clip trimmed and brought to the same loudness before it plays.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { evenOut, EVEN } from '../../src/engine/voice/smooth';
import { _resetNarrationCache, elevenVoice, NARRATION_DEFAULTS, VOICE_SEED, VOICE_SETTINGS } from '../../src/server/tts';
import { handleRecord } from '../../src/server/record';
import { _resetCredits } from '../../src/server/credits';

const RATE = 16000;
/** `lead` s of silence, `speech` s of a tone at `amp`, `tail` s of silence. */
const clip = (lead: number, speech: number, tail: number, amp: number) => {
  const a = new Float32Array(Math.round((lead + speech + tail) * RATE)), s = Math.round(lead * RATE), e = s + Math.round(speech * RATE);
  for (let i = s; i < e; i++) a[i] = amp * Math.sin(2 * Math.PI * 220 * i / RATE);
  return a;
};

describe('every clip made even', () => {
  it('cuts the silence before and after, whatever it was, and adds the same lead-in and tail', () => {
    for (const [lead, tail] of [[0.02, 0.9], [0.6, 0.05], [0.3, 0.3]]) {
      const e = evenOut([clip(lead, 1, tail, 0.3)], RATE);
      expect(Math.abs(e.start - lead * RATE)).toBeLessThan(RATE * 0.01);
      expect(Math.abs(e.end - (lead + 1) * RATE)).toBeLessThan(RATE * 0.01);
      expect([e.lead, e.tail]).toEqual([RATE * EVEN.leadMs / 1000, RATE * EVEN.tailMs / 1000]);
    }
  });

  it('brings a quiet clip and a loud clip to the same speech level', () => {
    const level = (amp: number) => { const e = evenOut([clip(0.1, 1, 0.1, amp)], RATE); return (amp / Math.SQRT2) * e.gain; };
    expect(level(0.05)).toBeCloseTo(EVEN.target, 2);
    expect(level(0.4)).toBeCloseTo(EVEN.target, 2);
  });

  it('never pushes a peak past full scale, nor blows a near-silent clip into noise', () => {
    const spiky = clip(0.1, 1, 0.1, 0.02); spiky[RATE] = 0.9;
    expect(evenOut([spiky], RATE).gain * 0.9).toBeLessThanOrEqual(EVEN.peak + 1e-6);
    expect(evenOut([clip(0.1, 1, 0.1, 0.012)], RATE).gain).toBeLessThanOrEqual(EVEN.maxGain);
  });

  it('a click is not speech, and an all-silent clip is left alone', () => {
    const click = clip(0.5, 1, 0.5, 0.3); click[100] = 0.8;
    expect(Math.abs(evenOut([click], RATE).start - 0.5 * RATE)).toBeLessThan(RATE * 0.01);
    expect(evenOut([new Float32Array(RATE)], RATE)).toEqual({ start: 0, end: RATE, gain: 1, lead: 0, tail: 0 });
  });
});

describe('the same voice settings and seed for every clip, with the lines around it', () => {
  const n = { ...NARRATION_DEFAULTS, voices: { ...NARRATION_DEFAULTS.voices, juniper: 'JuniperVoice0001' }, model_recorded: 'eleven_v4_turbo', model_live: 'eleven_v4_turbo' };
  const bodies = (f: any) => f.mock.calls.map(([, i]: [string, RequestInit]) => JSON.parse(String(i.body)));

  it('sends one stability, style and seed for recorded and live lines alike', async () => {
    const f = vi.fn(async () => new Response(new Uint8Array([1])));
    const v = elevenVoice('k', n, f as unknown as typeof fetch);
    await v.speak('Hello there!', { mode: 'recorded' });
    await v.speak('Hello again!', { mode: 'live' });
    for (const b of bodies(f)) expect(b).toMatchObject({ voice_settings: VOICE_SETTINGS, seed: VOICE_SEED });
    expect(VOICE_SETTINGS.stability).toBeGreaterThanOrEqual(0.7);
  });

  it('passes the previous and next lines, and asks again without them if the model refuses them', async () => {
    let refuse = true;
    const f = vi.fn(async (_u: string, i: RequestInit) => {
      const b = JSON.parse(String(i.body));
      if (refuse && b.previous_text) return new Response('{"detail":"previous_text is not supported for this model"}', { status: 400 });
      return new Response(new Uint8Array([1]));
    });
    const v = elevenVoice('k', { ...n, model_recorded: 'model_without_context' }, f as unknown as typeof fetch);
    await v.speak('Middle line.', { mode: 'recorded', previous: 'First line.', next: 'Last line.' });
    expect(bodies(f).map((b: any) => [b.previous_text, b.next_text])).toEqual([['First line.', 'Last line.'], [undefined, undefined]]);
    await v.speak('Another.', { mode: 'recorded', previous: 'Before.' });   // remembered: no second refusal
    expect(bodies(f).slice(2).map((b: any) => b.previous_text)).toEqual([undefined]);
    refuse = false;
    const ok = elevenVoice('k', n, f as unknown as typeof fetch);
    await ok.speak('With context.', { mode: 'recorded', previous: 'Before.', next: 'After.' });
    expect(bodies(f).at(-1)).toMatchObject({ previous_text: 'Before.', next_text: 'After.' });
  });
});

describe('the Studio sends each line\'s neighbours when recording', () => {
  const env = { SUPABASE_URL: 'https://sb.test', SUPABASE_PUBLISHABLE_KEY: 'pub', ELEVENLABS_API_KEY: 'xi' };
  const config = { 'narration.voice_juniper': 'JuniperVoice0001', 'narration.model_recorded': 'eleven_v4_turbo', 'narration.model_live': 'eleven_v4_turbo',
    'narration.recorded_credits_per_char': 0.5, 'narration.live_credits_per_char': 0.5 };
  let tts: any[];
  const fake = vi.fn(async (url: string, init: RequestInit = {}) => {
    if (url.endsWith('/rpc/get_public_config')) return new Response(JSON.stringify(config));
    if (url.endsWith('/rpc/my_admin_permissions')) return new Response('["*"]');
    if (url.endsWith('/rpc/admin_voice_usage')) return new Response('{"chars":0,"credits":0}');
    if (url.endsWith('/v1/user/subscription')) return new Response('{"character_count":0,"character_limit":30000}');
    if (url.endsWith('/rpc/admin_voice_clip_add')) return new Response('"new"');
    if (url.includes('/object/public/')) return new Response(null, { status: 400 });
    if (url.includes('/storage/v1/object/public-assets/')) return new Response('{}');
    if (url.startsWith('https://api.elevenlabs.io/v1/text-to-speech/')) { tts.push(JSON.parse(String(init.body))); return new Response(new Uint8Array([1])); }
    return new Response('no', { status: 404 });
  });
  const post = (lines: unknown) => handleRecord(new Request('https://x/api/record', { method: 'POST', headers: { authorization: 'Bearer s' }, body: JSON.stringify({ lines }) }), env, { fetch: fake as unknown as typeof fetch });
  beforeEach(() => { tts = []; _resetNarrationCache(); _resetCredits(); });

  it('passes them to ElevenLabs, never for a name', async () => {
    const r = await post([{ key: 'gag-1', text: 'A cow winked.', final: false, previous: 'Look!', next: 'Moo!' },
      { key: 'name:olivia', text: 'Olivia!', final: true, previous: 'Look!', next: 'Moo!' }]);
    expect(r.status).toBe(200);
    expect(tts.find(b => b.text === 'A cow winked.')).toMatchObject({ previous_text: 'Look!', next_text: 'Moo!', seed: VOICE_SEED });
    expect(tts.find(b => b.text === 'Olivia!')).not.toHaveProperty('previous_text');
  });

  it('refuses neighbours that are not text', async () => {
    expect((await post([{ key: 'gag-1', text: 'Hi', final: false, previous: 5 }])).status).toBe(400);
  });
});
