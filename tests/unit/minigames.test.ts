// Chest mini-games (docs/MINIGAMES.md): the engine and Goblin's Dice, against a fake host. Nothing listens for real.
import { describe, expect, test } from 'vitest';
import { DEFAULT_CONFIG, LINES, gemsFor, levelOfBand, pickGame, play, readResult, type GameDef, type Heard, type Host, type MiniSaved, type Player } from '../../src/minigames/engine';
import { decoy, dice, roll } from '../../src/minigames/games/dice';
import { GAMES } from '../../src/minigames/index';
import { emptySeen, heardRules, rulesHeard } from '../../src/engine/welcome';

const seq = (xs: number[]) => { let i = 0; return () => xs[i++ % xs.length]; };
function rng(seed = 7) { let x = seed; return () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x80000000; }; }

type Opts = { heard?: (Heard | ((n: number) => Heard))[]; loud?: (boolean | null)[]; players?: Player[]; listen?: boolean; hold?: number[]; gemsOn?: boolean; saved?: MiniSaved };
function host(o: Opts = {}) {
  const said: string[] = [], cards: string[] = [], gems: { key: string; n: number }[] = [], names: string[] = [], sounds: string[] = [];
  let store: MiniSaved = o.saved ?? {}, li = 0, lo = 0, hi = 0, t = 0;
  const h: Host = {
    rand: rng(), now: () => (t += 100),
    players: () => o.players ?? [],
    say: async id => { said.push(id); },
    sayName: async p => { names.push(p.name); said.push('name:' + p.name); },
    card: c => { cards.push(c.text); },
    listen: o.listen === false ? null : async () => { const x = o.heard?.[li] ?? { outcome: 'silent', reliable: true }; li++; return typeof x === 'function' ? x(li) : x; },
    loud: async (_ms, level) => { level?.(0.5); level?.(0.5); const x = o.loud ? o.loud[lo++ % o.loud.length] : null; return x; },
    hold: () => (o.hold ? o.hold[hi++] ?? 0 : 0),
    over: () => false,
    wait: async () => {},
    gems: (key, n) => { if (o.gemsOn === false) return false; gems.push({ key, n }); return true; },
    saved: { get: () => store, set: v => { store = v; } },
    sound: async n => { sounds.push(n); },
  };
  return { h, said, cards, gems, names, sounds, store: () => store };
}
const R = (outcome: Heard['outcome'], command?: Heard['command']): Heard => ({ outcome, command, reliable: true });
const kids: Player[] = [{ id: 'a', name: 'Mia', level: 'easy' }, { id: 'b', name: 'Leo', level: 'medium' }];

describe('choosing a game', () => {
  const g = (id: string): GameDef<any> => ({ id, size: 'quick', title: id, art: '', pick: () => ({}), intro: () => 'x', round: () => null, finish: () => 'x' });
  const games = ['dice', 'riddle', 'echo', 'egg', 'tune'].map(g);
  test('follows the rarity\'s table and never repeats the last game', () => {
    for (let i = 0; i < 200; i++) {
      const pick = pickGame('common', games, DEFAULT_CONFIG, 'dice', Math.random)!;
      expect(['riddle', 'echo']).toContain(pick.id);
    }
    expect(pickGame('golden', games, DEFAULT_CONFIG, undefined, () => 0)!.id).toBe('echo');   // the first game in the list the golden table holds
  });
  test('skips games that are off or have no content, and repeats only when nothing else is left', () => {
    const cfg = { ...DEFAULT_CONFIG, enabled: { riddle: false } };
    expect(pickGame('common', games, cfg, 'echo', () => 0.99, x => x.id !== 'dice')!.id).toBe('echo');
    expect(pickGame('common', games, { ...cfg, loot: { ...cfg.loot, common: {} } }, undefined, Math.random)).toBeNull();
  });
});

describe('the rules every game follows', () => {
  test('turns rotate by first name, and a younger rider gets the easy round', async () => {
    const levels: string[] = [];
    const spy: GameDef<{}> = { ...dice, round: (i, p, c) => { const r = dice.round({ rounds: 4 }, p, c); if (r) levels.push(r.level); return r; } };
    const t = host({ players: kids, heard: Array(8).fill(R('right')) });
    await play(t.h, spy, {}, { rarity: 'common', key: 'k' });
    expect(t.names).toEqual(['Mia', 'Leo', 'Mia', 'Leo']);
    expect(levels).toEqual(['easy', 'medium', 'easy', 'medium']);
  });

  test('"not sure" always gets a kind line and a hint, never a miss line', async () => {
    const t = host({ players: kids, heard: [R('unsure'), R('right'), ...Array(8).fill(R('right'))] });
    await play(t.h, dice, { rounds: 1 }, { rarity: 'common', key: 'k' });
    const i = t.said.findIndex(x => LINES.unsure.includes(x as any));
    expect(i).toBeGreaterThan(-1);
    expect(t.said[i + 1]).toMatch(/^mg_dice_hint_/);
    expect(t.said.some(x => LINES.miss.includes(x as any))).toBe(false);
  });

  test('a miss goes down the hint ladder and ends in a reveal with praise; nobody loses and the small prize still comes', async () => {
    const t = host({ players: kids, heard: Array(20).fill(R('wrong')) });
    const r = await play(t.h, dice, { rounds: 2 }, { rarity: 'common', key: 'chest-1' });
    expect(r.results.map(x => x.outcome)).toEqual(['revealed', 'revealed']);
    expect(t.said.filter(x => LINES.reveal.includes(x as any))).toHaveLength(2);
    expect(t.said).toContain('mg_goblin_counts');
    expect(t.gems).toEqual([{ key: 'chest-1', n: DEFAULT_CONFIG.gems.common.none }]);
    expect(r.gems).toBe(1);
  });

  test('gems never depend on speed, only on right answers, with a floor', () => {
    const res = (o: string[]) => o.map(outcome => ({ player: null, level: 'easy' as const, outcome: outcome as any, tries: 1, fallback: false }));
    expect(gemsFor(res(['right', 'right']), { all: 4, none: 1 })).toBe(4);
    expect(gemsFor(res(['revealed', 'revealed']), { all: 4, none: 1 })).toBe(1);
    expect(gemsFor(res(['right', 'revealed']), { all: 4, none: 1 })).toBe(3);
    expect(gemsFor([], { all: 4, none: 1 })).toBe(1);
  });

  test('"again" repeats the round, "skip" skips it, and skipping twice ends the game kindly', async () => {
    const t = host({ players: kids, heard: [R('unsure', 'again'), R('right'), R('unsure', 'skip'), R('unsure', 'skip')] });
    const r = await play(t.h, dice, { rounds: 5 }, { rarity: 'common', key: 'k' });
    expect(t.said.filter(x => x === 'mg_dice_roll').length).toBe(4);   // round 1 twice (again), rounds 2 and 3 once each
    expect(t.said).toContain(LINES.again);
    expect(r.ended).toBe('stopped');
    expect(t.said).toContain(LINES.stop);
    expect(r.gems).toBeGreaterThan(0);
  });

  test('"stop the game" ends it at once, kindly', async () => {
    const t = host({ players: kids, heard: [R('unsure', 'stop')] });
    const r = await play(t.h, dice, { rounds: 5 }, { rarity: 'common', key: 'k' });
    expect(r.ended).toBe('stopped');
    expect(r.results).toHaveLength(0);
    expect(t.said).toContain(LINES.stop);
  });

  test('"pause" waits, then any noise carries on; quiet wraps up', async () => {
    const on = host({ players: kids, heard: [R('unsure', 'pause'), ...Array(8).fill(R('right'))], loud: [true] });
    expect((await play(on.h, dice, { rounds: 1 }, { rarity: 'common', key: 'k' })).ended).toBe('finished');
    expect(on.said).toEqual(expect.arrayContaining([LINES.pause, LINES.ready, LINES.resume]));
    const off = host({ players: kids, heard: [R('unsure', 'pause')], loud: [false] });
    expect((await play(off.h, dice, { rounds: 1 }, { rarity: 'common', key: 'k' })).ended).toBe('wrapped');
  });

  test('sharp turns pause the game; a long hold wraps it up kindly', async () => {
    const short = host({ players: kids, heard: Array(8).fill(R('right')), hold: [3000, 0] });
    expect((await play(short.h, dice, { rounds: 1 }, { rarity: 'common', key: 'k' })).ended).toBe('finished');
    expect(short.said).toEqual(expect.arrayContaining([LINES.hold, LINES.resume]));
    const long = host({ players: kids, heard: Array(8).fill(R('right')), hold: Array(30).fill(8000) });
    expect((await play(long.h, dice, { rounds: 3 }, { rarity: 'common', key: 'k' })).ended).toBe('wrapped');
    expect(long.said).toContain(LINES.wrap);
  });

  test('with words unreliable, Juniper offers two choices and a noise after the right one counts', async () => {
    const unreliable: Heard = { outcome: 'unsure', reliable: false };
    // rand: first choice order call. Noise only after the first option, which is the right one when rightFirst.
    const t = host({ players: kids, heard: Array(20).fill(unreliable), loud: [true, false] });
    t.h.rand = seq([0.1]);   // < 0.5: the right choice is said first
    const r = await play(t.h, dice, { rounds: 3 }, { rarity: 'common', key: 'k' });
    expect(t.said).toContain(LINES.wasIt);
    expect(t.said).toContain(LINES.or);
    expect(r.results.some(x => x.fallback && x.outcome === 'right')).toBe(true);
  });

  test('with no speech recognizer, the two choices start at once', async () => {
    const t = host({ players: kids, heard: Array(20).fill({ outcome: 'unsure', reliable: false, never: true }), loud: [false, true] });
    t.h.rand = seq([0.1]);   // right choice first; the noise comes after the other one, so Juniper reveals it with praise
    const r = await play(t.h, dice, { rounds: 1 }, { rarity: 'common', key: 'k' });
    expect(r.results[0]).toMatchObject({ outcome: 'revealed', fallback: true, tries: 1 });
    expect(t.said.some(x => LINES.unsure.includes(x as any))).toBe(false);
  });

  test('with no microphone at all, Juniper reveals each answer with praise', async () => {
    const t = host({ players: kids, listen: false, loud: [null] });
    const r = await play(t.h, dice, { rounds: 2 }, { rarity: 'common', key: 'k' });
    expect(r.results.map(x => x.outcome)).toEqual(['revealed', 'revealed']);
    expect(t.said.filter(x => LINES.reveal.includes(x as any))).toHaveLength(2);
  });

  test('every game finishes within about two minutes: no new round after GAME_MS', async () => {
    const t = host({ players: kids, heard: Array(40).fill(R('wrong')) });
    let clock = 0; t.h.now = () => (clock += 40000);   // each round takes 40 s
    const r = await play(t.h, dice, { rounds: 5 }, { rarity: 'common', key: 'k' });
    expect(r.results.length).toBeLessThan(5);
    expect(r.ended).toBe('finished');
    expect(t.said.some(x => x.startsWith('mg_goblin_end'))).toBe(true);
  });

  test('in Goblin\'s Dice, quiet means the goblin says the total at once', async () => {
    const t = host({ players: kids, heard: [R('silent'), ...Array(8).fill(R('right'))] });
    const r = await play(t.h, dice, { rounds: 1 }, { rarity: 'common', key: 'k' });
    expect(r.results[0]).toMatchObject({ outcome: 'revealed', tries: 1 });
    expect(t.said).not.toContain(LINES.quiet);
  });

  test('with nobody to take turns, everybody plays', async () => {
    const t = host({ heard: Array(8).fill(R('right')) });
    await play(t.h, dice, { rounds: 2 }, { rarity: 'common', key: 'k' });
    expect(t.said.filter(x => x === LINES.everyone)).toHaveLength(2);
  });

  test('remembers the last game on the device, so the next chest picks another', async () => {
    const t = host({ players: kids, heard: Array(8).fill(R('right')) });
    await play(t.h, dice, { rounds: 1 }, { rarity: 'common', key: 'k' });
    expect(t.store()).toMatchObject({ last: 'dice', played: 1 });
  });

  test('set pieces are kept on the device; a duplicate turns into gems', async () => {
    const egg: GameDef<{}> = { id: 'egg', size: 'big', title: 'Egg', art: '🥚', pick: () => ({}), intro: () => 'x', finish: () => 'y',
      round: (_i, _p, c) => c.results.length ? null : { level: 'easy', mode: 'noise', prompt: 'p', hints: [], reveal: 'r' },
      prize: () => ({ kind: 'piece', set: 'dragons', id: 'ember', name: 'Ember' }) };
    const t = host({ loud: [true] });
    const a = await play(t.h, egg, {}, { rarity: 'rare', key: 'k1' });
    expect(a.duplicate).toBe(false);
    expect(t.store().sets).toEqual({ dragons: ['ember'] });
    const b = await play(t.h, egg, {}, { rarity: 'rare', key: 'k2' });
    expect(b.duplicate).toBe(true);
    expect(b.gems).toBe(DEFAULT_CONFIG.gems.rare.all + DEFAULT_CONFIG.duplicateGems);
    expect(t.store().sets).toEqual({ dragons: ['ember'] });
  });

  test('a humming meter fills with sustained sound and can\'t be failed', async () => {
    const hum: GameDef<{}> = { id: 'hum', size: 'big', title: 'Egg', art: '🥚', pick: () => ({}), intro: () => 'x', finish: () => 'y',
      round: (_i, _p, c) => c.results.length ? null : { level: 'easy', mode: 'sustain', fillMs: 400, prompt: 'p', hints: ['h'], reveal: 'r' } };
    const quiet = host({ loud: [false] });
    expect((await play(quiet.h, hum, {}, { rarity: 'rare', key: 'k' })).results[0].outcome).toBe('right');
    const none = host({ loud: [null] });
    expect((await play(none.h, hum, {}, { rarity: 'rare', key: 'k' })).results[0].outcome).toBe('right');
  });
});

describe('reading a listening window', () => {
  test('maps the voice engine\'s result to right, wrong, not sure, silent and commands', () => {
    expect(readResult({ kind: 'answer', verdict: 'right', spoke: true, why: 'understood' })).toEqual({ outcome: 'right', reliable: true });
    expect(readResult({ kind: 'answer', verdict: 'close', spoke: true, why: 'understood' }).outcome).toBe('unsure');
    expect(readResult({ kind: 'answer', verdict: 'wrong', spoke: true, why: 'understood' }).outcome).toBe('wrong');
    expect(readResult({ kind: 'unclear', spoke: true, why: 'no speech provider' })).toEqual({ outcome: 'unsure', reliable: false, never: true });
    expect(readResult({ kind: 'unclear', spoke: true, why: 'speech-to-text failed' })).toEqual({ outcome: 'unsure', reliable: false });
    expect(readResult({ kind: 'unclear', spoke: false, why: 'nobody spoke' }).outcome).toBe('silent');
    expect(readResult({ kind: 'command', command: 'skip', spoke: true, why: 'understood' }).command).toBe('skip');
    expect(readResult({ kind: 'command', command: 'repeat', spoke: true, why: 'understood' }).command).toBe('again');
    expect(readResult({ kind: 'unclear', spoke: true, why: 'understood', transcript: { text: 'please stop the game' } }).command).toBe('stop');
  });
  test('age bands give the level', () => {
    expect([levelOfBand('4-6'), levelOfBand('7-10'), levelOfBand('grown-up'), levelOfBand(undefined)]).toEqual(['easy', 'medium', 'hard', 'easy']);
    expect([levelOfBand('4-6', 'harder'), levelOfBand('4-6', 'easier'), levelOfBand('grown-up', 'easier'), levelOfBand('grown-up', 'mixed')]).toEqual(['medium', 'easy', 'medium', 'hard']);
  });
});

describe("goblin's dice", () => {
  test('easy adds two dice, medium adds three or subtracts, hard multiplies; nothing goes below zero', () => {
    const r = rng(3);
    for (let i = 0; i < 300; i++) {
      const e = roll('easy', r), m = roll('medium', r), h = roll('hard', r);
      expect(e.dice).toHaveLength(2); expect(e.total).toBe(e.dice[0] + e.dice[1]);
      expect(h.total).toBe(h.dice[0] * h.dice[1]);
      if (m.op === 'sub') { expect(m.dice[0]).toBeGreaterThanOrEqual(m.dice[1]); expect(m.total).toBeGreaterThanOrEqual(0); }
      else expect(m.total).toBe(m.dice.reduce((a, b) => a + b, 0));
      for (const x of [...e.dice, ...m.dice, ...h.dice]) { expect(x).toBeGreaterThanOrEqual(1); expect(x).toBeLessThanOrEqual(6); }
      const d = decoy(e.total, r); expect(d).not.toBe(e.total); expect(d).toBeGreaterThanOrEqual(0);
    }
  });
  test('says the dice and accepts the total as words or digits; best of five', async () => {
    const t = host({ players: kids, heard: Array(10).fill(R('right')) });
    const r = await play(t.h, dice, dice.pick({} as any)!, { rarity: 'common', key: 'k' });
    expect(r.results).toHaveLength(5);
    expect(t.sounds.filter(x => x === 'rattle')).toHaveLength(5);
    expect(t.said).toContain('mg_goblin_end_you');
    const round = dice.round({ rounds: 5 }, kids[0], { rarity: 'common', rand: seq([0.5, 0.5]), results: [], saved: {}, sound: async () => {}, notes: async () => {}, items: () => [], nearby: () => [], effect: () => {} })!;
    expect(round.expect).toEqual({ answer: 'eight', accept: ['8'] });
    expect(round.prompt).toEqual(['mg_dice_roll', 'mg_n_4', 'mg_and', 'mg_n_4', 'mg_dice_add']);
    expect(round.listenMs).toBe(6000);
  });
  test('every line the engine and the games use is in content/minigames.json', async () => {
    const fs = await import('node:fs');
    const lines = JSON.parse(fs.readFileSync('content/minigames.json', 'utf8')).lines as Record<string, { card: string; say: string }>;
    const used = new Set<string>(['mg_dice_intro', 'mg_dice_roll', 'mg_and', 'mg_dice_add', 'mg_dice_sub', 'mg_dice_mul', 'mg_dice_hint_add', 'mg_dice_hint_sub', 'mg_dice_hint_mul',
      'mg_goblin_counts', 'mg_goblin_lose_1', 'mg_goblin_lose_2', 'mg_goblin_lose_3', 'mg_goblin_win_1', 'mg_goblin_win_2', 'mg_goblin_end_you', 'mg_goblin_end_him']);
    for (let i = 0; i <= 36; i++) used.add('mg_n_' + i);
    for (const v of Object.values(LINES)) for (const id of typeof v === 'string' ? [v] : Array.isArray(v) ? v : Object.values(v)) used.add(id);
    for (const id of used) expect(lines[id], id).toBeTruthy();
    expect(GAMES.map(g => g.id)).toContain('dice');
  });
});

describe('rules twice, then a reminder (docs/WELCOME.md, welcomeTiers)', () => {
  test('the full rules the first two times, then the one-line reminder; "how do I play?" brings the full rules back', async () => {
    let seen = emptySeen();
    const withSeen = (t: ReturnType<typeof host>) => Object.assign(t.h, {
      rules: (g: string) => rulesHeard(seen, kids, g), heardRules: (g: string) => { seen = heardRules(seen, kids, g); }, has: () => true,
    });
    const intros: string[] = [];
    for (let i = 0; i < 4; i++) {
      const t = host({ players: kids, heard: Array(8).fill(R('right')) });
      await play(withSeen(t), dice, { rounds: 1 }, { rarity: 'common', key: 'k' + i });
      intros.push(t.said.find(s => s.startsWith('mg_dice_intro') || s.startsWith('mg_dice_remind'))!);
    }
    expect(intros).toEqual(['mg_dice_intro', 'mg_dice_intro', 'mg_dice_remind1', 'mg_dice_remind2']);
    const t = host({ players: kids, heard: [R('unsure', 'rules'), ...Array(8).fill(R('right'))] });
    await play(withSeen(t), dice, { rounds: 1 }, { rarity: 'common', key: 'k9' });
    expect(t.said.filter(s => s === 'mg_dice_intro')).toHaveLength(1);   // the reminder at the start, the full rules on request
    expect(readResult({ kind: 'command', command: 'howto', spoke: true, why: 'understood' }).command).toBe('rules');
  });
  test('without the flag (no counts) the rules always play in full', async () => {
    const t = host({ players: kids, heard: Array(8).fill(R('right')) });
    await play(t.h, dice, { rounds: 1 }, { rarity: 'common', key: 'k' });
    expect(t.said).toContain('mg_dice_intro');
  });
});

test.each([['hands','rock'],['chat',1]] as const)('%s chest gives participation stars without listening',async(id,item)=>{
  const t=host();
  t.h.loud=async()=>{throw Error('Unexpected mic')};
  t.h.listen=async()=>{throw Error('Unexpected recognition')};
  const result=await play(t.h,GAMES.find(g=>g.id===id)!,item,{rarity:'common',key:'test-'+id});
  expect(result.gems).toBe(DEFAULT_CONFIG.gems.common.all);
  expect(t.said).toContain('mg_'+id+'_finish');
});
