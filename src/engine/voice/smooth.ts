// Juniper's clips, made even (owner, December 2026): every clip the game plays, recorded or live, gets the same
// treatment before it is heard, so one line doesn't sound louder, closer or later than the next.
//
// - Silence: leading and trailing silence is cut, then a fixed lead-in and tail are added, so every clip starts and
//   ends the same way.
// - Loudness: the clip is scaled so its speech (the parts above the silence floor) has the same average level as every
//   other clip, with the peaks kept under full scale.
// - Joins: consecutive clips crossfade briefly; the next clip may start while the last one's tail fades.
//
// The analysis is plain arithmetic on samples (evenOut), so it is tested without a browser; clipPlayer wires it to
// Web Audio. Nothing is kept: clips are processed in memory as they play.

/** The same for every clip. */
export const EVEN = {
  floor: 0.01,        // below this (about -40 dBFS) is silence
  holdMs: 30,         // a sound must last this long to count as the start or end of speech
  leadMs: 60,         // silence before the first word
  tailMs: 160,        // silence after the last word
  target: 0.1,        // average level of speech (RMS, about -20 dBFS)
  peak: 0.95,         // never louder than this
  maxGain: 8,         // a near-silent clip is not blown up into noise
  fadeMs: 80,         // crossfade between consecutive clips
};

export interface Even { start: number; end: number; gain: number; lead: number; tail: number }

/** Where the speech starts and ends (in samples), and the gain that brings it to the target level. The clip is read
 *  in 10 ms frames: a frame is speech when its peak is over the floor, and speech starts (or ends) with the first (or
 *  last) run of `holdMs` of speech frames, so a click or a breath is not the start of a line. */
export function evenOut(ch: Float32Array[], rate: number, o = EVEN): Even {
  const n = ch[0]?.length ?? 0, F = Math.max(1, Math.round(rate / 100)), frames = Math.ceil(n / F);
  const hold = Math.max(1, Math.round(o.holdMs / 10));
  const peakOf = new Float32Array(frames), sq = new Float64Array(frames);
  for (let f = 0; f < frames; f++) {
    let p = 0, q = 0;
    for (const c of ch) for (let i = f * F; i < Math.min(n, (f + 1) * F); i++) { const v = Math.abs(c[i]); if (v > p) p = v; q += v * v; }
    peakOf[f] = p; sq[f] = q / (Math.min(n, (f + 1) * F) - f * F) / ch.length;
  }
  const loud = (f: number) => peakOf[f] >= o.floor;
  let first = -1, last = -1;
  for (let f = 0, run = 0; f < frames; f++) { run = loud(f) ? run + 1 : 0; if (run >= hold) { first = f - hold + 1; break; } }
  for (let f = frames - 1, run = 0; f >= 0; f--) { run = loud(f) ? run + 1 : 0; if (run >= hold) { last = f + hold - 1; break; } }
  const lead = Math.round(rate * o.leadMs / 1000), tail = Math.round(rate * o.tailMs / 1000);
  if (first < 0 || last < first) return { start: 0, end: n, gain: 1, lead: 0, tail: 0 };   // all silence: leave it
  const start = first * F, end = Math.min(n, (last + 1) * F);
  let sum = 0, cnt = 0, peak = 0;
  for (let f = first; f <= last; f++) { peak = Math.max(peak, peakOf[f]); if (loud(f)) { sum += sq[f]; cnt++; } }
  const rms = cnt ? Math.sqrt(sum / cnt) : 0;
  let gain = rms > 0 ? o.target / rms : 1;
  gain = Math.min(gain, o.maxGain, peak > 0 ? o.peak / peak : o.maxGain);
  return { start, end, gain, lead, tail };
}

/** A new buffer: the speech only, scaled, with the fixed lead-in and tail. */
export function evenBuffer(ctx: BaseAudioContext, b: AudioBuffer, o = EVEN): AudioBuffer {
  const ch = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i));
  const e = evenOut(ch, b.sampleRate, o);
  const out = ctx.createBuffer(b.numberOfChannels, e.lead + (e.end - e.start) + e.tail, b.sampleRate);
  ch.forEach((c, i) => { const d = out.getChannelData(i); for (let j = e.start; j < e.end; j++) d[e.lead + j - e.start] = c[j] * e.gain; });
  return out;
}

export interface ClipPlayer {
  /** Plays the clip, made even. Resolves when the next clip may start (the crossfade before the end). */
  play(audio: ArrayBuffer | AudioBuffer): Promise<void>;
  /** Stops whatever is playing. */
  stop(): void;
  /** Is a clip sounding now? */
  playing(): boolean;
}

/** Juniper's player: each clip made even, joined to the last by a short crossfade. */
export function clipPlayer(ctx: AudioContext, out: AudioNode, o = EVEN): ClipPlayer {
  let now: { s: AudioBufferSourceNode; g: GainNode } | null = null;
  const fade = o.fadeMs / 1000;
  return {
    async play(audio) {
      if (ctx.state !== 'running') await ctx.resume();
      const raw = audio instanceof ArrayBuffer ? await ctx.decodeAudioData(audio) : audio;
      const b = evenBuffer(ctx, raw, o);
      const s = ctx.createBufferSource(), g = ctx.createGain(), t = ctx.currentTime;
      s.buffer = b; s.connect(g).connect(out);
      const f = Math.min(fade, b.duration / 4);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + f);   // fade in over the lead-in
      g.gain.setValueAtTime(1, t + b.duration - f); g.gain.linearRampToValueAtTime(0, t + b.duration);   // fade out over the tail
      const me = { s, g }; now = me;
      s.onended = () => { if (now === me) now = null; };
      s.start(t);
      // The next clip may begin as this one's tail fades: a crossfade, not a gap and not an overlap of words.
      await new Promise<void>(res => {
        const wait = Math.max(0, (b.duration - f) * 1000);
        const timer = setTimeout(res, wait);
        s.addEventListener('ended', () => { clearTimeout(timer); res(); });
      });
    },
    stop() { if (now) { try { now.s.stop(); } catch { /* already stopped */ } now = null; } },
    playing: () => !!now,
  };
}
