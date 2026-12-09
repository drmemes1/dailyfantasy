// Chest mini-games in the Studio (docs/MINIGAMES.md, stage 3): the Library's new types and the Mini-games page's rules.
import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import { TYPES, itemProblems, parsePaste, typeOf } from '../../src/admin/library-core';
import { GAMES, chances, configProblems, type MiniConfig } from '../../src/admin/minigames';
import { GAMES as ENGINE_GAMES } from '../../src/minigames/index';
import { CHEST_TYPES, chestClips } from '../../src/content/chests';

const ROWS: any[] = JSON.parse(fs.readFileSync('content/chests.json', 'utf8')).items;
const CFG: MiniConfig = JSON.parse(fs.readFileSync('content/minigames.json', 'utf8')).config;

describe('the Library', () => {
  test('has a type for each game\'s content', () => {
    for (const t of Object.keys(CHEST_TYPES)) expect(TYPES.map(x => x.id)).toContain(t);
  });
  test('finds no problem with the seed content, and names its recordings as the build does', () => {
    for (const r of ROWS) {
      const t = typeOf(r.type);
      expect(itemProblems(t, r), r.id).toEqual([]);
      expect(t.clips(r).map(c => c.clip)).toEqual(chestClips(r.id, r.type, r.data).map(([c]) => c));
    }
  });
  test('flags what the build would refuse', () => {
    const riddle = typeOf('riddle'), tune = typeOf('tune'), pot = typeOf('potion'), scrap = typeOf('scrap');
    expect(itemProblems(riddle, { id: 'x', type: 'riddle', data: { card: 'A riddle?', say: 'A riddle?', answer: 'yes', hints: ['one'] } })).toContain('needs three hints, each easier than the last');
    expect(itemProblems(tune, { id: 'x', type: 'tune', data: { card: 'T', say: 'T', notes: 'C4 Z4' } }).join()).toMatch(/notes must be/);
    expect(itemProblems(pot, { id: 'x', type: 'potion', data: { card: 'P', say: 'P', a: 'tiny', b: 'tiny' } }).join()).toMatch(/two different effects/);
    expect(itemProblems(scrap, { id: 'x', type: 'scrap', data: { card: 'S', say: 'S', clues: ['Ask the driver to look', 'b', 'c'] } }).join()).toMatch(/passengers/);
  });
  test('pasted riddles become drafts, and Juniper says the card\'s words', () => {
    const [p] = parsePaste(typeOf('riddle'), 'What has a neck but no head? | a shirt | easy', [], () => 'rd-new');
    expect(p.row.data).toMatchObject({ card: 'What has a neck but no head?', say: 'What has a neck but no head?', answer: 'a shirt' });
    expect(p.row.status).toBe('draft');
  });
});

describe('the Mini-games page', () => {
  test('lists every game the engine has', () => {
    expect(GAMES.map(g => g.id).sort()).toEqual(ENGINE_GAMES.map(g => g.id).sort());
  });
  test('accepts the shipped settings and shows each game\'s chance', () => {
    expect(configProblems(CFG)).toEqual([]);
    const c = chances(CFG, 'golden');
    expect(Object.values(c).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(chances({ ...CFG, enabled: { egg: false } }, 'golden').egg).toBeUndefined();
  });
  test('refuses what the database refuses: weights over 10, a miss with no gem', () => {
    expect(configProblems({ ...CFG, loot: { ...CFG.loot, common: { dice: 12 } } }).join()).toMatch(/0 to 10/);
    expect(configProblems({ ...CFG, gems: { ...CFG.gems, rare: { all: 5, none: 0 } } }).join()).toMatch(/at least 1/);
  });
});
