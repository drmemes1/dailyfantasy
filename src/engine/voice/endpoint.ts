// When has a player finished speaking? Adaptive voice activity detection for one listening window (decision D4).
//
// It follows the road-noise level as it changes, decides that someone is speaking when the level stays clearly above it,
// and waits through pauses before deciding they have finished. Young children hesitate and pause mid-answer, so they get
// a longer pause before the window closes. While someone keeps talking the window stays open, up to a hard limit, so a
// long answer is never cut off. Pure: it is fed one microphone level at a time, so it is tested without a microphone.

export type Endpoint = 'calibrating' | 'waiting' | 'speaking' | 'done';
export type EndpointOptions = {
  /** How long to wait for someone to start, after the question (ms). */
  waitMs: number;
  /** The longest anyone may keep talking once they started (ms). */
  maxSpeechMs?: number;
  /** The age band of who is answering: decides how long a pause ends the answer. */
  age?: string;
};
/** A pause this long ends an answer: longer for younger players. */
export const PAUSE_MS: Record<string, number> = { '4-6': 2000, '7-10': 1600, 'grown-up': 1200 };

export function createEndpoint(o: EndpointOptions) {
  const pause = PAUSE_MS[o.age ?? ''] ?? 1800, maxSpeech = o.maxSpeechMs ?? 20000;
  let t = 0, floor = 0, hot = 0, quiet = 0, state: Endpoint = 'calibrating', started = -1, lastVoice = -1, peak = 0;
  const opening: number[] = [];
  return {
    /** Feeds one level (root mean square, 0 to 1) after `dt` ms. Returns the state after it. */
    feed(level: number, dt: number): Endpoint {
      if (state === 'done') return state;
      t += dt; peak = Math.max(peak, level);
      // Keep levels only. A quick "yes" can finish before calibration does.
      // Compare adjacent samples to a quieter part of the same first second.
      if (state === 'calibrating') {
        opening.push(level);
        if (t < 500) return state;
        // A freshly opened mic often starts with a zero or one dropped frame.
        // A single dip must not make the steady fan that follows count as speech.
        const base = [...opening].sort((a,b)=>a-b)[1] ?? opening[0];
        const threshold = Math.max(0.0015, base * 2);
        const first = opening.findIndex((v,i) => v > threshold && opening[i+1] > threshold);
        if (first >= 0) {
          floor = base;
          state = 'speaking';
          started = (first + 1) * dt;
          let i = opening.length - 1;
          while (opening[i] <= threshold) i--;
          lastVoice = (i + 1) * dt;
          quiet = t - lastVoice;
          return state;
        }
        if (t < Math.min(1000, o.waitMs)) return state;
        floor = opening.reduce((sum,v) => sum + v, 0) / opening.length;
        state = 'waiting';
      }
      const loud = level > Math.max(floor * 1.7, 0.0015);
      if (loud) {
        hot++; quiet = 0; lastVoice = t;
        if (hot >= 2 && state === 'waiting') { state = 'speaking'; started = t - dt; }
      } else {
        hot = 0; floor = floor * 0.95 + level * 0.05;   // the noise level follows the road, slowly
        if (state === 'speaking') { quiet += dt; if (quiet >= pause) state = 'done'; }
      }
      if (state === 'waiting' && t > o.waitMs) state = 'done';
      if (state === 'speaking' && t - started > maxSpeech) state = 'done';
      return state;
    },
    /** Whether anyone spoke, and when (ms from the start of the window), so a clip can be trimmed to the speech. */
    result() { return { spoke: started >= 0, from: started, to: lastVoice, silentMic: peak === 0 }; },
    state: () => state,
  };
}
