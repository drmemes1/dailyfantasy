import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { plan, isFinal, clipHash, fullRerecord, monthPlan, type VoiceLine, type Recorded, type Todo } from '../../src/voice/plan';
import { handleRecord } from '../../src/server/record';
import { _resetNarrationCache, handleTts } from '../../src/server/tts';
import { _resetCredits } from '../../src/server/credits';

const rules = JSON.parse(readFileSync('content/recording.json', 'utf8'));
const m = { voice: '2OEeJcYw2f3bWMzzjVMU', best: 'best_model', fast: 'fast_model' };
const h = (s: string) => createHash('sha256').update(s).digest('hex');

describe('recording plan', () => {
  it('marks the owner\'s final kinds final and everything else draft', () => {
    for (const k of ['w_hello', 'praise3', 'to_left', 'mg_n_12', 'cs-alpha', 'mg_quiz_intro', 'heard2', 'first_person'])
      expect(isFinal({ key: k, kind: 'line' }, rules), k).toBe(true);
    for (const k of ['t-bdb59f23_q', 'gag-1', 'lm_statue_of_liberty_fact', 'wyr-3', 'amb_1'])
      expect(isFinal({ key: k, kind: 'line' }, rules), k).toBe(false);
    expect(isFinal({ key: 'olivia', kind: 'name' }, rules)).toBe(true);
  });

  it('lets the Library override the rules', () => {
    expect(isFinal({ key: 'gag-1', kind: 'line' }, rules, { 'gag-1': 'final' })).toBe(true);
    expect(isFinal({ key: 'praise3', kind: 'line' }, rules, { praise3: 'draft' })).toBe(false);
    expect(isFinal({ key: 'olivia', kind: 'name' }, rules, { 'name:olivia': 'draft' })).toBe(false);
  });

  it('files a recording by exact text, voice and model', async () => {
    expect(await clipHash('Moo!', 'v1234567890', 'm1')).toBe(h('Moo!|v1234567890|m1'));
    expect(await clipHash('Moo!', 'v1234567890', 'm1')).not.toBe(await clipHash('Moo! ', 'v1234567890', 'm1'));
  });

  it('records only what changed, and says why', async () => {
    const lines: VoiceLine[] = [
      { key: 'gag-1', text: 'A cow winked.', kind: 'line' },          // unchanged draft: nothing to do
      { key: 'gag-2', text: 'A pig flew, again.', kind: 'line' },     // edited
      { key: 'praise1', text: 'Brilliant!', kind: 'line' },           // final, only a draft so far: upgrade
      { key: 'gag-3', text: 'New line.', kind: 'line' },              // new
      { key: 'lm_far_fact', text: 'Far away.', kind: 'landmark' },   // far landmark: recorded on approach, not here
      { key: 'lm_near_fact', text: 'Close by.', kind: 'landmark', near: true },
    ];
    const rec = (key: string, text: string, model: string): Recorded => ({ hash: h(`${text}|${m.voice}|${model}`), line_key: key, text_hash: h(text), voice_id: m.voice, model });
    const recorded = [rec('gag-1', 'A cow winked.', m.fast), rec('gag-2', 'A pig flew.', m.fast), rec('praise1', 'Brilliant!', m.fast)];
    const p = await plan(lines, m, rules, {}, recorded);
    expect(p.done).toBe(1);
    expect(p.todo.map(t => [t.key, t.reason, t.model])).toEqual([
      ['gag-2', 'edited', m.fast], ['praise1', 'final', m.best], ['gag-3', 'new', m.fast], ['lm_near_fact', 'landmark', m.fast]]);
    expect(p.chars).toEqual({ new: 9, edited: 18, final: 10, revoice: 0, landmark: 9 });
    expect(p.total).toBe(46);
  });

  it('a new voice means every line again, and the warning counts it', async () => {
    const lines: VoiceLine[] = [{ key: 'gag-1', text: 'A cow winked.', kind: 'line' }];
    const old: Recorded[] = [{ hash: h(`A cow winked.|${m.voice}|${m.fast}`), line_key: 'gag-1', text_hash: h('A cow winked.'), voice_id: m.voice, model: m.fast }];
    const p = await plan(lines, { ...m, voice: 'NewVoice12345' }, rules, {}, old);
    expect(p.todo[0].reason).toBe('revoice');
    expect(fullRerecord(lines)).toEqual({ lines: 1, chars: 13 });
  });
});

describe('POST /api/record', () => {
  const env = { SUPABASE_URL: 'https://sb.test', SUPABASE_PUBLISHABLE_KEY: 'pub', ELEVENLABS_API_KEY: 'xi-secret' };
  const config = { 'narration.live_credits_per_char': 0.5, 'narration.recorded_credits_per_char': 1, 'narration.credit_reserve': 3000, 'narration.plan_credits': 30000, 'narration.live_usd_per_1k': 0.1, 'narration.voice_juniper': m.voice, 'narration.model_recorded': 'best_model', 'narration.model_live': 'fast_model', 'narration.monthly_cap_usd': 20, 'narration.recorded_usd_per_1k': 0.1 };
  let calls: { url: string; init: RequestInit }[];
  let perms: string[], usage: number, inBucket: Set<string>, eleven: number, sub: { character_count: number; character_limit: number } | null;
  const fake = vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    if (url.endsWith('/rpc/get_public_config')) return new Response(JSON.stringify(config));
    if (url.endsWith('/rpc/my_admin_permissions')) return new Response(JSON.stringify(perms));
    if (url.endsWith('/rpc/admin_voice_usage')) return new Response(JSON.stringify({ chars: usage, credits: usage }));
    if (url.endsWith('/v1/user/subscription')) return sub ? new Response(JSON.stringify(sub)) : new Response('{"detail":"missing permission"}', { status: 401 });
    if (url.endsWith('/rpc/voice_month_usage')) return new Response(JSON.stringify({ recorded_credits: 1000, live_micro_usd: 100000 }));
    if (url.endsWith('/rpc/admin_voice_clip_add')) return new Response(JSON.stringify('new'));
    if (url.includes('/object/public/')) return new Response(null, { status: inBucket.has(url.split('/').pop()!) ? 200 : 400, headers: { 'content-length': '1234' } });
    if (url.includes('/storage/v1/object/public-assets/')) return new Response('{}');
    if (url.startsWith('https://api.elevenlabs.io/v1/text-to-speech/')) { eleven++; return new Response(new Uint8Array([1, 2, 3])); }
    return new Response('no', { status: 404 });
  });
  const post = (body: unknown, auth = 'Bearer staff-jwt') => handleRecord(new Request('https://x/api/record', { method: 'POST', headers: { authorization: auth }, body: JSON.stringify(body) }), env, { fetch: fake as unknown as typeof fetch });
  beforeEach(() => { calls = []; perms = ['*']; usage = 0; inBucket = new Set(); eleven = 0; sub = null; _resetNarrationCache(); _resetCredits(); });

  it('records with the model the line\'s status asks for, uploads with the staff session and files it', async () => {
    const r = await post({ lines: [{ key: 'praise1', text: 'Brilliant!', final: true }, { key: 'gag-1', text: 'A cow winked.', final: false }] });
    expect(r.status).toBe(200);
    const out = await r.json();
    expect(out.results.map((x: any) => x.status)).toEqual(['recorded', 'recorded']);
    const tts = calls.filter(c => c.url.startsWith('https://api.elevenlabs.io/v1/text-to-speech/')).map(c => JSON.parse(String(c.init.body)).model_id).sort();
    expect(tts).toEqual(['best_model', 'fast_model']);
    expect(calls.every(c => !c.url.startsWith('https://api.elevenlabs.io/v1/text-to-speech/') || (c.url.includes(m.voice) && c.url.endsWith('output_format=mp3_44100_64')))).toBe(true);
    const up = calls.find(c => c.url.includes('/storage/v1/object/public-assets/voice/'))!;
    expect((up.init.headers as Record<string, string>).authorization).toBe('Bearer staff-jwt');
    expect(up.url).toMatch(/voice\/[0-9a-f]{64}\.mp3$/);
    const filed = calls.filter(c => c.url.endsWith('admin_voice_clip_add')).map(c => JSON.parse(String(c.init.body)));
    expect(filed.find(f => f.p_key === 'praise1')).toMatchObject({ p_hash: h(`Brilliant!|${m.voice}|best_model`), p_text_hash: h('Brilliant!'), p_model: 'best_model', p_final: true, p_chars: 10, p_credits: 10 });
    expect(filed.find(f => f.p_key === 'gag-1').p_credits).toBe(6.5);   // the fast model: half a credit a character
    expect(JSON.stringify(out)).not.toContain('xi-secret');
  });

  it('never pays twice for what is already in the bucket', async () => {
    inBucket.add(h(`Brilliant!|${m.voice}|best_model`) + '.mp3');
    const out = await (await post({ lines: [{ key: 'praise1', text: 'Brilliant!', final: true }] })).json();
    expect(out.results[0].status).toBe('cached');
    expect(eleven).toBe(0);
  });

  it('is for staff who manage assets only', async () => {
    expect((await post({ lines: [{ key: 'a', text: 'b', final: true }] }, '')).status).toBe(401);
    perms = ['content.read'];
    expect((await post({ lines: [{ key: 'a', text: 'b', final: true }] })).status).toBe(403);
    expect(eleven).toBe(0);
  });

  it('keeps chunks small and stops at the month\'s cap', async () => {
    expect((await post({ lines: Array.from({ length: 21 }, (_, i) => ({ key: 'k' + i, text: 'x', final: false })) })).status).toBe(400);
    expect((await post({ lines: [{ key: 'bad key!', text: 'x', final: false }] })).status).toBe(400);
    usage = 199_999;   // credits recorded this month: past the $20 cap at $0.10 per 1,000 (rate 1)
    expect((await post({ lines: [{ key: 'a', text: 'Hello there', final: true }] })).status).toBe(402);
    expect(eleven).toBe(0);
  });

  it('leaves a line unrecorded when ElevenLabs fails: no fallback voice in the library', async () => {
    const failing = vi.fn(async (url: string, init?: RequestInit) => url.startsWith('https://api.elevenlabs.io/v1/text-to-speech/') ? new Response('x', { status: 500 }) : fake(url, init));
    const r = await handleRecord(new Request('https://x/api/record', { method: 'POST', headers: { authorization: 'Bearer s' }, body: JSON.stringify({ lines: [{ key: 'a', text: 'Hi', final: true }] }) }),
      { ...env, OPENAI_API_KEY: 'sk' }, { fetch: failing as unknown as typeof fetch });
    const out = await r.json();
    expect(out.results[0].status).toBe('failed');
    expect(calls.some(c => c.url.includes('openai'))).toBe(false);
    expect(calls.some(c => c.url.endsWith('admin_voice_clip_add'))).toBe(false);
  });

  it('stops while 3,000 credits remain: ElevenLabs\' own count first', async () => {
    sub = { character_count: 26_990, character_limit: 30_000 };   // 3,010 left
    const r = await post({ lines: [{ key: 'praise1', text: 'Brilliant, well done!', final: true }] });   // 21 credits
    expect(r.status).toBe(402);
    expect((await r.json()).error).toMatch(/fewer than 3,000 credits \(3,010 left\)/);
    expect(eleven).toBe(0);
  });

  it('estimates the credits when the key may not read them: recorded plus live this month', async () => {
    _resetCredits();
    const { creditsLeft } = await import('../../src/server/credits');
    const c = await creditsLeft(env as any, fake as unknown as typeof fetch);
    // 1,000 recorded + $0.10 of live answers at $0.10 per 1,000 characters, 0.5 credit each = 500
    expect(c).toMatchObject({ source: 'estimate', limit: 30_000, used: 1500, remaining: 28_500 });
    sub = { character_count: 100, character_limit: 30_000 }; _resetCredits();
    expect(await creditsLeft(env as any, fake as unknown as typeof fetch)).toMatchObject({ source: 'elevenlabs', remaining: 29_900 });
  });
});

describe('live answers when the credits run out', () => {
  const env = { SUPABASE_URL: 'https://sb.test', SUPABASE_PUBLISHABLE_KEY: 'pub', ELEVENLABS_API_KEY: 'xi', OPENAI_API_KEY: 'sk', GROO_TTS: 'on' };
  const config = { 'narration.voice_juniper': '2OEeJcYw2f3bWMzzjVMU', 'narration.provider': 'elevenlabs' };
  beforeEach(() => { _resetNarrationCache(); _resetCredits(); });
  const fetcher = (eleven: Response) => vi.fn(async (url: string) => {
    if (url.endsWith('/rpc/get_public_config')) return new Response(JSON.stringify(config));
    if (url.endsWith('/rpc/tester_car_budget')) return new Response(JSON.stringify({ ok: true, car: 'c1', spent_micro: 0 }));
    if (url.endsWith('/rpc/tester_car_spend')) return new Response('{}');
    if (url.startsWith('https://api.elevenlabs.io/v1/text-to-speech/')) return eleven;
    if (url.includes('openai')) return new Response(new Uint8Array([9]));
    return new Response('{}', { status: 404 });
  });
  const ask = (f: any, credits?: () => Promise<any>) => handleTts(new Request('https://x/api/tts', { method: 'POST', headers: { authorization: 'Tester ' + 'a'.repeat(64) },
    body: JSON.stringify({ text: 'Cows say moo to their friends.' }) }), env, { fetch: f, credits });

  it('refuses before speaking when the credits can\'t cover it, and names the recorded line', async () => {
    const f = fetcher(new Response(new Uint8Array([1])));
    const r = await ask(f, async () => ({ remaining: 5, limit: 30000, used: 29995, resets_at: null, source: 'elevenlabs' }));
    expect(r.status).toBe(402);
    expect(await r.json()).toEqual({ error: 'no credits left', fallback: 'hey_sorry' });
    expect(f.mock.calls.some(([u]) => String(u).includes('text-to-speech') || String(u).includes('openai'))).toBe(false);
  });

  it('never switches to another voice when ElevenLabs says the quota is spent', async () => {
    const f = fetcher(new Response('{"detail":{"status":"quota_exceeded"}}', { status: 401 }));
    const r = await ask(f, async () => ({ remaining: 1000, limit: 30000, used: 29000, resets_at: null, source: 'estimate' }));
    expect(r.status).toBe(402);
    expect(f.mock.calls.some(([u]) => String(u).includes('openai'))).toBe(false);
  });
});

describe('this month\'s plan (owner\'s order, stops at the reserve)', () => {
  const r = { bestCredits: 1, fastCredits: 0.5, bestPrice: 0.2, fastPrice: 0.1 };
  const t = (key: string, n: number, final: boolean, kind: VoiceLine['kind'] = 'line', weight?: number): Todo =>
    ({ key, text: 'x'.repeat(n), kind, final, weight, near: kind === 'landmark' ? true : undefined, model: '', hash: '', text_hash: '', reason: 'new' });
  const todo = [t('amb_1', 100, false), t('lm_x_fact', 100, false, 'landmark'), t('wyr-1', 100, false), t('gag-a', 100, false), t('gag-b', 100, false, 'line', 5),
    t('praise1', 100, true), t('t-1_q', 100, false), t('mg_n_3', 100, true)];

  it('orders final lines, then step 2 by kind and weight, then landmarks; other drafts wait', () => {
    const p = monthPlan(todo, 100_000, 3000, r);
    expect(p.now.map(x => x.key)).toEqual(['praise1', 'mg_n_3', 't-1_q', 'gag-b', 'gag-a', 'wyr-1', 'lm_x_fact']);
    expect(p.later.map(x => x.key)).toEqual(['amb_1']);
    expect(p.steps.map(s => [s.step, s.lines, s.credits])).toEqual([[1, 2, 200], [2, 4, 200], [3, 1, 50], [4, 1, 50]]);
  });

  it('stops while the reserve is left, and never jumps the order', () => {
    // 3,250 left, 3,000 kept: 250 credits to record. Finals 200, then t-1_q (50) fits exactly; the rest waits.
    const p = monthPlan(todo, 3250, 3000, r);
    expect(p.budget).toBe(250);
    expect(p.now.map(x => x.key)).toEqual(['praise1', 'mg_n_3', 't-1_q']);
    expect(p.later.map(x => x.key)).toEqual(['gag-b', 'gag-a', 'wyr-1', 'lm_x_fact', 'amb_1']);
    expect(monthPlan(todo, 2000, 3000, r).now).toEqual([]);
  });
});
