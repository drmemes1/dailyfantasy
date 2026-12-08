// The engine basics: the event bus, the clock, seeded randomness and the session state machine.
import { describe, expect, test } from 'vitest';
import { createBus, type GameEvent } from '../../src/engine/events';
import { createClock } from '../../src/engine/clock';
import { createRng, seedFrom } from '../../src/engine/rng';
import { createSession } from '../../src/engine/session';

const fakeClock = () => { let t = 1000; return { speed: 1, now: () => t, tick: (ms: number) => { t += ms; } }; };

describe('event bus', () => {
  test('delivers events by type and to every listener, and keeps a log', () => {
    const bus = createBus(3), got: string[] = [];
    bus.on('PANEL_CHANGED', e => got.push('panel ' + e.panel));
    bus.onAny(e => got.push(e.type));
    bus.emit({ type: 'PANEL_CHANGED', panel: 'ask', at: 1 });
    bus.emit({ type: 'EXPLORE_CHANGED', exploring: true, at: 2 });
    expect(got).toEqual(['panel ask', 'PANEL_CHANGED', 'EXPLORE_CHANGED']);
    for (let i = 0; i < 5; i++) bus.emit({ type: 'PANEL_CHANGED', panel: null, at: 3 + i });
    expect(bus.log()).toHaveLength(3);
  });
  test('a listener that throws does not stop the others; unsubscribing works', () => {
    const bus = createBus(), got: number[] = [];
    const quiet = console.error; console.error = () => {};
    bus.onAny(() => { throw new Error('broken'); });
    const off = bus.onAny(() => got.push(1));
    bus.emit({ type: 'PANEL_CHANGED', panel: null, at: 0 });
    off();
    bus.emit({ type: 'PANEL_CHANGED', panel: null, at: 0 });
    console.error = quiet;
    expect(got).toEqual([1]);
  });
});

describe('clock', () => {
  test('runs at real speed, or faster for simulated drives, never slower', () => {
    let real = 0;
    expect(createClock(1, 0, () => real).now()).toBe(0);
    const fast = createClock(10, 0, () => real);
    real = 1000;
    expect(fast.now()).toBe(10000);
    expect(createClock(0.1, 0, () => real).speed).toBe(1);
    expect(createClock(500, 0, () => real).speed).toBe(60);
  });
});

describe('seeded randomness', () => {
  test('the same seed gives the same numbers; another seed does not', () => {
    const draw = (s: number) => Array.from({ length: 20 }, createRng(s).next);
    const a = createRng(42), b = createRng(42);
    expect(Array.from({ length: 50 }, a.next)).toEqual(Array.from({ length: 50 }, b.next));
    expect(draw(42)).not.toEqual(draw(43));
  });
  test('forks are independent: drawing from one never changes another', () => {
    const a = createRng(7), b = createRng(7);
    const qa = a.fork('questions'), qb = b.fork('questions');
    const la = a.fork('lines'); for (let i = 0; i < 100; i++) la.next();   // only the first one draws lines
    expect(Array.from({ length: 10 }, qa.next)).toEqual(Array.from({ length: 10 }, qb.next));
    expect(a.fork('questions').next()).not.toBe(a.fork('lines').next());
  });
  test('numbers stay in range and pick covers every item', () => {
    const r = createRng(1), seen = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const x = r.next(); expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(1);
      seen.add(r.pick(['a', 'b', 'c']));
    }
    expect(seen.size).toBe(3);
  });
  test('seeds come from the address: numbers, words, or a fresh one', () => {
    expect(seedFrom('42')).toBe(42);
    expect(seedFrom('bridge')).toBe(seedFrom('bridge'));
    expect(seedFrom('bridge')).not.toBe(seedFrom('river'));
    expect(typeof seedFrom(null)).toBe('number');
  });
});

describe('session', () => {
  const make = () => { const bus = createBus(), clock = fakeClock(); return { bus, clock, s: createSession(bus, clock, 'test') }; };

  test('nothing can start before the welcome is over', () => {
    const { s } = make();
    expect(s.busy()).toBe(true);
    expect(s.startEncounter('treasure')).toBeNull();
    s.begin('car', 1);
    expect(s.phase()).toBe('starting');
    expect(s.startEncounter('spy')).toBeNull();
    s.ready();
    expect(s.busy()).toBe(false);
    expect(s.free()).toBe(true);
  });

  test('only one encounter at a time, each with its own id', () => {
    const { s } = make(); s.begin('car', 1); s.ready();
    const a = s.startEncounter('treasure');
    expect(a).toBe('test:encounter:1');
    expect(s.round()).toBe(true);
    expect(s.busy()).toBe(true);
    expect(s.startEncounter('spy')).toBeNull();
    s.endEncounter('test:encounter:99');   // not the current one: ignored
    expect(s.round()).toBe(true);
    s.endEncounter(a, 'answered');
    expect(s.round()).toBe(false);
    const b = s.startEncounter('spy');
    expect(b).toBe('test:encounter:2');
    expect(s.round()).toBe(false);   // a spy moment is not a treasure round
    s.endEncounter(b);
    expect(s.free()).toBe(true);
  });

  test('panels and explore mode block new encounters from the game loop, but not the phase', () => {
    const { s } = make(); s.begin('car', 1); s.ready();
    s.openPanel('poi', { type: 'lake' });
    expect(s.panel()).toBe('poi');
    expect(s.panelData<{ type: string }>()?.type).toBe('lake');
    expect(s.free()).toBe(false);
    expect(s.busy()).toBe(false);
    s.closePanel();
    expect(s.panelData()).toBeNull();
    s.setExploring(true);
    expect(s.free()).toBe(false);
    s.setExploring(false);
    expect(s.free()).toBe(true);
  });

  test('every change is an event on the bus, with game time', () => {
    const { s, bus, clock } = make();
    s.begin('car', 9); s.ready(); clock.tick(500);
    const id = s.startEncounter('treasure'); s.endEncounter(id, 'quiet');
    s.openPanel('ask'); s.closePanel(); s.closePanel();   // closing twice emits once
    s.end();
    const log = bus.log() as GameEvent[];
    expect(log.map(e => e.type)).toEqual(['ADVENTURE_STARTED', 'ADVENTURE_READY', 'ENCOUNTER_STARTED', 'CHALLENGE_COMPLETED', 'PANEL_CHANGED', 'PANEL_CHANGED', 'ADVENTURE_ENDED']);
    expect(log[2]).toMatchObject({ kind: 'treasure', at: 1500 });
    expect(log[3]).toMatchObject({ outcome: 'quiet', encounterId: 'test:encounter:1' });
    expect(s.busy()).toBe(true);
  });
});
