// Treasure map scrap (docs/MINIGAMES.md): a three-clue hunt for things to spot outside ("something red with wheels").
// Any shout ("found it!") moves on. Three different scraps make a whole map, and a big prize. Juniper says clearly that
// spotting is for passengers: the driver is never asked to look (riders who play never include the driver).
// Content: Library type "scrap" (the scrap's name, how Juniper introduces it, three clues).
import type { GameDef, Item, Prize, Round } from '../engine';
import { list, own, pickOne, usable } from './common';

export const MAP_SIZE = 3;
export const scrapOk = (it: Item) => !!it.data.say && list(it.data.clues).length === 3;

export const scrap: GameDef<Item> = {
  id: 'scrap', size: 'quick', title: 'Map scrap', art: '🗺️',
  pick(ctx) {
    const all = usable(ctx, 'scrap', scrapOk);
    if (!all.length) return null;
    const have = ctx.saved.sets?.map ?? [], fresh = all.filter(s => !have.includes(s.id));
    return pickOne(ctx.rand, fresh.length ? fresh : all);
  },
  from: it => scrapOk(it) ? it : null,
  intro: it => [own(it, '', it.data.say), 'mg_scrap_passengers'],
  round(it, _p, ctx): Round | null {
    const i = ctx.results.length, clues = list(it.data.clues);
    if (i >= clues.length) return null;
    return {
      level: 'easy', together: true, mode: 'noise', listenMs: 20_000,
      prompt: [own(it, `_${i + 1}`, clues[i]), 'mg_scrap_found_it'],
      hints: ['mg_scrap_look'], reveal: 'mg_scrap_next', plain: true, yes: 'mg_scrap_yes',
    };
  },
  finish: () => 'mg_scrap_end',
  prize: (it): Prize => ({ kind: 'piece', set: 'map', id: it.id, name: String(it.data.card || 'A map scrap'), art: '🗺️', of: MAP_SIZE }),
};
