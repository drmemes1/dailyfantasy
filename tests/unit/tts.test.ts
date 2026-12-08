// The speech endpoint (src/server/tts.ts) and the game's client for it: checked text only, off unless switched on.
import { describe, expect, test } from 'vitest';
import { audioCache, elevenlabsSpeak, googleSpeak, handleTts } from '../../src/server/tts';
import { serverSpeech } from '../../src/engine/ai';

const env = { GROO_TTS: 'on', GROO_TTS_VOICE: 'juniper', SUPABASE_URL: 'https://x.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'pk' };
const signedIn: typeof fetch = async () => new Response(JSON.stringify({ id: 'u1' }));
const post = (text: string) => new Request('https://g/api/tts', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: JSON.stringify({ text }) });

describe('POST /api/tts', () => {
  let calls = 0;
  const speak = async () => { calls++; return { audio: new Uint8Array([1, 2, 3]).buffer, mime: 'audio/mpeg' }; };
  test('speaks a checked sentence', async () => {
    const r = await handleTts(post('Blue whales sing to each other!'), env, { speak, fetch: signedIn, cache: audioCache() });
    expect(r.status).toBe(200); expect(r.headers.get('content-type')).toBe('audio/mpeg'); expect((await r.arrayBuffer()).byteLength).toBe(3);
  });
  test('the same sentence is made once', async () => {
    calls = 0; const cache = audioCache();
    for (let i = 0; i < 3; i++) await handleTts(post('Whales!'), env, { speak, fetch: signedIn, cache });
    expect(calls).toBe(1);
  });
  test('will not say contact details or off-limits words', async () => {
    expect((await handleTts(post('Go to www.x.com'), env, { speak, fetch: signedIn })).status).toBe(422);
    expect((await handleTts(post('Subscribe on YouTube'), env, { speak, fetch: signedIn })).status).toBe(422);
  });
  test('off unless switched on', async () => expect((await handleTts(post('Hi'), { ...env, GROO_TTS: undefined }, { speak, fetch: signedIn })).status).toBe(503));
  test('too long is refused', async () => expect((await handleTts(post('a'.repeat(401)), env, { speak, fetch: signedIn })).status).toBe(400));
  test('a provider failure is a 502', async () => expect((await handleTts(post('Hello there'), env, { speak: async () => { throw new Error(); }, fetch: signedIn, cache: audioCache() })).status).toBe(502));
});

describe('providers', () => {
  test('ElevenLabs: the voice, key and model go where its API expects them', async () => {
    let url = '', init: RequestInit = {};
    await elevenlabsSpeak({ key: 'k', voice: 'v1', zeroRetention: true, fetch: async (u, i) => { url = String(u); init = i!; return new Response(new Uint8Array(4)); } })('Hi');
    expect(url).toMatch(/\/v1\/text-to-speech\/v1\?.*enable_logging=false/);
    expect((init.headers as Record<string, string>)['xi-api-key']).toBe('k'); expect(JSON.parse(String(init.body)).model_id).toBe('eleven_flash_v2_5');
  });
  test('Google: base64 audio is decoded', async () => {
    const a = await googleSpeak({ key: 'k', voice: 'en-GB-x', fetch: async () => new Response(JSON.stringify({ audioContent: btoa('abc') })) })('Hi');
    expect(new Uint8Array(a.audio)).toEqual(new Uint8Array([97, 98, 99]));
  });
});

describe('the game client', () => {
  test('fetches once per sentence and returns audio', async () => {
    let n = 0; const s = serverSpeech({ fetch: async () => { n++; return new Response(new Uint8Array(3), { headers: { 'content-type': 'audio/mpeg' } }); } });
    expect(await s.speak('Hi')).not.toBeNull(); await s.speak('Hi'); expect(n).toBe(1);
  });
  test('a failure is null: the game plays a recording', async () => {
    expect(await serverSpeech({ fetch: async () => new Response('{}', { status: 503 }) }).speak('Hi')).toBeNull();
    expect(await serverSpeech({ fetch: async () => { throw new Error(); } }).speak('Hi')).toBeNull();
  });
});
