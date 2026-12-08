// The game's cloud speech client: one clip to our own server, signed in as the linked car, with only the expected
// answers as a hint; a failure throws so the voice engine falls back to loudness.
import { describe, expect, test } from 'vitest';
import { createGate, createVoice, serverSpeech } from '../../src/engine/voice';

const clip = { audio: new Blob([new Uint8Array(500)]), mime: 'audio/webm;codecs=opus', ms: 1500 };

describe('serverSpeech', () => {
  test('sends the clip with the car sign-in and the expected answers, and reads the reply', async () => {
    let seen: { url: string; h: Headers } | null = null;
    const stt = serverSpeech({ token: () => 'Device ' + 'a'.repeat(64), fetch: async (u, i) => { seen = { url: String(u), h: new Headers(i!.headers) }; return new Response(JSON.stringify({ text: 'blue whale', alternatives: ['blue wail'], provider: 'openai', ms: 300 })); } });
    const t = await stt.transcribe(clip, { expected: ['blue whale', 'whale'], lang: 'en' });
    expect(t).toEqual({ text: 'blue whale', alternatives: ['blue wail'], provider: 'openai', ms: 300 });
    expect(seen!.url).toBe('/api/stt');
    expect(seen!.h.get('authorization')).toBe('Device ' + 'a'.repeat(64));
    expect(seen!.h.get('content-type')).toBe('audio/webm');
    expect(seen!.h.get('x-groo-hint')).toBe('blue whale, whale');
    expect(stt.onDevice).toBe(false);
  });
  test('an unlinked car sends no sign-in, and a refusal throws', async () => {
    let auth: string | null = 'x';
    const stt = serverSpeech({ token: () => null, fetch: async (_u, i) => { auth = new Headers(i!.headers).get('authorization'); return new Response('{}', { status: 401 }); } });
    await expect(stt.transcribe(clip, { lang: 'en' })).rejects.toThrow();
    expect(auth).toBeNull();
  });
  test('a child listening: the clip never reaches the server', async () => {
    let called = false;
    const stt = serverSpeech({ fetch: async () => { called = true; return new Response('{}'); } });
    const bus = { emit() {}, on() { return () => {}; } } as any;
    const gate = createGate({ flag: () => true, consent: () => false, online: () => true });   // childVoiceCloud on, but no consent
    const v = createVoice({ bus, now: () => 0, gate, stt, mic: async () => ({ spoke: true, clip }) });
    const r = await v.listen({ maxMs: 1000, audience: { bands: ['4-6', 'grown-up'], known: true } });
    expect(called).toBe(false); expect(r.why).toBe('a child is listening');
    const g = await v.listen({ maxMs: 1000, audience: { bands: ['grown-up'], known: true } });
    expect(called).toBe(true); expect(g.transcript!.text).toBe('');   // a grown-up only: sent (the reply had no words)
  });
});
