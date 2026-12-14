// Local speech recognition for answer windows.
// The recognizer runs in its own worker (listen-worker.js) so the map never waits. The model and its runtime come only
// from our own domain and are cached by the browser. A clip is decoded and trimmed here, recognized in the worker and
// then dropped: nothing in this file writes audio or words to storage, logs or the network.
import type { SpeechToText, Clip, Transcript } from './index';

export type OnDeviceState = 'idle' | 'loading' | 'ready' | 'failed';
export type OnDeviceSpeech = SpeechToText & {
  /** Starts the download and load once; later calls return the same promise. Never throws. */
  load(): Promise<boolean>;
  state(): OnDeviceState;
  /** Drops the model (the game calls this when the trip ends). */
  unload(): void;
};

type Msg = { t: string; req?: number; text?: string; message?: string };

/** Trims the silence around the speech, as the game's listening window does when it decides an answer has ended. */
export function trimSilence(a: Float32Array, rate = 16000): Float32Array {
  const f = Math.round(rate * 0.02), rms: number[] = [];
  for (let i = 0; i + f <= a.length; i += f) { let s = 0; for (let j = i; j < i + f; j++) s += a[j] * a[j]; rms.push(Math.sqrt(s / f)); }
  if (!rms.length) return a;
  const sorted = [...rms].sort((x, y) => x - y), floor = sorted[Math.floor(sorted.length * 0.2)], top = sorted[sorted.length - 1];
  const thr = floor + (top - floor) * 0.2;
  const first = rms.findIndex(v => v > thr), last = rms.length - 1 - [...rms].reverse().findIndex(v => v > thr);
  if (first < 0) return a;
  const pad = Math.round(rate * 0.35);
  return a.slice(Math.max(0, first * f - pad), Math.min(a.length, (last + 1) * f + pad));
}

/** A recorded clip as 16 kHz mono samples, which the models expect. */
async function decode16k(audio: Blob): Promise<Float32Array> {
  const buf = await audio.arrayBuffer();
  const pcm = /^audio\/x-groo-f32;rate=(\d+)$/.exec(audio.type);
  const probe = pcm ? new AudioBuffer({length: buf.byteLength / 4, sampleRate: Number(pcm[1]), numberOfChannels: 1})
    : await new OfflineAudioContext(1, 1, 16000).decodeAudioData(buf);
  if (pcm) probe.copyToChannel(new Float32Array(buf), 0);
  const ctx = new OfflineAudioContext(1, Math.max(1, Math.ceil(probe.duration * 16000)), 16000);
  const src = ctx.createBufferSource(); src.buffer = probe; src.connect(ctx.destination); src.start();
  return (await ctx.startRendering()).getChannelData(0).slice();
}

export function onDeviceSpeech(o: { model?: string; dtype?: string; workerUrl?: string; makeWorker?: () => Worker } = {}): OnDeviceSpeech {
  const model = o.model ?? 'moonshine-base', dtype = o.dtype ?? 'q8';
  let worker: Worker | null = null, loading: Promise<boolean> | null = null, state: OnDeviceState = 'idle', req = 0;
  const make = o.makeWorker ?? (() => new Worker(o.workerUrl ?? '/listen-worker.js', { type: 'module' }));
  let generation = 0;
  const pending = new Set<() => void>();
  function dispose() {
    for (const cancel of pending) cancel();
    worker?.terminate();
    worker = null;
  }
  const ask = (send: Record<string, unknown>, until: (m: Msg) => boolean, transfer: Transferable[] = []) => new Promise<Msg>((ok, no) => {
    if (!worker) { no(new Error('no worker')); return; }
    const w = worker;
    const cleanup = () => {
      clearTimeout(timer);
      pending.delete(fail);
      w.removeEventListener('message', h);
      w.removeEventListener('error', fail);
      w.removeEventListener('messageerror', fail);
    };
    const fail = () => { cleanup(); no(new Error('local speech unavailable')); };
    const h = (ev: MessageEvent<Msg>) => {
      const m = ev.data;
      if (m.t === 'error' && (m.req === undefined || m.req === send.req)) fail();
      else if (until(m)) { cleanup(); ok(m); }
    };
    const timer = setTimeout(fail, send.t === 'load' ? 80000 : 16000);
    pending.add(fail);
    w.addEventListener('message', h);
    w.addEventListener('error', fail);
    w.addEventListener('messageerror', fail);
    try { w.postMessage(send, transfer); } catch { fail(); }
  });
  // The game ships the WASM runtime. A GPU adapter alone does not establish
  // support for every operation in the model on an embedded browser.
  function load(): Promise<boolean> {
    if (loading && state !== 'failed') return loading;
    const id = ++generation;
    state = 'loading';
    loading = (async () => {
      for (const candidate of o.model ? [model] : [model, 'moonshine-tiny']) {
        try {
          worker = make();
          await ask({ t: 'load', model: candidate, dtype, device: 'wasm' }, m => m.t === 'ready');
          if (id !== generation) return false;
          state = 'ready'; return true;
        } catch {
          if (id !== generation) return false;
          dispose();
        }
      }
      state = 'failed'; return false;
    })();
    return loading;
  }
  return {
    name: 'on-device ' + model,
    onDevice: true,
    state: () => state,
    load,
    unload() { generation++; dispose(); loading = null; state = 'idle'; },
    async transcribe(clip: Clip): Promise<Transcript> {
      // Allow a download finishing just after an answer a short grace period.
      if (state === 'loading') await Promise.race([loading, new Promise(resolve => setTimeout(resolve, 1500))]);
      if (state !== 'ready') throw new Error('not ready');
      const session = generation;
      const t0 = performance.now(), id = ++req;
      const audio = trimSilence(await decode16k(clip.audio));
      if (session !== generation) throw new Error('cancelled');
      const r = await ask({ t: 'run', req: id, audio }, m => m.t === 'result' && m.req === id, [audio.buffer]).catch(error => {
        if (session === generation) { dispose(); state = 'failed'; }
        throw error;
      });
      return { text: r.text ?? '', alternatives: [], provider: 'on-device', ms: Math.round(performance.now() - t0) };
    },
  };
}
