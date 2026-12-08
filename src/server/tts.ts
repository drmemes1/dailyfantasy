// POST /api/tts: speaks one new sentence of Juniper's in her voice (step F8). ElevenLabs by default (GROO_TTS_PROVIDER
// chooses: elevenlabs or google). Everything known in advance is a recording instead; this is only for sentences
// made up during the drive (AI answers). The text must pass the same check as Juniper's replies, and the game never
// sends a child's name. OpenAI's speech models are not offered: they shut down on 6 January 2027.
import { checkReply } from '../engine/ai';
import { guard, json, metric, type Env } from './guard';

export type Speak = (text: string) => Promise<{ audio: ArrayBuffer; mime: string }>;

/** ElevenLabs Flash: the most natural of the fast voices. `zeroRetention` needs an enterprise plan. */
export function elevenlabsSpeak(o: { key: string; voice: string; model?: string; zeroRetention?: boolean; fetch?: typeof fetch }): Speak {
  return async text => {
    const q = 'output_format=mp3_44100_64' + (o.zeroRetention ? '&enable_logging=false' : '');
    const r = await (o.fetch ?? fetch)(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(o.voice)}?${q}`, {
      method: 'POST', headers: { 'xi-api-key': o.key, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: o.model || 'eleven_flash_v2_5' }),
    });
    if (!r.ok) throw new Error('elevenlabs ' + r.status);
    return { audio: await r.arrayBuffer(), mime: 'audio/mpeg' };
  };
}

/** Google Cloud Text-to-Speech. Not logged by default. */
export function googleSpeak(o: { key: string; voice: string; fetch?: typeof fetch }): Speak {
  return async text => {
    const r = await (o.fetch ?? fetch)('https://texttospeech.googleapis.com/v1/text:synthesize', {
      method: 'POST', headers: { 'x-goog-api-key': o.key, 'content-type': 'application/json' },
      body: JSON.stringify({ input: { text }, voice: { languageCode: o.voice.slice(0, 5), name: o.voice }, audioConfig: { audioEncoding: 'MP3', speakingRate: 0.95 } }),
    });
    if (!r.ok) throw new Error('google ' + r.status);
    const d = await r.json() as { audioContent?: string };
    if (!d.audioContent) throw new Error('google: no audio');
    const bin = atob(d.audioContent), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return { audio: out.buffer, mime: 'audio/mpeg' };
  };
}

/** The same sentence is spoken once per server instance: saved audio, newest kept. */
export function audioCache(maxBytes = 20_000_000) {
  const m = new Map<string, { audio: ArrayBuffer; mime: string }>(); let bytes = 0;
  return {
    get(k: string) { const v = m.get(k); if (v) { m.delete(k); m.set(k, v); } return v; },
    set(k: string, v: { audio: ArrayBuffer; mime: string }) {
      m.set(k, v); bytes += v.audio.byteLength;
      while (bytes > maxBytes && m.size > 1) { const [k0, v0] = m.entries().next().value as [string, { audio: ArrayBuffer }]; m.delete(k0); bytes -= v0.audio.byteLength; }
    },
  };
}
const shared = audioCache();

export async function handleTts(req: Request, env: Env, deps: { speak?: Speak; fetch?: typeof fetch; cache?: ReturnType<typeof audioCache> } = {}): Promise<Response> {
  const g = await guard(req, env, 'TTS', { maxBytes: 2048, fetch: deps.fetch });
  if (!g.ok) return json(g.status, { error: g.error });
  let text = '';
  try { const b = await req.json() as { text?: unknown }; text = typeof b.text === 'string' ? b.text.replace(/\s+/g, ' ').trim() : ''; }
  catch { return json(400, { error: 'bad request' }); }
  if (!text || text.length > 400) return json(400, { error: 'text 1 to 400 characters' });
  const c = checkReply({ say: text, verdict: 'none', end: true }, { ask: 'chat', heard: '', age: 'all', encounter: { kind: 'tts' } });
  if (!c.ok) return json(422, { error: 'not spoken', why: c.why });
  const provider = env.GROO_TTS_PROVIDER || 'elevenlabs', voice = provider === 'google' ? env.GROO_TTS_VOICE || 'en-GB-Chirp3-HD-Aoede' : env.GROO_TTS_VOICE || '';
  const cache = deps.cache ?? shared, key = provider + '|' + voice + '|' + text, hit = cache.get(key);
  const send = (a: { audio: ArrayBuffer; mime: string }) => new Response(a.audio, { status: 200, headers: { 'content-type': a.mime, 'cache-control': 'private, max-age=86400' } });
  if (hit) { metric({ service: 'tts', provider: 'cache', ok: true, ms: 0, units: text.length }); return send(hit); }
  const speak = deps.speak ?? (provider === 'google' ? googleSpeak({ key: env.GOOGLE_TTS_API_KEY || '', voice })
    : elevenlabsSpeak({ key: env.ELEVENLABS_API_KEY || '', voice, model: env.GROO_TTS_MODEL, zeroRetention: env.GROO_TTS_ZERO_RETENTION === 'on' }));
  if (!deps.speak && provider !== 'google' && !voice) return json(503, { error: 'no voice chosen (GROO_TTS_VOICE)' });
  const t0 = Date.now();
  try {
    const a = await speak(text);
    cache.set(key, a);
    metric({ service: 'tts', provider, ok: true, ms: Date.now() - t0, units: text.length });
    return send(a);
  } catch {
    metric({ service: 'tts', provider, ok: false, ms: Date.now() - t0, why: 'provider failed' });
    return json(502, { error: 'provider failed' });
  }
}
