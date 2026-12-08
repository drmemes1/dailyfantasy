// The world engine: motion from fixes (speed, heading, parked, distance, hard stops), motion events, and the route simulator.
import { describe, expect, test, vi } from 'vitest';
import { createBus, type GameEvent } from '../../src/engine/events';
import { createMotion, STILL_MPH } from '../../src/engine/world/motion';
import { createWorld } from '../../src/engine/world';
import { routeSimulator, type LocationProvider } from '../../src/engine/world/providers';
import { bearing, miles } from '../../src/engine/world/geo';

const MPH = 1 / 2.23694;                       // m/s per mph
const NORTH = 1 / 69;                          // degrees of latitude per mile, roughly
// A car driving north at a steady speed, one fix a second.
function drive(mph: number, seconds: number, from = { lat: 37.8, lon: -122.47, at: 0 }, extra: Partial<{ speed: number | null; heading: number | null; accuracy: number }> = {}) {
  const out = [];
  for (let s = 0; s <= seconds; s++) out.push({ lat: from.lat + (mph / 3600) * s * NORTH, lon: from.lon, accuracy: 8, speed: mph * MPH, heading: 0, at: from.at + s * 1000, ...extra });
  return out;
}

describe('geo', () => {
  test('distances and bearings', () => {
    expect(miles({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(69.1, 0);
    expect(bearing({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(0, 5);
    expect(bearing({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(90, 5);
  });
});

describe('motion', () => {
  test('uses the speed and heading the location gives', () => {
    const m = createMotion();
    for (const f of drive(30, 5)) m.update(f);
    expect(m.fix()!.mph).toBeCloseTo(30, 5);
    expect(m.fix()!.heading).toBe(0);
  });

  test('works speed and heading out from movement when the browser gives none (some car browsers)', () => {
    const m = createMotion();
    const fixes = drive(30, 12, undefined, { speed: null, heading: null });
    m.update(fixes[0]);
    expect(m.fix()!.mph).toBeNull();           // not enough to tell yet: unknown, never parked
    for (const f of fixes.slice(1)) m.update(f);
    expect(m.fix()!.mph).toBeGreaterThan(28);
    expect(m.fix()!.mph).toBeLessThan(32);
    expect(m.fix()!.heading).toBeCloseTo(0, 0);
  });

  test('without speed from the browser, a car that stops reads parked within about 7 seconds, not after its driving ages out', () => {
    const m = createMotion();
    const fixes = drive(25, 8, undefined, { speed: null, heading: null });
    for (const f of fixes) m.update(f);
    const last = fixes[fixes.length - 1];
    let parkedAt = -1;
    for (let s = 1; s <= 15; s++) {
      const now = last.at + s * 1000;
      m.update({ ...last, at: now });
      if (m.parked(now)) { parkedAt = s; break; }
      if (s <= 3) expect(m.parked(now)).toBe(false);   // never straight away
    }
    expect(parkedAt).toBeGreaterThan(3);
    expect(parkedAt).toBeLessThanOrEqual(7);
  });

  test('parked only after 3 seconds still, never with unknown speed or an old fix', () => {
    const m = createMotion();
    for (const f of drive(30, 3)) m.update(f);
    expect(m.parked(3000)).toBe(false);
    const stop = m.fix()!;
    for (let s = 4; s <= 6; s++) m.update({ lat: stop.lat, lon: stop.lon, accuracy: 8, speed: 0, heading: null, at: s * 1000 });
    expect(m.parked(6000)).toBe(false);        // still for 2 s
    expect(m.parked(7000)).toBe(true);         // still for 3 s
    expect(m.parked(40000)).toBe(false);       // the last fix is too old to say anything
    const u = createMotion();
    u.update({ lat: 1, lon: 1, accuracy: 8, speed: null, heading: null, at: 0 });
    expect(u.parked(10000)).toBe(false);
    expect(STILL_MPH).toBeLessThan(2);
  });

  test('ignores inaccurate fixes and impossible jumps when counting distance', () => {
    const m = createMotion();
    let total = 0;
    for (const f of drive(36, 100)) total += m.update(f).moved;   // 36 mph for 100 s is 1 mile
    expect(total).toBeCloseTo(1, 1);
    const bad = m.update({ lat: 38, lon: -122, accuracy: 500, speed: 0, heading: null, at: 101000 });
    expect(bad.usable).toBe(false);
    expect(bad.moved).toBe(0);
    const jump = m.update({ lat: 40, lon: -122, accuracy: 8, speed: 0, heading: null, at: 102000 });
    expect(jump.moved).toBe(0);
  });

  test('a hard stop is noticed; a gentle one is not', () => {
    const hard = createMotion(), soft = createMotion();
    let hardSeen = false, softSeen = false;
    const fast = drive(40, 5);
    for (const f of fast) { hardSeen ||= hard.update(f).hardStop; softSeen ||= soft.update(f).hardStop; }
    const end = fast[fast.length - 1];
    // hard: 40 to 10 mph in one second. soft: 40 to 36 mph in one second.
    hardSeen ||= hard.update({ ...end, lat: end.lat + (10 / 3600) * NORTH, speed: 10 * MPH, at: end.at + 1000 }).hardStop;
    softSeen ||= soft.update({ ...end, lat: end.lat + (36 / 3600) * NORTH, speed: 36 * MPH, at: end.at + 1000 }).hardStop;
    expect(hardSeen).toBe(true);
    expect(softSeen).toBe(false);
  });
});

describe('world', () => {
  const fakeProvider = (): LocationProvider & { send?: (f: any) => void } => {
    const p: any = { kind: 'simulator', start(on: any) { p.send = on; }, stop() {} };
    return p;
  };

  test('every fix is an event, and motion changes are events', () => {
    let now = 0;
    const bus = createBus(), clock = { speed: 1, now: () => now }, prov = fakeProvider();
    const w = createWorld(bus, clock, prov);
    w.start();
    for (const f of drive(30, 3)) { now = f.at; prov.send!(f); }
    const stop = w.fix()!;
    for (let s = 4; s <= 7; s++) { now = s * 1000; prov.send!({ lat: stop.lat, lon: stop.lon, accuracy: 8, speed: 0, heading: null, at: now }); }
    w.tick();
    expect(w.parked()).toBe(true);
    const types = (bus.log() as GameEvent[]).map(e => e.type === 'MOTION_CHANGED' ? 'MOTION ' + e.state : e.type);
    expect(types.filter(t => t === 'LOCATION_UPDATED')).toHaveLength(8);
    expect(types.filter(t => t.startsWith('MOTION'))).toEqual(['MOTION moving', 'MOTION parked']);
    now = 60000; w.tick();
    expect(w.motion()).toBe('unknown');        // no fix for a minute: unknown, which counts as moving
  });
});

describe('route simulator', () => {
  test('follows the route at its speed in game time, and stops at the end', async () => {
    vi.useFakeTimers();
    let now = 0;
    const clock = { speed: 1, now: () => now };
    const pts: [number, number, number?][] = [[37.8, -122.47, 36], [37.8 + NORTH, -122.47]];   // one mile north at 36 mph: 100 s
    const sim = routeSimulator('test', clock, { load: async () => pts });
    const got: any[] = [];
    await sim.start(f => got.push(f));
    for (let s = 1; s <= 120; s++) { now = s * 1000; await vi.advanceTimersByTimeAsync(250); }
    vi.useRealTimers();
    expect(got.length).toBeGreaterThan(90);
    expect(got.length).toBeLessThan(101);
    expect(got[0].speed).toBeCloseTo(36 * MPH, 5);
    expect(got[0].heading).toBeCloseTo(0, 5);
    expect(got[got.length - 1].lat).toBeLessThanOrEqual(37.8 + NORTH);
  });
  test('no route, no location (the no-location fallback)', async () => {
    const sim = routeSimulator('none', { speed: 1, now: () => 0 }, { load: async () => null });
    const got: any[] = [];
    await sim.start(f => got.push(f));
    expect(got).toHaveLength(0);
  });
});
