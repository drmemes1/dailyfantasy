// The chests' sounds, made on the device with WebAudio (nothing downloaded, nothing recorded). Like the gag sounds
// (sounds.ts), every one fades in and stays under CAP, well below Juniper's voice.
//
// - approach(): a quiet sparkle (soft, high bell notes, now and then) that rises gently as the car nears a chest.
// - opening(rarity): a wooden thunk, a chime, then a short fanfare, a little grander for rare and golden chests.
import { CAP, FADE_IN } from './sounds';
import type { Rarity } from './treasures';

type Ctx = AudioContext;
/** The approach sparkle is quieter still: at most this (0 to 1, straight to the speakers). */
export const SPARKLE_CAP = 0.12;
const PENTA = [1046.5, 1174.7, 1318.5, 1568, 1760, 2093];   // C6 pentatonic: never a sour note

function bell(ctx: Ctx, out: AudioNode, t: number, f: number, peak: number, len = 0.9) {
  for (const [mul, amp] of [[1, 1], [2.76, 0.3], [5.4, 0.12]] as const) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = f * mul;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak * amp, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len / mul ** 0.3);
    o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.05);
  }
}

/** The approach sparkle. level(x): 0 (300 m away) to 1 (at the chest). stop() fades it out. */
export function approach(ctx: Ctx | null) {
  if (!ctx) return { level(_: number) {}, stop() {} };
  const master = ctx.createGain(), t0 = ctx.currentTime;
  master.gain.setValueAtTime(0, t0); master.gain.linearRampToValueAtTime(SPARKLE_CAP * 0.35, t0 + 1.2);   // fades in
  master.connect(ctx.destination);
  let lv = 0, next = t0 + 0.1, n = 0, stopped = false;
  const iv = setInterval(() => {
    if (stopped) return;
    const now = ctx.currentTime;
    while (next < now + 0.3) {
      bell(ctx, master, next, PENTA[(n * 3 + Math.floor(lv * 4)) % PENTA.length], 0.5 + 0.5 * lv, 0.7);
      n++;
      next += 0.55 - 0.33 * lv + (n % 3) * 0.06;   // a little busier as the chest comes closer
    }
  }, 120);
  return {
    level(x: number) {
      lv = Math.max(0, Math.min(1, x));
      const t = ctx.currentTime; master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t);
      master.gain.linearRampToValueAtTime(SPARKLE_CAP * (0.35 + 0.65 * lv), t + 0.6);   // rises gently, never jumps
    },
    stop() {
      if (stopped) return; stopped = true; clearInterval(iv);
      const t = ctx.currentTime; master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(0, t + 0.5);
      setTimeout(() => { try { master.disconnect(); } catch { /* gone */ } }, 1200);
    },
  };
}

const FANFARE: Record<Rarity, number[][]> = {
  common: [[523.3], [659.3], [784]],
  rare: [[523.3], [659.3], [784], [1046.5, 659.3]],
  golden: [[523.3, 392], [659.3], [784, 523.3], [1046.5, 659.3, 784]],
};
/** Thunk, chime, fanfare. Resolves when it has played (about 1.6 to 2 seconds). */
export function opening(ctx: Ctx | null, rarity: Rarity): Promise<void> {
  if (!ctx) return Promise.resolve();
  const t = ctx.currentTime + 0.02, master = ctx.createGain();
  master.gain.setValueAtTime(0, t); master.gain.linearRampToValueAtTime(CAP * 0.85, t + FADE_IN);
  master.connect(ctx.destination);
  // the thunk: a soft low knock of wood
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.18);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
  o.connect(g).connect(master); o.start(t); o.stop(t + 0.32);
  // the chime as the lid lifts
  bell(ctx, master, t + 0.22, 1568, 0.55, 1.1); bell(ctx, master, t + 0.3, 2093, 0.35, 1.0);
  // the fanfare: short, bright, rising
  const notes = FANFARE[rarity], step = rarity === 'golden' ? 0.16 : 0.14;
  notes.forEach((chord, i) => chord.forEach(f => {
    const s = ctx.createOscillator(), e = ctx.createGain(), at = t + 0.55 + i * step, last = i === notes.length - 1, len = last ? 0.7 : 0.18;
    s.type = 'triangle'; s.frequency.value = f;
    e.gain.setValueAtTime(0, at); e.gain.linearRampToValueAtTime(0.32 / chord.length ** 0.5, at + 0.02); e.gain.exponentialRampToValueAtTime(0.0001, at + len);
    s.connect(e).connect(master); s.start(at); s.stop(at + len + 0.05);
  }));
  if (rarity !== 'common') bell(ctx, master, t + 0.55 + notes.length * step, rarity === 'golden' ? 2637 : 2349, 0.3, 1.0);
  const total = 0.55 + notes.length * step + 0.9;
  return new Promise(ok => setTimeout(() => { try { master.disconnect(); } catch { /* gone */ } ok(); }, total * 1000));
}
