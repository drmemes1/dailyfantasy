// POST /api/tts: speaks one of Juniper's checked replies with a cloud voice (Hey Groo, owner's decision, December 2026).
//
// - One interface, CloudVoice: the endpoint never knows which provider speaks. GROO_TTS_PROVIDER picks one.
// - OpenAI gpt-4o-mini-tts with Juniper's style instruction (JUNIPER_STYLE), using the existing OPENAI_API_KEY.
//   GROO_TTS_VOICE is the owner's pick; the tester page's samples may ask for any voice on the VOICES list.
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

/** Juniper's speaking style (owner's brief, December 2026). The recorded library uses the same words (content/voice.json). */
export const JUNIPER_STYLE = 'warm, playful storyteller for young children, unhurried, smiling, natural pauses';
/** OpenAI's built-in voices that the samples and the library may use. Anything else is refused. */
export const VOICES = ['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer', 'verse', 'marin', 'cedar'] as const;
export const TTS_MODEL = 'gpt-4o-mini-tts';
/** gpt-4o-mini-tts costs about $0.015 a minute of speech; at about 14 characters a second that is about $18 per million
 *  characters. Counted at $20 per million to stay on the safe side of the cap. */
export const MICRO_PER_CHAR = 20;

/** OpenAI's gpt-4o-mini-tts, told how Juniper speaks. */
export function openaiVoice(key: string, voice = 'coral', f: typeof fetch = fetch): CloudVoice {
  return {
    name: `openai:${TTS_MODEL}:${voice}`,
    async speak(text) {
      const r = await f('https://api.openai.com/v1/audio/speech', {
        method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
        body: JSON.stringify({ model: TTS_MODEL, voice, input: text, instructions: JUNIPER_STYLE, response_format: 'mp3' }),
      });
      if (!r.ok) throw new Error('tts ' + r.status);
      return { audio: await r.arrayBuffer(), type: 'audio/mpeg', micro: text.length * MICRO_PER_CHAR };
    },
  };
}

/** The voice for Hey Groo: GROO_TTS_VOICE (the owner's pick), or the one a sample on the tester page asks for. */
export function pickVoice(env: Env, f?: typeof fetch, voice?: string): CloudVoice {
  const p = env.GROO_TTS_PROVIDER || 'openai';
  if (p === 'openai') return openaiVoice(env.OPENAI_API_KEY || '', voice || env.GROO_TTS_VOICE || 'coral', f);
  throw new Error('unknown voice provider ' + p);
}

export async function handleTts(req: Request, env: Env, deps: { voice?: CloudVoice; fetch?: typeof fetch } = {}): Promise<Response> {
  const g = await guard(req, env, 'TTS', { maxBytes: 2048, fetch: deps.fetch, tester: true });
  if (!g.ok) return json(g.status, { error: g.error });
  let text = '', voice: string | undefined;
  try {
    const b = await req.json() as { text?: unknown; voice?: unknown };
    text = typeof b.text === 'string' ? b.text.replace(/\s+/g, ' ').trim() : '';
    if (b.voice != null) { if (typeof b.voice !== 'string' || !(VOICES as readonly string[]).includes(b.voice)) return json(400, { error: 'bad request' }); voice = b.voice; }
  } catch { return json(400, { error: 'bad request' }); }
  if (!text || text.length > 300) return json(400, { error: 'bad request' });
  const c = checkReply({ say: text, verdict: 'none', end: true }, { ask: 'chat', heard: '', age: 'all', encounter: { kind: 'tts' } });
  if (!c.ok) { metric({ service: 'tts', provider: 'filter', ok: false, ms: 0, why: c.why }); return json(422, { error: 'not spoken', why: c.why }); }
  const v = deps.voice ?? pickVoice(env, deps.fetch, voice), t0 = Date.now();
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
