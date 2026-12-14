// Sounds for the mini-games, made on the device with WebAudio (nothing downloaded or recorded). Same rules as the gag
// sounds (src/surprises/sounds.ts): each fades in over FADE_IN and goes through one gain capped at CAP, well under
// Juniper's voice. With Silly sounds off, rude sounds are already swapped by the gag player; these are all tame.
// The music box plays tunes from note data ("C4 C4 G4 G4 A4 A4 G4:2"): simple synthesized notes, never a recording.
import { CAP, FADE_IN, play as gag, SOUND_NAMES, type Sound } from '../surprises/sounds';

const wait = (ms: number) => new Promise<void>(ok => setTimeout(ok, ms));
type Make = (ctx: AudioContext, out: AudioNode, t: number) => number;

function bus(ctx: AudioContext, level = 1) {
  const t0 = ctx.currentTime, out = ctx.createGain();
  out.gain.setValueAtTime(0, t0); out.gain.linearRampToValueAtTime(CAP * level, t0 + FADE_IN); out.connect(ctx.destination);
  return { t0, out };
}
function env(ctx: AudioContext, out: AudioNode, t: number, peak: number, attack: number, hold: number, release: number) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.setValueAtTime(peak, t + attack + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
  g.connect(out); return g;
}
function osc(ctx: AudioContext, type: OscillatorType, f: number) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; return o; }
function filt(ctx: AudioContext, type: BiquadFilterType, f: number, q = 1) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
function run(n: AudioScheduledSourceNode, t: number, len: number) { n.start(t); n.stop(t + len + 0.05); }
let noiseBuf: AudioBuffer | null = null;
function noise(ctx: AudioContext) {
  if (!noiseBuf || noiseBuf.sampleRate !== ctx.sampleRate) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let x = 4242;   // a fixed pattern, the same every time
    for (let i = 0; i < d.length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; d[i] = x / 0x3fffffff - 1; }
  }
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; return s;
}
/** A voiced animal call: a buzzy tone through a vowel-ish filter, with a pitch shape. */
function call(f0: number, f1: number, len: number, formant: number, wobble = 0): Make {
  return (ctx, out, t) => {
    const o = osc(ctx, 'sawtooth', f0), bp = filt(ctx, 'bandpass', formant, 2);
    o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + len);
    if (wobble) { const l = osc(ctx, 'sine', wobble), d = ctx.createGain(); d.gain.value = f0 * 0.08; l.connect(d).connect(o.frequency); run(l, t, len); }
    o.connect(bp).connect(env(ctx, out, t, 1, 0.06, len * 0.6, len * 0.35)); run(o, t, len);
    return len + 0.1;
  };
}
/** Filtered noise with a shape (water, waves, wind). */
function hiss(f: number, q: number, len: number, attack: number, sweep?: number): Make {
  return (ctx, out, t) => {
    const n = noise(ctx), b = filt(ctx, 'bandpass', f, q);
    if (sweep) b.frequency.exponentialRampToValueAtTime(sweep, t + len);
    n.connect(b).connect(env(ctx, out, t, 1, attack, len * 0.3, len * 0.6)); run(n, t, len);
    return len + 0.1;
  };
}

const OWN: Record<string, Make> = {
  /** Dice rattling in a cup: a few short clicks of filtered noise. */
  rattle(ctx, out, t) {
    for (let i = 0; i < 9; i++) {
      const n = noise(ctx), f = filt(ctx, 'bandpass', 2200 + (i % 3) * 600, 3), at = t + 0.05 + i * 0.08 + (i % 2) * 0.02;
      n.connect(f).connect(env(ctx, out, at, 1, 0.003, 0.01, 0.02)); run(n, at, 0.04);
    }
    return 0.9;
  },
  dolphin(ctx,out,t) {
    for (let i=0;i<3;i++) {
      const at=t+0.12+i*0.33, tone=osc(ctx,'sine',760);
      tone.frequency.exponentialRampToValueAtTime(1720-i*100,at+0.09);
      tone.frequency.exponentialRampToValueAtTime(890,at+0.22);
      tone.connect(env(ctx,out,at,0.33,0.05,0.08,0.11)); run(tone,at,0.25);
    }
    return 1.1;
  },
  roar: call(165,67,1.5,320,9),
  creak: call(460,155,1.45,880,18),
  piano(ctx,out,t) {
    [262,330,392,523].forEach((f,i)=>{
      const at=t+i*0.24;
      for(const k of [1,2,3]){
        const o=osc(ctx,'sine',f*k);
        o.connect(env(ctx,out,at,.55/(k*k),.012,.02,.8));run(o,at,.85);
      }
    });
    return 1.6;
  },
  // farm
  moo: call(150, 115, 1.1, 500, 0),
  baa: call(330, 300, 0.8, 1100, 7),
  oink(ctx, out, t) { const a = call(260, 200, 0.18, 900, 0); a(ctx, out, t); a(ctx, out, t + 0.25); return 0.5; },
  cluck(ctx, out, t) { for (let i = 0; i < 3; i++) call(700, 520, 0.09, 1400)(ctx, out, t + i * 0.16); call(800, 600, 0.25, 1500)(ctx, out, t + 0.5); return 0.8; },
  neigh: call(600, 380, 1.0, 1200, 12),
  // city
  beep(ctx, out, t) { for (let i = 0; i < 2; i++) { const o = osc(ctx, 'square', 880), lp = filt(ctx, 'lowpass', 2500); o.connect(lp).connect(env(ctx, out, t + i * 0.25, 0.5, 0.01, 0.12, 0.03)); run(o, t + i * 0.25, 0.17); } return 0.5; },
  siren(ctx, out, t) { const o = osc(ctx, 'triangle', 650); for (let i = 0; i < 4; i++) { o.frequency.linearRampToValueAtTime(i % 2 ? 650 : 950, t + 0.4 * (i + 1)); } o.connect(env(ctx, out, t, 0.7, 0.05, 1.4, 0.2)); run(o, t, 1.65); return 1.7; },
  bell(ctx, out, t) { for (const [f, g] of [[880, 1], [1320, 0.5], [2093, 0.3]]) { const o = osc(ctx, 'sine', f); o.connect(env(ctx, out, t, g, 0.005, 0.05, 1.2)); run(o, t, 1.3); } return 1.3; },
  train(ctx, out, t) { for (const f of [370, 466, 554]) { const o = osc(ctx, 'sawtooth', f), lp = filt(ctx, 'lowpass', 1600); o.connect(lp).connect(env(ctx, out, t, 0.35, 0.08, 0.8, 0.3)); run(o, t, 1.2); } return 1.2; },
  // ocean
  splash: hiss(1800, 0.7, 0.6, 0.01, 500),
  wave: hiss(500, 0.5, 1.6, 0.6, 900),
  gull(ctx, out, t) { for (let i = 0; i < 3; i++) call(1400, 1000, 0.22, 2000, 0)(ctx, out, t + i * 0.3); return 0.95; },
  foghorn: call(95, 90, 1.4, 300, 0),
  bubbles(ctx, out, t) { for (let i = 0; i < 6; i++) { const at = t + i * 0.11, o = osc(ctx, 'sine', 400 + i * 90); o.frequency.exponentialRampToValueAtTime(900 + i * 120, at + 0.08); o.connect(env(ctx, out, at, 0.6, 0.005, 0.03, 0.05)); run(o, at, 0.1); } return 0.8; },
};

/** Plays a mini-game sound (or a gag sound by name). Resolves when it has finished. Silent with no audio. */
export async function sound(ctx: AudioContext | null, name: string, silly = true): Promise<void> {
  if (!ctx) return;
  try {
    if (ctx.state !== 'running') await ctx.resume();
    if (OWN[name]) { const { t0, out } = bus(ctx); await wait(OWN[name](ctx, out, t0 + 0.02) * 1000); return; }
    if ((SOUND_NAMES as string[]).includes(name)) await gag(ctx, (!silly && (name === 'fart' || name === 'burp') ? 'boing' : name) as Sound);
  } catch { /* no sound is never a problem */ }
}
export const OWN_SOUNDS = Object.keys(OWN);
/** Every sound a sound pack may use (src/content/chests.ts): made here, or a tame gag sound. */
export { PACK_SOUNDS } from '../content/chests';
export const playable = (name: string) => !!OWN[name] || (SOUND_NAMES as string[]).includes(name);

// ---------------------------------------------------------------- the music box

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export interface Note { hz: number | null; beats: number }
/** Note data: notes like C4, F#4 or Bb3 (or R for a rest), each with an optional length in beats (G4:2). null if it can't be read. */
export function parseNotes(seq: string): Note[] | null {
  const out: Note[] = [];
  for (const tok of String(seq || '').trim().split(/\s+/)) {
    const m = /^(?:(R)|([A-G])([#b]?)([2-6]))(?::(\d+(?:\.\d+)?))?$/.exec(tok);
    if (!m) return null;
    const beats = m[5] ? Number(m[5]) : 1;
    if (!(beats > 0 && beats <= 4)) return null;
    if (m[1]) { out.push({ hz: null, beats }); continue; }
    const semis = STEPS[m[2]] + (m[3] === '#' ? 1 : m[3] === 'b' ? -1 : 0) + (Number(m[4]) - 4) * 12 - 9;   // from A4
    out.push({ hz: 440 * Math.pow(2, semis / 12), beats });
  }
  return out.length ? out : null;
}

/** Plays the first `count` notes of a tune, like a music box: a soft bell tone for each. */
export async function notes(ctx: AudioContext | null, seq: string, count: number, bpm = 110): Promise<void> {
  const all = parseNotes(seq);
  if (!ctx || !all) return;
  try {
    if (ctx.state !== 'running') await ctx.resume();
    const { t0, out } = bus(ctx, 0.9), beat = 60 / Math.min(180, Math.max(60, bpm));
    let t = t0 + 0.05;
    for (const n of all.slice(0, Math.max(1, count))) {
      const len = n.beats * beat;
      if (n.hz) for (const [m, g] of [[1, 0.8], [2, 0.18], [3, 0.06]]) {
        const o = osc(ctx, m === 1 ? 'triangle' : 'sine', n.hz * m);
        o.connect(env(ctx, out, t, g, 0.01, len * 0.25, Math.max(0.15, len * 0.7))); run(o, t, len + 0.2);
      }
      t += len;
    }
    await wait((t - t0 + 0.3) * 1000);
  } catch { /* no sound is never a problem */ }
}
