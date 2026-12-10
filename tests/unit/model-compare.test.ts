// tester.html's model comparison: the owner's tester car may ask for any ElevenLabs speech model by name, priced at
// that model's own credits a character; nobody else can, and a chosen model never falls back to another voice.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { priceModel } from '../../src/voice/plan';
import { _resetModelCache, _resetNarrationCache, handleTts } from '../../src/server/tts';
import { _resetCredits, handleCredits } from '../../src/server/credits';

const env = { SUPABASE_URL: 'https://sb.test', SUPABASE_PUBLISHABLE_KEY: 'pub', ELEVENLABS_API_KEY: 'xi-secret', OPENAI_API_KEY: 'sk', GROO_TTS: 'on' };
const config = { 'narration.voice_juniper': '2OEeJcYw2f3bWMzzjVMU', 'narration.provider': 'elevenlabs', 'narration.model_recorded': 'eleven_v4',
  'narration.model_live': 'eleven_v4_turbo', 'narration.recorded_usd_per_1k': 0.2, 'narration.live_usd_per_1k': 0.1 };
const MODELS = [
  { model_id: 'eleven_v4', name: 'Eleven v4', can_do_text_to_speech: true, model_rates: { character_cost_multiplier: 1 } },
  { model_id: 'eleven_flash_v2_5', name: 'Eleven Flash v2.5', can_do_text_to_speech: true, model_rates: { character_cost_multiplier: 0.5 } },
  { model_id: 'eleven_sts', name: 'Speech to speech', can_do_text_to_speech: false },
];
const fetcher = (tts: () => Response = () => new Response(new Uint8Array([1, 2]))) => vi.fn(async (url: string, init?: RequestInit) => {
  if (url.endsWith('/rpc/get_public_config')) return new Response(JSON.stringify(config));
  if (url.endsWith('/rpc/tester_car_budget')) return new Response(JSON.stringify({ ok: true, car: 'c1', spent_micro: 0 }));
  if (url.endsWith('/rpc/tester_car_spend')) return new Response('{}');
  if (url.endsWith('/rpc/voice_month_usage')) return new Response(JSON.stringify({ recorded_credits: 0, live_micro_usd: 0 }));
  if (url === 'https://api.elevenlabs.io/v1/models') return new Response(JSON.stringify(MODELS));
  if (url === 'https://api.elevenlabs.io/v1/user/subscription') return new Response('{}', { status: 401 });
  if (url.startsWith('https://api.elevenlabs.io/v1/text-to-speech/')) return tts();
  if (url.includes('openai')) return new Response(new Uint8Array([9]));
  return new Response('{}', { status: 404 });
});
const tester = { authorization: 'Tester ' + 'a'.repeat(64) };
const ask = (body: object, f: any, headers: Record<string, string> = tester) =>
  handleTts(new Request('https://x/api/tts', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }), env, { fetch: f });
const ttsCalls = (f: any) => f.mock.calls.filter(([u]: [string]) => u.includes('text-to-speech')).map(([, i]: [string, RequestInit]) => JSON.parse(String(i.body)).model_id);

describe('comparing voice models (tester car only)', () => {
  beforeEach(() => { _resetNarrationCache(); _resetCredits(); _resetModelCache(); });

  it('lists each speech model with its credits a character and dollars per 1,000 characters, never the key', async () => {
    const r = await ask({ models: true }, fetcher());
    const text = await r.text();
    expect(r.status).toBe(200);
    expect(JSON.parse(text).map((m: any) => [m.model_id, m.credits_per_char, m.usd_per_1k_chars])).toEqual([['eleven_v4', 1, 0.2], ['eleven_flash_v2_5', 0.5, 0.1]]);
    expect(text).not.toContain('xi-secret');
  });

  it('speaks with the chosen model and reports its credits', async () => {
    const f = fetcher();
    const r = await ask({ text: 'Cows say moo to their friends.', model: 'eleven_flash_v2_5' }, f);
    expect(r.status).toBe(200);
    expect(r.headers.get('x-groo-voice')).toBe('elevenlabs:eleven_flash_v2_5');
    expect(r.headers.get('x-groo-credits')).toBe('15');   // 30 characters at 0.5
    expect(ttsCalls(f)).toEqual(['eleven_flash_v2_5']);
  });

  it('refuses a model ElevenLabs does not list for speech, and anyone but the tester car', async () => {
    const f = fetcher();
    expect((await ask({ text: 'Hello there!', model: 'eleven_sts' }, f)).status).toBe(400);
    expect((await ask({ text: 'Hello there!', model: 'Not A Model!' }, f)).status).toBe(400);
    expect((await ask({ text: 'Hello there!', model: 'eleven_v4' }, f, { authorization: 'Device ' + 'd'.repeat(20) })).status).not.toBe(200);
    expect(ttsCalls(f)).toEqual([]);
  });

  it('never falls back to OpenAI when the chosen model fails', async () => {
    const f = fetcher(() => new Response('', { status: 500 }));
    const r = await ask({ text: 'Hello there!', model: 'eleven_v4' }, f);
    expect(r.status).toBe(502);
    expect(f.mock.calls.some(([u]) => String(u).includes('openai'))).toBe(false);
  });

  it('the credits route tells the page what a credit costs and which models are in use', async () => {
    const r = await handleCredits(new Request('https://x/api/credits', { headers: tester }), env, { fetch: fetcher() as unknown as typeof fetch });
    expect(await r.json()).toMatchObject({ limit: 30000, reserve: 3000, usd_per_1k_credits: 0.2, models: { best: 'eleven_v4', fast: 'eleven_v4_turbo' } });
  });
});

describe('what one model would cost', () => {
  const starter = { limit: 30000, reserve: 3000, usd_per_1k_credits: 0.2 };
  it('prices the library and live answers in credits, dollars and months of the plan', () => {
    expect(priceModel(1, starter, 87078, 15000)).toMatchObject({ per1k: 0.2, lib: 87078, months: 4, live: 15000 });
    const half = priceModel(0.5, starter, 87078, 15000);
    expect(half).toMatchObject({ per1k: 0.1, lib: 43539, months: 2, live: 7500 });
    expect(half.libUsd).toBeCloseTo(8.71, 2);
    expect(half.liveUsd).toBeCloseTo(1.5, 5);
  });
});
