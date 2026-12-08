// The encounter engine: priority, one at a time, only when free, on-demand triggers, and failures that never jam the game.
import { describe, expect, test } from 'vitest';
import { createBus } from '../../src/engine/events';
import { createSession } from '../../src/engine/session';
import { createEncounters, type EncounterModule } from '../../src/engine/encounters';

function setup() {
  const bus = createBus(), clock = { speed: 1, now: () => 0 };
  const session = createSession(bus, clock, 't');
  session.begin('car', 1); session.ready();
  const engine = createEncounters(session);
  return { bus, session, engine };
}
// A module that is ready when `ready` holds a value, and finishes when the test says so.
function mod(kind: any, priority: number) {
  const m = { kind, priority, ready: null as any, ran: [] as any[], finish: null as null | ((o?: any) => void), taken: 0,
    check: () => m.ready, take: () => { m.taken++; m.ready = null; },
    run: (c: any) => new Promise<any>(res => { m.ran.push(c); m.finish = res; }) };
  return m;
}
const flush = () => new Promise(r => setTimeout(r, 0));

describe('encounter engine', () => {
  test('starts the first ready module in priority order, one at a time', async () => {
    const { engine, session } = setup();
    const spy = mod('spy', 10), treasure = mod('treasure', 30), ambient = mod('ambient', 50);
    engine.register(ambient); engine.register(treasure); engine.register(spy);
    expect(engine.kinds()).toEqual(['spy', 'treasure', 'ambient']);
    treasure.ready = 'q1'; ambient.ready = 'line';
    expect(engine.step(0)).toBe('treasure');
    await flush();
    expect(treasure.ran).toEqual(['q1']);
    expect(treasure.taken).toBe(1);
    expect(session.round()).toBe(true);
    spy.ready = 'bridge';
    expect(engine.step(1)).toBeNull();          // something is talking: nothing else starts
    treasure.finish!('answered'); await flush();
    expect(session.busy()).toBe(false);
    expect(engine.step(2)).toBe('spy');          // the spy goes before the little line that was waiting
    await flush(); spy.finish!(); await flush();
    expect(engine.step(3)).toBe('ambient');
  });

  test('nothing starts while a parked-only panel is open or while exploring', () => {
    const { engine, session } = setup();
    const t = mod('treasure', 30); t.ready = 'q'; engine.register(t);
    session.openPanel('ask');
    expect(engine.step(0)).toBeNull();
    session.closePanel(); session.setExploring(true);
    expect(engine.step(0)).toBeNull();
    session.setExploring(false);
    expect(engine.step(0)).toBe('treasure');
  });

  test('on-demand encounters wait only for nothing else to be talking', async () => {
    const { engine, session } = setup();
    const g = mod('family_game', 40); engine.register(g);
    session.openPanel('poi');
    const ok = engine.trigger('family_game', 'memory');
    await flush();
    expect(g.ran).toEqual(['memory']);
    expect(await engine.trigger('family_game', 'again')).toBe(false);   // the first game is still on
    g.finish!(); expect(await ok).toBe(true);
    expect(await engine.trigger('ambient' as any, 'x')).toBe(false);     // not registered
  });

  test('a module that throws ends its encounter, and the game carries on', async () => {
    const { engine, session, bus } = setup();
    const quiet = console.error; console.error = () => {};
    const broken: EncounterModule<string> = { kind: 'spy', priority: 1, check: () => 'x', run: () => { throw new Error('boom'); } };
    const badCheck: EncounterModule<string> = { kind: 'discovery', priority: 0, check: () => { throw new Error('bad'); }, run: () => {} };
    engine.register(broken); engine.register(badCheck);
    expect(engine.step(0)).toBe('spy');
    await flush(); await flush();
    console.error = quiet;
    expect(session.busy()).toBe(false);
    const done = bus.log().find(e => e.type === 'CHALLENGE_COMPLETED');
    expect(done).toMatchObject({ kind: 'spy', outcome: 'skipped' });
  });

  test('any falsy answer from a check means not ready (an empty queue has length 0)', () => {
    const { engine } = setup();
    for (const [i, v] of [0, '', null, undefined, false, NaN].entries()) engine.register({ kind: ['spy', 'discovery', 'treasure', 'ambient', 'notice', 'place_info'][i] as any, priority: i, check: () => v as any, run: () => {} });
    expect(engine.step(0)).toBeNull();
  });

  test('a kind can only be registered once', () => {
    const { engine } = setup();
    engine.register(mod('spy', 1));
    expect(() => engine.register(mod('spy', 2))).toThrow(/twice/);
  });
});
