import { expect, it } from 'vitest';
import { clearGround, species, art } from '../../src/mapstyle/wildlife';

it('visitors yield to navigation, buildings, real water, labels and treasure', () => {
  expect(clearGround(['park','trees-park'])).toBe(true);
  for(const id of ['minor','water','label1','building','route','chest','bridge','landmark-art'])
    expect(clearGround(['park',id])).toBe(false);
});

it('draws local day, night and uncommon visitors without external assets', () => {
  expect(species(false,.3)).toBe('fox');
  expect(species(true,.3)).toBe('owl');
  expect(species(true,.8)).toBe('hare');
  expect(species(false,.01)).toBe('silver');
  for(const kind of ['fox','owl','silver','hare'] as const)
    expect(art(kind)).not.toMatch(/href|<image|script/);
});
