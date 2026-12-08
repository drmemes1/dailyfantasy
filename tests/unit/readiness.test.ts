// The Studio's readiness rules (src/admin/readiness.ts). The question cases are shared with the build's own test
// (tests/test_published.py), so both decide the same way.
import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/readiness.json';
import { collectibleProblems, expeditionProblems, questionProblems, vehicleProblems, verdict } from '../../src/admin/readiness';

describe('questions', () => {
  for (const c of fixture.cases) {
    it(`${c.name}: ${c.playable ? 'plays' : 'is left out of the build'}`, () => {
      expect(verdict(questionProblems(c.row)) !== 'blocks').toBe(c.playable);
    });
  }
  it('says when Juniper has not recorded a question, or it changed since', () => {
    const row = fixture.cases[0].row;
    expect(questionProblems(row, { recorded: new Map() }).map(p => p.what)).toContain('not recorded yet: Juniper records it at the next build');
    const same = new Map([[row.id, { ask: row.prompt, say: row.explanation }]]);
    expect(questionProblems(row, { recorded: same })).toEqual([]);
    const changed = new Map([[row.id, { ask: 'Old words?', say: row.explanation }]]);
    expect(verdict(questionProblems(row, { recorded: changed }))).toBe('note');
  });
});

describe('collectibles, rides and expeditions', () => {
  it('lists missing artwork, narration and facts, and blocks an unpublished category', () => {
    const p = collectibleProblems({ id: 'fox', category_id: 'animals', fact: '', hint: 'Drive to the woods', habitats: ['moon'], origin: 'team', reviewed: [] }, { publishedCategories: new Set() });
    const what = p.map(x => x.what);
    expect(what).toEqual(expect.arrayContaining(['no icon', 'no fact for Juniper to share', 'no question for a repeat find', 'no answer',
      'category animals is not published', 'a hint says where a card lives, never where to drive', 'place "moon" is unknown']));
    expect(what.some(w => w.startsWith('the card book has no animals page'))).toBe(true);
    expect(verdict(p)).toBe('blocks');
  });
  it('a finished card is ready apart from notes', () => {
    const fox = { id: 'c-fox', category_id: 'wildlife', icon: '🦊', fact: 'Foxes use their tails as blankets.', question: 'What does a fox use as a blanket?',
      answer: 'Its tail', hint: 'Lives in woods and towns', habitats: ['forest'], origin: 'team', reviewed: [] };
    expect(verdict(collectibleProblems(fox, { publishedCategories: new Set(['wildlife']) }))).toBe('note');
    expect(verdict(collectibleProblems({ ...fox, art_asset_id: 'a' }, { publishedCategories: new Set(['wildlife']) }))).toBe('ready');
    expect(collectibleProblems({ ...fox, unlock_conditions: { speed: 1 } }).map(p => p.what)).toContain('unlock "speed" is unknown');
  });
  it('rides need pictures; paint masks and prices are reported', () => {
    expect(verdict(vehicleProblems({ id: 'x', description: 'A ride' }))).toBe('blocks');
    expect(vehicleProblems({ id: 'x', side_asset_id: 's', top_asset_id: 't', description: 'A ride', price_gems: 50 }).map(p => p.what)).toEqual(["no paint masks: it can't be repainted"]);
    expect(verdict(vehicleProblems({ id: 'grape', legacy_sprite: 'grape', description: 'A plane', default_owned: true }))).toBe('ready');
  });
  it('an expedition with nothing in it is not finished', () => {
    expect(expeditionProblems({ id: 'space', description: 'Stars', art_asset_id: 'a' }, { linked: new Map() }).map(p => p.what)).toEqual(['no collectibles or questions belong to it yet']);
  });
});
