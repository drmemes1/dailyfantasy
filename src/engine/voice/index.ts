// The voice engine (step F8, decision D4): listening windows, speech-to-text, understanding, and the privacy gate.
//
// - Providers sit behind small interfaces (SpeechToText here; TextToSpeech and Conversation in ../ai), so no vendor is
//   built in. The cloud ones are reached only through our own server (api/voice), which holds the keys.
// - The microphone listens only in a window the game opens, with an indicator on screen (VOICE_LISTENING events), and
//   only that clip may be sent. Nothing listens between windows.
// - The gate decides, for every window, whether audio may leave the device. Children's voices stay on the device until
//   the `childVoiceCloud` flag is on and a parent's consent is recorded. Who is listening is unknown in guest mode, and
//   unknown counts as a child (like unknown speed counts as moving).
// - When audio may not leave, or the network fails, the window still tells the game that someone spoke (loudness), so the
//   game plays on with its recordings.
import type { EventBus } from '../events';
import { understand, type Expect, type Understanding } from './understand';

export * from './understand';
export { createEndpoint, PAUSE_MS } from './endpoint';
export { openMicrophone } from './browser';
export { serverSpeech } from './server';
export { onDeviceSpeech } from './ondevice-lazy';   // the recognizer itself is in hear.js, fetched on first use
export type { OnDeviceSpeech } from './ondevice';
export type { BrowserMic } from './browser';

/** One clip from one listening window. */
export type Clip = { audio: Blob; mime: string; ms: number };
export type Transcript = { text: string; alternatives: string[]; provider: string; ms: number };
export type Hints = { expected?: readonly string[]; lang: string };

export interface SpeechToText {
  readonly name: string;
  /** True for providers that run on the device: their audio never leaves it. */
  readonly onDevice: boolean;
  transcribe(clip: Clip, hints: Hints): Promise<Transcript>;
}

/** What a listening window heard on the device: whether anyone spoke, and the clip if it was recorded. */
export type Heard = { spoke: boolean; clip: Clip | null; silentMic?: boolean };
/** Opens the microphone for one window. The browser one is in the game script; tests use a fake. */
export type Microphone = (o: { maxMs: number; maxSpeechMs?: number; record: boolean }) => Promise<Heard>;

export type Audience = { bands: readonly string[]; known: boolean };
export type Gate = {
  /** Whether this window's clip may go to a cloud speech provider, and if not, why. */
  cloud(a: Audience): { ok: boolean; why: string };
};

/** The privacy gate. Flags and consent are read on every call, so switching them off takes effect at once. */
export function createGate(o: { flag: (name: string) => boolean; consent: () => boolean; online: () => boolean }): Gate {
  return {
    cloud(a) {
      if (!o.flag('voice')) return { ok: false, why: 'voice is off' };
      if (!o.flag('voiceCloud')) return { ok: false, why: 'cloud speech is off' };
      if (!o.online()) return { ok: false, why: 'offline' };
      const children = !a.known || a.bands.length === 0 || a.bands.some(b => b !== 'grown-up');
      if (children && !(o.flag('childVoiceCloud') && o.consent())) return { ok: false, why: a.known ? 'a child is listening' : 'who is listening is unknown' };
      return { ok: true, why: 'allowed' };
    },
  };
}

export type Result = Understanding & { spoke: boolean; transcript: Transcript | null; why: string; silentMic?: boolean };

export type Voice = {
  /** One listening window: open, hear, close, understand. Never throws: failures fall back to loudness. */
  listen(o: { maxMs: number; maxSpeechMs?: number; expect?: Expect; audience: Audience; encounterId?: string }): Promise<Result>;
};

export function createVoice(o: { bus: EventBus; mic: Microphone; stt: SpeechToText | null; gate: Gate; now: () => number; timeoutMs?: number; firstTimeoutMs?:number; lang?: string }): Voice {
  let cold=true;
  const timeout = o.timeoutMs ?? 2500;
  const within = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error('slow')), ms))]);
  return {
    async listen({ maxMs, maxSpeechMs, expect, audience, encounterId }) {
      const stt = o.stt;
      const gate = stt && stt.onDevice ? { ok: true, why: 'on the device' } : stt ? o.gate.cloud(audience) : { ok: false, why: 'no speech provider' };
      o.bus.emit({ type: 'VOICE_LISTENING', open: true, encounterId: encounterId ?? null, at: o.now() });
      let heard: Heard;
      // Keep the full thinking time. Short answers shouldn't be held open
      // for the entire storytelling window by steady cabin noise.
      try { heard = await o.mic({ maxMs, maxSpeechMs:maxSpeechMs??(expect?8000:undefined), record: gate.ok }); } catch { heard = { spoke: false, clip: null }; }
      o.bus.emit({ type: 'VOICE_LISTENING', open: false, encounterId: encounterId ?? null, at: o.now() });
      const plain = (why: string): Result => ({ kind: 'unclear', spoke: heard.spoke, transcript: null, why, silentMic: heard.silentMic });
      if (!heard.spoke || !heard.clip || !stt || !gate.ok) return plain(heard.spoke ? gate.why : 'nobody spoke');
      let t: Transcript;
      // The first inference initializes the local model. Do not extend a cloud request.
      const deadline=stt.onDevice && cold ? o.firstTimeoutMs??timeout : timeout;
      try { t = await within(stt.transcribe(heard.clip, { expected: expect ? [expect.answer, ...(expect.accept || [])] : undefined, lang: o.lang ?? 'en' }), deadline); cold=false; }
      catch { return plain('speech-to-text failed'); }
      if (stt.onDevice && ![t.text, ...t.alternatives].some(word => word.trim())) {
        // Long empty captures (e.g. a fan or music) shouldn't immediately
        // trigger another recording. Short misses still get a second try.
        return plain(expect && heard.clip.ms>=8000?'long window without words':'no words recognized');
      }
      const u = understand([t.text, ...t.alternatives], expect);
      o.bus.emit({ type: 'VOICE_UNDERSTOOD', kind: u.kind, detail: u.kind === 'command' ? u.command : u.kind === 'topic' ? u.topic : u.kind === 'answer' ? u.verdict : '', provider: t.provider, encounterId: encounterId ?? null, at: o.now() });
      return { ...u, spoke: true, transcript: t, why: 'understood', silentMic: false };
    },
  };
}

/**
 * A speech provider that "hears" lines given in advance, for simulated drives (?say=…) and tests. On the device by
 * definition: it sends nothing anywhere.
 */
export function scriptedSpeech(lines: string[]): SpeechToText {
  let i = 0;
  return {
    name: 'scripted', onDevice: true,
    async transcribe() { const text = lines.length ? lines[i++ % lines.length] : ''; return { text, alternatives: [], provider: 'scripted', ms: 0 }; },
  };
}
