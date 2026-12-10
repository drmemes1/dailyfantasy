// POST /api/tts: speaks one of Juniper's checked replies with a cloud voice (Hey Groo, owner's decision, December 2026).
//
// - One interface, CloudVoice: the endpoint never knows which provider speaks. GROO_TTS_PROVIDER picks one.
// - The voice is a placeholder until the owner picks one from the samples: OpenAI tts-1, "nova", using the existing
//   OPENAI_API_KEY. Changing it means adding a provider here, nothing else.
// - Only Juniper's words go out: short text that passes the same checks as an AI reply. Never what a child said,
//   never audio, never a name. Nothing is stored; the server log gets counts and timings only.
// - Behind the GROO_TTS kill switch, and the tester car's monthly cap (guard.ts) when the tester car calls.
import { checkReply } from '../engine/ai/index.js';
import { guard, json, metric, spend, type Env } from './guard.js';

export interface CloudVoice {
  readonly name: string;
  /** Speaks the text: the audio, its type, and what it cost in millionths of a dollar. */
  speak(text: string): Promise<{ audio: ArrayBuffer; type: string; micro: number }>;
}

/** The placeholder: OpenAI's tts-1 ($15 per million characters). */
export function openaiVoice(key: string, voice = 'nova', f: typeof fetch = fetch): CloudVoice {
  return {
    name: 'openai:tts-1:' + voice,
    async speak(text) {
      const r = await f('https://api.openai.com/v1/audio/speech', {
        method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
        body: JSON.stringify({ model: 'tts-1', voice, input: text, response_format: 'mp3' }),
      });
      if (!r.ok) throw new Error('tts ' + r.status);
      return { audio: await r.arrayBuffer(), type: 'audio/mpeg', micro: text.length * 15 };
    },
  };
}

export function pickVoice(env: Env, f?: typeof fetch): CloudVoice {
  const p = env.GROO_TTS_PROVIDER || 'openai';
  if (p === 'openai') return openaiVoice(env.OPENAI_API_KEY || '', env.GROO_TTS_VOICE || 'nova', f);
  throw new Error('unknown voice provider ' + p);
}

export async function handleTts(req: Request, env: Env, deps: { voice?: CloudVoice; fetch?: typeof fetch } = {}): Promise<Response> {
  const g = await guard(req, env, 'TTS', { maxBytes: 2048, fetch: deps.fetch, tester: true });
  if (!g.ok) return json(g.status, { error: g.error });
  let text = '';
  try { const b = await req.json() as { text?: unknown }; text = typeof b.text === 'string' ? b.text.replace(/\s+/g, ' ').trim() : ''; }
  catch { return json(400, { error: 'bad request' }); }
  if (!text || text.length > 300) return json(400, { error: 'bad request' });
  const c = checkReply({ say: text, verdict: 'none', end: true }, { ask: 'chat', heard: '', age: 'all', encounter: { kind: 'tts' } });
  if (!c.ok) { metric({ service: 'tts', provider: 'filter', ok: false, ms: 0, why: c.why }); return json(422, { error: 'not spoken', why: c.why }); }
  const v = deps.voice ?? pickVoice(env, deps.fetch), t0 = Date.now();
  try {
    const out = await v.speak(text);
    if (g.tester) await spend(env, g.tester, 'tts', out.micro, deps.fetch);
    metric({ service: 'tts', provider: v.name, ok: true, ms: Date.now() - t0, units: text.length });
    return new Response(out.audio, { status: 200, headers: { 'content-type': out.type, 'cache-control': 'no-store' } });
  } catch {
    metric({ service: 'tts', provider: v.name, ok: false, ms: Date.now() - t0, why: 'provider failed' });
    return json(502, { error: 'provider failed' });
  }
}
