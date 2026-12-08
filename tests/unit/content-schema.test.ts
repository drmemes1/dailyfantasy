// The content schema (src/content/schema.ts): one source for the game, the build and the studio.
import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { checkBundle, difficultyOf, schemaJson, type Item } from '../../src/content/schema';

const root = path.join(__dirname, '..', '..');

test('content/schema.json is generated from the Zod schema and up to date (run: node tools/content_schema.mts write)', () => {
  expect(JSON.parse(fs.readFileSync(path.join(root, 'content', 'schema.json'), 'utf8'))).toEqual(JSON.parse(JSON.stringify(schemaJson())));
});

test('every item the Python content build makes passes the Zod schema', () => {
  const py = 'import sys, json; sys.path.insert(0, "tools"); import build_content as bc; print(json.dumps(bc.bundle(bc.compile_all()[0])))';
  const bundle = JSON.parse(execFileSync('python3', ['-c', py], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 }));
  const r = checkBundle(bundle);
  expect(r.dropped).toEqual([]);
  expect(r.items.length).toBeGreaterThan(400);
});

const good: Item = { id: 't-good', type: 'trivia', ages: ['4-6'], topic: 'animals', theme: null, place: { kind: 'farm' }, text: 'What do cows eat?',
  answer: 'Grass', accept: [], fact: 'Cows eat grass.', rarity: null, status: 'published', credit: null, source: null, lang: 'en', version: 1,
  created: '2026-12-08', updated: '2026-12-08', origin: 'team', reviewed: [], voice: { ask: 't-good_q' }, data: {} };
const problems = (patch: Record<string, unknown>) => checkBundle({ schema: 1, version: 'v', items: [{ ...good, ...patch }] }).dropped.flatMap(d => d.problems).join(' | ');

describe('the rules', () => {
  test('a good item passes', () => expect(problems({})).toBe(''));
  test.each([
    [{ ages: ['toddler'] } as never, 'ages'],
    [{ topic: 'cooking' } as never, 'topic'],
    [{ place: { kind: 'moon' } } as never, 'place'],
    [{ answer: 'x'.repeat(41) }, 'answer'],
    [{ answer: null }, 'needs an answer'],
    [{ fact: 'Call 555 123 4567' }, 'contact details'],
    [{ text: 'Ask @someone' }, 'contact details'],
    [{ origin: 'ai' }, 'AI review'],
    [{ origin: 'community', reviewed: ['ai 2026-12-08'] }, "person's review"],
    [{ reviewed: ['yes'] }, 'reviewed'],
    [{ id: 'Bad Id' }, 'id'],
    [{ difficulty: 'tricky' } as never, 'difficulty'],
    [{ type: 'collectible', rarity: 'common', data: { category: 'wildlife', hint: 'Drive to the farm', question: 'q', icon: 'x' } }, 'never where to drive'],
    [{ type: 'game', data: { kind: 'tag', prompts: [] } }, 'game kind'],
  ])('%o fails: %s', (patch, word) => expect(problems(patch)).toContain(word));
  test('drafts may be unreviewed, and team items need no review', () => {
    expect(problems({ origin: 'ai', status: 'review' })).toBe('');
    expect(problems({ origin: 'community', reviewed: ['ai 2026-12-08', 'human 2026-12-09'] })).toBe('');
  });
});

describe('difficulty', () => {
  test('an item says its difficulty, or its ages stand in for one (older bundles)', () => {
    expect(difficultyOf({ ...good, difficulty: 'hard' })).toBe('hard');
    expect(difficultyOf({ ...good, ages: ['4-6'] })).toBe('easy');
    expect(difficultyOf({ ...good, ages: ['7-10'] })).toBe('medium');
    expect(difficultyOf({ ...good, ages: ['grown-up'] })).toBe('hard');
    expect(problems({ difficulty: 'medium' })).toBe('');
  });
});
