// The game's side of cloud speech-to-text: sends one listening window's clip to our own server (/api/stt), which holds
// the provider key (OpenAI by default). Reached only when the gate allows it (grown-ups only until childVoiceCloud and
// consent). Signs in like the AI does: token() gives the whole Authorization value ("Device <car's link secret>"), or null.
import type { Clip, Hints, SpeechToText, Transcript } from './index';

export function serverSpeech(o: { url?: string; token?: () => string | null; timeoutMs?: number; fetch?: typeof fetch } = {}): SpeechToText {
  const f = o.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a)), url = o.url ?? '/api/stt';
  return {
    name: 'server', onDevice: false,
    async transcribe(clip: Clip, hints: Hints): Promise<Transcript> {
      const tok = o.token?.();
      const headers: Record<string, string> = { 'content-type': (clip.mime || 'audio/webm').split(';')[0] };
      if (tok) headers.authorization = tok;
      // Only the expected answers go as a hint: never a name.
      const hint = (hints.expected || []).join(', ').replace(/[^\p{L}\p{N} ,'-]/gu, '').slice(0, 300);
      if (hint) headers['x-groo-hint'] = hint;
      const r = await f(url, { method: 'POST', headers, body: clip.audio, signal: AbortSignal.timeout(o.timeoutMs ?? 8000) });
      if (!r.ok) throw new Error('speech server ' + r.status);
      const d = await r.json() as { text?: unknown; alternatives?: unknown; provider?: unknown; ms?: unknown };
      return {
        text: typeof d.text === 'string' ? d.text.slice(0, 400) : '',
        alternatives: Array.isArray(d.alternatives) ? d.alternatives.filter((a): a is string => typeof a === 'string').slice(0, 3) : [],
        provider: typeof d.provider === 'string' ? d.provider : 'server',
        ms: typeof d.ms === 'number' ? d.ms : 0,
      };
    },
  };
}
