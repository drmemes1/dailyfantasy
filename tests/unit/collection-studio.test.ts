// @vitest-environment happy-dom
// B4, the Collection Studio: cards drawn as the game draws them, the unlock and places edited without JSON.
import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import { cardFace, cardPreview, unlockFromForm, unlockToForm } from '../../src/admin/card';
import { form } from '../../src/admin/ui';
import { SPECS } from '../../src/admin/catalog';

const cardRules = (html: string) => (html.match(/^\s*\.cardx[^\n]*/gm) ?? []).map(l => l.replace(/var\(--mute(d)?\)/g, 'var(--muted)').trim());

describe('the card preview', () => {
  test("uses the game's own card rules", () => {
    const game = cardRules(fs.readFileSync('index.html', 'utf8'));
    expect(game.length).toBeGreaterThan(0);
    expect(cardRules(fs.readFileSync('admin.html', 'utf8'))).toEqual(game);
  });
  test('draws the found card and the grey card with its hint', () => {
    const fox = { id: 'c-fox', name: 'Red fox', icon: '🦊', rarity: 'uncommon', hint: 'Lives in woods' };
    const got = cardFace(fox, true), grey = cardFace(fox, false);
    expect(got.className).toBe('cardx got');
    expect([got.querySelector('.ic')!.textContent, got.querySelector('b')!.textContent]).toEqual(['🦊', 'Red fox']);
    expect(grey.className).toBe('cardx');
    expect([grey.querySelector('.ic')!.textContent, grey.querySelector('b')!.textContent, grey.querySelector('small')!.textContent]).toEqual(['?', 'Uncommon', 'Lives in woods']);
    expect(cardFace({ ...fox, rarity: 'common' }, false).querySelector('b')!.textContent).toBe('Not found yet');
    expect(cardPreview(fox).querySelectorAll('.cardx')).toHaveLength(2);
  });
});

describe('the editor', () => {
  test('the unlock is two plain fields and comes back the same', () => {
    for (const u of [{}, { night: true }, { allCommon: true }, { found: 5 }]) {
      const f = unlockToForm({ id: 'c-x', unlock_conditions: u });
      expect(unlockFromForm(f).unlock_conditions).toEqual(u);
      expect(unlockFromForm(f)).not.toHaveProperty('unlock_kind');
    }
    expect(unlockFromForm({ unlock_kind: 'found', unlock_found: 999 }).unlock_conditions).toEqual({ found: 50 });
  });
  test('places are ticked from a list, with no JSON field anywhere', () => {
    const spec = SPECS.collectibles;
    const fields = spec.fields(spec.blank(), {});
    expect(fields.some(f => f.type === 'json')).toBe(false);
    const f = form(fields, spec.toForm!({ ...spec.blank(), habitats: ['forest'], unlock_conditions: { found: 3 } }), true);
    expect([...f.el.querySelectorAll<HTMLInputElement>('[data-name="habitats"] input:checked')].map(i => i.value)).toEqual(['forest']);
    f.el.querySelector<HTMLInputElement>('[data-name="habitats"] input[value="park"]')!.checked = true;
    const out = spec.fromForm!(f.read());
    expect(out.habitats).toEqual(['forest', 'park']);
    expect(out.unlock_conditions).toEqual({ found: 3 });
  });
  test('a new card starts with no gems, so editors without the economy permission can create one', () => {
    expect(SPECS.collectibles.blank().duplicate_reward).toBe(0);
  });
});
