// On-device speech recognition, in a worker so the map never waits for it (docs/LISTENING.md).
// The model and the runtime come only from our own domain (/models/, /vendor/ort/); the browser caches them for offline use.
// Audio arrives as a Float32Array (16 kHz mono) for one listening window, is recognized in memory and then dropped:
// nothing here writes audio or text to storage, logs or the network.
import { env, pipeline } from '@huggingface/transformers';

type Asr = (audio: Float32Array, opts?: Record<string, unknown>) => Promise<{ text: string } | Array<{ text: string }>>;
type In =
  | { t: 'load'; model: string; dtype: string; device: 'webgpu' | 'wasm' }
  | { t: 'run'; req: number; audio: Float32Array; maxTokens?: number }
  | { t: 'unload' };

const origin = self.location.origin;
env.allowLocalModels = false;
env.allowRemoteModels = true;              // "remote" here is our own domain, set just below
env.remoteHost = origin + '/models/';
env.remotePathTemplate = '{model}/';
env.useBrowserCache = true;                // downloaded once, kept for offline use
const onnx = (env.backends as any).onnx;
if (onnx?.wasm) { onnx.wasm.wasmPaths = origin + '/vendor/ort/'; onnx.wasm.proxy = false; }

let asr: (Asr & { dispose?: () => Promise<void> }) | null = null;
const post = (m: unknown) => (self as unknown as Worker).postMessage(m);

self.onmessage = async (ev: MessageEvent<In>) => {
  const m = ev.data;
  try {
    if (m.t === 'load') {
      if (asr) { await asr.dispose?.(); asr = null; }
      const t0 = performance.now();
      asr = await pipeline('automatic-speech-recognition', m.model, {
        device: m.device, dtype: m.dtype as any,
        progress_callback: (p: any) => { if (p.status === 'progress') post({ t: 'progress', file: p.file, loaded: p.loaded, total: p.total }); },
      }) as any;
      // Compile the first inference on silence, before opening any microphone window.
      if (asr && m.model.startsWith('moonshine-')) await asr(new Float32Array(16000), {max_new_tokens:2});
      post({ t: 'ready', ms: Math.round(performance.now() - t0), device: m.device });
    } else if (m.t === 'run') {
      if (!asr) throw new Error('not loaded');
      const t0 = performance.now();
      const r = await asr(m.audio, { max_new_tokens: m.maxTokens ?? 24 });
      const text = (Array.isArray(r) ? r[0]?.text : r.text) ?? '';
      post({ t: 'result', req: m.req, text, ms: Math.round(performance.now() - t0) });
      // m.audio goes out of scope here; nothing keeps it
    } else if (m.t === 'unload') {
      await asr?.dispose?.(); asr = null; post({ t: 'unloaded' });
    }
  } catch (e) {
    post({ t: 'error', req: (m as any).req, message: String((e as Error)?.message ?? e) });
  }
};
