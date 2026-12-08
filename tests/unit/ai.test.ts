// Juniper's conversation (src/engine/ai) and the paid endpoints (src/server): replies are checked, and nothing paid runs
// unless it is switched on and the caller is a signed-in grown-up.
import { describe, expect, test } from 'vitest';
import { checkReply, mockConversation, serverConversation, SYSTEM_PROMPT, userTurn, type TurnRequest } from '../../src/engine/ai';
import { handleAi } from '../../src/server/ai';
import { handleStt } from '../../src/server/stt';

const q: TurnRequest = { ask: 'judge', heard: 'um a big blue whale', age: '7-10', encounter: { kind: 'treasure', question: 'What is the largest animal that has ever lived?', answer: 'The blue whale', fact: 'It is longer than a basketball court.' } };

describe('the reply check', () => {
  const ok = (say: string, r: Partial<TurnRequest> = {}) => checkReply({ say, verdict: 'none', end: true }, { ...q, ask: 'more', ...r });
  test('a kind, short reply passes', () => expect(ok('Blue whales sing songs that travel across the ocean!').ok).toBe(true));
  test.each([
    ['Visit www.whales.com to learn more', 'contact details or a link'], ['Ask your mum to call 555 123 4567', 'contact details or a link'],
    ['Watch videos on YouTube about whales', 'an off-limits word'], ['That is wrong, try again', 'not praise'],
    ['hi '.repeat(70), 'too long'],
  ])('"%s" is dropped (%s)', (say, why) => expect(ok(say)).toEqual({ ok: false, why }));
  test('a hint that gives the answer away is dropped', () => expect(ok('It is the blue whale!', { ask: 'hint' })).toEqual({ ok: false, why: 'the hint gives the answer away' }));
  test('a hint that describes is kept', () => expect(ok('It lives in the ocean and it is bigger than a bus.', { ask: 'hint' }).ok).toBe(true));
  test('something not in the reply format is dropped', () => expect(checkReply({ text: 'hi' }, q)).toEqual({ ok: false, why: 'not in the reply format' }));
  test('a verdict is kept only when judging', () => expect(checkReply({ say: 'Fun!', verdict: 'right', end: true }, { ...q, ask: 'more' })).toMatchObject({ ok: true, reply: { verdict: 'none' } }));
});

describe('the prompt', () => {
  test('the character prompt forbids personal details and keeps hints from giving the answer', () => {
    expect(SYSTEM_PROMPT).toMatch(/Never:[\s\S]*name/); expect(SYSTEM_PROMPT).toMatch(/hint[\s\S]*answer/);
  });
  test('the user turn holds the encounter and what was heard, and nothing else', () => {
    expect(Object.keys(JSON.parse(userTurn(q))).sort()).toEqual(['age', 'encounter', 'hintsGiven', 'playerSaid', 'task']);
  });
});

describe('the mock (no key, offline)', () => {
  const m = mockConversation();
  test('judges by meaning', async () => expect(await m.turn(q)).toMatchObject({ verdict: 'right' }));
  test('gives a hint without the answer', async () => {
    const r = await m.turn({ ...q, ask: 'hint' });
    expect(checkReply(r, { ...q, ask: 'hint' }).ok).toBe(true);
  });
});

const env = { GROO_AI: 'on', GROO_STT: 'on', SUPABASE_URL: 'https://x.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'pk' };
const signedIn: typeof fetch = async () => new Response(JSON.stringify({ id: 'u1' }), { status: 200 });
const signedOut: typeof fetch = async () => new Response('{}', { status: 401 });
const post = (body: unknown, h: Record<string, string> = { authorization: 'Bearer t' }) => new Request('https://g/api/ai', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) });

describe('POST /api/ai', () => {
  const ask = async () => ({ say: 'Yes! It is the blue whale!', verdict: 'right', end: true });
  test('off unless switched on', async () => expect((await handleAi(post(q), { ...env, GROO_AI: undefined }, { ask, fetch: signedIn })).status).toBe(503));
  test('refuses without a sign-in', async () => expect((await handleAi(post(q, {}), env, { ask, fetch: signedIn })).status).toBe(401));
  test('refuses a session Supabase rejects', async () => expect((await handleAi(post(q), env, { ask, fetch: signedOut })).status).toBe(401));
  test('refuses a malformed turn', async () => expect((await handleAi(post({ ask: 'anything' }), env, { ask, fetch: signedIn })).status).toBe(400));
  test('answers a good turn', async () => {
    const r = await handleAi(post(q), env, { ask, fetch: signedIn });
    expect(r.status).toBe(200); expect(await r.json()).toEqual({ say: 'Yes! It is the blue whale!', verdict: 'right', end: true });
  });
  test('drops a reply that fails the check', async () => expect((await handleAi(post(q), env, { ask: async () => ({ say: 'see www.x.com', verdict: 'right', end: true }), fetch: signedIn })).status).toBe(422));
  test('a provider failure is a 502, not a crash', async () => expect((await handleAi(post(q), env, { ask: async () => { throw new Error('x'); }, fetch: signedIn })).status).toBe(502));
});

describe('POST /api/stt', () => {
  const audio = (type = 'audio/webm', n = 2000) => new Request('https://g/api/stt', { method: 'POST', headers: { 'content-type': type, authorization: 'Bearer t', 'x-groo-hint': 'blue whale' }, body: new Uint8Array(n) });
  const transcribe = async (_a: ArrayBuffer, _m: string, hint: string) => ({ text: hint.includes('blue whale') ? 'a blue whale' : '?', alternatives: [] });
  test('transcribes a clip, with the expected answers as a hint', async () => {
    const r = await handleStt(audio(), env, { transcribe, fetch: signedIn });
    expect(r.status).toBe(200); expect(await r.json()).toMatchObject({ text: 'a blue whale' });
  });
  test('audio only', async () => expect((await handleStt(audio('text/plain'), env, { transcribe, fetch: signedIn })).status).toBe(415));
  test('off unless switched on', async () => expect((await handleStt(audio(), { ...env, GROO_STT: 'off' }, { transcribe, fetch: signedIn })).status).toBe(503));
});

describe('the game client', () => {
  test('a reply that fails the check becomes null: the game plays a recorded line', async () => {
    const c = serverConversation({ fetch: async () => new Response(JSON.stringify({ say: 'call 555 123 4567', verdict: 'none', end: true })) });
    expect(await c.safeTurn({ ...q, ask: 'more' })).toBeNull();
  });
  test('a slow server becomes null', async () => {
    const c = serverConversation({ timeoutMs: 20, fetch: (_u, i) => new Promise((_, no) => (i!.signal as AbortSignal).addEventListener('abort', () => no(new Error('aborted')))) });
    expect(await c.safeTurn(q)).toBeNull();
  });
});
