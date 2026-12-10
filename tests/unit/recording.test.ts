import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { plan, isFinal, clipHash, fullRerecord, type VoiceLine, type Recorded } from '../../src/voice/plan';
import { handleRecord } from '../../src/server/record';
import { _resetNarrationCache } from '../../src/server/tts';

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
  const config = { 'narration.voice_juniper': m.voice, 'narration.model_recorded': 'best_model', 'narration.model_live': 'fast_model', 'narration.monthly_cap_usd': 20, 'narration.recorded_usd_per_1k': 0.1 };
  let calls: { url: string; init: RequestInit }[];
  let perms: string[], usage: number, inBucket: Set<string>, eleven: number;
  const fake = vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    if (url.endsWith('/rpc/get_public_config')) return new Response(JSON.stringify(config));
    if (url.endsWith('/rpc/my_admin_permissions')) return new Response(JSON.stringify(perms));
    if (url.endsWith('/rpc/admin_voice_usage')) return new Response(JSON.stringify({ chars: usage }));
    if (url.endsWith('/rpc/admin_voice_clip_add')) return new Response(JSON.stringify('new'));
    if (url.includes('/object/public/')) return new Response(null, { status: inBucket.has(url.split('/').pop()!) ? 200 : 400, headers: { 'content-length': '1234' } });
    if (url.includes('/storage/v1/object/public-assets/')) return new Response('{}');
    if (url.startsWith('https://api.elevenlabs.io/')) { eleven++; return new Response(new Uint8Array([1, 2, 3])); }
    return new Response('no', { status: 404 });
  });
  const post = (body: unknown, auth = 'Bearer staff-jwt') => handleRecord(new Request('https://x/api/record', { method: 'POST', headers: { authorization: auth }, body: JSON.stringify(body) }), env, { fetch: fake as unknown as typeof fetch });
  beforeEach(() => { calls = []; perms = ['*']; usage = 0; inBucket = new Set(); eleven = 0; _resetNarrationCache(); });

  it('records with the model the line\'s status asks for, uploads with the staff session and files it', async () => {
    const r = await post({ lines: [{ key: 'praise1', text: 'Brilliant!', final: true }, { key: 'gag-1', text: 'A cow winked.', final: false }] });
    expect(r.status).toBe(200);
    const out = await r.json();
    expect(out.results.map((x: any) => x.status)).toEqual(['recorded', 'recorded']);
    const tts = calls.filter(c => c.url.startsWith('https://api.elevenlabs.io/')).map(c => JSON.parse(String(c.init.body)).model_id).sort();
    expect(tts).toEqual(['best_model', 'fast_model']);
    expect(calls.every(c => !c.url.startsWith('https://api.elevenlabs.io/') || (c.url.includes(m.voice) && c.url.endsWith('output_format=mp3_44100_64')))).toBe(true);
    const up = calls.find(c => c.url.includes('/storage/v1/object/public-assets/voice/'))!;
    expect((up.init.headers as Record<string, string>).authorization).toBe('Bearer staff-jwt');
    expect(up.url).toMatch(/voice\/[0-9a-f]{64}\.mp3$/);
    const filed = calls.filter(c => c.url.endsWith('admin_voice_clip_add')).map(c => JSON.parse(String(c.init.body)));
    expect(filed.find(f => f.p_key === 'praise1')).toMatchObject({ p_hash: h(`Brilliant!|${m.voice}|best_model`), p_text_hash: h('Brilliant!'), p_model: 'best_model', p_final: true, p_chars: 10 });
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
    usage = 199_999;
    expect((await post({ lines: [{ key: 'a', text: 'Hello there', final: true }] })).status).toBe(402);
    expect(eleven).toBe(0);
  });

  it('leaves a line unrecorded when ElevenLabs fails: no fallback voice in the library', async () => {
    const failing = vi.fn(async (url: string, init?: RequestInit) => url.startsWith('https://api.elevenlabs.io/') ? new Response('x', { status: 500 }) : fake(url, init));
    const r = await handleRecord(new Request('https://x/api/record', { method: 'POST', headers: { authorization: 'Bearer s' }, body: JSON.stringify({ lines: [{ key: 'a', text: 'Hi', final: true }] }) }),
      { ...env, OPENAI_API_KEY: 'sk' }, { fetch: failing as unknown as typeof fetch });
    const out = await r.json();
    expect(out.results[0].status).toBe('failed');
    expect(calls.some(c => c.url.includes('openai'))).toBe(false);
    expect(calls.some(c => c.url.endsWith('admin_voice_clip_add'))).toBe(false);
  });
});
