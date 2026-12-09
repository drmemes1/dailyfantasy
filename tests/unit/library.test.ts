// Studio Library (stage 1): the rules behind the grid. Fields, the duplicate check, the build's checks shown as flags,
// paste many, and new ids.
import { describe, expect, it } from 'vitest';
import { closest, get, itemProblems, newId, parseList, parsePaste, set, similarity, typeOf, TYPES } from '../../src/admin/library-core';

const q = (prompt: string, extra: Record<string, unknown> = {}) => ({ id: `q-${prompt.length}`, prompt, answer: 'x', explanation: 'y', level: 'easy', status: 'published', ...extra });

describe('library types', () => {
  it('has every type the owner asked for, in order', () => {
    expect(TYPES.map(t => t.label)).toEqual(['Questions', 'Facts', 'Gags', 'Dares', 'Silly voices', 'Would you rather', 'Shout moments', 'Juniper lines', 'Riddles', 'Sound packs', 'Eggs', 'Tunes', 'Map scraps', 'Things to spy', 'Story stones', 'Potions']);
  });
  it('lets new items be made except Juniper\'s lines and place facts, which the game and map name', () => {
    expect(TYPES.filter(t => !t.canCreate).map(t => t.id)).toEqual(['fact', 'line']);
  });
  it('reads and writes fields, in data for library items', () => {
    const r = set({ id: 'g', data: { card: 'a' } }, 'data.say', 'Hi');
    expect(r.data).toEqual({ card: 'a', say: 'Hi' });
    expect(get(r, 'data.say')).toBe('Hi');
    expect(set(r, 'data.say', '').data).toEqual({ card: 'a' });
    expect(get(set({ id: 'q' }, 'answer', 'Moo'), 'answer')).toBe('Moo');
  });
  it('splits accepted answers at commas and drops repeats', () => {
    expect(parseList('red, international orange,red,  ')).toEqual(['red', 'international orange']);
  });
  it('names the recordings the build makes', () => {
    expect(typeOf('questions').clips({ id: 't-1', prompt: 'Q?', explanation: 'A!' }).map(c => c.clip)).toEqual(['t-1_q', 't-1_a']);
    expect(typeOf('fact').clips({ id: 'place-bridge', data: { fact: 'F' } })[0].clip).toBe('poi_bridge_fact');
    expect(typeOf('wyr').clips({ id: 'wyr-01', data: { say: 'S', pick: 'P' } }).map(c => c.clip)).toEqual(['wyr-01', 'wyr-01_pick']);
  });
});

describe('duplicates', () => {
  it('scores the same question with other punctuation or little words as the same', () => {
    expect(similarity('What sound does a cow make?', 'what sound does the cow make')).toBe(1);
    expect(similarity('What do bees make?', 'How many legs does a spider have?')).toBeLessThan(0.5);
  });
  it('warns about a close match, not a different question, and never about itself or archived ones', () => {
    const rows = [q('What sound does a cow make?'), q('What colour is the sky?', { id: 'sky' }), q('How many legs does a cat have?', { id: 'old', status: 'archived' })];
    expect(closest('What sound does a cow make', rows, 'prompt')?.row.prompt).toBe('What sound does a cow make?');
    expect(closest('What sound does a duck make?', rows, 'prompt')).toBeNull();
    expect(closest('What colour is the sky', rows, 'prompt', 'sky')).toBeNull();
    expect(closest('How many legs does a cat have?', rows, 'prompt')).toBeNull();
  });
});

describe('flags', () => {
  it('flags what the build would leave out', () => {
    const t = typeOf('questions');
    expect(itemProblems(t, q('Fine?'))).toEqual([]);
    expect(itemProblems(t, q('Fine?', { answer: '', explanation: '' }))).toEqual(['needs an answer', 'nothing for Juniper to say after it']);
    expect(itemProblems(typeOf('gag'), { data: { card: 'x'.repeat(81), say: 'ok', sound: 'kazoo' } })).toEqual(['card is longer than 80 letters', 'sound "kazoo" isn\'t one the game has']);
    expect(itemProblems(typeOf('dare'), { data: { card: 'Open the window', say: 'Go!', seconds: 5 } })).toEqual(expect.arrayContaining(['seconds must be 10 to 90', expect.stringMatching(/never involves seat belts/)]));
    expect(itemProblems(typeOf('shout'), { data: { card: 'Roar!', say: 'Roar!' } })).toEqual(['needs if it was noisy', 'needs if it was quiet']);
  });
});

describe('paste many', () => {
  const t = typeOf('questions');
  const existing = [q('What sound does a cow make?')];
  it('reads "question | answer | level" lines and spreadsheet rows, skipping a header', () => {
    const rows = parsePaste(t, 'Question | Answer | Level\nWhat is 7 plus 5? | Twelve | medium\nWhich planet is red?\tMars\thard', existing, () => 'id');
    expect(rows.map(r => [r.row.prompt, r.row.answer, r.row.level, r.row.status, r.problems])).toEqual([
      ['What is 7 plus 5?', 'Twelve', 'medium', 'draft', []],
      ['Which planet is red?', 'Mars', 'hard', 'draft', []],
    ]);
  });
  it('marks bad levels, missing answers, duplicates and repeats', () => {
    const rows = parsePaste(t, 'What sound does a cow make | Moo | easy\nHow tall is a giraffe? | | easy\nWhy is grass green? | Chlorophyll | tricky\nWhy is grass green? | Chlorophyll | easy', existing, () => 'id');
    expect(rows[0].problems.join()).toMatch(/too close to/);
    expect(rows[1].problems).toContain('needs an answer');
    expect(rows[2].problems.join()).toMatch(/isn't easy, medium or hard/);
    expect(rows[3].problems.join()).toMatch(/the same as pasted line 3/);
  });
  it('reads gags with their fields, defaulting the sound', () => {
    const [r] = parsePaste(typeOf('gag'), 'Honk! | Who brought a goose?', [], () => 'g');
    expect(r.row).toMatchObject({ type: 'gag', data: { card: 'Honk!', say: 'Who brought a goose?', sound: 'boing' }, status: 'draft' });
    expect(r.problems).toEqual([]);
  });
});

describe('new ids', () => {
  it('are made from the words, short enough to name a recording', () => {
    expect(newId(typeOf('questions'), { prompt: 'What sound does a cow make?' }, () => 'abcd')).toBe('q-sound-cow-make-abcd');
    const id = newId(typeOf('gag'), { data: { card: 'It\'s raining tacos and enormous spaghetti meatballs today!' } }, () => '1234');
    expect(id).toMatch(/^gag-[a-z0-9-]+-1234$/);
    expect(id.length).toBeLessThanOrEqual(49);
  });
});
