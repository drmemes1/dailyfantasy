// Potion bottle (docs/MINIGAMES.md): a would-you-rather. Everyone cheers for a choice, the louder cheer wins (a tie:
// Juniper picks), and the potion changes the car on the map for about the next mile: tiny, bouncy or see-through.
// Nobody is wrong. Content: Library type "potion" (the question, and the two effects it chooses between).
import type { GameDef, Item, Round } from '../engine';
import { own, pickOne, usable } from './common';

export const POTION_EFFECTS = ['tiny', 'bouncy', 'ghost'] as const;
export const potionOk = (it: Item) => !!it.data.say && it.data.a !== it.data.b && [it.data.a, it.data.b].every(e => (POTION_EFFECTS as readonly string[]).includes(e));

export const potion: GameDef<Item> = {
  id: 'potion', size: 'quick', title: 'Potion bottle', art: '🧪',
  pick: ctx => { const all = usable(ctx, 'potion', potionOk); return all.length ? pickOne(ctx.rand, all) : null; },
  from: it => potionOk(it) ? it : null,
  intro: () => 'mg_potion_intro',
  round: (it, _p, ctx): Round | null => ctx.results.length ? null : {
    level: 'easy', together: true, mode: 'vote', prompt: own(it, '', it.data.say), hints: [], reveal: [],
    choices: { right: 'mg_fx_' + it.data.a, other: 'mg_fx_' + it.data.b },
  },
  finish(it, ctx) {
    const fx = ctx.results[0]?.picked === 'b' ? it.data.b : it.data.a;
    ctx.effect(fx);
    return ['mg_potion_drink', 'mg_fx_' + fx + '_now'];
  },
};
