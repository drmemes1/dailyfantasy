// POST /api/tts: speaks one of Juniper's (or another character's) checked lines (owner's decision, December 2026).
//
// - One interface, CloudVoice: speak(text, { character, style, mode }) -> audio. The endpoint never knows the provider.
// - ElevenLabs voices every character (ELEVENLABS_API_KEY, server only). Its best model for recorded lines, its fastest
//   for live answers, the same voice in both. OpenAI's gpt-4o-mini-tts is the fallback only, when an ElevenLabs call fails.
// - The Studio's narration settings (game_config_keys narration.*, read through get_public_config): the provider, a voice
//   ID per character, the two models and their prices. A character without a voice ID speaks in Juniper's voice.
// - Only the characters' words go out: short text that passes the same checks as an AI reply. Never what a child said,
//   never audio, never a name. Nothing is stored; the server log gets counts and timings only.
// - Behind the GROO_TTS kill switch, and the tester car's monthly cap (guard.ts) when the tester car calls.
// - No key ever reaches the browser or the log.
import { checkReply } from '../engine/ai/index.js';
import { guard, json, metric, spend, type Env } from './guard.js';
import { creditsLeft, spendCredits, type Credits } from './credits.js';

export const CHARACTERS = ['juniper', 'goblin', 'creature', 'narrator'] as const;
export type Character = typeof CHARACTERS[number];
export type Mode = 'recorded' | 'live';
export interface SpeakOptions {
  character?: Character; style?: string; mode?: Mode; format?: Format;
  /** The tester car's model comparison only: this ElevenLabs model, at its own credits a character, instead of the Studio's. */
  model?: string; creditsPerChar?: number;
  /** The lines said just before and after this one, so its tone joins theirs (ElevenLabs' previous_text / next_text). */
  previous?: string; next?: string;
}

/** The same for every clip, recorded or live (owner, December 2026): a high stability so the tone varies little from
 *  one line to the next, a little style, and one fixed seed. Changing these changes how every line sounds: re-record. */
export const VOICE_SETTINGS = { stability: 0.75, similarity_boost: 0.8, style: 0.15, use_speaker_boost: true } as const;
export const VOICE_SEED = 4242;
/** Models that refused previous_text / next_text: asked without them from then on (this server instance). */
const noContext = new Set<string>();
/** ElevenLabs output formats Groo uses: live answers at full quality, the recorded library smaller (it is downloaded). */
export type Format = 'mp3_44100_128' | 'mp3_44100_64' | 'mp3_22050_32';

export interface CloudVoice {
  readonly name: string;
  /** Speaks the text: the audio, its type, and what it cost in millionths of a dollar. */
  speak(text: string, o?: SpeakOptions): Promise<{ audio: ArrayBuffer; type: string; micro: number; provider: string }>;
}

/** How Juniper speaks (owner's brief). OpenAI takes it as an instruction; ElevenLabs gets it as voice settings. */
export const JUNIPER_STYLE = 'warm, playful storyteller for young children, unhurried, smiling, natural pauses';
/** OpenAI's built-in voices (the fallback). */
export const VOICES = ['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer', 'verse', 'marin', 'cedar'] as const;
export const TTS_MODEL = 'gpt-4o-mini-tts';
/** gpt-4o-mini-tts: about $0.015 a minute, counted at $20 per million characters. */
export const MICRO_PER_CHAR = 20;

/** The Studio's narration settings, with the defaults the migration sets. */
export interface Narration {
  provider: string; model_recorded: string; model_live: string;
  voices: Record<Character, string>; recorded_usd_per_1k: number; live_usd_per_1k: number; monthly_cap_usd: number;
  /** ElevenLabs credits: the plan's month, the reserve recording leaves for live answers, and each model's rate. */
  plan_credits: number; credit_reserve: number; recorded_credits_per_char: number; live_credits_per_char: number;
}
export const NARRATION_DEFAULTS: Narration = {
  provider: 'elevenlabs', model_recorded: 'eleven_v3', model_live: 'eleven_flash_v2_5',
  voices: { juniper: '', goblin: '', creature: '', narrator: '' }, recorded_usd_per_1k: 0.10, live_usd_per_1k: 0.05, monthly_cap_usd: 20,
  plan_credits: 30000, credit_reserve: 3000, recorded_credits_per_char: 1, live_credits_per_char: 0.5,
};
const VOICE_ID = /^[A-Za-z0-9]{10,40}$/, MODEL_ID = /^[a-z0-9_]{3,40}$/;
export function narrationFrom(c: Record<string, unknown>): Narration {
  const str = (k: string, d: string, re?: RegExp) => { const v = c['narration.' + k]; return typeof v === 'string' && (!re || re.test(v)) ? v : d; };
  const num = (k: string, d: number) => { const v = c['narration.' + k]; return typeof v === 'number' && v >= 0 ? v : d; };
  const D = NARRATION_DEFAULTS;
  return {
    provider: str('provider', D.provider), model_recorded: str('model_recorded', D.model_recorded, MODEL_ID), model_live: str('model_live', D.model_live, MODEL_ID),
    voices: Object.fromEntries(CHARACTERS.map(ch => [ch, str('voice_' + ch, '', VOICE_ID)])) as Record<Character, string>,
    recorded_usd_per_1k: num('recorded_usd_per_1k', D.recorded_usd_per_1k), live_usd_per_1k: num('live_usd_per_1k', D.live_usd_per_1k),
    monthly_cap_usd: num('monthly_cap_usd', D.monthly_cap_usd),
    plan_credits: num('plan_credits', D.plan_credits), credit_reserve: num('credit_reserve', D.credit_reserve),
    recorded_credits_per_char: num('recorded_credits_per_char', D.recorded_credits_per_char), live_credits_per_char: num('live_credits_per_char', D.live_credits_per_char),
  };
}
/** A character's ElevenLabs voice: its own, else Juniper's. Empty when Juniper has none yet. */
export const voiceFor = (n: Narration, ch: Character = 'juniper') => n.voices[ch] || n.voices.juniper;

let cached: { at: number; n: Narration } | null = null;
/** The narration settings from the Studio (cached a minute per server instance). The defaults if they can't be read. */
export async function narration(env: Env, f: typeof fetch = fetch): Promise<Narration> {
  if (cached && Date.now() - cached.at < 60000) return cached.n;
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL, key = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
  let n = NARRATION_DEFAULTS;
  try {
    if (url && key) {
      const r = await f(url.replace(/\/$/, '') + '/rest/v1/rpc/get_public_config', { method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: '{}' });
      if (r.ok) n = narrationFrom(await r.json() as Record<string, unknown>);
    }
  } catch { /* the defaults */ }
  cached = { at: Date.now(), n };
  return n;
}
export const _resetNarrationCache = () => { cached = null; };

/** ElevenLabs: the character's voice, the recorded or the live model. */
export function elevenVoice(key: string, n: Narration, f: typeof fetch = fetch): CloudVoice {
  return {
    name: 'elevenlabs',
    async speak(text, o = {}) {
      const voice = voiceFor(n, o.character), live = o.mode === 'live', model = o.model ?? (live ? n.model_live : n.model_recorded);
      if (!key || !voice) throw new Error('elevenlabs not set up');
      const ask = (context: boolean) => f(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=${o.format ?? 'mp3_44100_128'}`, {
        method: 'POST', headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
        body: JSON.stringify({ text, model_id: model, voice_settings: VOICE_SETTINGS, seed: VOICE_SEED,
          ...(context && o.previous ? { previous_text: o.previous } : {}), ...(context && o.next ? { next_text: o.next } : {}) }),
      });
      const context = !!(o.previous || o.next) && !noContext.has(model);
      let r = await ask(context);
      // A model that doesn't take the neighbouring lines: the same request without them (and remembered).
      if (context && (r.status === 400 || r.status === 422)) {
        const why = await r.clone().text().catch(() => '');
        if (/previous_text|next_text|context|stitch/i.test(why)) { noContext.add(model); r = await ask(false); }
      }
      if (!r.ok) {
        // Out of credits: never another voice (owner, December 2026). The caller plays the recorded line instead.
        const why = await r.text().catch(() => '');
        if (/quota|credit/i.test(why) || r.status === 402) throw new Error(NO_CREDITS);
        throw new Error('elevenlabs ' + r.status);
      }
      const per1k = o.model && o.creditsPerChar != null ? o.creditsPerChar * usdPer1kCredits(n) : live ? n.live_usd_per_1k : n.recorded_usd_per_1k;
      return { audio: await r.arrayBuffer(), type: 'audio/mpeg', micro: Math.round(text.length * per1k * 1000), provider: `elevenlabs:${model}:${voice}` };
    },
  };
}

/** OpenAI's gpt-4o-mini-tts, told how Juniper speaks: the fallback. */
export function openaiVoice(key: string, voice = 'coral', f: typeof fetch = fetch): CloudVoice {
  return {
    name: `openai:${TTS_MODEL}:${voice}`,
    async speak(text, o = {}) {
      const r = await f('https://api.openai.com/v1/audio/speech', {
        method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
        body: JSON.stringify({ model: TTS_MODEL, voice, input: text, instructions: o.style || JUNIPER_STYLE, response_format: 'mp3' }),
      });
      if (!r.ok) throw new Error('tts ' + r.status);
      return { audio: await r.arrayBuffer(), type: 'audio/mpeg', micro: text.length * MICRO_PER_CHAR, provider: `openai:${TTS_MODEL}:${voice}` };
    },
  };
}

/** ElevenLabs said the month's credits are spent. */
export const NO_CREDITS = 'elevenlabs: no credits left';

/** The first voice that answers: ElevenLabs, then OpenAI (fallback only, and never when the credits are spent). */
export function withFallback(...vs: CloudVoice[]): CloudVoice {
  return {
    name: vs.map(v => v.name).join('>'),
    async speak(text, o) {
      let last: unknown;
      for (const v of vs) { try { return await v.speak(text, o); } catch (e) { last = e; if ((e as Error)?.message === NO_CREDITS) throw e; } }
      throw last ?? new Error('no voice');
    },
  };
}

export async function pickVoice(env: Env, f?: typeof fetch): Promise<CloudVoice> {
  const n = await narration(env, f);
  const fallback = openaiVoice(env.OPENAI_API_KEY || '', env.GROO_TTS_VOICE || 'coral', f);
  return n.provider === 'elevenlabs' ? withFallback(elevenVoice(env.ELEVENLABS_API_KEY || '', n, f), fallback) : fallback;
}

/** What a credit costs on the owner's plan, in dollars per 1,000 credits (Starter: $6 for 30,000, so $0.20). */
export const usdPer1kCredits = (n: Narration) => n.recorded_credits_per_char > 0 ? n.recorded_usd_per_1k / n.recorded_credits_per_char : n.recorded_usd_per_1k;

export interface TtsModel { model_id: string; name: string; description?: string; max_characters?: number; credits_per_char: number; rates?: unknown; cost_factor?: unknown }
let modelCache: { at: number; list: TtsModel[] } | null = null;
export const _resetModelCache = () => { modelCache = null; };
/** ElevenLabs' current text-to-speech models and what each costs in credits a character (free to call; cached 10 minutes). */
export async function ttsModels(env: Env, f: typeof fetch = fetch): Promise<TtsModel[]> {
  if (modelCache && Date.now() - modelCache.at < 600_000) return modelCache.list;
  const r = await f('https://api.elevenlabs.io/v1/models', { headers: { 'xi-api-key': env.ELEVENLABS_API_KEY || '' } });
  if (!r.ok) throw new Error('elevenlabs ' + r.status);
  const list = (await r.json() as Record<string, any>[]).filter(m => m.can_do_text_to_speech !== false && typeof m.model_id === 'string').map(m => ({
    model_id: m.model_id, name: String(m.name ?? m.model_id), description: typeof m.description === 'string' ? m.description.slice(0, 300) : undefined,
    max_characters: m.maximum_text_length_per_request ?? m.max_characters_request_subscribed_user,
    credits_per_char: typeof m.model_rates?.character_cost_multiplier === 'number' ? m.model_rates.character_cost_multiplier : 1,
    rates: m.model_rates, cost_factor: m.token_cost_factor,
  }));
  modelCache = { at: Date.now(), list };
  return list;
}

/** The owner's tester car only: the models, so the Studio's settings can name them exactly and tester.html can compare
 *  them. Never returns the key. */
async function listModels(env: Env, f: typeof fetch = fetch): Promise<Response> {
  if (!env.ELEVENLABS_API_KEY) return json(503, { error: 'ElevenLabs is not set up' });
  try {
    const [list, n] = await Promise.all([ttsModels(env, f), narration(env, f)]);
    return json(200, list.map(m => ({ ...m, usd_per_1k_chars: Math.round(m.credits_per_char * usdPer1kCredits(n) * 1000) / 1000 })));
  } catch (e) { return json(502, { error: /^elevenlabs \d+$/.test((e as Error)?.message) ? (e as Error).message : 'provider failed' }); }
}

export async function handleTts(req: Request, env: Env, deps: { voice?: CloudVoice; fetch?: typeof fetch; credits?: () => Promise<Credits> } = {}): Promise<Response> {
  const g = await guard(req, env, 'TTS', { maxBytes: 2048, fetch: deps.fetch, tester: true });
  if (!g.ok) return json(g.status, { error: g.error });
  let text = '', o: SpeakOptions = {};
  try {
    const b = await req.json() as { text?: unknown; character?: unknown; mode?: unknown; models?: unknown; model?: unknown };
    if (b.models === true) return g.tester ? listModels(env, deps.fetch) : json(403, { error: 'tester car only' });
    if (b.model != null) {
      // Comparing models: the tester car only, and only a text-to-speech model ElevenLabs lists right now.
      if (!g.tester) return json(403, { error: 'tester car only' });
      if (typeof b.model !== 'string' || !MODEL_ID.test(b.model)) return json(400, { error: 'bad request' });
      if (!env.ELEVENLABS_API_KEY) return json(503, { error: 'ElevenLabs is not set up' });
      const m = (await ttsModels(env, deps.fetch).catch(() => [] as TtsModel[])).find(x => x.model_id === b.model);
      if (!m) return json(400, { error: 'unknown model' });
      o.model = m.model_id; o.creditsPerChar = m.credits_per_char;
    }
    text = typeof b.text === 'string' ? b.text.replace(/\s+/g, ' ').trim() : '';
    if (b.character != null) { if (!(CHARACTERS as readonly unknown[]).includes(b.character)) return json(400, { error: 'bad request' }); o.character = b.character as Character; }
    if (b.mode != null) { if (b.mode !== 'recorded' && b.mode !== 'live') return json(400, { error: 'bad request' }); o.mode = b.mode; }
    else o.mode = 'live';
  } catch { return json(400, { error: 'bad request' }); }
  if (!text || text.length > 300) return json(400, { error: 'bad request' });
  const c = checkReply({ say: text, verdict: 'none', end: true }, { ask: 'chat', heard: '', age: 'all', encounter: { kind: 'tts' } });
  if (!c.ok) { metric({ service: 'tts', provider: 'filter', ok: false, ms: 0, why: c.why }); return json(422, { error: 'not spoken', why: c.why }); }
  // Credits first: an answer the month's credits can't cover is refused, and Hey Groo plays its recorded
  // "can't answer that one right now" line (fallback), never a different voice.
  const n = await narration(env, deps.fetch), eleven = n.provider === 'elevenlabs' && !!n.voices.juniper;
  const cost = text.length * (o.creditsPerChar ?? (o.mode === 'live' ? n.live_credits_per_char : n.recorded_credits_per_char));
  const noCredits = () => { metric({ service: 'tts', provider: 'credits', ok: false, ms: 0, why: 'no credits left' }); return json(402, { error: 'no credits left', fallback: 'hey_sorry' }); };
  if (eleven) {
    const left = await (deps.credits ?? (() => creditsLeft(env, deps.fetch, n)))().catch(() => null);
    if (left && left.remaining < cost) return noCredits();
  }
  // A chosen model is heard as itself or not at all: never the OpenAI fallback.
  const v = deps.voice ?? (o.model ? elevenVoice(env.ELEVENLABS_API_KEY || '', n, deps.fetch) : await pickVoice(env, deps.fetch)), t0 = Date.now();
  try {
    const out = await v.speak(text, o);
    if (out.provider.startsWith('elevenlabs')) spendCredits(cost);
    if (g.tester) await spend(env, g.tester, 'tts', out.micro, deps.fetch);
    metric({ service: 'tts', provider: out.provider, ok: true, ms: Date.now() - t0, units: text.length });
    return new Response(out.audio, { status: 200, headers: { 'content-type': out.type, 'cache-control': 'no-store', 'x-groo-voice': out.provider.split(':').slice(0, 2).join(':'), 'x-groo-credits': String(out.provider.startsWith('elevenlabs') ? cost : 0) } });
  } catch (e) {
    if ((e as Error)?.message === NO_CREDITS) return noCredits();
    metric({ service: 'tts', provider: v.name, ok: false, ms: Date.now() - t0, why: 'provider failed' });
    return json(502, { error: 'provider failed' });
  }
}
