// Game time. Real time in the car; sped up in simulated drives (?sim=…&speed=10) so a long drive can be tested quickly.
export interface Clock { now(): number; readonly speed: number }

export function createClock(speed = 1, start = Date.now(), real: () => number = Date.now): Clock {
  const s = Math.max(1, Math.min(60, speed || 1));
  return { speed: s, now: s === 1 ? real : () => start + (real() - start) * s };
}
