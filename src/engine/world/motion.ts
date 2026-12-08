// Motion: turns raw location fixes into where the car is, which way it faces, how fast it goes,
// whether it is parked, how far it has driven and whether it braked hard. Pure logic, no browser: tested in tests/unit.
//
// Rules that never bend (RULES.md section 0):
// - Unknown speed is never parked. Parked-only screens appear only once the car has been still for 3 seconds.
// - Hard braking only takes away the calm star for that stretch. Nothing ever rewards speed.
import { bearing, miles, type LatLon } from './geo';

export interface RawFix { lat: number; lon: number; accuracy: number; speed: number | null; heading: number | null; at: number }   // speed in m/s
export interface Fix extends LatLon { at: number; mph: number | null; heading: number | null; accuracy: number }
export interface Step { usable: boolean; fix: Fix | null; moved: number; hardStop: boolean }

export const STILL_MPH = 1.2;          // slower than this counts as stopped
export const PARKED_AFTER_MS = 3000;   // still for this long counts as parked
export const FIX_FRESH_MS = 30000;     // an older fix says nothing about now
/** A fix less accurate than this is not used for distance, motion or anything placed on the map. */
export const USABLE_M = 60;
const HEADING_MILES = 0.0095, JUMP_MPH = 130, MPS_TO_MPH = 2.23694;

export interface Motion {
  update(raw: RawFix): Step;
  parked(now: number): boolean;
  fix(): Fix | null;
  lastFixAt(): number;
  stillSince(): number | null;
}

export function createMotion(): Motion {
  let fix: Fix | null = null, heading: number | null = null, headFrom: (LatLon & { at: number }) | null = null;
  let track: (LatLon & { at: number })[] = [], stillSince: number | null = null, lastFixAt = 0;
  let last: (LatLon & { at: number }) | null = null, lastSp: number | null = null, lastSpAt = 0;

  // Speed from the location when it gives one; otherwise from where the car was 3 to 10 seconds ago. Null until there is enough to tell.
  function speedNow(here: LatLon & { at: number }, sp: number | null): number | null {
    track.push(here);
    while (track.length && here.at - track[0].at > 10000) track.shift();
    if (sp != null && !isNaN(sp) && sp >= 0) return sp * MPS_TO_MPH;
    // The most recent point at least 3 seconds back, so a car that has just stopped reads still after about 3 seconds
    // rather than after its moving points age out of the 10-second track.
    let old: (LatLon & { at: number }) | undefined;
    for (let i = track.length - 1; i >= 0; i--) if (here.at - track[i].at >= 3000) { old = track[i]; break; }
    return old ? miles(old, here) / ((here.at - old.at) / 3600000) : null;
  }

  return {
    update(raw) {
      const t = raw.at, usable = raw.accuracy <= USABLE_M, here = { lat: raw.lat, lon: raw.lon, at: t };
      let moved = 0, hardStop = false;
      if (usable) {
        // heading: from the location while moving, otherwise from the last 15 metres travelled
        if (raw.heading != null && !isNaN(raw.heading) && (raw.speed || 0) > 1.5) heading = raw.heading;
        else if (headFrom && miles(headFrom, here) > HEADING_MILES) heading = bearing(headFrom, here);
        if (!headFrom || miles(headFrom, here) > HEADING_MILES) headFrom = here;
        const mph = speedNow(here, raw.speed);
        if (mph != null && mph < STILL_MPH) { if (stillSince == null) stillSince = t; } else stillSince = null;
        fix = { lat: raw.lat, lon: raw.lon, at: t, mph, heading, accuracy: raw.accuracy };
        // distance driven, ignoring jitter and impossible jumps; and hard braking, from how fast the speed drops
        if (last) {
          const d = miles(last, here), dt = (t - last.at) / 3600000;
          if (d > 0.002 && dt > 0 && d / dt < JUMP_MPH) {
            moved = d; last = here;
            const sp = raw.speed != null && !isNaN(raw.speed) ? raw.speed * MPS_TO_MPH : d / dt, ds = (t - lastSpAt) / 1000;
            if (lastSp != null && ds >= 0.8 && ds <= 3 && raw.accuracy <= 30 && Math.max(sp, lastSp) > 8 && Math.abs(sp - lastSp) / ds > 8) hardStop = true;
            lastSp = sp; lastSpAt = t;
          } else if (d / dt >= JUMP_MPH) { last = here; lastSp = null; }
        } else last = here;
      }
      lastFixAt = t;
      return { usable, fix: usable ? fix : null, moved, hardStop };
    },
    parked: now => !!fix && now - lastFixAt < FIX_FRESH_MS && fix.mph != null && fix.mph < STILL_MPH && stillSince != null && now - stillSince >= PARKED_AFTER_MS,
    fix: () => fix,
    lastFixAt: () => lastFixAt,
    stillSince: () => stillSince,
  };
}
