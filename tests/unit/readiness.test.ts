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
    const p = collectibleProblems({ id: 'fox', category_id: 'animals', fact: '', description: '', habitats: [], origin: 'team', reviewed: [] }, { publishedCategories: new Set() });
    const what = p.map(x => x.what);
    expect(what).toEqual(expect.arrayContaining(['no artwork', 'no narration', 'no fact for Juniper to share', 'category animals is not published']));
    expect(verdict(p)).toBe('blocks');
  });
  it('a finished collectible is ready', () => {
    expect(verdict(collectibleProblems({ id: 'fox', category_id: 'animals', fact: 'Foxes use their tails as blankets.', description: 'A red fox.',
      habitats: ['forest'], art_asset_id: 'a', audio_asset_id: 'b', origin: 'team', reviewed: [] }, { publishedCategories: new Set(['animals']) }))).toBe('ready');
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
