// The collection engine (F4a): rarity is earned, duplicates are counted once, reward keys never count twice,
// and the same seed chooses the same cards.
import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createBus, createRng, createSaved, createCollection, cardsFrom, isNight, type Card, type GameEvent } from '../../src/engine';

// The real cards, compiled the way the content build does it (only what the engine reads).
const file = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'content', 'collectibles.json'), 'utf8'));
const CARDS: Card[] = cardsFrom(file.cards.filter((c: { status?: string }) => c.status !== 'review').map((c: Record<string, unknown>) => ({
  id: c.id, type: 'collectible', text: c.name, rarity: c.rarity,
  data: { category: c.category, places: c.places, often: c.often, unlock: c.unlock, icon: c.icon, hint: c.hint },
})) as never);

function make(seed = 1) {
  const bus = createBus(), events: GameEvent[] = [];
  bus.onAny(e => events.push(e));
  const saved = createSaved({ idb: null, local: null });
  const col = createCollection({ bus, saved, rng: createRng(seed).fork('collection'), cards: CARDS, now: () => Date.UTC(2026, 11, 8, 12) });
  let n = 0;
  const find = (id: string) => col.discover(id, `k${n++}`);
  return { col, saved, events, find };
}
const ids = (cs: Card[]) => cs.map(c => c.id).sort();
const DAY_FARM = { places: ['farm'], night: false };

describe('rarity is earned', () => {
  test('only common cards for a new family, and only at their places', () => {
    const { col } = make();
    expect(ids(col.eligible(DAY_FARM))).toEqual(ids(CARDS.filter(c => c.rarity === 'common' && (!c.places.length || c.places.includes('farm')))));
    expect(col.eligible(DAY_FARM).map(c => c.id)).toContain('c-cow');
    expect(col.eligible({ places: ['town'], night: false }).map(c => c.id)).not.toContain('c-cow');
  });

  test('uncommon cards come once the family has 3 of that category', () => {
    const { col, find } = make();
    const forest = { places: ['forest'], night: false };
    expect(col.eligible(forest).map(c => c.id)).not.toContain('c-deer');
    find('c-robin'); find('c-squirrel');
    expect(col.eligible(forest).map(c => c.id)).not.toContain('c-deer');
    find('c-frog');
    expect(col.eligible(forest).map(c => c.id)).toContain('c-deer');
    expect(col.eligible(forest).map(c => c.id)).not.toContain('c-trex');   // fossils are counted on their own
  });

  test('owls and bats only at night', () => {
    const { col, find } = make();
    ['c-robin', 'c-squirrel', 'c-duck'].forEach(find);
    expect(col.eligible({ places: ['town'], night: false }).map(c => c.id)).not.toContain('c-owl');
    expect(col.eligible({ places: ['town'], night: true }).map(c => c.id)).toEqual(expect.arrayContaining(['c-owl', 'c-bat']));
  });

  test('the mammoth needs every common fossil, and Pteranodon needs 5 fossils', () => {
    const { col, find } = make();
    const any = { places: [], night: false };
    ['c-triceratops', 'c-stegosaurus', 'c-trex', 'c-brachiosaurus'].forEach(find);
    expect(col.eligible(any).map(c => c.id)).not.toContain('c-mammoth');   // the ammonite is still missing
    expect(col.eligible(any).map(c => c.id)).not.toContain('c-pteranodon');
    find('c-ammonite');
    expect(col.eligible(any).map(c => c.id)).toEqual(expect.arrayContaining(['c-mammoth', 'c-pteranodon']));
  });

  test('a castle card only near a castle', () => {
    const { col, find } = make();
    ['c-bridge', 'c-train', 'c-lookout'].forEach(find);
    expect(col.eligible({ places: ['town'], night: false }).map(c => c.id)).not.toContain('c-castle');
    expect(col.eligible({ places: ['town', 'castle'], night: false }).map(c => c.id)).toContain('c-castle');
  });

  test('every published card can be found somewhere, sometime', () => {
    const { col, find } = make();
    for (let round = 0; round < 5; round++) for (const c of CARDS) if (col.unlocked(c, true)) find(c.id);
    expect(Object.keys(col.owned()).sort()).toEqual(ids(CARDS));
  });
});

describe('finds', () => {
  test('a duplicate keeps one copy and counts the finds', () => {
    const { col, find, events } = make();
    const a = find('c-cow')!, b = find('c-cow')!;
    expect(a.duplicate).toBe(false);
    expect(b.duplicate).toBe(true);
    expect(b.finds).toBe(2);
    expect(Object.keys(col.owned())).toEqual(['c-cow']);
    const ev = events.filter(e => e.type === 'COLLECTIBLE_DISCOVERED');
    expect(ev.map(e => e.type === 'COLLECTIBLE_DISCOVERED' && e.duplicate)).toEqual([false, true]);
  });

  test('the same reward key never counts twice, even after the page reloads', () => {
    const { col, saved, events } = make();
    expect(col.discover('c-cow', 'session1:encounter:4')).not.toBeNull();
    expect(col.discover('c-cow', 'session1:encounter:4')).toBeNull();
    const again = createCollection({ bus: createBus(), saved, rng: createRng(1), cards: CARDS, now: Date.now });
    expect(again.discover('c-sheep', 'session1:encounter:4')).toBeNull();
    expect(col.owned()['c-cow'].finds).toBe(1);
    expect(events.filter(e => e.type === 'COLLECTIBLE_DISCOVERED')).toHaveLength(1);
  });

  test('an unknown card is never added', () => {
    expect(make().col.discover('c-unicorn', 'x')).toBeNull();
  });

  test('progress counts each category', () => {
    const { col, find } = make();
    find('c-cow'); find('c-cow'); find('c-bridge');
    const p = col.progress();
    expect(p.wildlife).toEqual({ owned: 1, total: 15 });
    expect(p.landmark.owned).toBe(1);
    expect(p.fossil.owned).toBe(0);
  });
});

describe('choosing', () => {
  test('the same seed chooses the same cards', () => {
    const run = (seed: number) => {
      const { col, find } = make(seed), out: string[] = [];
      for (let i = 0; i < 12; i++) { const c = col.choose(i % 2 ? DAY_FARM : { places: ['coast'], night: false })!; out.push(c.id); find(c.id); }
      return out;
    };
    expect(run(7)).toEqual(run(7));
    expect(run(7)).not.toEqual(run(8));
  });

  test('new cards come more often than ones already found', () => {
    const { col, find } = make(3);
    ['c-cow', 'c-sheep', 'c-horse'].forEach(find);
    let fresh = 0;
    for (let i = 0; i < 400; i++) if (!col.has(col.choose(DAY_FARM)!.id)) fresh++;
    // Farm, common: rooster plus 3 fossils are new (weight 3, fossils 6 on a farm), cow, sheep and horse are owned (weight 1).
    expect(fresh / 400).toBeGreaterThan(0.8);
  });

  test('nothing can turn up where no card lives', () => {
    const { col } = make();
    const only = createCollection({ bus: createBus(), saved: createSaved({ idb: null, local: null }), rng: createRng(1),
      cards: CARDS.filter(c => c.places.length), now: Date.now });
    expect(only.choose({ places: [], night: false })).toBeNull();
    expect(col.choose({ places: [], night: false })).not.toBeNull();   // fossils turn up anywhere
  });

  test('night is from 7 in the evening to 6 in the morning', () => {
    const at = (h: number) => new Date(2026, 11, 8, h, 30).getTime();
    expect([5, 6, 12, 18, 19, 23].map(h => isNight(at(h)))).toEqual([true, false, false, false, true, true]);
  });
});

test('fills the local set before duplicates and rotates even when the family owns it all',()=>{
  const {col,find}=make(7);
  const w={places:[],night:false};
  let last='';
  for(let turn=0;turn<30;turn++){
    const options=col.eligible(w);
    const next=col.choose(w)!;
    if(options.some(card=>!col.has(card.id)))expect(col.has(next.id)).toBe(false);
    if(options.length>1)expect(next.id).not.toBe(last);
    last=next.id;
    find(next.id);
  }
});
