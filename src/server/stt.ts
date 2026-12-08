// POST /api/stt: transcribes one listening window's clip. OpenAI gpt-4o-mini-transcribe by default (GROO_STT_PROVIDER
// chooses: openai or deepgram), with the expected answers as a hint. The clip is passed straight to the provider and
// never stored here; the reply holds only the text. Deepgram is always called with mip_opt_out=true (no training).
import OpenAI, { toFile } from 'openai';
import { guard, json, metric, type Env } from './guard.js';

export type Transcribe = (audio: ArrayBuffer, mime: string, hint: string) => Promise<{ text: string; alternatives: string[] }>;

export function openaiTranscribe(client: OpenAI, model: string): Transcribe {
  return async (audio, mime, hint) => {
    const ext = mime.includes('mp4') ? 'mp4' : mime.includes('ogg') ? 'ogg' : 'webm';
    const r = await client.audio.transcriptions.create({ file: await toFile(audio, 'clip.' + ext, { type: mime }), model, language: 'en', prompt: hint });
    return { text: r.text, alternatives: [] };
  };
}
export function deepgramTranscribe(key: string, f: typeof fetch = fetch): Transcribe {
  return async (audio, mime, hint) => {
    const words = hint.split(/[,.]/).map(s => s.trim()).filter(Boolean).slice(0, 20).map(w => 'keyterm=' + encodeURIComponent(w)).join('&');
    const r = await f('https://api.deepgram.com/v1/listen?model=nova-3&language=en&smart_format=true&mip_opt_out=true&alternatives=3' + (words ? '&' + words : ''),
      { method: 'POST', headers: { authorization: 'Token ' + key, 'content-type': mime }, body: audio });
    if (!r.ok) throw new Error('deepgram ' + r.status);
    const d = await r.json() as { results?: { channels?: { alternatives?: { transcript: string }[] }[] } };
    const alts = (d.results?.channels?.[0]?.alternatives || []).map(a => a.transcript).filter(Boolean);
    return { text: alts[0] || '', alternatives: alts.slice(1) };
  };
}

export async function handleStt(req: Request, env: Env, deps: { transcribe?: Transcribe; fetch?: typeof fetch } = {}): Promise<Response> {
  const g = await guard(req, env, 'STT', { maxBytes: 2_000_000, fetch: deps.fetch });
  if (!g.ok) return json(g.status, { error: g.error });
  const mime = (req.headers.get('content-type') || '').split(';')[0];
  if (!/^audio\/(webm|mp4|ogg|wav|mpeg)$/.test(mime)) return json(415, { error: 'audio only' });
  const hint = (req.headers.get('x-groo-hint') || '').slice(0, 300);
  const audio = await req.arrayBuffer();
  if (audio.byteLength > 2_000_000 || audio.byteLength < 100) return json(413, { error: 'clip size' });
  const provider = env.GROO_STT_PROVIDER || 'openai', t0 = Date.now();
  const run = deps.transcribe ?? (provider === 'deepgram' ? deepgramTranscribe(env.DEEPGRAM_API_KEY || '')
    : openaiTranscribe(new OpenAI({ apiKey: env.OPENAI_API_KEY }), env.GROO_STT_MODEL || 'gpt-4o-mini-transcribe'));
  try {
    const r = await run(audio, mime, hint ? 'Expected answers: ' + hint + '.' : '');
    metric({ service: 'stt', provider, ok: true, ms: Date.now() - t0 });
    return json(200, { text: r.text.slice(0, 400), alternatives: r.alternatives.slice(0, 3).map(a => a.slice(0, 400)), provider, ms: Date.now() - t0 });
  } catch {
    metric({ service: 'stt', provider, ok: false, ms: Date.now() - t0, why: 'provider failed' });
    return json(502, { error: 'provider failed' });
  }
}
