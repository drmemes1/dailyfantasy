// POST /api/record: the Studio records a chunk of Juniper's lines with ElevenLabs (owner's decision, December 2026).
//
// - Staff only: the caller's own Supabase session must hold assets.manage (or every permission). The audio goes into
//   the public-assets bucket as voice/<hash>.mp3 with that same session, and admin_voice_clip_add files it. No secret
//   Supabase key is involved.
// - hash = sha256("text|voice|model"): a recording that already exists is never made again (src/voice/plan.ts).
// - ElevenLabs only. If it fails, the line is left unrecorded: a fallback voice never enters the library.
// - The Studio decides what to record and asks the owner first (over 20,000 characters, or a full re-record after a
//   voice or model change). This route enforces the size of one chunk, the credits (it stops while the reserve is
//   left for live answers, src/server/credits.ts) and the month's dollar cap in the narration settings.
// - Only the characters' own lines go out. The key never leaves the server.
import { json, type Env } from './guard.js';
import { narration, elevenVoice } from './tts.js';
import { creditsLeft, spendCredits } from './credits.js';
import { clipHash, sha256 } from '../voice/plan.js';

export const CHUNK_LINES = 20, CHUNK_CHARS = 5000, LINE_CHARS = 1000;
const KEY = /^[A-Za-z0-9_.:-]{1,120}$/;

export interface RecordLine {
  key: string; text: string; final: boolean;
  /** The lines said around this one in the game (never a name), so ElevenLabs keeps the tone even across them. */
  previous?: string; next?: string;
}
export interface RecordResult { key: string; hash?: string; status: 'recorded' | 'cached' | 'failed'; reason?: string; chars: number; error?: string }

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

export async function handleRecord(req: Request, env: Env, deps: { fetch?: typeof fetch } = {}): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return json(401, { error: 'staff only' });
  const base = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/$/, ''), anon = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!base || !anon) return json(503, { error: 'accounts are not set up' });
  const key = env.ELEVENLABS_API_KEY;
  if (!key) return json(503, { error: 'ElevenLabs is not set up' });
  const f = deps.fetch ?? fetch;
  const rpc = async (fn: string, body: unknown = {}) => {
    const r = await f(`${base}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: anon, authorization: auth, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(`${fn} ${r.status}`);
    return r.json();
  };

  let body: { lines?: RecordLine[] };
  try { body = await req.json(); } catch { return json(400, { error: 'bad JSON' }); }
  const lines = Array.isArray(body.lines) ? body.lines : [];
  if (!lines.length || lines.length > CHUNK_LINES) return json(400, { error: `between 1 and ${CHUNK_LINES} lines` });
  for (const l of lines) {
    if (!l || typeof l.key !== 'string' || !KEY.test(l.key) || typeof l.text !== 'string' || !l.text.trim() || l.text.length > LINE_CHARS || typeof l.final !== 'boolean')
      return json(400, { error: 'each line needs a key, its text (up to 1,000 characters) and final' });
    for (const c of [l.previous, l.next]) if (c != null && (typeof c !== 'string' || c.length > LINE_CHARS)) return json(400, { error: 'previous and next are text, up to 1,000 characters' });
  }
  const chars = lines.reduce((a, l) => a + l.text.length, 0);
  if (chars > CHUNK_CHARS) return json(400, { error: `at most ${CHUNK_CHARS} characters a chunk` });

  try {
    const p = await rpc('my_admin_permissions');
    if (!Array.isArray(p) || !(p.includes('assets.manage') || p.includes('*'))) return json(403, { error: 'only staff who manage assets can record' });
  } catch { return json(502, { error: 'could not check the sign-in' }); }

  const n = await narration(env, f), voice = n.voices.juniper;
  if (!voice) return json(503, { error: 'Juniper has no ElevenLabs voice ID yet (narration.voice_juniper)' });
  // Credits are the real limit: recording stops while the reserve is left for live answers (owner, December 2026).
  const rate = (l: RecordLine) => l.final ? n.recorded_credits_per_char : n.live_credits_per_char;
  const need = lines.reduce((a, l) => a + l.text.length * rate(l), 0);
  const left = await creditsLeft(env, f, n).catch(() => null);
  if (!left) return json(502, { error: 'could not read the credits left' });
  if (left.remaining - need < n.credit_reserve)
    return json(402, { error: `this would leave fewer than ${n.credit_reserve.toLocaleString('en')} credits (${Math.round(left.remaining).toLocaleString('en')} left)`, credits: left });
  // And the month's dollar cap: credits recorded this month at the best model's price per credit, plus this chunk.
  try {
    const u = await rpc('admin_voice_usage') as { credits?: number };
    const perCredit = n.recorded_credits_per_char > 0 ? n.recorded_usd_per_1k / 1000 / n.recorded_credits_per_char : 0;
    if ((Number(u.credits ?? 0) + need) * perCredit > n.monthly_cap_usd) return json(402, { error: `this month's voice cap ($${n.monthly_cap_usd}) would be passed` });
  } catch { return json(502, { error: 'could not read this month\'s recording' }); }

  const results = await pool(lines, 4, async (l): Promise<RecordResult> => {
    const model = l.final ? n.model_recorded : n.model_live;
    const hash = await clipHash(l.text, voice, model), text_hash = await sha256(l.text);
    const object = `${base}/storage/v1/object/public-assets/voice/${hash}.mp3`;
    const file = (bytes: number) => rpc('admin_voice_clip_add', { p_hash: hash, p_key: l.key, p_text_hash: text_hash, p_voice: voice, p_model: model, p_chars: l.text.length, p_bytes: bytes, p_final: l.final, p_credits: l.text.length * rate(l) });
    try {
      // Already in the bucket (say, a chunk that stopped after uploading): file it, never pay for it twice.
      const head = await f(`${base}/storage/v1/object/public/public-assets/voice/${hash}.mp3`, { method: 'HEAD' });
      if (head.ok) { const reason = await file(Number(head.headers.get('content-length')) || 1) as string; return { key: l.key, hash, status: 'cached', reason, chars: 0 }; }
      const said = await elevenVoice(key, { ...n, model_recorded: model }, f).speak(l.text, { character: 'juniper', mode: 'recorded', format: l.key.startsWith('name:') ? 'mp3_22050_32' : 'mp3_44100_64',
        ...(l.key.startsWith('name:') ? {} : { previous: l.previous || undefined, next: l.next || undefined }) });
      const up = await f(object, { method: 'POST', headers: { apikey: anon, authorization: auth, 'content-type': 'audio/mpeg', 'x-upsert': 'true', 'cache-control': '31536000' }, body: said.audio });
      if (!up.ok) throw new Error('upload ' + up.status);
      spendCredits(l.text.length * rate(l));
      const reason = await file(said.audio.byteLength) as string;
      return { key: l.key, hash, status: reason === 'cached' ? 'cached' : 'recorded', reason, chars: l.text.length };
    } catch (e) {
      return { key: l.key, hash, status: 'failed', chars: 0, error: String((e as Error).message || e).slice(0, 80) };
    }
  });
  const recorded = results.filter(r => r.status === 'recorded');
  console.log(JSON.stringify({ groo_metric: 1, service: 'record', lines: lines.length, recorded: recorded.length, chars: recorded.reduce((a, r) => a + r.chars, 0), failed: results.filter(r => r.status === 'failed').length }));
  return json(200, { voice, models: { best: n.model_recorded, fast: n.model_live }, results, credits: await creditsLeft(env, f, n).catch(() => null) });
}
