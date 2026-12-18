// Adaptive listening (src/engine/voice/endpoint.ts): waits through children's pauses, never cuts a long answer short.
import { describe, expect, test } from 'vitest';
import { createEndpoint } from '../../src/engine/voice/endpoint';

/** Plays a script of [level, ms] pieces in 100 ms steps; returns the final state and when it ended. */
function run(script: [number, number][], o: Parameters<typeof createEndpoint>[0]) {
  const e = createEndpoint(o); let t = 0, end = -1;
  for (const [level, ms] of script) for (let i = 0; i < ms; i += 100) { t += 100; if (e.feed(level, 100) === 'done' && end < 0) end = t; }
  return { state: e.state(), end, ...e.result() };
}
const noise = 0.002, voice = 0.02;

describe('adaptive listening', () => {
  test('nobody speaks: closes after the wait', () => {
    const r = run([[noise, 12000]], { waitMs: 9000 });
    expect(r).toMatchObject({ state: 'done', spoke: false, end: 9100 });
  });
  test('a short answer closes after the pause', () => {
    const r = run([[noise, 1000], [voice, 800], [noise, 5000]], { waitMs: 9000, age: 'grown-up' });
    expect(r.spoke).toBe(true); expect(r.end).toBe(1800 + 1200);
  });
  test("a young child's hesitation does not end the answer", () => {
    // "um... (1.5 s) ... a dinosaur"
    const r = run([[noise, 1000], [voice, 500], [noise, 1500], [voice, 900], [noise, 4000]], { waitMs: 9000, age: '4-6' });
    expect(r.spoke).toBe(true); expect(r.to).toBeGreaterThanOrEqual(3800); expect(r.end).toBe(3900 + 2000);
  });
  test('the same pause ends a grown-up answer', () => {
    const r = run([[noise, 1000], [voice, 500], [noise, 1500], [voice, 900], [noise, 4000]], { waitMs: 9000, age: 'grown-up' });
    expect(r.end).toBe(1500 + 1200);
  });
  test('a long answer past the wait time is kept whole', () => {
    const r = run([[noise, 8000], [voice, 6000], [noise, 3000]], { waitMs: 9000, age: '7-10' });
    expect(r.spoke).toBe(true); expect(r.end).toBe(14000 + 1600); expect(r.to).toBe(14000);
  });
  test('the hard limit stops endless talking', () => {
    const r = run([[noise, 1000], [voice, 40000]], { waitMs: 9000, maxSpeechMs: 20000 });
    expect(r.end).toBeLessThanOrEqual(1000 + 20200);
  });
  test('road noise rising slowly is not speech', () => {
    const script: [number, number][] = []; for (let i = 0; i < 90; i++) script.push([0.002 + i * 0.00005, 100]);
    expect(run(script, { waitMs: 9000 }).spoke).toBe(false);
  });
  test('a microphone that gives no sound is noticed', () => expect(run([[0, 10000]], { waitMs: 9000 }).silentMic).toBe(true));
});

test('a quick reply during calibration is kept, including its first syllable', () => {
  for (const delay of [0, 100, 300, 500, 700]) {
    const r = run([[noise, delay], [voice, 300], [noise, 3000]], {waitMs:9000, age:'4-6'});
    expect(r).toMatchObject({spoke:true, to:delay+300, end:delay+2300});
  }
});

test('an isolated opening click or steady fan is not a reply', () => {
  expect(run([[voice,100],[noise,3000]], {waitMs:2000}).spoke).toBe(false);
  expect(run([[voice,3000]], {waitMs:2000}).spoke).toBe(false);
});

test('an initial empty frame followed by steady road noise waits for real speech',()=>{
  const fan:[number,number][]=[[0,100],[noise*3,1600]];
  expect(run(fan,{waitMs:3000}).spoke).toBe(false);
  expect(run([...fan,[voice,400],[noise*3,2500]],{waitMs:3000})).toMatchObject({spoke:true,from:1800,to:2100});
});
