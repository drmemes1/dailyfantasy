// How the game plays Juniper (voiceplay.js, fetched when a trip starts; never part of the start-up code, RULES.md
// section 2): every clip made even (src/engine/voice/smooth.ts), and lines with no ElevenLabs recording said live on
// the owner's tester car or skipped (owner, December 2026: never the old voice).
import { clipPlayer } from '../engine/voice/smooth';

export { clipPlayer };

export interface FillOptions {
  /** The tester car's pass, or nothing (then no line is said live). */
  pass(): string | null | false | undefined;
  /** The voice and fast model this build was made for (audio/format.json). */
  voice: string; model: string;
  /** New live lines allowed this trip; after that they are skipped. */
  perTrip?: number;
  fetch?: typeof fetch;
}

const wordsKey = (t: string) => { let h = 5381; for (let i = 0; i < t.length; i++) h = (Math.imul(h, 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36) + '-' + t.length; };

/** A line with no recording, said live with the fast model once and kept in this browser's cache (its address holds
 *  the voice, model and line, and a key of its words), then played from there. voice/unrecorded.json never holds a
 *  name, so a rider's name is never sent anywhere. Returns the audio, or null: skip the line. */
export function fill(o: FillOptions) {
  const f = o.fetch ?? fetch.bind(globalThis);
  let unrec: Promise<Record<string, string>> | null = null, left = o.perTrip ?? 40;
  return async (id: string): Promise<ArrayBuffer | null> => {
    const pass = o.pass();
    if (!pass || !o.voice || !o.model) return null;
    unrec ??= f('voice/unrecorded.json').then(r => r.ok ? r.json() : {}).catch(() => ({}));
    const text = (await unrec)[id];
    if (!text) return null;
    const url = '/voice-fill/' + encodeURIComponent(`${o.voice}|${o.model}|${id}`) + '?w=' + wordsKey(text);
    const cache = await caches.open('groo-voice-fill').catch(() => null);
    const hit = cache && await cache.match(url).catch(() => undefined);
    if (hit) return hit.arrayBuffer();
    if (left <= 0 || !navigator.onLine) return null;
    left--;
    try {
      const r = await f('/api/tts', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Tester ' + pass },
        body: JSON.stringify({ text, model: o.model, character: 'juniper' }) });
      if (!r.ok || !(r.headers.get('x-groo-voice') || '').startsWith('elevenlabs')) return null;   // never another voice
      const ab = await r.arrayBuffer();
      if (cache) cache.put(url, new Response(ab.slice(0), { headers: { 'content-type': 'audio/mpeg' } })).catch(() => {});
      return ab;
    } catch { return null; }
  };
}

// Read only published, static game scripts. Never pass family replies, names or destinations.
export { readPrompt } from '../minigames/audio';
let lines:Promise<Record<string,string>>|undefined;
export async function script(id:string){
  lines??=fetch('voice/unrecorded.json',{signal:AbortSignal.timeout(4500)})
    .then(r=>r.ok?r.json():{}).catch(()=>({}));
  return (await lines)[id]??'';
}
export {followup,afterAnswer,detailRequest} from './followup';
export {rideAudio} from './rideAudio';
export {withListeningCheck} from './listening';
