// Mystery Egg (docs/MINIGAMES.md): the egg needs warming. Everyone hums or sings together and a warmth meter fills
// with sustained sound over about 20 seconds (any voices count; it never empties, so nobody can fail it). Then it
// hatches into a creature from the egg's family, which joins the collection. Five creatures make a set, with a bonus
// when it is complete; a duplicate turns into gems. Content: Library type "egg" (the egg, its five creatures and
// their hatch lines).
import type { GameDef, Item, Prize, Round } from '../engine';
import { list, own, pickOne, usable } from './common';

export const SET_SIZE = 5;
export const WARM_MS = 20_000;
export const creatures = (it: Item) => list(it.data.creatures).slice(0, SET_SIZE).map((c, i) => {
  const m = /^(\S+)\s+(.+)$/u.exec(c);
  return { id: `${it.id}-${i + 1}`, art: m ? m[1] : '🥚', name: m ? m[2] : c, hatch: own(it, `_c${i + 1}`, list(it.data.hatch)[i]) };
});
export const eggOk = (it: Item) => !!it.data.say && list(it.data.creatures).length === SET_SIZE && list(it.data.hatch).length === SET_SIZE;

export const egg: GameDef<{ it: Item; c: ReturnType<typeof creatures>[number] }> = {
  id: 'egg', size: 'big', title: 'Mystery egg', art: '🥚',
  pick(ctx) {
    const all = usable(ctx, 'egg', eggOk);
    if (!all.length) return null;
    // an egg whose set isn't finished yet, when there is one
    const open = all.filter(e => (ctx.saved.sets?.[e.id]?.length ?? 0) < SET_SIZE);
    const it = pickOne(ctx.rand, open.length ? open : all);
    return { it, c: pickOne(ctx.rand, creatures(it)) };
  },
  from: (it, ctx) => eggOk(it) ? { it, c: pickOne(ctx.rand, creatures(it)) } : null,
  intro: ({ it }) => own(it, '', it.data.say),
  round: (_x, _p, ctx): Round | null => ctx.results.length ? null : {
    level: 'easy', together: true, mode: 'sustain', fillMs: WARM_MS,
    prompt: 'mg_egg_hum', hints: ['mg_egg_hum_more', 'mg_egg_hum_louder'], reveal: [], yes: 'mg_egg_crack',
  },
  finish: () => 'mg_egg_hatch',
  prize: ({ it, c }): Prize => ({ kind: 'piece', set: it.id, id: c.id, name: c.name, art: c.art, line: c.hatch, of: SET_SIZE }),
};
