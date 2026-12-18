// The browser's microphone for listening windows (decision D4). One stream is opened when the trip starts (after the
// start tap or explicit auto-ride opt-in with existing browser permission); between windows nothing reads it and nothing is recorded.
// Loudness goes through a voice-band filter so road rumble and wind count less. A clip is recorded only when the window
// asks for one (the privacy gate said yes), from the window's start to its end, and never leaves this file except as
// the window's result.
import { createEndpoint } from './endpoint';
import type { Microphone, Heard } from './index';

export type BrowserMic = {
  close: () => void;
  active: () => boolean;
  canRecord: () => boolean;
  /** One listening window. `onLevel` drives the on-screen indicator. */
  window: (o: { waitMs: number; maxSpeechMs?: number; record: boolean; age?: string; onLevel?: (l: number) => void }) => Promise<Heard & { silentMic: boolean }>;
  /** As a Microphone for the voice engine. */
  asMicrophone: (age: () => string | undefined, onLevel?: (l: number) => void) => Microphone;
};

// Return a fixed explanation only. Browser errors can include device details.
export async function openMicrophone(ctx: AudioContext, explain?: (message: string) => void): Promise<BrowserMic | null> {
  const failed = (reason: string) => { explain?.(reason); return null; };
  if (!navigator.mediaDevices?.getUserMedia) return failed('This browser does not offer microphone access. Try a passenger device.');
  let stream: MediaStream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
  catch (error) {
    switch ((error as Error)?.name) {
      case 'NotAllowedError': case 'SecurityError':
        return failed('Microphone access blocked. Allow this site to use the mic if your browser permits it.');
      case 'NotFoundError': case 'DevicesNotFoundError':
        return failed('No microphone available to this browser. Try a passenger device.');
      case 'NotReadableError': case 'TrackStartError':
        return failed('Microphone busy or unavailable. Close other audio apps and retry.');
      default: return failed('Could not open the microphone. Try again while parked.');
    }
  }
  const close = () => stream.getTracks().forEach(t => t.stop());
  const active = () => stream.getAudioTracks().some(t => t.readyState === 'live');
  try {
    const src = ctx.createMediaStreamSource(stream), hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), an = ctx.createAnalyser();
    hp.type = 'highpass'; hp.frequency.value = 250; lp.type = 'lowpass'; lp.frequency.value = 3500;
    // Cover most of each 100 ms poll so a short syllable is less likely to fall between samples.
    an.fftSize = ctx.sampleRate > 32000 ? 4096 : 2048; const buf = new Float32Array(an.fftSize);
    src.connect(hp).connect(lp).connect(an);
    const level = () => { an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v; return Math.sqrt(s / buf.length); };
    let capturing = true;
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find(m => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(m)) || '';

    // Some embedded browsers expose Web Audio but no usable MediaRecorder.
    // Collect mono PCM only during an authorized answer window, never between turns.
    const pcmAvailable = typeof ctx.createScriptProcessor === 'function';
    const window: BrowserMic['window'] = ({ waitMs, maxSpeechMs, record, age, onLevel }) => new Promise(done => {
      const ep = createEndpoint({ waitMs, maxSpeechMs, age }), chunks: Blob[] = [], t0 = performance.now();
      let rec: MediaRecorder | null = null;
      if (record && mime) { try { rec = new MediaRecorder(stream, { mimeType: mime }); rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); }; rec.start(); capturing = true; } catch { capturing = false; rec = null; } }
      let pcm: ScriptProcessorNode | undefined;
      if (record && !rec && pcmAvailable) {
        try {
          const node = ctx.createScriptProcessor(2048, 1, 1);
          pcm = node;
          const limit = Math.ceil((waitMs + 21000) * ctx.sampleRate / 2048000);
          node.onaudioprocess = e => {
            if (chunks.length < limit) chunks.push(new Blob([e.inputBuffer.getChannelData(0).slice()]));
            // The output stays silent, so the microphone never plays through the speakers.
          };
          src.connect(node);
          node.connect(ctx.destination);
          capturing = true;
        } catch { capturing = false; }
      }
      const iv = setInterval(() => {
        const l = level(); onLevel?.(l);
        if (active() && ep.feed(l, 100) !== 'done') return;
        clearInterval(iv);
        const r = ep.result(), ms = Math.round(performance.now() - t0);
        if (pcm) {
          pcm.onaudioprocess = null;
          pcm.disconnect();
          try { src.disconnect(pcm); } catch { /* connection failed */ }
          const format = 'audio/x-groo-f32;rate=' + ctx.sampleRate;
          done({ spoke: r.spoke, silentMic: r.silentMic, clip: r.spoke && chunks.length ?
            { audio: new Blob(chunks, { type: format }), mime: format, ms } : null });
          return;
        }
        if (!rec) { done({ spoke: r.spoke, clip: null, silentMic: r.silentMic }); return; }
        const keep = r.spoke;
        rec.onstop = () => done({ spoke: r.spoke, silentMic: r.silentMic, clip: keep && chunks.length ? { audio: new Blob(chunks, { type: mime }), mime, ms } : null });
        try { rec.stop(); } catch { done({ spoke: r.spoke, clip: null, silentMic: r.silentMic }); }
      }, 100);
    });

    return {
      close, active, canRecord: () => (!!mime || pcmAvailable) && capturing, window,
      asMicrophone: (age, onLevel) => async ({ maxMs, maxSpeechMs, record }) => {
        const h = await window({ waitMs: maxMs, maxSpeechMs, record, age: age(), onLevel });
        return { spoke: h.spoke, clip: h.clip, silentMic: h.silentMic };
      },
    };
  } catch { close(); return failed('This browser could not use the microphone audio. Try a passenger device.'); }
}
