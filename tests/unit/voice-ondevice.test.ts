// The game's on-device recognizer (docs/LISTENING.md stage 3): loads once in a worker, never blocks the game, and
// falls back to loudness until it is ready.
import { describe, it, expect } from 'vitest';
import { createVoice, createGate } from '../../src/engine/voice';
import { onDeviceSpeech, trimSilence } from '../../src/engine/voice/ondevice';
import { createBus } from '../../src/engine/events';

class FakeWorker {
  sent: any[] = []; handlers: ((e: { data: any }) => void)[] = []; terminated = false;
  constructor(private reply: (m: any) => any) {}
  addEventListener(type: string, h: (e: { data: any }) => void) { if (type === 'message') this.handlers.push(h); }
  removeEventListener(_: string, h: (e: { data: any }) => void) { this.handlers = this.handlers.filter(x => x !== h); }
  postMessage(m: any) { this.sent.push(m); const r = this.reply(m); if (r) queueMicrotask(() => this.handlers.slice().forEach(h => h({ data: r }))); }
  terminate() { this.terminated = true; }
}

describe('on-device speech', () => {
  it('is on the device, loads the model once, and reports when it is ready', async () => {
    let made = 0, w!: FakeWorker;
    const stt = onDeviceSpeech({ makeWorker: () => { made++; w = new FakeWorker(m => (m.t === 'load' ? { t: 'ready' } : null)); return w as unknown as Worker; } });
    expect(stt.onDevice).toBe(true);
    expect(stt.state()).toBe('idle');
    const a = stt.load(), b = stt.load();
    expect(await a).toBe(true); expect(await b).toBe(true);
    expect(made).toBe(1);
    expect(w.sent[0]).toMatchObject({ t: 'load', model: 'moonshine-base', dtype: 'q8', device: 'wasm' });
    expect(stt.state()).toBe('ready');
    stt.unload();
    expect(w.terminated).toBe(true);
    expect(stt.state()).toBe('idle');
  });

  it('starts a fresh local worker with the smaller model if the main one fails', async () => {
    const workers: FakeWorker[] = [];
    const stt = onDeviceSpeech({makeWorker: () => {
      const w = new FakeWorker(m => ({t: m.model === 'moonshine-tiny' ? 'ready' : 'error'}));
      workers.push(w);
      return w as unknown as Worker;
    }});
    expect(await stt.load()).toBe(true);
    expect(workers.map(w => w.sent[0].model)).toEqual(['moonshine-base','moonshine-tiny']);
    expect(workers[0].terminated).toBe(true);
    stt.unload();
  });

  it('can retry after disconnection and cancel a pending load without restarting it', async () => {
    let reply: string | null = 'error';
    const stt = onDeviceSpeech({makeWorker: () => new FakeWorker(() => reply && {t: reply}) as unknown as Worker});
    expect(await stt.load()).toBe(false);
    reply = null;
    const waiting = stt.load();
    stt.unload();
    expect(await waiting).toBe(false);
    expect(stt.state()).toBe('idle');
    reply = 'ready';
    expect(await stt.load()).toBe(true);
    stt.unload();
  });

  it('a failed load leaves it off without throwing', async () => {
    const stt = onDeviceSpeech({ makeWorker: () => new FakeWorker(m => (m.t === 'load' ? { t: 'error', message: 'no wasm' } : null)) as unknown as Worker });
    expect(await stt.load()).toBe(false);
    expect(stt.state()).toBe('failed');
  });

  it('until the model is ready, a window falls back to loudness and the game plays on', async () => {
    const stt = onDeviceSpeech({ makeWorker: () => new FakeWorker(() => null) as unknown as Worker });
    void stt.load();   // still downloading
    const voice = createVoice({
      bus: createBus(), now: () => 0, stt,
      mic: async ({ record }) => ({ spoke: true, clip: record ? { audio: new Blob(['x']), mime: 'audio/webm', ms: 900 } : null }),
      gate: createGate({ flag: () => false, consent: () => false, online: () => true }),
    });
    const r = await voice.listen({ maxMs: 5000, expect: { answer: 'octopus' }, audience: { bands: ['4-6'], known: true } });
    expect(r).toMatchObject({ kind: 'unclear', spoke: true, why: 'speech-to-text failed' });
  });

  it('records a clip for a child, because the clip never leaves the device', async () => {
    let asked: boolean | null = null;
    const stt = onDeviceSpeech({ makeWorker: () => new FakeWorker(() => null) as unknown as Worker });
    const voice = createVoice({
      bus: createBus(), now: () => 0, stt,
      mic: async ({ record }) => { asked = record; return { spoke: false, clip: null }; },
      gate: createGate({ flag: () => false, consent: () => false, online: () => true }),
    });
    await voice.listen({ maxMs: 5000, audience: { bands: ['4-6'], known: true } });
    expect(asked).toBe(true);
  });

  it('trims the silence around the speech', () => {
    const a = new Float32Array(16000 * 2);
    for (let i = 16000; i < 16000 + 4000; i++) a[i] = Math.sin(i / 5) * 0.5;
    const t = trimSilence(a);
    expect(t.length).toBeLessThan(a.length / 2);
    expect(t.length).toBeGreaterThan(4000);
  });
});
