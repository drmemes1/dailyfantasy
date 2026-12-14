// The game's handle on on-device listening. The recognizer itself (ondevice.ts) is in hear.js, fetched on the first
// load(), so engine.js stays small; until it is ready, transcribe() throws and the listening window falls back to loudness.
import type { Clip, Hints, Transcript } from './index';
import type { OnDeviceSpeech, OnDeviceState } from './ondevice';
import { loadHear } from '../lazy';

export function onDeviceSpeech(o: { model?: string; dtype?: string; workerUrl?: string } = {}): OnDeviceSpeech {
  let real: OnDeviceSpeech | null = null, loading: Promise<boolean> | null = null, state: OnDeviceState = 'idle';
  let generation = 0;
  return {
    name: 'on-device',
    onDevice: true,
    state: () => (real ? real.state() : state),
    load() {
      if (!loading || (real ? real.state() : state) === 'failed') {
        const id = ++generation;
        state = 'loading';
        loading = loadHear().then(h => { if (id !== generation) return false; real = h.onDeviceSpeech(o); return real.load(); }, () => { if (id === generation) state = 'failed'; return false; });
      }
      return loading;
    },
    unload() { generation++; real?.unload(); real = null; loading = null; state = 'idle'; },
    transcribe(clip: Clip, hints: Hints): Promise<Transcript> {
      if (!real) return Promise.reject(new Error('not ready'));
      return real.transcribe(clip, hints);
    },
  };
}
