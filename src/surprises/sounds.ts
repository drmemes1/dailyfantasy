// Gag sounds, made on the device with WebAudio: nothing is downloaded and nothing is recorded.
// Safety: every sound fades in over 150 ms and goes through one gain that is capped well below Juniper's voice
// (her clips go through the page's own gain and compressor), so a gag can never startle the driver.
import type { SOUNDS } from '../content/beats';

export type Sound = (typeof SOUNDS)[number];
export const FADE_IN = 0.15;
/** The loudest a gag may be (0 to 1, straight to the speakers). Juniper's voice is boosted about 2.4 times. */
export const CAP = 0.3;
// About +5 dB for the optional toot only. Keep the fade and headroom.
export const TOOT_CAP = 0.54;

type Ctx = AudioContext;
let noiseBuf: AudioBuffer | null = null;
function noise(ctx: Ctx) {
  if (!noiseBuf || noiseBuf.sampleRate !== ctx.sampleRate) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let x = 12345;   // a fixed pattern: no Math.random, so it is the same every time
    for (let i = 0; i < d.length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; d[i] = x / 0x3fffffff - 1; }
  }
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; return s;
}
function env(ctx: Ctx, out: AudioNode, t: number, peak: number, attack: number, hold: number, release: number) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.setValueAtTime(peak, t + attack + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
  g.connect(out); return g;
}
function osc(ctx: Ctx, type: OscillatorType, f: number) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; return o; }
function filt(ctx: Ctx, type: BiquadFilterType, f: number, q = 1) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
function run(n: AudioScheduledSourceNode, t: number, len: number) { n.start(t); n.stop(t + len + 0.05); }

// Four short reed-like sounds. The deck already shuffles the four car jokes.
export const TOOTS = [
  [[0,110,62,.85]],
  [[0,145,82,.38],[.48,109,59,.45]],
  [[0,83,51,1.05]],
  [[0,182,118,.43]],
] as const;
function toot(ctx: Ctx, out: AudioNode, start: number, variation: number) {
  let end = 0;
  for (const [offset,high,low,len] of TOOTS[variation] ?? TOOTS[0]) {
    const t = start + offset;
    const o = osc(ctx,'sawtooth',high), flutter = osc(ctx,'sine',high/5);
    const depth = ctx.createGain(), lp = filt(ctx,'lowpass',high*4,3);
    flutter.frequency.exponentialRampToValueAtTime(low/5,t+len);
    depth.gain.value = low*.42; flutter.connect(depth).connect(o.frequency);
    o.frequency.setValueAtTime(high,t); o.frequency.exponentialRampToValueAtTime(low,t+len);
    o.connect(lp).connect(env(ctx,out,t,.82,.04,len*.55,len*.32));
    run(o,t,len); run(flutter,t,len); end = offset+len+.06;
  }
  return end;
}

/** Each sound: draws itself from time t into out, and returns how long it lasts in seconds. */
const MAKE: Record<Sound, (ctx: Ctx, out: AudioNode, t: number) => number> = {
  fart: (ctx,out,t) => toot(ctx,out,t,0),
  burp(ctx, out, t) {
    const o = osc(ctx, 'square', 130), lfo = osc(ctx, 'sine', 14), am = ctx.createGain(), lp = filt(ctx, 'lowpass', 700, 6);
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(78, t + 0.6);
    am.gain.value = 0.6; lfo.connect(am.gain);
    o.connect(lp).connect(am).connect(env(ctx, out, t, 0.8, 0.04, 0.4, 0.2));
    run(o, t, 0.65); run(lfo, t, 0.65); return 0.7;
  },
  backfire(ctx, out, t) {
    for (const [d, p] of [[0, 1], [0.28, 0.6], [0.42, 0.5]] as const) {
      const n = noise(ctx), lp = filt(ctx, 'lowpass', 900);
      n.connect(lp).connect(env(ctx, out, t + d, p, 0.005, 0.03, 0.18)); run(n, t + d, 0.25);
    }
    return 0.7;
  },
  sneeze(ctx, out, t) {
    for (const d of [0, 0.35]) {
      const o = osc(ctx, 'triangle', 420); o.frequency.setValueAtTime(380, t + d); o.frequency.linearRampToValueAtTime(560, t + d + 0.25);
      o.connect(env(ctx, out, t + d, 0.35, 0.05, 0.12, 0.1)); run(o, t + d, 0.3);
    }
    const n = noise(ctx), hp = filt(ctx, 'bandpass', 2600, 0.8);
    hp.frequency.setValueAtTime(3500, t + 0.75); hp.frequency.exponentialRampToValueAtTime(1200, t + 1.1);
    n.connect(hp).connect(env(ctx, out, t + 0.75, 1, 0.01, 0.08, 0.3)); run(n, t + 0.75, 0.42);
    return 1.2;
  },
  boing(ctx, out, t) {
    const o = osc(ctx, 'sine', 220), lfo = osc(ctx, 'sine', 11), depth = ctx.createGain();
    depth.gain.setValueAtTime(140, t); depth.gain.exponentialRampToValueAtTime(4, t + 0.7);
    lfo.connect(depth).connect(o.frequency);
    o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(320, t + 0.7);
    o.connect(env(ctx, out, t, 0.8, 0.01, 0.3, 0.4)); run(o, t, 0.75); run(lfo, t, 0.75); return 0.75;
  },
  squeak(ctx, out, t) {
    for (const d of [0, 0.18]) {
      const o = osc(ctx, 'sine', 1800); o.frequency.setValueAtTime(1700, t + d); o.frequency.exponentialRampToValueAtTime(2600, t + d + 0.1);
      o.connect(env(ctx, out, t + d, 0.5, 0.01, 0.06, 0.05)); run(o, t + d, 0.14);
    }
    return 0.4;
  },
  honk(ctx, out, t) {
    for (const d of [0, 0.4]) for (const f of [330, 352]) {
      const o = osc(ctx, 'square', f), bp = filt(ctx, 'bandpass', 900, 1.5);
      o.connect(bp).connect(env(ctx, out, t + d, 0.6, 0.01, 0.22, 0.08)); run(o, t + d, 0.32);
    }
    return 0.75;
  },
  splat(ctx, out, t) {
    const n = noise(ctx), lp = filt(ctx, 'lowpass', 1400); n.connect(lp).connect(env(ctx, out, t, 0.9, 0.005, 0.04, 0.25)); run(n, t, 0.32);
    const o = osc(ctx, 'sine', 160); o.frequency.exponentialRampToValueAtTime(50, t + 0.25); o.connect(env(ctx, out, t, 0.7, 0.005, 0.05, 0.2)); run(o, t, 0.3);
    return 0.4;
  },
  whoosh(ctx, out, t) {
    const n = noise(ctx), bp = filt(ctx, 'bandpass', 300, 2);
    bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(3000, t + 0.5); bp.frequency.exponentialRampToValueAtTime(400, t + 1);
    n.connect(bp).connect(env(ctx, out, t, 1, 0.4, 0.2, 0.4)); run(n, t, 1.05); return 1.05;
  },
  pop(ctx, out, t) {
    const o = osc(ctx, 'sine', 900); o.frequency.exponentialRampToValueAtTime(180, t + 0.07);
    o.connect(env(ctx, out, t, 0.8, 0.003, 0.02, 0.06)); run(o, t, 0.1); return 0.2;
  },
  slide(ctx, out, t) {
    const o = osc(ctx, 'sine', 400); o.frequency.setValueAtTime(400, t); o.frequency.exponentialRampToValueAtTime(1600, t + 0.8);
    o.connect(env(ctx, out, t, 0.5, 0.05, 0.6, 0.2)); run(o, t, 0.85); return 0.9;
  },
  quack(ctx, out, t) {
    for (const d of [0, 0.25]) {
      const o = osc(ctx, 'sawtooth', 650), bp = filt(ctx, 'bandpass', 1100, 4);
      o.frequency.setValueAtTime(700, t + d); o.frequency.exponentialRampToValueAtTime(480, t + d + 0.15);
      o.connect(bp).connect(env(ctx, out, t + d, 0.9, 0.01, 0.08, 0.07)); run(o, t + d, 0.17);
    }
    return 0.5;
  },
  drumroll(ctx, out, t) {
    for (let i = 0; i < 28; i++) {
      const d = i * 0.045, n = noise(ctx), bp = filt(ctx, 'bandpass', 1800, 0.7);
      n.connect(bp).connect(env(ctx, out, t + d, 0.25 + i * 0.02, 0.002, 0.01, 0.03)); run(n, t + d, 0.05);
    }
    const c = noise(ctx), hp = filt(ctx, 'highpass', 4000); c.connect(hp).connect(env(ctx, out, t + 1.3, 0.8, 0.005, 0.05, 0.7)); run(c, t + 1.3, 0.8);
    return 2.1;
  },
  hiccup(ctx, out, t) {
    for (const d of [0, 0.45]) {
      const o = osc(ctx, 'sine', 500); o.frequency.setValueAtTime(450, t + d); o.frequency.exponentialRampToValueAtTime(950, t + d + 0.07);
      o.connect(env(ctx, out, t + d, 0.6, 0.005, 0.04, 0.05)); run(o, t + d, 0.1);
    }
    return 0.6;
  },
  zap(ctx, out, t) {
    const o = osc(ctx, 'square', 1400); o.frequency.exponentialRampToValueAtTime(90, t + 0.35);
    const lp = filt(ctx, 'lowpass', 2500); o.connect(lp).connect(env(ctx, out, t, 0.4, 0.005, 0.2, 0.15)); run(o, t, 0.4); return 0.45;
  },
  tummy(ctx, out, t) {
    const o = osc(ctx, 'sawtooth', 58), lfo = osc(ctx, 'sine', 5), am = ctx.createGain(), lp = filt(ctx, 'lowpass', 220, 3);
    o.frequency.setValueAtTime(70, t); o.frequency.linearRampToValueAtTime(48, t + 1.1);
    am.gain.value = 0.5; lfo.connect(am.gain);
    o.connect(lp).connect(am).connect(env(ctx, out, t, 1, 0.1, 0.8, 0.25)); run(o, t, 1.2); run(lfo, t, 1.2); return 1.2;
  },
};

export const SOUND_NAMES = Object.keys(MAKE) as Sound[];

/** Plays a sound at a level from 0 to 1 (limited per effect). Resolves when it has finished. */
export function play(ctx: Ctx, name: Sound, level = 1, variation = 0): Promise<void> {
  const make = MAKE[name];
  if (!make || !ctx) return Promise.resolve();
  const t = ctx.currentTime + 0.02, master = ctx.createGain();
  master.gain.setValueAtTime(0, t);
  master.gain.linearRampToValueAtTime((name==='fart'?TOOT_CAP:CAP)*Math.min(1,Math.max(0,level)), t + FADE_IN);   // the fade-in, on every sound
  master.connect(ctx.destination);
  const len = name === 'fart' ? toot(ctx,master,t,variation) : make(ctx, master, t);
  return new Promise(ok => setTimeout(() => { try { master.disconnect(); } catch { /* already gone */ } ok(); }, (len + 0.1) * 1000));
}
