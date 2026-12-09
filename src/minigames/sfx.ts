// Sounds for the mini-games, made on the device with WebAudio (nothing downloaded or recorded). Same rules as the gag
// sounds (src/surprises/sounds.ts): each fades in over FADE_IN and goes through one gain capped at CAP, well under
// Juniper's voice. With Silly sounds off, rude sounds are already swapped by the gag player; these are all tame.
import { CAP, FADE_IN, play as gag, SOUND_NAMES, type Sound } from '../surprises/sounds';

const wait = (ms: number) => new Promise<void>(ok => setTimeout(ok, ms));

/** Dice rattling in a cup: a few short clicks of filtered noise. */
function rattle(ctx: AudioContext): number {
  const t0 = ctx.currentTime, out = ctx.createGain();
  out.gain.setValueAtTime(0, t0); out.gain.linearRampToValueAtTime(CAP, t0 + FADE_IN); out.connect(ctx.destination);
  const len = Math.floor(ctx.sampleRate * 0.03);
  for (let i = 0; i < 9; i++) {
    const b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
    let x = 777 + i * 31;
    for (let j = 0; j < len; j++) { x = (x * 1103515245 + 12345) & 0x7fffffff; d[j] = (x / 0x3fffffff - 1) * (1 - j / len); }
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    s.buffer = b; f.type = 'bandpass'; f.frequency.value = 2200 + (i % 3) * 600; f.Q.value = 3;
    s.connect(f).connect(out); s.start(t0 + 0.05 + i * 0.08 + (i % 2) * 0.02);
  }
  return 0.9;
}

const OWN: Record<string, (ctx: AudioContext) => number> = { rattle };

/** Plays a mini-game sound (or any gag sound by name). Resolves when it has finished. Silent with no audio. */
export async function sound(ctx: AudioContext | null, name: string, silly = true): Promise<void> {
  if (!ctx) return;
  try {
    if (ctx.state !== 'running') await ctx.resume();
    if (OWN[name]) { await wait(OWN[name](ctx) * 1000); return; }
    if ((SOUND_NAMES as string[]).includes(name)) await gag(ctx, (!silly && (name === 'fart' || name === 'burp') ? 'boing' : name) as Sound);
  } catch { /* no sound is never a problem */ }
}
export const OWN_SOUNDS = Object.keys(OWN);
